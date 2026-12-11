import { describe, expect, it } from "vitest";
import {
  liveLogVerbosity,
  resolveLogVerbosity,
  setLiveLogVerbosity,
  shouldWarmFullSpectrogram,
  LARGE_WAV_FULL_STFT_MAX_SEC,
  withJobVerbosity,
} from "./integrationSettings";

describe("integration settings", () => {
  it("resolves verbosity 0–3 and defaults to 2", () => {
    expect(resolveLogVerbosity(0)).toBe(0);
    expect(resolveLogVerbosity("3")).toBe(3);
    expect(resolveLogVerbosity(9)).toBe(2);
    expect(resolveLogVerbosity(undefined)).toBe(2);
  });

  it("injects live -v only when the job omits verbosity", () => {
    setLiveLogVerbosity(3);
    expect(liveLogVerbosity()).toBe(3);
    expect(withJobVerbosity({ project_dir: "/p" })).toEqual({
      project_dir: "/p",
      verbosity: 3,
    });
    expect(withJobVerbosity({ verbosity: 0 })).toEqual({ verbosity: 0 });
    setLiveLogVerbosity(2);
  });

  it("prefetches a full spectrogram only up to 20 minutes", () => {
    expect(shouldWarmFullSpectrogram(30)).toBe(true);
    expect(shouldWarmFullSpectrogram(LARGE_WAV_FULL_STFT_MAX_SEC)).toBe(true);
    expect(shouldWarmFullSpectrogram(LARGE_WAV_FULL_STFT_MAX_SEC + 1)).toBe(
      false,
    );
    expect(shouldWarmFullSpectrogram(3 * 3600)).toBe(false);
  });
});
