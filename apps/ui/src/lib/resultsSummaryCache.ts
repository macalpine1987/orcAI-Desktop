import type { ResultsSource, ResultsSummaryResponse } from "../api/results";

/** Soft TTL: skip network when revisiting Results within this window. */
export const RESULTS_SUMMARY_TTL_MS = 60_000;

/** Cap how many project/source snapshots the Results page keeps. */
export const RESULTS_SNAPSHOT_CACHE_MAX = 16;

export type ResultsSnapshotEntry = {
  res: ResultsSummaryResponse;
  fetchedAt: number;
};

const resultsSnapshots = new Map<string, ResultsSnapshotEntry>();

/** Commands whose label files the Results page reads. */
const RESULTS_LABEL_COMMANDS = new Set(["predict", "filter-predictions"]);

const RESULTS_TERMINAL_STATUSES = new Set<ResultsLabelJob["status"]>([
  "completed",
  "failed",
  "cancelled",
]);

let resultsSnapshotRevisionValue = 0;
const resultsSnapshotListeners = new Set<() => void>();

export type ResultsLabelJob = {
  id: string;
  command: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  params?: Record<string, unknown> | null;
};

/**
 * Project folders whose Results snapshot must be dropped.
 *
 * The first list for a scope (`primed === false`) is history and does not
 * refresh. A later `predict` or `filter-predictions` that is newly terminal
 * does: the label files may have changed while the page still holds them.
 */
export function resultsDirsAfterLabelJobs(
  previous: ReadonlyMap<string, ResultsLabelJob["status"]>,
  jobs: readonly ResultsLabelJob[],
  primed: boolean,
  fallbackDir = "",
): { next: Map<string, ResultsLabelJob["status"]>; dirs: string[] } {
  const next = new Map<string, ResultsLabelJob["status"]>();
  const dirs: string[] = [];
  const seen = new Set<string>();
  for (const job of jobs) {
    next.set(job.id, job.status);
    if (!primed || !RESULTS_LABEL_COMMANDS.has(job.command)) continue;
    if (!RESULTS_TERMINAL_STATUSES.has(job.status)) continue;
    const prev = previous.get(job.id);
    if (prev != null && RESULTS_TERMINAL_STATUSES.has(prev)) continue;
    const raw = job.params?.project_dir;
    const dir =
      typeof raw === "string" && raw.trim()
        ? canonicalResultsDir(raw)
        : canonicalResultsDir(fallbackDir);
    if (!dir || seen.has(dir)) continue;
    seen.add(dir);
    dirs.push(dir);
  }
  return { next, dirs };
}

export function subscribeResultsSnapshots(listener: () => void): () => void {
  resultsSnapshotListeners.add(listener);
  return () => {
    resultsSnapshotListeners.delete(listener);
  };
}

export function resultsSnapshotRevision(): number {
  return resultsSnapshotRevisionValue;
}

function notifyResultsSnapshots(): void {
  resultsSnapshotRevisionValue += 1;
  for (const listener of resultsSnapshotListeners) listener();
}

/** Forget cached summaries for these project folders and tell open Results pages. */
export function dropResultsSnapshotsForDirs(projectDirs: readonly string[]): void {
  const want = new Set(
    projectDirs.map((dir) => canonicalResultsDir(dir)).filter((dir) => dir.length > 0),
  );
  if (want.size === 0) return;
  for (const key of [...resultsSnapshots.keys()]) {
    const dir = key.split("\0")[1] ?? "";
    if (want.has(dir)) resultsSnapshots.delete(key);
  }
  notifyResultsSnapshots();
}

export function canonicalResultsDir(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/\/+$/, "");
}

/** Cache identity includes the project id so a recreated folder does not reuse the deleted project's rows. */
export function resultsSnapshotKey(
  projectId: string,
  projectDir: string,
  source: ResultsSource,
): string {
  return `${projectId}\0${canonicalResultsDir(projectDir)}\0${source}`;
}

export function resultsScanMatchesProject(
  scanDir: string,
  projectDir: string,
): boolean {
  return canonicalResultsDir(scanDir) === canonicalResultsDir(projectDir);
}

export function resultsSnapshotIsFresh(
  entry: ResultsSnapshotEntry | undefined,
  now = Date.now(),
  ttlMs = RESULTS_SUMMARY_TTL_MS,
): boolean {
  return entry != null && now - entry.fetchedAt < ttlMs;
}

export function readResultsSnapshot(key: string): ResultsSnapshotEntry | undefined {
  return resultsSnapshots.get(key);
}

export function rememberResultsSnapshot(
  key: string,
  res: ResultsSummaryResponse,
): void {
  if (resultsSnapshots.has(key)) resultsSnapshots.delete(key);
  resultsSnapshots.set(key, { res, fetchedAt: Date.now() });
  while (resultsSnapshots.size > RESULTS_SNAPSHOT_CACHE_MAX) {
    const oldest = resultsSnapshots.keys().next().value;
    if (oldest == null || oldest === key) break;
    resultsSnapshots.delete(oldest);
  }
}

/** Vitest: drop module TTL cache between cases. */
export function clearResultsSnapshotsForTests(): void {
  resultsSnapshots.clear();
  resultsSnapshotRevisionValue = 0;
  resultsSnapshotListeners.clear();
}
