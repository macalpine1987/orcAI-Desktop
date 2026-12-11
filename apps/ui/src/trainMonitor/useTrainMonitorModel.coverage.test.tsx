import { act } from "react";
import { MemoryRouter, useSearchParams } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { clearSidecarBase, setSidecarBaseFromPort } from "../api/sidecar";
import { renderWithProviders } from "../test/render";
import { coverageJob, coverageMonitor } from "../test/coverageFixtures";

const workspace = vi.hoisted(() => ({ activeProjectId: "p1" as string | null }));

vi.mock("../hooks/useWorkspace", () => ({
  useWorkspace: () => ({
    activeProjectId: workspace.activeProjectId,
    projectDir: "/proj/Fjord",
    activeProjectFocus: "full",
    activeProjectKind: "recognition",
  }),
}));

const jobsList = vi.hoisted(() => ({
  refresh: vi.fn(async () => undefined),
  upsertJob: vi.fn(),
}));

vi.mock("../jobs/JobsListContext", () => ({
  useJobsListContext: () => jobsList,
}));

vi.mock("../api/sidecarControl", () => ({
  isTauriRuntime: () => false,
}));

vi.mock("../sidecar/SidecarContext", async () => {
  const actual = await vi.importActual<typeof import("../sidecar/SidecarContext")>(
    "../sidecar/SidecarContext",
  );
  return {
    ...actual,
    useSidecarStatus: () => ({ sidecarPhase: "running", online: true, engineReady: true }),
  };
});

vi.mock("../platform/trainMonitorWindow", () => ({
  closeTrainMonitorWindow: vi.fn(async () => undefined),
}));

const reveal = vi.hoisted(() => vi.fn(async () => true));

vi.mock("../platform/shell", () => ({
  revealInFileManager: (...args: unknown[]) => reveal(...args),
}));

const api = vi.hoisted(() => ({
  fetchProjectTrainMonitor: vi.fn(async () => coverageMonitor()),
  fetchJob: vi.fn(async () => coverageJob("running")),
  fetchJobLogSince: vi.fn(async () => ({ lines: ["epoch 1"], next_since: 1 })),
  cancelJob: vi.fn(async () => undefined),
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>("../api/projects");
  return { ...actual, fetchProjectTrainMonitor: api.fetchProjectTrainMonitor };
});

vi.mock("../api/jobs", async () => {
  const actual = await vi.importActual<typeof import("../api/jobs")>("../api/jobs");
  return {
    ...actual,
    fetchJob: api.fetchJob,
    fetchJobLogSince: api.fetchJobLogSince,
    cancelJob: api.cancelJob,
  };
});

import { isTransientRuntimeBindError, useTrainMonitorModel } from "./useTrainMonitorModel";

function Harness() {
  const model = useTrainMonitorModel();
  const [, setSearch] = useSearchParams();
  return (
    <div>
      <span data-phase>{model.snap?.phase ?? ""}</span>
      <span data-err>{model.jobError ?? ""}</span>
      <span data-log>{model.logLines.join("|")}</span>
      <span data-provisional>{model.provisionalTrain ?? ""}</span>
      <button type="button" onClick={model.stopTrain}>
        stop
      </button>
      <button type="button" onClick={() => void model.openFolder()}>
        folder
      </button>
      <button type="button" onClick={model.onClose}>
        close
      </button>
      <button type="button" onClick={() => setSearch({ project: "p2" })}>
        switch
      </button>
    </div>
  );
}

describe("useTrainMonitorModel", () => {
  it("loads a running snapshot and stops the job", async () => {
    setSidecarBaseFromPort(18741);
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/monitor?project=p1"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("running");
    await act(async () => {
      const stop = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === "stop",
      );
      stop?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.cancelJob).toHaveBeenCalledWith("job-train");
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("cancelled");
    await act(async () => {
      const folder = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === "folder",
      );
      folder?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(reveal).toHaveBeenCalled();
    view.unmount();
  });

  it("keeps a quiet bind error quiet, then shows a real monitor failure", async () => {
    expect(isTransientRuntimeBindError(new Error("Sidecar URL is not bound yet"))).toBe(true);
    expect(isTransientRuntimeBindError(new Error("other"))).toBe(false);
    setSidecarBaseFromPort(18741);
    api.fetchProjectTrainMonitor.mockImplementation(async () => {
      throw new Error("Sidecar URL is not bound yet");
    });
    const quiet = renderWithProviders(
      <MemoryRouter initialEntries={["/monitor?project=p1"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(quiet.container.querySelector("[data-err]")?.textContent).toBe("");
    quiet.unmount();

    api.fetchProjectTrainMonitor.mockImplementation(async () => {
      throw new Error("monitor down");
    });
    const failed = renderWithProviders(
      <MemoryRouter initialEntries={["/monitor?project=p-missing"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(failed.container.querySelector("[data-err]")?.textContent).toContain("monitor down");
    failed.unmount();
  });

  it("switches projects, closes on Escape, and reports a failed stop", async () => {
    setSidecarBaseFromPort(18741);
    const snap = coverageMonitor();
    snap.monitor = "val_custom";
    snap.epoch = 3;
    snap.history = { val_custom: [0.2] };
    api.fetchProjectTrainMonitor.mockResolvedValue(snap);
    api.fetchJob.mockRejectedValueOnce(new Error("job missing"));
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/monitor?project=p1"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.querySelector("[data-provisional]")?.textContent).toBe("0.6");
    await act(async () => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === "switch",
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(api.fetchProjectTrainMonitor).toHaveBeenCalledWith("p2");
    api.fetchProjectTrainMonitor.mockImplementation(async () => {
      throw new Error("refresh");
    });
    api.cancelJob.mockRejectedValueOnce(new Error("stop failed"));
    await act(async () => {
      const stop = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === "stop",
      );
      stop?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.querySelector("[data-err]")?.textContent).toContain("stop failed");
    reveal.mockRejectedValueOnce(new Error("no folder"));
    await act(async () => {
      const folder = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === "folder",
      );
      folder?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-err]")?.textContent).toContain("no folder");
    view.unmount();
    workspace.activeProjectId = null;
    clearSidecarBase();
    const idle = renderWithProviders(
      <MemoryRouter initialEntries={["/monitor"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(idle.container.querySelector("[data-phase]")?.textContent).toBe("");
    idle.unmount();
    workspace.activeProjectId = "p1";
    api.fetchProjectTrainMonitor.mockImplementation(async () => coverageMonitor());
  });
});
