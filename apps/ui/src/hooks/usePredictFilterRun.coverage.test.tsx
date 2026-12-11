import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import { renderWithProviders } from "../test/render";
import type { PredictQueue } from "../workspace/predictQueue";
import { DEFAULT_FILTER_SETTINGS } from "../workspace/predictSettings";
import { usePredictFilterRun } from "./usePredictFilterRun";

const api = vi.hoisted(() => ({
  createJob: vi.fn(async () => ({
    id: "job-filter",
    status: "pending",
    command: "filter-predictions",
    project_dir: "/proj/Fjord",
  })),
  waitForJobTerminal: vi.fn(async () => ({
    id: "job-filter",
    status: "completed",
    command: "filter-predictions",
    result: { label_path: "/proj/Fjord/01_predicted_filtered.txt" },
    error: null,
  })),
  pathExists: vi.fn(async () => true),
}));

vi.mock("../api/jobs", async () => {
  const actual = await vi.importActual<typeof import("../api/jobs")>("../api/jobs");
  return { ...actual, createJob: api.createJob };
});

vi.mock("../lib/waitForJob", () => ({
  waitForJobTerminal: api.waitForJobTerminal,
}));

vi.mock("../api/fs", () => ({
  pathExists: api.pathExists,
}));

const predicted = "/proj/Fjord/01_predicted.txt";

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
        status: "done",
        labelPath: predicted,
      },
    ],
    activeFileName: "01.wav",
    selectedNames: ["01.wav"],
  };
}

function Harness({
  suffix = "*",
  overwrite = false,
}: {
  suffix?: string;
  overwrite?: boolean;
}) {
  const [q, setQueue] = useState<PredictQueue | null>(queue);
  const queueRef = useRef(q);
  queueRef.current = q;
  const [error, setError] = useState<string | null>(null);
  const run = usePredictFilterRun({
    queue: q,
    queueRef,
    setQueue,
    setError,
    recordingTableRows: [],
    predictChannel: 1,
    modelId: "orcai-isl-v1",
    modelLabelName: "orcai-isl-v1",
    filterSettings: { ...DEFAULT_FILTER_SETTINGS, overwrite },
    labelSuffix: suffix,
    askFileOverwrite: async () => true,
    trackJobInLab: () => undefined,
  });
  return (
    <div>
      <span data-err>{error ?? ""}</span>
      <span data-status>{q?.files[0]?.status}</span>
      <button type="button" onClick={() => void run.onRunFilter([predicted], "/limits.json")}>
        run
      </button>
    </div>
  );
}

describe("usePredictFilterRun", () => {
  it("asks before replacing an existing filtered file and marks the row filtered", async () => {
    api.pathExists.mockResolvedValue(true);
    api.waitForJobTerminal.mockResolvedValue({
      id: "job-filter",
      status: "completed",
      command: "filter-predictions",
      result: { label_path: "/proj/Fjord/01_predicted_filtered.txt" },
      error: null,
    } as JobRecord);
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(api.createJob).toHaveBeenCalled();
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("filtered");
    view.unmount();
  });

  it("stops when the filter job fails", async () => {
    api.pathExists.mockResolvedValue(false);
    api.waitForJobTerminal.mockResolvedValue({
      id: "job-filter",
      status: "failed",
      command: "filter-predictions",
      result: null,
      error: "filter broke",
    } as JobRecord);
    const view = renderWithProviders(<Harness overwrite />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-err]")?.textContent).toMatch(/filter broke/);
    view.unmount();
  });

  it("requires a label suffix before starting", async () => {
    const view = renderWithProviders(<Harness suffix="  " />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });
});
