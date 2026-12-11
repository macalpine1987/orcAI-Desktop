import { useLayoutEffect, type RefObject } from "react";
import { useHeaderNoticeSlot } from "../ui/saveNotice";

/** Shift from the lane center toward the header center, without leaving the lane. */
export function headerNoticeShiftPx(input: {
  rowWidth: number;
  laneLeft: number;
  laneWidth: number;
  noticeWidth: number;
}): number {
  const laneLeft = input.laneLeft;
  const laneWidth = input.laneWidth;
  const noticeWidth = Math.min(Math.max(input.noticeWidth, 0), Math.max(laneWidth, 0));
  if (laneWidth <= 0 || noticeWidth <= 0) return 0;
  const minLeft = laneLeft;
  const maxLeft = laneLeft + laneWidth - noticeWidth;
  if (maxLeft <= minLeft) return 0;
  const idealLeft = (input.rowWidth - noticeWidth) / 2;
  const left = Math.min(Math.max(idealLeft, minLeft), maxLeft);
  const laneCenterLeft = laneLeft + (laneWidth - noticeWidth) / 2;
  return Math.round(left - laneCenterLeft);
}

/** Keeps the chip on the header center and inside the lane as the window or text changes. */
export function useHeaderNoticeCenter(
  laneRef: RefObject<HTMLElement | null>,
): void {
  const { activeNotice } = useHeaderNoticeSlot();
  useLayoutEffect(() => {
    const lane = laneRef.current;
    if (!lane) return;
    const apply = () => {
      const notice = lane.querySelector<HTMLElement>(".mat-shell-header-notice");
      const row = lane.parentElement;
      if (!notice || !row) return;
      const rowBox = row.getBoundingClientRect();
      const laneBox = lane.getBoundingClientRect();
      const shift = headerNoticeShiftPx({
        rowWidth: rowBox.width,
        laneLeft: laneBox.left - rowBox.left,
        laneWidth: laneBox.width,
        noticeWidth: notice.offsetWidth,
      });
      notice.style.setProperty("--header-notice-shift", `${shift}px`);
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(lane);
    if (lane.parentElement) observer.observe(lane.parentElement);
    const notice = lane.querySelector(".mat-shell-header-notice");
    if (notice) observer.observe(notice);
    return () => observer.disconnect();
  }, [laneRef, activeNotice]);
}
