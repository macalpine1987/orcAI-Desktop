import clsx from "clsx";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PROJECTS_TABS, type ProjectsTabId } from "../../lib/projectsStudio";

/** Recordings and annotations already have counts in the project header metrics. */
const TABS_WITHOUT_COUNT = new Set<ProjectsTabId>([
  "recordings",
  "annotations",
  "artifacts",
]);

type Props = {
  active: ProjectsTabId;
  counts: Partial<Record<ProjectsTabId, number | null>>;
  onChange: (tab: ProjectsTabId) => void;
  /** Visible tabs; defaults to all four (m02). Field focus passes a subset. */
  tabs?: readonly ProjectsTabId[];
  /** Tab that hosts the primary next-step CTA — soft orange hint when not active. */
  guidedTab?: ProjectsTabId | null;
  /** Controls on this row, after the section capsule and before the trailing action. */
  tools?: ReactNode;
  /** Icon at the end of the section capsule, after the last tab. */
  capsuleEnd?: ReactNode;
  /** Right-aligned actions on the same row as the tab pills (e.g. training wizard). */
  trailing?: ReactNode;
  /** Actions on the next line, in the same columns as the trailing slot. */
  under?: ReactNode;
};

/** m02 section capsule. Counters only where the header does not already show them. */
export function ProjectTabs({
  active,
  counts,
  onChange,
  tabs = PROJECTS_TABS,
  guidedTab = null,
  tools = null,
  capsuleEnd = null,
  trailing = null,
  under = null,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="ps-tabs-row">
      <div className="ps-tabs predict-tabs-m03">
        <div className="ps-tabs-list" role="tablist" aria-label={t("projects.studio.tabs.aria")}>
        {tabs.map((tab) => {
          const count = TABS_WITHOUT_COUNT.has(tab) ? undefined : counts[tab];
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`projects-tab-${tab}`}
              aria-selected={active === tab}
              aria-controls={`projects-panel-${tab}`}
              className={clsx("predict-tab", guidedTab === tab && "is-guided")}
              onClick={() => onChange(tab)}
            >
              {t(`projects.studio.tabs.${tab}`)}
              {count !== undefined ? (
                <span className="predict-tab-badge">{count == null ? "…" : count}</span>
              ) : null}
            </button>
          );
        })}
        </div>
        {capsuleEnd}
      </div>
      {tools}
      {trailing ? <div className="ps-tabs-trailing">{trailing}</div> : null}
      {under ? <div className="ps-tabs-under">{under}</div> : null}
    </div>
  );
}
