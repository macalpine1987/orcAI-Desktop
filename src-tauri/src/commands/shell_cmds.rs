//! Tauri commands: open URL, reveal, ensure paths, factory wipe helpers.

use std::path::{Path, PathBuf};

use tauri::Manager;

#[tauri::command]
pub fn shell_open_url(url: String) -> Result<(), String> {
    let parsed = url::Url::parse(&url).map_err(|e| e.to_string())?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("only http(s) URLs are allowed".into());
    }
    let href = parsed.as_str().to_string();

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&href)
            .status()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &href])
            .status()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open")
            .arg(&href)
            .status()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        let _ = href;
        Err("opening URLs is not supported on this platform".into())
    }
}

/// Arguments for macOS `open`. A directory opens itself. A file is selected in its folder (`-R`).
/// One argument per path, so spaces stay inside that argument and are not passed through a shell.
#[cfg(target_os = "macos")]
pub(crate) fn macos_reveal_open_args(path: &Path) -> Vec<std::ffi::OsString> {
    if path.is_dir() {
        vec![path.as_os_str().to_os_string()]
    } else {
        vec![std::ffi::OsString::from("-R"), path.as_os_str().to_os_string()]
    }
}

/// Reveal a file in Finder (macOS), Explorer (Windows), or the parent folder (Linux).
#[tauri::command]
pub fn shell_reveal_in_finder(path: String) -> Result<(), String> {
    let path = PathBuf::from(path);
    if !path.exists() {
        return Err(format!("path not found: {}", path.display()));
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(macos_reveal_open_args(&path))
            .status()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .args(["/select,", &path.to_string_lossy()])
            .status()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "linux")]
    {
        let parent: &Path = path.parent().ok_or_else(|| "path has no parent".to_string())?;
        std::process::Command::new("xdg-open")
            .arg(parent)
            .status()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
    {
        let _ = path;
        Err("reveal in file manager is not supported on this platform".into())
    }
}

#[tauri::command]
pub fn shell_ensure_dir(path: String) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("empty path".into());
    }
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())
}

pub fn orcai_user_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .home_dir()
        .map(|home| home.join(".orcai-desktop"))
        .map_err(|e| e.to_string())
}

/// Delete `~/.orcai-desktop/spec-cache` (tile cache). Safe when sidecar is stopped.
#[tauri::command]
pub fn shell_clear_orcai_spec_cache(app: tauri::AppHandle) -> Result<(), String> {
    let root = orcai_user_data_dir(&app)?.join("spec-cache");
    remove_path_if_exists(&root)
}

/// Delete Desktop SQLite (`app.db` + WAL). Call only after sidecar is stopped.
#[tauri::command]
pub fn shell_reset_orcai_desktop_db(app: tauri::AppHandle) -> Result<(), String> {
    let dir = orcai_user_data_dir(&app)?;
    let db = dir.join("app.db");
    if db.is_file() {
        if let Ok(output) = std::process::Command::new("sqlite3")
            .args([db.to_string_lossy().as_ref(), "SELECT path FROM projects;"])
            .output()
        {
            for line in String::from_utf8_lossy(&output.stdout).lines() {
                let project = std::path::PathBuf::from(line.trim());
                if project.as_os_str().is_empty() {
                    continue;
                }
                let root = project.join(".orcai-desktop");
                for name in ["project.db", "project.db-wal", "project.db-shm"] {
                    let _ = remove_path_if_exists(&root.join(name));
                }
            }
        }
    }
    for name in ["app.db", "app.db-wal", "app.db-shm"] {
        remove_path_if_exists(&dir.join(name))?;
    }
    Ok(())
}

/// Delete the whole `~/.orcai-desktop` tree (DB + all caches). After sidecar stop.
#[tauri::command]
pub fn shell_wipe_orcai_desktop_dir(app: tauri::AppHandle) -> Result<(), String> {
    remove_path_if_exists(&orcai_user_data_dir(&app)?)
}

