import { act, useState, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  fetchProjectParameters,
  fetchProjectPipeline,
  saveProjectParameters,
} from "../api/projects";
import { renderWithProviders } from "../test/render";
import { coveragePipeline } from "../test/coverageFixtures";
import { emptyDraft } from "./defaults";
import type { FinetuneLockSnapshot } from "./finetune";
import { useTrainWizardLaunch } from "./useTrainWizardLaunch";
import type { TrainWizardDraft } from "./types";

const jobs = vi.hoisted(() => ({
  createJob: vi.fn(async (command: string) => ({
    id: `job-${command}`,
    status: "pending",
    command,
    project_dir: "/proj/Fjord",
  })),
  cancelJob: vi.fn(async () => undefined),
}));

vi.mock("../api/jobs", async () => {
  const actual = await vi.importActual<typeof import("../api/jobs")>("../api/jobs");
  return { ...actual, ...jobs };
});

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProjectParameters: vi.fn(async () => ({
      text: "{}",
      path: "/proj/Fjord/fjord_orcai_parameter.json",
    })),
    fetchProjectPipeline: vi.fn(async () => coveragePipeline()),
    saveProjectParameters: vi.fn(async () => undefined),
  };
});

vi.mock("../api/filterPreview", () => ({
  writeTextFile: vi.fn(async () => "/proj/Fjord/hps.json"),
}));

vi.mock("../platform/shell", () => ({
  revealInFileManager: vi.fn(async () => true),
}));

const closed = vi.hoisted(() => ({ onClose: vi.fn() }));
const persist = vi.hoisted(() => vi.fn(async () => undefined));

const baseLock: FinetuneLockSnapshot = {
  path: "/models/Base",
  calls: ["SS"],
  spectro: {},
  model: {},
};

function draft(): TrainWizardDraft {
  const next = emptyDraft("Fjord");
  next.includeHpsearch = true;
  next.classes = [
    {
      id: "SS",
      count: 8,
      recordings: 1,
      duration_sec: 12,
      coverage: 0.4,
      selected: true,
    },
  ];
  return next;
}

function Harness({
  engineReady = true,
  diskOff = false,
  scenario = "from_scratch",
  finetuneBaseModel = "",
  finetuneApplyStatus = "idle",
  finetuneLock = null,
  baseSharesExamples = true,
  modelDirTaken = false,
  selectedCalls = ["SS"],
  paramsOk = true,
  modelName,
  epochs,
  classesSelected = true,
  activePlan = false,
  projectId = "p1",
}: {
  engineReady?: boolean;
  diskOff?: boolean;
  scenario?: TrainWizardDraft["scenario"];
  finetuneBaseModel?: string;
  finetuneApplyStatus?: "idle" | "loading" | "ready" | "error";
  finetuneLock?: FinetuneLockSnapshot | null;
  baseSharesExamples?: boolean;
  modelDirTaken?: boolean;
  selectedCalls?: string[];
  paramsOk?: boolean;
  modelName?: string;
  epochs?: number;
  classesSelected?: boolean;
  activePlan?: boolean;
  projectId?: string | null;
}) {
  const [error, setError] = useState("");
  const pipeline = coveragePipeline();
  if (diskOff) pipeline.readiness.disk.state = "off";
  if (activePlan) {
    pipeline.active_plan = {
      plan_id: "plan-1",
      commands: ["train"],
      includes_hpsearch: false,
    };
  }
  const next = draft();
  next.scenario = scenario;
  next.finetuneBaseModel = finetuneBaseModel;
  if (modelName != null) next.model.name = modelName;
  if (epochs != null) next.model.epochs = epochs;
  if (!classesSelected) next.classes = next.classes.map((row) => ({ ...row, selected: false }));
  const launch = useTrainWizardLaunch({
    projectId,
    projectDir: "/proj/Fjord",
    engineReady,
    draft: next,
    pipeline,
    setPipeline: () => undefined,
    setError,
    setNotice: () => undefined,
    finetuneApplyStatus,
    finetuneLock,
    baseSharesExamples,
    modelDirTaken,
    selectedCalls,
    paramsOk,
    persistEquivalences: persist,
    trackJobInLab: () => undefined,
    notifySaved: () => undefined,
    onClose: closed.onClose,
    t: (key) => key,
  });
  return (
    <div>
      <span data-reason>{launch.launchBlockedReason ?? ""}</span>
      <span data-error>{error}</span>
      <button type="button" onClick={() => void launch.saveDraftParams().catch(() => undefined)}>
        save
      </button>
      <button type="button" onClick={() => void launch.revealParamsJson().catch(() => undefined)}>
        reveal
      </button>
      <button type="button" onClick={() => void launch.launch(false).catch(() => undefined)}>
        launch
      </button>
      <button type="button" onClick={() => void launch.launch(true).catch(() => undefined)}>
        prep
      </button>
      <button type="button" onClick={() => void launch.saveParamsJsonToDisk().catch(() => undefined)}>
        disk
      </button>
    </div>
  );
}

