import { filterAnnotationPaths } from "./annotationDrop";
import {
  formatAnnotationRejectedNotice,
  formatFolderNoAnnotationsNotice,
  formatFolderNoWavNotice,
  formatWavRejectedNotice,
} from "./importFormatNotice";
import { filterWavPaths } from "./wavDrop";
import { collectMatchingFiles } from "../platform/collectMatchingFiles";

type Translate = (key: string, options?: Record<string, unknown>) => string;

export type PreparedImportDrop = {
  /** Paths ready for the existing import pipeline. */
  paths: string[];
  /** Header notice (reject / empty folder). Null when silent. */
  notice: string | null;
};

/**
 * Expand folders from a drop/dialog, keep only WAV, and pick a header notice.
 * Junk inside folders is ignored silently when at least one WAV is found.
 * Top-level non-WAV files still get the existing reject sentence (and import continues).
 */
export async function prepareWavImportDropPaths(
  rawPaths: readonly string[],
  t: Translate,
): Promise<PreparedImportDrop> {
  const expanded = await collectMatchingFiles(rawPaths, ["wav"]);
  const paths = filterWavPaths(expanded.files);
  if (paths.length === 0) {
    if (expanded.dirs.length > 0) {
      return { paths: [], notice: formatFolderNoWavNotice(t, expanded.dirs) };
    }
    const source =
      expanded.topLevelFiles.length > 0 ? expanded.topLevelFiles : rawPaths;
    return {
      paths: [],
      notice: formatWavRejectedNotice(t, source),
    };
  }
  return {
    paths,
    notice: formatWavRejectedNotice(t, expanded.topLevelFiles),
  };
}

/**
 * Expand folders, keep annotation ``.txt`` (not predict/filter exports).
 * Empty folders → folder notice; predict-only exports keep the rename sentence.
 */
export async function prepareAnnotationImportDropPaths(
  rawPaths: readonly string[],
  t: Translate,
): Promise<PreparedImportDrop> {
  const expanded = await collectMatchingFiles(rawPaths, ["txt"]);
  const paths = filterAnnotationPaths(expanded.files);
  if (paths.length === 0) {
    const fromCollected = formatAnnotationRejectedNotice(t, expanded.files);
    if (fromCollected) {
      return { paths: [], notice: fromCollected };
    }
    if (expanded.dirs.length > 0) {
      return {
        paths: [],
        notice: formatFolderNoAnnotationsNotice(t, expanded.dirs),
      };
    }
    const source =
      expanded.topLevelFiles.length > 0 ? expanded.topLevelFiles : rawPaths;
    return {
      paths: [],
      notice:
        formatAnnotationRejectedNotice(t, source) ??
        t("projects.studio.annotations.noneImportable"),
    };
  }
  return {
    paths,
    notice: formatAnnotationRejectedNotice(t, expanded.topLevelFiles),
  };
}
