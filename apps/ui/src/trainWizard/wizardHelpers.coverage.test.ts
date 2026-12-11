import { describe, expect, it } from "vitest";
import { WIZARD_STEP_IDS } from "./types";
import { emptyAnnotationsFallback, stepIndex, wizardErrorMessage } from "./wizardHelpers";

describe("wizard helpers", () => {
  it("indexes steps and hides abort errors", () => {
    expect(stepIndex(WIZARD_STEP_IDS[0]!)).toBe(0);
    expect(emptyAnnotationsFallback("p1").project_id).toBe("p1");
    const t = (key: string) => key;
    expect(wizardErrorMessage(new DOMException("aborted", "AbortError"), t)).toBeNull();
    expect(wizardErrorMessage(new Error("   "), t, "saved fallback")).toBe("saved fallback");
    expect(wizardErrorMessage(new Error("disk full"), t)).toContain("disk full");
  });
});
