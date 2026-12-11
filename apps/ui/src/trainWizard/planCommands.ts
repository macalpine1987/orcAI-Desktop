import {
  estimateTrain,
  FACTORY_HPS,
  FACTORY_MODEL,
  FACTORY_SPECTRO,
  trainBatchesThatFit,
} from "./defaults";
import type { HpsFields, ModelFields, SpectroFields } from "./types";
import {
  FROM_SCRATCH_COMMANDS,
  PREP_ONLY_COMMANDS,
} from "./types";

export type PlanCommand = {
  id: string;
  etaMin: number;
};

const ETA: Record<string, number> = {
  "create-spectrograms": 18,
  "create-label-arrays": 3,
  "create-snippet-table": 5,
  "create-tvt-snippet-tables": 1,
  "create-tvt-data": 9,
  hpsearch: 180,
  train: 250,
  test: 4,
};

/**
 * Snippet count that fills the factory batches (3750 + 375 + 375) × 64.
 * The factory prep minutes above describe a project of this size at the
 * factory spectrogram settings. Step 5 scales those minutes by the project.
 */
export const PLAN_FACTORY_SNIPPETS =
  (FACTORY_MODEL.n_batch_train +
    FACTORY_MODEL.n_batch_val +
    FACTORY_MODEL.n_batch_test) *
  FACTORY_MODEL.batch_size;

/** Audio the factory snippet rate would cover to produce {@link PLAN_FACTORY_SNIPPETS}. */
export const PLAN_FACTORY_AUDIO_SEC =
  PLAN_FACTORY_SNIPPETS / FACTORY_SPECTRO.snippets_per_sec;

const PLAN_FACTORY_CALLS = 7;

export type PlanSplitCounts = {
  train: number;
  val: number;
  test: number;
};

/** Raw cut and post-filter counts from the snippet calculator. Null until it answers. */
export type PlanSnippetCounts = {
  raw: PlanSplitCounts;
  available: PlanSplitCounts;
};

export type PlanWork = {
  model: ModelFields;
  spectro: SpectroFields;
  hps: HpsFields;
  /** Selected classes. Null before the project list has loaded. */
  calls: number | null;
  testAfterTrain: boolean;
  nUnfilteredTestSnippets: number | null;
  snippets: PlanSnippetCounts | null;
};

function atLeastOne(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 1;
  return Math.max(1, Math.round(minutes));
}

function sumSplits(counts: PlanSplitCounts): number {
  return counts.train + counts.val + counts.test;
}

function listCount(value: string): number {
  const n = value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean).length;
  return Math.max(1, n);
}

/** One trial per filter set, not per number inside a set. */
export function hpsTrialCount(hps: HpsFields): number {
  const filters = [hps.filters_set1, hps.filters_set2, hps.filters_set3].filter(
    (set) => set.trim().length > 0,
  ).length;
  return (
    Math.max(1, filters) *
    listCount(hps.lstm_units) *
    listCount(hps.dropout_rate) *
    listCount(hps.kernel_size) *
    listCount(hps.batch_size)
  );
}

export function factoryHpsTrialCount(): number {
  return hpsTrialCount(FACTORY_HPS);
}

function stftCost(spectro: SpectroFields): number {
  const nfft = Math.max(1, spectro.nfft);
  const hop = Math.max(1, nfft - spectro.n_overlap);
  const sr = Math.max(1, spectro.sampling_rate);
  return (sr * nfft) / hop;
}

function batchesThatFit(
  requested: number,
  available: number | null,
  batchSize: number,
): number {
  const asked = Math.max(1, Math.floor(requested) || 1);
  if (available == null || !(batchSize > 0)) return asked;
  return Math.max(1, Math.min(asked, Math.floor(available / batchSize)));
}

function splitAvailable(
  snippets: PlanSnippetCounts | null,
  split: keyof PlanSplitCounts,
): number | null {
  if (!snippets) return null;
  return snippets.available[split];
}

/** Snippets the unfiltered test adds. Zero when the switch is off. */
function unfilteredSnippets(work: PlanWork, trainBatches: number): number {
  if (!work.testAfterTrain) return 0;
  if (
    typeof work.nUnfilteredTestSnippets === "number" &&
    Number.isFinite(work.nUnfilteredTestSnippets) &&
    work.nUnfilteredTestSnippets > 0
  ) {
    return Math.round(work.nUnfilteredTestSnippets);
  }
  return trainBatches * Math.max(1, work.model.batch_size);
}

/**
 * Minutes for one plan step from the wizard fields.
 * Train uses the same estimate as step 4. The other steps scale the factory
 * minutes by the work those fields change: audio and STFT for spectrograms,
 * class count for label arrays, snippet cut for the snippet tables, batches
 * that fit for the dataset and the test, search grid for hpsearch.
 */
