import {
  importProjectAnnotationsJob,
  type ImportAnnotationsResult,
  type ImportFailedRow,
} from "../api/projects";
import type { JobRecord } from "../api/jobs";
import { waitForJobTerminal } from "./waitForJob";
import { DEFAULT_IMPORT_JOB_TIMEOUT_MS } from "./timeouts";
import { formatPartialImportError } from "./importProjectAudio";

export async function runProjectAnnotationsImportJob(
  projectId: string,
  paths: string[],
  options?: {
    onJobCreated?: (job: JobRecord) => void;
    onJobUpdate?: (job: JobRecord) => void;
    timeoutMs?: number;
    t?: (key: string, options?: Record<string, unknown>) => string;
  },
): Promise<ImportAnnotationsResult & { job_id: string; job: JobRecord }> {
  const { job } = await importProjectAnnotationsJob(projectId, paths);
  options?.onJobCreated?.(job);
  const finished = await waitForJobTerminal(job.id, undefined, {
    timeoutMs: options?.timeoutMs ?? DEFAULT_IMPORT_JOB_TIMEOUT_MS,
    onUpdate: options?.onJobUpdate,
  });
  if (finished.status === "cancelled") {
    const partial =
      (finished.result as ImportAnnotationsResult | undefined) ?? null;
    if (partial?.imported?.length) {
      return {
        job_id: job.id,
        job: finished,
        project_id: projectId,
        imported: partial.imported,
        failed: partial.failed ?? [],
        imported_count: partial.imported_count ?? partial.imported.length,
        paired_count: partial.paired_count ?? 0,
        unpaired_imported_count: partial.unpaired_imported_count ?? 0,
        unpaired_count: partial.unpaired_count ?? 0,
        unpaired: partial.unpaired ?? [],
        annotations_dir: partial.annotations_dir ?? "",
        added_calls: partial.added_calls ?? [],
      };
    }
    throw new Error(
      options?.t?.("projects.wizard.bootstrapCancelled") ?? "Import cancelled",
    );
  }
  if (finished.status === "completed") {
    const imported =
      (finished.result?.imported as ImportAnnotationsResult["imported"]) ?? [];
    const failed =
      (finished.result?.failed as ImportFailedRow[] | undefined) ?? [];
    if (!imported.length && failed.length) {
      throw new Error(formatPartialImportError(failed, options?.t));
    }
    return {
      job_id: job.id,
      job: finished,
      project_id: projectId,
      imported,
      failed,
      imported_count: Number(
        finished.result?.imported_count ?? imported.length,
      ),
      paired_count: Number(finished.result?.paired_count ?? 0),
      unpaired_imported_count: Number(
        finished.result?.unpaired_imported_count ?? 0,
      ),
      unpaired_count: Number(finished.result?.unpaired_count ?? 0),
      unpaired:
        (finished.result?.unpaired as ImportAnnotationsResult["unpaired"]) ??
        [],
      annotations_dir: String(finished.result?.annotations_dir ?? ""),
      added_calls:
        (finished.result?.added_calls as string[] | undefined) ?? [],
    };
  }
  throw new Error(
    finished.error ??
      (options?.t?.("projects.studio.annotations.noneImported") ??
        "Annotation import failed"),
  );
}
