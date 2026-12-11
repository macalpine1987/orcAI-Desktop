import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import { JobsListProvider } from "../jobs/JobsListContext";
import { clearProjectSummariesForTests } from "../hooks/useProjectSummary";
import { renderWithProviders } from "../test/render";
import {
  coverageJob,
  coveragePipeline,
  coverageSummary,
  seedCoverageWorkspace,
} from "../test/coverageFixtures";

const fetchJobs = vi.hoisted(() => vi.fn());
const fetchModels = vi.hoisted(() => vi.fn());
const fetchProjectSummary = vi.hoisted(() => vi.fn());
const fetchProjectPipeline = vi.hoisted(() => vi.fn());
const startAll = vi.hoisted(() => vi.fn(async () => undefined));
const stopAll = vi.hoisted(() => vi.fn(async () => undefined));
const setRuntimeAutostart = vi.hoisted(() => vi.fn());
const switchFolder = vi.hoisted(() => vi.fn(async () => "folder missing"));
const sidecar = vi.hoisted(() => ({
  engineReady: true,
  online: true,
  capabilities: {
    orcai_version: "3.0.5",
    python: "3.11.14",
    compute_device: "cpu",
    gpu_backend: null as string | null,
    tensorflow_version: "2.16.1",
    metal_plugin_installed: false,
    gpu_available: false,
    active_compute_device: "cpu" as "cpu" | "gpu" | null,
    builtin_models: [] as { id: string; name: string }[],
  },
  sidecarPhase: "running",
  enginePhase: "running",
  sidecarPort: 18741,
  runtimeStep: "ready",
  lastError: null as string | null,
  gracefulRuntimeRestart: false,
  startAll,
  stopAll,
}));
const preferences = vi.hoisted(() => ({
  runtimeAutostart: false,
  setRuntimeAutostart,
  defaultDockCollapsed: false,
  projectsRoot: "",
}));

vi.mock("../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
}));

vi.mock("../api/models", async () => {
  const actual = await vi.importActual<typeof import("../api/models")>("../api/models");
  return {
    ...actual,
    fetchModels: (...args: unknown[]) => fetchModels(...args),
  };
});

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProjectSummary: (...args: unknown[]) => fetchProjectSummary(...args),
    fetchProjectPipeline: (...args: unknown[]) => fetchProjectPipeline(...args),
  };
});

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => sidecar,
}));

vi.mock("../preferences/PreferencesContext", () => ({
  usePreferences: () => preferences,
}));

vi.mock("../lib/switchHomeProject", () => ({
  switchHomeProjectFolder: (...args: unknown[]) => switchFolder(...args),
}));

vi.mock("../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: () => undefined,
}));

import { HomePage } from "./HomePage";

describe("HomePage coverage", () => {
  beforeEach(async () => {
    clearProjectSummariesForTests();
    seedCoverageWorkspace();
    fetchJobs.mockResolvedValue([coverageJob("completed")]);
    fetchModels.mockResolvedValue([
      { id: "orcai-isl-v1", name: "orcAI ISL", path: "/m", kind: "builtin" },
    ]);
    fetchProjectSummary.mockResolvedValue(coverageSummary());
    fetchProjectPipeline.mockResolvedValue(coveragePipeline());
    sidecar.engineReady = true;
    sidecar.online = true;
    sidecar.sidecarPhase = "running";
    sidecar.enginePhase = "running";
    sidecar.runtimeStep = "ready";
    sidecar.lastError = null;
    sidecar.capabilities.active_compute_device = "cpu";
    sidecar.capabilities.gpu_backend = null;
    sidecar.capabilities.builtin_models = [];
    await i18n.changeLanguage("ru");
  });

  it("shows the running runtime and stops it", async () => {
    const view = renderWithProviders(
      <MemoryRouter>
        <JobsListProvider projectDir="/proj/Fjord">
          <HomePage />
        </JobsListProvider>
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.textContent).toContain("Главная");
    expect(view.container.textContent).toContain("Fjord");
    const stop = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Остановить"),
    );
    expect(stop).toBeTruthy();
    act(() => stop!.click());
    await act(async () => {
      await Promise.resolve();
    });
    expect(stopAll).toHaveBeenCalled();
    const restart = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Перезапустить"),
    );
    act(() => restart?.click());
    const auto = Array.from(view.container.querySelectorAll("button")).find((node) =>
      (node.getAttribute("aria-label") ?? "").includes("Автозапуск"),
    );
    act(() => auto?.click());
    expect(setRuntimeAutostart).toHaveBeenCalled();
    const change = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.trim() === "Сменить проект",
    );
    act(() => change?.click());
    await act(async () => {
      await Promise.resolve();
    });
    expect(switchFolder).toHaveBeenCalled();
    view.unmount();
  });

  function mount(entry: string | { pathname: string; state?: unknown } = "/") {
    return renderWithProviders(
      <MemoryRouter initialEntries={[entry as string]}>
        <JobsListProvider projectDir="/proj/Fjord">
          <HomePage />
        </JobsListProvider>
      </MemoryRouter>,
    );
  }

  it("starts a stopped runtime and shows an engine error", async () => {
    sidecar.engineReady = false;
    sidecar.online = false;
    sidecar.sidecarPhase = "stopped";
    sidecar.enginePhase = "stopped";
    sidecar.runtimeStep = "idle";
    const view = mount();
    const start = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Запуск"),
    );
    expect(start).toBeTruthy();
    act(() => start!.click());
    await act(async () => {
      await Promise.resolve();
    });
    expect(startAll).toHaveBeenCalled();
    view.unmount();

    sidecar.engineReady = false;
    sidecar.online = true;
    sidecar.sidecarPhase = "error";
    sidecar.enginePhase = "error";
    sidecar.runtimeStep = "error";
    sidecar.lastError = "engine boom";
    const failed = mount();
    expect(failed.container.textContent).toContain("engine boom");
    failed.unmount();
  });

  it("shows the return banner, a plan, and the bundled model when the catalog is empty", async () => {
    const planned = coveragePipeline();
    planned.active_plan = {
      plan_id: "plan-1",
      commands: ["train", "hpsearch"],
      includes_hpsearch: true,
    };
    fetchProjectPipeline.mockResolvedValue(planned);
    fetchModels.mockResolvedValue([]);
    sidecar.capabilities.builtin_models = [{ id: "orcai-isl-v1", name: "ISL" }];
    sidecar.capabilities.active_compute_device = "gpu";
    sidecar.capabilities.gpu_backend = "metal";
    sidecar.capabilities.gpu_available = true;
    const view = renderWithProviders(
      <MemoryRouter initialEntries={[{ pathname: "/", state: { returnTo: "/predict" } }]}>
        <JobsListProvider projectDir="/proj/Fjord">
          <HomePage />
        </JobsListProvider>
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    const back = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("Продолжить") || node.textContent?.includes("вернут"),
    );
    expect(back).toBeTruthy();
    act(() => back!.click());
    expect(view.container.textContent).toMatch(/hpsearch|Продолжить/);
    view.unmount();

    fetchModels.mockRejectedValueOnce(new Error("models down"));
    fetchProjectSummary.mockRejectedValueOnce(new Error("summary down"));
    fetchProjectPipeline.mockRejectedValueOnce(new Error("plan down"));
    const broken = mount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(broken.container.textContent?.length).toBeGreaterThan(0);
    broken.unmount();
  });
});