export function estimatePlanCommandMinutes(id: string, work: PlanWork): number {
  const batch = Math.max(1, work.model.batch_size);
  const trainFit = trainBatchesThatFit(
    work.model,
    splitAvailable(work.snippets, "train") ?? undefined,
  ).fit;
  const valFit = batchesThatFit(
    work.model.n_batch_val,
    splitAvailable(work.snippets, "val"),
    batch,
  );
  const testFit = batchesThatFit(
    work.model.n_batch_test,
    splitAvailable(work.snippets, "test"),
    batch,
  );
  const audioSec = (() => {
    if (!work.snippets) return null;
    const rate = work.spectro.snippets_per_sec;
    const raw = sumSplits(work.snippets.raw);
    if (!(rate > 0) || raw <= 0) return null;
    return raw / rate;
  })();
  const audioScale = audioSec == null ? 1 : audioSec / PLAN_FACTORY_AUDIO_SEC;
  const factoryStft = stftCost(FACTORY_SPECTRO);
  const stftScale = stftCost(work.spectro) / factoryStft;
  const rawScale = work.snippets
    ? sumSplits(work.snippets.raw) / PLAN_FACTORY_SNIPPETS
    : 1;
  const keptScale = work.snippets
    ? sumSplits(work.snippets.available) / PLAN_FACTORY_SNIPPETS
    : 1;
  const written =
    (trainFit + valFit + testFit) * batch + unfilteredSnippets(work, trainFit);
  const writtenScale = written / PLAN_FACTORY_SNIPPETS;
  const callScale =
    work.calls == null ? 1 : Math.max(1, work.calls) / PLAN_FACTORY_CALLS;

  switch (id) {
    case "create-spectrograms":
      return atLeastOne(ETA["create-spectrograms"]! * audioScale * stftScale);
    case "create-label-arrays":
      return atLeastOne(ETA["create-label-arrays"]! * audioScale * callScale);
    case "create-snippet-table":
      return atLeastOne(ETA["create-snippet-table"]! * rawScale);
    case "create-tvt-snippet-tables":
      return atLeastOne(
        ETA["create-tvt-snippet-tables"]! *
          (keptScale + unfilteredSnippets(work, trainFit) / PLAN_FACTORY_SNIPPETS),
      );
    case "create-tvt-data":
      return atLeastOne(ETA["create-tvt-data"]! * writtenScale);
    case "train": {
      const est = estimateTrain(
        work.model,
        splitAvailable(work.snippets, "train") ?? undefined,
      );
      return est.hours * 60 + est.minutes;
    }
    case "test": {
      const filtered = ETA.test! * (testFit / FACTORY_MODEL.n_batch_test);
      const extraBatches = unfilteredSnippets(work, trainFit) / batch;
      const extra = ETA.test! * (extraBatches / FACTORY_MODEL.n_batch_test);
      return atLeastOne(filtered + extra);
    }
    case "hpsearch": {
      const trials = hpsTrialCount(work.hps);
      const epochs = Math.max(1, work.hps.tuner_max_epochs);
      return atLeastOne(
        ETA.hpsearch! *
          (trials / factoryHpsTrialCount()) *
          (epochs / FACTORY_HPS.tuner_max_epochs) *
          (trainFit / FACTORY_MODEL.n_batch_train),
      );
    }
    default:
      return ETA[id] ?? 5;
  }
}

export function withPlanEstimates(
  commands: PlanCommand[],
  work: PlanWork,
): PlanCommand[] {
  return commands.map((command) => ({
    ...command,
    etaMin: estimatePlanCommandMinutes(command.id, work),
  }));
}

export function fromScratchCommands(opts: {
  prepOnly: boolean;
  includeTest: boolean;
  includeHpsearch?: boolean;
}): PlanCommand[] {
  let ids: string[];
  if (opts.prepOnly) {
    ids = [...PREP_ONLY_COMMANDS];
  } else {
    ids = [...FROM_SCRATCH_COMMANDS].filter(
      (id) => opts.includeTest || id !== "test",
    );
    if (opts.includeHpsearch) {
      const trainAt = ids.indexOf("train");
      if (trainAt >= 0 && !ids.includes("hpsearch")) {
        ids = [...ids.slice(0, trainAt), "hpsearch", ...ids.slice(trainAt)];
      }
    }
  }
  return ids.map((id) => ({ id, etaMin: ETA[id] ?? 5 }));
}

export function formatPlanCli(commands: PlanCommand[]): string {
  if (!commands.length) return "";
  return commands.map((c) => `orcai ${c.id} …`).join(" → ");
}

/** Human ETA for plan chips (m12): «≈ 18 м» / «≈ 4 ч 10 м». */
export function formatPlanEta(
  minutes: number,
  labels: { min: string; hour: string },
): string {
  const m = Math.max(0, Math.round(minutes));
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem
      ? `≈ ${h} ${labels.hour} ${rem} ${labels.min}`
      : `≈ ${h} ${labels.hour}`;
  }
  return `≈ ${m} ${labels.min}`;
}
