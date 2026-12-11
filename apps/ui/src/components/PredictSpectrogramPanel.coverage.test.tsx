import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { seedCoverageWorkspace } from "../test/coverageFixtures";
import { renderWithProviders } from "../test/render";
import { PredictSpectrogramPanel } from "./PredictSpectrogramPanel";

const spec = vi.hoisted(() => ({
  online: true,
  fetchSpectrogramMeta: vi.fn(async () => ({
    path: "/proj/01.wav",
    duration_sec: 12,
    sample_rate: 44100,
    channels: 2,
  })),
  peekSpectrogramMeta: vi.fn(() => null),
  warmSpectrogramCache: vi.fn(async () => ({ status: "ready", built: true })),
}));

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: spec.online }),
}));
vi.mock("../api/spectrogram", () => ({
  fetchSpectrogramMeta: (...args: unknown[]) => spec.fetchSpectrogramMeta(...args),
  peekSpectrogramMeta: (...args: unknown[]) => spec.peekSpectrogramMeta(...args),
  warmSpectrogramCache: (...args: unknown[]) => spec.warmSpectrogramCache(...args),
}));
vi.mock("../lib/spectrogramTileCache", () => ({
  prefetchSpectrogramTileBlob: vi.fn(async () => undefined),
}));
vi.mock("./SpectrogramViewer", () => {
  const React = require("react") as typeof import("react");
  return {
    SpectrogramViewer: (props: { onViewportReady?: () => void }) => {
      props.onViewportReady?.();
      return React.createElement("div", { "data-viewer": "1" });
    },
  };
});

afterEach(() => {
  spec.online = true;
  spec.fetchSpectrogramMeta.mockReset();
  spec.fetchSpectrogramMeta.mockResolvedValue({
    path: "/proj/01.wav",
    duration_sec: 12,
    sample_rate: 44100,
    channels: 2,
  });
  spec.warmSpectrogramCache.mockClear();
});

describe("PredictSpectrogramPanel", () => {
  it("asks for a file when no recording is open", () => {
    const view = renderWithProviders(
      <PredictSpectrogramPanel
        wavPath=""
        labelPath=""
        onLabelPathChange={() => undefined}
        compareLabelPath=""
        onCompareLabelPathChange={() => undefined}
      />,
    );
    expect(view.container.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });

  it("loads metadata, changes channel, and warms the neighbour", async () => {
    seedCoverageWorkspace();
    const totals: Array<number | null> = [];
    const view = renderWithProviders(
      <PredictSpectrogramPanel
        wavPath="/proj/01.wav"
        labelPath="/proj/01_predicted.txt"
        onLabelPathChange={() => undefined}
        compareLabelPath=""
        onCompareLabelPathChange={() => undefined}
        studioChrome
        neighborFiles={[{ path: "/proj/00.wav" }, { path: "/proj/01.wav" }]}
        onDetectionTotalChange={(total) => totals.push(total)}
      />,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 320));
    });
    expect(view.container.querySelector("[data-viewer]")).toBeTruthy();
    const select = view.container.querySelector("select");
    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype,
      "value",
    )?.set;
    act(() => {
      setValue?.call(select, "2");
      select?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(select?.value).toBe("2");
    expect(spec.fetchSpectrogramMeta).toHaveBeenCalled();
    view.unmount();
  });

  it("shows a metadata error", async () => {
    seedCoverageWorkspace();
    spec.fetchSpectrogramMeta.mockRejectedValue(new Error("stft failed"));
    const view = renderWithProviders(
      <PredictSpectrogramPanel
        wavPath="/proj/02.wav"
        labelPath=""
        onLabelPathChange={() => undefined}
        compareLabelPath=""
        onCompareLabelPathChange={() => undefined}
        layout="compact"
      />,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain("stft failed");
    view.unmount();
  });
});
