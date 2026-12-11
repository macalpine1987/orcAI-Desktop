import { act, createElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { useShellNavigateListener } from "./useShellNavigateListener";

const heard = vi.hoisted(() => ({
  handler: null as ((event: { payload?: { path?: string } }) => void) | null,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (_name: string, handler: (event: { payload?: { path?: string } }) => void) => {
    heard.handler = handler;
    return () => {
      heard.handler = null;
    };
  }),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ label: "main" }),
}));

function Probe() {
  useShellNavigateListener();
  const loc = useLocation();
  return createElement("div", null, loc.pathname + loc.search);
}

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  heard.handler = null;
});

describe("useShellNavigateListener", () => {
  it("opens a shell path sent from another window", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    const view = renderWithProviders(
      createElement(
        MemoryRouter,
        { initialEntries: ["/"] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: "*", element: createElement(Probe) }),
        ),
      ),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    act(() => {
      heard.handler?.({ payload: { path: "relative" } });
      heard.handler?.({ payload: { path: "/help?topic=predict-queue" } });
    });
    expect(view.container.textContent).toContain("/help");
    view.unmount();
  });
});
