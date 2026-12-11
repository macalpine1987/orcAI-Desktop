import { describe, expect, it } from "vitest";
import {
  HOME_RECENT_JOBS_MAX,
  homeRecentJobsVisibleCount,
} from "./homeRecentJobsVisible";

describe("homeRecentJobsVisibleCount", () => {
  it("returns 0 when there are no jobs", () => {
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 400,
        dockCollapsed: true,
        jobCount: 0,
      }),
    ).toBe(0);
  });

  it("fits available height without exceeding fit (both dock states)", () => {
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 28 + 34 * 14,
        dockCollapsed: true,
        jobCount: 20,
      }),
    ).toBe(14);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 28 + 34 * 10,
        dockCollapsed: true,
        jobCount: 20,
      }),
    ).toBe(10);
    // Tiny panel: at most 1 row (not forced MIN=4).
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 40,
        dockCollapsed: true,
        jobCount: 20,
      }),
    ).toBe(1);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 28 + 34 * 2,
        dockCollapsed: true,
        jobCount: 20,
      }),
    ).toBe(2);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 28 + 34 * 5,
        dockCollapsed: true,
        jobCount: 20,
      }),
    ).toBe(5);
  });

  it("counts a last row whose separator is only in the stride", () => {
    // 4 rows of 34px plus 3 separators of 1px, stride 35: exact fit must stay 4.
    const head = 28;
    const row = 34;
    const border = 1;
    const pitch = row + border;
    const panel = head + 4 * row + 3 * border;
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: panel,
        dockCollapsed: true,
        jobCount: 10,
        headHeightPx: head,
        rowHeightPx: pitch,
      }),
    ).toBe(3);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: panel,
        dockCollapsed: true,
        jobCount: 10,
        headHeightPx: head,
        rowHeightPx: pitch,
        rowSlackPx: border,
      }),
    ).toBe(4);
    // One pixel short of the fourth row stays at 3.
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: panel - 1,
        dockCollapsed: true,
        jobCount: 10,
        headHeightPx: head,
        rowHeightPx: pitch,
        rowSlackPx: border,
      }),
    ).toBe(3);
  });

  it("uses a measured row when the 34px estimate leaves a gap for one more", () => {
    // Default 34px row: floor((160 - 28) / 34) = 3, with leftover space.
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 160,
        dockCollapsed: true,
        jobCount: 10,
      }),
    ).toBe(3);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 160,
        dockCollapsed: true,
        jobCount: 10,
        headHeightPx: 24,
        rowHeightPx: 32,
      }),
    ).toBe(4);
  });

  it("QA-L1: expanded dock also fits panel height (no dual-mode MAX bypass)", () => {
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 80,
        dockCollapsed: false,
        jobCount: 40,
      }),
    ).toBe(1);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 28 + 34 * 7,
        dockCollapsed: false,
        jobCount: 40,
      }),
    ).toBe(7);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 28 + 34 * 20,
        dockCollapsed: false,
        jobCount: 7,
      }),
    ).toBe(7);
    expect(
      homeRecentJobsVisibleCount({
        panelHeightPx: 28 + 34 * 20,
        dockCollapsed: false,
        jobCount: 40,
      }),
    ).toBe(HOME_RECENT_JOBS_MAX);
  });
});
