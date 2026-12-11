import { afterEach, describe, expect, it, vi } from "vitest";

const emitTo = vi.hoisted(() => vi.fn(async () => undefined));
const windowApi = vi.hoisted(() => ({
  label: "main",
  main: {
    show: vi.fn(async () => undefined),
    setFocus: vi.fn(async () => undefined),
  } as { show: () => Promise<void>; setFocus: () => Promise<void> } | null,
}));

vi.mock("@tauri-apps/api/event", () => ({ emitTo, listen: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ label: windowApi.label }),
}));
vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: {
    getByLabel: vi.fn(async () => windowApi.main),
  },
}));

import { openHelpInMainShell, openPathInMainShell } from "./shellNavigate";

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  windowApi.label = "main";
  windowApi.main = {
    show: vi.fn(async () => undefined),
    setFocus: vi.fn(async () => undefined),
  };
  emitTo.mockClear();
});

describe("shell navigate", () => {
  it("assigns a path in the browser and from the main window", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => undefined);
    await openPathInMainShell("predict");
    expect(assign).toHaveBeenCalledWith("/predict");
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    await openHelpInMainShell("predict-queue");
    expect(assign.mock.calls.at(-1)?.[0]).toContain("/help");
    assign.mockRestore();
  });

  it("emits to the main window from the train monitor", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    windowApi.label = "train-monitor";
    await openPathInMainShell("/models");
    expect(emitTo).toHaveBeenCalled();
    expect(windowApi.main?.setFocus).toHaveBeenCalled();
    windowApi.main = null;
    await openPathInMainShell("/jobs");
    expect(emitTo).toHaveBeenCalledTimes(2);
  });
});
