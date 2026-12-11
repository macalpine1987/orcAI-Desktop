import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string) => {
    if (cmd === "sidecar_is_running") return true;
    if (cmd === "sidecar_get_port") return 18741;
    return undefined;
  }),
}));

import {
  invokeSidecarEngineStart,
  invokeSidecarGetPort,
  invokeSidecarIsRunning,
  invokeSidecarStart,
  invokeSidecarStop,
} from "./sidecarControl";

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

describe("sidecar control", () => {
  it("refuses start outside the desktop app and stops as a no-op", async () => {
    await expect(invokeSidecarStart()).rejects.toThrow(/desktop app/);
    await expect(invokeSidecarEngineStart("cpu")).rejects.toThrow(/desktop app/);
    await invokeSidecarStop();
    expect(await invokeSidecarIsRunning()).toBe(false);
    expect(await invokeSidecarGetPort()).toBeNull();
  });

  it("forwards start, stop, port, and engine start inside Tauri", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    await invokeSidecarStart({ port: 18741, specCacheDir: "/cache", jobLogsDir: "" });
    await invokeSidecarStop();
    expect(await invokeSidecarIsRunning()).toBe(true);
    expect(await invokeSidecarGetPort()).toBe(18741);
    await invokeSidecarEngineStart("gpu");
  });
});
