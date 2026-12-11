import clsx from "clsx";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { ProjectSummary } from "../../api/projects";
import { RuntimeReadyLamp } from "../../components/RuntimeReadyLamp";
import {
  formatNextActionsHint,
  readinessDotClass,
  readinessFocusLabel,
  readinessLineDetail,
  READINESS_ITEMS,
  type ReadinessItemKey,
} from "../../lib/projectSummaryFormat";
import {
  isTrainMonitorEntryEnabled,
  isTrainMonitorLive,
} from "../../lib/trainMonitorAvailability";
import { revealInFileManager } from "../../platform/shell";
import { openOrFocusTrainMonitorWindow } from "../../platform/trainMonitorWindow";
import { useSaveNotice } from "../../ui/saveNotice";
import {
  HomeWizardPlanRail,
  type HomeWizardPlanStep,
} from "./HomeWizardPlanRail";

/** Shared pulse period for Monitor lamp + running plan-step LED. */
const HOME_WIZARD_PULSE_MS = 1200;

type Props = {
  projectName: string | null;
  projectPath: string | null;
  /** Used to open the detached train-monitor window. */
  projectId?: string | null;
  recordings: number | null;
  annotations: number | null;
  predicted: number | null;
  activeModelLabel: string | null;
  tableSyncStatus: "missing" | "stale" | "current" | null;
  loading?: boolean;
  /** When false, «Сменить проект» / «Открыть проект» is disabled (engine not running). */
  engineReady?: boolean;
  /** No project yet: open the Projects section. */
  onChangeProject: () => void;
  /** A project is open: pick another project folder. */
  onSwitchProject?: () => void;
  /** Active wizard plan steps only (not manual pipeline runs). */
  wizardPlanSteps?: HomeWizardPlanStep[] | null;
  wizardPlanFoot?: string | null;
};

function IconOpenFolder({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      <path d="M1.5 4.5h4l1.2 1.5H14.5v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1Z" />
      <path d="M1.5 7h13" />
    </svg>
  );
}

function MetricLcd({
  label,
  value,
  accent = false,
}: {
  label: string;
  value: string;
  /** m01: set values use green LCD accent. */
  accent?: boolean;
}) {
  const empty = value === "—" || value === "…";
  return (
    <div
      className={clsx(
        "mat-lcd home-project-metric",
        accent && !empty && "is-accent",
      )}
    >
      <span className="home-project-metric-label">{label}</span>
      <span className="home-project-metric-value" title={empty ? undefined : value}>
        {value}
      </span>
    </div>
  );
}

/** m01 LCD: short ids (`isl-v1`), never absolute paths (trained model ids). */
export function shortHomeModelLabel(name: string | null | undefined): string | null {
  if (!name) return null;
  let trimmed = name.trim();
  if (!trimmed) return null;
  // Sidecar trained models use absolute path as `id` / sometimes as settings.model.
  if (trimmed.includes("/") || trimmed.includes("\\")) {
    const parts = trimmed.split(/[/\\]/).filter(Boolean);
    trimmed = parts[parts.length - 1] ?? trimmed;
  }
  const short = trimmed.replace(/^orcai-/i, "");
  return short || null;
}

