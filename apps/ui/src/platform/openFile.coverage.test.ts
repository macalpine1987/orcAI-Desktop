import { describe, expect, it } from "vitest";
import { inferWavFromLabelPath, resolveOpenFilePath } from "./openFile";

describe("open file routes", () => {
  it("maps wav, prediction, filter, and csv paths", () => {
    expect(inferWavFromLabelPath("/rec/01_c1_isl_predicted.txt")).toBe("/rec/01.wav");
    expect(inferWavFromLabelPath("/rec/01_filtered.txt")).toBe("/rec/01.wav");
    expect(inferWavFromLabelPath("/rec/01_predicted.txt")).toBe("/rec/01.wav");
    expect(inferWavFromLabelPath("/rec/notes.txt")).toBeNull();
    expect(resolveOpenFilePath("  ")).toBeNull();
    expect(resolveOpenFilePath("/rec/01.wav")?.route).toBe("/predict");
    expect(resolveOpenFilePath("/rec/01_c1_isl_predicted.txt")?.state.tab).toBe("results");
    expect(resolveOpenFilePath("/rec/notes.txt")?.state.wavPath).toBeUndefined();
    expect(resolveOpenFilePath("/proj/recording_table.csv")?.route).toBe("/projects");
    expect(resolveOpenFilePath("/proj/other.csv")?.state.recordingKind).toBe("csv");
    expect(resolveOpenFilePath("/proj/readme.md")).toBeNull();
  });
});
