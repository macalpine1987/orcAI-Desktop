import { useState } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import { LabJobProvider, useLabJob } from "../lab/LabJobContext";
import { PredictBatchProvider, usePredictBatch } from "../predict/PredictBatchContext";
import { renderWithProviders } from "../test/render";
import { setFileChangeEpisode } from "../lib/fileChangeEpisode";
import i18n from "../i18n";
import { JobsListProvider, useJobsListContext } from "../jobs/JobsListContext";
import { useLabDockProgress } from "./useLabDockProgress";

const fetchJobs = vi.hoisted(() => vi.fn());
const fetchJob = vi.hoisted(() => vi.fn());

vi.mock("../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
  fetchJob: (...args: unknown[]) => fetchJob(...args),
}));

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: true, engineReady: true, engineStatus: "ready" }),
}));

vi.mock("../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: () => undefined,
}));

function job(
  command: string,
  status: JobRecord["status"],
  extra: Partial<JobRecord> = {},
): JobRecord {
  const { params, ...rest } = extra;
  return {
    id: `${command}-${status}`,
    command,
    params: { project_dir: "/proj/Fjord", ...(params ?? {}) },
    status,
    created_at: 1_700_000_000,
    updated_at: 1_700_000_100,
    started_at: status === "pending" ? null : Math.floor(Date.now() / 1000) - 65,
    log: [],
    result: null,
    error: null,
    progress: rest.progress ?? null,
    ...rest,
  };
}

function Readout({ expanded }: { expanded?: boolean }) {
  const model = expanded === undefined ? useLabDockProgress() : useLabDockProgress({ expanded });
  return (
    <div>
      <span data-text>{model.statusText}</span>
      <span data-show>{model.showProgress ? "1" : "0"}</span>
      <span data-bar>{model.barPercent ?? ""}</span>
      <span data-ind>{model.forceIndeterminate ? "1" : "0"}</span>
      <span data-files>{model.filesLabel ?? ""}</span>
      <span data-pct>{model.pctLabel ?? ""}</span>
      <span data-dur>{model.durationLabel ?? ""}</span>
      <span data-led>{model.ledStatus ?? ""}</span>
      <span data-batch>{model.predictBatchActive ? "1" : "0"}</span>
      <span data-accent>{model.accentBatch ? "1" : "0"}</span>
      <span data-job>{model.statusJob?.id ?? ""}</span>
    </div>
  );
}

function Controls() {
  const { upsertJob, clearLocalJobs } = useJobsListContext();
  const batch = usePredictBatch();
  const { selectJob } = useLabJob();
  const [expanded, setExpanded] = useState(false);
  const put = (row: JobRecord) => {
    clearLocalJobs();
    upsertJob(row);
  };
  return (
    <>
      <Readout expanded={expanded} />
      <button type="button" onClick={() => setExpanded(true)}>
        expand
      </button>
      <button type="button" onClick={() => put(job("predict", "running", { id: "run", progress: 0.4 }))}>
        predict-run
      </button>
      <button type="button" onClick={() => put(job("predict", "running", { id: "wait", progress: 0 }))}>
        predict-wait
      </button>
      <button
        type="button"
        onClick={() => {
          clearLocalJobs();
          fetchJob.mockResolvedValue(job("predict", "completed", { id: "done", progress: 1 }));
          selectJob("done");
        }}
      >
        predict-done
      </button>
      <button type="button" onClick={() => put(job("predict", "pending", { id: "pend" }))}>
        predict-pending
      </button>
      <button
        type="button"
        onClick={() =>
          put(
            job("import-audio", "running", {
              id: "audio",
              progress: 0.5,
              params: { paths: ["a.wav", "b.wav"] },
            }),
          )
        }
      >
        import-audio
      </button>
      <button
        type="button"
        onClick={() =>
          put(
            job("import-annotations", "pending", {
              id: "notes",
              params: { paths: ["a.txt"] },
            }),
          )
        }
      >
        import-notes
      </button>
      <button type="button" onClick={() => put(job("create-recording-table", "running", { id: "table" }))}>
        table
      </button>
      <button
        type="button"
        onClick={() => {
          batch.startBatch(4);
          batch.updateBatchProgress(1.2);
        }}
      >
        batch
      </button>
      <button type="button" onClick={() => batch.endBatch()}>
        batch-end
      </button>
      <button
        type="button"
        onClick={() => {
          clearLocalJobs();
          selectJob("lab-only");
        }}
      >
        lab
      </button>
    </>
  );
}

