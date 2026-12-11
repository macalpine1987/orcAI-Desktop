import { describe, expect, it } from "vitest";
import { recordingTableExcludePatterns } from "./recordingTableExclude";

describe("recordingTableExcludePatterns", () => {
  it("returns nothing when both fields are empty", () => {
    expect(recordingTableExcludePatterns("  ", null)).toBeUndefined();
    expect(recordingTableExcludePatterns("", "  ")).toBeUndefined();
  });

  it("turns comma-separated fragments into a JSON array", () => {
    expect(recordingTableExcludePatterns(" noise, test , ", null)).toBe(
      '["noise","test"]',
    );
  });

  it("prefers a chosen JSON file over typed names", () => {
    expect(
      recordingTableExcludePatterns("noise", "/tmp/skip.json"),
    ).toBe("/tmp/skip.json");
  });
});
