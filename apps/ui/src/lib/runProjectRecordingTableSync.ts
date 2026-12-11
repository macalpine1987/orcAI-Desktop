import {
  startProjectSyncTableJob,
  type ProjectSyncTableOptions,
} from "../api/projects";
import type { JobRecord } from "../api/jobs";
import {
  recordingTableSyncOptions,
  type RecordingTableSyncMode,
} from "./recordingTableSync";
import {
  isFileChangeEpisodeActive,
  setFileChangeEpisode,
} from "./fileChangeEpisode";
import { waitForJobTerminal } from "./waitForJob";

/** One table update at a time. A file-change strip may already be showing. */
let tableSyncInFlight = false;

export type RecordingTableSyncExtras = Pick<
  ProjectSyncTableOptions,
  "default_channel" | "remove_duplicate_filenames" | "exclude_patterns"
>;

export async function runProjectRecordingTableSync(
  projectId: string,
  mode: RecordingTableSyncMode,
  options?: {
    onJobCreated?: (job: JobRecord) => void;
    onJobUpdate?: (job: JobRecord) => void;
    t?: (key: string, options?: Record<string, unknown>) => string;
    extras?: RecordingTableSyncExtras;
  },
): Promise<JobRecord> {
  if (tableSyncInFlight) {
    throw new Error(
      options?.t?.("predict.tableSyncAlreadyRunning") ??
        "The recording table is already being updated.",
    );
  }
  tableSyncInFlight = true;
  const extras = options?.extras ?? {};
  const ownsEpisode = !isFileChangeEpisodeActive();
  if (ownsEpisode) {
    setFileChangeEpisode({
      statusKey: "lab.tableSyncRunning",
      done: 0,
      total: 1,
    });
  }
  let finished: JobRecord;
  try {
    const job = await startProjectSyncTableJob(projectId, {
      ...recordingTableSyncOptions(mode),
      ...(typeof extras.default_channel === "number"
        ? { default_channel: extras.default_channel }
        : {}),
      ...(extras.remove_duplicate_filenames
        ? { remove_duplicate_filenames: true }
        : {}),
      ...(extras.exclude_patterns?.trim()
        ? { exclude_patterns: extras.exclude_patterns.trim() }
        : {}),
    });
    options?.onJobCreated?.(job);
    finished = await waitForJobTerminal(job.id, undefined, {
      onUpdate: (update) => {
        const ratio =
          typeof update.progress === "number" && Number.isFinite(update.progress)
            ? Math.min(1, Math.max(0, update.progress))
            : 0;
        const rowMatch = update.log?.join("\n").match(/Recording table: (\d+) row/);
        const total = rowMatch ? Math.max(1, Number(rowMatch[1])) : 1;
        setFileChangeEpisode({
          statusKey: "lab.tableSyncRunning",
          done: Math.min(total, Math.round(ratio * total)),
          total,
        });
        options?.onJobUpdate?.(update);
      },
    });
  } finally {
    tableSyncInFlight = false;
    if (ownsEpisode) setFileChangeEpisode(null);
  }
  if (finished.status !== "completed") {
    throw new Error(
      finished.error ??
        (finished.status === "cancelled"
          ? (options?.t?.("predict.tableSyncCancelled") ?? "Table sync cancelled")
          : (options?.t?.("predict.tableSyncFailed") ?? "Table sync failed")),
    );
  }
  return finished;
}
