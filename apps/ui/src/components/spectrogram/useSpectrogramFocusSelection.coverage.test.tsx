import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import type { LabelsPreview } from "../../api/labels";
import { useSpectrogramFocusSelection } from "./useSpectrogramFocusSelection";

const labels: LabelsPreview = {
  path: "/proj/01_predicted.txt",
  wav_path: "/proj/01.wav",
  delta_t: 0.01,
  time_unit: "seconds",
  segment_count: 1,
  labels: { SS: 1 },
  segments: [{ start: 1, stop: 2, label: "SS", mean_p: 0.8, label_source: "pred" }],
};

function Harness() {
  const [playhead, setPlayhead] = useState(0);
  const [selected, setSelected] = useState<string>("");
  const [hint, setHint] = useState<string | null>(null);
  const drag = useRef<{ pointerId: number; anchorSec: number } | null>(null);
  const focus = useSpectrogramFocusSelection({
    wavPath: "/proj/01.wav",
    projectScope: "p1",
    duration: 60,
    showSpectrogram: true,
    studioChrome: false,
    focusNav: { t0: 4, t1: 6, label: "WH", nonce: "1" },
    primaryLabels: labels,
    labelDeltaT: 0.01,
    labelTimeUnit: "seconds",
    viewStart: 0,
    setViewStart: () => undefined,
    viewSpan: 20,
    setViewSpan: () => undefined,
    segmentIndex: 0,
    setSegmentIndex: () => undefined,
    playheadSec: playhead,
    setPlayheadSec: setPlayhead,
    selectedSegment: selected ? { t0: 4, t1: 6, label: selected } : null,
    setSelectedSegment: (next) => {
      const value = typeof next === "function" ? next(null) : next;
      setSelected(value?.label ?? "");
    },
    setSegmentHint: setHint,
    timeSelection: { t0: 1, t1: 3 },
    setTimeSelection: () => undefined,
    timeSelectionDraft: null,
    setTimeSelectionDraft: () => undefined,
    loopRegion: null,
    setLoopRegion: () => undefined,
    setTileError: () => undefined,
    setTileFetchWindow: () => undefined,
    timeDragRef: drag,
  });
  return (
    <div>
      <span data-head>{playhead}</span>
      <span data-sel>{selected}</span>
      <span data-hint>{hint ?? ""}</span>
      <button
        type="button"
        onClick={() =>
          focus.onSegmentClick({
            start: 8,
            stop: 9,
            label: "SS",
            source: "primary",
          } as never)
        }
      >
        seg
      </button>
    </div>
  );
}

describe("useSpectrogramFocusSelection", () => {
  it("focuses a detection from navigation and from a segment click", async () => {
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-sel]")?.textContent).toBe("WH");
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    expect(view.container.querySelector("[data-hint]")?.textContent?.length).toBeGreaterThan(0);
    await act(async () => {
      document.body.dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true }));
    });
    view.unmount();
  });
});
