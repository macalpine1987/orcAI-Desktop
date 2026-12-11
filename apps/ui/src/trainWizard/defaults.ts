import type {
  CallWeightsMethod,
  HpsFields,
  ModelFields,
  SpectroFields,
  TrainWizardDraft,
} from "./types";

/** Spectrogram / snippets defaults from orcAI ``default_orcai_parameter.json``. */
export const FACTORY_SPECTRO: SpectroFields = {
  sampling_rate: 48000,
  nfft: 512,
  n_overlap: 256,
  freq_low: 0,
  freq_high: 16000,
  quantile_low: 0.01,
  quantile_high: 0.999,
  snippet_duration: 4,
  snippets_per_sec: 3,
  segment_duration: 200,
  fraction_removal: 0.99,
  train: 0.8,
  val: 0.1,
  test: 0.1,
};

/** Wizard model defaults. Kernel/dropout follow the publication guide (orcai-ms-code:
 *  5 / 0.3); remaining fields match orcAI ``default_orcai_parameter.json``. */
export const FACTORY_MODEL: ModelFields = {
  name: "orcai-model",
  architecture: "ResNetLSTM",
  filters: "30, 40, 50, 60",
  epochs: 30,
  kernel_size: 5,
  batch_size: 64,
  dropout_rate: 0.3,
  learning_rate: "1e-4",
  lstm_units: 128,
  conv_initializer: "he_normal",
  lstm_initializer: "glorot_uniform",
  monitor: "val_MBA",
  early_stopping_patience: 10,
  reduce_lr_patience: 3,
  reduce_lr_factor: 0.5,
  reduce_lr_min_learning_rate: "1e-7",
  call_weights: "none",
  shuffle: true,
  seed: 0,
  n_batch_train: 3750,
  n_batch_val: 375,
  n_batch_test: 375,
};

/** Common Keras initializers offered in the wizard (orcAI defaults included). */
export const KERAS_INITIALIZERS = [
  "he_normal",
  "he_uniform",
  "glorot_uniform",
  "glorot_normal",
  "lecun_normal",
  "orthogonal",
] as const;

export const CALL_WEIGHT_METHODS: readonly CallWeightsMethod[] = [
  "none",
  "balanced",
  "max",
  "uniform",
] as const;

/** Mirrors orcAI ``orcai/defaults/default_hps_parameter.json``. */
export const FACTORY_HPS: HpsFields = {
  filters_set1: "10, 20, 30, 40",
  filters_set2: "20, 30, 40, 50",
  filters_set3: "30, 40, 50, 60",
  lstm_units: "64, 128",
  dropout_rate: "0.3, 0.4, 0.5",
  kernel_size: "3, 5, 7",
  batch_size: "64",
  tuner_max_epochs: 15,
  tuner_early_stopping_patience: 10,
};

export function emptyDraft(projectHint?: string): TrainWizardDraft {
  const slug = (projectHint || "model")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return {
    scenario: "from_scratch",
    step: "scenario",
    finetuneBaseModel: null,
    recordingTableRel: DEFAULT_RECORDING_TABLE_REL,
    annotationsRel: DEFAULT_ANNOTATIONS_REL,
    equivalencesRel: DEFAULT_EQUIVALENCES_REL,
    equivalencesMap: {},
    classes: [],
    spectro: { ...FACTORY_SPECTRO },
    model: {
      ...FACTORY_MODEL,
      name: slug ? `orcai-${slug}` : FACTORY_MODEL.name,
    },
    includeHpsearch: false,
    hpsearchParallel: false,
    hps: { ...FACTORY_HPS },
    testAfterTrain: false,
    nUnfilteredTestSnippets: null,
    compression: "GZIP",
  };
}

