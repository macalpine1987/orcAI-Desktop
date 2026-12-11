import { beforeEach, describe, expect, it } from "vitest";
import type { ProjectRecord } from "../api/projects";
import { coverageProject } from "../test/coverageFixtures";
import { loadWorkspace, saveWorkspace } from "./storage";
import type { PredictQueue, PredictQueueFile } from "./predictQueueTypes";
import {
  activePredictFile,
  adoptPendingPredictQueue,
  loadPredictQueue,
  patchPredictQueue,
  patchPredictQueueFile,
  persistPredictQueue,
  queueFromNavigation,
  runningPredictFile,
  setActivePredictFile,
} from "./predictQueueBuildPersist";

function wav(name: string, patch: Partial<PredictQueueFile> = {}): PredictQueueFile {
  return {
    name,
    path: `/proj/Fjord/recordings/${name}`,
    kind: "wav",
    bit_depth: 16,
    sample_rate_hz: 22050,
    duration_sec: 10,
    status: "pending",
    ...patch,
  };
}

function queue(files: PredictQueueFile[], patch: Partial<PredictQueue> = {}): PredictQueue {
  return {
    projectId: "p1",
    projectDir: "/proj/Fjord",
    projectName: "Fjord",
    files,
    activeFileName: files[0]?.name ?? null,
    selectedNames: files.map((file) => file.name),
    ...patch,
  };
}

