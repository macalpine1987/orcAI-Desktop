import type { TFunction } from "i18next";
import { ProjectNameTakenError, registerProject } from "../api/projects";
import { pickDirectory } from "../platform/dialog";
import { isTauri } from "../platform/tauri";
import { applyActiveProject } from "../workspace/project";
import { formatProjectError } from "./projectErrors";
import { projectNameConflictMessage } from "./projectName";

/**
 * Home «Сменить проект»: OS folder picker, then register that folder and make it active.
 * Returns an error string, or null when the user cancels or the project is now active.
 */
export async function switchHomeProjectFolder(t: TFunction): Promise<string | null> {
  if (!isTauri()) return t("projects.desktopRequired");
  const dir = await pickDirectory(t("projects.pickFolderTitle"));
  if (!dir) return null;
  try {
    const project = await registerProject(dir);
    applyActiveProject(project);
    return null;
  } catch (err) {
    if (err instanceof ProjectNameTakenError) {
      const folderLabel = dir.split(/[/\\]/).filter(Boolean).pop() ?? dir;
      return projectNameConflictMessage(t, folderLabel, err.conflicts);
    }
    return formatProjectError(err, t);
  }
}
