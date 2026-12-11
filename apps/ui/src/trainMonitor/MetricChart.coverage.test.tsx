import { describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { renderWithProviders } from "../test/render";
import { MetricChart, trainMetricKey } from "./MetricChart";

function stubCanvas() {
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    arc: vi.fn(),
    fillText: vi.fn(),
    setLineDash: vi.fn(),
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    strokeStyle: "",
    fillStyle: "",
    font: "",
    textAlign: "left",
    textBaseline: "middle",
  };
  vi.spyOn(window.HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  return ctx;
}

describe("MetricChart", () => {
  it("draws train and validation series and names the train key", async () => {
    expect(trainMetricKey("val_MBA")).toBe("MBA");
    stubCanvas();
    await i18n.changeLanguage("ru");
    const view = renderWithProviders(
      <MetricChart
        train={[0.4]}
        val={[0.2, 0.2, 0.2, 0.2, 0.2, 0.2]}
        best={0.2}
        bestEpoch={1}
        monitor="val_MBA"
        trainLabel="MBA"
        provisionalTrain={0.28}
        liveEpoch={4}
      />,
    );
    expect(view.container.querySelector("canvas")).toBeTruthy();
    expect(view.container.textContent).toMatch(/МЕТРИКА|эпох/i);
    view.unmount();

    await i18n.changeLanguage("en");
    const wide = renderWithProviders(
      <MetricChart
        train={[0.9, 0.7, 0.5, 0.4, 0.3, 0.2]}
        val={[0.8, 0.6, 0.55, 0.5, 0.48, 0.47]}
        best={null}
        bestEpoch={null}
        monitor="val_loss"
        trainLabel="loss"
        provisionalTrain={null}
      />,
    );
    expect(wide.container.textContent).toMatch(/METRIC/);
    wide.unmount();

    const empty = renderWithProviders(
      <MetricChart
        train={[]}
        val={[Number.NaN]}
        best={null}
        bestEpoch={null}
        monitor=""
        trainLabel="MBA"
        provisionalTrain={null}
      />,
    );
    expect(empty.container.querySelector(".tm-chart-empty")).toBeTruthy();
    empty.unmount();
  });
});