describe("predict queue build and persist", () => {
  beforeEach(() => {
    saveWorkspace({
      activeProjectId: "p1",
      projectDir: "/proj/Fjord",
      projectName: "Fjord",
      predictQueue: null,
      pendingPredictQueue: null,
    });
  });

  it("builds a queue from navigation and ignores a csv-only handoff", () => {
    expect(queueFromNavigation(null, { activeProjectId: null, projectDir: null, projectName: null })).toBeNull();
    expect(
      queueFromNavigation(
        { recordingPath: "C:\\recs\\table.CSV" },
        { activeProjectId: "p1", projectDir: "/proj/Fjord", projectName: "Fjord" },
      ),
    ).toBeNull();

    persistPredictQueue(queue([wav("00.wav")]));
    const next = queueFromNavigation(
      {
        recordingPath: "C:\\recs\\01.wav",
        labelPath: "/labels/01.txt",
        compareLabelPath: "/labels/01b.txt",
      },
      { activeProjectId: "p1", projectDir: "/proj/Fjord", projectName: "Fjord" },
    );
    expect(next?.files.map((file) => file.name)).toEqual(["00.wav", "01.wav"]);
    expect(next?.files[1]?.labelPath).toBe("/labels/01.txt");
    expect(next?.activeFileName).toBe("01.wav");

    const fresh = queueFromNavigation(
      { wavPath: "/tmp/02.wav" },
      { activeProjectId: null, projectDir: null, projectName: null },
    );
    expect(fresh?.files[0]?.name).toBe("02.wav");
    expect(fresh?.projectId).toBe("");
  });

  it("drops invalid rows, resets a running file, and keeps an explicit selection", () => {
    saveWorkspace({
      predictQueue: {
        projectId: "p1",
        projectDir: "/proj/Fjord",
        files: [
          wav("01.wav", { status: "running", kind: undefined }),
          { name: "bad.wav" },
          { path: "/tmp/x.wav", name: "x.wav", status: "nope" },
          wav("table.csv", { path: "/proj/Fjord/recording_table.csv", kind: "csv_table", status: "done" }),
          wav("02.wav", { status: "filtered", labelPath: "/out/02.txt" }),
        ],
        activeFileName: "missing.wav",
        selectedNames: ["01.wav", "ghost.wav"],
        batchSelectionExplicit: true,
      } as PredictQueue,
    });
    const loaded = loadPredictQueue("p1");
    expect(loaded?.files.map((file) => file.name)).toEqual(["01.wav", "02.wav"]);
    expect(loaded?.files[0]?.status).toBe("pending");
    expect(loaded?.files[0]?.kind).toBe("wav");
    expect(loaded?.activeFileName).toBe("01.wav");
    expect(loaded?.selectedNames).toEqual(["01.wav"]);

    saveWorkspace({
      activeProjectId: null,
      pendingPredictQueue: queue([wav("pending.wav")], { projectId: "", selectedNames: [] }),
      predictQueue: queue([wav("other.wav")], { projectId: "other" }),
    });
    expect(loadPredictQueue(null)?.files[0]?.name).toBe("pending.wav");
    expect(loadPredictQueue("p1")).toBeNull();

    saveWorkspace({ activeProjectId: "p1", pendingPredictQueue: queue([], { files: [] }), predictQueue: null });
    expect(loadPredictQueue(null)).toBeNull();
    expect(loadPredictQueue("p1")).toBeNull();
  });

  it("adopts a pending queue and patches the saved one", () => {
    const project = coverageProject() as ProjectRecord;
    expect(adoptPendingPredictQueue(project, queue([wav("keep.wav")]))?.files[0]?.name).toBe("keep.wav");

    saveWorkspace({
      pendingPredictQueue: queue([wav("new.wav")], { projectId: "" }),
    });
    const adopted = adoptPendingPredictQueue(project, null);
    expect(adopted?.files.map((file) => file.name)).toContain("new.wav");
    expect(adopted?.projectId).toBe("p1");
    expect(loadWorkspace().pendingPredictQueue).toBeNull();

    expect(persistPredictQueue(null)).toBeNull();
    expect(loadWorkspace().predictQueue).toBeNull();

    const pending = persistPredictQueue(queue([wav("loose.wav")], { projectId: "" }));
    expect(pending?.projectId).toBe("");
    expect(loadWorkspace().pendingPredictQueue?.files[0]?.name).toBe("loose.wav");

    saveWorkspace({ activeProjectId: null, predictQueue: null, pendingPredictQueue: null });
    expect(patchPredictQueue({ projectName: "nope" })).toBeNull();

    persistPredictQueue(queue([wav("01.wav"), wav("02.wav")]));
    saveWorkspace({ activeProjectId: "p1" });
    const patched = patchPredictQueue((prev) => ({ ...prev, projectName: "Renamed" }));
    expect(patched?.projectName).toBe("Renamed");
    expect(patchPredictQueue({ activeFileName: "02.wav" })?.activeFileName).toBe("02.wav");

    const current = loadPredictQueue("p1");
    expect(patchPredictQueueFile("01.wav", { status: "done", labelPath: "/out/01.txt" }, current)?.files[0]?.status).toBe(
      "done",
    );
    expect(patchPredictQueueFile("02.wav", { status: "failed", error: "boom" })?.files[1]?.status).toBe("failed");
    expect(setActivePredictFile("01.wav", current)?.activeFileName).toBe("01.wav");
    expect(setActivePredictFile("02.wav")?.activeFileName).toBe("02.wav");
  });

  it("picks the active wav and the file that is still running", () => {
    expect(activePredictFile(null)).toBeNull();
    expect(runningPredictFile(null)).toBeNull();
    const csvOnly = queue([wav("table.csv", { kind: "csv_table" })]);
    expect(activePredictFile(csvOnly)).toBeNull();
    const rows = queue([
      wav("01.wav", { status: "done" }),
      wav("02.wav", { status: "running" }),
    ]);
    expect(activePredictFile({ ...rows, activeFileName: "02.wav" })?.name).toBe("02.wav");
    expect(activePredictFile({ ...rows, activeFileName: "missing.wav" })?.name).toBe("01.wav");
    expect(activePredictFile({ ...rows, activeFileName: null })?.name).toBe("01.wav");
    expect(runningPredictFile(rows)?.name).toBe("02.wav");
    expect(runningPredictFile(queue([wav("01.wav", { status: "done" })]))).toBeNull();
  });
});