export function parseParameterIntoDraft(
  draft: TrainWizardDraft,
  data: Record<string, unknown>,
): TrainWizardDraft {
  const spectro = { ...draft.spectro };
  const model = { ...draft.model };
  const s = data.spectrogram as Record<string, unknown> | undefined;
  const sn = data.snippets as Record<string, unknown> | undefined;
  const m = data.model as Record<string, unknown> | undefined;
  if (s) {
    if (typeof s.sampling_rate === "number") spectro.sampling_rate = s.sampling_rate;
    if (typeof s.nfft === "number") spectro.nfft = s.nfft;
    if (typeof s.n_overlap === "number") spectro.n_overlap = s.n_overlap;
    const fr = s.freq_range;
    if (Array.isArray(fr) && fr.length >= 2) {
      spectro.freq_low = Number(fr[0]);
      spectro.freq_high = Number(fr[1]);
    }
    const q = s.quantiles;
    if (Array.isArray(q) && q.length >= 2) {
      spectro.quantile_low = Number(q[0]);
      spectro.quantile_high = Number(q[1]);
    }
  }
  if (sn) {
    if (typeof sn.snippet_duration === "number") spectro.snippet_duration = sn.snippet_duration;
    if (typeof sn.snippets_per_sec === "number") spectro.snippets_per_sec = sn.snippets_per_sec;
    if (typeof sn.segment_duration === "number") spectro.segment_duration = sn.segment_duration;
    if (typeof sn.fraction_removal === "number") spectro.fraction_removal = sn.fraction_removal;
    if (typeof sn.train === "number") spectro.train = sn.train;
    if (typeof sn.val === "number") spectro.val = sn.val;
    if (typeof sn.test === "number") spectro.test = sn.test;
  }
  // Fallback: orcAI parameter may only list snippet length under spectrogram.duration.
  if (
    s &&
    typeof s.duration === "number" &&
    !(sn && typeof sn.snippet_duration === "number")
  ) {
    spectro.snippet_duration = Number(s.duration);
  }
  if (m) {
    if (typeof m.epochs === "number") model.epochs = m.epochs;
    if (typeof m.batch_size === "number") model.batch_size = m.batch_size;
    if (typeof m.kernel_size === "number") model.kernel_size = m.kernel_size;
    if (typeof m.dropout_rate === "number") model.dropout_rate = m.dropout_rate;
    if (typeof m.lstm_units === "number") model.lstm_units = m.lstm_units;
    if (typeof m.conv_initializer === "string" && m.conv_initializer.trim()) {
      model.conv_initializer = m.conv_initializer.trim();
    }
    if (typeof m.lstm_initializer === "string" && m.lstm_initializer.trim()) {
      model.lstm_initializer = m.lstm_initializer.trim();
    }
    if (typeof m.learning_rate === "number") model.learning_rate = String(m.learning_rate);
    if (typeof m.learning_rate === "string" && m.learning_rate.trim()) {
      model.learning_rate = m.learning_rate.trim();
    }
    if (typeof m.monitor === "string") model.monitor = m.monitor;
    if (typeof m.EarlyStopping_patience === "number") {
      model.early_stopping_patience = m.EarlyStopping_patience;
    }
    if (typeof m.ReduceLROnPlateau_patience === "number") {
      model.reduce_lr_patience = m.ReduceLROnPlateau_patience;
    }
    if (typeof m.ReduceLROnPlateau_factor === "number") {
      model.reduce_lr_factor = m.ReduceLROnPlateau_factor;
    }
    if (typeof m.ReduceLROnPlateau_min_learning_rate === "number") {
      model.reduce_lr_min_learning_rate = String(m.ReduceLROnPlateau_min_learning_rate);
    }
    if (
      typeof m.ReduceLROnPlateau_min_learning_rate === "string" &&
      m.ReduceLROnPlateau_min_learning_rate.trim()
    ) {
      model.reduce_lr_min_learning_rate = m.ReduceLROnPlateau_min_learning_rate.trim();
    }
    if (m.call_weights === null || m.call_weights === undefined) {
      model.call_weights = "none";
    } else if (
      m.call_weights === "balanced" ||
      m.call_weights === "max" ||
      m.call_weights === "uniform"
    ) {
      model.call_weights = m.call_weights;
    }
    if (typeof m.shuffle === "boolean") model.shuffle = m.shuffle;
    if (typeof m.n_batch_train === "number") model.n_batch_train = m.n_batch_train;
    if (typeof m.n_batch_val === "number") model.n_batch_val = m.n_batch_val;
    if (typeof m.n_batch_test === "number") model.n_batch_test = m.n_batch_test;
    if (Array.isArray(m.filters)) model.filters = m.filters.join(", ");
  }
  if (typeof data.architecture === "string") {
    const a = data.architecture;
    if (a === "ResNetLSTM" || a === "ResNet1DConv") model.architecture = a;
  }
  if (typeof data.name === "string" && data.name.trim()) model.name = data.name.trim();
  model.seed = normalizeOrcaiSeed(data.seed, model.seed);
  const calls = data.calls;
  let classes = draft.classes;
  if (Array.isArray(calls) && calls.every((c) => typeof c === "string")) {
    classes = classesFromParameterCalls(draft.classes, calls as string[]);
  }
  return { ...draft, spectro, model, classes };
}

