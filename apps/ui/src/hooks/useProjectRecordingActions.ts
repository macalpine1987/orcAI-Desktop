import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useRef,
} from "react";
import type { TFunction } from "i18next";
import type { JobRecord } from "../api/jobs";
import {
  deleteProjectAnnotations,
  deleteProjectRecordings,
  setProjectRecordingChannel,
  type ProjectRecord,
  type ProjectRecordingTable,
} from "../api/projects";
import { setFileChangeEpisode } from "../lib/fileChangeEpisode";
import { formatPartialImportError, runProjectAudioImportJob } from "../lib/importProjectAudio";
import { runProjectAnnotationsImportJob } from "../lib/importProjectAnnotations";
import { importJobDoneCount, importJobPathTotal } from "../lib/importJobProgress";
import { formatProjectError } from "../lib/projectErrors";
import { flushChannelWrite, queueChannelWrite, type ChannelWrite } from "../lib/recordingChannelWrite";
import { useLabJobOptional } from "../lab/LabJobContext";
import {
  prepareAnnotationImportDropPaths,
  prepareWavImportDropPaths,
} from "../lib/prepareImportDropPaths";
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
  notifyHeaderInfo: (message: string) => void;
};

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
  notifyHeaderInfo,
}: Options) {
  const channelWrites = useRef(new Map<string, ChannelWrite>());
  const lab = useLabJobOptional();
  const presentedImportId = useRef<string | null>(null);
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

  const publishImportJob = useCallback(
    (job: JobRecord, statusKey: string) => {
      trackJobInLab(job);
      presentedImportId.current = job.id;
      lab?.presentJob(job.id, job.status);
      const total = importJobPathTotal(job);
      if (total <= 0) return;
      setFileChangeEpisode({
        statusKey,
        done: importJobDoneCount(job, total),
        total,
      });
    },
    [lab, trackJobInLab],
  );

  const showPresentedImport = useCallback(() => {
    const id = presentedImportId.current;
    if (!id) return;
    lab?.presentJob(id, "completed");
  }, [lab]);

  const importWavPaths = async (paths: string[]) => {
    if (!detail || !canModify) return;
    const { paths: wavs, notice } = await prepareWavImportDropPaths(paths, t);
    if (notice) {
      reportImportFailure(notice);
    }
    if (wavs.length === 0) return;
    if (!beginBusy()) return;
    setError(null);
    setFileChangeEpisode({
      statusKey: "lab.importAudioRunning",
      done: 0,
      total: wavs.length,
    });
    try {
      const result = await runProjectAudioImportJob(detail.id, wavs, {
        onJobCreated: (job) => publishImportJob(job, "lab.importAudioRunning"),
        onJobUpdate: (job) => publishImportJob(job, "lab.importAudioRunning"),
        t,
      });
      const failedRows = result.failed ?? [];
      if (failedRows.length) {
        const partial = formatPartialImportError(failedRows, t);
        reportImportFailure(notice ? `${notice}\n${partial}` : partial);
      }
      const project = await loadDetail(detail.id);
      await syncAfterChange({
        project,
        mode: recordingTableSyncModeAfterAdd(project),
        markStaleNotice: true,
      });
    } catch (err) {
      reportImportFailure(formatProjectError(err, t));
    } finally {
      showPresentedImport();
      setFileChangeEpisode(null);
      endBusy();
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
    setFileChangeEpisode({
      statusKey: "lab.importAnnotationsRunning",
      done: 0,
      total: txts.length,
    });

    try {
      const result = await runProjectAnnotationsImportJob(detail.id, txts, {
        onJobCreated: (job) =>
          publishImportJob(job, "lab.importAnnotationsRunning"),
        onJobUpdate: (job) =>
          publishImportJob(job, "lab.importAnnotationsRunning"),
        t,
      });

      if (result.failed.length) {
        const partial = formatPartialImportError(result.failed, t);
        reportImportFailure(notice ? `${notice}\n${partial}` : partial);
      }
      if (result.imported_count > 0) {
        const importedNote = t("projects.studio.annotations.importResult", {
          imported: result.imported_count,
          unpaired: result.unpaired_imported_count ?? 0,
        });
        const labels = result.added_calls ?? [];
        const saved = labels.length
          ? `${importedNote} ${t("projects.studio.annotations.callsAdded", {
              labels: labels.join(", "),
            })}`
          : importedNote;
        const unpairedInBatch = result.unpaired_imported_count ?? 0;
        if (unpairedInBatch > 0) {
          notifyHeaderInfo(
            `${saved} ${t("projects.studio.annotations.unpairedHint", {
              count: unpairedInBatch,
            })}`,
          );
        } else {
          notifySaved(saved);
        }
      } else if (!result.failed.length && !notice) {
        reportImportFailure(t("projects.studio.annotations.noneImported"));
      }

      if (result.imported_count === 0 && result.failed.length > 0) {
        return;
      }

      const project = await loadDetail(detail.id);
      await syncAfterChange({
        project,
        mode: recordingTableSyncModeAfterAdd(project),
        wantSync: result.imported_count > 0,
      });
      await loadAnnotations(project.id);
    } catch (err) {
      reportImportFailure(formatProjectError(err, t));
    } finally {
      showPresentedImport();
      setFileChangeEpisode(null);
      endBusy();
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
    const syncTable =
      engineReady && (detail.auto_sync_recording_table ?? true);
    if (syncTable) {
      setFileChangeEpisode({
        statusKey: "lab.tableSyncRunning",
        done: 0,
        total: Math.max(1, names.length),
      });
    }
    try {
      await deleteProjectAnnotations(detail.id, names);
      await loadAnnotations(detail.id);
      await refreshSummary();
      const project = detail;
      if (syncTable) {
        await runTableSync(project.id, recordingTableSyncModeAfterAdd(project));
      }
    } catch (err) {
      setError(formatProjectError(err, t));
    } finally {
      setFileChangeEpisode(null);
      endBusy();
    }
  };

  const onConfirmDeleteFiles = async () => {
    if (!detail || selectedRows.size === 0) return;
    setDeleteFilesOpen(false);
    if (!beginBusy()) return;
    setError(null);
    const syncTable =
      engineReady && (detail.auto_sync_recording_table ?? true);
    if (syncTable) {
      setFileChangeEpisode({
        statusKey: "lab.tableSyncRunning",
        done: 0,
        total: Math.max(1, selectedRows.size),
      });
    }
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
      if (result.job) {
        trackJobInLab(result.job);
        lab?.selectJob(result.job.id);
      }
      if (result.removed_tables?.length) {
        setFileChangeEpisode({
          statusKey: "lab.tableRemoved",
          done: 1,
          total: 1,
        });
      }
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
      setFileChangeEpisode(null);
      endBusy();
    }
  };

  const onChannelChange = (recording: string, channel: number) => {
    if (!detail) return;
    const projectId = detail.id;
    const start = queueChannelWrite(channelWrites.current, recording, channel);
    const write = channelWrites.current.get(recording);
    setTable((prev) =>
      prev
        ? {
            ...prev,
            rows: prev.rows.map((r) => (r.recording === recording ? { ...r, channel } : r)),
          }
        : prev,
    );
    if (!start || !write) return;
    void flushChannelWrite(write, async (next) => {
      await setProjectRecordingChannel(projectId, recording, next);
    })
      .then(() => {
        notifySaved(t("projects.studio.table.channelSaved"));
        void refreshSummary();
      })
      .catch((err: unknown) => {
        const failed = write.desired;
        setError(formatProjectError(err, t));
        void loadTable(projectId).then(() => {
          const current = channelWrites.current.get(recording);
          if (!current || current.desired === failed) return;
          const latest = current.desired;
          setTable((prev) =>
            prev
              ? {
                  ...prev,
                  rows: prev.rows.map((r) =>
                    r.recording === recording ? { ...r, channel: latest } : r,
                  ),
                }
              : prev,
          );
        });
      });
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
  };
}
