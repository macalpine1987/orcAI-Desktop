"""Long-recording spectrogram path.

Files longer than ``FULL_FILE_SPECTROGRAM_MAX_SEC`` use a viewport STFT.
Brightness is fixed for the file: one pass estimates the same peak and
quantile bounds orcAI would take from the full matrix, and every viewport
is stretched with those bounds. Short files keep the full-file matrix.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass

import numpy as np

from orcai_desktop_sidecar.adapters.spectrogram_meta import get_wav_meta
from orcai_desktop_sidecar.adapters.spectrogram_render_color import (
    ORCAI_DEFAULT_HOP,
    ORCAI_DEFAULT_NFFT,
    ORCAI_DEFAULT_QUANTILES,
    spectrogram_parameter_section,
)

FULL_FILE_SPECTROGRAM_MAX_SEC = 20 * 60
PROBE_SEC = 1.5
MAX_EVEN_PROBES = 16
MAX_LOUD_PROBES = 4
_CONTRAST_CACHE_MAX = 32
_DB_AMIN = 1e-5
_TOP_DB = 80.0

_cache_guard = threading.Lock()
_estimate_lock = threading.Lock()
_contrast_cache: dict[str, FileContrast] = {}


@dataclass(frozen=True)
class FileContrast:
    """Global dB reference for one WAV + spectrogram parameter."""

    ref_max: float
    lo_db: float
    hi_db: float


def use_windowed_orcai_stft(duration_sec: float, enabled: bool = True) -> bool:
    """Viewport STFT past the 20 minute cap.

    ``enabled`` is ignored. The cutoff is automatic for every long recording.
    """
    del enabled
    try:
        duration = float(duration_sec)
    except (TypeError, ValueError):
        return False
    return duration > FULL_FILE_SPECTROGRAM_MAX_SEC


def clear_file_contrast_cache() -> None:
    with _cache_guard:
        _contrast_cache.clear()


def stretch_db(
    spec_db: np.ndarray,
    lo_db: float,
    hi_db: float,
) -> np.ndarray:
    """Clip dB (freq, time) to fixed bounds and return 0–1 as (time, freq)."""
    lo = float(lo_db)
    hi = float(hi_db)
    if hi <= lo:
        hi = lo + 1e-6
    clipped = np.clip(np.asarray(spec_db, dtype=np.float64), lo, hi)
    norm = (clipped - lo) / (hi - lo)
    return np.asarray(norm.T, dtype=np.float32)


def crop_frequency(
    spec: np.ndarray,
    frequencies: np.ndarray,
    freq_range: object,
) -> tuple[np.ndarray, np.ndarray]:
    """Same frequency crop as ``orcai.spectrogram.preprocess_spectrogram``."""
    if (
        not isinstance(freq_range, (list, tuple))
        or len(freq_range) < 2
    ):
        return spec, frequencies
    lo_hz = float(freq_range[0])
    hi_hz = float(freq_range[1])
    below = np.flatnonzero(frequencies <= lo_hz)
    above = np.flatnonzero(frequencies >= hi_hz)
    i0 = int(below[0]) if below.size else 0
    i1 = int(above[0]) if above.size else max(len(frequencies) - 1, 0)
    if i1 <= i0:
        i1 = min(i0 + 1, len(frequencies))
    return spec[i0:i1, :], frequencies[i0:i1]


def db_from_magnitude(magnitude: np.ndarray, ref_max: float) -> np.ndarray:
    """``amplitude_to_db`` with a file-wide peak and a file-wide −80 dB floor.

    librosa's default ``top_db`` is relative to the array it is given, which
    would brighten a quiet viewport. The floor stays at −80 dB under ``ref_max``.
    """
    from librosa import amplitude_to_db

    ref = max(float(ref_max), _DB_AMIN)
    db = amplitude_to_db(np.asarray(magnitude), ref=ref, top_db=None)
    return np.maximum(np.asarray(db, dtype=np.float64), -_TOP_DB)


def file_contrast_for(
    wav_path: str,
    *,
    channel: int,
    spectrogram_parameter: dict,
) -> FileContrast:
    key = _contrast_key(wav_path, channel, spectrogram_parameter)
    with _cache_guard:
        cached = _contrast_cache.get(key)
        if cached is not None:
            return cached
    with _estimate_lock:
        with _cache_guard:
            cached = _contrast_cache.get(key)
            if cached is not None:
                return cached
        estimated = estimate_file_contrast(
            wav_path,
            channel=channel,
            spectrogram_parameter=spectrogram_parameter,
        )
        with _cache_guard:
            _contrast_cache[key] = estimated
            while len(_contrast_cache) > _CONTRAST_CACHE_MAX:
                _contrast_cache.pop(next(iter(_contrast_cache)))
        return estimated


def estimate_file_contrast(
    wav_path: str,
    *,
    channel: int,
    spectrogram_parameter: dict,
) -> FileContrast:
    """Peak and quantile bounds from short probes, including the loudest parts."""
    spec_p = spectrogram_parameter_section(spectrogram_parameter)
    sr, nfft, hop = _stft_params(spec_p)
    duration = float(get_wav_meta(wav_path)["duration_sec"])
    quantiles = _quantiles(spec_p)
    freq_range = spec_p.get("freq_range", [0.0, 16_000.0])
    starts = _probe_starts(wav_path, duration)
    from librosa import fft_frequencies

    frequencies = fft_frequencies(sr=sr, n_fft=nfft)
    magnitudes: list[np.ndarray] = []
    ref = _DB_AMIN
    for start in starts:
        y = _load_channel(
            wav_path,
            channel=channel,
            sr=sr,
            offset=start,
            duration=min(PROBE_SEC, max(0.05, duration - start)),
        )
        mag = _stft_magnitude(y, nfft=nfft, hop=hop)
        if mag.size == 0:
            continue
        ref = max(ref, float(np.max(mag)))
        magnitudes.append(mag)
    parts: list[np.ndarray] = []
    for mag in magnitudes:
        cropped, _freqs = crop_frequency(
            db_from_magnitude(mag, ref),
            frequencies,
            freq_range,
        )
        flat = np.asarray(cropped, dtype=np.float64).ravel()
        flat = flat[np.isfinite(flat)]
        if flat.size == 0:
            continue
        step = max(1, int(flat.size // 8000))
        parts.append(flat[::step])
    if parts:
        samples = np.concatenate(parts)
    else:
        samples = np.array([-_TOP_DB, 0.0], dtype=np.float64)
    lo = float(np.percentile(samples, 100.0 * quantiles[0], method="nearest"))
    hi = float(np.percentile(samples, 100.0 * quantiles[1], method="nearest"))
    if hi <= lo:
        hi = lo + 1e-6
    return FileContrast(ref_max=ref, lo_db=lo, hi_db=hi)


def render_window_with_contrast(
    wav_path: str,
    *,
    t0: float,
    t1: float,
    channel: int,
    spectrogram_parameter: dict,
) -> np.ndarray:
    """Viewport orcAI STFT stretched with the file's fixed contrast."""
    spec_p = spectrogram_parameter_section(spectrogram_parameter)
    contrast = file_contrast_for(
        wav_path,
        channel=channel,
        spectrogram_parameter=spec_p,
    )
    sr, nfft, hop = _stft_params(spec_p)
    pad = nfft / sr if sr > 0 else 0.01
    duration = float(get_wav_meta(wav_path)["duration_sec"])
    load_t0 = max(0.0, float(t0) - pad)
    load_t1 = min(duration, float(t1) + pad)
    load_dur = max(load_t1 - load_t0, nfft / sr if sr > 0 else 0.05)
    y = _load_channel(
        wav_path,
        channel=channel,
        sr=sr,
        offset=load_t0,
        duration=load_dur,
    )
    from librosa import fft_frequencies, frames_to_time

    mag = _stft_magnitude(y, nfft=nfft, hop=hop)
    db = db_from_magnitude(mag, contrast.ref_max)
    frequencies = fft_frequencies(sr=sr, n_fft=nfft)
    times = frames_to_time(range(mag.shape[1]), sr=sr, hop_length=hop)
    cropped, _freqs = crop_frequency(
        db,
        frequencies,
        spec_p.get("freq_range", [0.0, 16_000.0]),
    )
    norm = stretch_db(cropped, contrast.lo_db, contrast.hi_db)
    times = np.asarray(times, dtype=np.float64) + load_t0
    i0, i1 = _slice_time_range(times, float(t0), float(t1))
    return np.asarray(norm[i0:i1, :], dtype=np.float32)


