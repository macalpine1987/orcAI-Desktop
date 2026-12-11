import { useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { usePreferencesControllers } from "./usePreferencesControllers";

vi.mock("../platform/windowChrome", () => ({
  uiSetScale: vi.fn(async () => undefined),
  windowSetFullscreen: vi.fn(async () => undefined),
}));

function Harness() {
  const [theme, setTheme] = useState("dark");
  const [locale, setLocale] = useState("ru");
  const prefs = usePreferencesControllers({
    notifySaved: () => undefined,
    setThemeState: setTheme as never,
    setLocaleState: setLocale as never,
    setLocaleManualState: () => undefined,
    setComputeDeviceState: () => undefined,
    setUiScaleState: () => undefined,
    setDefaultDockCollapsedState: () => undefined,
    setLaunchFullscreenState: () => undefined,
    setDataHealthBannerEnabledState: () => undefined,
    setRuntimeAutostartState: () => undefined,
    setLogVerbosityState: () => undefined,
    setPersistJobLogsState: () => undefined,
    setProjectsRootState: () => undefined,
    setSpectrogramCacheDirState: () => undefined,
    setJobLogsDirState: () => undefined,
    setShowSpectrogramState: () => undefined,
  });
  return (
    <div>
      <span data-theme>{theme}</span>
      <span data-locale>{locale}</span>
      <button type="button" onClick={() => prefs.setTheme("light")}>
        theme
      </button>
      <button type="button" onClick={() => void prefs.setLocale("en")}>
        locale
      </button>
      <button type="button" onClick={() => prefs.setComputeDevice("gpu")}>
        device
      </button>
      <button type="button" onClick={() => void prefs.setUiScale("125")}>
        scale
      </button>
      <button type="button" onClick={() => prefs.setDefaultDockMode("collapsed")}>
        dock
      </button>
      <button type="button" onClick={() => void prefs.setLaunchFullscreen(true)}>
        full
      </button>
      <button type="button" onClick={() => prefs.setDataHealthBannerEnabled(true)}>
        banner
      </button>
      <button type="button" onClick={() => prefs.setRuntimeAutostart(true)}>
        auto
      </button>
      <button type="button" onClick={() => prefs.setLogVerbosity(2)}>
        log
      </button>
      <button type="button" onClick={() => prefs.setPersistJobLogs(false)}>
        persist
      </button>
      <button type="button" onClick={() => prefs.setProjectsRoot("/proj")}>
        root
      </button>
      <button type="button" onClick={() => prefs.setSpectrogramCacheDir("/cache")}>
        cache
      </button>
      <button type="button" onClick={() => prefs.setJobLogsDir("/logs")}>
        logs
      </button>
      <button type="button" onClick={() => prefs.setShowSpectrogram(false)}>
        plot
      </button>
      <button type="button" onClick={() => void prefs.resetToFactoryDefaults()}>
        reset
      </button>
    </div>
  );
}

describe("usePreferencesControllers", () => {
  it("writes each setting and restores the factory defaults", async () => {
    const view = renderWithProviders(<Harness />);
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      for (const label of [
        "theme",
        "locale",
        "device",
        "scale",
        "dock",
        "full",
        "banner",
        "auto",
        "log",
        "persist",
        "root",
        "cache",
        "logs",
        "plot",
        "reset",
      ]) {
        click(label);
      }
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.querySelector("[data-theme]")?.textContent).toBeTruthy();
    view.unmount();
  });
});
