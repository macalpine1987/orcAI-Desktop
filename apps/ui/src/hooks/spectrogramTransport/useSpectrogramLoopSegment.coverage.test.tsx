import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import type { TimeRangeSec } from "../../lib/spectrogramTimeRange";
import { useSpectrogramLoopSegment } from "./useSpectrogramLoopSegment";

function Harness({ hand = false }: { hand?: boolean }) {
  const seekAreaRef = useRef<HTMLDivElement | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [viewStart, setViewStart] = useState(0);
  const [selection, setSelection] = useState<TimeRangeSec | null>({ t0: 1, t1: 4 });
  const [loop, setLoop] = useState<TimeRangeSec | null>(null);
  const segment = useSpectrogramLoopSegment({
    duration: 60,
    viewStart,
    setViewStart,
    viewSpan: 20,
    setSegmentIndex: () => undefined,
    setPlayheadSec: setPlayhead,
    flushTileFetch: vi.fn(),
    handPanArmed: hand,
    seekAreaRef,
    visibleSpan: 20,
    timeSelection: selection,
    setTimeSelection: setSelection,
    setTimeSelectionDraft: () => undefined,
    loopRegion: loop,
    setLoopRegion: setLoop,
  });
  return (
    <div>
      <div
        ref={seekAreaRef}
        data-seek
        onPointerDown={segment.onSeekPointerDown}
        onPointerMove={segment.onSeekPointerMove}
        onPointerUp={segment.onSeekPointerUp}
        onClick={(event) => segment.onSeekClick(event)}
      />
      <button type="button" onClick={segment.handleLoopRegionToggle}>
        loop
      </button>
      <button type="button" onClick={segment.clearLoop}>
        clear
      </button>
      <span data-head>{playhead}</span>
      <span data-loop>{loop ? "1" : "0"}</span>
      <span data-start>{viewStart}</span>
    </div>
  );
}

function arm(view: { container: HTMLElement }) {
  const el = view.container.querySelector("[data-seek]") as HTMLDivElement;
  el.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 200,
      height: 40,
      right: 200,
      bottom: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  el.setPointerCapture = () => undefined;
  el.releasePointerCapture = () => undefined;
  el.hasPointerCapture = () => true;
  return el;
}

describe("useSpectrogramLoopSegment", () => {
  it("drags a time range and turns it into a loop", () => {
    const view = renderWithProviders(<Harness />);
    const el = arm(view);
    act(() => {
      el.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          pointerId: 1,
          clientX: 20,
        }),
      );
      el.dispatchEvent(
        new window.PointerEvent("pointermove", {
          bubbles: true,
          pointerId: 1,
          clientX: 80,
        }),
      );
      el.dispatchEvent(
        new window.PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 1,
          clientX: 80,
        }),
      );
    });
    expect(Number(view.container.querySelector("[data-head]")?.textContent)).toBeGreaterThan(0);
    act(() => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    expect(view.container.querySelector("[data-loop]")?.textContent).toBe("1");
    view.unmount();
  });

  it("pans the view while the hand tool is armed", () => {
    const view = renderWithProviders(<Harness hand />);
    const el = arm(view);
    act(() => {
      el.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          pointerId: 2,
          clientX: 100,
        }),
      );
      el.dispatchEvent(
        new window.PointerEvent("pointermove", {
          bubbles: true,
          pointerId: 2,
          clientX: 40,
        }),
      );
      el.dispatchEvent(
        new window.PointerEvent("pointerup", {
          bubbles: true,
          pointerId: 2,
          clientX: 40,
        }),
      );
    });
    expect(Number(view.container.querySelector("[data-start]")?.textContent)).toBeGreaterThan(0);
    view.unmount();
  });
});
