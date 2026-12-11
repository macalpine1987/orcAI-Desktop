import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ProjectFocus, ProjectRecordingTable, ProjectSummary } from "../../api/projects";
import { classesCountLabel, formatTotalHours, presentRecordingDurationSec } from "../../lib/projectsStudio";

type Props = {
  /** Used when the recording table has not loaded yet. */
  wavCountFallback: number;
  summary: ProjectSummary | null;
  table: ProjectRecordingTable | null;
  focus: ProjectFocus;
  artifactCount?: number | null;
};

/**
 * Facts beside the section controls.
 * `widthMatch` is the recordings keybar: other sections reserve its width so this
 * capsule stays the same size as on Recordings.
 */
export function ProjectStudioMetricsRow({
  leading = null,
  metrics = null,
  widthMatch = null,
}: {
  leading?: ReactNode;
  metrics?: ReactNode;
  widthMatch?: ReactNode;
}) {
  if (leading == null && metrics == null) return null;
  if (widthMatch == null) {
    return (
      <div className="ps-keybar-row">
        {leading}
        {metrics}
      </div>
    );
  }
  return (
    <div className="ps-keybar-row">
      <div className="ps-keybar-slot">
        <div className="ps-keybar-match" aria-hidden="true">
          {widthMatch}
        </div>
        {leading != null ? <div className="ps-keybar-slot-face">{leading}</div> : null}
      </div>
      {metrics}
    </div>
  );
}

/** Header-style project facts, shown beside a keybar and outside its capsule. */
export function ProjectStudioMetrics({
  wavCountFallback,
  summary,
  table,
  focus,
  artifactCount = null,
}: Props) {
  const { t } = useTranslation();
  const wavCount = table?.rows.filter((row) => row.wav_exists).length ?? wavCountFallback;
  const hours = table ? formatTotalHours(presentRecordingDurationSec(table.rows), t) : null;
  const annotations = summary?.readiness_lines.annotations ?? null;
  const classes = classesCountLabel(table?.calls ?? []);
  const showLabMetrics = focus !== "recognition";
  const wavValue = `${t("projects.studio.header.wavCount", { count: wavCount })}${hours ? ` · ${hours}` : ""}`;
  const annotationValue = annotations
    ? annotations.total > 0
      ? t("projects.studio.header.annotatedOf", {
          annotated: annotations.annotated,
          total: annotations.total,
        })
      : String(annotations.annotated)
    : "—";

  return (
    <div className="ps-keybar-metrics">
      <div className="ps-keybar-metric">
        <span className="ps-metric-label">{t("projects.studio.header.recordings")}</span>
        <span className="ps-metric-value">{wavValue}</span>
      </div>
      {showLabMetrics ? (
        <div className="ps-keybar-metric">
          <span className="ps-metric-label">{t("projects.studio.header.annotations")}</span>
          <span className="ps-metric-value">{annotationValue}</span>
        </div>
      ) : null}
      {showLabMetrics ? (
        <div className="ps-keybar-metric">
          <span className="ps-metric-label">{t("projects.studio.header.artifacts")}</span>
          <span className="ps-metric-value">
            {artifactCount == null ? "—" : String(artifactCount)}
          </span>
        </div>
      ) : null}
      <div className="ps-keybar-metric">
        <span className="ps-metric-label">{t("projects.studio.header.classes")}</span>
        <span className="ps-metric-value">{classes}</span>
      </div>
    </div>
  );
}
