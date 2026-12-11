import { describe, expect, it, vi } from "vitest";
import { neighborWavPaths, warmNeighborSpectrograms } from "./spectrogramNeighborWarm";

vi.mock("../api/spectrogram", () => ({
  peekSpectrogramMeta: (path: string) =>
    path.endsWith("a.wav")
      ? { path, duration_sec: 12, sample_rate: 22050, channels: 1 }
      : null,
  fetchSpectrogramMeta: vi.fn(async (path: string) => ({
    path,
    duration_sec: 3600,
    sample_rate: 22050,
    channels: 1,
  })),
  spectrogramTileUrl: () => "http://sidecar/tile",
  warmSpectrogramCache: vi.fn(async () => undefined),
}));

vi.mock("./spectrogramTileCache", () => ({
  prefetchSpectrogramTileBlob: vi.fn(),
}));

describe("spectrogram neighbor warm", () => {
  it("names the files beside the active recording and warms them", async () => {
    const files = [
      { path: "/rec/a.wav", kind: "wav" },
      { path: "/rec/b.wav", kind: "wav" },
      { path: "/rec/c.wav", kind: "wav" },
    ];
    expect(neighborWavPaths(files, "/rec/b.wav")).toEqual(["/rec/a.wav", "/rec/c.wav"]);
    expect(neighborWavPaths(files, null)).toEqual([]);
    await warmNeighborSpectrograms(["/rec/a.wav", "/rec/c.wav", " "], { channel: 1 });
    const { warmSpectrogramCache } = await import("../api/spectrogram");
    expect(warmSpectrogramCache).toHaveBeenCalled();
  });
});