/** File order, then wizard rows the file does not list (those stay unselected). */
function classesFromParameterCalls(
  rows: TrainWizardDraft["classes"],
  calls: string[],
): TrainWizardDraft["classes"] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ordered: TrainWizardDraft["classes"] = [];
  const seen = new Set<string>();
  for (const id of calls) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const existing = byId.get(id);
    ordered.push(
      existing
        ? { ...existing, selected: true }
        : {
            id,
            count: 0,
            recordings: 0,
            duration_sec: 0,
            coverage: 0,
            selected: true,
          },
    );
  }
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    ordered.push({ ...row, selected: false });
  }
  return ordered;
}

function parsePositiveFloat(raw: string, fallback: number): number {
  const n = Number(String(raw).trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function plainParameterObject(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value == null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * Write the wizard's fields into the project file.
 * Keys the form does not edit (top-level or inside model / spectrogram / snippets) stay.
 */
export function mergeDraftParameterJson(
  existing: Record<string, unknown> | null | undefined,
  draft: TrainWizardDraft,
): Record<string, unknown> {
  const overlay = draftToParameterJson(draft);
  const base = plainParameterObject(existing);
  if (!base) return overlay;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    const prev = plainParameterObject(base[key]);
    const next = plainParameterObject(value);
    out[key] = prev && next ? { ...prev, ...next } : value;
  }
  return out;
}

export function draftToParameterJson(draft: TrainWizardDraft): Record<string, unknown> {
  const filters = draft.model.filters
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => Number(x))
    .filter((n) => Number.isFinite(n));
  const lr = parsePositiveFloat(draft.model.learning_rate, 1e-4);
  const minLr = parsePositiveFloat(draft.model.reduce_lr_min_learning_rate, 1e-7);
  const convInit = (draft.model.conv_initializer || "he_normal").trim() || "he_normal";
  const lstmInit =
    (draft.model.lstm_initializer || "glorot_uniform").trim() || "glorot_uniform";
  const callWeights =
    draft.model.call_weights === "none" || !draft.model.call_weights
      ? null
      : draft.model.call_weights;
  return {
    name: draft.model.name,
    architecture: draft.model.architecture,
    model: {
      epochs: draft.model.epochs,
      batch_size: draft.model.batch_size,
      filters: filters.length ? filters : [30, 40, 50, 60],
      conv_initializer: convInit,
      kernel_size: draft.model.kernel_size,
      dropout_rate: draft.model.dropout_rate,
      lstm_units: draft.model.lstm_units,
      lstm_initializer: lstmInit,
      n_batch_train: draft.model.n_batch_train,
      n_batch_val: draft.model.n_batch_val,
      n_batch_test: draft.model.n_batch_test,
      shuffle: draft.model.shuffle,
      learning_rate: lr,
      EarlyStopping_patience: draft.model.early_stopping_patience,
      ReduceLROnPlateau_patience: draft.model.reduce_lr_patience,
      ReduceLROnPlateau_factor: draft.model.reduce_lr_factor,
      ReduceLROnPlateau_min_learning_rate: minLr,
      call_weights: callWeights,
      monitor: draft.model.monitor,
    },
    spectrogram: {
      sampling_rate: draft.spectro.sampling_rate,
      nfft: draft.spectro.nfft,
      n_overlap: draft.spectro.n_overlap,
      freq_range: [draft.spectro.freq_low, draft.spectro.freq_high],
      quantiles: [draft.spectro.quantile_low, draft.spectro.quantile_high],
      duration: draft.spectro.snippet_duration,
    },
    calls: draft.classes.filter((c) => c.selected).map((c) => c.id),
    snippets: {
      segment_duration: draft.spectro.segment_duration,
      snippets_per_sec: draft.spectro.snippets_per_sec,
      snippet_duration: draft.spectro.snippet_duration,
      fraction_removal: draft.spectro.fraction_removal,
      train: draft.spectro.train,
      val: draft.spectro.val,
      test: draft.spectro.test,
    },
    seed: normalizeOrcaiSeed(draft.model.seed),
  };
}

function parseNumList(raw: string): number[] {
  return raw
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Number(s))
    .filter((n) => Number.isFinite(n));
}

