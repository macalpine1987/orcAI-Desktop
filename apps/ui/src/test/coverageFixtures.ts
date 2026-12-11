import type {
  PipelineStepState,
  ProjectPipeline,
  ProjectRecord,
  ProjectRecording,
  ProjectSummary,
  ProjectTableRow,
} from "../api/projects";
import type { JobRecord } from "../api/jobs";
import type { TrainMonitorSnapshot } from "../api/projects";

export function coverageProject(): ProjectRecord {
  return {
    id: "p1",
    path: "/proj/Fjord",
    display_name: "Fjord",
    description: "",
    orcai_name: "Fjord",
    project_kind: "recognition",
    focus: "full",
    focus_source: "stored",
    created_at: 1,
    updated_at: 1,
    recording_table_path: "/proj/Fjord/recording_table.csv",
    recordings_dir: "/proj/Fjord/recordings",
    wav_count: 1,
    initialized: true,
    auto_sync_recording_table: true,
  };
}

export function coverageSummary(): ProjectSummary {
  return {
    project_id: "p1",
    display_name: "Fjord",
    project_kind: "recognition",
    focus: "full",
    metrics: {
      recordings: 1,
      annotations: 1,
      predicted: 1,
      trained_models: 1,
      recordings_total: 1,
      annotations_total: 1,
    },
    primary_model_name: "orcai-isl-v1",
    recording_table: {
      path: "/proj/Fjord/recording_table.csv",
      sync_status: "current",
    },
    readiness: {
      recordings: "ready",
      annotations: "ready",
      predict: "ready",
      datasets: "ready",
      model: "ready",
    },
    readiness_lines: {
      recordings: { state: "ready", wav_count: 1, table_rows: 1 },
      annotations: { state: "ready", annotated: 1, total: 1 },
      predict: { state: "ready", predicted: 1, total: 1 },
      datasets: { state: "ready", file_count: 1, has_tvt_dir: true },
      model: { state: "ready", checkpoint_count: 1, model_name: "orcai-isl-v1" },
    },
    next_actions: ["predict"],
    results_sources: { predicted: true, filtered: false, annotations: true },
  };
}

export function coverageRecording(): ProjectRecording {
  return {
    name: "01.wav",
    path: "/proj/Fjord/recordings/01.wav",
    rel_path: "recordings/01.wav",
    size_bytes: 1024,
    modified_at: 1,
    sample_rate_hz: 48000,
    bit_depth: 16,
    duration_sec: 60,
  };
}

export function coverageTableRow(): ProjectTableRow {
  return {
    recording: "01.wav",
    in_table: true,
    cells: { recording: "01.wav", channel: "1" },
    wav_path: "/proj/Fjord/recordings/01.wav",
    wav_exists: true,
    size_bytes: 1024,
    duration_sec: 60,
    sample_rate_hz: 48_000,
    channels: 1,
    resample_to_hz: null,
    annotation_path: "/proj/Fjord/annotations/01.txt",
    annotation_exists: true,
    predict_status: "done",
    predicted_path: "/proj/Fjord/predictions/01_predicted.txt",
    channel: 1,
    duplicate: false,
  };
}

export function coverageJob(
  status: JobRecord["status"] = "completed",
): JobRecord {
  return {
    id: `job-${status}`,
    command: "predict",
    params: { project_dir: "/proj/Fjord", wav: "01.wav" },
    status,
    created_at: 1_700_000_000,
    updated_at: 1_700_000_100,
    started_at: status === "pending" ? null : 1_700_000_010,
    log: ["ready"],
    result: status === "completed" ? { ok: true } : null,
    error: status === "failed" ? "boom" : null,
    progress: status === "running" ? 0.4 : status === "completed" ? 1 : null,
  };
}

