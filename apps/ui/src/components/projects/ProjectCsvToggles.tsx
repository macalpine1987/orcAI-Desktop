import clsx from "clsx";
import { useTranslation } from "react-i18next";

type Props = {
  showAllColumns: boolean;
  autoSyncCsv: boolean;
  busy: boolean;
  /** Empty project: sit at the right of the gap, beside the trailing action. */
  alignEnd?: boolean;
  onToggleColumns: () => void;
  onToggleAutoSyncCsv: (enabled: boolean) => void;
};

/** Recordings-only capsule: same track as the section tabs, green while a toggle is on. */
export function ProjectCsvToggles({
  showAllColumns,
  autoSyncCsv,
  busy,
  alignEnd = false,
  onToggleColumns,
  onToggleAutoSyncCsv,
}: Props) {
  const { t } = useTranslation();
  return (
    <div
      className={clsx("ps-tabs predict-tabs-m03 ps-csv-toggles", alignEnd && "is-end")}
      role="group"
      aria-label={t("projects.studio.table.csvToggles")}
    >
      <button
        type="button"
        className={clsx("predict-tab", showAllColumns && "is-on")}
        aria-pressed={showAllColumns}
        onClick={onToggleColumns}
      >
        {t("projects.studio.table.showCsvColumns")}
      </button>
      <button
        type="button"
        className={clsx("predict-tab", autoSyncCsv && "is-on")}
        aria-pressed={autoSyncCsv}
        disabled={busy}
        title={t("projects.studio.table.autoSyncCsvTip")}
        onClick={() => onToggleAutoSyncCsv(!autoSyncCsv)}
      >
        {t("projects.studio.table.autoSyncCsv")}
      </button>
    </div>
  );
}
