import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../../api/jobs";
import { JobsListProvider } from "../../jobs/JobsListContext";
import { LabJobProvider, useLabJob } from "../../lab/LabJobContext";
import { renderWithProviders } from "../../test/render";
import { coverageJob } from "../../test/coverageFixtures";
import { DockPaneContent } from "./LabDockPanes";

const fetchJobs = vi.hoisted(() => vi.fn());
const fetchJob = vi.hoisted(() => vi.fn());
const retryJob = vi.hoisted(() => vi.fn());

vi.mock("../../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
  fetchJob: (...args: unknown[]) => fetchJob(...args),
  retryJob: (...args: unknown[]) => retryJob(...args),
  cancelJob: vi.fn(),
  clearAllJobs: vi.fn(),
}));

vi.mock("../../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({
    online: true,
    engineReady: true,
    engineStatus: "ready",
  }),
}));

vi.mock("../../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: () => undefined,
}));

vi.mock("../../hooks/useJobLogTail", () => ({
  useJobLogTail: () => ["epoch 1", "  loss 0.4"],
}));

function Panes() {
  const { selectJob } = useLabJob();
  return (
    <>
      <button type="button" onClick={() => selectJob("job-failed")}>
        pick
      </button>
      <DockPaneContent tab="log" />
      <DockPaneContent tab="inspector" />
      <DockPaneContent tab="errors" />
      <DockPaneContent tab="command" />
    </>
  );
}

describe("lab dock panes", () => {
  beforeEach(() => {
    const failed: JobRecord = {
      ...coverageJob("failed"),
      id: "job-failed",
      command_line: "orcai predict recording.wav",
      params: { project_dir: "/proj/Fjord", threshold: 0.5 },
      error: "epoch failed",
      log: ["epoch 1"],
    };
    fetchJobs.mockResolvedValue([failed]);
    fetchJob.mockResolvedValue(failed);
    retryJob.mockResolvedValue({ ...failed, status: "pending" });
  });

  it("shows the log, inspector, error, and command of the selected job", async () => {
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord">
        <LabJobProvider>
          <Panes />
        </LabJobProvider>
      </JobsListProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    act(() => {
      view.container.querySelector("button")!.click();
    });
    expect(view.container.textContent).toContain("epoch 1");
    expect(view.container.textContent).toContain("epoch failed");
    expect(view.container.textContent).toContain("orcai predict");
    const retry = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Повторить") || node.textContent?.includes("Retry"),
    );
    if (retry) {
      act(() => retry.click());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(retryJob).toHaveBeenCalled();
    }
    view.unmount();
  });
});
