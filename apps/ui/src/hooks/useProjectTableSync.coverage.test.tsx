import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRecord, ProjectRecordingTable, ProjectSummary } from "../api/projects";
import i18n from "../i18n";
import { coverageProject, coverageSummary, coverageTableRow } from "../test/coverageFixtures";
import { renderWithProviders } from "../test/render";
import { loadWorkspace } from "../workspace/storage";
import { useProjectTableSync } from "./useProjectTableSync";

const fetchProject = vi.hoisted(() => vi.fn());
const runProjectRecordingTableSync = vi.hoisted(() => vi.fn());

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>("../api/projects");
  return {
    ...actual,
    fetchProject: (...args: unknown[]) => fetchProject(...args),
  };
});

vi.mock("../lib/runProjectRecordingTableSync", () => ({
  runProjectRecordingTableSync: (...args: unknown[]) => runProjectRecordingTableSync(...args),
}));

function table(patch: Partial<ProjectRecordingTable> = {}): ProjectRecordingTable {
  return {
    project_id: "p1",
    table_path: "/proj/Fjord/recording_table.csv",
    table_exists: true,
    updated_at: 1,
    columns: ["recording", "BR"],
    standard_columns: ["recording"],
    class_columns: ["BR"],
    calls: ["BR"],
    target_sampling_rate_hz: 48000,
    default_channel: 1,
    row_count: 1,
    rows: [{ ...coverageTableRow(), wav_exists: true }],
    ...patch,
  };
}

function Harness({
  initialDetail = coverageProject() as ProjectRecord | null,
  initialSummary = null as ProjectSummary | null,
  initialTable = table() as ProjectRecordingTable | null,
  initialEngine = false,
  workspaceId = "p1",
}: {
  initialDetail?: ProjectRecord | null;
  initialSummary?: ProjectSummary | null;
  initialTable?: ProjectRecordingTable | null;
  initialEngine?: boolean;
  workspaceId?: string;
}) {
  const [detail, setDetail] = useState(initialDetail);
  const [engineReady, setEngineReady] = useState(initialEngine);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshOpen, setRefreshOpen] = useState(false);
  const [refreshed, setRefreshed] = useState("");
  const sync = useProjectTableSync({
    detail,
    summary: initialSummary,
    table: initialTable,
    engineReady,
    workspaceActiveProjectId: workspaceId,
    trackJobInLab: () => undefined,
    loadDetail: async (id) => ({ ...(detail ?? coverageProject()), id }),
    refreshProjectData: async (id) => {
      setRefreshed(id);
    },
    setBusy,
    setError,
    setRefreshOpen,
    formatError: (err) => (err instanceof Error ? err.message : "bad"),
  });
  return (
    <div>
      <output data-status>{sync.tableSyncStatus}</output>
      <output data-wav>{sync.wavCount}</output>
      <output data-missing>{sync.callsColumnsMissing ? "1" : "0"}</output>
      <output data-refresh>{sync.tableNeedsRefresh ? "1" : "0"}</output>
      <output data-blocked>{sync.predictBlocked ? "1" : "0"}</output>
      <output data-auto>{sync.autoSyncCsv ? "1" : "0"}</output>
      <output data-busy>{busy ? "1" : "0"}</output>
      <output data-error>{error ?? ""}</output>
      <output data-open>{refreshOpen ? "1" : "0"}</output>
      <output data-refreshed>{refreshed}</output>
      <button type="button" onClick={() => setEngineReady(true)}>
        engine-on
      </button>
      <button type="button" onClick={() => setEngineReady(false)}>
        engine-off
      </button>
      <button type="button" onClick={() => setDetail(null)}>
        clear-detail
      </button>
      <button
        type="button"
        onClick={() =>
          void sync.syncAfterChange({
            project: detail ?? coverageProject(),
            mode: "merge",
          })
        }
      >
        queue-sync
      </button>
      <button
        type="button"
        onClick={() =>
          void sync.syncAfterChange({
            project: { ...(detail ?? coverageProject()), auto_sync_recording_table: false },
            mode: "create",
            wantSync: true,
            applyActiveOnDefer: true,
            onDeferRefresh: async (project) => setRefreshed(`defer:${project.id}`),
          })
        }
      >
        defer-sync
      </button>
      <button
        type="button"
        onClick={() =>
          void sync.syncAfterChange({
            project: detail ?? coverageProject(),
            mode: "merge",
            queuePending: false,
            markStaleNotice: true,
          })
        }
      >
        stale-notice
      </button>
      <button
        type="button"
        onClick={() =>
          void sync.onConfirmRefresh({ mode: "rebuild", extras: { default_channel: 2 } })
        }
      >
        confirm
      </button>
      <button type="button" onClick={() => void sync.runTableSync("p1", "merge")}>
        run-sync
      </button>
    </div>
  );
}

