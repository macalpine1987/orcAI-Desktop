import importlib.util
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

import numpy as np

from orcai_desktop_sidecar.adapters.large_wav import (
    FULL_FILE_SPECTROGRAM_MAX_SEC,
    clear_file_contrast_cache,
    estimate_file_contrast,
    file_contrast_for,
    stretch_db,
    use_windowed_orcai_stft,
)


def _orcai_installed() -> bool:
    return importlib.util.find_spec("orcai") is not None


def _write_wav(path: Path, samples: np.ndarray, sr: int = 48_000) -> None:
    pcm = (np.clip(samples, -1, 1) * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(sr)
        handle.writeframes(pcm.tobytes())


class LargeWavWindowTests(unittest.TestCase):
    def test_long_recordings_always_use_windowed_stft(self) -> None:
        self.assertFalse(use_windowed_orcai_stft(FULL_FILE_SPECTROGRAM_MAX_SEC))
        self.assertFalse(use_windowed_orcai_stft(30, True))
        self.assertTrue(
            use_windowed_orcai_stft(FULL_FILE_SPECTROGRAM_MAX_SEC + 1, False),
        )
        self.assertTrue(use_windowed_orcai_stft(3 * 3600, False))

    def test_fixed_bounds_keep_a_quiet_window_darker(self) -> None:
        quiet = np.full((8, 16), -40.0)
        loud = np.full((8, 16), -5.0)
        quiet_view = stretch_db(quiet, -60.0, 0.0)
        loud_view = stretch_db(loud, -60.0, 0.0)
        self.assertLess(float(quiet_view.mean()), float(loud_view.mean()) - 0.2)
        again = stretch_db(np.full((2, 2), -40.0), -60.0, 0.0)
        np.testing.assert_allclose(again, quiet_view[0, 0])

    def test_local_stretch_would_equalize_the_same_windows(self) -> None:
        rng = np.random.default_rng(0)
        quiet = -42.0 + rng.normal(0.0, 1.5, size=(32, 64))
        loud = -6.0 + rng.normal(0.0, 1.5, size=(32, 64))

        def local(values: np.ndarray) -> float:
            lo = float(np.percentile(values, 1.0, method="nearest"))
            hi = float(np.percentile(values, 99.9, method="nearest"))
            return float(stretch_db(values, lo, hi).mean())

        self.assertAlmostEqual(local(quiet), local(loud), delta=0.15)
        fixed_quiet = float(stretch_db(quiet, -70.0, 0.0).mean())
        fixed_loud = float(stretch_db(loud, -70.0, 0.0).mean())
        self.assertLess(fixed_quiet, fixed_loud - 0.2)


@unittest.skipUnless(_orcai_installed(), "orcai not installed")
class FileContrastTests(unittest.TestCase):
    def tearDown(self) -> None:
        clear_file_contrast_cache()

    def test_quiet_viewport_stays_darker_than_loud(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram import (
            _load_orcai_spectrogram_chunk,
        )

        with tempfile.TemporaryDirectory() as td:
            sr = 48_000
            rng = np.random.default_rng(1)
            quiet = 0.01 * rng.normal(size=sr * 2)
            loud = 0.45 * rng.normal(size=sr * 2)
            wav_path = Path(td) / "levels.wav"
            _write_wav(wav_path, np.concatenate([quiet, loud]).astype(np.float32), sr)
            with patch(
                "orcai_desktop_sidecar.adapters.spectrogram.use_windowed_orcai_stft",
                return_value=True,
            ):
                quiet_view = _load_orcai_spectrogram_chunk(
                    str(wav_path),
                    t0=0.3,
                    t1=1.3,
                    channel=1,
                    orcai_parameter_path=None,
                    windowed=True,
                )
                loud_view = _load_orcai_spectrogram_chunk(
                    str(wav_path),
                    t0=2.4,
                    t1=3.4,
                    channel=1,
                    orcai_parameter_path=None,
                    windowed=True,
                )
            self.assertGreater(quiet_view.size, 0)
            self.assertLess(
                float(quiet_view.mean()),
                float(loud_view.mean()) - 0.08,
            )

    def test_contrast_is_cached_for_the_same_file(self) -> None:
        from orcai_desktop_sidecar.adapters.spectrogram_meta import (
            _default_orcai_parameter,
        )

        with tempfile.TemporaryDirectory() as td:
            wav_path = Path(td) / "tone.wav"
            sr = 48_000
            t = np.arange(sr, dtype=np.float64) / sr
            _write_wav(wav_path, (0.2 * np.sin(2 * np.pi * 800.0 * t)).astype(np.float32))
            param = _default_orcai_parameter()
            calls = {"n": 0}
            real = estimate_file_contrast

            def _counting(*args, **kwargs):
                calls["n"] += 1
                return real(*args, **kwargs)

            with patch(
                "orcai_desktop_sidecar.adapters.large_wav.estimate_file_contrast",
                side_effect=_counting,
            ):
                first = file_contrast_for(
                    str(wav_path),
                    channel=1,
                    spectrogram_parameter=param,
                )
                second = file_contrast_for(
                    str(wav_path),
                    channel=1,
                    spectrogram_parameter=param,
                )
            self.assertEqual(calls["n"], 1)
            self.assertIs(first, second)
            self.assertGreater(first.ref_max, 0.0)
            self.assertLess(first.lo_db, first.hi_db)


if __name__ == "__main__":
    unittest.main()
