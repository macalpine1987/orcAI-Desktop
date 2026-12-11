import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { IconCross, IconPlus, IconRefresh } from "./ProjectsIcons";

type Props = {
  selectedCount: number;
  totalCount: number;
  busy: boolean;
  canModify: boolean;
  refreshLocked: boolean;
  guideRefresh: boolean;
  refreshTitle?: string;
  onAddWav: () => void;
  onDeleteSelected: () => void;
  onRefreshTable: () => void;
};

/** Recordings command keys. Also the width reference for the metrics capsule. */
export function ProjectRecordingsKeybar({
  selectedCount,
  totalCount,
  busy,
  canModify,
  refreshLocked,
  guideRefresh,
  refreshTitle,
  onAddWav,
  onDeleteSelected,
  onRefreshTable,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="ps-keybar">
      <div
        className="ps-keybar-count"
        role="status"
        aria-label={t("projects.studio.actions.selected", {
          selected: selectedCount,
          total: totalCount,
        })}
      >
        <span className="ps-keybar-count-n">{selectedCount}</span>
        <span className="ps-keybar-count-of">/ {totalCount}</span>
      </div>
      <button
        type="button"
        className="ps-btn ps-btn-primary"
        onClick={onAddWav}
        disabled={busy || !canModify}
        title={!canModify ? t("projects.recordingsRequireInit") : undefined}
      >
        <IconPlus />
        {t("projects.studio.actions.addWav")}
      </button>
      <button
        type="button"
        className={clsx("ps-btn", selectedCount > 0 && "ps-btn-danger")}
        onClick={onDeleteSelected}
        disabled={busy || !canModify || selectedCount === 0}
      >
        <IconCross />
        {t("projects.studio.actions.deleteWav")}
      </button>
      <button
        type="button"
        className={clsx("ps-btn", "ps-keybar-refresh", guideRefresh && "ps-btn-attention")}
        onClick={onRefreshTable}
        disabled={refreshLocked}
        title={refreshTitle}
      >
        <IconRefresh />
        {t("projects.studio.actions.refreshTable")}
      </button>
    </div>
  );
}
