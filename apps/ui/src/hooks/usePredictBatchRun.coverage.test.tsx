import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import { renderWithProviders } from "../test/render";
import { DEFAULT_PREDICT_SETTINGS } from "../workspace/predictSettings";
import type { PredictQueue } from "../workspace/predictQueue";
import { usePredictBatchRun } from "./usePredictBatchRun";

const api = vi.hoisted(() => ({
  createPredictJob: vi.fn(async () => ({
    id: "job-batch",
    status: "pending",
    command: "predict",
    project_dir: "/proj/Fjord",
  })),
  cancelJob: vi.fn(async () => undefined),
  waitForJobTerminal: vi.fn(async () => ({
    id: "job-batch",
    status: "completed",
    command: "predict",
    result: { files: [] },
    error: null,
    log: [],
  })),
  pathExists: vi.fn(async () => true),
}));

vi.mock("../api/jobs", async () => {
  const actual = await vi.importActual<typeof import("../api/jobs")>("../api/jobs");
  return {
    ...actual,
    createPredictJob: api.createPredictJob,
    cancelJob: api.cancelJob,
  };
});

vi.mock("../lib/waitForJob", () => ({
  waitForJobTerminal: api.waitForJobTerminal,
}));

vi.mock("../api/fs", () => ({
  pathExists: api.pathExists,
}));

function queue(): PredictQueue {
  return {
    projectId: "p1",
    projectDir: "/proj/Fjord",
    files: [
      {
        name: "01.wav",
        path: "/proj/Fjord/recordings/01.wav",
        kind: "wav",
        bit_depth: 16,
        sample_rate_hz: 48000,
        duration_sec: 60,
        status: "pending",
      },
    ],
    activeFileName: "01.wav",
    selectedNames: ["01.wav"],
  };
}

function Harness({
  blocked = false,
  ready = true,
  queueInit = queue(),
  overwrite = true,
  tablePath = "/proj/Fjord/recording_table.csv",
  tableRows = [{ recording: "01", channel: 1 }] as Array<{ recording: string; channel?: number }>,
  channel = 1,
  askBatch = async () => true,
  mounted = true,
}: {
  blocked?: boolean;
  ready?: boolean;
  queueInit?: PredictQueue | null;
  overwrite?: boolean;
  tablePath?: string;
  tableRows?: Array<{ recording: string; channel?: number }>;
  channel?: number;
  askBatch?: (count: number, total: number) => Promise<boolean>;
  mounted?: boolean;
}) {
  const [q, setQueue] = useState<PredictQueue | null>(
    queueInit === undefined ? queue() : queueInit,
  );
  const mountedRef = useRef(mounted);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [progress, setProgress] = useState("");
  const run = usePredictBatchRun({
    queue: q,
    setQueue,
    setError,
    draftSettings: { ...DEFAULT_PREDICT_SETTINGS, overwrite, channel },
    models: [{ id: "orcai-isl-v1", name: "orcai-isl-v1", path: "/models/isl" }],
    orcaiReady: ready,
    predictTableBlocked: blocked,
    recordingTablePath: tablePath,
    recordingTableRows: tableRows,
    predictMountedRef: mountedRef,
    askFileOverwrite: async () => true,
    askBatchOverwrite: askBatch,
    trackJobInLab: () => undefined,
    startBatch: () => undefined,
    updateBatchProgress: (done, total) => setProgress(`${done}/${total ?? ""}`),
    endBatch: () => undefined,
    notifySaved: () => undefined,
    notifyHeaderError: () => undefined,
    dismissHeaderError: () => undefined,
    setAnalysisTabHint: setHint,
  });
  return (
    <div>
      <span data-err>{error ?? ""}</span>
      <span data-status>{q?.files[0]?.status}</span>
      <span data-progress>{progress}</span>
      <span data-hint>{hint ? "1" : "0"}</span>
      <button type="button" data-run onClick={() => void run.runBatchRecognition()}>
        run
      </button>
      <button type="button" data-cancel onClick={run.onBatchCancel}>
        cancel
      </button>
    </div>
  );
}

