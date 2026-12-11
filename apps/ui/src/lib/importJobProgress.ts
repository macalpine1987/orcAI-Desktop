import type { JobRecord } from "../api/jobs";

export const IMPORT_JOB_COMMANDS = new Set([
  "import-audio",
  "import-annotations",
]);

/** Paths queued for a multi-file import job (`params.paths`). */
export function importJobPathTotal(job: JobRecord | null | undefined): number {
  if (!job || !IMPORT_JOB_COMMANDS.has(job.command)) return 0;
  const paths = job.params?.paths;
  return Array.isArray(paths) ? paths.length : 0;
}

/**
 * Completed files from sidecar `progress` (set to index/total after each file).
 * At start progress is 0 → done 0; after last file progress is 1 → done total.
 */
export function importJobDoneCount(
  job: JobRecord | null | undefined,
  total: number,
): number {
  if (total <= 0) return 0;
  const progress =
    typeof job?.progress === "number" && Number.isFinite(job.progress)
      ? Math.min(1, Math.max(0, job.progress))
      : 0;
  return Math.min(total, Math.floor(progress * total + 1e-9));
}

/** Determinate 0–100 for import jobs even when progress is still 0. */
export function importJobBarPercent(
  job: JobRecord | null | undefined,
  total: number,
): number | null {
  if (total <= 0) return null;
  if (typeof job?.progress === "number" && Number.isFinite(job.progress)) {
    return Math.round(Math.min(1, Math.max(0, job.progress)) * 100);
  }
  return 0;
}
