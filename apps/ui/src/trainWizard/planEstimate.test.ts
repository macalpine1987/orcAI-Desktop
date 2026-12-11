import { describe, expect, it } from "vitest";
import { emptyDraft, FACTORY_MODEL } from "./defaults";
import {
  estimatePlanCommandMinutes,
  factoryHpsTrialCount,
  hpsTrialCount,
  withPlanEstimates,
  type PlanWork,
} from "./planCommands";
import { planForDraft } from "./plan";

function factoryWork(patch: Partial<PlanWork> = {}): PlanWork {
  const draft = emptyDraft("Demo");
  return {
    model: draft.model,
    spectro: draft.spectro,
    hps: draft.hps,
    calls: null,
    testAfterTrain: false,
    nUnfilteredTestSnippets: null,
    snippets: null,
    ...patch,
  };
}

describe("step 5 plan duration", () => {
  it("keeps the factory sketch when every setting is still the factory one", () => {
    const work = factoryWork();
    expect(factoryHpsTrialCount()).toBe(54);
    expect(estimatePlanCommandMinutes("train", work)).toBe(250);
    expect(estimatePlanCommandMinutes("test", work)).toBe(4);
    expect(estimatePlanCommandMinutes("create-spectrograms", work)).toBe(18);
    expect(estimatePlanCommandMinutes("hpsearch", work)).toBe(180);
    const total = withPlanEstimates(
      planForDraft(emptyDraft("Demo"), { prepOnly: false }),
      work,
    ).reduce((sum, command) => sum + command.etaMin, 0);
    expect(total).toBe(18 + 3 + 5 + 1 + 9 + 250 + 4);
  });

  it("follows epochs and the batches that fit, the same way step 4 does", () => {
    const fewerEpochs = factoryWork({
      model: { ...FACTORY_MODEL, epochs: 15 },
    });
    expect(estimatePlanCommandMinutes("train", fewerEpochs)).toBe(125);

    const short = factoryWork({
      model: { ...FACTORY_MODEL, n_batch_train: 53 },
    });
    expect(estimatePlanCommandMinutes("train", short)).toBe(120);
    expect(estimatePlanCommandMinutes("create-tvt-data", short)).toBeLessThan(9);
  });

  it("scales spectrograms with the recording length and the STFT settings", () => {
    const halfAudio = factoryWork({
      snippets: {
        raw: { train: 144_000, val: 0, test: 0 },
        available: { train: 144_000, val: 0, test: 0 },
      },
    });
    expect(estimatePlanCommandMinutes("create-spectrograms", halfAudio)).toBe(9);

    const finer = factoryWork({
      spectro: { ...emptyDraft().spectro, nfft: 1024, n_overlap: 768 },
    });
    expect(estimatePlanCommandMinutes("create-spectrograms", finer)).toBe(36);
  });

  it("scales the hyperparameter search with the grid and its epoch cap", () => {
    const halfGrid = factoryWork();
    halfGrid.hps = { ...halfGrid.hps, lstm_units: "128" };
    expect(hpsTrialCount(halfGrid.hps)).toBe(27);
    expect(estimatePlanCommandMinutes("hpsearch", halfGrid)).toBe(90);

    const shorter = factoryWork();
    shorter.hps = { ...shorter.hps, tuner_max_epochs: 5 };
    expect(estimatePlanCommandMinutes("hpsearch", shorter)).toBe(60);
  });

  it("adds the unfiltered test pass on top of the ordinary test", () => {
    const on = factoryWork({
      testAfterTrain: true,
      nUnfilteredTestSnippets: 375 * 64,
    });
    expect(estimatePlanCommandMinutes("test", on)).toBe(8);
  });
});
