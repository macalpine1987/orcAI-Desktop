import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import i18n from "../i18n";
import { PreferencesProvider } from "../preferences/PreferencesContext";
import { renderWithProviders } from "../test/render";

const sidecar = vi.hoisted(() => ({
  online: true,
  engineReady: true,
  sidecarPhase: "running" as const,
  enginePhase: "running" as const,
  gracefulRuntimeRestart: false,
  restartRuntimeForComputeDevice: vi.fn(async () => undefined),
}));

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => sidecar,
}));

vi.mock("../platform/dialog", () => ({
  pickDirectory: vi.fn(async () => "/tmp/orcai-projects"),
  pickFile: vi.fn(async () => null),
}));

vi.mock("../platform/fsPaths", async () => {
  const actual = await vi.importActual<typeof import("../platform/fsPaths")>(
    "../platform/fsPaths",
  );
  return {
    ...actual,
    defaultProjectsRoot: async () => "/Users/demo",
    desktopDataDir: async () => "/Users/demo/Library/Application Support/orcAI Desktop",
    sidecarLogPath: async () => "/tmp/sidecar.log",
  };
});

import { SettingsPage } from "./SettingsPage";

describe("SettingsPage coverage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ru");
  });

  it("switches to the interface tab and changes the scale", async () => {
    const view = renderWithProviders(
      <MemoryRouter>
        <PreferencesProvider>
          <SettingsPage />
        </PreferencesProvider>
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.textContent).toContain("Settings");
    expect(view.container.textContent).toContain("Runtime");
    const iface = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.trim() === "Interface",
    );
    expect(iface).toBeTruthy();
    act(() => iface!.click());
    expect(view.container.textContent).toContain("125");
    const scale = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("125"),
    );
    expect(scale).toBeTruthy();
    act(() => scale!.click());
    view.unmount();
  });
});
