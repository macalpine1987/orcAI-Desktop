import { describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import { DEFAULT_PREDICT_SETTINGS } from "../workspace/predictSettings";
import type { PredictQueue, PredictQueueFile } from "../workspace/predictQueue";
import { runPredictFileBatchLoop } from "./predictBatchFileLoop";

const createPredictJob = vi.hoisted(() => vi.fn());
const waitForJobTerminal = vi.hoisted(() => vi.fn());

vi.mock("../api/jobs", () => ({
  createPredictJob: (...args: unknown[]) => createPredictJob(...args),
}));

vi.mock("../lib/waitForJob", () => ({
  waitForJobTerminal: (...args: unknown[]) => waitForJobTerminal(...args),
}));

const pathExists = vi.hoisted(() => vi.fn(async () => false));

vi.mock("../api/fs", () => ({
  pathExists: (...args: unknown[]) => pathExists(...args),
}));

function file(name: string): PredictQueueFile {
  return {
    name,
    path: `/proj/Fjord/recordings/${name}`,
    kind: "wav",
    bit_depth: 16,
    sample_rate_hz: 22050,
    duration_sec: 10,
    status: "pending",
  };
}

function job(id: string, status: JobRecord["status"], error: string | null = null): JobRecord {
  return {
    id,
    command: "predict",
    params: {},
    status,
    created_at: 1,
    updated_at: 2,
    log: ["file 1/2"],
    result: status === "completed" ? { label_path: `/out/${id}.txt`, wav_path: "/wav" } : null,
    error,
  };
}

describe("predict file batch loop", () => {
  it("marks a finished file done and a failed file failed", async () => {
    createPredictJob
      .mockResolvedValueOnce(job("ok", "running"))
      .mockResolvedValueOnce(job("bad", "running"));
    waitForJobTerminal
      .mockImplementationOnce(async (_id: string, _cancel: unknown, opts?: { onUpdate?: (live: JobRecord) => void }) => {
        opts?.onUpdate?.(job("ok", "running"));
        return job("ok", "completed");
      })
      .mockResolvedValueOnce(job("bad", "failed", "epoch failed"));
    const queue: PredictQueue = {
      projectId: "p1",
      projectDir: "/proj/Fjord",
      projectName: "Fjord",
      files: [file("01.wav"), file("02.wav")],
      activeFileName: "01.wav",
      selectedNames: ["01.wav", "02.wav"],
    };
    const published: PredictQueue[] = [];
    await runPredictFileBatchLoop({
      pending: queue.files,
      queue,
      draftSettings: { ...DEFAULT_PREDICT_SETTINGS, overwrite: true },
      models: [],
      modelLabel: "orcai-isl-v1",
      channel: 1,
      t: ((key: string) => key) as never,
      batchCancelRef: { current: false },
      currentBatchJobIdRef: { current: null },
      predictMountedRef: { current: true },
      askFileOverwrite: async () => false,
      trackJobInLab: () => undefined,
      updateBatchProgress: () => undefined,
      publishQueue: (next) => {
        if (next) published.push(next);
      },
      publishQueueAfterBatch: () => undefined,
      endBatch: () => undefined,
      notifySaved: () => undefined,
      notifyHeaderError: () => undefined,
      setAnalysisTabHint: () => undefined,
      batchRunningRef: { current: true },
    });
    expect(createPredictJob).toHaveBeenCalledTimes(2);
    const last = published.at(-1);
    expect(last?.files.find((row) => row.name === "01.wav")?.status).toBe("done");
    expect(last?.files.find((row) => row.name === "02.wav")?.status).toBe("failed");
  });

  it("skips, declines, retries an existing label, and stops when the run is cancelled", async () => {
    createPredictJob.mockClear();
    waitForJobTerminal.mockReset();
    pathExists.mockResolvedValue(false);
    const base = {
      queue: {
        projectId: "p1",
        projectDir: "/proj/Fjord",
        projectName: "Fjord",
        files: [file("01.wav"), file("02.wav")],
        activeFileName: "01.wav",
        selectedNames: ["01.wav", "02.wav"],
      } satisfies PredictQueue,
      draftSettings: { ...DEFAULT_PREDICT_SETTINGS, overwrite: false },
      models: [],
      modelLabel: "orcai-isl-v1",
      channel: 1,
      t: ((key: string) => key) as never,
      currentBatchJobIdRef: { current: null },
      askFileOverwrite: vi.fn(async () => false),
      trackJobInLab: vi.fn(),
      updateBatchProgress: vi.fn(),
      publishQueue: vi.fn(),
      publishQueueAfterBatch: vi.fn(),
      endBatch: vi.fn(),
      notifySaved: vi.fn(),
      notifyHeaderError: vi.fn(),
      setAnalysisTabHint: vi.fn(),
      batchRunningRef: { current: true },
    };

    pathExists.mockResolvedValue(true);
    const mounted = { current: false };
    await runPredictFileBatchLoop({
      ...base,
      pending: [file("01.wav")],
      batchCancelRef: { current: false },
      predictMountedRef: mounted,
    });
    expect(createPredictJob).not.toHaveBeenCalled();
    expect(base.notifySaved).not.toHaveBeenCalled();

    pathExists.mockResolvedValue(true);
    const declined: PredictQueue[] = [];
    await runPredictFileBatchLoop({
      ...base,
      pending: [file("01.wav")],
      batchCancelRef: { current: false },
      predictMountedRef: { current: true },
      askFileOverwrite: async () => false,
      publishQueue: (next) => {
        if (next) declined.push(next);
      },
    });
    expect(declined.at(-1)?.files[0]?.status).toBe("pending");

    pathExists.mockResolvedValue(false);
    createPredictJob.mockReset();
    createPredictJob.mockResolvedValue(job("again", "running"));
    waitForJobTerminal.mockReset();
    waitForJobTerminal
      .mockResolvedValueOnce(job("again", "failed", "Annotation file already exists: /out/01.txt"))
      .mockImplementationOnce(async () => {
        return job("again", "completed");
      });
    const retried: PredictQueue[] = [];
    await runPredictFileBatchLoop({
      ...base,
      pending: [{ ...file("01.wav"), status: "pending" }],
      batchCancelRef: { current: false },
      predictMountedRef: { current: true },
      askFileOverwrite: async () => true,
      publishQueue: (next) => {
        if (next) retried.push(next);
      },
    });
    expect(createPredictJob).toHaveBeenCalledTimes(2);
    expect(retried.at(-1)?.files[0]?.status).toBe("done");

    const cancelRef = { current: false };
    const progress = vi.fn();
    waitForJobTerminal.mockReset();
    waitForJobTerminal.mockImplementation(async (_id, _cancel, opts?: { onUpdate?: (live: JobRecord) => void }) => {
      opts?.onUpdate?.({ ...job("stop", "running"), log: ["[predict-file] 1/1 01"], progress: 0.4 });
      opts?.onUpdate?.({ ...job("stop", "running"), log: ["plain"], progress: 0.2 });
      opts?.onUpdate?.({ ...job("stop", "running"), log: [], progress: null });
      cancelRef.current = true;
      return { ...job("stop", "cancelled"), result: { label_path: 12, wav_path: 12 } };
    });
    const stopped: PredictQueue[] = [];
    await runPredictFileBatchLoop({
      ...base,
      pending: [{ ...file("01.wav"), labelPath: "/old/01.txt" }, file("02.wav")],
      batchCancelRef: cancelRef,
      predictMountedRef: { current: true },
      updateBatchProgress: progress,
      publishQueue: (next) => {
        if (next) stopped.push(next);
      },
    });
    expect(stopped.at(-1)?.files.find((row) => row.name === "01.wav")?.status).toBe("done");
    expect(progress).toHaveBeenCalled();

    const unmounted = { current: true };
    waitForJobTerminal.mockReset();
    waitForJobTerminal.mockImplementation(async () => {
      unmounted.current = false;
      return job("exists", "failed", "FileExistsError");
    });
    const kept: PredictQueue[] = [];
    await runPredictFileBatchLoop({
      ...base,
      pending: [file("03.wav")],
      queue: {
        ...base.queue,
        files: [file("03.wav")],
        activeFileName: "03.wav",
        selectedNames: ["03.wav"],
      },
      batchCancelRef: { current: false },
      predictMountedRef: unmounted,
      publishQueue: (next) => {
        if (next) kept.push(next);
      },
    });
    expect(kept.at(-1)?.files[0]?.status).toBe("pending");

    waitForJobTerminal.mockResolvedValue(job("bare", "failed", null));
    const bare: PredictQueue[] = [];
    await runPredictFileBatchLoop({
      ...base,
      draftSettings: { ...DEFAULT_PREDICT_SETTINGS, overwrite: true },
      pending: [file("01.wav")],
      batchCancelRef: { current: false },
      predictMountedRef: { current: true },
      publishQueue: (next) => {
        if (next) bare.push(next);
      },
    });
    expect(bare.at(-1)?.files[0]?.error).toBe("predict.queueStatusFailed");

    createPredictJob.mockRejectedValueOnce(new Error("spawn failed"));
    waitForJobTerminal.mockReset();
    const broken: PredictQueue[] = [];
    await runPredictFileBatchLoop({
      ...base,
      draftSettings: { ...DEFAULT_PREDICT_SETTINGS, overwrite: true },
      pending: [file("01.wav")],
      batchCancelRef: { current: false },
      predictMountedRef: { current: true },
      publishQueue: (next) => {
        if (next) broken.push(next);
      },
    });
    expect(broken.at(-1)?.files[0]?.status).toBe("failed");
    expect(broken.at(-1)?.files[0]?.error).toContain("spawn failed");

    await runPredictFileBatchLoop({
      ...base,
      pending: [file("01.wav")],
      batchCancelRef: { current: true },
      predictMountedRef: { current: true },
    });
    expect(base.endBatch).toHaveBeenCalled();
  });
});
