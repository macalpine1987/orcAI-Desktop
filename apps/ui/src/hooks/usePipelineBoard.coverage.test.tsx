import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { PROJECT_PARAMETERS_SAVED_EVENT } from "../lib/projectParametersEvents";
import { renderWithProviders } from "../test/render";
import { coveragePipeline } from "../test/coverageFixtures";
import { usePipelineBoard } from "./usePipelineBoard";

const workspace = vi.hoisted(() => ({
  activeProjectId: "p1" as string | null,
  projectDir: "/proj/Fjord",
  projectName: "Fjord",
  activeProjectFocus: "full" as "full" | "recognition" | "training",
  activeProjectKind: "recognition" as const,
  activeProjectInitialized: true,
}));

const summary = vi.hoisted(() => ({ tableRows: 1 }));
const navigate = vi.hoisted(() => vi.fn());

const api = vi.hoisted(() => ({
  fetchProjectPipeline: vi.fn(async () => coveragePipeline()),
  fetchProjectTrainMonitor: vi.fn(async () => ({ phase: "done" })),
  createJob: vi.fn(async (command: string) => ({
    id: `job-${command}`,
    status: "pending",
    command,
    project_dir: "/proj/Fjord",
  })),
  cancelJob: vi.fn(async () => undefined),
  openMonitor: vi.fn(async () => undefined),
}));

vi.mock("./useWorkspace", () => ({
  useWorkspace: () => workspace,
}));

vi.mock("./useSidecarStatus", () => ({
  useSidecarStatus: () => ({ engineReady: true, online: true, sidecarPhase: "running" }),
}));

vi.mock("./useProjectSummary", () => ({
  useProjectSummary: () => ({
    summary: { readiness_lines: { recordings: { table_rows: summary.tableRows } } },
    loading: false,
  }),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom",
  );
  return { ...actual, useNavigate: () => navigate };
});

vi.mock("./useTrackJobInLab", () => ({
  useTrackJobInLab: () => () => undefined,
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProjectPipeline: api.fetchProjectPipeline,
    fetchProjectTrainMonitor: api.fetchProjectTrainMonitor,
  };
});

vi.mock("../api/jobs", async () => {
  const actual = await vi.importActual<typeof import("../api/jobs")>("../api/jobs");
  return { ...actual, createJob: api.createJob, cancelJob: api.cancelJob };
});

vi.mock("../platform/trainMonitorWindow", () => ({
  openOrFocusTrainMonitorWindow: api.openMonitor,
}));

function Harness() {
  const board = usePipelineBoard();
  const step = board.board?.steps.find((row) => row.id === "create-spectrograms");
  const train = board.board?.steps.find((row) => row.id === "train");
  return (
    <div>
      <span data-steps>{board.board?.steps.length ?? 0}</span>
      <span data-err>{board.error ?? ""}</span>
      <span data-notice>{board.notice ?? ""}</span>
      <span data-view>{board.view}</span>
      <span data-plan>{board.optimisticPlan?.plan_id ?? ""}</span>
      <button type="button" onClick={() => void board.refreshBoard()}>
        refresh
      </button>
      <button type="button" onClick={() => step && void board.runStep(step)}>
        run
      </button>
      <button type="button" onClick={() => train && void board.cancelStep(train)}>
        cancel
      </button>
      <button type="button" onClick={() => void board.exportParams()}>
        export
      </button>
      <button type="button" onClick={() => board.setView("monitor")}>
        monitor
      </button>
      <button
        type="button"
        onClick={() =>
          board.setOptimisticPlan({
            plan_id: "opt",
            commands: ["train"],
            includes_hpsearch: false,
          })
        }
      >
        optimistic
      </button>
    </div>
  );
}

describe("usePipelineBoard", () => {
  it("loads the board, runs a step, cancels a failed step, and opens the monitor", async () => {
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.querySelector("[data-steps]")?.textContent).toBe("8");
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click("run");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.createJob).toHaveBeenCalled();
    await act(async () => {
      click("cancel");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.cancelJob).toHaveBeenCalledWith("job-train");
    await act(async () => {
      click("refresh");
      await new Promise((r) => setTimeout(r, 20));
    });
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    await act(async () => {
      click("export");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PROJECT_PARAMETERS_SAVED_EVENT, { detail: { projectId: "p1" } }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      click("monitor");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.openMonitor).toHaveBeenCalled();
    view.unmount();
  });

  it("sends a hyperparameter-search wizard link back to the board", async () => {
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline?view=wizard&scenario=hpsearch"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.querySelector("[data-view]")?.textContent).toBe("board");
    expect(api.fetchProjectPipeline).toHaveBeenCalled();
    view.unmount();
  });

  it("leaves the pipeline when the project cannot train and reports a failed refresh", async () => {
    workspace.activeProjectFocus = "recognition";
    const redirected = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(navigate).toHaveBeenCalledWith("/", { replace: true });
    redirected.unmount();
    workspace.activeProjectFocus = "full";

    summary.tableRows = 0;
    navigate.mockClear();
    const empty = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(navigate).toHaveBeenCalledWith("/projects", { replace: true });
    empty.unmount();
    summary.tableRows = 1;

    api.fetchProjectTrainMonitor.mockRejectedValueOnce(new Error("phase down"));
    const phase = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(phase.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    api.fetchProjectPipeline.mockRejectedValueOnce(new Error("refresh down"));
    const refresh = Array.from(phase.container.querySelectorAll("button")).find(
      (node) => node.textContent === "refresh",
    );
    await act(async () => {
      refresh?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(phase.container.querySelector("[data-err]")?.textContent).toContain("refresh down");
    phase.unmount();
  });

  it("sends an in-progress wizard back to the board and drops a matching optimistic plan", async () => {
    const board = coveragePipeline();
    board.active_plan = {
      plan_id: "opt",
      commands: ["train"],
      includes_hpsearch: false,
    };
    api.fetchProjectPipeline.mockResolvedValue(board);
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/pipeline?view=wizard&scenario=finetune"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.querySelector("[data-view]")?.textContent).toBe("board");
    const optimistic = Array.from(view.container.querySelectorAll("button")).find(
      (node) => node.textContent === "optimistic",
    );
    await act(async () => {
      optimistic?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-plan]")?.textContent).toBe("");
    api.openMonitor.mockRejectedValueOnce(new Error("window failed"));
    const monitor = Array.from(view.container.querySelectorAll("button")).find(
      (node) => node.textContent === "monitor",
    );
    await act(async () => {
      monitor?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-err]")?.textContent).toContain("window failed");
    view.unmount();
    api.fetchProjectPipeline.mockResolvedValue(coveragePipeline());
  });
});
