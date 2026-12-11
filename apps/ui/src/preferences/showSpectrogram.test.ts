import { describe, expect, it } from "vitest";
import { resolveShowSpectrogram } from "../preferences/storage";

describe("resolveShowSpectrogram", () => {
  it("defaults to true when unset", () => {
    expect(resolveShowSpectrogram({})).toBe(true);
  });

  it("honors explicit false", () => {
    expect(resolveShowSpectrogram({ showSpectrogram: false })).toBe(false);
  });

  it("honors explicit true", () => {
    expect(resolveShowSpectrogram({ showSpectrogram: true })).toBe(true);
  });
});