function click(view: { container: HTMLElement }, label: string) {
  const button = Array.from(view.container.querySelectorAll("button")).find(
    (node) => node.textContent === label,
  );
  act(() => {
    button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
}

function field(view: { container: HTMLElement }, name: string) {
  return view.container.querySelector(`[data-${name}]`)?.textContent ?? "";
}

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

describe("useLabDockProgress", () => {
  beforeEach(async () => {
    fetchJobs.mockResolvedValue([]);
    fetchJob.mockResolvedValue(job("train", "completed", { id: "lab-only" }));
    setFileChangeEpisode(null);
    await i18n.changeLanguage("en");
  });

  afterEach(() => {
    setFileChangeEpisode(null);
  });

  it("shows open, closed, and plain job states", async () => {
    const closed = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord" pollMs={60_000}>
        <LabJobProvider>
          <PredictBatchProvider>
            <Readout />
          </PredictBatchProvider>
        </LabJobProvider>
      </JobsListProvider>,
    );
    await settle();
    expect(field(closed, "text")).toBe(i18n.t("lab.dockStatusClosed"));
    expect(field(closed, "show")).toBe("0");
    closed.unmount();

    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord" pollMs={60_000}>
        <LabJobProvider>
          <PredictBatchProvider>
            <Controls />
          </PredictBatchProvider>
        </LabJobProvider>
      </JobsListProvider>,
    );
    await settle();
    expect(field(view, "text")).toBe(i18n.t("lab.dockStatusClosed"));
    click(view, "expand");
    expect(field(view, "text")).toBe(i18n.t("lab.dockStatusOpen"));

    click(view, "predict-done");
    await settle();
    expect(field(view, "job")).toBe("done");
    expect(field(view, "pct")).toBe("100%");
    expect(field(view, "show")).toBe("0");
    expect(field(view, "led")).toBe("completed");
    expect(field(view, "dur")).toBe("");

    click(view, "predict-pending");
    expect(field(view, "job")).toBe("pend");
    expect(field(view, "led")).toBe("pending");
    expect(field(view, "show")).toBe("0");
    expect(field(view, "text")).toContain(i18n.t("jobs.status.pending"));

    click(view, "predict-run");
    expect(field(view, "show")).toBe("1");
    expect(field(view, "bar")).toBe("40");
    expect(field(view, "pct")).toBe("40%");
    expect(field(view, "ind")).toBe("0");
    expect(field(view, "dur")).toMatch(/^\d{2}:\d{2}$/);
    expect(field(view, "led")).toBe("running");

    click(view, "predict-wait");
    expect(field(view, "ind")).toBe("1");
    expect(field(view, "show")).toBe("1");
    expect(field(view, "pct")).toBe("");
    view.unmount();
  });

  it("tracks import, table sync, and a lab job with no queue entry", async () => {
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord" pollMs={60_000}>
        <LabJobProvider>
          <PredictBatchProvider>
            <Controls />
          </PredictBatchProvider>
        </LabJobProvider>
      </JobsListProvider>,
    );
    await settle();
    click(view, "import-audio");
    expect(field(view, "text")).toBe(i18n.t("lab.importAudioRunning"));
    expect(field(view, "show")).toBe("1");
    expect(field(view, "bar")).toBe("50");
    expect(field(view, "files")).toBe(i18n.t("lab.dockFiles", { done: 1, total: 2 }));
    expect(field(view, "accent")).toBe("1");
    expect(field(view, "pct")).toBe("");

    click(view, "import-notes");
    expect(field(view, "text")).toBe(i18n.t("lab.importAnnotationsRunning"));
    expect(field(view, "files")).toBe(i18n.t("lab.dockFiles", { done: 0, total: 1 }));

    click(view, "table");
    expect(field(view, "text")).toBe(i18n.t("lab.tableSyncRunning"));
    expect(field(view, "show")).toBe("1");
    expect(field(view, "ind")).toBe("1");
    expect(field(view, "accent")).toBe("0");

    click(view, "lab");
    await settle();
    expect(field(view, "job")).toBe("lab-only");
    expect(field(view, "led")).toBe("completed");
    view.unmount();
  });

  it("prefers a predict batch over a file-change episode", async () => {
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord" pollMs={60_000}>
        <LabJobProvider>
          <PredictBatchProvider>
            <Controls />
          </PredictBatchProvider>
        </LabJobProvider>
      </JobsListProvider>,
    );
    await settle();
    click(view, "predict-run");
    click(view, "batch");
    expect(field(view, "batch")).toBe("1");
    expect(field(view, "text")).toBe(i18n.t("lab.dockPredictRunning"));
    expect(field(view, "files")).toBe(i18n.t("lab.dockFiles", { done: 1, total: 4 }));
    expect(field(view, "led")).toBe("running");
    expect(Number(field(view, "bar"))).toBeGreaterThan(0);
    expect(field(view, "pct")).toBe("");

    act(() => {
      setFileChangeEpisode({ statusKey: "lab.importAudioRunning", done: 5, total: 2 });
    });
    click(view, "expand");
    expect(field(view, "text")).toBe(i18n.t("lab.dockPredictRunning"));

    click(view, "batch-end");
    expect(field(view, "text")).toBe(i18n.t("lab.importAudioRunning"));
    expect(field(view, "bar")).toBe("100");
    expect(field(view, "files")).toBe(i18n.t("lab.dockFiles", { done: 2, total: 2 }));
    expect(field(view, "ind")).toBe("0");
    expect(field(view, "accent")).toBe("1");
    view.unmount();
  });
});