function pipelineStep(id: string, order: number): PipelineStepState {
  return {
    id,
    order,
    optional: id === "hpsearch",
    status: id === "train" ? "error" : "idle",
    reason: null,
    command: id,
    artifact_path: `/proj/Fjord/${id}`,
    artifact_label: id,
    artifact_kind: "files",
    file_count: 1,
    size_bytes: 128,
    updated_at: 1,
    job_id: id === "train" ? "job-train" : null,
    job_status: id === "train" ? "failed" : null,
    progress: null,
    error: id === "train" ? "epoch failed" : null,
    can_run: true,
    run_params: {},
  };
}

export function coveragePipeline(): ProjectPipeline {
  const ids = [
    "create-spectrograms",
    "create-label-arrays",
    "create-snippet-table",
    "create-tvt-snippet-tables",
    "create-tvt-data",
    "hpsearch",
    "train",
    "test",
  ];
  return {
    project_id: "p1",
    project_dir: "/proj/Fjord",
    parameter_path: "/proj/Fjord/fjord_orcai_parameter.json",
    parameter_filename: "fjord_orcai_parameter.json",
    parameter_exists: true,
    active_plan: null,
    steps: ids.map((id, index) => pipelineStep(id, index + 1)),
    readiness: {
      recordings: { state: "ok", rows: 1, path: "/proj/Fjord/recording_table.csv", sync: "current" },
      annotations: { state: "ok", annotated: 1, total: 1, paired: 1, wav_count: 1 },
      unlabeled: { state: "ok", count: 0 },
      classes: { state: "ok", found: 2, names: ["BR", "SS"], source: "annotations" },
      snippets: {
        state: "ok",
        actual: 100,
        required: 64,
        n_batch: 1,
        batch_size: 64,
        split: "train",
      },
      disk: { state: "ok", free_bytes: 1_000_000_000, needed_bytes: 1_000 },
      accelerator: {
        state: "info",
        gpu_available: false,
        backend: "cpu",
        devices: [],
        hint: null,
        active_compute_device: "cpu",
      },
    },
    parameters: {
      architecture: "cnn",
      sampling_rate: 48000,
      nfft: 512,
      n_overlap: 256,
      freq_low: 0,
      freq_high: 16000,
      snippet_duration: 4,
      snippets_per_sec: 3,
      split_train: 0.8,
      split_val: 0.1,
      split_test: 0.1,
      epochs: 30,
      batch_size: 64,
      n_batch_train: 3750,
    },
  };
}

export function coverageMonitor(): TrainMonitorSnapshot {
  return {
    project_dir: "/proj/Fjord",
    phase: "running",
    job_id: "job-train",
    job_status: "running",
    model_name: "orcai-fjord",
    model_dir: "/proj/Fjord/models/orcai-fjord",
    monitor: "val_MBA",
    epoch: 2,
    epochs: 30,
    batch: 4,
    batches: 10,
    batch_progress: 0.4,
    metrics: {
      val_MBA: 0.7,
      MBA: 0.6,
      loss: 0.4,
      val_loss: 0.5,
      learning_rate: 0.001,
    },
    history: { loss: [0.8, 0.4], val_MBA: [0.4, 0.7] },
    best_value: 0.7,
    best_epoch: 2,
    elapsed_sec: 120,
    remaining_sec: 400,
    started_at: 1_700_000_000,
    checkpoint: { path: null, size_bytes: null, mtime: null, exists: false },
    early_stopping: { patience: 8, epochs_since_best: 0, remaining: 8 },
    reduce_lr: { patience: 4, epochs_since_best: 0, in_epochs: 4 },
    dataset: {
      compression: "GZIP",
      accelerator: "cpu",
      batch_size: 64,
      n_batch_train: 10,
    },
    can_stop: true,
    can_open_folder: true,
  };
}

export function seedCoverageWorkspace(): void {
  localStorage.setItem(
    "orcai-desktop.workspace",
    JSON.stringify({
      activeProjectId: "p1",
      activeProjectKind: "recognition",
      activeProjectFocus: "full",
      activeProjectInitialized: true,
      projectDir: "/proj/Fjord",
      projectName: "Fjord",
    }),
  );
}