function click(container: HTMLElement, label: string) {
  const button = Array.from(container.querySelectorAll("button")).find((node) => node.textContent === label)!;
  act(() => button.click());
}

describe("useProjectTableSync", () => {
  beforeEach(async () => {
    fetchProject.mockReset();
    fetchProject.mockResolvedValue(coverageProject());
    runProjectRecordingTableSync.mockReset();
    runProjectRecordingTableSync.mockResolvedValue({ id: "job-sync" });
    await i18n.changeLanguage("ru");
  });

  it("queues a sync while the engine is down and runs it when the engine returns", async () => {
    const summary = coverageSummary();
    summary.recording_table.sync_status = "stale";
    const view = renderWithProviders(
      <Harness
        initialSummary={summary}
        initialTable={table({ calls: ["SS"], class_columns: ["BR"] })}
      />,
    );
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("stale");
    expect(view.container.querySelector("[data-missing]")?.textContent).toBe("1");
    expect(view.container.querySelector("[data-blocked]")?.textContent).toBe("1");
    expect(view.container.querySelector("[data-wav]")?.textContent).toBe("1");

    click(view.container, "queue-sync");
    await act(async () => {
      await Promise.resolve();
    });
    expect(runProjectRecordingTableSync).not.toHaveBeenCalled();

    click(view.container, "engine-on");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(runProjectRecordingTableSync).toHaveBeenCalled();
    expect(loadWorkspace().projectName).toBe("Fjord");
    view.unmount();
  });

  it("puts the project back in the queue when the deferred sync fails", async () => {
    fetchProject.mockRejectedValueOnce(new Error("offline"));
    const view = renderWithProviders(<Harness />);
    click(view.container, "queue-sync");
    click(view.container, "engine-on");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(runProjectRecordingTableSync).not.toHaveBeenCalled();

    fetchProject.mockResolvedValue({ ...coverageProject(), auto_sync_recording_table: false });
    click(view.container, "engine-off");
    click(view.container, "engine-on");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(runProjectRecordingTableSync).not.toHaveBeenCalled();
    view.unmount();
  });

  it("defers, marks the table stale, and confirms a refresh", async () => {
    const view = renderWithProviders(<Harness workspaceId="other" />);
    click(view.container, "defer-sync");
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.container.querySelector("[data-refreshed]")?.textContent).toBe("defer:p1");

    click(view.container, "stale-notice");
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.container.querySelector("[data-error]")?.textContent).toContain(
      i18n.t("projects.studio.table.tableStale"),
    );

    click(view.container, "confirm");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(runProjectRecordingTableSync).toHaveBeenCalledWith(
      "p1",
      "rebuild",
      expect.objectContaining({ extras: { default_channel: 2 } }),
    );
    expect(view.container.querySelector("[data-busy]")?.textContent).toBe("0");
    expect(view.container.querySelector("[data-open]")?.textContent).toBe("0");
    expect(loadWorkspace().activeProjectId).not.toBe("p1");

    runProjectRecordingTableSync.mockRejectedValueOnce(new Error("sync broke"));
    click(view.container, "confirm");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(view.container.querySelector("[data-error]")?.textContent).toBe("sync broke");

    click(view.container, "clear-detail");
    click(view.container, "confirm");
    expect(view.container.querySelector("[data-busy]")?.textContent).toBe("0");
    view.unmount();
  });

  it("counts wavs from the project when the table is missing", async () => {
    const detail = { ...coverageProject(), wav_count: 4, recording_table_path: "", auto_sync_recording_table: false };
    const view = renderWithProviders(
      <Harness initialDetail={detail} initialTable={null} initialEngine />,
    );
    expect(view.container.querySelector("[data-wav]")?.textContent).toBe("4");
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("missing");
    expect(view.container.querySelector("[data-auto]")?.textContent).toBe("0");
    expect(view.container.querySelector("[data-refresh]")?.textContent).toBe("1");
    click(view.container, "run-sync");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(runProjectRecordingTableSync).toHaveBeenCalled();
    view.unmount();
  });
});
