import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const uiSrc = join(here, "..");

function read(rel: string): string {
  return readFileSync(join(uiSrc, rel), "utf8");
}

/** Modal commit rows share ps-btn. Flat accent and solid red pills stay out. */
const MODALS = [
  "components/projects/ProjectDialogs.tsx",
  "pages/JobsPage.tsx",
  "pages/settings/SettingsPathsPanel.tsx",
  "hooks/usePredictOverwriteDialog.tsx",
  "components/PredictAdvancedParamsDialog.tsx",
  "components/PredictProfileSaveAsDialog.tsx",
  "components/ResultsAudacityExportDialog.tsx",
  "components/PredictResultsExportAudacityDialog.tsx",
  "components/ClearedActiveProjectBanner.tsx",
  "trainWizard/TrainWizardHpsModal.tsx",
  "trainWizard/TrainWizardSnippetCalcModal.tsx",
  "trainWizard/TrainWizardParamsJsonModal.tsx",
];

describe("modal dialog actions", () => {
  it("uses studio buttons and keeps cancel before the commit", () => {
    for (const rel of MODALS) {
      const source = read(rel);
      expect(source, rel).not.toContain("bg-red-600");
      expect(source, rel).not.toContain("bg-accent");
      expect(source, rel).not.toContain("predict-results-export-btn");
      expect(source, rel).toContain("ps-btn");
      if (!rel.startsWith("pages/settings/")) {
        expect(source, rel).not.toContain('className="settings-path-btn"');
      }
    }

    const deleteProject = read("components/projects/ProjectDialogs.tsx");
    expect(deleteProject).toMatch(
      /modal-dialog-actions[\s\S]*projects\.wizard\.cancel[\s\S]*projects\.wizard\.removeFromList[\s\S]*ps-btn ps-btn-danger[\s\S]*projects\.wizard\.deleteFolder/,
    );
    expect(read("pages/JobsPage.tsx")).toMatch(
      /modal-dialog-actions[\s\S]*jobs\.clearConfirmCancel[\s\S]*ps-btn ps-btn-danger/,
    );
    expect(read("pages/settings/SettingsPathsPanel.tsx")).toMatch(
      /modal-dialog-actions[\s\S]*pathFactoryResetCancel[\s\S]*ps-btn ps-btn-danger/,
    );
    expect(read("styles/instrument.css")).toContain(".modal-dialog-actions");
    expect(read("styles/instrument.css")).toContain("justify-content: flex-end");
  });
});
