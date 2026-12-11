import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchFilterDefaults,
  fetchFilterPreview,
  readTextFile,
  writeTextFile,
} from "./filterPreview";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("filter preview api", () => {
  it("reads defaults, a preview, and text files", async () => {
    globalThis.fetch = vi.fn(async (url: string, init?: { method?: string }) => {
      const href = String(url);
      if (href.includes("defaults")) {
        return { ok: true, status: 200, json: async () => ({ limits: { default: [0.1, 2] } }), text: async () => "" };
      }
      if (href.includes("preview")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            total: { found: 2, keep: 1, drop: 1 },
            classes: [],
            files_ok: 1,
            files_missing: [],
          }),
          text: async () => "",
        };
      }
      if (href.includes("read-text")) {
        return { ok: true, status: 200, json: async () => ({ content: "hello" }), text: async () => "" };
      }
      if (init?.method === "PUT") {
        return { ok: true, status: 200, json: async () => ({ path: "/tmp/out.txt" }), text: async () => "" };
      }
      return { ok: false, status: 500, json: async () => ({}), text: async () => "no" };
    }) as typeof fetch;
    expect(await fetchFilterDefaults()).toMatchObject({ default: [0.1, 2] });
    const preview = await fetchFilterPreview({
      predictedLabels: ["/proj/01_predicted.txt"],
      limits: { default: [0.1, 2] } as never,
    });
    expect(preview.total.keep).toBe(1);
    expect(await readTextFile("/tmp/a.txt")).toBe("hello");
    expect(await writeTextFile("/tmp/out.txt", "x")).toBe("/tmp/out.txt");
  });

  it("returns null when a text file is missing", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => "",
    })) as typeof fetch;
    expect(await readTextFile("/missing")).toBeNull();
  });
});
