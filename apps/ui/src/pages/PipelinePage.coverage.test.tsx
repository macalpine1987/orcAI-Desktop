import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import { clearProjectSummariesForTests } from "../hooks/useProjectSummary";
import { renderWithProviders } from "../test/render";
import {
  coveragePipeline,
  coverageSummary,
  seedCoverageWorkspace,
} from "../test/coverageFixtures";

const fetchProjectPipeline = vi.hoisted(() => vi.fn());
const fetchProjectTrainMonitor = vi.hoisted(() => vi.fn());
const fetchProjectSummary = vi.hoisted(() => vi.fn());

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProjectPipeline: (...args: unknown[]) => fetchProjectPipeline(...args),
    fetchProjectTrainMonitor: (...args: unknown[]) =>
      fetchProjectTrainMonitor(...args),
    fetchProjectSummary: (...args: unknown[]) => fetchProjectSummary(...args),
  };
});

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: true, engineReady: true }),
}));

vi.mock("../platform/trainMonitorWindow", () => ({
  openOrFocusTrainMonitorWindow: vi.fn(async () => undefined),
}));

const cancelJob = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("../api/jobs", async () => {
  const actual = await vi.importActual<typeof import("../api/jobs")>("../api/jobs");
  return {
    ...actual,
    cancelJob: (...args: unknown[]) => cancelJob(...args),
  };
});

vi.mock("../trainWizard/TrainWizard", () => ({
  TrainWizard: ({
    onClose,
    initialScenario,
    initialBaseModel,
  }: {
    onClose: (result?: {
      planId?: string;
      firstJobId?: string | null;
      jobCount?: number;
      includesHpsearch?: boolean;
      commands?: string[];
    }) => void;
    initialScenario?: string;
    initialBaseModel?: string | null;
  }) => (
    <div>
      <span data-scenario>{initialScenario ?? ""}</span>
      <span data-base>{initialBaseModel ?? ""}</span>
      <button
        type="button"
        onClick={() =>
          onClose({
            planId: "plan-1",
            firstJobId: "job-1",
            jobCount: 3,
            includesHpsearch: true,
            commands: ["train"],
          })
        }
      >
        close-with-plan
      </button>
      <button type="button" onClick={() => onClose()}>
        close-empty
      </button>
    </div>
  ),
}));

vi.mock("../components/PipelineParamsModal", () => ({
  PipelineParamsModal: ({
    open,
    onClose,
    onSaved,
  }: {
    open: boolean;
    onClose: () => void;
    onSaved: () => void;
  }) =>
    open ? (
      <div>
        <button type="button" onClick={onClose}>
          close-params
        </button>
        <button type="button" onClick={onSaved}>
          save-params
        </button>
      </div>
    ) : null,
}));

const boardCtl = vi.hoisted(() => ({
  override: null as null | (() => Record<string, unknown>),
}));

vi.mock("../hooks/usePipelineBoard", async () => {
  const actual = await vi.importActual<typeof import("../hooks/usePipelineBoard")>(
    "../hooks/usePipelineBoard",
  );
  return {
    ...actual,
    usePipelineBoard: () =>
      boardCtl.override ? boardCtl.override() : actual.usePipelineBoard(),
  };
});

import { PipelinePage } from "./PipelinePage";
import { openOrFocusTrainMonitorWindow } from "../platform/trainMonitorWindow";

