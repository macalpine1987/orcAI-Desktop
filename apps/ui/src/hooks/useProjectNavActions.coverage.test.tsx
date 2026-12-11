import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRecord, ProjectRecordingTable, ProjectSummary } from "../api/projects";
import i18n from "../i18n";
import { coverageProject, coverageRecording, coverageSummary, coverageTableRow } from "../test/coverageFixtures";
import { renderWithProviders } from "../test/render";
import { loadWorkspace } from "../workspace/storage";
import { useProjectNavActions } from "./useProjectNavActions";

const updateProject = vi.hoisted(() => vi.fn());
const fetchProjectRecordings = vi.hoisted(() => vi.fn());
const fetchProjectRecordingTable = vi.hoisted(() => vi.fn());
const navigate = vi.hoisted(() => vi.fn());
const hydrateFromProject = vi.hoisted(() => vi.fn());
const sessionCtl = vi.hoisted(() => ({ on: false }));
const queueCtl = vi.hoisted(() => ({ build: "real" as "real" | "null", sync: "real" as "real" | "null" }));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>("../api/projects");
  return {
    ...actual,
    updateProject: (...args: unknown[]) => updateProject(...args),
    fetchProjectRecordings: (...args: unknown[]) => fetchProjectRecordings(...args),
    fetchProjectRecordingTable: (...args: unknown[]) => fetchProjectRecordingTable(...args),
  };
});

vi.mock("../predict/PredictSessionContext", () => ({
  usePredictSessionOptional: () => (sessionCtl.on ? { hydrateFromProject } : null),
}));

vi.mock("../workspace/predictQueue", async () => {
  const actual = await vi.importActual<typeof import("../workspace/predictQueue")>(
    "../workspace/predictQueue",
  );
  return {
    ...actual,
    buildPredictQueue: (...args: unknown[]) =>
      queueCtl.build === "null"
        ? null
        : actual.buildPredictQueue(...(args as Parameters<typeof actual.buildPredictQueue>)),
    syncQueueWithProjectRecordings: (...args: unknown[]) =>
      queueCtl.sync === "null"
        ? null
        : actual.syncQueueWithProjectRecordings(
            ...(args as Parameters<typeof actual.syncQueueWithProjectRecordings>),
          ),
  };
});

function summary(patch: Partial<ProjectSummary> = {}): ProjectSummary {
  return { ...coverageSummary(), ...patch };
}

function projectTable(): ProjectRecordingTable {
  return {
    project_id: "p1",
    table_path: "/proj/Fjord/recording_table.csv",
    table_exists: true,
    updated_at: 1,
    columns: ["recording"],
    standard_columns: ["recording"],
    class_columns: [],
    calls: [],
    target_sampling_rate_hz: 48000,
    default_channel: 1,
    row_count: 1,
    rows: [coverageTableRow()],
  };
}