function parseIntList(raw: string): number[] {
  return parseNumList(raw).map((n) => Math.trunc(n));
}

/** Shape expected by orcAI ``hpsearch`` / ``default_hps_parameter.json``. */
export function draftToHpsParameterJson(hps: HpsFields): Record<string, unknown> {
  return {
    filters: {
      set1: parseIntList(hps.filters_set1),
      set2: parseIntList(hps.filters_set2),
      set3: parseIntList(hps.filters_set3),
    },
    lstm_units: parseIntList(hps.lstm_units),
    dropout_rate: parseNumList(hps.dropout_rate),
    kernel_size: parseIntList(hps.kernel_size),
    batch_size: parseIntList(hps.batch_size),
    tuner: {
      max_epochs: Math.max(1, Math.trunc(hps.tuner_max_epochs) || 15),
      early_stopping_patience: Math.max(
        0,
        Math.trunc(hps.tuner_early_stopping_patience) || 0,
      ),
    },
  };
}

export function hpsFileNameForModel(modelName: string): string {
  const trimmed = modelName.trim();
  const safe = (trimmed || "model").replace(/[^\p{L}\p{N}_.\-]+/gu, "_");
  return `${safe || "model"}_hps_parameter.json`;
}

/** Folder name under models/. Rejects a path that would leave that folder. */
export function modelNameOk(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (/[/\\]/.test(trimmed) || trimmed.includes("..")) return false;
  return true;
}

export function positiveIntOk(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

/** Learning rate and its floor: a finite number greater than zero. */
export function positiveRateOk(raw: string): boolean {
  const n = Number(String(raw).trim().replace(",", "."));
  return Number.isFinite(n) && n > 0;
}

export function modelTrainNumbersOk(model: ModelFields): boolean {
  return (
    positiveIntOk(model.epochs) &&
    positiveIntOk(model.batch_size) &&
    positiveIntOk(model.kernel_size) &&
    positiveIntOk(model.lstm_units) &&
    positiveIntOk(model.n_batch_train) &&
    positiveIntOk(model.n_batch_val) &&
    positiveIntOk(model.n_batch_test) &&
    positiveRateOk(model.learning_rate) &&
    positiveRateOk(model.reduce_lr_min_learning_rate)
  );
}

/**
 * orcAI ``init`` writes ``numpy.random.SeedSequence().entropy`` (huge int).
 * JSON→JS turns it into a float; SeedSequence then fails with "seed must be integer".
 * Keep only JS-safe integers for Desktop-authored parameter files.
 */
export function normalizeOrcaiSeed(raw: unknown, fallback = 0): number {
  if (typeof raw === "bigint") {
    const asNum = Number(raw % BigInt(Number.MAX_SAFE_INTEGER));
    return Number.isFinite(asNum) ? Math.abs(Math.trunc(asNum)) : fallback;
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      if (/^\d+$/.test(raw.trim())) {
        return normalizeOrcaiSeed(BigInt(raw.trim()), fallback);
      }
    } catch {
      /* fall through */
    }
    const n = Number(raw);
    if (Number.isFinite(n)) return normalizeOrcaiSeed(n, fallback);
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (Number.isSafeInteger(raw)) return raw >= 0 ? raw : Math.abs(raw);
    // Float from JSON (e.g. 5.82e+37): derive a stable safe int.
    const truncated = Math.trunc(raw);
    if (Number.isSafeInteger(truncated)) return Math.abs(truncated);
    const asStr = raw.toExponential(15);
    let hash = 0;
    for (let i = 0; i < asStr.length; i += 1) {
      hash = (hash * 31 + asStr.charCodeAt(i)) >>> 0;
    }
    return hash || fallback;
  }
  return Number.isSafeInteger(fallback) ? fallback : 0;
}

