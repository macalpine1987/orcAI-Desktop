import { describe, expect, it } from "vitest";
import { loadedProjectStillCurrent } from "./useProjectStudioLoaders";

describe("loadedProjectStillCurrent", () => {
  it("keeps a reload of the project that is still open and active", () => {
    expect(loadedProjectStillCurrent("a", "a", "a")).toBe(true);
  });

  it("drops a reload after the studio selection moved on", () => {
    expect(loadedProjectStillCurrent("a", "b", "b")).toBe(false);
  });

  it("does not let the open studio steal back a project the user just left", () => {
    expect(loadedProjectStillCurrent("a", "a", "b")).toBe(false);
  });

  it("still accepts the open project when nothing is active yet", () => {
    expect(loadedProjectStillCurrent("a", "a", null)).toBe(true);
  });
});
