import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchSpectrogramHistogram,
  fetchSpectrogramMeta,
  peekSpectrogramMeta,
  spectrogramTileUrl,
  spectrogramWaveformUrl,
  warmSpectrogramCache,
} from "./spectrogram";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const meta = {
  path: "/proj/01.wav",
  duration_sec: 12,
  sample_rate: 44100,
  channels: 1,
};

describe("spectrogram api", () => {
  it("caches meta, warms a file, and builds tile urls", async () => {
    globalThis.fetch = vi.fn(async (url: string) => {
      const href = String(url);
      if (href.includes("/warm")) {
        return { ok: true, json: async () => ({ status: "ready", built: true }), text: async () => "" };
      }
      if (href.includes("/histogram")) {
        return {
          ok: true,
          json: async () => ({ bins: [1, 2], t0: 0, t1: 12, display_kind: "orcai" }),
          text: async () => "",
        };
      }
      return { ok: true, json: async () => ({ ...meta, path: new URL(href).searchParams.get("path") }), text: async () => "" };
    }) as typeof fetch;

    const loaded = await fetchSpectrogramMeta("/proj/01.wav", {
      orcaiParameter: " /proj/p.json ",
    });
    expect(loaded.duration_sec).toBe(12);
    expect(peekSpectrogramMeta("/proj/01.wav", "/proj/p.json")?.sample_rate).toBe(44100);
    const warm = await warmSpectrogramCache("/proj/01.wav", {
      channel: 2,
      orcaiParameter: "/proj/p.json",
    });
    expect(warm.built).toBe(true);
    const hist = await fetchSpectrogramHistogram({
      path: "/proj/01.wav",
      t1: 12,
      orcai_parameter: "/proj/p.json",
    });
    expect(hist.bins).toEqual([1, 2]);
    const tile = spectrogramTileUrl({
      path: "/proj/01.wav",
      t1: 12,
      orcai_parameter: "/proj/p.json",
      _epoch: 3,
    });
    expect(tile).toContain("colormap=inferno");
    expect(tile).not.toContain("_epoch=3");
    expect(tile).toContain("v=3-");
    expect(spectrogramWaveformUrl({ path: "/proj/01.wav", t1: 4, _epoch: 2 })).toContain(
      "/waveform",
    );

    for (let i = 0; i < 30; i += 1) {
      await fetchSpectrogramMeta(`/proj/evict-${i}.wav`);
    }
    expect(peekSpectrogramMeta("/proj/evict-0.wav")).toBeNull();
    expect(peekSpectrogramMeta("/proj/evict-29.wav")?.path).toContain("evict-29");
  });

  it("throws the sidecar detail when meta, warm, or histogram fails", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
      text: async () => "stft",
    })) as typeof fetch;
    await expect(fetchSpectrogramMeta("/bad.wav")).rejects.toThrow(/Spectrogram meta failed/);
    await expect(warmSpectrogramCache("/bad.wav")).rejects.toThrow(/Spectrogram warm failed/);
    await expect(fetchSpectrogramHistogram({ path: "/bad.wav" })).rejects.toThrow(
      /Spectrogram histogram failed/,
    );
  });
});
