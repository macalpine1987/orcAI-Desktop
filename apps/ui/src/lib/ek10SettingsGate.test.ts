import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const uiSrc = join(here, "..");
const repo = join(here, "../../../..");

function read(rel: string): string {
  return readFileSync(join(uiSrc, rel), "utf8");
}

describe("T-13 settings integration gate · / m17 / m31", () => {
  it("1. Runtime tab is two-column Engine + Paths (m17/m31)", () => {
    const page = read("pages/SettingsPage.tsx");
    expect(page).toContain("SettingsRuntimePanel");
    expect(page).not.toContain("SettingsPathsPanel");
    expect(page).not.toContain('id: "paths"');
    expect(page).toContain('useState<SettingsTab>("runtime")');
    expect(page).not.toContain('id: "about"');
    expect(page).not.toContain("SettingsAboutPanel");

    const panel = read("pages/settings/SettingsRuntimePanel.tsx");
    expect(panel).toContain("settings-runtime-grid");
    expect(panel).toContain("SettingsPathsPanel");
    expect(panel).toContain("settings.runtimeAutostart");
    expect(panel).not.toContain("settings.largeWavOptimize");
    expect(panel).toContain("settings.showSpectrogram");
    expect(panel).toContain("settings.analysisDisplayTitle");
    expect(panel).toContain("settings-studio-inset");
    const css = read("styles/settings-interface.css");
    expect(css).toMatch(
      /\.settings-studio-inset\s*\{[^}]*padding:\s*0\.55rem 0 0\.35rem/s,
    );
    expect(css).toMatch(
      /\.settings-studio-inset \.settings-interface-row\s*\{[^}]*margin-right:\s*-1px/s,
    );
    expect(css).toMatch(
      /\.settings-studio-inset \.settings-interface-row-label\s*\{[^}]*padding-left:\s*0\.75rem/s,
    );
    expect(panel).not.toContain("largeWavOptimize");
    expect(panel).not.toContain("settings.sidecarPort");
    expect(panel).not.toContain("settings.closeWindow");
    expect(panel).not.toContain("closeWindowHide");
    expect(panel).not.toContain("settings.parallelJobs");
    expect(panel).not.toContain("settings.logVerbosity");
    expect(panel).not.toContain("settings.persistJobLogs");
    expect(panel).not.toContain("settings.jobExportEncoding");
    expect(panel).toContain("settings.compute");
    expect(panel).not.toContain("disabled={!showSpectrogram}");
    expect(panel).not.toContain("settings.computeNote");
    expect(panel).not.toContain("formatAcceleratorDetail");
    expect(panel).not.toContain("runtimeEngineFooter");
    expect(panel).not.toContain("setHideOnClose");
  });

  it("2. Paths card: projects + data + sidecar log; cache clear and factory reset", () => {
    const panel = read("pages/settings/SettingsPathsPanel.tsx");
    expect(panel).toContain("wipeOrcaiDesktopDir");
    expect(panel).toContain("clearDesktopWebStorage");
    expect(panel).toContain("pickDirectory");
    expect(panel).toContain("factoryResetDesktop");
    expect(panel).toContain("openAppFolder");
    expect(panel).toContain("openAppFile");
    expect(panel).toContain("defaultProjectsRoot");
    expect(panel).toContain("desktopDataDir");
    expect(panel).toContain("sidecarLogPath");
    expect(panel).toContain("settings.pathProjects");
    expect(panel).toContain("settings.pathData");
    expect(panel).toContain("settings.pathSidecarLog");
    expect(panel).toContain("settings.pathClearCache");
    expect(panel).toContain("settings.pathFactoryReset");
    expect(panel).toContain("factoryResetDesktop");
    expect(panel).toContain("clearSpectrogramCache");
    expect(panel).toContain("notifySaved");
    expect(panel).toContain("settings.pathClearCacheDone");
    expect(panel).not.toContain("settings.pathModels");
    expect(panel).not.toContain("PROJECT_MODELS_SEGMENT");
    expect(panel).not.toContain("PROJECT_SPECTROGRAMS_SEGMENT");
    expect(panel).not.toContain('"/models"');
    expect(panel).not.toContain("joinFsPath(");
    const css = read("styles/settings-interface.css");
    expect(css).toMatch(
      /\.settings-paths-card \.settings-path-btn\s*\{[^}]*border-radius:\s*999px/,
    );
    expect(css).toMatch(
      /\.settings-paths-card \.settings-path-btn\.settings-path-btn-danger\s*\{[^}]*#fecaca/,
    );

    const fsPaths = read("platform/fsPaths.ts");
    expect(fsPaths).toContain('@tauri-apps/api/path');
    expect(fsPaths).toContain("joinAppPath");
    expect(fsPaths).toContain("homeDir()");
    expect(fsPaths).not.toContain('join(await documentDir(), "orcai")');
    expect(fsPaths).toContain("shell_ensure_dir");
    expect(fsPaths).toContain("shell_ensure_file");

    const rs = [
      readFileSync(join(repo, "src-tauri/src/lib.rs"), "utf8"),
      readFileSync(join(repo, "src-tauri/src/commands/shell_cmds.rs"), "utf8"),
    ].join("\n");
    expect(rs).toContain("shell_clear_orcai_spec_cache");
    expect(rs).toContain("shell_reset_orcai_desktop_db");
    expect(rs).toContain("shell_wipe_orcai_desktop_dir");
    expect(rs).toContain("shell_delete_preferences_store");
    expect(rs).toContain("shell_truncate_sidecar_log");
    expect(rs).toContain("shell_ensure_file");

    const reset = read("platform/desktopReset.ts");
    expect(reset).toContain("wipeOrcaiDesktopDir");
    expect(reset).toContain("deletePreferencesStoreFile");
    expect(reset).toContain("clearDesktopWebStorage");

    const prefs = read("preferences/preferencesStore.ts");
    expect(prefs).toContain("erasePreferencesStore");
    expect(prefs).toContain("shell_delete_preferences_store");

    const storage = read("preferences/storage.ts");
    expect(storage).toContain('DEFAULT_THEME: Theme = "dark"');
    expect(storage).toContain("resolveTheme");

    const ctx = [
      read("preferences/PreferencesContext.tsx"),
      read("preferences/usePreferencesControllers.ts"),
    ].join("\n");
    expect(ctx).toContain("DEFAULT_THEME");
    expect(ctx).toContain("windowSetFullscreen(false)");
    expect(ctx).toContain("dataset.theme = theme");

    const acl = readFileSync(
      join(repo, "src-tauri/permissions/allow-window-chrome.toml"),
      "utf8",
    );
    expect(acl).toContain("window_set_fullscreen");
    expect(acl).toContain("ui_set_scale");
    const caps = readFileSync(
      join(repo, "src-tauri/capabilities/default.json"),
      "utf8",
    );
    expect(caps).toContain("allow-window-chrome");
  });

  it("3. Preferences v10 persist integration fields and inject -v into jobs", () => {
    const storage = read("preferences/storage.ts");
    expect(storage).toContain("PREFERENCES_VERSION = 12");
    for (const field of [
      "logVerbosity",
      "persistJobLogs",
      "projectsRoot",
      "spectrogramCacheDir",
      "jobLogsDir",
      "showSpectrogram",
    ]) {
      expect(storage, field).toContain(field);
    }
    expect(storage).not.toContain("maxConcurrentJobs");
    expect(storage).not.toContain("jobExportEncoding");
    expect(storage).not.toContain("sidecarPort");

    const jobs = read("api/jobs.ts");
    expect(jobs).toContain("withJobVerbosity");
    expect(jobs).not.toContain("patchJobsQueue");

    const ctx = [
      read("preferences/PreferencesContext.tsx"),
      read("preferences/usePreferencesControllers.ts"),
      read("preferences/preferencesHydration.ts"),
      read("preferences/storage.ts"),
    ].join("\n");
    expect(ctx).toContain("setLiveLogVerbosity");
    expect(ctx).not.toContain("setLiveLargeWavOptimize");
    expect(ctx).toContain("savePredictSettings");
    expect(ctx).toContain("setLogVerbosity");
    expect(ctx).toContain("eraseStoredPreferences");
    expect(ctx).not.toContain("largeWavOptimize");
    expect(ctx).not.toContain("resolveLargeWavOptimize");
    expect(ctx).not.toContain("maxConcurrentJobs");
    expect(ctx).not.toContain("jobExportEncoding");

    const sidecar = read("sidecar/SidecarContext.tsx");
    const processCtrl = read("sidecar/useSidecarProcessControl.ts");
    const life = read("sidecar/useRuntimeLifecycle.ts");
    expect(processCtrl).toContain("port: null");
    expect(processCtrl).not.toContain("sidecarPortForStart");
    expect(sidecar).not.toContain("sidecarPortPref");
    expect(sidecar).not.toContain("patchJobsQueue");
    expect(sidecar).toContain("persistJobLogs");
    // CPU/GPU restart must use host HTTP like startAll (v0.1.22 cold-start fix).
    expect(sidecar).toContain("restartRuntimeForComputeDevice");
    expect(life).toContain("invokeSidecarEngineStart");
    expect(life).toContain("restartRuntimeForComputeDevice");
    expect(life).toMatch(
      /restartRuntimeForComputeDevice[\s\S]*invokeSidecarEngineStart/,
    );

    const runtimePanel = read("pages/settings/SettingsRuntimePanel.tsx");
    const deviceChange = read("lib/computeDeviceChange.ts");
    expect(runtimePanel).toContain("applyComputeDeviceChange");
    expect(runtimePanel).toContain("sidecarPhase");
    // Persist CPU/GPU intent before restart; rollback preference on failure.
    expect(deviceChange).toContain("setComputeDevice(args.device)");
    expect(deviceChange).toContain("setComputeDevice(args.current)");
    expect(deviceChange).toMatch(
      /setComputeDevice\(args\.device\);[\s\S]*restart\(args\.device\)/,
    );
  });

  it("4. Rust sidecar_start accepts optional port + cache/log dirs", () => {
    const lib = [
      readFileSync(join(repo, "src-tauri/src/lib.rs"), "utf8"),
      readFileSync(join(repo, "src-tauri/src/commands/sidecar_cmds.rs"), "utf8"),
      readFileSync(join(repo, "src-tauri/src/commands/shell_cmds.rs"), "utf8"),
    ].join("\n");
    expect(lib).toContain("spec_cache_dir");
    expect(lib).toContain("job_logs_dir");
    expect(lib).toContain("shell_ensure_dir");
    expect(lib).toContain("begin_sidecar_start(state.inner(), port)");
    expect(lib).not.toContain("window_set_hide_on_close");

    const rs = [
      readFileSync(join(repo, "src-tauri/src/sidecar/mod.rs"), "utf8"),
      readFileSync(join(repo, "src-tauri/src/sidecar/launch.rs"), "utf8"),
    ].join("\n");
    expect(rs).toContain("pinned_port");
    expect(rs).toContain("ORCAI_SPEC_CACHE_ROOT");
    expect(rs).toContain("SIDECAR_DEFAULT_PORT");
  });

  it("5. Sidecar queue PATCH updates max_concurrent", () => {
    const jobsRoutes = readFileSync(
      join(repo, "apps/sidecar/src/orcai_desktop_sidecar/routes/jobs.py"),
      "utf8",
    );
    const mediaRoutes = readFileSync(
      join(repo, "apps/sidecar/src/orcai_desktop_sidecar/routes/media.py"),
      "utf8",
    );
    const main = readFileSync(
      join(repo, "apps/sidecar/src/orcai_desktop_sidecar/main.py"),
      "utf8",
    );
    expect(jobsRoutes).toContain('/v1/jobs/queue');
    expect(jobsRoutes).toContain("set_max_concurrent");
    expect(mediaRoutes).toContain('/v1/spectrograms/cache/clear');
    expect(mediaRoutes).toContain("/v1/maintenance/factory-reset");
    expect(main).toContain("include_router(jobs.router)");
    const queue = readFileSync(
      join(repo, "apps/sidecar/src/orcai_desktop_sidecar/job_queue.py"),
      "utf8",
    );
    expect(queue).toContain("def set_max_concurrent");
  });

  it("6. RU/EN locales cover m17 and m31 keys", () => {
    for (const loc of ["ru/ru.json", "en/en.json"]) {
      const raw = readFileSync(join(uiSrc, "../public/locales", loc), "utf8");
      for (const key of [
        '"runtimeAutostart"',
        '"showSpectrogram"',
        '"pathProjects"',
        '"pathData"',
        '"pathSidecarLog"',
        '"pathFactoryReset"',
        '"pathBrowse"',
      ]) {
        expect(raw, `${loc} ${key}`).toContain(key);
      }
    }
  });

  it("7. Settings inner cards use charcoal rim; work frame matches other studios", () => {
    const css = read("styles/settings-interface.css");
    expect(css).toContain("--m16-chrome-border: var(--border)");
    expect(css).toContain("--m16-table-rim-outer: #2a2c2f");
    expect(css).toContain("--st-panel: var(--mat-face)");
    expect(css).toContain("--st-card: #191a1b");
    expect(css).toContain("--st-card-rim: #2a2c2f");
    expect(css).toMatch(
      /\.settings-work-panel\.studio-panel \{[\s\S]*border: 1px solid var\(--m16-chrome-border/,
    );
    expect(css).toMatch(
      /\.settings-studio-card \{[\s\S]*border: 1px solid var\(--st-card-rim/,
    );
    expect(css).toMatch(
      /\.settings-work-panel\.studio-panel \{[\s\S]*background: var\(--st-panel/,
    );
    expect(css).toMatch(
      /\.settings-panel-body:has\(\.settings-runtime-grid\) \{[\s\S]*overflow: auto/,
    );
  });
});
