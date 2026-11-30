import {
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useCallback,
  useRef,
  useState,
} from "react";
import type { TFunction } from "i18next";
import type { JobRecord } from "../api/jobs";
import {
  deleteProjectAnnotations,
  deleteProjectRecordings,
  importProjectAnnotations,
  setProjectRecordingChannel,
  type ImportAnnotationsResult,
  type ProjectRecord,
  type ProjectRecordingTable,
} from "../api/projects";
import { formatPartialImportError, runProjectAudioImportJob } from "../lib/importProjectAudio";
import { formatProjectError } from "../lib/projectErrors";
import {
  prepareAnnotationImportDropPaths,
  prepareWavImportDropPaths,
} from "../lib/prepareImportDropPaths";
import {
  applyImportAudioLogToItems,
  buildImportQueueItems,
  patchImportItem,
  type ProjectImportQueueState,
} from "../lib/projectImportQueue";
import {
  recordingTableSyncModeAfterAdd,
  recordingTableSyncModeAfterDelete,
  shouldSyncRecordingTableAfterDelete,
} from "../lib/recordingTableSync";
import { pickAnnotationFiles, pickAudioFiles } from "../platform/dialog";
import type { ProjectTableSyncAfterChange } from "./useProjectTableSync";

type Options = {
  t: TFunction;
  detail: ProjectRecord | null;
  table: ProjectRecordingTable | null;
  selectedRows: Set<string>;
  canModify: boolean;
  engineReady: boolean;
  beginBusy: () => boolean;
  endBusy: () => void;
  setError: Dispatch<SetStateAction<string | null>>;
  setTable: Dispatch<SetStateAction<ProjectRecordingTable | null>>;
  setSelectedRows: Dispatch<SetStateAction<Set<string>>>;
  setDeleteFilesOpen: (open: boolean) => void;
  loadDetail: (id: string) => Promise<ProjectRecord>;
  loadTable: (id: string, opts?: { silent?: boolean }) => Promise<void>;
  loadAnnotations: (id: string, opts?: { silent?: boolean }) => Promise<void>;
  refreshSummary: () => Promise<unknown> | unknown;
  syncAfterChange: (opts: ProjectTableSyncAfterChange) => Promise<void>;
  runTableSync: (id: string, mode: ReturnType<typeof recordingTableSyncModeAfterAdd>) => Promise<void>;
  trackJobInLab: (job: JobRecord) => void;
  notifySaved: (message: string) => void;
  notifyHeaderError: (message: string) => void;
  dismissHeaderError: () => void;
};

function emptyAnnResult(projectId: string): ImportAnnotationsResult {
  return {
    project_id: projectId,
    imported: [],
    failed: [],
    imported_count: 0,
    paired_count: 0,
    unpaired_imported_count: 0,
    unpaired_count: 0,
    unpaired: [],
    annotations_dir: "",
    added_calls: [],
  };
}

