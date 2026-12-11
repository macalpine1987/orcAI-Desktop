import { afterEach, describe, expect, it, vi } from "vitest";
import { coveragePipeline } from "../../test/coverageFixtures";
import { calculateProjectSnippets, fetchProjectPipeline } from "./pipeline";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("pipeline api", () => {
  it("loads a fresh board and a snippet estimate", async () => {
    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const href = String(url);
      if (href.includes("snippet-calculator")) {
        expect(init?.method).toBe("POST");
        return {
          ok: true,
          json: async () => ({
            project_id: "p1",
            source: "estimate",
            batch_size: 16,
            splits: {
              train: { total: 1, labelled: 1, kept: 1, measured: null, available: 1, max: 1, suggested: 1 },
              val: { total: 1, labelled: 1, kept: 1, measured: null, available: 1, max: 1, suggested: 1 },
              test: { total: 1, labelled: 1, kept: 1, measured: null, available: 1, max: 1, suggested: 1 },
            },
          }),
          text: async () => "",
        };
      }
      expect(href).toContain("fresh=true");
      return { ok: true, json: async () => coveragePipeline(), text: async () => "" };
    }) as typeof fetch;
    const board = await fetchProjectPipeline("p1", { fresh: true });
    expect(board.steps.length).toBeGreaterThan(0);
    const calc = await calculateProjectSnippets("p1", {
      calls: ["SS"],
      equivalences: {},
      snippets: { SS: 1 },
      batch_size: 16,
    });
    expect(calc.batch_size).toBe(16);
  });

  it("rejects a missing pipeline", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 404,
      statusText: "Missing",
      text: async () => JSON.stringify({ detail: "no pipeline" }),
      json: async () => ({}),
    })) as typeof fetch;
    await expect(fetchProjectPipeline("missing")).rejects.toThrow("no pipeline");
    await expect(
      calculateProjectSnippets("missing", {
        calls: ["SS"],
        equivalences: {},
        snippets: {},
        batch_size: 8,
      }),
    ).rejects.toThrow("no pipeline");
  });
});