def _contrast_key(wav_path: str, channel: int, spectrogram_parameter: dict) -> str:
    import os

    spec_p = spectrogram_parameter_section(spectrogram_parameter)
    st = os.stat(wav_path)
    sr, nfft, hop = _stft_params(spec_p)
    return "|".join(
        (
            str(wav_path),
            str(getattr(st, "st_mtime_ns", st.st_mtime)),
            str(st.st_size),
            str(int(channel)),
            str(sr),
            str(nfft),
            str(hop),
            str(spec_p.get("freq_range")),
            str(_quantiles(spec_p)),
        )
    )


def _quantiles(spec_p: dict) -> tuple[float, float]:
    raw = spec_p.get("quantiles", list(ORCAI_DEFAULT_QUANTILES))
    if not isinstance(raw, (list, tuple)) or len(raw) < 2:
        raw = list(ORCAI_DEFAULT_QUANTILES)
    lo = float(raw[0])
    hi = float(raw[1])
    lo = min(max(lo, 0.0), 1.0)
    hi = min(max(hi, 0.0), 1.0)
    if hi <= lo:
        hi = min(1.0, lo + 1e-6)
    return lo, hi


def _stft_params(spec_p: dict) -> tuple[float, int, int]:
    sr = float(spec_p.get("sampling_rate", 48_000))
    nfft = int(spec_p.get("nfft", spec_p.get("n_fft", ORCAI_DEFAULT_NFFT)))
    hop = int(spec_p.get("n_overlap", spec_p.get("hop_length", ORCAI_DEFAULT_HOP)))
    if sr <= 0:
        sr = 48_000.0
    if nfft < 8:
        nfft = ORCAI_DEFAULT_NFFT
    if hop < 1:
        hop = ORCAI_DEFAULT_HOP
    return sr, nfft, hop


