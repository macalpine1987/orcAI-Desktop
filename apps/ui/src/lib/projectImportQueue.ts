/** Per-file import queue for Projects (WAV + annotation TXT). */

export type ProjectImportKind = "wav" | "annotations";

export type ProjectImportItemStatus =
  | "queued"
  | "running"
  | "done"
  | "error";

export type ProjectImportQueueItem = {
  /** Absolute source path. */
  path: string;
  name: string;
  status: ProjectImportItemStatus;
  error?: string;
  /** Annotation-only: matched a WAV stem after import. */
  paired?: boolean | null;
};

export type ProjectImportQueueState = {
  kind: ProjectImportKind;
  items: ProjectImportQueueItem[];
  /** Sidecar job id when kind === wav. */
  jobId?: string | null;
  cancelling: boolean;
};

export function basenamePath(path: string): string {
  const norm = path.replace(/\\/g, "/");
  const parts = norm.split("/");
  return parts[parts.length - 1] || path;
}

export function buildImportQueueItems(paths: string[]): ProjectImportQueueItem[] {
  return paths.map((path) => ({
    path,
    name: basenamePath(path),
    status: "queued" as const,
  }));
}

export function importQueueCounts(items: ProjectImportQueueItem[]): {
  done: number;
  error: number;
  running: number;
  queued: number;
  total: number;
} {
  let done = 0;
  let error = 0;
  let running = 0;
  let queued = 0;
  for (const item of items) {
    if (item.status === "done") done += 1;
    else if (item.status === "error") error += 1;
    else if (item.status === "running") running += 1;
    else queued += 1;
  }
  return { done, error, running, queued, total: items.length };
}

/** Sidecar audio_import log: ``[3/10] file.wav`` */
const START_RE = /^\[(\d+)\/(\d+)\]\s+(.+)\s*$/;
/** ``  OK → name`` or ``  Failed: …`` */
const OK_RE = /^\s+OK\b/;
const FAIL_RE = /^\s+Failed:\s*(.*)$/;

/**
 * Apply import-audio job log lines onto queue items (by basename).
 * Safe to call repeatedly with the full log snapshot.
 */
export function applyImportAudioLogToItems(
  items: ProjectImportQueueItem[],
  log: string[] | null | undefined,
): ProjectImportQueueItem[] {
  if (!log?.length) return items;
  const keyOf = (name: string) => name.toLocaleLowerCase();
  const byName = new Map(items.map((it) => [keyOf(it.name), { ...it }]));
  let current: string | null = null;

  for (const raw of log) {
    const line = String(raw ?? "");
    const start = START_RE.exec(line);
    if (start) {
      const name = start[3]?.trim() ?? "";
      current = name;
      const row = byName.get(keyOf(name));
      if (row && row.status === "queued") {
        row.status = "running";
        byName.set(keyOf(name), row);
      }
      continue;
    }
    if (!current) continue;
    const row = byName.get(keyOf(current));
    if (!row) continue;
    if (OK_RE.test(line)) {
      row.status = "done";
      row.error = undefined;
      byName.set(keyOf(current), row);
      current = null;
      continue;
    }
    const fail = FAIL_RE.exec(line);
    if (fail) {
      row.status = "error";
      row.error = (fail[1] ?? "").trim() || "failed";
      byName.set(keyOf(current), row);
      current = null;
    }
  }

  return items.map((it) => byName.get(keyOf(it.name)) ?? it);
}

export function patchImportItem(
  items: ProjectImportQueueItem[],
  path: string,
  patch: Partial<ProjectImportQueueItem>,
): ProjectImportQueueItem[] {
  return items.map((it) => (it.path === path ? { ...it, ...patch } : it));
}