describe("PipelinePage coverage", () => {
  beforeEach(async () => {
    boardCtl.override = null;
    clearProjectSummariesForTests();
    seedCoverageWorkspace();
    fetchProjectSummary.mockResolvedValue(coverageSummary());
    fetchProjectPipeline.mockResolvedValue(coveragePipeline());
    fetchProjectTrainMonitor.mockResolvedValue({ phase: "idle" });
    await i18n.changeLanguage("ru");
  });

  it("draws the board from the project pipeline and refreshes it", async () => {
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <PipelinePage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.textContent).toContain("create-spectrograms");
    expect(view.container.textContent).toContain("fjord_orcai_parameter.json");
    const refresh = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Обновить"),
    );
    expect(refresh).toBeTruthy();
    act(() => refresh!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(fetchProjectPipeline.mock.calls.length).toBeGreaterThan(1);
    view.unmount();
  });

  function useProject(id: string | null) {
    if (!id) {
      localStorage.removeItem("orcai-desktop.workspace");
      return;
    }
    localStorage.setItem(
      "orcai-desktop.workspace",
      JSON.stringify({
        activeProjectId: id,
        activeProjectKind: "recognition",
        activeProjectFocus: "full",
        activeProjectInitialized: true,
        projectDir: "/proj/Fjord",
        projectName: "Fjord",
      }),
    );
  }

  function clickText(container: HTMLElement, label: string) {
    const button = Array.from(container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(label),
    );
    act(() => button?.click());
    return button;
  }

  function pageModel(patch: Record<string, unknown> = {}) {
    return {
      projectId: "p-page",
      locale: "ru",
      board: coveragePipeline(),
      loading: false,
      refreshing: false,
      error: null,
      notice: null,
      busyId: null,
      moreId: null,
      setMoreId: () => undefined,
      paramsOpen: false,
      setParamsOpen: () => undefined,
      hpsearchParallel: false,
      setHpsearchParallel: () => undefined,
      load: async () => undefined,
      refreshBoard: async () => undefined,
      activePlan: null,
      wizardPlanActive: false,
      annotationsBlockTrain: false,
      hpsearchBlockedByPlan: false,
      monitorAvailable: true,
      monitorLive: false,
      openMonitorWindow: () => undefined,
      setView: () => undefined,
      setOptimisticPlan: () => undefined,
      runStep: () => undefined,
      cancelStep: () => undefined,
      cancelWizardPlan: () => undefined,
      openArtifact: () => undefined,
      exportParams: () => undefined,
      manualHintStepId: null,
      wizardAwaitingBoard: false,
      showTrainWizard: false,
      wizardInitialScenario: "from_scratch",
      wizardInitialBaseModel: "fjord-net",
      t: i18n.t.bind(i18n),
      engineReady: true,
      ...patch,
    };
  }

  function invoke(node: HTMLElement | undefined) {
    if (!node) throw new Error("missing control");
    const key = Object.keys(node).find((name) => name.startsWith("__reactProps$"));
    const props = key ? (node as unknown as Record<string, { onClick?: () => void }>)[key] : null;
    act(() => {
      props?.onClick?.();
    });
  }

  it("opens the wizard, a loading board, and a plan banner", () => {
    const setView = vi.fn();
    const setOptimisticPlan = vi.fn();
    const load = vi.fn(async () => undefined);
    boardCtl.override = () =>
      pageModel({
        showTrainWizard: true,
        setView,
        setOptimisticPlan,
        load,
      });
    const view = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    expect(view.container.querySelector("[data-scenario]")?.textContent).toBe("from_scratch");
    expect(view.container.querySelector("[data-base]")?.textContent).toBe("fjord-net");
    clickText(view.container, "close-with-plan");
    expect(setView).toHaveBeenCalledWith("board");
    expect(setOptimisticPlan).toHaveBeenCalledWith(
      expect.objectContaining({ plan_id: "plan-1", job_id: "job-1", queued: 3 }),
    );
    expect(load).toHaveBeenCalledWith(true, true);
    view.unmount();

    setView.mockClear();
    setOptimisticPlan.mockClear();
    load.mockClear();
    const emptyClose = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    clickText(emptyClose.container, "close-empty");
    expect(setView).toHaveBeenCalledWith("board");
    expect(setOptimisticPlan).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    emptyClose.unmount();

    boardCtl.override = () => pageModel({ wizardAwaitingBoard: true, board: null, loading: true });
    const waiting = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    expect(waiting.container.textContent).toContain(i18n.t("common.loading"));
    waiting.unmount();

    setView.mockClear();
    const cancelPlan = vi.fn(async () => undefined);
    const openMonitor = vi.fn();
    const planSetView = vi.fn();
    boardCtl.override = () =>
      pageModel({
        wizardPlanActive: true,
        annotationsBlockTrain: true,
        setView: planSetView,
        activePlan: {
          plan_id: "plan-9",
          queued: 2,
          running: 1,
          job_id: "job-plan",
          includes_hpsearch: false,
        },
        error: "hidden while the plan runs",
        notice: "plan notice",
        cancelWizardPlan: cancelPlan,
        monitorAvailable: false,
        openMonitorWindow: openMonitor,
      });
    const plan = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    expect(plan.container.textContent).toContain(i18n.t("pipeline.planBusyTitle"));
    expect(plan.container.textContent).toContain("plan notice");
    expect(plan.container.textContent).not.toContain("hidden while the plan runs");
    clickText(plan.container, i18n.t("pipeline.planCancel"));
    expect(cancelPlan).toHaveBeenCalled();
    invoke(clickText(plan.container, i18n.t("pipeline.wizard")));
    expect(planSetView).not.toHaveBeenCalled();
    invoke(clickText(plan.container, i18n.t("pipeline.monitor")));
    expect(openMonitor).not.toHaveBeenCalled();
    plan.unmount();
  });

  it("shows an empty project, a failed board, and the manual actions", async () => {
    useProject(null);
    const empty = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    expect(empty.container.textContent).toContain(i18n.t("pipeline.noProject"));
    expect(
      Array.from(empty.container.querySelectorAll("a")).some(
        (node) => node.getAttribute("href") === "/projects",
      ),
    ).toBe(true);
    empty.unmount();

    useProject("p-fail");
    fetchProjectPipeline.mockRejectedValueOnce(new Error("pipeline down"));
    const failed = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(failed.container.textContent).toContain("pipeline down");
    failed.unmount();

    useProject("p-abort");
    fetchProjectPipeline.mockRejectedValueOnce(Object.assign(new Error("aborted"), { name: "AbortError" }));
    const aborted = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(aborted.container.querySelector(".pp-error")).toBeNull();
    aborted.unmount();

    useProject("p-board");
    const board = coveragePipeline();
    board.readiness.annotations.paired = 0;
    fetchProjectPipeline.mockResolvedValue(board);
    const manual = renderWithProviders(
      <MemoryRouter>
        <PipelinePage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    clickText(manual.container, i18n.t("pipeline.exportParams"));
    expect(manual.container.textContent).toContain(i18n.t("projects.desktopRequired"));
    clickText(manual.container, i18n.t("pipeline.editParams"));
    clickText(manual.container, "save-params");
    clickText(manual.container, "close-params");
    clickText(manual.container, i18n.t("pipeline.monitor"));
    expect(openOrFocusTrainMonitorWindow).toHaveBeenCalled();
    const calls = fetchProjectPipeline.mock.calls.length;
    fetchProjectPipeline.mockRejectedValueOnce(new Error("refresh down"));
    clickText(manual.container, i18n.t("pipeline.refresh"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(fetchProjectPipeline.mock.calls.length).toBeGreaterThan(calls);
    expect(manual.container.textContent).toContain("refresh down");
    manual.unmount();

    useProject("p-plan");
    const planned = coveragePipeline();
    planned.active_plan = {
      plan_id: "plan-9",
      queued: 2,
      running: 1,
      job_id: "job-plan",
      includes_hpsearch: false,
      commands: ["train"],
    };
    fetchProjectPipeline.mockResolvedValue(planned);
    const plan = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline?view=wizard&scenario=hpsearch"]}>
        <PipelinePage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(plan.container.textContent).toContain(i18n.t("pipeline.planBusyTitle"));
    clickText(plan.container, i18n.t("pipeline.planCancel"));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(cancelJob).toHaveBeenCalledWith("job-plan");
    plan.unmount();

    useProject("p-idle");
    const idle = coveragePipeline();
    idle.steps = idle.steps.map((step) => ({
      ...step,
      status: "idle",
      error: null,
      job_id: null,
      job_status: null,
    }));
    fetchProjectPipeline.mockResolvedValue(idle);
    (openOrFocusTrainMonitorWindow as unknown as { mockClear: () => void }).mockClear();
    const quiet = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline?view=monitor"]}>
        <PipelinePage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(openOrFocusTrainMonitorWindow).not.toHaveBeenCalled();
    quiet.unmount();
  });
});
