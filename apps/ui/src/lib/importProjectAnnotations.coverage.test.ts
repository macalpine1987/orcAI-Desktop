import { describe, expect, it, vi } from "vitest";
import { runProjectAnnotationsImportJob } from "./importProjectAnnotations";

const api = vi.hoisted(() => ({
  importProjectAnnotationsJob: vi.fn(async () => ({
    job: { id: "job-ann", status: "pending", command: "import" },
  })),
  waitForJobTerminal: vi.fn(async () => ({
    id: "job-ann",
    status: "completed",
    command: "import",
    result: {
      imported: [{ name: "01.txt", dest: "/proj/01.txt" }],
      failed: [],
      imported_count: 1,
      paired_count: 1,
      annotations_dir: "/proj/annotations",
      added_calls: ["SS"],
    },
  })),
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>("../api/projects");
  return { ...actual, importProjectAnnotationsJob: api.importProjectAnnotationsJob };
});

vi.mock("./waitForJob", () => ({
  waitForJobTerminal: api.waitForJobTerminal,
}));

describe("runProjectAnnotationsImportJob", () => {
  it("returns imported annotations when the job completes", async () => {
    const seen: string[] = [];
    const result = await runProjectAnnotationsImportJob("p1", ["/tmp/01.txt"], {
      onJobCreated: (job) => seen.push(job.id),
      t: (key) => key,
    });
    expect(seen).toEqual(["job-ann"]);
    expect(result.imported_count).toBe(1);
    expect(result.added_calls).toEqual(["SS"]);
  });

  it("keeps a partial import when the job is cancelled", async () => {
    api.waitForJobTerminal.mockResolvedValueOnce({
      id: "job-ann",
      status: "cancelled",
      result: { imported: [{ name: "01.txt" }], imported_count: 1, failed: [] },
    });
    const result = await runProjectAnnotationsImportJob("p1", ["/tmp/01.txt"]);
    expect(result.imported).toHaveLength(1);
  });

  it("raises when every file fails", async () => {
    api.waitForJobTerminal.mockResolvedValueOnce({
      id: "job-ann",
      status: "completed",
      result: { imported: [], failed: [{ path: "/tmp/01.txt", error: "duplicate" }] },
    });
    await expect(runProjectAnnotationsImportJob("p1", ["/tmp/01.txt"])).rejects.toThrow();
  });
});
