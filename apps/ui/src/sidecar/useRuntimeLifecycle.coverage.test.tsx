import { useCallback, useRef, useState } from "react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSidecarBase,
  getSidecarPortFromBase,
  setSidecarBaseFromPort,
} from "../api/sidecar";
import { renderWithProviders } from "../test/render";
import { useRuntimeLifecycle } from "./useRuntimeLifecycle";

const rt = vi.hoisted(() => ({
  running: false,
  engineStarted: false,
  failEngine: false,
  failRunning: false,
  failGetPort: false,
  failStartSidecar: false,
  failStopEngine: false,
  failInvokeEngine: false,
  delayReady: false,
  armDelay: false,
  readyHits: 0,
  skipCaps: false,
  leaveSidecarStarting: false,
  port: 18741 as number | null,
  lastDevice: "",
  startCalls: 0,
  stopCalls: 0,
  engineInvokeCalls: 0,
  capsCalls: 0,
  sawOrch: false,
}));

const shell = vi.hoisted(() => ({ main: true }));

vi.mock("../api/engineControl", () => ({
  startEngine: vi.fn(async (device: string) => {
    rt.lastDevice = device;
    if (rt.failEngine) throw new Error("engine down");
    rt.engineStarted = true;
  }),
  stopEngine: vi.fn(async () => {
    if (rt.failStopEngine) throw new Error("stop engine");
  }),
}));

vi.mock("../api/sidecarControl", async () => {
  const actual = await vi.importActual<typeof import("../api/sidecarControl")>(
    "../api/sidecarControl",
  );
  return {
    ...actual,
    isTauriRuntime: () => false,
    invokeSidecarIsRunning: vi.fn(async () => {
      if (rt.failRunning) throw new Error("not tauri");
      return rt.running;
    }),
    invokeSidecarGetPort: vi.fn(async () => {
      if (rt.failGetPort) throw new Error("port");
      return rt.running ? rt.port : null;
    }),
    invokeSidecarEngineStart: vi.fn(async (device: string) => {
      rt.engineInvokeCalls += 1;
      rt.lastDevice = device;
      if (rt.failInvokeEngine) throw new Error("engine invoke");
      rt.engineStarted = true;
      if (rt.delayReady) {
        rt.engineStarted = false;
        rt.armDelay = true;
        rt.readyHits = 0;
      }
    }),
  };
});

vi.mock("../platform/shellWindow", async () => {
  const actual = await vi.importActual<typeof import("../platform/shellWindow")>(
    "../platform/shellWindow",
  );
  return {
    ...actual,
    isMainShellWindow: () => shell.main,
  };
});

vi.mock("./useMainShellClosePolicy", () => ({
  useMainShellClosePolicy: () => undefined,
}));

