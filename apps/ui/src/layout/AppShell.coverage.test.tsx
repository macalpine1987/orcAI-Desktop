import { useState } from "react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useNavigate } from "react-router-dom";
import i18n from "../i18n";
import { JobsListProvider } from "../jobs/JobsListContext";
import { clearProjectSummariesForTests } from "../hooks/useProjectSummary";
import {
  clearShellMetaFramesBridge,
  setShellMetaFramesBridge,
} from "../lib/shellMetaFrames";
import { renderWithProviders } from "../test/render";
import { useSaveNotice } from "../ui/saveNotice";
import {
  coverageJob,
  coverageSummary,
  seedCoverageWorkspace,
} from "../test/coverageFixtures";
import { resetWorkspace, saveWorkspace } from "../workspace/storage";

const fetchJobs = vi.hoisted(() => vi.fn());
const fetchProjectSummary = vi.hoisted(() => vi.fn());
const setDefaultDockMode = vi.hoisted(() => vi.fn());
const prefs = vi.hoisted(() => ({
  defaultDockCollapsed: false,
  projectsRoot: "",
  runtimeAutostart: false,
  dataHealthBannerEnabled: false,
}));
const sidecarStatus = vi.hoisted(() => ({
  online: true,
  engineReady: true,
  sidecarPhase: "running",
  gracefulRuntimeRestart: false,
  engineStatus: "ready",
  runtimeStep: "ready",
  runtimeStatusKey: "home.runtimeIdle",
}));

vi.mock("../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProjectSummary: (...args: unknown[]) => fetchProjectSummary(...args),
  };
});

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => sidecarStatus,
}));

vi.mock("../preferences/PreferencesContext", () => ({
  usePreferences: () => ({
    ...prefs,
    setDefaultDockMode,
  }),
}));

vi.mock("../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: () => undefined,
}));

vi.mock("./LabKeepAliveHost", () => ({
  LabKeepAliveHost: ({ children }: { children: import("react").ReactNode }) => children,
}));

import { AppShell } from "./AppShell";

function reactProps(el: Element): Record<string, (event: never) => void> | null {
  const key = Object.keys(el).find((name) => name.startsWith("__reactProps$"));
  if (!key) return null;
  return (el as unknown as Record<string, Record<string, (event: never) => void>>)[key] ?? null;
}

const TOUR_PATHS = [
  "/jobs",
  "/settings",
  "/help",
  "/projects",
  "/predict",
  "/results",
  "/pipeline",
  "/models",
] as const;

function ShellTour() {
  const navigate = useNavigate();
  const { notifyHeaderError } = useSaveNotice();
  const [path, setPath] = useState("/");
  const go = (next: string) => {
    setPath(next);
    navigate(next);
  };
  return (
    <>
      <button type="button" onClick={() => notifyHeaderError("boom-header")}>
        boom
      </button>
      {TOUR_PATHS.map((next) => (
        <button key={next} type="button" onClick={() => go(next)}>
          {`go:${next}`}
        </button>
      ))}
      <span data-path>{path}</span>
    </>
  );
}

function renderShell(path = "/") {
  return renderWithProviders(
    <MemoryRouter initialEntries={[path]}>
      <JobsListProvider projectDir="/proj/Fjord">
        <ShellTour />
        <AppShell />
      </JobsListProvider>
    </MemoryRouter>,
  );
}

function disabledTitle(container: HTMLElement, navId: string): string | null {
  const label = i18n.t(`nav.${navId}`);
  const nodes = container.querySelectorAll("span[aria-disabled='true']");
  for (const node of nodes) {
    if (node.textContent?.includes(label)) return node.getAttribute("title");
  }
  return null;
}

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

