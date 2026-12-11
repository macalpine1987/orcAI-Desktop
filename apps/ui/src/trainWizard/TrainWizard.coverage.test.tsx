import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { SaveNoticeProvider } from "../ui/saveNotice";
import type { ProjectPipeline } from "../api/projects";
import { TrainWizard } from "./TrainWizard";

const sidecar = {
  engineReady: true,
  sidecarPhase: "running" as const,
  capabilities: null,
};

const annotationsMock = vi.fn();
const parametersMock = vi.fn();
const pipelineMock = vi.fn();
const saveParametersMock = vi.fn();
const snippetsMock = vi.fn();
const modelsMock = vi.fn();
const readTextMock = vi.fn();
const writeTextMock = vi.fn();
const pathExistsMock = vi.fn();
const createJobMock = vi.fn();
const cancelJobMock = vi.fn();
const revealMock = vi.fn();

vi.mock("../sidecar/SidecarContext", () => ({
  useSidecarStatus: () => sidecar,
}));

vi.mock("../preferences/PreferencesContext", () => ({
  usePreferences: () => ({ computeDevice: "cpu" }),
}));

vi.mock("../api/sidecar", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/sidecar")>();
  return { ...actual, hasRuntimeSidecarBase: () => true };
});

vi.mock("../api/projects", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/projects")>();
  return {
    ...actual,
    fetchProjectAnnotations: (...args: unknown[]) => annotationsMock(...args),
    fetchProjectParameters: (...args: unknown[]) => parametersMock(...args),
    fetchProjectPipeline: (...args: unknown[]) => pipelineMock(...args),
    saveProjectParameters: (...args: unknown[]) => saveParametersMock(...args),
    calculateProjectSnippets: (...args: unknown[]) => snippetsMock(...args),
  };
});

vi.mock("../api/models", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/models")>();
  return {
    ...actual,
    fetchModels: (...args: unknown[]) => modelsMock(...args),
    fetchModelDetail: vi.fn(),
  };
});

vi.mock("../api/filterPreview", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/filterPreview")>();
  return {
    ...actual,
    readTextFile: (...args: unknown[]) => readTextMock(...args),
    writeTextFile: (...args: unknown[]) => writeTextMock(...args),
  };
});

vi.mock("../api/fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/fs")>();
  return { ...actual, pathExists: (...args: unknown[]) => pathExistsMock(...args) };
});

vi.mock("../api/jobs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/jobs")>();
  return {
    ...actual,
    createJob: (...args: unknown[]) => createJobMock(...args),
    cancelJob: (...args: unknown[]) => cancelJobMock(...args),
  };
});

vi.mock("../platform/shell", () => ({
  revealInFileManager: (...args: unknown[]) => revealMock(...args),
}));

const pipeline = {
  active_plan: null,
  parameter_path: "/proj/Fjord/fjord_orcai_parameter.json",
  parameter_filename: "fjord_orcai_parameter.json",
  readiness: {
    annotations: { paired: 2, annotated: 2 },
    recordings: { rows: 2 },
    disk: { state: "on" },
  },
} as unknown as ProjectPipeline;

function button(container: ParentNode, label: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll("button")).find(
    (node) => node.textContent?.trim() === label,
  );
  if (!found) throw new Error(`no button «${label}»`);
  return found;
}

function buttonAnywhere(label: string): HTMLButtonElement {
  return button(document.body, label);
}

async function settle(ms = 30) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

