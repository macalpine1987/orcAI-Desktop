import { afterEach, describe, expect, it, vi } from "vitest";
import {
  defaultJobLogsDir,
  defaultProjectsRoot,
  defaultSpectrogramCacheDir,
  desktopDataDir,
  ensureAppDir,
  formatUserPath,
  joinAppPath,
  openAppFile,
  openAppFolder,
  sidecarLogPath,
} from "./fsPaths";

vi.mock("@tauri-apps/api/path", () => ({
  join: async (...parts: string[]) => parts.join("/"),
  homeDir: async () => "/Users/me",
  appLogDir: async () => "/Users/me/logs",
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => undefined),
}));

describe("fsPaths", () => {
  afterEach(() => {
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("joins and resolves the default folders outside the desktop shell", async () => {
    expect(await joinAppPath("a", "b")).toBe("a/b");
    expect(await joinAppPath()).toBe("");
    expect(await defaultProjectsRoot()).toBe("/tmp");
    expect(await defaultJobLogsDir()).toMatch(/orcai-desktop-logs/);
    expect(await defaultSpectrogramCacheDir()).toMatch(/spec-cache/);
    expect(await desktopDataDir()).toMatch(/\.orcai-desktop/);
    expect(await sidecarLogPath()).toMatch(/sidecar\.log/);
    expect(await formatUserPath("/tmp/proj")).toBe("/tmp/proj");
    expect(await formatUserPath("")).toBe("");
    await ensureAppDir("");
    expect(await openAppFolder("")).toBe(false);
    expect(await openAppFile("")).toBe(false);
  });

  it("asks the shell for home, logs, and a revealed folder", async () => {
    (window as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {};
    expect(await joinAppPath("/Users/me", "proj")).toBe("/Users/me/proj");
    expect(await defaultProjectsRoot()).toBe("/Users/me");
    expect(await defaultJobLogsDir()).toBe("/Users/me/logs");
    expect(await defaultSpectrogramCacheDir()).toMatch(/spec-cache/);
    expect(await desktopDataDir()).toBe("/Users/me/.orcai-desktop");
    expect(await sidecarLogPath()).toBe("/Users/me/logs/sidecar.log");
    expect(await formatUserPath("/Users/me")).toBe("~");
    expect(await formatUserPath("/Users/me/proj")).toBe("~/proj");
    expect(await formatUserPath("/elsewhere")).toBe("/elsewhere");
    await ensureAppDir("/Users/me/.orcai-desktop");
    expect(await openAppFolder("/Users/me/.orcai-desktop")).toBe(true);
    expect(await openAppFile("/Users/me/.orcai-desktop/app.db")).toBe(true);
  });
});