function Harness({
  detailInit = coverageProject() as ProjectRecord | null,
  summaryInit = summary() as ProjectSummary | null,
  tableInit = projectTable() as ProjectRecordingTable | null,
  selected = ["01.wav"] as string[],
  engine = true,
  blocked = false,
  needsRefresh = false,
  busyOk = true,
  workspaceId = "p1",
}: {
  detailInit?: ProjectRecord | null;
  summaryInit?: ProjectSummary | null;
  tableInit?: ProjectRecordingTable | null;
  selected?: string[];
  engine?: boolean;
  blocked?: boolean;
  needsRefresh?: boolean;
  busyOk?: boolean;
  workspaceId?: string;
}) {
  const [detail, setDetail] = useState(detailInit);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("recordings");
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [synced, setSynced] = useState("");
  const actions = useProjectNavActions({
    t: i18n.t.bind(i18n),
    detail,
    summary: summaryInit,
    table: tableInit,
    selectedRows: new Set(selected),
    engineReady: engine,
    workspaceActiveProjectId: workspaceId,
    predictBlocked: blocked,
    tableNeedsRefresh: needsRefresh,
    beginBusy: () => busyOk,
    endBusy: () => undefined,
    setError,
    setDetail,
    refreshSummary: async () => undefined,
    runTableSync: async (id) => {
      setSynced(id);
    },
    setRefreshOpen,
    setTab,
    navigate,
  });
  return (
    <div>
      <output data-error>{error ?? ""}</output>
      <output data-auto>{String(detail?.auto_sync_recording_table)}</output>
      <output data-tab>{tab}</output>
      <output data-refresh>{refreshOpen ? "1" : "0"}</output>
      <output data-synced>{synced}</output>
      <output data-train>{actions.trainWizardBlocked ? "1" : "0"}</output>
      <button type="button" onClick={() => void actions.onToggleAutoSyncCsv(true)}>
        sync-on
      </button>
      <button type="button" onClick={() => void actions.onToggleAutoSyncCsv(false)}>
        sync-off
      </button>
      <button type="button" onClick={() => actions.onPredict()}>
        predict
      </button>
      <button type="button" onClick={() => void actions.openPredict("filter")}>
        filter
      </button>
      <button type="button" onClick={() => actions.onOpenTraining()}>
        train
      </button>
      <button
        type="button"
        onClick={() =>
          actions.onNextStep({ action: "sync_table", command: "sync", route: "/projects", count: 1 })
        }
      >
        next-sync
      </button>
      <button
        type="button"
        onClick={() =>
          actions.onNextStep({ action: "annotate", command: "ann", route: "/projects", count: 1 })
        }
      >
        next-ann
      </button>
      <button
        type="button"
        onClick={() =>
          actions.onNextStep({ action: "predict", command: "predict", route: "/predict", count: 1 })
        }
      >
        next-predict
      </button>
      <button
        type="button"
        onClick={() =>
          actions.onNextStep({ action: "filter", command: "filter", route: "/predict", count: 1 })
        }
      >
        next-filter
      </button>
      <button
        type="button"
        onClick={() =>
          actions.onNextStep({
            action: "train",
            command: "train",
            route: "/pipeline",
            count: 1,
          })
        }
      >
        next-train
      </button>
      <button
        type="button"
        onClick={() =>
          actions.onNextStep({
            action: "results",
            command: "results",
            route: "/results",
            routeState: { tab: "summary" },
            count: 1,
          })
        }
      >
        next-results
      </button>
      <button
        type="button"
        onClick={() =>
          actions.onNextStep({ action: "create_tvt", command: "tvt", route: "/pipeline", count: 1 })
        }
      >
        next-tvt
      </button>
    </div>
  );
}

