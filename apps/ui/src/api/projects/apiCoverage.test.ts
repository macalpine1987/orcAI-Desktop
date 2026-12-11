import { beforeEach, describe, expect, it, vi } from "vitest";
import { setSidecarBaseFromPort } from "../sidecar";
import {
  checkProjectNameAvailable,
  createProject,
  deleteProject,
  fetchProject,
  fetchProjectSummary,
  fetchProjects,
  registerProject,
  updateProject,
} from "./crud";
import {
  deleteProjectRecordings,
  fetchProjectRecordings,
  importProjectRecordingsJob,
  initProjectJob,
  startProjectInitJob,
  startProjectSyncTableJob,
} from "./recordings";
import {
  deleteProjectAnnotations,
  fetchProjectAnnotations,
  fetchProjectArtifacts,
  fetchProjectParameters,
  fetchProjectRecordingTable,
  importProjectAnnotationsJob,
  saveProjectParameters,
  setProjectRecordingChannel,
  validateProjectParameters,
} from "./studio";
import {
  checkModelCompatibility,
  exportModelDirectory,
  fetchModelDetail,
  fetchModels,
  importModelDirectory,
  peekModels,
} from "../models";

const project = {
  id: "p1",
  display_name: "Fjord",
  path: "/proj/Fjord",
  description: "",
  project_kind: "full",
  created_at: 1,
  updated_at: 2,
};

const job = {
  id: "job-1",
  command: "init",
  params: {},
  status: "pending",
  created_at: 1,
  updated_at: 1,
  log: [],
  result: null,
  error: null,
};

function ok(body: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

describe("project and model HTTP clients", () => {
  beforeEach(() => {
    setSidecarBaseFromPort(18741);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string }) => {
        const href = String(url);
        const method = init?.method ?? "GET";
        if (method === "POST" && href.endsWith("/v1/projects")) return ok(project);
        if (href.includes("/check-name")) return ok({ available: true });
        if (href.endsWith("/v1/projects")) return ok({ projects: [project] });
        if (href.includes("/summary")) return ok({ project_id: "p1", table_rows: 1 });
        if (href.includes("/recording-table/rows/")) {
          return ok({ recording: "01.wav", channel: 2, table_path: "recording_table.csv" });
        }
        if (href.includes("/recording-table")) {
          return ok({ project_id: "p1", rows: [], table_exists: false });
        }
        if (href.includes("/annotations/import")) {
          return ok({ job_id: "job-1", job });
        }
        if (href.includes("/annotations/delete")) {
          return ok({ removed: ["01.txt"], missing: [], unpaired: [] });
        }
        if (href.includes("/annotations")) return ok({ files: [] });
        if (href.includes("/artifacts")) return ok({ items: [] });
        if (href.includes("/parameters/validate")) return ok({ ok: true });
        if (href.includes("/parameters")) return ok({ text: "{}", path: "a.json" });
        if (href.includes("/recordings/import")) return ok({ job_id: "job-1", job, async: false });
        if (href.includes("/recordings/delete")) {
          return ok({ deleted: ["01.wav"], count: 1 });
        }
        if (href.includes("/recordings/sync-table")) return ok(job);
        if (href.includes("/recordings")) return ok({ recordings: [] });
        if (href.includes("/init")) return ok(job);
        if (href.includes("/v1/jobs/init")) return ok(job);
        if (href.includes("/models/detail")) return ok({ id: "m", calls: ["BR"] });
        if (href.includes("/models/compatibility")) return ok({ ok: true });
        if (href.includes("/models/import")) return ok({ model: { id: "m", name: "Net", path: "/m", kind: "trained" } });
        if (href.includes("/models/export")) return ok({ path: "/out", name: "Net" });
        if (href.includes("/v1/models")) {
          return ok({ models: [{ id: "m", name: "Net", path: "/m", kind: "builtin" }] });
        }
        if (href.includes("/v1/projects/p1")) return ok(project);
        return ok(project);
      }),
    );
  });

  it("reads and writes projects, recordings, annotations, and models", async () => {
    await expect(checkProjectNameAvailable("/proj", "Fjord", "p1", { displayNameOnly: true })).resolves.toEqual({
      available: true,
    });
    await expect(fetchProjects()).resolves.toHaveLength(1);
    await expect(fetchProject("p1")).resolves.toMatchObject({ id: "p1" });
    await expect(fetchProjectSummary("p1", { fresh: true })).resolves.toMatchObject({ project_id: "p1" });
    await expect(
      createProject({ parent_dir: "/proj", display_name: "Fjord", project_kind: "recognition" }),
    ).resolves.toMatchObject({ id: "p1" });
    await expect(registerProject("/proj/Fjord", "Fjord")).resolves.toMatchObject({ id: "p1" });
    await expect(updateProject("p1", { display_name: "Fjord", focus: "full" })).resolves.toMatchObject({
      id: "p1",
    });
    await deleteProject("p1", true);
    await expect(fetchProjectRecordings("p1")).resolves.toEqual([]);
    await expect(importProjectRecordingsJob("p1", ["/a.wav"])).resolves.toMatchObject({ async: false });
    await expect(deleteProjectRecordings("p1", { filenames: ["01.wav"] })).resolves.toMatchObject({ count: 1 });
    await expect(startProjectInitJob("p1")).resolves.toMatchObject({ id: "job-1" });
    await expect(startProjectSyncTableJob("p1", { overwrite: false })).resolves.toMatchObject({
      id: "job-1",
    });
    await expect(
      initProjectJob({ project_dir: "/proj/Fjord", project_name: "Fjord" }),
    ).resolves.toMatchObject({ command: "init" });
    await expect(fetchProjectRecordingTable("p1")).resolves.toMatchObject({ project_id: "p1" });
    await expect(setProjectRecordingChannel("p1", "01.wav", 2)).resolves.toMatchObject({ channel: 2 });
    await expect(fetchProjectAnnotations("p1")).resolves.toEqual({ files: [] });
    await expect(importProjectAnnotationsJob("p1", ["/a.txt"])).resolves.toMatchObject({ async: true });
    await expect(deleteProjectAnnotations("p1", ["01.txt"])).resolves.toMatchObject({ removed: ["01.txt"] });
    await expect(fetchProjectArtifacts("p1")).resolves.toEqual({ items: [] });
    await expect(fetchProjectParameters("p1")).resolves.toMatchObject({ text: "{}" });
    await expect(validateProjectParameters("p1", "{}")).resolves.toEqual({ ok: true });
    await expect(saveProjectParameters("p1", "{}")).resolves.toMatchObject({ text: "{}" });
    expect(peekModels("/proj/Fjord")).toBeNull();
    const models = await fetchModels("/proj/Fjord");
    expect(models).toHaveLength(1);
    expect(peekModels("/proj/Fjord")).toEqual(models);
    await expect(fetchModels("/proj/Fjord", { fresh: true })).resolves.toHaveLength(1);
    await expect(fetchModelDetail("m", "/proj/Fjord")).resolves.toMatchObject({ id: "m" });
    await expect(checkModelCompatibility("m", "/proj/Fjord")).resolves.toEqual({ ok: true });
    await expect(
      importModelDirectory({ sourceDir: "/src", projectDir: "/proj/Fjord", destName: "Net" }),
    ).resolves.toMatchObject({ model: { id: "m" } });
    await expect(
      exportModelDirectory({ modelId: "m", destParent: "/out", projectDir: "/proj/Fjord" }),
    ).resolves.toMatchObject({ name: "Net" });
  });
});
