import { describe, expect, it } from "vitest";
import { shouldPinPresentedJob } from "./presentJob";

describe("shouldPinPresentedJob", () => {
  it("pins a live import and leaves a finished one free for the console", () => {
    expect(shouldPinPresentedJob("pending")).toBe(true);
    expect(shouldPinPresentedJob("running")).toBe(true);
    expect(shouldPinPresentedJob("completed")).toBe(false);
    expect(shouldPinPresentedJob("failed")).toBe(false);
    expect(shouldPinPresentedJob("cancelled")).toBe(false);
  });
});
