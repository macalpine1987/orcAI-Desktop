import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { headerNoticeShiftPx } from "./headerNoticeCenter";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

describe("header notice center", () => {
  it("keeps a short chip on the header center when the lane is off-center", () => {
    const rowWidth = 1000;
    const laneLeft = 180;
    const laneWidth = 420;
    const noticeWidth = 200;
    const shift = headerNoticeShiftPx({
      rowWidth,
      laneLeft,
      laneWidth,
      noticeWidth,
    });
    const laneCenterLeft = laneLeft + (laneWidth - noticeWidth) / 2;
    const left = laneCenterLeft + shift;
    expect(left + noticeWidth / 2).toBe(rowWidth / 2);
  });

  it("stops at the project side instead of covering it", () => {
    const shift = headerNoticeShiftPx({
      rowWidth: 1000,
      laneLeft: 160,
      laneWidth: 360,
      noticeWidth: 300,
    });
    const laneCenterLeft = 160 + (360 - 300) / 2;
    const left = laneCenterLeft + shift;
    expect(left).toBeGreaterThanOrEqual(160);
    expect(left + 300).toBeLessThanOrEqual(160 + 360);
  });

  it("does not shift a chip that already fills the lane", () => {
    expect(
      headerNoticeShiftPx({
        rowWidth: 1000,
        laneLeft: 200,
        laneWidth: 400,
        noticeWidth: 400,
      }),
    ).toBe(0);
  });

  it("is applied from the header lane", () => {
    const shell = readFileSync(
      join(repo, "apps/ui/src/layout/AppShell.tsx"),
      "utf8",
    );
    const css = readFileSync(
      join(repo, "apps/ui/src/styles/header-notice.css"),
      "utf8",
    );
    expect(shell).toContain("useHeaderNoticeCenter");
    expect(css).toContain("translateX(var(--header-notice-shift, 0px))");
  });
});
