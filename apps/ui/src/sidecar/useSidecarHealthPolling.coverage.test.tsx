import { useRef } from "react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SidecarHealth } from "../api/sidecar";
import { clearSidecarBase, setSidecarBaseFromPort } from "../api/sidecar";
import { renderWithProviders } from "../test/render";
import type { ServicePhase } from "./sidecarTypes";
import { useSidecarHealthPolling } from "./useSidecarHealthPolling";

const probe = vi.hoisted(() => ({
  running: false,
  throwRunning: false,
  hold: false,
  release: null as ((value: boolean) => void) | null,
  started: false,
  stopCalls: 0,
  flipUserOnProbe: false,
  flipUserOnStop: false,
  health: null as SidecarHealth | null,
  healthCalls: 0,
  syncMode: "ok" as "ok" | "throw" | "noop",
}));

const shell = vi.hoisted(() => ({ main: true }));

const box = {
  userStarted: null as { current: boolean } | null,
  orchestrating: null as { current: boolean } | null,
  sidecarPhase: null as { current: ServicePhase } | null,
  enginePhase: null as { current: ServicePhase } | null,
  online: null as { current: boolean } | null,
  refresh: null as (() => Promise<void>) | null,
  log: [] as string[],
  resets: 0,
};

vi.mock("../api/sidecarControl", async () => {
  const actual = await vi.importActual<typeof import("../api/sidecarControl")>(
    "../api/sidecarControl",
  );
  return {
    ...actual,
    invokeSidecarIsRunning: vi.fn(async () => {
      probe.started = true;
      if (probe.flipUserOnProbe && box.userStarted) box.userStarted.current = true;
      if (probe.hold) {
        return new Promise<boolean>((resolve) => {
          probe.release = resolve;
        });
      }
      if (probe.throwRunning) throw new Error("probe");
      return probe.running;
    }),
    invokeSidecarStop: vi.fn(async () => {
      probe.stopCalls += 1;
      if (probe.flipUserOnStop && box.userStarted) box.userStarted.current = true;
    }),
  };
});

