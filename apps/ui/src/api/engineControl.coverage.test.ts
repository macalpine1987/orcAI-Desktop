import { afterEach, describe, expect, it, vi } from "vitest";
import { startEngine, stopEngine } from "./engineControl";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("engine control", () => {
  it("starts and stops the engine", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
    })) as typeof fetch;
    await startEngine("cpu");
    await stopEngine();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it("throws the sidecar detail when start or stop fails", async () => {
    globalThis.fetch = vi.fn(async (url: string) => ({
      ok: false,
      status: 500,
      text: async () => (String(url).includes("stop") ? "" : "gpu missing"),
    })) as typeof fetch;
    await expect(startEngine("gpu")).rejects.toThrow("gpu missing");
    await expect(stopEngine()).rejects.toThrow(/Engine stop failed/);
  });
});
