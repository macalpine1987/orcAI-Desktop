import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import { PredictBatchProvider } from "../predict/PredictBatchContext";
import { PredictSessionProvider } from "../predict/PredictSessionContext";
import { clearProjectSummariesForTests } from "../hooks/useProjectSummary";
import { renderWithProviders } from "../test/render";
import {
  coverageProject,
  coverageRecording,
  coverageSummary,
  coverageTableRow,
  seedCoverageWorkspace,
} from "../test/coverageFixtures";

const fetchProject = vi.hoisted(() => vi.fn());
const fetchProjectRecordings = vi.hoisted(() => vi.fn());
const fetchProjectRecordingTable = vi.hoisted(() => vi.fn());
const fetchProjectSummary = vi.hoisted(() => vi.fn());
const fetchModels = vi.hoisted(() => vi.fn());
const createPredictJob = vi.hoisted(() => vi.fn());
const waitForJobTerminal = vi.hoisted(() => vi.fn());

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProject: (...args: unknown[]) => fetchProject(...args),
    fetchProjectRecordings: (...args: unknown[]) => fetchProjectRecordings(...args),
    fetchProjectRecordingTable: (...args: unknown[]) =>
      fetchProjectRecordingTable(...args),
    fetchProjectSummary: (...args: unknown[]) => fetchProjectSummary(...args),
  };
});

vi.mock("../api/models", async () => {
  const actual = await vi.importActual<typeof import("../api/models")>("../api/models");
  return {
    ...actual,
    fetchModels: (...args: unknown[]) => fetchModels(...args),
  };
});

const sidecar = vi.hoisted(() => ({
  online: true,
  engineReady: true,
  capabilities: {
    orcai_version: "3.0.5",
    builtin_models: [] as { id: string; name: string }[],
  },
  sidecarPhase: "running",
}));
const preferences = vi.hoisted(() => ({
  showSpectrogram: true,
  defaultDockCollapsed: true,
  projectsRoot: "",
  computeDevice: "cpu" as const,
}));

vi.mock("../api/jobs", async () => {
  const actual = await vi.importActual<typeof import("../api/jobs")>("../api/jobs");
  return {
    ...actual,
    createPredictJob: (...args: unknown[]) => createPredictJob(...args),
  };
});

vi.mock("../lib/waitForJob", () => ({
  waitForJobTerminal: (...args: unknown[]) => waitForJobTerminal(...args),
}));

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => sidecar,
}));

vi.mock("../preferences/PreferencesContext", () => ({
  usePreferences: () => preferences,
}));

import { PredictPage } from "./PredictPage";

describe("PredictPage coverage", () => {
  beforeEach(async () => {
    clearProjectSummariesForTests();
    seedCoverageWorkspace();
    localStorage.setItem(
      "orcai-desktop.workspace",
      JSON.stringify({
        activeProjectId: "p1",
        activeProjectKind: "recognition",
        activeProjectFocus: "full",
        activeProjectInitialized: true,
        projectDir: "/proj/Fjord",
        projectName: "Fjord",
        predictSettings: { overwrite: true },
        predictQueue: {
          projectId: "p1",
          projectDir: "/proj/Fjord",
          projectName: "Fjord",
          files: [
            {
              name: "01.wav",
              path: "/proj/Fjord/recordings/01.wav",
              kind: "wav",
              bit_depth: 16,
              sample_rate_hz: 48000,
              duration_sec: 60,
              status: "done",
              labelPath: "/proj/Fjord/predictions/01_predicted.txt",
            },
          ],
          activeFileName: "01.wav",
          selectedNames: ["01.wav"],
        },
      }),
    );
    fetchProject.mockResolvedValue(coverageProject());
    fetchProjectRecordings.mockResolvedValue([coverageRecording()]);
    fetchProjectRecordingTable.mockResolvedValue({
      path: "/proj/Fjord/recording_table.csv",
      rows: [coverageTableRow()],
    });
    fetchProjectSummary.mockResolvedValue(coverageSummary());
    fetchModels.mockResolvedValue([
      { id: "orcai-isl-v1", name: "orcAI ISL", path: "/m", kind: "builtin", calls: ["BR"] },
    ]);
    createPredictJob.mockResolvedValue({
      id: "job-predict",
      command: "predict",
      params: {},
      status: "pending",
      created_at: 1,
      updated_at: 1,
      log: [],
      result: null,
      error: null,
    });
    waitForJobTerminal.mockResolvedValue({
      id: "job-predict",
      command: "predict",
      params: {},
      status: "completed",
      created_at: 1,
      updated_at: 2,
      log: [],
      result: null,
      error: null,
    });
    await i18n.changeLanguage("ru");
  });

  it("opens parameters, restores defaults, and switches to filtering", async () => {
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/predict"]}>
        <PredictBatchProvider>
          <PredictSessionProvider>
            <PredictPage />
          </PredictSessionProvider>
        </PredictBatchProvider>
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(view.container.textContent).toContain("01.wav");
    const start = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Запустить распознавание"),
    );
    expect(start && !start.disabled).toBe(true);
    act(() => start!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    const overwrite = Array.from(document.body.querySelectorAll("button")).find(
      (node) => node.textContent?.trim() === "Перезаписать",
    );
    if (overwrite) {
      act(() => overwrite.click());
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
    }
    expect(createPredictJob).toHaveBeenCalled();

    const reset = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.trim() === "Значения по умолчанию",
    );
    expect(reset).toBeTruthy();
    act(() => reset!.click());
    const filter = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.trim() === "Фильтрация",
    );
    expect(filter && !filter.disabled).toBe(true);
    act(() => filter!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain("Фильтрация");
    view.unmount();
  });
});