export function useProjectRecordingActions({
  t,
  detail,
  table,
  selectedRows,
  canModify,
  engineReady,
  beginBusy,
  endBusy,
  setError,
  setTable,
  setSelectedRows,
  setDeleteFilesOpen,
  loadDetail,
  loadTable,
  loadAnnotations,
  refreshSummary,
  syncAfterChange,
  runTableSync,
  trackJobInLab,
  notifySaved,
  notifyHeaderError,
  dismissHeaderError,
}: Options) {
  const [importQueue, setImportQueue] = useState<ProjectImportQueueState | null>(
    null,
  );
  const cancelImportRef = useRef(false);

  const dismissImportQueue = useCallback(() => {
    setImportQueue(null);
    // Close the import error the same way WAV dismiss does (banner + header chip).
    setError(null);
    dismissHeaderError();
  }, [dismissHeaderError, setError]);

  const cancelImportQueue = useCallback(() => {
    cancelImportRef.current = true;
    setImportQueue((prev) => (prev ? { ...prev, cancelling: true } : prev));
  }, []);

  /**
   * Import failures → dismissible header chip (same path as WAV duplicates /
   * wrong-format notices). Never leave a sticky undismissable page banner.
   */
  const reportImportFailure = useCallback(
    (message: string) => {
      const text = message.trim();
      if (!text) return;
      notifyHeaderError(text);
      setError(null);
    },
    [notifyHeaderError, setError],
  );

  const importWavPaths = async (paths: string[]) => {
    if (!detail || !canModify) return;
    const { paths: wavs, notice } = await prepareWavImportDropPaths(paths, t);
    if (notice) {
      reportImportFailure(notice);
    }
    if (wavs.length === 0) return;
    if (!beginBusy()) return;
    setError(null);
    cancelImportRef.current = false;
    setImportQueue({
      kind: "wav",
      items: buildImportQueueItems(wavs),
      jobId: null,
      cancelling: false,
    });
    try {
      const result = await runProjectAudioImportJob(detail.id, wavs, {
        onJobCreated: (job) => {
          trackJobInLab(job);
          setImportQueue((prev) =>
            prev && prev.kind === "wav" ? { ...prev, jobId: job.id } : prev,
          );
        },
        onJobUpdate: (job) => {
          setImportQueue((prev) => {
            if (!prev || prev.kind !== "wav") return prev;
            return {
              ...prev,
              items: applyImportAudioLogToItems(prev.items, job.log),
            };
          });
        },
        shouldCancel: () => cancelImportRef.current,
        t,
      });
      const failedRows = result.failed ?? [];
      if (failedRows.length) {
        const partial = formatPartialImportError(failedRows, t);
        reportImportFailure(notice ? `${notice}\n${partial}` : partial);
        setImportQueue((prev) => {
          if (!prev || prev.kind !== "wav") return prev;
          let items = prev.items;
          for (const fail of failedRows) {
            items = patchImportItem(items, fail.path, {
              status: "error",
              error: fail.error,
            });
          }
          const okNames = new Set(
            (result.imported ?? []).map((row) => row.name.toLocaleLowerCase()),
          );
          items = items.map((it) => {
            if (it.status === "error") return it;
            if (okNames.has(it.name.toLocaleLowerCase())) {
              return { ...it, status: "done" as const, error: undefined };
            }
            if (it.status === "queued" || it.status === "running") {
              return { ...it, status: "done" as const };
            }
            return it;
          });
          return { ...prev, items, cancelling: false };
        });
      } else {
        setImportQueue((prev) => {
          if (!prev || prev.kind !== "wav") return prev;
          return {
            ...prev,
            cancelling: false,
            items: prev.items.map((it) =>
              it.status === "error" ? it : { ...it, status: "done" as const },
            ),
          };
        });
      }
      const project = await loadDetail(detail.id);
      await syncAfterChange({
        project,
        mode: recordingTableSyncModeAfterAdd(project),
        markStaleNotice: true,
      });
    } catch (err) {
      const msg = formatProjectError(err, t);
      reportImportFailure(msg);
      setImportQueue((prev) =>
        prev
          ? {
              ...prev,
              cancelling: false,
              items: prev.items.map((it) =>
                it.status === "queued" || it.status === "running"
                  ? {
                      ...it,
                      status: "error" as const,
                      error: msg,
                    }
                  : it,
              ),
            }
          : prev,
      );
    } finally {
      endBusy();
      cancelImportRef.current = false;
    }
  };

  const onAddWav = async () => {
    if (!detail || !canModify) return;
    const paths = await pickAudioFiles(t("projects.studio.actions.addWav"));
    if (paths.length === 0) return;
    await importWavPaths(paths);
  };

  const importAnnotationPaths = async (paths: string[]) => {
    if (!detail || !canModify) return;
    const { paths: txts, notice } = await prepareAnnotationImportDropPaths(
      paths,
      t,
    );
    if (txts.length === 0) {
      reportImportFailure(
        notice ?? t("projects.studio.annotations.noneImportable"),
      );
      return;
    }
    if (notice) {
      reportImportFailure(notice);
    }
    if (!beginBusy()) return;
    setError(null);
    cancelImportRef.current = false;
    setImportQueue({
      kind: "annotations",
      items: buildImportQueueItems(txts),
      jobId: null,
      cancelling: false,
    });

    const aggregate = emptyAnnResult(detail.id);
    const addedCalls = new Set<string>();

    try {
      for (const path of txts) {
        if (cancelImportRef.current) break;
        setImportQueue((prev) => {
          if (!prev || prev.kind !== "annotations") return prev;
          return {
            ...prev,
            items: patchImportItem(prev.items, path, {
              status: "running",
              error: undefined,
            }),
          };
        });
        try {
          const result = await importProjectAnnotations(detail.id, [path]);
          aggregate.imported.push(...(result.imported ?? []));
          aggregate.failed.push(...(result.failed ?? []));
          aggregate.imported_count =
            (aggregate.imported_count ?? 0) + (result.imported_count ?? 0);
          aggregate.paired_count =
            (aggregate.paired_count ?? 0) + (result.paired_count ?? 0);
          aggregate.unpaired_imported_count =
            (aggregate.unpaired_imported_count ?? 0) +
            (result.unpaired_imported_count ?? 0);
          aggregate.unpaired_count = result.unpaired_count ?? 0;
          aggregate.unpaired = result.unpaired ?? [];
          aggregate.annotations_dir =
            result.annotations_dir || aggregate.annotations_dir;
          for (const c of result.added_calls ?? []) addedCalls.add(c);

          const row = result.imported?.[0];
          const failedRow = result.failed?.[0];
          if (failedRow) {
            setImportQueue((prev) => {
              if (!prev || prev.kind !== "annotations") return prev;
              return {
                ...prev,
                items: patchImportItem(prev.items, path, {
                  status: "error",
                  error: failedRow.error,
                }),
              };
            });
          } else {
            setImportQueue((prev) => {
              if (!prev || prev.kind !== "annotations") return prev;
              return {
                ...prev,
                items: patchImportItem(prev.items, path, {
                  status: "done",
                  paired: row ? row.paired === "1" : null,
                }),
              };
            });
          }
        } catch (err) {
          const msg = formatProjectError(err, t);
          aggregate.failed.push({ path, error: msg });
          setImportQueue((prev) => {
            if (!prev || prev.kind !== "annotations") return prev;
            return {
              ...prev,
              items: patchImportItem(prev.items, path, {
                status: "error",
                error: msg,
              }),
            };
          });
        }
      }

      const wasCancelled = cancelImportRef.current;
      // Mirror WAV catch: settle leftover queued/running so Dismiss always appears.
      setImportQueue((prev) => {
        if (!prev || prev.kind !== "annotations") return prev;
        const cancelled = wasCancelled || prev.cancelling;
        return {
          ...prev,
          cancelling: false,
          items: prev.items.map((it) =>
            it.status === "queued" || it.status === "running"
              ? {
                  ...it,
                  status: "error" as const,
                  error: cancelled ? "cancelled" : (it.error ?? "failed"),
                }
              : it,
          ),
        };
      });

      if (aggregate.failed.length) {
        const partial = formatPartialImportError(aggregate.failed, t);
        reportImportFailure(notice ? `${notice}\n${partial}` : partial);
      }
      if (aggregate.imported_count > 0) {
        const importedNote = t("projects.studio.annotations.importResult", {
          imported: aggregate.imported_count,
          unpaired: aggregate.unpaired_imported_count,
        });
        const labels = [...addedCalls];
        notifySaved(
          labels.length
            ? `${importedNote} ${t("projects.studio.annotations.callsAdded", {
                labels: labels.join(", "),
              })}`
            : importedNote,
        );
      } else if (!aggregate.failed.length && !notice) {
        reportImportFailure(t("projects.studio.annotations.noneImported"));
      }

      // All-fail (e.g. every file a duplicate): same as WAV throw path — no post-sync.
      if (aggregate.imported_count === 0 && aggregate.failed.length > 0) {
        return;
      }

      const project = await loadDetail(detail.id);
      await syncAfterChange({
        project,
        mode: recordingTableSyncModeAfterAdd(project),
        wantSync: aggregate.imported_count > 0,
      });
      await loadAnnotations(project.id);
    } catch (err) {
      const message = formatProjectError(err, t);
      reportImportFailure(message);
      // Mirror WAV catch so the queue becomes dismissible after a hard failure.
      setImportQueue((prev) =>
        prev
          ? {
              ...prev,
              cancelling: false,
              items: prev.items.map((it) =>
                it.status === "queued" || it.status === "running"
                  ? {
                      ...it,
                      status: "error" as const,
                      error: message,
                    }
                  : it,
              ),
            }
          : prev,
      );
    } finally {
      endBusy();
      cancelImportRef.current = false;
    }
  };

  const onAddAnnotations = async () => {
    if (!detail || !canModify) return;
    const paths = await pickAnnotationFiles(t("projects.studio.annotations.add"));
    if (paths.length === 0) return;
    await importAnnotationPaths(paths);
  };

  const onDeleteAnnotations = async (names: string[]) => {
    if (!detail || !canModify || names.length === 0) return;
    if (!beginBusy()) return;
    setError(null);
    try {
      await deleteProjectAnnotations(detail.id, names);
      await loadAnnotations(detail.id);
      await refreshSummary();
      const project = detail;
      if (engineReady && (project.auto_sync_recording_table ?? true)) {
        await runTableSync(project.id, recordingTableSyncModeAfterAdd(project));
      }
    } catch (err) {
      setError(formatProjectError(err, t));
    } finally {
      endBusy();
    }
  };

  const onConfirmDeleteFiles = async () => {
    if (!detail || selectedRows.size === 0) return;
    setDeleteFilesOpen(false);
    if (!beginBusy()) return;
    setError(null);
    try {
      const rows = table?.rows ?? [];
      const selected = rows.filter((r) => selectedRows.has(r.recording));
      const wavRows = rows.filter((r) => r.wav_exists);
      const deleteAll =
        wavRows.length > 0 && wavRows.every((r) => selectedRows.has(r.recording));
      const filenames = selected.map((r) => {
        if (r.wav_path) {
          const norm = r.wav_path.replace(/\\/g, "/");
          return norm.split("/").pop() || r.recording;
        }
        return r.recording;
      });
      const result = await deleteProjectRecordings(
        detail.id,
        deleteAll ? { delete_all: true } : { filenames },
      );
      setSelectedRows(new Set());
      if (result.count === 0) {
        setError(t("projects.deleteNoneMatched"));
        return;
      }
      const project = await loadDetail(detail.id);
      await syncAfterChange({
        project,
        mode: recordingTableSyncModeAfterDelete(project),
        wantSync: shouldSyncRecordingTableAfterDelete(project),
        applyActiveOnDefer: true,
      });
    } catch (err) {
      setError(formatProjectError(err, t));
    } finally {
      endBusy();
    }
  };

  const onChannelChange = async (recording: string, channel: number) => {
    if (!detail) return;
    setTable((prev) =>
      prev
        ? {
            ...prev,
            rows: prev.rows.map((r) => (r.recording === recording ? { ...r, channel } : r)),
          }
        : prev,
    );
    try {
      await setProjectRecordingChannel(detail.id, recording, channel);
      notifySaved(t("projects.studio.table.channelSaved"));
      void refreshSummary();
    } catch (err) {
      setError(formatProjectError(err, t));
      void loadTable(detail.id);
    }
  };

  const toggleRow = (name: string) =>
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  return {
    importWavPaths,
    onAddWav,
    importAnnotationPaths,
    onAddAnnotations,
    onDeleteAnnotations,
    onConfirmDeleteFiles,
    onChannelChange,
    toggleRow,
    importQueue,
    cancelImportQueue,
    dismissImportQueue,
  };
}

export type { ProjectImportQueueState };
export type CancelImportRef = MutableRefObject<boolean>;
