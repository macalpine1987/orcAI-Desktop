import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { PredictFilterHistogram } from "./PredictFilterHistogram";

describe("PredictFilterHistogram", () => {
  it("drags a duration brush and clears it on double click", () => {
    const onChange = vi.fn();
    const onGesture = vi.fn();
    const proto = window.HTMLElement.prototype;
    proto.setPointerCapture = () => undefined;
    proto.releasePointerCapture = () => undefined;
    proto.hasPointerCapture = () => true;
    const view = renderWithProviders(
      <PredictFilterHistogram
        bins={[
          { start: 0, end: 0.5, count: 2, keep: 2 },
          { start: 0.5, end: 1, count: 4, keep: 1 },
          { start: 1, end: 1.5, count: 1, keep: 0 },
        ]}
        tails={[{ start: 1.5, end: null, count: 1, keep: 0 }]}
        min={0.4}
        max={1.2}
        span={2}
        binWidth={0.5}
        color="#7dffa3"
        minLabel={(n) => `min ${n}`}
        maxLabel={(n) => `max ${n}`}
        axisLabel="s"
        countAxisLabel="n"
        formatSeconds={(n) => n.toFixed(1)}
        scaleLabel={(n) => n}
        tailRangeLabel={(from, to) => `${from}–${to}`}
        tailOpenLabel={(from) => `${from}+`}
        binTip={(bin) => `${bin.count}`}
        legendKeep="keep"
        legendDrop="drop"
        hint="drag"
        brushLabel="brush"
        onChange={onChange}
        onGesture={onGesture}
      />,
    );
    const canvas = view.container.querySelector(".predict-filter-m05-hist-canvas");
    if (canvas) {
      canvas.getBoundingClientRect = () =>
        ({
          left: 0,
          top: 0,
          width: 200,
          height: 80,
          right: 200,
          bottom: 80,
          x: 0,
          y: 0,
          toJSON() {
            return {};
          },
        }) as DOMRect;
    }
    const body = view.container.querySelector(".predict-filter-m05-hist-body");
    const bar = view.container.querySelector(".predict-filter-m05-hist-bar");
    act(() => {
      bar?.dispatchEvent(
        new window.PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 20, pointerId: 1 }),
      );
      body?.dispatchEvent(
        new window.PointerEvent("pointermove", { bubbles: true, clientX: 80, pointerId: 1 }),
      );
      body?.dispatchEvent(
        new window.PointerEvent("pointerup", { bubbles: true, clientX: 80, pointerId: 1 }),
      );
      body?.dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true }));
    });
    expect(onGesture).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalled();
    view.unmount();
  });
});