describe("usePredictBatchRun", () => {
  it("runs the recording table as one job and marks the file done", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.pathExists.mockImplementation(async () => {
      release();
      return true;
    });
    api.waitForJobTerminal.mockImplementation(async (_id, _cancel, opts) => {
      const live = {
        id: "job-batch",
        status: "running",
        command: "predict",
        log: ["[predict-file] 1/1 01"],
        progress: 0.5,
        result: null,
        error: null,
      } as JobRecord;
      opts?.onUpdate?.(live);
      await gate;
      await new Promise((r) => setTimeout(r, 0));
      return {
        ...live,
        status: "completed",
        result: {
          files: [
            {
              recording: "01",
              wav_path: "/proj/Fjord/recordings/01.wav",
              label_path: "/proj/Fjord/01_predicted.txt",
              status: "completed",
            },
          ],
        },
      } as JobRecord;
    });
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(api.createPredictJob).toHaveBeenCalled();
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("done");
    expect(view.container.querySelector("[data-hint]")?.textContent).toBe("1");
    view.unmount();
  });

  it("marks the queue failed when the batch job fails", async () => {
    api.waitForJobTerminal.mockResolvedValue({
      id: "job-batch",
      status: "failed",
      command: "predict",
      result: null,
      error: "predict broke",
      log: [],
    } as JobRecord);
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("failed");
    view.unmount();
  });

  it("refuses to start while the recording table is stale", async () => {
    const view = renderWithProviders(<Harness blocked />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });

  it("covers an empty queue, a declined overwrite, a per-file run, and cancel", async () => {
    api.createPredictJob.mockClear();
    const idle = renderWithProviders(<Harness ready={false} />);
    await act(async () => {
      idle.container.querySelector("[data-run]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    expect(api.createPredictJob).not.toHaveBeenCalled();
    idle.unmount();

    const empty = renderWithProviders(
      <Harness
        queueInit={{
          ...queue(),
          selectedNames: [],
          batchSelectionExplicit: true,
        }}
      />,
    );
    await act(async () => {
      empty.container.querySelector("[data-run]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    expect(empty.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    empty.unmount();

    const declined = renderWithProviders(
      <Harness
        overwrite={false}
        askBatch={async () => false}
        queueInit={{
          ...queue(),
          batchSelectionExplicit: true,
          files: [{ ...queue().files[0]!, status: "done", labelPath: "/old/01.txt" }],
        }}
      />,
    );
    await act(async () => {
      declined.container.querySelector("[data-run]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await Promise.resolve();
    });
    expect(api.createPredictJob).not.toHaveBeenCalled();
    declined.unmount();

    let asks = 0;
    let releaseAsk: () => void = () => undefined;
    const askGate = new Promise<boolean>((resolve) => {
      releaseAsk = () => resolve(true);
    });
    const raced = renderWithProviders(
      <Harness
        overwrite={false}
        askBatch={() => {
          asks += 1;
          return askGate;
        }}
        queueInit={{
          ...queue(),
          batchSelectionExplicit: true,
          files: [{ ...queue().files[0]!, status: "done", labelPath: "/old/01.txt" }],
        }}
      />,
    );
    const run = raced.container.querySelector("[data-run]") as HTMLButtonElement;
    await act(async () => {
      run.click();
      run.click();
    });
    expect([
      asks,
      raced.container.querySelector("[data-err]")?.textContent,
      raced.container.querySelector("[data-status]")?.textContent,
    ]).toEqual([2, "", "done"]);
    api.createPredictJob.mockClear();
    api.waitForJobTerminal.mockResolvedValue({
      id: "job-batch",
      status: "completed",
      command: "predict",
      result: { files: [] },
      error: null,
      log: [],
    });
    await act(async () => {
      releaseAsk();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.createPredictJob).toHaveBeenCalledTimes(1);
    raced.unmount();

    api.createPredictJob.mockClear();
    api.pathExists.mockRejectedValue(new Error("disk"));
    api.waitForJobTerminal.mockImplementation(async (_id, _cancel, opts) => {
      const live = {
        id: "job-batch",
        status: "running",
        command: "predict",
        log: ["noise"],
        progress: -1,
        result: null,
        error: null,
      } as JobRecord;
      opts?.onUpdate?.(live);
      opts?.onUpdate?.({ ...live, progress: 0 });
      opts?.onUpdate?.({ ...live, log: ["[predict-file] 1/1 01"], progress: 0.4 });
      opts?.onUpdate?.({ ...live, log: ["[predict-file] 1/1 01"], progress: 0.8 });
      await new Promise((r) => setTimeout(r, 0));
      return {
        ...live,
        status: "completed",
        result: {
          files: [{ recording: "01", label_path: "/out/01.txt", status: "preexisting" }],
        },
      } as JobRecord;
    });
    const csv = renderWithProviders(<Harness />);
    await act(async () => {
      csv.container.querySelector("[data-run]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(csv.container.querySelector("[data-status]")?.textContent).toBe("done");
    expect(csv.container.querySelector("[data-hint]")?.textContent).toBe("1");
    csv.unmount();

    api.pathExists.mockResolvedValue(false);
    api.waitForJobTerminal.mockResolvedValue({
      id: "job-batch",
      status: "completed",
      command: "predict",
      result: { files: [] },
      error: null,
      log: [],
    } as JobRecord);
    const files = renderWithProviders(
      <Harness tablePath="" channel={0} queueInit={queue()} />,
    );
    await act(async () => {
      files.container.querySelector("[data-run]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(api.createPredictJob).toHaveBeenCalled();
    files.unmount();

    api.createPredictJob.mockRejectedValueOnce(new Error("no job"));
    api.waitForJobTerminal.mockResolvedValue({
      id: "job-batch",
      status: "failed",
      command: "predict",
      result: {
        files: [{ recording: "01", label_path: "/out/01.txt", status: "preexisting" }],
      },
      error: null,
      log: [],
    } as JobRecord);
    const thrown = renderWithProviders(<Harness />);
    await act(async () => {
      thrown.container.querySelector("[data-run]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(thrown.container.querySelector("[data-status]")?.textContent).toBe("failed");
    thrown.unmount();

    api.createPredictJob.mockResolvedValue({
      id: "job-live",
      status: "running",
      command: "predict",
    });
    let releaseJob: (value: JobRecord) => void = () => undefined;
    api.waitForJobTerminal.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseJob = resolve;
        }),
    );
    api.cancelJob.mockRejectedValueOnce(new Error("cancel broke"));
    const live = renderWithProviders(<Harness mounted={false} />);
    await act(async () => {
      live.container.querySelector("[data-run]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await Promise.resolve();
    });
    await act(async () => {
      live.container.querySelector("[data-cancel]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await Promise.resolve();
    });
    expect(api.cancelJob).toHaveBeenCalled();
    expect(live.container.querySelector("[data-err]")?.textContent).toContain("cancel broke");
    await act(async () => {
      releaseJob({
        id: "job-live",
        status: "completed",
        command: "predict",
        result: {
          files: [{ recording: "01", label_path: "/out/01.txt", status: "preexisting" }],
        },
        error: null,
        log: [],
      } as JobRecord);
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(live.container.querySelector("[data-hint]")?.textContent).toBe("0");
    live.unmount();

    const quiet = renderWithProviders(<Harness />);
    await act(async () => {
      quiet.container.querySelector("[data-cancel]")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    quiet.unmount();
  });
});