function click(container: HTMLElement, label: string) {
  const button = Array.from(container.querySelectorAll("button")).find((node) => node.textContent === label)!;
  act(() => button.click());
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("useProjectNavActions", () => {
  beforeEach(async () => {
    updateProject.mockReset();
    updateProject.mockImplementation(async (_id: string, patch: { auto_sync_recording_table: boolean }) => ({
      ...coverageProject(),
      ...patch,
    }));
    fetchProjectRecordings.mockReset();
    fetchProjectRecordings.mockResolvedValue([coverageRecording()]);
    fetchProjectRecordingTable.mockReset();
    fetchProjectRecordingTable.mockResolvedValue(projectTable());
    navigate.mockReset();
    hydrateFromProject.mockReset();
    sessionCtl.on = false;
    queueCtl.build = "real";
    queueCtl.sync = "real";
    await i18n.changeLanguage("ru");
  });

  it("saves auto-sync and starts a table update when the csv is stale", async () => {
    const view = renderWithProviders(
      <Harness
        detailInit={{ ...coverageProject(), auto_sync_recording_table: false }}
        needsRefresh
      />,
    );
    click(view.container, "sync-on");
    await flush();
    expect(view.container.querySelector("[data-auto]")?.textContent).toBe("true");
    expect(view.container.querySelector("[data-synced]")?.textContent).toBe("p1");
    expect(loadWorkspace().activeProjectId).toBe("p1");

    updateProject.mockRejectedValueOnce(new Error("no save"));
    click(view.container, "sync-off");
    await flush();
    expect(view.container.querySelector("[data-auto]")?.textContent).toBe("true");
    expect(view.container.querySelector("[data-error]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();

    const quiet = renderWithProviders(<Harness busyOk={false} />);
    click(quiet.container, "sync-on");
    expect(updateProject).toHaveBeenCalledTimes(2);
    quiet.unmount();

    const empty = renderWithProviders(<Harness detailInit={null} />);
    click(empty.container, "sync-on");
    click(empty.container, "predict");
    click(empty.container, "train");
    click(empty.container, "next-sync");
    expect(navigate).not.toHaveBeenCalled();
    empty.unmount();
  });

  it("opens predict for a selection and refuses a project that is not ready", async () => {
    sessionCtl.on = true;
    const view = renderWithProviders(<Harness />);
    click(view.container, "predict");
    await flush();
    expect(hydrateFromProject).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith("/predict", { state: { tab: "run" } });

    navigate.mockClear();
    click(view.container, "filter");
    await flush();
    expect(navigate).toHaveBeenCalledWith("/predict", { state: { tab: "filter" } });
    view.unmount();

    const blocked = renderWithProviders(<Harness blocked />);
    click(blocked.container, "predict");
    expect(blocked.container.querySelector("[data-error]")?.textContent).toContain(
      i18n.t("projects.studio.table.predictBlockedStale"),
    );
    blocked.unmount();

    const bare = renderWithProviders(
      <Harness detailInit={{ ...coverageProject(), initialized: false }} />,
    );
    click(bare.container, "predict");
    expect(bare.container.querySelector("[data-error]")?.textContent).toContain(
      i18n.t("app.navRequiresProjectInit"),
    );
    bare.unmount();

    const noRows = renderWithProviders(<Harness tableInit={{ ...projectTable(), rows: [] }} />);
    click(noRows.container, "filter");
    expect(noRows.container.querySelector("[data-error]")?.textContent).toContain(
      i18n.t("app.navRequiresRecordingRow"),
    );
    noRows.unmount();
  });

  it("handles an empty recording list, a null queue, and a failed load", async () => {
    fetchProjectRecordings.mockResolvedValue([]);
    const view = renderWithProviders(<Harness selected={[]} />);
    click(view.container, "filter");
    await flush();
    expect(navigate).toHaveBeenCalledWith("/predict", { state: { tab: "filter" } });
    navigate.mockClear();
    click(view.container, "predict");
    await flush();
    expect(view.container.querySelector("[data-error]")?.textContent).toContain(
      i18n.t("projects.openInPredictNeedWavs"),
    );
    view.unmount();

    fetchProjectRecordings.mockResolvedValue([coverageRecording()]);
    queueCtl.build = "null";
    const built = renderWithProviders(<Harness />);
    click(built.container, "predict");
    await flush();
    expect(built.container.querySelector("[data-error]")?.textContent).toContain(
      i18n.t("projects.openInPredictNeedWavs"),
    );
    built.unmount();

    queueCtl.build = "real";
    queueCtl.sync = "null";
    sessionCtl.on = true;
    const synced = renderWithProviders(<Harness selected={[]} />);
    click(synced.container, "filter");
    await flush();
    expect(navigate).toHaveBeenCalledWith("/predict", { state: { tab: "filter" } });
    synced.unmount();

    fetchProjectRecordings.mockRejectedValue(new Error("recordings down"));
    const failed = renderWithProviders(<Harness tableInit={null} busyOk />);
    click(failed.container, "predict");
    await flush();
    expect(failed.container.querySelector("[data-error]")?.textContent?.length).toBeGreaterThan(0);
    failed.unmount();

    fetchProjectRecordings.mockClear();
    const gated = renderWithProviders(<Harness busyOk={false} />);
    click(gated.container, "predict");
    await flush();
    expect(fetchProjectRecordings).not.toHaveBeenCalled();
    gated.unmount();
  });

  it("follows the next step and stays on training when annotations are missing", async () => {
    const view = renderWithProviders(<Harness />);
    expect(view.container.querySelector("[data-train]")?.textContent).toBe("0");
    click(view.container, "train");
    expect(navigate).toHaveBeenCalledWith("/pipeline");
    click(view.container, "next-sync");
    expect(view.container.querySelector("[data-refresh]")?.textContent).toBe("1");
    click(view.container, "next-ann");
    expect(view.container.querySelector("[data-tab]")?.textContent).toBe("annotations");
    click(view.container, "next-results");
    expect(navigate).toHaveBeenCalledWith("/results", { state: { tab: "summary" } });
    click(view.container, "next-predict");
    await flush();
    expect(navigate).toHaveBeenCalledWith("/predict", { state: { tab: "run" } });
    view.unmount();

    const blockedSummary = summary();
    blockedSummary.readiness_lines = {
      ...blockedSummary.readiness_lines,
      annotations: { ...blockedSummary.readiness_lines.annotations, annotated: 0, paired_files: 0 },
      recordings: { ...blockedSummary.readiness_lines.recordings, table_rows: 0 },
    };
    const blocked = renderWithProviders(<Harness summaryInit={blockedSummary} />);
    expect(blocked.container.querySelector("[data-train]")?.textContent).toBe("1");
    navigate.mockClear();
    click(blocked.container, "train");
    click(blocked.container, "next-train");
    click(blocked.container, "next-tvt");
    expect(navigate).not.toHaveBeenCalled();
    blocked.unmount();

    const stale = renderWithProviders(<Harness blocked />);
    click(stale.container, "next-predict");
    expect(stale.container.querySelector("[data-error]")?.textContent).toContain(
      i18n.t("projects.studio.table.predictBlockedStale"),
    );
    click(stale.container, "next-filter");
    await flush();
    expect(navigate).toHaveBeenCalledWith("/predict", { state: { tab: "filter" } });
    stale.unmount();
  });
});