function Harness({
  autostart = false,
  initiallyOnline = false,
  prefsReady = true,
  sidecarPhase = initiallyOnline ? "running" : "stopped",
  enginePhase = "stopped",
  engineReady = false,
  capsReady = false,
}: {
  autostart?: boolean;
  initiallyOnline?: boolean;
  prefsReady?: boolean;
  sidecarPhase?: "stopped" | "starting" | "running" | "stopping" | "error";
  enginePhase?: "stopped" | "starting" | "running" | "stopping" | "error";
  engineReady?: boolean;
  capsReady?: boolean;
}) {
  const userStartedRuntimeRef = useRef(false);
  const orchestratingRef = useRef(false);
  const onlineRef = useRef(initiallyOnline);
  const engineRef = useRef<"ready" | "idle" | null>(engineReady ? "ready" : null);
  const sidecarPhaseRef = useRef(sidecarPhase);
  const enginePhaseRef = useRef(enginePhase);
  const capabilitiesCacheRef = useRef<{ orcai_installed?: boolean } | null>(
    capsReady ? { orcai_installed: true } : null,
  );
  const prevEngineRef = useRef<"ready" | "idle" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [enginePhaseText, setEnginePhaseText] = useState(enginePhase);
  const [sidecarPhaseText, setSidecarPhaseText] = useState(sidecarPhase);
  const [note, setNote] = useState("");
  const [attempt, setAttempt] = useState(0);

  const startSidecar = useCallback(async () => {
    rt.startCalls += 1;
    if (rt.failStartSidecar) {
      sidecarPhaseRef.current = "starting";
      throw new Error("sidecar start");
    }
    rt.running = true;
    sidecarPhaseRef.current = rt.leaveSidecarStarting ? "starting" : "running";
  }, [attempt]);
  const stopSidecar = useCallback(async () => {
    rt.stopCalls += 1;
    rt.running = false;
    onlineRef.current = false;
    sidecarPhaseRef.current = "stopped";
  }, [attempt]);
  const applySidecarPort = useCallback((port: number) => {
    setSidecarBaseFromPort(port);
  }, [attempt]);
  const refresh = useCallback(async () => {
      onlineRef.current = rt.running;
      if (rt.armDelay) {
        rt.readyHits += 1;
        if (rt.readyHits >= 2) {
          engineRef.current = "ready";
          if (!rt.skipCaps) {
            capabilitiesCacheRef.current = { orcai_installed: true };
          }
        }
        return;
      }
      if (rt.engineStarted) {
        engineRef.current = "ready";
        if (!rt.skipCaps) {
          capabilitiesCacheRef.current = { orcai_installed: true };
        }
      }
    }, [attempt]);
  const loadCapabilities = useCallback(async () => {
      rt.capsCalls += 1;
      capabilitiesCacheRef.current = { orcai_installed: true };
      return capabilitiesCacheRef.current as never;
    }, [attempt]);
  const clearCapabilitiesCache = useCallback(() => {
    capabilitiesCacheRef.current = null;
  }, []);
  const setOrchestrating = useCallback((next: boolean | ((value: boolean) => boolean)) => {
    const value = typeof next === "function" ? next(false) : next;
    if (value) rt.sawOrch = true;
  }, []);
  const setOrchestratingStep = useCallback((next: string | null | ((value: string | null) => string | null)) => {
    setStep(typeof next === "function" ? next(null) : next);
  }, []);
  const setGracefulRuntimeRestart = useCallback(() => undefined, []);
  const setEnginePhase = useCallback((next: typeof enginePhase | ((value: typeof enginePhase) => typeof enginePhase)) => {
    const value = typeof next === "function" ? next(enginePhaseRef.current) : next;
    enginePhaseRef.current = value;
    setEnginePhaseText(value);
  }, []);
  const setSidecarPhase = useCallback((next: typeof sidecarPhase | ((value: typeof sidecarPhase) => typeof sidecarPhase)) => {
    const value = typeof next === "function" ? next(sidecarPhaseRef.current) : next;
    sidecarPhaseRef.current = value;
    setSidecarPhaseText(value);
  }, []);
  const setEngineStatus = useCallback(() => undefined, []);

  const life = useRuntimeLifecycle({
    computeDevice: "cpu",
    prefsReady,
    runtimeAutostart: autostart,
    startSidecar,
    stopSidecar,
    applySidecarPort,
    refresh,
    loadCapabilities,
    clearCapabilitiesCache,
    setLastError: setError,
    setOrchestrating,
    setOrchestratingStep,
    setGracefulRuntimeRestart,
    setEnginePhase,
    setSidecarPhase,
    setEngineStatus,
    userStartedRuntimeRef,
    orchestratingRef,
    onlineRef,
    engineRef,
    sidecarPhaseRef,
    enginePhaseRef,
    capabilitiesCacheRef: capabilitiesCacheRef as never,
    prevEngineRef,
  });

  return (
    <div>
      <span data-err>{error ?? ""}</span>
      <span data-step>{step ?? ""}</span>
      <span data-engine>{enginePhaseText}</span>
      <span data-side>{sidecarPhaseText}</span>
      <span data-note>{note}</span>
      <button type="button" onClick={() => void life.startAll().catch(() => undefined)}>
        start
      </button>
      <button type="button" onClick={() => void life.stopAll().catch(() => undefined)}>
        stop
      </button>
      <button type="button" onClick={() => void life.startEngineService().catch(() => undefined)}>
        engine
      </button>
      <button
        type="button"
        onClick={() =>
          void life
            .startEngineService()
            .then(() => setNote("ok"))
            .catch((err: unknown) => setNote(err instanceof Error ? err.message : "err"))
        }
      >
        engine-check
      </button>
      <button type="button" onClick={() => void life.startEngineService("gpu").catch(() => undefined)}>
        engine-gpu
      </button>
      <button type="button" onClick={() => void life.stopEngineService().catch(() => undefined)}>
        stop-engine
      </button>
      <button
        type="button"
        onClick={() => void life.restartRuntimeForComputeDevice("gpu").catch(() => undefined)}
      >
        restart
      </button>
      <button type="button" onClick={() => setAttempt((value) => value + 1)}>
        retry
      </button>
    </div>
  );
}