/// Delete `preferences.json` (Tauri Store). In-memory defaults apply until the user saves.
#[tauri::command]
pub fn shell_delete_preferences_store(app: tauri::AppHandle) -> Result<(), String> {
    let names = ["preferences.json", "preferences.json.bak"];
    for dir in [
        app.path().app_config_dir().ok(),
        app.path().app_data_dir().ok(),
        app.path().app_local_data_dir().ok(),
    ]
    .into_iter()
    .flatten()
    {
        for name in names {
            remove_path_if_exists(&dir.join(name))?;
        }
    }
    Ok(())
}

/// Delete `sidecar.log` in the app log directory (do not recreate).
#[tauri::command]
pub fn shell_truncate_sidecar_log(app: tauri::AppHandle) -> Result<(), String> {
    let dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
    remove_path_if_exists(&dir.join("sidecar.log"))
}

pub fn remove_path_if_exists(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    if path.is_dir() {
        std::fs::remove_dir_all(path).map_err(|e| e.to_string())
    } else {
        std::fs::remove_file(path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn shell_write_text_file(path: String, contents: String) -> Result<(), String> {
    let dest = PathBuf::from(&path);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    std::fs::write(dest, contents).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn shell_ensure_file(path: String) -> Result<(), String> {
    if path.trim().is_empty() {
        return Err("empty path".into());
    }
    let dest = PathBuf::from(&path);
    if dest.exists() {
        return Ok(());
    }
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }
    std::fs::write(dest, b"").map_err(|e| e.to_string())
}

/// Result of expanding a drag-drop / dialog selection that may include folders.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CollectMatchingFilesResult {
    /// Absolute paths of files whose extension matched (files inside folders included).
    pub files: Vec<String>,
    /// Input paths that were real directories (walked).
    pub dirs: Vec<String>,
    /// Input paths that were plain files (not walked as directories).
    pub top_level_files: Vec<String>,
}

const COLLECT_MAX_DEPTH: usize = 12;
const COLLECT_MAX_FILES: usize = 10_000;

fn normalize_extension(raw: &str) -> String {
    raw.trim()
        .trim_start_matches('.')
        .to_ascii_lowercase()
}

fn path_extension_lower(path: &Path) -> Option<String> {
    path.extension()
        .map(|ext| ext.to_string_lossy().to_ascii_lowercase())
}

fn is_skipped_dir_name(name: &std::ffi::OsStr) -> bool {
    let s = name.to_string_lossy();
    if s.is_empty() {
        return true;
    }
    if s == "__MACOSX" {
        return true;
    }
    if s.starts_with('.') {
        return true;
    }
    // macOS bundles — do not recurse into .app packages.
    if s.ends_with(".app") {
        return true;
    }
    false
}

fn is_walkable_directory(path: &Path) -> bool {
    if !path.is_dir() {
        return false;
    }
    if let Some(name) = path.file_name() {
        if is_skipped_dir_name(name) {
            return false;
        }
    }
    // Symlink directories: skip to avoid cycles / unexpected trees.
    if let Ok(meta) = std::fs::symlink_metadata(path) {
        if meta.file_type().is_symlink() {
            return false;
        }
    }
    true
}

fn push_unique(out: &mut Vec<String>, seen: &mut std::collections::HashSet<String>, path: &Path) {
    let text = path.to_string_lossy().to_string();
    if text.is_empty() {
        return;
    }
    let key = text.replace('\\', "/").to_ascii_lowercase();
    if seen.contains(&key) {
        return;
    }
    seen.insert(key);
    out.push(text);
}

fn walk_matching_files(
    root: &Path,
    extensions: &std::collections::HashSet<String>,
    out: &mut Vec<String>,
    seen: &mut std::collections::HashSet<String>,
    depth: usize,
) {
    if out.len() >= COLLECT_MAX_FILES || depth > COLLECT_MAX_DEPTH {
        return;
    }
    let entries = match std::fs::read_dir(root) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        if out.len() >= COLLECT_MAX_FILES {
            return;
        }
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue;
        }
        if file_type.is_dir() {
            if let Some(name) = path.file_name() {
                if is_skipped_dir_name(name) {
                    continue;
                }
            }
            walk_matching_files(&path, extensions, out, seen, depth + 1);
            continue;
        }
        if !file_type.is_file() {
            continue;
        }
        let Some(ext) = path_extension_lower(&path) else {
            continue;
        };
        if extensions.contains(&ext) {
            push_unique(out, seen, &path);
        }
    }
}

