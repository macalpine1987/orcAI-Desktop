import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import { clearProjectSummariesForTests } from "../hooks/useProjectSummary";
import { renderWithProviders } from "../test/render";
import { coverageSummary, seedCoverageWorkspace } from "../test/coverageFixtures";

const fetchModels = vi.hoisted(() => vi.fn());
const peekModels = vi.hoisted(() => vi.fn());
const fetchModelDetail = vi.hoisted(() => vi.fn());
const checkModelCompatibility = vi.hoisted(() => vi.fn());
const importModelDirectory = vi.hoisted(() => vi.fn());
const exportModelDirectory = vi.hoisted(() => vi.fn());
const createJob = vi.hoisted(() => vi.fn());
const pathExists = vi.hoisted(() => vi.fn());
const resolveOrcaiParameterPath = vi.hoisted(() => vi.fn());
const reveal = vi.hoisted(() => vi.fn(async () => undefined));
const pickDirectory = vi.hoisted(() => vi.fn());
const navigate = vi.hoisted(() => vi.fn());
const fetchProjectSummary = vi.hoisted(() => vi.fn());
const tauri = vi.hoisted(() => ({ on: false }));
const sidecar = vi.hoisted(() => ({ online: true, engineReady: true }));

vi.mock("../api/models", async () => {
  const actual = await vi.importActual<typeof import("../api/models")>("../api/models");
  return {
    ...actual,
    fetchModels: (...args: unknown[]) => fetchModels(...args),
    peekModels: (...args: unknown[]) => peekModels(...args),
    fetchModelDetail: (...args: unknown[]) => fetchModelDetail(...args),
    checkModelCompatibility: (...args: unknown[]) => checkModelCompatibility(...args),
    importModelDirectory: (...args: unknown[]) => importModelDirectory(...args),
    exportModelDirectory: (...args: unknown[]) => exportModelDirectory(...args),
  };
});

vi.mock("../api/jobs", () => ({
  createJob: (...args: unknown[]) => createJob(...args),
}));

vi.mock("../api/fs", () => ({
  pathExists: (...args: unknown[]) => pathExists(...args),
  resolveOrcaiParameterPath: (...args: unknown[]) => resolveOrcaiParameterPath(...args),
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
  useSidecarStatus: () => sidecar,
}));

vi.mock("../platform/shell", () => ({
  revealInFileManager: (...args: unknown[]) => reveal(...args),
}));

vi.mock("../platform/dialog", () => ({
  pickDirectory: (...args: unknown[]) => pickDirectory(...args),
}));

vi.mock("../platform/tauri", async () => {
  const actual = await vi.importActual<typeof import("../platform/tauri")>(
    "../platform/tauri",
  );
  return { ...actual, isTauri: () => tauri.on };
});

vi.mock("../workspace/project", () => ({
  persistActiveProjectPredictModel: vi.fn(async () => undefined),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom",
  );
  return { ...actual, useNavigate: () => navigate };
});

import { ModelsPage } from "./ModelsPage";

const trained = {
  id: "fjord-net",
  name: "Fjord Net",
  path: "/proj/Fjord/models/fjord-net",
  kind: "trained" as const,
  calls: ["BR", "SS"],
  class_count: 2,
  description: "field model",
};

