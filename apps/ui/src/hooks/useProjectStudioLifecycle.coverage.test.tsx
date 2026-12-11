import { act, useRef, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import type { ProjectRecord } from "../api/projects";
import i18n from "../i18n";
import { PROJECT_PARAMETERS_SAVED_EVENT } from "../lib/projectParametersEvents";
import { PROJECTS_TABS, type ProjectsTabId } from "../lib/projectsStudio";
import { coverageJob, coverageProject } from "../test/coverageFixtures";
import { renderWithProviders } from "../test/render";
import { loadWorkspace } from "../workspace/storage";
import { rememberProjectStudio } from "./useProjectStudioLoaders";
import { useProjectStudioLifecycle } from "./useProjectStudioLifecycle";

const api = vi.hoisted(() => ({
  refreshList: vi.fn(async () => undefined),
  loadDetail: vi.fn(async () => coverageProject()),
  loadTable: vi.fn(async () => undefined),
  loadArtifacts: vi.fn(async () => undefined),
  loadAnnotations: vi.fn(async () => undefined),
  loadParameters: vi.fn(async () => undefined),
  refreshProjectData: vi.fn(async () => undefined),
  clearGone: vi.fn(),
  endBusy: vi.fn(),
}));

const translate = i18n.t.bind(i18n);

function Harness({
  detailInit = coverageProject() as ProjectRecord | null,
  summaryFocus = "full" as ProjectRecord["focus"] | undefined,
  workspaceId = "p1" as string | null,
  selectedInit = "p1" as string | null,
  sidecar = true,
  tabInit = "recordings" as ProjectsTabId,
  tabs = PROJECTS_TABS,
  viewInit = "studio" as "studio" | "wizard",
  jobInit = null as JobRecord | null,
}: {
  detailInit?: ProjectRecord | null;
  summaryFocus?: ProjectRecord["focus"] | undefined;
  workspaceId?: string | null;
  selectedInit?: string | null;
  sidecar?: boolean;
  tabInit?: ProjectsTabId;
  tabs?: readonly ProjectsTabId[];
  viewInit?: "studio" | "wizard";
  jobInit?: JobRecord | null;
}) {
  const [detail, setDetail] = useState(detailInit);
  const [selectedId, setSelectedId] = useState(selectedInit);
  const [tab, setTab] = useState(tabInit);
  const [error, setError] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<null>(null);
  const [tableName, setTableName] = useState("");
  const [artifactMark, setArtifactMark] = useState("");
  const [parametersMark, setParametersMark] = useState("");
  const [loadingParams, setLoadingParams] = useState(false);
  const [activeJob, setActiveJob] = useState<JobRecord | null>(jobInit);
  const [phase, setPhase] = useState("running");
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [view, setView] = useState(viewInit);
  const handled = useRef<string | null>(null);
  useProjectStudioLifecycle({
    t: translate,
    detail,
    summaryFocus,
    workspaceActiveProjectId: workspaceId,
    visibleTabs: tabs,
    tab,
    setTab,
    focus: detail?.focus ?? "full",
    sidecarOnline: sidecar,
    refreshList: api.refreshList,
    setError,
    selectedId,
    setSelectedId,
    setDetail,
    setTable: () => setTableName("table"),
    setAnnotations,
    setArtifacts: () => setArtifactMark("art"),
    setParameters: () => setParametersMark("params"),
    setParametersLoading: setLoadingParams,
    loadDetail: api.loadDetail,
    loadTable: api.loadTable,
    loadArtifacts: api.loadArtifacts,
    clearGoneProject: api.clearGone,
    view,
    refreshProjectData: api.refreshProjectData,
    annotations,
    annotationsLoading: false,
    loadAnnotations: api.loadAnnotations,
    loadParameters: api.loadParameters,
    activeJob,
    setActiveJob,
    handledJobIdRef: handled,
    endBusy: api.endBusy,
    setWizardPhase: setPhase,
    setWizardError,
    setView,
  });
  return (
    <div>
      <output data-selected>{selectedId ?? ""}</output>
      <output data-detail>{detail?.display_name ?? ""}</output>
      <output data-tab>{tab}</output>
      <output data-error>{error ?? ""}</output>
      <output data-table>{tableName}</output>
      <output data-art>{artifactMark}</output>
      <output data-params>{parametersMark}</output>
      <output data-loading>{loadingParams ? "1" : "0"}</output>
      <output data-phase>{phase}</output>
      <output data-wizard>{wizardError ?? ""}</output>
      <output data-view>{view}</output>
      <output data-job>{activeJob?.id ?? ""}</output>
      <button type="button" onClick={() => setTab("annotations")}>
        annotations
      </button>
      <button type="button" onClick={() => setTab("parameters")}>
        parameters
      </button>
      <button type="button" onClick={() => setActiveJob(jobInit)}>
        same-job
      </button>
    </div>
  );
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("useProjectStudioLifecycle", () => {
  beforeEach(() => {
    api.refreshList.mockReset();
    api.refreshList.mockResolvedValue(undefined);
    api.loadDetail.mockReset();
    api.loadDetail.mockResolvedValue(coverageProject());
    api.loadTable.mockReset();
    api.loadTable.mockResolvedValue(undefined);
    api.loadArtifacts.mockReset();
    api.loadArtifacts.mockResolvedValue(undefined);
    api.loadAnnotations.mockReset();
    api.loadAnnotations.mockResolvedValue(undefined);
    api.loadParameters.mockReset();
    api.loadParameters.mockResolvedValue(undefined);
    api.refreshProjectData.mockReset();
    api.refreshProjectData.mockResolvedValue(undefined);
    api.clearGone.mockReset();
    api.endBusy.mockReset();
  });

  it("follows the active project, clamps a hidden tab, and reloads the studio", async () => {
    rememberProjectStudio("p1", { detail: coverageProject() });
    const view = renderWithProviders(
      <Harness selectedInit="old" tabInit="annotations" tabs={["recordings", "parameters"]} />,
    );
    await flush();
    expect(view.container.querySelector("[data-selected]")?.textContent).toBe("p1");
    expect(view.container.querySelector("[data-tab]")?.textContent).toBe("recordings");
    expect(view.container.querySelector("[data-detail]")?.textContent).toBe("Fjord");
    expect(api.refreshList).toHaveBeenCalled();
    expect(api.loadDetail).toHaveBeenCalledWith("p1");
    expect(loadWorkspace().activeProjectFocus).toBe("full");
    view.unmount();

    const mismatch = renderWithProviders(
      <Harness summaryFocus="recognition" detailInit={{ ...coverageProject(), focus: "full" }} />,
    );
    await flush();
    mismatch.unmount();

    api.loadDetail.mockClear();
    const offline = renderWithProviders(<Harness sidecar={false} selectedInit={null} workspaceId={null} />);
    expect(api.loadDetail).not.toHaveBeenCalled();
    offline.unmount();
  });

  it("clears a missing project and reports other load errors", async () => {
    api.loadDetail.mockRejectedValue(new Error("Project not found"));
    api.loadTable.mockRejectedValue(new Error("Project not found"));
    api.loadArtifacts.mockRejectedValue(new Error("table broke"));
    const view = renderWithProviders(<Harness />);
    await flush();
    expect(api.clearGone).toHaveBeenCalledWith("p1");
    expect(view.container.querySelector("[data-error]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();

    let rejectLate: (err: unknown) => void = () => undefined;
    api.loadDetail.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectLate = reject;
        }),
    );
    api.loadTable.mockResolvedValue(undefined);
    api.loadArtifacts.mockResolvedValue(undefined);
    api.clearGone.mockClear();
    const pending = renderWithProviders(<Harness />);
    pending.unmount();
    await act(async () => {
      rejectLate(new Error("too late"));
      await Promise.resolve();
    });
    expect(api.clearGone).not.toHaveBeenCalled();
  });

  it("refreshes on focus and when parameters are saved", async () => {
    const view = renderWithProviders(<Harness />);
    await flush();
    api.refreshProjectData.mockClear();
    const hidden = Object.getOwnPropertyDescriptor(document, "visibilityState");
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(api.refreshProjectData).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(api.refreshProjectData).toHaveBeenCalledWith("p1");

    act(() => {
      window.dispatchEvent(
        new CustomEvent(PROJECT_PARAMETERS_SAVED_EVENT, { detail: { projectId: "other" } }),
      );
    });
    act(() => {
      window.dispatchEvent(
        new CustomEvent(PROJECT_PARAMETERS_SAVED_EVENT, { detail: { projectId: "p1" } }),
      );
    });
    await flush();
    expect(api.loadParameters).toHaveBeenCalledWith("p1", { silent: true });

    api.loadParameters.mockRejectedValueOnce(new Error("Project not found"));
    act(() => {
      window.dispatchEvent(
        new CustomEvent(PROJECT_PARAMETERS_SAVED_EVENT, { detail: { projectId: "p1" } }),
      );
    });
    await flush();
    expect(api.clearGone).toHaveBeenCalledWith("p1");

    api.loadAnnotations.mockRejectedValueOnce(new Error("Project not found"));
    const ann = Array.from(view.container.querySelectorAll("button")).find(
      (node) => node.textContent === "annotations",
    )!;
    act(() => ann.click());
    await flush();
    expect(api.loadAnnotations).toHaveBeenCalledWith("p1");

    api.loadParameters.mockRejectedValueOnce(new Error("params broke"));
    const params = Array.from(view.container.querySelectorAll("button")).find(
      (node) => node.textContent === "parameters",
    )!;
    act(() => params.click());
    await flush();
    expect(view.container.querySelector("[data-error]")?.textContent?.length).toBeGreaterThan(0);
    expect(view.container.querySelector("[data-loading]")?.textContent).toBe("1");
    if (hidden) Object.defineProperty(document, "visibilityState", hidden);
    view.unmount();
  });

  it("finishes an init job and polls while the studio is open", async () => {
    const failed = { ...coverageJob("failed"), id: "job-init", error: "disk full" };
    const view = renderWithProviders(<Harness viewInit="wizard" jobInit={failed} />);
    await flush();
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("form");
    expect(view.container.querySelector("[data-wizard]")?.textContent).toContain("disk");
    expect(view.container.querySelector("[data-job]")?.textContent).toBe("");
    expect(api.endBusy).toHaveBeenCalledTimes(1);
    const again = Array.from(view.container.querySelectorAll("button")).find(
      (node) => node.textContent === "same-job",
    )!;
    act(() => again.click());
    expect(api.endBusy).toHaveBeenCalledTimes(1);
    view.unmount();

    const cancelled = renderWithProviders(
      <Harness
        viewInit="studio"
        jobInit={{ ...coverageJob("failed"), id: "job-cancel", status: "cancelled", error: null }}
      />,
    );
    await flush();
    expect(cancelled.container.querySelector("[data-error]")?.textContent).toBe("");
    cancelled.unmount();

    const done = renderWithProviders(
      <Harness viewInit="wizard" jobInit={{ ...coverageJob("completed"), id: "job-done" }} />,
    );
    await flush();
    expect(done.container.querySelector("[data-view]")?.textContent).toBe("studio");
    expect(api.refreshProjectData).toHaveBeenCalled();
    done.unmount();

    const ticks: Array<() => void> = [];
    const origInterval = window.setInterval.bind(window);
    const intervalSpy = vi.spyOn(window, "setInterval").mockImplementation(((
      fn: TimerHandler,
      ms?: number,
      ...rest: unknown[]
    ) => {
      if (ms === 12_000 && typeof fn === "function") ticks.push(() => fn());
      return origInterval(fn, ms, ...(rest as []));
    }) as typeof window.setInterval);
    try {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "visible",
      });
      api.refreshProjectData.mockClear();
      const polling = renderWithProviders(<Harness />);
      await flush();
      expect(ticks.length).toBeGreaterThan(0);
      act(() => {
        ticks[ticks.length - 1]?.();
      });
      expect(api.refreshProjectData).toHaveBeenCalledWith("p1", { fresh: false });
      polling.unmount();
    } finally {
      intervalSpy.mockRestore();
    }
  });
});