describe("AppShell coverage", () => {
  beforeEach(async () => {
    clearProjectSummariesForTests();
    clearShellMetaFramesBridge();
    seedCoverageWorkspace();
    prefs.defaultDockCollapsed = false;
    sidecarStatus.online = true;
    sidecarStatus.engineReady = true;
    sidecarStatus.gracefulRuntimeRestart = false;
    sidecarStatus.runtimeStep = "ready";
    fetchJobs.mockResolvedValue([coverageJob("completed")]);
    fetchProjectSummary.mockResolvedValue(coverageSummary());
    await i18n.changeLanguage("ru");
  });

  it("renders navigation and opens the command palette", async () => {
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/"]}>
        <JobsListProvider projectDir="/proj/Fjord">
          <AppShell />
        </JobsListProvider>
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.textContent).toContain("Главная");
    expect(view.container.textContent).toContain("Задачи");
    act(() => {
      window.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true }),
      );
    });
    expect(document.body.textContent).toContain("Esc закрыть");
    const collapse = view.container.querySelector<HTMLButtonElement>(
      ".mat-shell-sidebar-grip",
    );
    expect(collapse).toBeTruthy();
    act(() => collapse!.click());
    view.unmount();
  });

  it("dismisses the header notice when the route changes and paints every studio", async () => {
    const view = renderShell("/");
    await settle();
    act(() => {
      setShellMetaFramesBridge({
        projectNameOverride: "North Bay",
        modelIdOverride: "custom-model",
        modelSettingsOpen: true,
        onToggleModelSettings: () => undefined,
      });
    });
    expect(view.container.textContent).toContain("North Bay");
    expect(view.container.textContent).toContain("custom-model");
    const boom = Array.from(view.container.querySelectorAll("button")).find(
      (node) => node.textContent === "boom",
    );
    act(() => boom?.click());
    expect(view.container.textContent).toContain("boom-header");
    const go = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      act(() => button?.click());
    };
    go("go:/jobs");
    expect(view.container.textContent).not.toContain("boom-header");
    expect(view.container.querySelector(".app-viewport")?.className).toContain(
      "app-viewport--jobs-studio",
    );
    expect(view.container.querySelector(".mat-shell-header")?.className).toContain(
      "mat-shell-header--meta-studio",
    );
    expect(view.container.querySelector("a.mat-nav-item.is-active")).toBeTruthy();
    for (const path of TOUR_PATHS) {
      go(`go:${path}`);
      const studio = path.slice(1);
      expect(view.container.querySelector(".app-viewport")?.className).toContain(
        `app-viewport--${studio}-studio`,
      );
    }
    expect(view.container.querySelector(".mat-shell-header")?.className).not.toContain(
      "mat-shell-header--meta-studio",
    );
    act(() => {
      setShellMetaFramesBridge({ projectNameOverride: null, modelIdOverride: null });
    });
    expect(view.container.textContent).not.toContain("North Bay");
    view.unmount();

    const preview = renderShell("/__preview/home-plan-rail");
    await settle();
    expect(preview.container.querySelector(".app-viewport")?.className).toContain(
      "app-viewport--home-studio",
    );
    preview.unmount();

    const other = renderShell("/other");
    await settle();
    expect(other.container.querySelector(".mat-shell-main")?.className).toContain("p-6");
    other.unmount();
  });

  it("locks navigation for runtime, project, focus, rows, and empty results", async () => {
    sidecarStatus.engineReady = false;
    const blocked = renderShell("/");
    await settle();
    expect(disabledTitle(blocked.container, "predict")).toBe(i18n.t("app.navRequiresRuntime"));
    expect(disabledTitle(blocked.container, "settings")).toBeNull();
    blocked.unmount();

    sidecarStatus.engineReady = true;
    resetWorkspace();
    const bare = renderShell("/");
    await settle();
    expect(disabledTitle(bare.container, "jobs")).toBe(i18n.t("app.navRequiresProject"));
    expect(disabledTitle(bare.container, "home")).toBeNull();
    bare.unmount();

    saveWorkspace({
      activeProjectId: "p1",
      projectDir: "/proj/Fjord",
      projectName: "Fjord",
      activeProjectFocus: "training",
      activeProjectKind: "training",
      activeProjectInitialized: true,
    });
    const training = renderShell("/");
    await settle();
    expect(disabledTitle(training.container, "predict")).toBe(
      i18n.t("app.navRequiresRecognitionFocus"),
    );
    expect(disabledTitle(training.container, "pipeline")).toBeNull();
    training.unmount();

    saveWorkspace({
      activeProjectId: "p1",
      projectDir: "/proj/Fjord",
      projectName: "Fjord",
      activeProjectFocus: null,
      activeProjectKind: "training",
      activeProjectInitialized: true,
    });
    const legacy = renderShell("/pipeline");
    await settle();
    expect(disabledTitle(legacy.container, "predict")).toBe(
      i18n.t("app.navRequiresRecognitionFocus"),
    );
    expect(legacy.container.textContent).not.toContain("custom-model");
    legacy.unmount();

    saveWorkspace({
      activeProjectId: "p1",
      projectDir: "/proj/Fjord",
      projectName: "Fjord",
      activeProjectFocus: "recognition",
      activeProjectKind: "recognition",
      activeProjectInitialized: false,
    });
    const recognition = renderShell("/");
    await settle();
    expect(disabledTitle(recognition.container, "pipeline")).toBe(
      i18n.t("app.navRequiresTrainingFocus"),
    );
    expect(disabledTitle(recognition.container, "predict")).toBe(
      i18n.t("app.navRequiresProjectInit"),
    );
    recognition.unmount();

    saveWorkspace({
      activeProjectId: "p1",
      projectDir: "/proj/Fjord",
      projectName: "Fjord",
      activeProjectFocus: "full",
      activeProjectKind: "recognition",
      activeProjectInitialized: true,
    });
    clearProjectSummariesForTests();
    fetchProjectSummary.mockResolvedValue({
      ...coverageSummary(),
      results_sources: { predicted: false, filtered: false, annotations: false },
      readiness_lines: {
        ...coverageSummary().readiness_lines,
        recordings: { state: "empty", wav_count: 0, table_rows: 0 },
      },
    });
    const empty = renderShell("/");
    await settle();
    expect(disabledTitle(empty.container, "predict")).toBe(
      i18n.t("app.navRequiresRecordingRow"),
    );
    expect(disabledTitle(empty.container, "pipeline")).toBe(
      i18n.t("app.navRequiresRecordingRow"),
    );
    expect(disabledTitle(empty.container, "results")).toBe(i18n.t("app.navRequiresResults"));
    empty.unmount();
  });

  it("collapses the sidebar from a click, a drag, and a cancelled pointer", async () => {
    localStorage.setItem("orcai.shell.sidebarCollapsed", "1");
    prefs.defaultDockCollapsed = true;
    const view = renderShell("/");
    await settle();
    expect(view.container.querySelector(".app-viewport")?.getAttribute("data-lab-dock")).toBe(
      "collapsed",
    );
    const aside = view.container.querySelector("aside")!;
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    expect(aside.querySelector(".sr-only")).toBeTruthy();
    const grip = aside.querySelector<HTMLElement>(".mat-shell-sidebar-grip")!;
    grip.setPointerCapture = () => undefined;
    grip.releasePointerCapture = () => undefined;
    const fire = (
      name: string,
      init: { button?: number; pointerId?: number; clientX?: number },
    ) => {
      const live = reactProps(grip);
      act(() => {
        live?.[name]?.({
          button: init.button ?? 0,
          pointerId: init.pointerId ?? 1,
          clientX: init.clientX ?? 0,
          currentTarget: grip,
          preventDefault() {},
        } as never);
      });
    };
    fire("onPointerDown", { button: 2, clientX: 10 });
    fire("onPointerUp", { button: 2, clientX: 10 });
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    fire("onPointerDown", { clientX: 10 });
    fire("onPointerMove", { pointerId: 9, clientX: 80 });
    fire("onPointerMove", { clientX: 80 });
    fire("onPointerUp", { clientX: 80 });
    expect(aside.getAttribute("data-collapsed")).toBe("false");
    fire("onPointerDown", { clientX: 200 });
    fire("onPointerMove", { clientX: 100 });
    fire("onPointerUp", { clientX: 100 });
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    fire("onPointerDown", { clientX: 0 });
    fire("onPointerMove", { clientX: 10 });
    fire("onPointerUp", { clientX: 10 });
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    fire("onPointerDown", { pointerId: 4, clientX: 40 });
    fire("onPointerUp", { pointerId: 8, clientX: 40 });
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    fire("onPointerCancel", { pointerId: 4, clientX: 40 });
    expect(aside.getAttribute("data-collapsed")).toBe("false");
    grip.releasePointerCapture = () => {
      throw new Error("released");
    };
    fire("onPointerDown", { clientX: 20 });
    fire("onPointerUp", { clientX: 20 });
    expect(aside.getAttribute("data-collapsed")).toBe("true");
    view.unmount();
  });
});