describe("ModelsPage coverage", () => {
  beforeEach(async () => {
    clearProjectSummariesForTests();
    seedCoverageWorkspace();
    tauri.on = false;
    sidecar.online = true;
    sidecar.engineReady = true;
    reveal.mockClear();
    navigate.mockClear();
    pickDirectory.mockReset();
    importModelDirectory.mockReset();
    exportModelDirectory.mockReset();
    peekModels.mockReset();
    peekModels.mockReturnValue(null);
    fetchProjectSummary.mockResolvedValue(coverageSummary());
    fetchModels.mockResolvedValue([trained]);
    fetchModelDetail.mockResolvedValue({
      ...trained,
      files: [{ name: "model.keras", role: "weights" }],
      spectrogram: {},
      model: { epochs: 30 },
      architecture: "cnn",
      shape: null,
      test: null,
      compatibility: { ok: true, checked: true, issues: [] },
    });
    checkModelCompatibility.mockResolvedValue({
      ok: true,
      checked: true,
      issues: [],
    });
    pathExists.mockResolvedValue(true);
    resolveOrcaiParameterPath.mockResolvedValue(
      "/proj/Fjord/fjord_orcai_parameter.json",
    );
    createJob.mockResolvedValue({
      id: "job-test",
      command: "test",
      params: {},
      status: "pending",
      created_at: 1,
      updated_at: 1,
      log: [],
      result: null,
      error: null,
    });
    await i18n.changeLanguage("ru");
  });

  it("selects a trained model and queues its test", async () => {
    const view = renderWithProviders(
      <MemoryRouter>
        <ModelsPage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.textContent).toContain("Fjord Net");
    const use = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.trim() === "Использовать",
    );
    expect(use && !use.disabled).toBe(true);
    act(() => use!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(checkModelCompatibility).toHaveBeenCalled();

    const test = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.trim() === "Тест",
    );
    expect(test && !test.disabled).toBe(true);
    act(() => test!.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(createJob).toHaveBeenCalled();
    expect(createJob.mock.calls[0]?.[0]).toBe("test");
    view.unmount();
  });

  async function openStudio() {
    const view = renderWithProviders(
      <MemoryRouter>
        <ModelsPage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    return view;
  }

  function clickLabel(view: { container: HTMLElement }, label: string) {
    const button = Array.from(view.container.querySelectorAll("button")).find(
      (node) => node.textContent?.includes(label),
    );
    act(() => button?.click());
  }

  it("asks for the desktop app, then imports and exports a folder", async () => {
    const browser = await openStudio();
    clickLabel(browser, "Импорт");
    clickLabel(browser, "Экспорт");
    expect(browser.container.textContent).toMatch(/настольн/i);
    browser.unmount();

    tauri.on = true;
    pickDirectory.mockResolvedValueOnce(null);
    const cancelled = await openStudio();
    clickLabel(cancelled, "Импорт");
    await act(async () => {
      await Promise.resolve();
    });
    expect(importModelDirectory).not.toHaveBeenCalled();
    cancelled.unmount();

    pickDirectory.mockResolvedValueOnce("/incoming/model");
    importModelDirectory.mockResolvedValue({
      model: { ...trained, id: "imported", name: "Imported" },
    });
    const imported = await openStudio();
    clickLabel(imported, "Импорт");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(importModelDirectory).toHaveBeenCalled();
    expect(imported.container.textContent).toContain("Imported");
    imported.unmount();

    pickDirectory.mockResolvedValueOnce("/export");
    exportModelDirectory.mockResolvedValue({ name: "Fjord Net", path: "/export/fjord" });
    const exported = await openStudio();
    clickLabel(exported, "Экспорт");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(reveal).toHaveBeenCalledWith("/export/fjord");
    exported.unmount();
  });

  it("opens the model folder, starts finetune, and reports a missing dataset", async () => {
    const view = await openStudio();
    clickLabel(view, "Открыть папку");
    expect(reveal).toHaveBeenCalledWith(trained.path);
    clickLabel(view, "Дообучить");
    expect(navigate).toHaveBeenCalled();
    view.unmount();

    resolveOrcaiParameterPath.mockResolvedValueOnce(null);
    const missingParam = await openStudio();
    clickLabel(missingParam, "Тест");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(missingParam.container.textContent).toMatch(/параметр/i);
    missingParam.unmount();

    pathExists.mockResolvedValue(false);
    const missingTvt = await openStudio();
    clickLabel(missingTvt, "Тест");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(missingTvt.container.textContent).toMatch(/TVT/i);
    missingTvt.unmount();
  });

  it("shows a blocked model, a list error, and the offline panel", async () => {
    fetchModelDetail.mockResolvedValueOnce({
      ...trained,
      files: [],
      compatibility: { ok: false, checked: true, issues: [{ code: "calls" }] },
    });
    const blocked = await openStudio();
    expect(blocked.container.textContent).toMatch(/расход/i);
    blocked.unmount();

    fetchModels.mockRejectedValueOnce(new Error("catalog down"));
    const failed = await openStudio();
    expect(failed.container.textContent).toMatch(/catalog down|каталог/i);
    failed.unmount();

    sidecar.online = false;
    const offline = renderWithProviders(
      <MemoryRouter>
        <ModelsPage />
      </MemoryRouter>,
    );
    expect(offline.container.textContent).toMatch(/sidecar|сред/i);
    offline.unmount();
  });

  function invoke(node: HTMLElement | undefined) {
    if (!node) throw new Error("missing control");
    const key = Object.keys(node).find((name) => name.startsWith("__reactProps$"));
    const props = key
      ? (node as unknown as Record<string, { onClick?: () => void }>)[key]
      : null;
    act(() => {
      props?.onClick?.();
    });
  }

  function buttonNamed(view: { container: HTMLElement }, label: string) {
    return Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(label),
    );
  }

  it("uses an unchecked model, blocks finetune, and clears the notice", async () => {
    let clearNotice: (() => void) | null = null;
    const orig = window.setTimeout.bind(window);
    const spy = vi.spyOn(window, "setTimeout").mockImplementation(((
      fn: TimerHandler,
      ms?: number,
      ...rest: unknown[]
    ) => {
      if (ms === 4500 && typeof fn === "function") {
        clearNotice = () => fn();
        return 7;
      }
      return orig(fn, ms, ...(rest as []));
    }) as typeof window.setTimeout);

    checkModelCompatibility.mockResolvedValue({
      ok: false,
      checked: false,
      reason: "no_project",
      issues: [],
    });
    const view = await openStudio();
    clickLabel(view, "Использовать");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.textContent).toContain(i18n.t("models.compatUncheckedNotice"));
    expect(navigate).toHaveBeenCalled();
    clickLabel(view, "Использовать");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
      clearNotice?.();
    });
    expect(view.container.textContent).not.toContain(i18n.t("models.compatUncheckedNotice"));
    view.unmount();
    spy.mockRestore();

    localStorage.setItem(
      "orcai-desktop.workspace",
      JSON.stringify({
        activeProjectId: "p1",
        projectDir: null,
        activeProjectFocus: "recognition",
        activeProjectInitialized: true,
      }),
    );
    navigate.mockClear();
    const bare = await openStudio();
    clickLabel(bare, "Использовать");
    await act(async () => {
      await Promise.resolve();
    });
    expect(bare.container.textContent).toContain(i18n.t("models.needProject"));
    invoke(buttonNamed(bare, "Дообучить"));
    expect(navigate).not.toHaveBeenCalled();
    bare.unmount();

    localStorage.setItem(
      "orcai-desktop.workspace",
      JSON.stringify({
        activeProjectId: "p1",
        projectDir: "/proj/Fjord",
        projectName: "Fjord",
        activeProjectFocus: "full",
        activeProjectInitialized: true,
      }),
    );
    fetchModels.mockResolvedValueOnce([]);
    const none = await openStudio();
    invoke(buttonNamed(none, "Экспорт"));
    expect(none.container.textContent).toContain(i18n.t("models.exportNeedSelect"));
    none.unmount();
  });

  it("selects another model and reports test, import, and export failures", async () => {
    const builtin = {
      id: "orcai-isl-v1",
      name: "ISL",
      path: "/models/isl",
      kind: "builtin" as const,
      calls: ["BR"],
    };
    fetchModels.mockResolvedValue([trained, builtin]);
    let resolveFirst: (value: unknown) => void = () => undefined;
    fetchModelDetail.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const view = await openStudio();
    const row = Array.from(view.container.querySelectorAll("tr")).find((node) =>
      node.textContent?.includes("ISL"),
    )!;
    act(() => row.click());
    act(() => row.click());
    resolveFirst({
      ...builtin,
      files: [],
      compatibility: { ok: true, checked: false, reason: "no_project_parameter", issues: [] },
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain(i18n.t("models.compatUnchecked"));
    invoke(buttonNamed(view, "Тест"));
    invoke(buttonNamed(view, "Экспорт"));
    expect(view.container.textContent).toContain(i18n.t("models.exportBuiltinBlocked"));
    invoke(buttonNamed(view, "Открыть папку"));
    expect(reveal).not.toHaveBeenCalled();
    view.unmount();

    fetchModelDetail.mockReset();
    fetchModelDetail.mockResolvedValue({
      ...trained,
      files: [],
      compatibility: { ok: true, checked: true, issues: [] },
    });
    fetchModels.mockResolvedValue([trained]);
    peekModels.mockReturnValue([trained]);
    fetchModels.mockRejectedValueOnce(Object.assign(new Error("aborted"), { name: "AbortError" }));
    const aborted = await openStudio();
    expect(aborted.container.textContent).toContain("Fjord Net");
    aborted.unmount();

    fetchModelDetail.mockRejectedValueOnce(new Error("detail down"));
    const detailError = await openStudio();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(detailError.container.textContent).toContain("detail down");
    detailError.unmount();

    sidecar.engineReady = false;
    const stopped = await openStudio();
    invoke(buttonNamed(stopped, "Тест"));
    expect(stopped.container.textContent).toContain(i18n.t("models.engineRequired"));
    stopped.unmount();

    sidecar.engineReady = true;
    fetchModelDetail.mockResolvedValue({
      ...trained,
      files: [],
      compatibility: { ok: false, checked: true, issues: [] },
    });
    const blocked = await openStudio();
    invoke(buttonNamed(blocked, "Тест"));
    expect(blocked.container.textContent).toContain(i18n.t("models.compatBlockedTitle"));
    blocked.unmount();

    checkModelCompatibility.mockRejectedValueOnce(Object.assign(new Error("aborted"), { name: "AbortError" }));
    const useAbort = await openStudio();
    clickLabel(useAbort, "Использовать");
    await act(async () => {
      await Promise.resolve();
    });
    useAbort.unmount();

    checkModelCompatibility.mockRejectedValueOnce(new Error("compat down"));
    const useFail = await openStudio();
    clickLabel(useFail, "Использовать");
    await act(async () => {
      await Promise.resolve();
    });
    expect(useFail.container.textContent).toContain("compat down");
    useFail.unmount();

    tauri.on = true;
    pickDirectory.mockResolvedValueOnce("/incoming");
    importModelDirectory.mockRejectedValueOnce(new Error("import down"));
    const imported = await openStudio();
    clickLabel(imported, "Импорт");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(imported.container.textContent).toContain("import down");
    imported.unmount();

    pickDirectory.mockResolvedValueOnce("/export");
    exportModelDirectory.mockResolvedValueOnce({ name: "Fjord Net", path: "/export/fjord" });
    reveal.mockRejectedValueOnce(new Error("reveal down"));
    const exported = await openStudio();
    clickLabel(exported, "Экспорт");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(exported.container.textContent).toContain("Fjord Net");
    exported.unmount();

    exportModelDirectory.mockRejectedValueOnce(new Error("export down"));
    pickDirectory.mockResolvedValueOnce("/export");
    const exportFail = await openStudio();
    clickLabel(exportFail, "Экспорт");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(exportFail.container.textContent).toContain("export down");
    exportFail.unmount();

    const summary = coverageSummary();
    summary.readiness_lines.recordings.table_rows = 0;
    clearProjectSummariesForTests();
    fetchProjectSummary.mockResolvedValue(summary);
    const needsRows = await openStudio();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const finetune = buttonNamed(needsRows, "Дообучить") as HTMLButtonElement;
    expect(finetune.disabled).toBe(true);
    invoke(finetune);
    needsRows.unmount();
  });
});
