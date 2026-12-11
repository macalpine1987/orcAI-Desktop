import { afterEach, describe, expect, it, vi } from "vitest";
import { createRecordingTableJob, fetchRecordingTablePreview } from "./recordings";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("recordings api", () => {
  it("creates a table job and previews rows", async () => {
    globalThis.fetch = vi.fn(async (url: string) => {
      if (String(url).includes("preview")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            path: "/proj/recording_table.csv",
            row_count: 1,
            columns: ["filename"],
            preview: [{ filename: "01.wav" }],
          }),
          text: async () => "",
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: "job-table", status: "pending" }),
        text: async () => "",
      };
    }) as typeof fetch;

    const job = await createRecordingTableJob({
      base_dir_recording: "/proj/recordings",
      overwrite: true,
    });
    expect(job.id).toBe("job-table");
    const preview = await fetchRecordingTablePreview("/proj/recording_table.csv");
    expect(preview.row_count).toBe(1);
  });

  it("surfaces create and preview failures", async () => {
    globalThis.fetch = vi.fn(async (url: string) => ({
      ok: false,
      status: String(url).includes("preview") ? 404 : 500,
      json: async () => ({}),
      text: async () => "missing",
    })) as typeof fetch;
    await expect(
      createRecordingTableJob({ base_dir_recording: "/missing" }),
    ).rejects.toThrow(/create-recording-table failed/);
    await expect(fetchRecordingTablePreview("/missing.csv")).rejects.toThrow(/Preview failed/);
  });
});
