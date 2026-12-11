import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";

const running = vi.hoisted(() => ({ value: false }));

vi.mock("../api/sidecarControl", () => ({
  isTauriRuntime: () => false,
  invokeSidecarIsRunning: async () => running.value,
  invokeSidecarGetPort: async () => 18741,
  invokeSidecarStart: async () => undefined,
  invokeSidecarStop: async () => undefined,
  invokeSidecarEngineStart: async () => undefined,
}));

vi.mock("../api/engineControl", () => ({
  stopEngine: async () => undefined,
}));

vi.mock("../preferences/PreferencesContext", () => ({
  usePreferences: () => ({
    computeDevice: "cpu",
    runtimeAutostart: false,
    ready: true,
    spectrogramCacheDir: "",
    jobLogsDir: "",
    persistJobLogs: false,
  }),
}));

import { SidecarProvider, useSidecarStatus } from "./SidecarContext";

function Probe() {
  const status = useSidecarStatus();
  return (
    <div>
      <output data-phase>{status.sidecarPhase}</output>
      <output data-engine>{status.enginePhase}</output>
      <output data-ready>{status.engineReady ? "yes" : "no"}</output>
      <button type="button" onClick={() => void status.startAll()}>
        start
      </button>
      <button type="button" onClick={() => void status.stopAll()}>
        stop
      </button>
    </div>
  );
}

describe("SidecarProvider", () => {
  beforeEach(() => {
    running.value = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const href = String(url);
        if (href.endsWith("/health")) {
          return {
            ok: true,
            json: async () => ({
              status: "ok",
              orcai: "yes",
              engine: "ready",
              engine_stage: "ready",
              engine_progress: 1,
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            platform: "darwin",
            python: "3.11.14",
            multi_gpu_hpsearch: false,
            orcai_installed: true,
            orcai_version: "3.0.5",
            builtin_models: [],
          }),
        };
      }),
    );
  });

  it("starts the engine from a live sidecar and then stops it", async () => {
    const view = renderWithProviders(
      <SidecarProvider>
        <Probe />
      </SidecarProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    running.value = true;
    const start = view.container.querySelector("button")!;
    await act(async () => {
      start.click();
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.querySelector("[data-ready]")?.textContent).toBe("yes");
    const stop = view.container.querySelectorAll("button")[1]!;
    await act(async () => {
      stop.click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-phase]")?.textContent).not.toBe("");
    view.unmount();
  });
});