function click(view: { container: HTMLElement }, label: string) {
  const button = Array.from(view.container.querySelectorAll("button")).find(
    (node) => node.textContent === label,
  );
  button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 40));
  });
}

function text(view: { container: HTMLElement }, selector: string) {
  return view.container.querySelector(selector)?.textContent ?? "";
}

describe("useRuntimeLifecycle", () => {
  beforeEach(() => {
    rt.running = false;
    rt.engineStarted = false;
    rt.failEngine = false;
    rt.failRunning = false;
    rt.failGetPort = false;
    rt.failStartSidecar = false;
    rt.failStopEngine = false;
    rt.failInvokeEngine = false;
    rt.delayReady = false;
    rt.armDelay = false;
    rt.readyHits = 0;
    rt.skipCaps = false;
    rt.leaveSidecarStarting = false;
    rt.port = 18741;
    rt.lastDevice = "";
    rt.startCalls = 0;
    rt.stopCalls = 0;
    rt.engineInvokeCalls = 0;
    rt.capsCalls = 0;
    rt.sawOrch = false;
    shell.main = true;
    clearSidecarBase();
  });

  it("starts sidecar and engine, then stops both", async () => {
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      click(view, "start");
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(text(view, "[data-engine]")).toBe("running");
    await act(async () => {
      click(view, "stop-engine");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(text(view, "[data-engine]")).toBe("stopped");
    await act(async () => {
      click(view, "stop");
    });
    expect(text(view, "[data-step]")).toBe("");
    view.unmount();
  });

  it("restarts the engine when the sidecar is already online", async () => {
    rt.running = true;
    setSidecarBaseFromPort(18741);
    const view = renderWithProviders(<Harness initiallyOnline />);
    await act(async () => {
      click(view, "restart");
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(text(view, "[data-engine]")).toBe("running");
    view.unmount();
  });

  it("reports an error when the engine fails to start", async () => {
    rt.running = true;
    rt.failEngine = true;
    setSidecarBaseFromPort(18741);
    const view = renderWithProviders(<Harness initiallyOnline />);
    await act(async () => {
      click(view, "engine");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(text(view, "[data-engine]")).toBe("error");
    expect(text(view, "[data-err]").length).toBeGreaterThan(0);
    view.unmount();
  });

  it("refuses to start the engine until the sidecar is up, then starts on gpu", async () => {
    const offline = renderWithProviders(<Harness />);
    await act(async () => {
      click(offline, "engine-check");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(text(offline, "[data-note]").toLowerCase()).toContain("sidecar");
    expect(text(offline, "[data-engine]")).toBe("stopped");
    offline.unmount();

    rt.running = true;
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      click(view, "engine-gpu");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(rt.lastDevice).toBe("gpu");
    expect(text(view, "[data-engine]")).toBe("starting");
    view.unmount();
  });

  it("surfaces a stop-engine failure and leaves an idle runtime alone", async () => {
    rt.failStopEngine = true;
    const view = renderWithProviders(<Harness initiallyOnline />);
    await act(async () => {
      click(view, "stop-engine");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(text(view, "[data-engine]")).toBe("error");
    expect(text(view, "[data-err]").length).toBeGreaterThan(0);

    const idle = renderWithProviders(<Harness />);
    await act(async () => {
      click(idle, "restart");
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(rt.sawOrch).toBe(false);
    expect(text(idle, "[data-engine]")).toBe("stopped");
    view.unmount();
    idle.unmount();
  });

  it("adopts a live sidecar, waits for the engine, and loads capabilities", async () => {
    rt.running = true;
    rt.delayReady = true;
    setSidecarBaseFromPort(18741);
    const waiting = renderWithProviders(<Harness initiallyOnline />);
    await act(async () => {
      click(waiting, "start");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(text(waiting, "[data-engine]")).toBe("running");
    expect(rt.startCalls).toBe(0);
    expect(rt.readyHits).toBeGreaterThanOrEqual(2);
    waiting.unmount();

    rt.engineStarted = false;
    rt.armDelay = false;
    rt.delayReady = false;
    rt.skipCaps = true;
    rt.engineInvokeCalls = 0;
    rt.capsCalls = 0;
    const caps = renderWithProviders(<Harness initiallyOnline />);
    await act(async () => {
      click(caps, "start");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(rt.capsCalls).toBeGreaterThan(0);
    expect(text(caps, "[data-engine]")).toBe("running");
    caps.unmount();
  });

  it("skips the engine when it is already ready and tolerates a missing port", async () => {
    rt.running = true;
    rt.port = null;
    const missing = renderWithProviders(<Harness initiallyOnline />);
    await act(async () => {
      click(missing, "start");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(rt.engineInvokeCalls).toBe(1);
    expect(text(missing, "[data-engine]")).toBe("running");
    missing.unmount();

    rt.engineInvokeCalls = 0;
    rt.engineStarted = false;
    rt.port = 18741;
    setSidecarBaseFromPort(18741);
    const ready = renderWithProviders(
      <Harness initiallyOnline engineReady capsReady />,
    );
    await act(async () => {
      click(ready, "start");
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(rt.engineInvokeCalls).toBe(0);
    expect(text(ready, "[data-engine]")).toBe("stopped");
    ready.unmount();
  });

  it("marks sidecar and engine errors when start probes fail", async () => {
    rt.failRunning = true;
    rt.running = false;
    const probed = renderWithProviders(<Harness initiallyOnline />);
    await act(async () => {
      click(probed, "start");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(text(probed, "[data-engine]")).toBe("running");
    probed.unmount();

    rt.failRunning = false;
    rt.failGetPort = true;
    rt.running = false;
    rt.engineStarted = false;
    rt.engineInvokeCalls = 0;
    setSidecarBaseFromPort(18741);
    const port = renderWithProviders(<Harness />);
    await act(async () => {
      click(port, "start");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(text(port, "[data-engine]")).toBe("running");
    port.unmount();

    rt.failGetPort = false;
    rt.failInvokeEngine = true;
    rt.leaveSidecarStarting = true;
    rt.engineStarted = false;
    rt.running = false;
    const failed = renderWithProviders(<Harness />);
    await act(async () => {
      click(failed, "start");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(text(failed, "[data-engine]")).toBe("error");
    expect(text(failed, "[data-side]")).toBe("error");
    expect(text(failed, "[data-err]").length).toBeGreaterThan(0);
    failed.unmount();
  });

  it("restarts from a stopped sidecar and reports both phase errors", async () => {
    rt.failGetPort = true;
    setSidecarBaseFromPort(18741);
    const offline = renderWithProviders(
      <Harness sidecarPhase="stopped" enginePhase="error" />,
    );
    await act(async () => {
      click(offline, "restart");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(rt.sawOrch).toBe(true);
    expect(rt.lastDevice).toBe("gpu");
    expect(rt.engineStarted).toBe(true);
    expect(text(offline, "[data-side]")).toBe("running");
    expect(text(offline, "[data-engine]")).toBe("starting");
    expect(text(offline, "[data-step]")).toBe("");
    expect(getSidecarPortFromBase()).toBe(18741);
    offline.unmount();

    rt.failGetPort = false;
    rt.failStartSidecar = true;
    rt.sawOrch = false;
    const both = renderWithProviders(
      <Harness sidecarPhase="starting" enginePhase="starting" />,
    );
    await act(async () => {
      click(both, "restart");
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(text(both, "[data-side]")).toBe("error");
    expect(text(both, "[data-engine]")).toBe("error");
    expect(text(both, "[data-err]").length).toBeGreaterThan(0);
    both.unmount();
  });

  it("autostarts on the main window and retries after a failed attempt", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const started = renderWithProviders(<Harness autostart />);
    await flush();
    expect(text(started, "[data-engine]")).toBe("running");
    started.unmount();

    rt.running = false;
    rt.engineStarted = false;
    rt.failStartSidecar = true;
    rt.startCalls = 0;
    const failed = renderWithProviders(<Harness autostart />);
    await flush();
    expect(text(failed, "[data-side]")).toBe("error");
    expect(warn.mock.calls.some((call) => String(call[0]).includes("autostart"))).toBe(true);
    expect(rt.startCalls).toBe(1);
    rt.failStartSidecar = false;
    rt.running = false;
    rt.engineStarted = false;
    await act(async () => {
      click(failed, "retry");
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(rt.startCalls).toBe(2);
    expect(text(failed, "[data-engine]")).toBe("running");
    failed.unmount();

    rt.failStartSidecar = false;
    rt.running = false;
    rt.engineStarted = false;
    rt.startCalls = 0;
    shell.main = false;
    const child = renderWithProviders(<Harness autostart />);
    await flush();
    expect(rt.startCalls).toBe(0);
    expect(text(child, "[data-engine]")).toBe("stopped");
    child.unmount();

    shell.main = true;
    const waiting = renderWithProviders(<Harness autostart prefsReady={false} />);
    await flush();
    expect(rt.startCalls).toBe(0);
    waiting.unmount();
    warn.mockRestore();
  });
});
