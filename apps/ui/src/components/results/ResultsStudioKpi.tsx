import { useTranslation } from "react-i18next";
import type { ResultsSource, ResultsSummaryResponse } from "../../api/results";
import {
  formatKpiDuration,
  formatResultsMeanP,
  formatResultsThresholdWell,
  type ResultsVisibleSummary,
} from "../../lib/resultsStudio";

function KpiCell({
  label,
  value,
  unit,
  title,
  tip,
}: {
  label: string;
  value: string;
  unit?: string;
  title?: string;
  tip?: string;
}) {
  return (
    <div
      className={tip ? "results-kpi-cell has-tip" : "results-kpi-cell"}
      title={title}
      tabIndex={tip ? 0 : undefined}
      aria-describedby={tip ? "results-kpi-threshold-tip" : undefined}
    >
      <div className="results-kpi-label">{label}</div>
      <div className="results-kpi-value-row">
        <div className="results-kpi-value">{value}</div>
        {unit ? <span className="results-kpi-unit">{unit}</span> : null}
      </div>
      {tip ? (
        <div id="results-kpi-threshold-tip" className="results-kpi-tip" role="tooltip">
          <div className="results-kpi-tip-card">{tip}</div>
        </div>
      ) : null}
    </div>
  );
}

type Props = {
  view: ResultsVisibleSummary;
  source: ResultsSource;
  thresholds: ResultsSummaryResponse["summary"]["thresholds"];
};

export function ResultsStudioKpi({ view, source, thresholds }: Props) {
  const { t } = useTranslation();
  const unknownThreshold =
    source === "predicted" && thresholds.length === 0 && view.detection_count > 0;
  const thresholdWell = formatResultsThresholdWell(thresholds);
  const thresholdTip = unknownThreshold
    ? t("results.kpiThresholdUnknown")
    : thresholdWell.title
      ? t("results.kpiThresholdList", { count: thresholds.length, list: thresholdWell.title })
      : undefined;
  return (
    <section className="results-kpi" aria-label={t("results.kpiAria")}>
      <KpiCell label={t("results.kpiDetections")} value={String(view.detection_count)} />
      <KpiCell label={t("results.kpiFiles")} value={String(view.recording_count)} />
      <KpiCell
        label={t("results.kpiDuration")}
        value={formatKpiDuration(view.duration_sec)}
        unit={t("results.kpiDurationUnit")}
      />
      <KpiCell label={t("results.kpiMeanP")} value={formatResultsMeanP(view.mean_p)} />
      <KpiCell
        label={t("results.kpiThreshold")}
        value={thresholdWell.text}
        tip={thresholdTip}
      />
    </section>
  );
}