describe("useTrainWizardLaunch", () => {
  it("saves parameters and queues the plan, including hyperparameter search", async () => {
    const view = renderWithProviders(<Harness />);
    expect(view.container.querySelector("[data-reason]")?.textContent).toBe("");
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click("save");
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => {
      click("launch");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(jobs.createJob).toHaveBeenCalled();
    expect(closed.onClose).toHaveBeenCalled();
    view.unmount();
  });

  it("blocks launch without the engine and when the disk check is off", () => {
    const stopped = renderWithProviders(<Harness engineReady={false} />);
    expect(stopped.container.querySelector("[data-reason]")?.textContent).toBe(
      "wizard.needEngine",
    );
    stopped.unmount();
    const disk = renderWithProviders(<Harness diskOff />);
    expect(disk.container.querySelector("[data-reason]")?.textContent).toBe(
      "wizard.diskBlocked",
    );
    disk.unmount();
  });

  it("shows a save error, reveals the parameter file, and stops when the board cannot be read", async () => {
    vi.mocked(saveProjectParameters).mockRejectedValueOnce(new Error("disk full"));
    const view = renderWithProviders(<Harness />);
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click("save");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-error]")?.textContent).toContain("disk full");
    vi.mocked(saveProjectParameters).mockResolvedValue(undefined as never);
    await act(async () => {
      click("reveal");
      await new Promise((r) => setTimeout(r, 20));
    });
    vi.mocked(fetchProjectPipeline).mockRejectedValueOnce(new Error("board down"));
    await act(async () => {
      click("prep");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-error]")?.textContent).toContain("board down");
    view.unmount();
  });

  function reason(node: HTMLElement | null) {
    return node?.querySelector("[data-reason]")?.textContent ?? "";
  }

  it("names every reason that keeps the plan from starting", () => {
    const cases: Array<[string, ReactElement]> = [
      ["wizard.planBusy", <Harness activePlan key="plan" />],
      ["wizard.finetuneNeedBase", <Harness scenario="finetune" key="base" />],
      [
        "wizard.finetuneApplying",
        <Harness scenario="finetune" finetuneBaseModel="/models/Base" finetuneApplyStatus="loading" key="load" />,
      ],
      [
        "wizard.finetuneOverwriteBase",
        <Harness
          scenario="finetune"
          finetuneBaseModel="/models/Base"
          finetuneApplyStatus="ready"
          finetuneLock={baseLock}
          modelName="Base"
          key="hit"
        />,
      ],
      [
        "wizard.finetuneNameTaken",
        <Harness
          scenario="finetune"
          finetuneBaseModel="/models/Base"
          finetuneApplyStatus="ready"
          finetuneLock={baseLock}
          modelName="fjord-ft"
          modelDirTaken
          key="taken"
        />,
      ],
      ["wizard.needClasses", <Harness selectedCalls={[]} key="classes" />],
      ["wizard.checkParamsDetailBad", <Harness paramsOk={false} key="params" />],
      ["wizard.needModelName", <Harness modelName="  " key="name" />],
    ];
    for (const [expected, element] of cases) {
      const view = renderWithProviders(element);
      expect(reason(view.container)).toBe(expected);
      view.unmount();
    }
  });

  it("refuses a bad draft, writes the file, and still saves when the old JSON is broken", async () => {
    const bad = renderWithProviders(<Harness modelName="a/b" />);
    const click = (view: { container: HTMLElement }, label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click(bad, "save");
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(bad.container.querySelector("[data-error]")?.textContent).toBe(
      "wizard.modelNameInvalid",
    );
    bad.unmount();

    const numbers = renderWithProviders(<Harness epochs={0} />);
    await act(async () => {
      click(numbers, "disk");
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(numbers.container.querySelector("[data-error]")?.textContent).toBe(
      "wizard.modelNumbersInvalid",
    );
    numbers.unmount();

    vi.mocked(fetchProjectParameters).mockResolvedValueOnce({
      text: "not-json",
      path: "/proj/Fjord/fjord_orcai_parameter.json",
    } as never);
    const broken = renderWithProviders(<Harness />);
    await act(async () => {
      click(broken, "disk");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(saveProjectParameters).toHaveBeenCalled();
    broken.unmount();
  });

  it("stops a busy board, a project without annotations, and a finetune that would overwrite the base", async () => {
    const click = (view: { container: HTMLElement }, label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    const busyBoard = coveragePipeline();
    busyBoard.active_plan = { plan_id: "live", commands: ["train"], includes_hpsearch: false };
    vi.mocked(fetchProjectPipeline).mockResolvedValueOnce(busyBoard);
    const busy = renderWithProviders(<Harness />);
    await act(async () => {
      click(busy, "launch");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(busy.container.querySelector("[data-error]")?.textContent).toBe("wizard.planBusy");
    busy.unmount();

    const bare = coveragePipeline();
    bare.readiness.annotations.paired = 0;
    vi.mocked(fetchProjectPipeline).mockResolvedValueOnce(bare);
    const notes = renderWithProviders(<Harness />);
    await act(async () => {
      click(notes, "launch");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(notes.container.querySelector("[data-error]")?.textContent).toBe(
      "wizard.needAnnotations",
    );
    notes.unmount();

    const collide = renderWithProviders(
      <Harness
        scenario="finetune"
        finetuneBaseModel="/models/Base"
        finetuneApplyStatus="ready"
        finetuneLock={baseLock}
        modelName="Base"
      />,
    );
    await act(async () => {
      click(collide, "launch");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(collide.container.querySelector("[data-error]")?.textContent).toBe(
      "wizard.finetuneOverwriteBase",
    );
    collide.unmount();
  });

  it("queues a finetune and cancels jobs already created when a later step fails", async () => {
    const click = (view: { container: HTMLElement }, label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    closed.onClose.mockClear();
    const view = renderWithProviders(
      <Harness
        scenario="finetune"
        finetuneBaseModel="/models/Base"
        finetuneApplyStatus="ready"
        finetuneLock={baseLock}
        modelName="fjord-ft"
      />,
    );
    await act(async () => {
      click(view, "launch");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(jobs.createJob).toHaveBeenCalled();
    expect(closed.onClose).toHaveBeenCalled();
    view.unmount();

    jobs.createJob.mockImplementationOnce(async (command: string) => ({
      id: `job-${command}`,
      status: "pending",
      command,
      project_dir: "/proj/Fjord",
    }));
    jobs.createJob.mockImplementationOnce(async () => {
      throw new Error("step failed");
    });
    jobs.cancelJob.mockRejectedValueOnce(new Error("already gone"));
    const failed = renderWithProviders(<Harness />);
    await act(async () => {
      click(failed, "launch");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(failed.container.querySelector("[data-error]")?.textContent).toContain("step failed");
    expect(jobs.cancelJob).toHaveBeenCalled();
    failed.unmount();
  });
});