/// Expand dropped/selected paths: keep matching files, recurse into folders.
///
/// `extensions` are case-insensitive and may include a leading dot (`wav` / `.wav`).
pub fn collect_matching_files(
    paths: &[String],
    extensions: &[String],
) -> CollectMatchingFilesResult {
    let ext_set: std::collections::HashSet<String> = extensions
        .iter()
        .map(|e| normalize_extension(e))
        .filter(|e| !e.is_empty())
        .collect();

    let mut files: Vec<String> = Vec::new();
    let mut dirs: Vec<String> = Vec::new();
    let mut top_level_files: Vec<String> = Vec::new();
    let mut seen_files = std::collections::HashSet::new();
    let mut seen_dirs = std::collections::HashSet::new();
    let mut seen_top = std::collections::HashSet::new();

    if ext_set.is_empty() {
        return CollectMatchingFilesResult {
            files,
            dirs,
            top_level_files,
        };
    }

    for raw in paths {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let path = PathBuf::from(trimmed);
        if is_walkable_directory(&path) {
            push_unique(&mut dirs, &mut seen_dirs, &path);
            walk_matching_files(&path, &ext_set, &mut files, &mut seen_files, 0);
            continue;
        }
        if path.is_file() {
            push_unique(&mut top_level_files, &mut seen_top, &path);
            if let Some(ext) = path_extension_lower(&path) {
                if ext_set.contains(&ext) {
                    push_unique(&mut files, &mut seen_files, &path);
                }
            }
        }
    }

    files.sort_by(|a, b| {
        let an = Path::new(a)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| a.clone());
        let bn = Path::new(b)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| b.clone());
        an.to_ascii_lowercase()
            .cmp(&bn.to_ascii_lowercase())
            .then_with(|| an.cmp(&bn))
    });

    CollectMatchingFilesResult {
        files,
        dirs,
        top_level_files,
    }
}

#[tauri::command]
pub fn shell_collect_matching_files(
    paths: Vec<String>,
    extensions: Vec<String>,
) -> Result<CollectMatchingFilesResult, String> {
    Ok(collect_matching_files(&paths, &extensions))
}

#[cfg(test)]
mod collect_matching_files_tests {
    use super::collect_matching_files;
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn scratch(name: &str) -> PathBuf {
        let tick = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock")
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("orcai-collect-{name}-{tick}"));
        fs::create_dir_all(&dir).expect("scratch dir");
        dir
    }

    #[test]
    fn walks_folders_and_keeps_extension_filter() {
        let dir = scratch("import-mix");
        fs::write(dir.join("keep.wav"), b"a").expect("wav");
        fs::write(dir.join("skip.mp3"), b"b").expect("mp3");
        let nested = dir.join("nested");
        fs::create_dir_all(&nested).expect("nested");
        fs::write(nested.join("deep.WAV"), b"c").expect("deep wav");
        fs::write(nested.join("notes.txt"), b"d").expect("txt");

        let result = collect_matching_files(
            &[dir.to_string_lossy().to_string()],
            &["wav".into()],
        );
        assert_eq!(result.dirs.len(), 1);
        assert!(result.top_level_files.is_empty());
        let names: Vec<_> = result
            .files
            .iter()
            .map(|p| {
                Path::new(p)
                    .file_name()
                    .unwrap()
                    .to_string_lossy()
                    .to_string()
            })
            .collect();
        assert_eq!(names, vec!["deep.WAV".to_string(), "keep.wav".to_string()]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn empty_folder_reports_dir_without_files() {
        let dir = scratch("empty-audio");
        fs::write(dir.join("readme.md"), b"x").expect("md");
        let result = collect_matching_files(
            &[dir.to_string_lossy().to_string()],
            &[".wav".into()],
        );
        assert_eq!(result.dirs.len(), 1);
        assert!(result.files.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}