export function formatCallsLiteral(calls: string[]): string {
  return `calls = [${calls.join(", ")}]`;
}

/**
 * Parse a number input without turning "", ".", "-" into 0/NaN mid-edit.
 * Incomplete or invalid text keeps ``fallback`` (previous draft value).
 * Step fields that must stay empty while the user retypes use
 * ``commitWizardNumber`` and keep the raw text until blur.
 */
export function parseWizardNumber(raw: string, fallback: number): number {
  const t = raw.trim().replace(",", ".");
  if (!t || t === "-" || t === "." || t === "-.") return fallback;
  const n = Number(t);
  return Number.isFinite(n) ? n : fallback;
}

/** A finished number, or null while the field is empty or still being typed. */
export function commitWizardNumber(raw: string): number | null {
  const t = raw.trim().replace(",", ".");
  if (!t || t === "-" || t === "." || t === "-." || t.endsWith(".")) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function splitSumOk(spectro: SpectroFields): boolean {
  const parts = [spectro.train, spectro.val, spectro.test];
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return false;
  const sum = parts.reduce((total, n) => total + n, 0);
  return Math.abs(sum - 1) < 1e-6;
}

/** Batches per epoch that fit the train split, and the number typed on step 4. */
export function trainBatchesThatFit(
  model: ModelFields,
  trainSnippets?: number | null,
): { fit: number; requested: number } {
  const requested = Math.max(1, model.n_batch_train);
  let fit = requested;
  if (
    typeof trainSnippets === "number" &&
    Number.isFinite(trainSnippets) &&
    trainSnippets >= 0 &&
    model.batch_size > 0
  ) {
    fit = Math.max(1, Math.min(requested, Math.floor(trainSnippets / model.batch_size)));
  }
  return { fit, requested };
}

/** Factory run the step-4 guess is scaled from: 30×3750 batches ≈ 4h 10m. */
export const TRAIN_ESTIMATE_FACTORY_EPOCHS = 30;
export const TRAIN_ESTIMATE_FACTORY_BATCHES = 3750;
export const TRAIN_ESTIMATE_FACTORY_MINUTES = 250;
/**
 * One epoch is not scaled below this. A short train split would otherwise
 * turn 30 epochs into a few minutes.
 */
export const TRAIN_ESTIMATE_EPOCH_FLOOR_MIN = 4;

/**
 * Rough train ETA for step 4 (m11); baseline ≈ 4h10m at factory epochs×batches.
 * When the snippet calculator has a train-split count, the batch term is the
 * number that actually fits (`floor(snippets / batch_size)`), not the typed
 * `n_batch_train` that orcAI would later clamp. An epoch stays at least
 * {@link TRAIN_ESTIMATE_EPOCH_FLOOR_MIN} minutes.
 */
export function estimateTrain(
  model: ModelFields,
  trainSnippets?: number | null,
): { hours: number; minutes: number } {
  const { fit } = trainBatchesThatFit(model, trainSnippets);
  const epochs = Math.max(1, model.epochs);
  const linear =
    (epochs * fit) /
    (TRAIN_ESTIMATE_FACTORY_EPOCHS * TRAIN_ESTIMATE_FACTORY_BATCHES) *
    TRAIN_ESTIMATE_FACTORY_MINUTES;
  const perEpoch = linear / epochs;
  const totalMin =
    perEpoch >= TRAIN_ESTIMATE_EPOCH_FLOOR_MIN
      ? Math.max(1, Math.round(linear))
      : Math.max(1, Math.round(epochs * TRAIN_ESTIMATE_EPOCH_FLOOR_MIN));
  return { hours: Math.floor(totalMin / 60), minutes: totalMin % 60 };
}

/** One-epoch time when the run was held at the epoch floor, otherwise omitted. */
export function trainPerEpochFloor(
  model: ModelFields,
  trainSnippets?: number | null,
): { hours: number; minutes: number } | undefined {
  const epochs = Math.max(1, Math.floor(model.epochs) || 1);
  if (epochs <= 1) return undefined;
  const one = estimateTrain({ ...model, epochs: 1 }, trainSnippets);
  if (one.hours !== 0 || one.minutes !== TRAIN_ESTIMATE_EPOCH_FLOOR_MIN) return undefined;
  const full = estimateTrain(model, trainSnippets);
  if (full.hours * 60 + full.minutes !== epochs * TRAIN_ESTIMATE_EPOCH_FLOOR_MIN) return undefined;
  return one;
}

/** Duration as «H ч M м» for wizard class table (m09). */
export function formatDurationHm(sec: number): { h: number; m: number } | null {
  if (!sec || sec <= 0) return null;
  let h = Math.floor(sec / 3600);
  let m = Math.round((sec % 3600) / 60);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  return { h, m };
}

/** Prefer project-relative path when the absolute path is under projectDir. */
export function toProjectRelativePath(absPath: string, projectDir: string): string {
  const norm = absPath.replace(/\\/g, "/");
  const root = projectDir.replace(/\\/g, "/").replace(/\/+$/, "");
  if (root && (norm === root || norm.startsWith(`${root}/`))) {
    const rel = norm.slice(root.length).replace(/^\//, "");
    return rel || ".";
  }
  return absPath;
}

export const DEFAULT_RECORDING_TABLE_REL = "recording_table.csv";
export const DEFAULT_ANNOTATIONS_REL = "annotations/";
export const DEFAULT_EQUIVALENCES_REL = "call_equivalences.json";

/** True when path is absolute or escapes the project with ``..``. */
export function isOutsideProjectPath(path: string, projectDir: string): boolean {
  const raw = (path || "").trim().replace(/\\/g, "/");
  if (!raw || raw === "." || raw === "./") return false;
  if (/^[a-zA-Z]:\//.test(raw) || raw.startsWith("/")) {
    const root = projectDir.replace(/\\/g, "/").replace(/\/+$/, "");
    if (!root) return true;
    return !(raw === root || raw.startsWith(`${root}/`));
  }
  const parts = raw.split("/").filter(Boolean);
  return parts.includes("..");
}

/**
 * Wizard step 2 paths must stay inside the project (m08/m09).
 * External absolute paths (annotation import source, other Mac) → defaults.
 */
export function sanitizeWizardDataPaths(
  paths: {
    recordingTableRel: string;
    annotationsRel: string;
    equivalencesRel: string;
  },
  projectDir: string | null | undefined,
): {
  recordingTableRel: string;
  annotationsRel: string;
  equivalencesRel: string;
} {
  const root = (projectDir || "").trim();
  const fix = (value: string, fallback: string, dirSlash = false): string => {
    let v = (value || "").trim() || fallback;
    if (root) {
      if (isOutsideProjectPath(v, root)) return fallback;
      v = toProjectRelativePath(v, root);
      if (!v || v === "." || v === "./" || isOutsideProjectPath(v, root)) {
        return fallback;
      }
    } else if (/^[a-zA-Z]:\//.test(v.replace(/\\/g, "/")) || v.startsWith("/")) {
      return fallback;
    }
    if (dirSlash && !v.endsWith("/")) v = `${v}/`;
    return v || fallback;
  };
  return {
    recordingTableRel: fix(paths.recordingTableRel, DEFAULT_RECORDING_TABLE_REL),
    annotationsRel: fix(paths.annotationsRel, DEFAULT_ANNOTATIONS_REL, true),
    equivalencesRel: fix(paths.equivalencesRel, DEFAULT_EQUIVALENCES_REL),
  };
}

/** Canonical in-project layout for wizard step 2 (never the annotation import source). */
export function projectWizardDataPaths(projectDir?: string | null): {
  recordingTableRel: string;
  annotationsRel: string;
  equivalencesRel: string;
} {
  return sanitizeWizardDataPaths(
    {
      recordingTableRel: DEFAULT_RECORDING_TABLE_REL,
      annotationsRel: DEFAULT_ANNOTATIONS_REL,
      equivalencesRel: DEFAULT_EQUIVALENCES_REL,
    },
    projectDir,
  );
}

/** Absolute path under the project for display in step-2 inputs. */
export function wizardPathAbsolute(
  projectDir: string | null | undefined,
  rel: string,
): string {
  const root = (projectDir || "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  const clean = (rel || "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!root) return clean;
  if (!clean) return root;
  return `${root}/${clean}`;
}
