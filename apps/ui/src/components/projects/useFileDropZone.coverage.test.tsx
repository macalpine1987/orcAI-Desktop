import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { useFileDropZone } from "./useFileDropZone";

const drag = vi.hoisted(() => ({
  handler: null as ((event: { payload: Record<string, unknown> }) => void) | null,
}));

vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({
    onDragDropEvent: (handler: (event: { payload: Record<string, unknown> }) => void) => {
      drag.handler = handler;
      return Promise.resolve(() => {
        drag.handler = null;
      });
    },
  }),
}));

function Probe({ enabled }: { enabled: boolean }) {
  const [paths, setPaths] = useState<string[]>([]);
  const zone = useFileDropZone({
    enabled,
    onDropPaths: (next) => setPaths(next),
  });
  return createElement(
    "div",
    { ref: zone.zoneRef, "data-active": zone.active ? "1" : "0", ...zone.dropProps },
    createElement(
      "button",
      {
        onClick: () =>
          zone.dropProps.onDrop?.({
            preventDefault() {},
            stopPropagation() {},
            dataTransfer: { files: [{ path: "/tmp/01.wav" }] },
          } as never),
      },
      "html-drop",
    ),
    createElement("span", null, paths.join(",")),
  );
}

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  drag.handler = null;
});

describe("useFileDropZone", () => {
  it("accepts an HTML drop and a Tauri drop inside the zone", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    const view = renderWithProviders(createElement(Probe, { enabled: true }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    act(() => {
      drag.handler?.({
        payload: { type: "enter", position: { x: 0, y: 0 }, paths: [] },
      });
    });
    expect(view.container.querySelector("[data-active]")?.getAttribute("data-active")).toBe("1");
    act(() => {
      drag.handler?.({
        payload: { type: "drop", position: { x: 0, y: 0 }, paths: ["/tmp/02.wav", " "] },
      });
    });
    expect(view.container.textContent).toContain("/tmp/02.wav");
    const button = view.container.querySelector("button");
    act(() => {
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });
    expect(view.container.textContent).toContain("/tmp/01.wav");
    act(() => {
      drag.handler?.({ payload: { type: "leave", position: { x: 0, y: 0 }, paths: [] } });
    });
    view.unmount();
  });

  it("ignores drops while the zone is disabled", () => {
    const view = renderWithProviders(createElement(Probe, { enabled: false }));
    const button = view.container.querySelector("button");
    act(() => {
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });
    expect(view.container.textContent).not.toContain(".wav");
    view.unmount();
  });
});