export function HomeProjectCard({
  projectName,
  projectPath,
  projectId = null,
  recordings,
  annotations,
  predicted,
  activeModelLabel,
  tableSyncStatus,
  loading = false,
  engineReady = true,
  onChangeProject,
  onSwitchProject,
  wizardPlanSteps = null,
  wizardPlanFoot = null,
}: Props) {
  const { t } = useTranslation();
  const { notifyHeaderError } = useSaveNotice();
  const cardRef = useRef<HTMLElement>(null);
  const hasProject = Boolean(projectName && projectPath);
  const showWizardPlan =
    hasProject && Array.isArray(wizardPlanSteps) && wizardPlanSteps.length > 0;
  const monitorAvailable = isTrainMonitorEntryEnabled({
    phase: null,
    steps: wizardPlanSteps,
  });
  const monitorLive = isTrainMonitorLive({
    phase: null,
    steps: wizardPlanSteps,
  });
  const dash = "—";
  const fmt = (n: number | null) =>
    loading && n == null ? "…" : n == null ? dash : String(n);
  const changeDisabled = !engineReady;
  const changeTitle = changeDisabled
    ? t("projects.studio.actions.needsEngine")
    : undefined;

  /*
   * Phase-align Monitor jewel + running step LED once when the plan rail
   * appears. Do NOT retie delay to wizardPlanSteps / poll ticks — changing
   * ``animation-delay`` restarts both CSS pulses and looks like a stutter.
   */
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    if (!showWizardPlan) {
      el.style.removeProperty("--home-wizard-pulse-delay");
      return;
    }
    el.style.setProperty(
      "--home-wizard-pulse-delay",
      `${-(Date.now() % HOME_WIZARD_PULSE_MS)}ms`,
    );
  }, [showWizardPlan]);

  const openMonitor = () => {
    if (!monitorAvailable) return;
    void openOrFocusTrainMonitorWindow({
      projectId: projectId ?? undefined,
    }).catch(() => {
      notifyHeaderError(t("home.monitorOpenFailed"));
    });
  };

  const tableSyncKey =
    tableSyncStatus === "current"
      ? "home.projectTableCurrent"
      : tableSyncStatus === "stale"
        ? "home.projectTableStale"
        : tableSyncStatus === "missing"
          ? "home.projectTableMissing"
          : null;
  const tableSyncHintKey =
    tableSyncStatus === "current"
      ? "home.projectTableCurrentHint"
      : tableSyncStatus === "stale"
        ? "home.projectTableStaleHint"
        : tableSyncStatus === "missing"
          ? "home.projectTableMissingHint"
          : null;

  return (
    <section
      ref={cardRef}
      className={clsx(
        "mat-card home-project-card flex flex-col p-4",
        showWizardPlan && "has-wizard-plan",
        monitorLive && "is-monitor-live",
      )}
    >
      <div className="home-project-card-head">
        <h2 className="home-card-eyebrow">{t("home.projectCardTitle")}</h2>
      </div>
      {showWizardPlan ? (
        <div className="predict-tabs-m03 home-project-monitor-wrap">
          <button
            type="button"
            className="predict-tab home-project-monitor-btn"
            disabled={!monitorAvailable}
            title={
              !monitorAvailable
                ? t("pipeline.monitorIdleHint")
                : monitorLive
                  ? t("pipeline.monitorLiveHint")
                  : undefined
            }
            onClick={openMonitor}
          >
            <RuntimeReadyLamp
              state={monitorLive ? "running" : "off"}
              className="pp-monitor-lamp"
              aria-label={
                monitorLive
                  ? t("pipeline.monitorLiveHint")
                  : t("pipeline.monitorLampOff")
              }
            />
            {t("pipeline.monitor")}
          </button>
        </div>
      ) : null}

      {hasProject ? (
        <>
          <p
            className="home-project-name mt-2 truncate"
            title={projectName!}
          >
            {projectName}
          </p>
          <p
            className="home-project-path mt-0.5 truncate"
            title={projectPath!}
          >
            {projectPath}
          </p>
          {/* KPI LCD row only when no active wizard plan — plan rail replaces it. */}
          {!showWizardPlan ? (
            <div className="home-project-metrics mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {/* m01: all four LCD values green when set. */}
              <MetricLcd label={t("home.projectMetricRecordings")} value={fmt(recordings)} accent />
              <MetricLcd
                label={t("home.projectMetricAnnotations")}
                value={fmt(annotations)}
                accent
              />
              <MetricLcd
                label={t("home.projectMetricPredicted")}
                value={fmt(predicted)}
                accent
              />
              <MetricLcd
                label={t("home.projectMetricModel")}
                value={
                  loading && !activeModelLabel
                    ? "…"
                    : shortHomeModelLabel(activeModelLabel) ?? dash
                }
                accent
              />
            </div>
          ) : (
            <HomeWizardPlanRail
              steps={wizardPlanSteps!}
              foot={wizardPlanFoot}
              className="mt-3"
            />
          )}
        </>
      ) : (
        <p className="mt-3 text-sm text-foreground-muted">{t("home.projectEmpty")}</p>
      )}

      <div className="home-project-footer mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex flex-wrap gap-2">
          {hasProject ? (
            <button
              type="button"
              className="mat-btn inline-flex items-center gap-1.5 text-sm"
              onClick={() => void revealInFileManager(projectPath!)}
            >
              <IconOpenFolder />
              {t("home.projectOpenFolder")}
            </button>
          ) : null}
          <button
            type="button"
            className="mat-btn text-sm disabled:cursor-not-allowed disabled:opacity-50"
            disabled={changeDisabled}
            title={changeTitle}
            onClick={hasProject ? (onSwitchProject ?? onChangeProject) : onChangeProject}
          >
            {hasProject ? t("home.projectChange") : t("home.openProject")}
          </button>
        </div>
        {tableSyncKey && tableSyncHintKey ? (
          <p
            className={clsx(
              "home-project-table-status ml-auto inline-flex max-w-full items-center gap-1.5 text-[11px]",
              tableSyncStatus === "current" && "is-current",
              tableSyncStatus === "stale" && "is-stale",
              tableSyncStatus === "missing" && "is-missing",
            )}
            title={t(tableSyncHintKey)}
          >
            <span className="home-project-table-status-dot shrink-0" aria-hidden />
            <span className="truncate">{t(tableSyncKey)}</span>
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function HomeReadinessPanel({
  summary,
  projectName,
  loading = false,
}: {
  summary: ProjectSummary | null;
  projectName: string | null;
  loading?: boolean;
}) {
  const { t } = useTranslation();
  const nextHint = summary ? formatNextActionsHint(summary.next_actions, t) : null;

  return (
    <section className="mat-card home-readiness-panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-sm font-medium text-foreground">
          {projectName
            ? t("home.readinessTitleNamed", { name: projectName })
            : t("home.readinessTitle")}
        </h2>
        {summary ? (
          <span className="home-readiness-focus-badge">
            {t("home.readinessFocusLabel", {
              focus: readinessFocusLabel(summary.focus, t),
            })}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-foreground-muted">{t("home.readinessHint")}</p>

      {!summary && !loading ? (
        <p className="mt-3 text-sm text-foreground-muted">{t("home.readinessNeedProject")}</p>
      ) : (
        <ul className="home-readiness-list mt-3 space-y-2.5">
          {READINESS_ITEMS.map((key) => {
            const state = summary?.readiness[key];
            const detail =
              summary && !loading
                ? readinessLineDetail(summary, key as ReadinessItemKey, t)
                : null;
            return (
              <li
                key={key}
                className={clsx(
                  "home-readiness-item flex items-center justify-between gap-3 text-xs",
                  loading && !state ? "opacity-60" : readinessDotClass(state),
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={clsx(
                      "readiness-row-dot shrink-0",
                      readinessDotClass(state),
                    )}
                    aria-hidden
                  />
                  <span>{t(`home.readiness.${key}`)}</span>
                </span>
                <span className="truncate text-right font-mono">
                  {loading && !detail ? "…" : (detail ?? "—")}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {nextHint ? (
        <p className="mt-3 text-xs text-foreground-muted">{nextHint}</p>
      ) : null}
    </section>
  );
}
