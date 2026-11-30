import { describe, expect, it } from "vitest";
import {
  applyImportAudioLogToItems,
  buildImportQueueItems,
  importQueueCounts,
} from "./projectImportQueue";

describe("projectImportQueue", () => {
  it("builds queued items from paths", () => {
    const items = buildImportQueueItems([
      "/tmp/B.wav",
      "/data/a.WAV",
    ]);
    expect(items.map((i) => i.name)).toEqual(["B.wav", "a.WAV"]);
    expect(items.every((i) => i.status === "queued")).toBe(true);
  });

  it("applies import-audio log lines to per-file statuses", () => {
    const items = buildImportQueueItems([
      "/rec/a.wav",
      "/rec/b.wav",
      "/rec/c.wav",
    ]);
    const next = applyImportAudioLogToItems(items, [
      "Importing 3 file(s) into project p",
      "[1/3] a.wav",
      "  OK → a.wav",
      "[2/3] b.wav",
      "  Failed: disk full",
      "[3/3] c.wav",
    ]);
    expect(next.map((i) => i.status)).toEqual(["done", "error", "running"]);
    expect(next[1]?.error).toBe("disk full");
    const counts = importQueueCounts(next);
    expect(counts.done).toBe(1);
    expect(counts.error).toBe(1);
    expect(counts.running).toBe(1);
  });
});