describe("TrainWizard coverage", () => {
  let container: HTMLDivElement;
  let root: Root;
  const closed: unknown[] = [];

  beforeEach(async () => {
    closed.length = 0;
    sidecar.engineReady = true;
    sidecar.sidecarPhase = "running";
    localStorage.setItem(
      "orcai-desktop.workspace",
      JSON.stringify({
        activeProjectId: "p1",
        projectDir: "/proj/Fjord",
        projectName: "Fjord",
      }),
    );
    annotationsMock.mockResolvedValue({
      project_id: "p1",
      classes: ["BR", "SS"],
      classes_source: "annotations",
      has_mask_columns: false,
      rows: [{ counts: { BR: 10, SS: 4 } }],
      class_stats: [
        { id: "BR", count: 10, recordings: 1, duration_sec: 1, coverage: 1 },
        { id: "SS", count: 4, recordings: 1, duration_sec: 1, coverage: 1 },
      ],
      unlisted_labels: [],
      annotated_count: 2,
      total_count: 2,
    });
    parametersMock.mockResolvedValue({
      text: '{"name":"orcai-v1"}\n',
      path: "/proj/Fjord/fjord_orcai_parameter.json",
    });
    pipelineMock.mockResolvedValue(pipeline);
    saveParametersMock.mockResolvedValue(undefined);
    modelsMock.mockResolvedValue([]);
    readTextMock.mockResolvedValue("");
    writeTextMock.mockResolvedValue(undefined);
    pathExistsMock.mockResolvedValue(false);
    revealMock.mockResolvedValue(undefined);
    cancelJobMock.mockResolvedValue(undefined);
    snippetsMock.mockResolvedValue({
      splits: {
        train: { total: 144000, available: 100000 },
        val: { total: 0, available: 0 },
        test: { total: 0, available: 0 },
      },
    });
    createJobMock.mockImplementation(async (command: string) => ({
      id: `job-${command}`,
      command,
      params: {},
      status: "pending",
      created_at: 0,
      updated_at: 0,
      log: [],
      result: null,
      error: null,
    }));
    await i18n.changeLanguage("ru");
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function mount() {
    act(() => {
      root.render(
        <MemoryRouter>
          <I18nextProvider i18n={i18n}>
            <SaveNoticeProvider>
              <TrainWizard onClose={(result) => closed.push(result)} />
            </SaveNoticeProvider>
          </I18nextProvider>
        </MemoryRouter>,
      );
    });
  }

  it("walks the wizard and queues a prep plan from the current epochs", async () => {
    mount();
    await settle(50);
    expect(container.textContent).toContain("Обучить модель с нуля");

    const next = () => button(container, "Далее");
    act(() => next().click());
    await settle(50);
    expect(container.textContent).toContain("BR");
    expect(next().disabled).toBe(false);

    act(() => next().click());
    await settle();
    act(() => buttonAnywhere("Всё равно продолжить").click());
    await settle();
    expect(container.textContent).toContain("Шаг 3 · Спектрограммы и сниппеты");

    act(() => next().click());
    await settle();
    const epochsLabel = Array.from(container.querySelectorAll("label")).find(
      (row) => row.querySelector(".tw-param-label")?.textContent === "Эпохи",
    );
    const epochs = epochsLabel?.querySelector("input");
    expect(epochs).toBeTruthy();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(epochs, "15");
      epochs?.dispatchEvent(new Event("input", { bubbles: true }));
      epochs?.dispatchEvent(new Event("change", { bubbles: true }));
    });

    act(() => next().click());
    await settle(350);
    expect(container.textContent).toContain("2 ч");

    act(() => button(container, "Только подготовка данных").click());
    await settle(80);
    expect(createJobMock).toHaveBeenCalled();
    expect(createJobMock.mock.calls.map((call) => call[0])).not.toContain("train");
    expect(closed).toHaveLength(1);
    expect(saveParametersMock).toHaveBeenCalled();
  });

  it("asks for a project before the wizard steps", async () => {
    localStorage.removeItem("orcai-desktop.workspace");
    mount();
    await settle(20);
    expect(container.textContent).toContain("Выберите проект");
  });

  it("keeps the user on the model step when a number is cleared", async () => {
    mount();
    await settle(50);
    const next = () => button(container, "Далее");
    act(() => next().click());
    await settle(50);
    act(() => next().click());
    await settle();
    writeTextMock.mockRejectedValueOnce(new Error("synonyms"));
    act(() => buttonAnywhere("Всё равно продолжить").click());
    await settle(40);
    expect(container.textContent).toContain("synonyms");
    writeTextMock.mockResolvedValue(undefined);
    act(() => next().click());
    await settle();
    act(() => buttonAnywhere("Всё равно продолжить").click());
    await settle();
    act(() => next().click());
    await settle();
    expect(container.textContent).toContain("Шаг 4");
    const setField = (label: string, value: string) => {
      const row = Array.from(container.querySelectorAll("label")).find(
        (node) => node.querySelector(".tw-param-label")?.textContent === label,
      );
      const input = row?.querySelector("input");
      if (!input) throw new Error(label);
      const propsKey = Object.keys(input).find((key) => key.startsWith("__reactProps$"));
      const props = propsKey
        ? (input as unknown as Record<string, { onChange?: (e: { target: HTMLInputElement }) => void }>)[
            propsKey
          ]
        : null;
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set?.call(
        input,
        value,
      );
      props?.onChange?.({ target: input });
    };
    act(() => setField("Эпохи", "0"));
    act(() => next().click());
    await settle(20);
    expect(container.textContent).toContain("Шаг 4");
    act(() => setField("Эпохи", ""));
    await settle(20);
    act(() => next().click());
    await settle(20);
    expect(container.textContent).toContain("Шаг 4");

    await act(async () => setField("Эпохи", "15"));
    snippetsMock.mockResolvedValue({
      project_id: "p1",
      source: "estimate",
      batch_size: 32,
      recordings_annotated: 2,
      recordings_used: 2,
      recordings_too_short: 0,
      recordings_no_duration: 0,
      snippet_table: { exists: false, matches_params: false },
      safety_margin: 0.9,
      splits: {
        train: { total: 120, labelled: 100, kept: 90, measured: null, available: 90, max: 4, suggested: 4 },
        val: { total: 30, labelled: 20, kept: 18, measured: null, available: 18, max: 2, suggested: 2 },
        test: { total: 30, labelled: 20, kept: 18, measured: null, available: 18, max: 2, suggested: 2 },
      },
    });
    act(() => button(container, "Рассчитать…").click());
    await settle(40);
    act(() => buttonAnywhere("Применить рекомендуемые").click());
    await settle(20);
    expect(document.body.textContent).toContain("Количество батчей обновлено");

    act(() => next().click());
    await settle();
    const hpsSwitch = container.querySelector(
      "button[aria-label='Подобрать гиперпараметры']",
    ) as HTMLButtonElement | null;
    act(() => hpsSwitch?.click());
    await settle(20);
    act(() => button(container, "Настроить…").click());
    await settle(20);
    const save = Array.from(document.querySelectorAll("button")).find(
      (node) => node.textContent?.trim() === "Сохранить" && node.closest("[role='dialog']"),
    );
    act(() => save?.click());
    await settle(20);
    expect(document.body.textContent).toContain("Параметры поиска сохранены");
  });
});
