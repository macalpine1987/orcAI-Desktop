import { useTranslation } from "react-i18next";
import { IconFolder, IconPlus, IconProjectsList, IconSwitchProject } from "./ProjectsIcons";

type Props = {
  hasProject: boolean;
  busy: boolean;
  /** When false, «Сменить проект» waits for the orcAI engine. */
  engineReady?: boolean;
  onCreate: () => void;
  onOpenFolder: () => void;
  onSwitchProject: () => void;
  onOpenProjectList: () => void;
};

/** m02 top row: Create · Open project folder · Change project · Project list. */
export function ProjectsActionsBar({
  hasProject,
  busy,
  engineReady = true,
  onCreate,
  onOpenFolder,
  onSwitchProject,
  onOpenProjectList,
}: Props) {
  const { t } = useTranslation();
  const switchDisabled = busy || !engineReady;
  return (
    <div className="ps-actions">
      <button type="button" className="ps-btn ps-btn-primary" onClick={onCreate} disabled={busy}>
        <IconPlus />
        {t("projects.studio.actions.create")}
      </button>
      <button
        type="button"
        className="ps-btn"
        onClick={onOpenFolder}
        disabled={busy || !hasProject}
      >
        <IconFolder />
        {t("projects.studio.actions.openFolder")}
      </button>
      <button
        type="button"
        className="ps-btn"
        onClick={onSwitchProject}
        disabled={switchDisabled}
        title={!engineReady ? t("projects.studio.actions.needsEngine") : undefined}
      >
        <IconSwitchProject />
        {t("projects.studio.actions.switchProject")}
      </button>
      <button
        type="button"
        className="ps-btn"
        onClick={onOpenProjectList}
        disabled={busy}
        title={t("projects.studio.listModal.hint")}
      >
        <IconProjectsList />
        {t("projects.studio.actions.projectList")}
      </button>
      <span className="ps-actions-hint">{t("projects.studio.actions.commandsHint")}</span>
    </div>
  );
}
