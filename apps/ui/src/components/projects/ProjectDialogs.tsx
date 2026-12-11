import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { recordingTableExcludePatterns } from "../../lib/recordingTableExclude";
import type { RecordingTableSyncMode } from "../../lib/recordingTableSync";
import type { RecordingTableSyncExtras } from "../../lib/runProjectRecordingTableSync";
import { basename, pickJsonFile } from "../../platform/dialog";
import { ConfirmDialog } from "../ConfirmDialog";

export type RefreshTableConfirm = {
  mode: RecordingTableSyncMode;
  extras: RecordingTableSyncExtras;
};

/** FR-2 п.6: create-recording-table never overwrites silently → explicit confirmation. */
export function RefreshTableDialog({
  open,
  tableExists,
  busy,
  defaultChannel = 1,
  onConfirm,
  onClose,
}: {
  open: boolean;
  tableExists: boolean;
  busy: boolean;
  /** Prefill -dc from the current table footer when known. */
  defaultChannel?: number;
  onConfirm: (choice: RefreshTableConfirm) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [channel, setChannel] = useState(String(defaultChannel || 1));
  const [removeDupes, setRemoveDupes] = useState(false);
  const [excludeNames, setExcludeNames] = useState("");
  const [excludeFile, setExcludeFile] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAdvancedOpen(false);
    setChannel(String(defaultChannel > 0 ? defaultChannel : 1));
    setRemoveDupes(false);
    setExcludeNames("");
    setExcludeFile(null);
  }, [open, defaultChannel]);

  const extras = (): RecordingTableSyncExtras => {
    const parsed = Number.parseInt(channel, 10);
    return {
      default_channel: Number.isFinite(parsed) && parsed > 0 ? parsed : 1,
      remove_duplicate_filenames: removeDupes,
      exclude_patterns: recordingTableExcludePatterns(excludeNames, excludeFile),
    };
  };

  return (
    <ConfirmDialog open={open} title={t("projects.studio.confirmRefresh.title")} onClose={onClose}>
      <p className="mb-3 text-sm text-foreground-muted">
        {tableExists
          ? t("projects.studio.confirmRefresh.bodyUpdate")
          : t("projects.studio.confirmRefresh.bodyCreate")}
      </p>
      <button
        type="button"
        className="ps-refresh-more"
        aria-expanded={advancedOpen}
        disabled={busy}
        onClick={() => setAdvancedOpen((openNow) => !openNow)}
      >
        {t("projects.studio.confirmRefresh.advancedToggle")}
      </button>
      {advancedOpen ? (
        <div className="ps-refresh-advanced">
          <label className="flex flex-wrap items-center gap-2 text-xs text-foreground-muted">
            <span className="min-w-[8rem]">{t("projects.studio.confirmRefresh.defaultChannel")}</span>
            <input
              type="number"
              min={1}
              step={1}
              className="tw-input w-20"
              value={channel}
              disabled={busy}
              onChange={(e) => setChannel(e.target.value)}
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-foreground-muted">
            <input
              type="checkbox"
              checked={removeDupes}
              disabled={busy}
              onChange={(e) => setRemoveDupes(e.target.checked)}
            />
            <span>{t("projects.studio.confirmRefresh.removeDuplicates")}</span>
          </label>
          <div className="flex flex-col gap-1 text-xs text-foreground-muted">
            <span>{t("projects.studio.confirmRefresh.excludePatterns")}</span>
            <div className="ps-refresh-exclude">
              <input
                type="text"
                className="tw-input min-w-0 flex-1"
                placeholder={t("projects.studio.confirmRefresh.excludePatternsPlaceholder")}
                value={excludeFile ? basename(excludeFile) : excludeNames}
                disabled={busy || excludeFile != null}
                onChange={(e) => setExcludeNames(e.target.value)}
              />
              <button
                type="button"
                className="ps-btn ps-btn-sm"
                disabled={busy}
                onClick={() => {
                  void pickJsonFile(t("projects.studio.confirmRefresh.pickExcludeTitle")).then(
                    (picked) => {
                      if (!picked) return;
                      setExcludeFile(picked);
                      setExcludeNames("");
                    },
                  );
                }}
              >
                {t("projects.studio.confirmRefresh.pickExclude")}
              </button>
            </div>
            <span>{t("projects.studio.confirmRefresh.excludePatternsHint")}</span>
            {excludeFile ? (
              <button
                type="button"
                className="ps-refresh-more"
                disabled={busy}
                onClick={() => setExcludeFile(null)}
              >
                {t("projects.studio.confirmRefresh.clearExclude")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div className="modal-dialog-actions">
        <button type="button" className="ps-btn" disabled={busy} onClick={onClose}>
          {t("projects.wizard.cancel")}
        </button>
        {tableExists ? (
          <button
            type="button"
            className="ps-btn ps-btn-danger"
            disabled={busy}
            title={t("projects.studio.confirmRefresh.rebuildHint")}
            onClick={() => onConfirm({ mode: "rebuild", extras: extras() })}
          >
            {t("projects.studio.confirmRefresh.rebuild")}
          </button>
        ) : null}
        <button
          type="button"
          className="ps-btn ps-btn-primary"
          disabled={busy}
          onClick={() =>
            onConfirm({ mode: tableExists ? "merge" : "create", extras: extras() })
          }
        >
          {t("projects.studio.confirmRefresh.action")}
        </button>
      </div>
    </ConfirmDialog>
  );
}

export function DeleteRecordingsDialog({
  open,
  count,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  count: number;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog open={open} title={t("projects.studio.confirmDeleteFiles.title")} onClose={onClose}>
      <p className="text-sm text-foreground-muted">
        {t("projects.studio.confirmDeleteFiles.body", { count })}
      </p>
      <div className="modal-dialog-actions">
        <button type="button" className="ps-btn" disabled={busy} onClick={onClose}>
          {t("projects.wizard.cancel")}
        </button>
        <button
          type="button"
          className="ps-btn ps-btn-danger"
          disabled={busy}
          onClick={onConfirm}
        >
          {t("projects.studio.confirmDeleteFiles.action")}
        </button>
      </div>
    </ConfirmDialog>
  );
}

export function DeleteProjectDialog({
  open,
  busy,
  onDelete,
  onClose,
}: {
  open: boolean;
  busy: boolean;
  onDelete: (deleteFiles: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog open={open} title={t("projects.deleteProjectModal.title")} onClose={onClose} busy={busy}>
      <p className="mb-3 text-sm text-foreground-muted">
        {t("projects.deleteProjectModal.intro")}
      </p>
      <ul className="space-y-2 text-xs text-foreground-muted">
        <li>
          <span className="font-medium text-foreground">
            {t("projects.wizard.removeFromList")}:
          </span>{" "}
          {t("projects.deleteProjectModal.removeFromListHint")}
        </li>
        <li>
          <span className="font-medium text-foreground">
            {t("projects.wizard.deleteFolder")}:
          </span>{" "}
          {t("projects.deleteProjectModal.deleteFolderHint")}
        </li>
      </ul>
      <div className="modal-dialog-actions">
        <button type="button" onClick={onClose} disabled={busy} className="ps-btn">
          {t("projects.wizard.cancel")}
        </button>
        <button
          type="button"
          onClick={() => onDelete(false)}
          disabled={busy}
          className="ps-btn"
        >
          {t("projects.wizard.removeFromList")}
        </button>
        <button
          type="button"
          onClick={() => onDelete(true)}
          disabled={busy}
          className="ps-btn ps-btn-danger"
        >
          {t("projects.wizard.deleteFolder")}
        </button>
      </div>
    </ConfirmDialog>
  );
}
