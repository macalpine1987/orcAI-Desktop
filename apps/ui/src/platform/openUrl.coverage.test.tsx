import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/path", () => ({
  resourceDir: async () => "/app/Contents/Resources",
  join: async (...parts: string[]) => parts.join("/"),
}));

import { bundledLegalPath, openExternalUrl } from "./openUrl";

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  invoke.mockClear();
});

describe("open external url", () => {
  it("rejects a non-http url and opens http in the browser", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    expect(await openExternalUrl("file:///tmp")).toBe(false);
    expect(await openExternalUrl("https://example.com")).toBe(true);
    expect(open).toHaveBeenCalled();
    open.mockRestore();
    expect(await bundledLegalPath("LICENSE")).toBe("");
  });

  it("asks the desktop shell to open a url and a bundled license", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    expect(await openExternalUrl("https://example.com/docs")).toBe(true);
    expect(invoke).toHaveBeenCalledWith("shell_open_url", { url: "https://example.com/docs" });
    expect(await bundledLegalPath("LICENSE")).toContain("LICENSE");
  });
});
