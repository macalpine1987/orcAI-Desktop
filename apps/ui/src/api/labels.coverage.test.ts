import { afterEach, describe, expect, it, vi } from "vitest";
import { exportAudacityLabels, fetchLabelsPreview } from "./labels";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function json(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => "no",
  };
}

describe("labels api", () => {
  it("loads a preview and exports Audacity labels", async () => {
    globalThis.fetch = vi.fn(async (url: string) => {
      if (String(url).includes("export-audacity")) {
        return json({ output_path: "/tmp/a.txt", line_count: 2, content: "0\t1\tSS" });
      }
      return json({
        path: "/proj/01_predicted.txt",
        wav_path: "/proj/01.wav",
        delta_t: 0.01,
        segment_count: 1,
        labels: { SS: 1 },
        segments: [{ start: 0, stop: 1, label: "SS", mean_p: 0.9, label_source: "pred" }],
      });
    }) as typeof fetch;
    const preview = await fetchLabelsPreview("/proj/01_predicted.txt", {
      wavPath: "/proj/01.wav",
      channel: 1,
      orcaiParameter: "/proj/p.json",
      computeTfBounds: false,
    });
    expect(preview.segment_count).toBe(1);
    const exported = await exportAudacityLabels({
      labelPath: "/proj/01_predicted.txt",
      wavPath: "/proj/01.wav",
      outputPath: "/tmp/a.txt",
    });
    expect(exported.line_count).toBe(2);
  });

  it("surfaces a failed preview", async () => {
    globalThis.fetch = vi.fn(async () => json({}, false, 500)) as typeof fetch;
    await expect(fetchLabelsPreview("/missing.txt")).rejects.toThrow(/Labels preview failed/);
  });
});
