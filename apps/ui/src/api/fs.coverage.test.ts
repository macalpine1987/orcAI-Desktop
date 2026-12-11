import { afterEach, describe, expect, it, vi } from "vitest";
import { pathExists, resolveOrcaiParameterPath } from "./fs";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("fs api", () => {
  it("reads existence and the project parameter path", async () => {
    globalThis.fetch = vi.fn(async (url: string) => {
      if (String(url).includes("orcai-parameter")) {
        return {
          ok: true,
          json: async () => ({ path: "  /proj/Fjord_orcai_parameter.json  ", exists: true }),
          text: async () => "",
        };
      }
      return { ok: true, json: async () => ({ exists: true }), text: async () => "" };
    }) as typeof fetch;
    expect(await pathExists("/proj/01.wav")).toBe(true);
    expect(await resolveOrcaiParameterPath("/proj")).toBe("/proj/Fjord_orcai_parameter.json");
  });

  it("returns false and null when the sidecar rejects the path", async () => {
    globalThis.fetch = vi.fn(async (url: string) => ({
      ok: String(url).includes("orcai-parameter"),
      json: async () => ({ path: "  ", exists: false }),
      text: async () => "",
    })) as typeof fetch;
    expect(await pathExists("/missing")).toBe(false);
    expect(await resolveOrcaiParameterPath("/missing")).toBeNull();
  });
});
