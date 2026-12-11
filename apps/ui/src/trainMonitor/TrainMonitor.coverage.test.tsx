import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import { JobsListProvider } from "../jobs/JobsListContext";
import { renderWithProviders } from "../test/render";
import {
  coverageJob,
  coverageMonitor,
  seedCoverageWorkspace,
} from "../test/coverageFixtures";

const fetchJobs = vi.hoisted(() => vi.fn());
const fetchJob = vi.hoisted(() => vi.fn());
const fetchJobLogSince = vi.hoisted(() => vi.fn());
const cancelJob = vi.hoisted(() => vi.fn());
const fetchProjectTrainMonitor = vi.hoisted(() => vi.fn());

vi.mock("../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
  fetchJob: (...args: unknown[]) => fetchJob(...args),
  fetchJobLogSince: (...args: unknown[]) => fetchJobLogSince(...args),
  cancelJob: (...args: unknown[]) => cancelJob(...args),
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProjectTrainMonitor: (...args: unknown[]) =>
      fetchProjectTrainMonitor(...args),
  };
});

vi.mock("../api/sidecar", async () => {
  const actual = await vi.importActual<typeof import("../api/sidecar")>("../api/sidecar");
  return { ...actual, hasRuntimeSidecarBase: () => true };
});

vi.mock("../sidecar/SidecarContext", () => ({
  useSidecarStatus: () => ({
    online: true,
    engineReady: true,
    sidecarPhase: "running",
  }),
}));

vi.mock("../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: () => undefined,
}));

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: { getByLabel: () => null },
}));

vi.mock("../platform/trainMonitorWindow", () => ({
  closeTrainMonitorWindow: vi.fn(async () => undefined),
  openOrFocusTrainMonitorWindow: vi.fn(async () => undefined),
}));

vi.mock("../platform/shell", () => ({
  revealInFileManager: vi.fn(async () => undefined),
}));

import { TrainMonitor } from "./TrainMonitor";

describe("TrainMonitor coverage", () => {
  beforeEach(async () => {
    seedCoverageWorkspace();
    fetchJobs.mockResolvedValue([coverageJob("running")]);
    fetchJob.mockResolvedValue(coverageJob("running"));
    fetchJobLogSince.mockResolvedValue({ lines: ["epoch 2"], next_offset: 1 });
    cancelJob.mockResolvedValue(undefined);
    fetchProjectTrainMonitor.mockResolvedValue(coverageMonitor());
    await i18n.changeLanguage("ru");
  });

  it("shows the live epoch and stops training", async () => {
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/train-monitor?project=p1"]}>
        <JobsListProvider projectDir="/proj/Fjord">
          <TrainMonitor />
        </JobsListProvider>
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.textContent).toContain("orcai-fjord");
    const stop = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Остановить"),
    );
    expect(stop && !stop.disabled).toBe(true);
    act(() => stop!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(cancelJob).toHaveBeenCalled();
    view.unmount();
  });
});