vi.mock("../api/sidecar", async () => {
  const actual = await vi.importActual<typeof import("../api/sidecar")>("../api/sidecar");
  return {
    ...actual,
    fetchSidecarHealth: vi.fn(async () => {
      probe.healthCalls += 1;
      return probe.health;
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

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => () => undefined),
}));

function Harness({
  userStarted = false,
  orchestrating = false,
  sidecarPhase = "stopped",
  enginePhase = "stopped",
  online = false,
}: {
  userStarted?: boolean;
  orchestrating?: boolean;
  sidecarPhase?: ServicePhase;
  enginePhase?: ServicePhase;
  online?: boolean;
}) {
  const userStartedRuntimeRef = useRef(userStarted);
  const orchestratingRef = useRef(orchestrating);
  const sidecarPhaseRef = useRef<ServicePhase>(sidecarPhase);
  const enginePhaseRef = useRef<ServicePhase>(enginePhase);
  const onlineRef = useRef(online);
  const engineRef = useRef<SidecarHealth["engine"] | null>(null);
  const prevEngineRef = useRef<SidecarHealth["engine"] | null>(null);
  const healthFailStreakRef = useRef(0);
  const capabilitiesCacheRef = useRef(null);
  box.userStarted = userStartedRuntimeRef;
  box.orchestrating = orchestratingRef;
  box.sidecarPhase = sidecarPhaseRef;
  box.enginePhase = enginePhaseRef;
  box.online = onlineRef;

  const { refresh } = useSidecarHealthPolling({
    applySidecarPort: (port) => {
      setSidecarBaseFromPort(port);
      box.log.push(`port:${port}`);
    },
    syncSidecarPortFromHost: async () => {
      box.log.push("sync");
      if (probe.syncMode === "throw") throw new Error("sync");
      if (probe.syncMode === "noop") return;
      setSidecarBaseFromPort(19011);
    },
    loadCapabilities: async () => null,
    clearCapabilitiesCache: () => {
      box.log.push("clear-caps");
    },
    markSidecarOffline: () => {
      onlineRef.current = false;
      box.log.push("offline");
    },
    resetRuntimeUiState: () => {
      box.resets += 1;
      box.log.push("reset");
    },
    setOnline: () => {
      box.log.push("online");
    },
    setEngineStatus: () => undefined,
    setSidecarBootProgress: () => undefined,
    setSidecarBootStage: () => undefined,
    setEngineStage: () => undefined,
    setEngineProgressApi: () => undefined,
    setSidecarPhase: (next) => {
      sidecarPhaseRef.current =
        typeof next === "function" ? next(sidecarPhaseRef.current) : next;
      box.log.push(`side:${sidecarPhaseRef.current}`);
    },
    setEnginePhase: (next) => {
      enginePhaseRef.current =
        typeof next === "function" ? next(enginePhaseRef.current) : next;
    },
    setCapabilities: () => undefined,
    setLastError: () => undefined,
    userStartedRuntimeRef,
    orchestratingRef,
    sidecarPhaseRef,
    enginePhaseRef,
    onlineRef,
    engineRef,
    prevEngineRef,
    healthFailStreakRef,
    capabilitiesCacheRef,
  });
  box.refresh = refresh;
  return <div data-log>{box.log.join("|")}</div>;
}

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

async function refreshNow() {
  await act(async () => {
    await box.refresh?.();
  });
}

describe("useSidecarHealthPolling", () => {
  beforeEach(() => {
    probe.running = false;
    probe.throwRunning = false;
    probe.hold = false;
    probe.release = null;
    probe.started = false;
    probe.stopCalls = 0;
    probe.flipUserOnProbe = false;
    probe.flipUserOnStop = false;
    probe.health = null;
    probe.healthCalls = 0;
    probe.syncMode = "ok";
    shell.main = true;
    box.log = [];
    box.resets = 0;
    box.refresh = null;
    clearSidecarBase();
  });

  it("walks unmanaged, port-probe, streak, and healthy refresh paths", async () => {
    const view = renderWithProviders(<Harness online />);
    await flush();
    expect(box.log).toContain("offline");
    const offlineMarks = () => box.log.filter((line) => line === "offline").length;
    const afterIdle = offlineMarks();

    box.userStarted!.current = true;
    box.online!.current = true;
    probe.running = false;
    await refreshNow();
    expect(offlineMarks()).toBe(afterIdle);
    expect(probe.healthCalls).toBe(0);

    probe.running = true;
    probe.syncMode = "throw";
    await refreshNow();
    expect(box.log).toContain("sync");
    expect(probe.healthCalls).toBe(0);

    probe.syncMode = "ok";
    await refreshNow();
    expect(probe.healthCalls).toBe(1);
    await refreshNow();
    expect(offlineMarks()).toBe(afterIdle);

    probe.running = true;
    probe.syncMode = "noop";
    await refreshNow();
    expect(offlineMarks()).toBe(afterIdle);

    probe.throwRunning = true;
    await refreshNow();
    expect(offlineMarks()).toBe(afterIdle + 1);

    probe.throwRunning = false;
    probe.health = {
      status: "ok",
      orcai: "yes",
      engine: "idle",
      engine_stage: "idle",
      engine_progress: 0,
    };
    box.userStarted!.current = true;
    box.online!.current = true;
    setSidecarBaseFromPort(19011);
    await refreshNow();
    expect(box.log).toContain("online");

    box.userStarted!.current = false;
    box.orchestrating!.current = false;
    box.sidecarPhase!.current = "stopped";
    box.enginePhase!.current = "stopped";
    box.online!.current = true;
    const before = offlineMarks();
    await refreshNow();
    expect(offlineMarks()).toBe(before + 1);

    for (const phase of ["starting", "running", "stopping"] as const) {
      box.online!.current = true;
      box.sidecarPhase!.current = phase;
      box.enginePhase!.current = "stopped";
      const mark = offlineMarks();
      await refreshNow();
      expect(offlineMarks()).toBe(mark);
      box.sidecarPhase!.current = "stopped";
      box.enginePhase!.current = phase;
      await refreshNow();
      expect(offlineMarks()).toBe(mark);
    }
    box.sidecarPhase!.current = "stopped";
    box.enginePhase!.current = "stopped";
    box.orchestrating!.current = true;
    box.online!.current = true;
    const orch = offlineMarks();
    await refreshNow();
    expect(offlineMarks()).toBe(orch);
    view.unmount();
  });

  it("stops an orphan sidecar unless the user already started it", async () => {
    probe.running = true;
    const orphan = renderWithProviders(<Harness />);
    await flush();
    expect(probe.stopCalls).toBe(1);
    expect(box.resets).toBeGreaterThan(1);
    orphan.unmount();

    probe.stopCalls = 0;
    box.resets = 0;
    const started = renderWithProviders(<Harness userStarted />);
    await flush();
    expect(probe.stopCalls).toBe(0);
    started.unmount();

    probe.stopCalls = 0;
    const busy = renderWithProviders(<Harness orchestrating />);
    await flush();
    expect(probe.stopCalls).toBe(0);
    busy.unmount();

    probe.stopCalls = 0;
    probe.flipUserOnProbe = true;
    const raced = renderWithProviders(<Harness />);
    await flush();
    expect(probe.stopCalls).toBe(0);
    raced.unmount();

    probe.flipUserOnProbe = false;
    probe.flipUserOnStop = true;
    box.resets = 0;
    const duringStop = renderWithProviders(<Harness />);
    await flush();
    expect(probe.stopCalls).toBe(1);
    expect(box.resets).toBe(1);
    duringStop.unmount();
  });

  it("resets after a failed probe and ignores a cancelled one", async () => {
    probe.throwRunning = true;
    box.resets = 0;
    const failed = renderWithProviders(<Harness />);
    await flush();
    expect(box.resets).toBeGreaterThan(1);
    expect(probe.stopCalls).toBe(0);
    failed.unmount();

    probe.throwRunning = false;
    probe.hold = true;
    probe.running = true;
    probe.stopCalls = 0;
    const hung = renderWithProviders(<Harness />);
    await flush();
    expect(probe.started).toBe(true);
    hung.unmount();
    await act(async () => {
      probe.release?.(true);
      await Promise.resolve();
    });
    expect(probe.stopCalls).toBe(0);
  });

  it("attaches a child window to a live sidecar and ignores a dead one", async () => {
    shell.main = false;
    probe.running = true;
    const child = renderWithProviders(<Harness />);
    await flush();
    expect(box.userStarted?.current).toBe(true);
    expect(box.log.some((line) => line.startsWith("side:"))).toBe(true);
    expect(box.log).toContain("sync");
    child.unmount();

    box.log = [];
    probe.running = false;
    const idle = renderWithProviders(<Harness />);
    await flush();
    expect(box.log.some((line) => line.startsWith("side:"))).toBe(false);
    idle.unmount();

    probe.throwRunning = true;
    const broken = renderWithProviders(<Harness />);
    await flush();
    expect(box.userStarted?.current).toBe(false);
    broken.unmount();

    probe.throwRunning = false;
    probe.hold = true;
    const cancelled = renderWithProviders(<Harness />);
    await flush();
    cancelled.unmount();
    await act(async () => {
      probe.release?.(true);
      await Promise.resolve();
    });
    expect(box.userStarted?.current).toBe(false);
  });
});
