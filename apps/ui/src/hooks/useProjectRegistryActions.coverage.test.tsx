import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { ProjectNameTakenError } from "../api/projects";
import { renderWithProviders } from "../test/render";
import { coverageProject } from "../test/coverageFixtures";
import { useProjectRegistryActions } from "./useProjectRegistryActions";

const api = vi.hoisted(() => ({
  registerProject: vi.fn(async () => coverageProject()),
  updateProject: vi.fn(async () => ({ ...coverageProject(), focus: "training" as const })),
  deleteProject: vi.fn(async () => undefined),
  startProjectInitJob: vi.fn(async () => ({
    id: "job-init",
    status: "pending",
    command: "init",
  })),
  pickDirectory: vi.fn(async () => "/proj/Opened"),
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>("../api/projects");
  return {
    ...actual,
    registerProject: api.registerProject,
    updateProject: api.updateProject,
    deleteProject: api.deleteProject,
    startProjectInitJob: api.startProjectInitJob,
  };
});

vi.mock("../platform/shell", () => ({
  revealInFileManager: vi.fn(async () => true),
}));

vi.mock("../platform/dialog", async () => {
  const actual = await vi.importActual<typeof import("../platform/dialog")>("../platform/dialog");
  return { ...actual, pickDirectory: api.pickDirectory };
});

function Harness() {
  const project = coverageProject();
  const handled = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(project.id);
  const actions = useProjectRegistryActions({
    t: ((key: string) => key) as never,
    projects: [project],
    detail: project,
    focus: "recognition",
    deleteTarget: project,
    selectedId: selected,
    engineReady: true,
    workspaceActiveProjectId: project.id,
    beginBusy: () => true,
    endBusy: () => undefined,
    setError,
    setSelectedId: setSelected,
    setTab: () => undefined,
    setDetail: () => undefined,
    setDeleteProjectOpen: () => undefined,
    setDeleteTarget: () => undefined,
    setActiveJob: () => undefined,
    handledJobIdRef: handled,
    refreshList: async () => [project],
    refreshSummary: async () => undefined,
    trackJobInLab: () => undefined,
    notifySaved: () => undefined,
  });
  return (
    <div>
      <span data-err>{error ?? ""}</span>
      <span data-id>{selected ?? ""}</span>
      <button type="button" onClick={() => actions.selectProject(project.id)}>
        select
      </button>
      <button type="button" onClick={() => void actions.onOpenExisting()}>
        open
      </button>
      <button type="button" onClick={() => void actions.onChangeFocus("training")}>
        focus
      </button>
      <button type="button" onClick={() => void actions.onDeleteProject(false)}>
        delete
      </button>
      <button type="button" onClick={() => void actions.onInit()}>
        init
      </button>
      <button type="button" onClick={actions.onOpenFolder}>
        folder
      </button>
    </div>
  );
}

describe("useProjectRegistryActions", () => {
  it("selects, retargets, deletes, and starts init", async () => {
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    const view = renderWithProviders(<Harness />);
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click("open");
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    (window as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {};
    await act(async () => {
      click("select");
      click("open");
      click("focus");
      click("init");
      click("folder");
      click("delete");
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(api.registerProject).toHaveBeenCalledWith("/proj/Opened");
    expect(api.deleteProject).toHaveBeenCalled();
    expect(api.startProjectInitJob).toHaveBeenCalled();
    view.unmount();
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });

  it("reports a taken project name", async () => {
    (window as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {};
    api.registerProject.mockRejectedValueOnce(
      new ProjectNameTakenError([{ reason: "display_name", display_name: "Fjord" }]),
    );
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === "open",
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });
});
