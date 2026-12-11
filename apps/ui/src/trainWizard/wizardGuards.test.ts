import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  emptyDraft,
  estimateTrain,
  FACTORY_MODEL,
  hpsFileNameForModel,
  modelNameOk,
  modelTrainNumbersOk,
  splitSumOk,
} from "./defaults";
import { canNext, nextBlockedReason } from "./trainWizardNavigation";
import type { TrainWizardDraft } from "./types";

function gate(draft: TrainWizardDraft) {
  const selectedCalls = draft.classes.filter((row) => row.selected).map((row) => row.id);
  return {
    draft,
    engineReady: true,
    finetuneApplyStatus: "idle" as const,
    finetuneLock: null,
    baseSharesExamples: true,
    selectedCalls,
    modelDirTaken: false,
  };
}

describe("wizard guards", () => {
  it("rejects a split that sums to 1 with a negative share", () => {
    const draft = emptyDraft("X");
    draft.spectro = { ...draft.spectro, train: 1.2, val: -0.1, test: -0.1 };
    expect(splitSumOk(draft.spectro)).toBe(false);
    draft.step = "spectro";
    expect(canNext(gate(draft))).toBe(false);
  });

  it("rejects a model name that leaves models/", () => {
    const draft = emptyDraft("X");
    draft.step = "model";
    draft.model.name = "../x";
    expect(modelNameOk(draft.model.name)).toBe(false);
    expect(canNext(gate(draft))).toBe(false);
    expect(
      nextBlockedReason({
        ...gate(draft),
        catalogModelsLength: 0,
        t: (key) => key,
      }),
    ).toBe("wizard.modelNameInvalid");
  });

  it("rejects non-positive and fractional train counts and a zero learning rate", () => {
    const draft = emptyDraft("X");
    draft.step = "model";
    draft.model.epochs = 30.5;
    expect(modelTrainNumbersOk(draft.model)).toBe(false);
    expect(canNext(gate(draft))).toBe(false);
    draft.model.epochs = 30;
    draft.model.learning_rate = "0";
    expect(modelTrainNumbersOk(draft.model)).toBe(false);
    expect(
      nextBlockedReason({
        ...gate(draft),
        catalogModelsLength: 0,
        t: (key) => key,
      }),
    ).toBe("wizard.modelNumbersInvalid");
  });

  it("keeps Cyrillic letters in the hyperparameter file name", () => {
    expect(hpsFileNameForModel("Касатки")).toBe("Касатки_hps_parameter.json");
  });

  it("estimates train time from the batches that fit the train split", () => {
    const full = estimateTrain(FACTORY_MODEL);
    expect(full).toEqual({ hours: 4, minutes: 10 });
    const clamped = estimateTrain(
      { ...FACTORY_MODEL, n_batch_train: 3750, batch_size: 64, epochs: 30 },
      3400,
    );
    expect(clamped.hours).toBe(2);
    expect(clamped.minutes).toBe(0);
    expect(estimateTrain({ ...FACTORY_MODEL, n_batch_train: 53 })).toEqual({
      hours: 2,
      minutes: 0,
    });
    expect(estimateTrain({ ...FACTORY_MODEL, n_batch_train: 53, epochs: 1 })).toEqual({
      hours: 0,
      minutes: 4,
    });
  });

  it("clears a stale snippet count before the next calculator request", () => {
    const src = readFileSync(
      resolve(__dirname, "useTrainWizardSnippetEstimate.ts"),
      "utf8",
    );
    const stop = src.indexOf('sidecarPhase !== "running"');
    const clear = src.indexOf("clearSnippetEstimate();", stop);
    const fetchAt = src.indexOf("calculateProjectSnippets", stop);
    expect(stop).toBeGreaterThan(-1);
    expect(clear).toBeGreaterThan(stop);
    expect(fetchAt).toBeGreaterThan(clear);
  });

  it("resets only the browsed field when the pick is outside the project", () => {
    const src = readFileSync(
      resolve(__dirname, "useTrainWizardBrowsePath.ts"),
      "utf8",
    );
    expect(src).toContain("[field]: defaults[field]");
    expect(src).not.toContain("...projectWizardDataPaths(projectDir)");
  });

  it("shows a reason when annotations are missing and writes hps only from scratch", () => {
    const src = readFileSync(
      resolve(__dirname, "useTrainWizardLaunch.ts"),
      "utf8",
    );
    expect(src).toContain('t("wizard.needAnnotations")');
    expect(src).toContain('launchDraft.scenario === "from_scratch"');
  });
});
