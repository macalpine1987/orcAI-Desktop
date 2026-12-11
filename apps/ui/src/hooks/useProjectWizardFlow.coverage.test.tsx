import { useRef } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import { renderWithProviders } from "../test/render";
import { useProjectWizardFlow } from "./useProjectWizardFlow";

const projects = vi.hoisted(() => ({
  checkProjectNameAvailable: vi.fn(async () => ({ available: true, conflicts: [] })),
  createProject: vi.fn(async () => ({
    id: "p-new",
    path: "/proj/New",
    display_name: "New",
    project_kind: "recognition",
  })),
  startProjectInitJob: vi.fn(async () => ({
    id: "job-init",
    status: "pending",
    command: "init",
    project_dir: "/proj/New",
  })),
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return { ...actual, ...projects };
});

function Harness({ engineReady = true }: { engineReady?: boolean }) {
  const activeJobRef = useRef<JobRecord | null>(null);
  const handledJobIdRef = useRef<string | null>(null);
  const flow = useProjectWizardFlow({
    detailPath: "/proj/Fjord",
    projectsRoot: "/proj",
    sidecarOnline: true,
    engineReady,
    trackJobInLab: () => undefined,
    refreshList: async () => [],
    setSelectedId: () => undefined,
    setTab: () => undefined,
    setBusy: () => undefined,
    setError: () => undefined,
    setActiveJob: (next) => {
      activeJobRef.current =
        typeof next === "function" ? next(activeJobRef.current) : next;
    },
    activeJobRef,
    handledJobIdRef,
    formatError: (err) => String(err),
  });
  return (
    <div>
      <span data-view>{flow.view}</span>
      <span data-phase>{flow.wizardPhase}</span>
      <span data-err>{flow.wizardError ?? ""}</span>
      <button type="button" onClick={flow.openWizard}>
        open
      </button>
      <button type="button" onClick={() => flow.onWizardDisplayName("New")}>
        name
      </button>
      <button type="button" onClick={() => void flow.onWizardNext()}>
        next
      </button>
      <button type="button" onClick={() => void flow.onWizardPickParent()}>
        pick
      </button>
      <button type="button" onClick={flow.cancelWizard}>
        cancel
      </button>
    </div>
  );
}

describe("useProjectWizardFlow", () => {
  it("creates a project and starts init when the engine is ready", async () => {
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
    await act(async () => {
      click("name");
    });
    await act(async () => {
      click("next");
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(projects.createProject).toHaveBeenCalled();
    expect(projects.startProjectInitJob).toHaveBeenCalledWith("p-new");
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("init");
    view.unmount();
  });

  it("asks for the desktop app when a folder cannot be chosen", async () => {
    const view = renderWithProviders(<Harness />);
    const pick = Array.from(view.container.querySelectorAll("button")).find(
      (b) => b.textContent === "pick",
    );
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    await act(async () => {
      pick?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });

  async function advance(view: { container: HTMLElement }) {
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click("open");
    });
    await act(async () => {
      click("name");
    });
    await act(async () => {
      click("next");
      await new Promise((r) => setTimeout(r, 30));
    });
  }

  it("waits for the engine and keeps a taken name on the form", async () => {
    const waiting = renderWithProviders(<Harness engineReady={false} />);
    await advance(waiting);
    expect(waiting.container.querySelector("[data-phase]")?.textContent).toBe(
      "waiting_engine",
    );
    waiting.unmount();

    projects.checkProjectNameAvailable.mockResolvedValueOnce({
      available: false,
      conflicts: ["New"],
    });
    projects.createProject.mockClear();
    const taken = renderWithProviders(<Harness />);
    await advance(taken);
    expect(projects.createProject).not.toHaveBeenCalled();
    expect(taken.container.querySelector("[data-phase]")?.textContent).toBe("form");
    taken.unmount();

    projects.createProject.mockRejectedValueOnce(new Error("disk full"));
    const failed = renderWithProviders(<Harness />);
    await advance(failed);
    expect(failed.container.querySelector("[data-err]")?.textContent).toContain("disk full");
    failed.unmount();
  });
});
