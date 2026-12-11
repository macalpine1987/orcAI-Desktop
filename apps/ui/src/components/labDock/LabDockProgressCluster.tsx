import type { LabDockProgressModel } from "../../hooks/useLabDockProgress";
import { JobProgressBar } from "../JobProgressBar";

/**
 * Collapsed strip: bar plus files, percent and duration.
 * Expanded header: the task and the bar. Percent stays in Tasks.
 */
export function LabDockProgressCluster({
  model,
  showStatusText = false,
  showMetrics = true,
}: {
  model: LabDockProgressModel;
  /** When true, render statusText before the bar (expanded header). */
  showStatusText?: boolean;
  /** Files, percent and duration. The collapsed strip keeps them. */
  showMetrics?: boolean;
}) {
  const {
    statusJob,
    statusText,
    showProgress,
    barPercent,
    forceIndeterminate,
    accentBatch,
    filesLabel,
    pctLabel,
    durationLabel,
  } = model;

  if (!showProgress && !showStatusText) {
    return null;
  }

  return (
    <div className="lab-dock-progress-cluster">
      {showStatusText ? (
        <span className="lab-dock-status-text lab-dock-status-text--header">
          {statusText}
        </span>
      ) : null}
      {showProgress ? (
        <>
          <JobProgressBar
            job={statusJob}
            variant="dock"
            percent={forceIndeterminate ? null : barPercent}
            forceIndeterminate={forceIndeterminate}
            accent={accentBatch ? "batch" : undefined}
          />
          {showMetrics && filesLabel ? (
            <span className="lab-dock-status-files">{filesLabel}</span>
          ) : null}
          {showMetrics && pctLabel ? (
            <span className="lab-dock-status-pct">{pctLabel}</span>
          ) : null}
          {showMetrics && durationLabel ? (
            <span className="lab-dock-status-duration">{durationLabel}</span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
