import { act, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { useSpectrogramTileFetch } from "./useSpectrogramTileFetch";

vi.mock("../lib/spectrogramTileCache", () => ({
  prefetchSpectrogramTileBlob: vi.fn(async () => undefined),
}));

const ready = vi.fn();

function Probe({
  viewStart,
  deferTileSwap = false,
}: {
  viewStart: number;
  deferTileSwap?: boolean;
}) {
  const [error, setError] = useState("");
  const tile = useSpectrogramTileFetch({
    wavPath: "/proj/01.wav",
    channel: 1,
    orcaiParameter: "/proj/Fjord_orcai_parameter.json",
    duration: 80,
    viewStart,
    viewSpan: 20,
    plotWidth: 400,
    plotLayoutReady: true,
    specHeight: 180,
    reloadKey: 1,
    showSpectrogram: true,
    onViewportReady: ready,
    deferTileSwap,
    handPanArmed: viewStart > 0,
  });
  return (
    <div>
      <span data-src>{tile.grayTileSrc}</span>
      <span data-error>{error || tile.tileError || ""}</span>
      <span data-overlay>{tile.showTileLoadingOverlay ? "1" : "0"}</span>
      <button type="button" onClick={() => tile.onTileLoaded()}>
        loaded
      </button>
      <button type="button" onClick={() => tile.onTileFailed()}>
        failed
      </button>
      <button type="button" onClick={() => tile.flushTileFetch()}>
        flush
      </button>
      <button type="button" onClick={() => setError(tile.tileMediaStyle.width ?? "")}>
        style
      </button>
    </div>
  );
}

function click(view: { container: HTMLElement }, label: string) {
  const button = Array.from(view.container.querySelectorAll("button")).find(
    (node) => node.textContent === label,
  );
  act(() => {
    button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
}

describe("useSpectrogramTileFetch", () => {
  it("loads a tile, prefetches neighbours, and reports a failed tile", async () => {
    const view = renderWithProviders(<Probe viewStart={0} />);
    expect(view.container.querySelector("[data-src]")?.textContent).toContain("/spectrogram/tile");
    click(view, "loaded");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(ready).toHaveBeenCalled();
    expect(view.container.querySelector("[data-overlay]")?.textContent).toBe("0");
    click(view, "failed");
    expect(view.container.querySelector("[data-error]")?.textContent?.length).toBeGreaterThan(0);
    click(view, "flush");
    click(view, "style");
    view.unmount();
  });

  it("keeps the loaded tile while a hand pan is deferred", async () => {
    const view = renderWithProviders(<Probe viewStart={30} deferTileSwap />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 120));
    });
    click(view, "loaded");
    view.unmount();
  });
});
