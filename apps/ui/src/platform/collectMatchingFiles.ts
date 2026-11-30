import { isTauri } from "./tauri";

/** Result of expanding a drop/dialog selection that may include folders. */
export type CollectMatchingFilesResult = {
  /** Absolute paths of files whose extension matched (including inside folders). */
  files: string[];
  /** Input paths that were real directories (walked). */
  dirs: string[];
  /** Input paths that were plain files (not walked as directories). */
  topLevelFiles: string[];
};

function emptyResult(paths: readonly string[]): CollectMatchingFilesResult {
  const topLevelFiles = paths.map((p) => p.trim()).filter(Boolean);
  return { files: [...topLevelFiles], dirs: [], topLevelFiles };
}

/**
 * Expand folders into matching files via the host shell.
 * Outside Tauri, paths are returned unchanged (browser cannot walk directories).
 */
export async function collectMatchingFiles(
  paths: readonly string[],
  extensions: readonly string[],
): Promise<CollectMatchingFilesResult> {
  const cleaned = paths.map((p) => p.trim()).filter(Boolean);
  if (cleaned.length === 0) {
    return { files: [], dirs: [], topLevelFiles: [] };
  }
  if (!isTauri()) {
    return emptyResult(cleaned);
  }
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const result = await invoke<CollectMatchingFilesResult>(
      "shell_collect_matching_files",
      {
        paths: cleaned,
        extensions: [...extensions],
      },
    );
    return {
      files: result?.files ?? [],
      dirs: result?.dirs ?? [],
      topLevelFiles: result?.topLevelFiles ?? [],
    };
  } catch {
    // Fall back to treating the selection as a flat file list.
    return emptyResult(cleaned);
  }
}