def _probe_starts(wav_path: str, duration: float) -> list[float]:
    probe = min(PROBE_SEC, max(duration, 0.05))
    starts = _even_starts(duration, probe)
    for loud in _loud_starts(wav_path, probe, MAX_LOUD_PROBES):
        if all(abs(loud - have) > 0.25 for have in starts):
            starts.append(min(loud, max(0.0, duration - probe)))
    if not starts:
        return [0.0]
    return starts


def _even_starts(duration: float, probe_sec: float) -> list[float]:
    if duration <= probe_sec + 1e-6:
        return [0.0]
    span = duration - probe_sec
    n = min(MAX_EVEN_PROBES, max(4, int(duration // 30) or 1))
    if n < 2:
        return [0.0, span]
    return [span * i / (n - 1) for i in range(n)]


def _loud_starts(wav_path: str, probe_sec: float, limit: int) -> list[float]:
    try:
        import soundfile as sf
    except ImportError:
        return []
    peaks: list[tuple[float, float]] = []
    with sf.SoundFile(wav_path) as handle:
        block = max(int(probe_sec * handle.samplerate), 1)
        pos = 0
        while True:
            data = handle.read(block, dtype="float32", always_2d=False)
            n = int(np.asarray(data).shape[0])
            if n == 0:
                break
            peaks.append((pos / float(handle.samplerate), float(np.max(np.abs(data)))))
            pos += n
    peaks.sort(key=lambda item: item[1], reverse=True)
    return [start for start, _peak in peaks[:limit]]


def _load_channel(
    wav_path: str,
    *,
    channel: int,
    sr: float,
    offset: float,
    duration: float,
) -> np.ndarray:
    from librosa import load as librosa_load

    audio, _sr = librosa_load(
        wav_path,
        sr=sr,
        offset=max(0.0, float(offset)),
        duration=max(float(duration), 0.05),
        mono=False,
    )
    y = np.asarray(audio)
    if y.ndim == 1:
        return y
    idx = min(max(int(channel) - 1, 0), y.shape[0] - 1)
    return np.asarray(y[idx])


def _stft_magnitude(y: np.ndarray, *, nfft: int, hop: int) -> np.ndarray:
    from librosa import stft

    spectrum = stft(
        np.asarray(y, dtype=np.float32),
        n_fft=nfft,
        hop_length=hop,
        window="hann",
    )
    return np.abs(spectrum)


def _slice_time_range(times: np.ndarray, t0: float, t1: float) -> tuple[int, int]:
    if t1 <= t0:
        raise ValueError("t1 must be greater than t0")
    i0 = int(np.searchsorted(times, t0, side="left"))
    i1 = int(np.searchsorted(times, t1, side="right"))
    if i1 <= i0:
        i1 = min(i0 + 1, len(times))
    return i0, i1
