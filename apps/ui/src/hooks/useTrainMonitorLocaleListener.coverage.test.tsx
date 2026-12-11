import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { useTrainMonitorLocaleListener } from "./useTrainMonitorLocaleListener";

const heard = vi.hoisted(() => ({
  handler: null as
    | ((event: { payload?: { locale?: string; localeManual?: boolean } }) => void)
    | null,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(
    async (
      _name: string,
      handler: (event: { payload?: { locale?: string; localeManual?: boolean } }) => void,
    ) => {
      heard.handler = handler;
      return () => {
        heard.handler = null;
      };
    },
  ),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ label: "train-monitor" }),
}));

function Probe() {
  const [locale, setLocale] = useState("en");
  const [manual, setManual] = useState(false);
  useTrainMonitorLocaleListener(setLocale, setManual);
  return createElement("div", null, `${locale}:${manual ? "manual" : "auto"}`);
}

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  heard.handler = null;
});

describe("useTrainMonitorLocaleListener", () => {
  it("applies a locale sent to the train monitor window", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    const view = renderWithProviders(createElement(Probe));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    act(() => {
      heard.handler?.({ payload: { locale: "nope" } });
      heard.handler?.({ payload: { locale: "ru", localeManual: true } });
    });
    expect(view.container.textContent).toBe("ru:manual");
    view.unmount();
  });
});
