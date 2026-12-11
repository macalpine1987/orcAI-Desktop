import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import type { ServicePhase } from "./sidecarTypes";
import {
  HEALTH_FAIL_THRESHOLD,
  useSidecarTauriListeners,
} from "./useSidecarTauriListeners";

const tauri = vi.hoisted(() => ({
  fail: false,
  delay: false,
  pending: [] as Array<(unlisten: () => void) => void>,
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
  unlistens: [] as Array<ReturnType<typeof vi.fn>>,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (event: string, handler: (event: { payload: unknown }) => void) => {
    if (tauri.fail) return Promise.reject(new Error("no listen"));
    if (tauri.delay) {
      return new Promise<() => void>((resolve) => {
        tauri.pending.push(resolve);
      });
    }
    tauri.handlers.set(event, handler);
    const unlisten = vi.fn();
    tauri.unlistens.push(unlisten);
    return Promise.resolve(unlisten);
  },
}));

const box = {
  user: null as { current: boolean } | null,
  orch: null as { current: boolean } | null,
  side: null as { current: ServicePhase } | null,
  engine: null as { current: ServicePhase } | null,
  streak: null as { current: number } | null,
  refreshCount: 0,
  hold: null as (() => void) | null,
  ports: [] as number[],
  offline: 0,
};

function Harness({
  user = false,
  orch = false,
  side = "stopped",
  engine = "stopped",
  holdRefresh = false,
}: {
  user?: boolean;
  orch?: boolean;
  side?: ServicePhase;
  engine?: ServicePhase;
  holdRefresh?: boolean;
}) {
  const userStartedRuntimeRef = useRef(user);
  const orchestratingRef = useRef(orch);
  const sidecarPhaseRef = useRef<ServicePhase>(side);
  const enginePhaseRef = useRef<ServicePhase>(engine);
  const healthFailStreakRef = useRef(2);
  const [phase, setPhase] = useState(side);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  box.user = userStartedRuntimeRef;
  box.orch = orchestratingRef;
  box.side = sidecarPhaseRef;
  box.engine = enginePhaseRef;
  box.streak = healthFailStreakRef;

  useSidecarTauriListeners({
    refresh: async () => {
      box.refreshCount += 1;
      if (holdRefresh) {
        await new Promise<void>((resolve) => {
          box.hold = resolve;
        });
      }
    },
    applySidecarPort: (port) => {
      box.ports.push(port);
    },
    markSidecarOffline: () => {
      box.offline += 1;
    },
    setSidecarBootProgress: (next) => {
      setProgress(typeof next === "function" ? next(progress) : next);
    },
    setSidecarBootStage: (next) => {
      const value = typeof next === "function" ? next(null) : next;
      setStage(value ?? "");
    },
    setSidecarPhase: (next) => {
      const value = typeof next === "function" ? next(sidecarPhaseRef.current) : next;
      sidecarPhaseRef.current = value;
      setPhase(value);
    },
    setLastError: (next) => {
      setError(typeof next === "function" ? next(error) : (next ?? ""));
    },
    userStartedRuntimeRef,
    orchestratingRef,
    sidecarPhaseRef,
    enginePhaseRef,
    healthFailStreakRef,
  });

  return (
    <div>
      <span data-phase>{phase}</span>
      <span data-stage>{stage}</span>
      <span data-progress>{progress ?? ""}</span>
      <span data-err>{error}</span>
    </div>
  );
}

async function tick() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

function resetTauri() {
  tauri.fail = false;
  tauri.delay = false;
  tauri.pending = [];
  tauri.handlers = new Map();
  tauri.unlistens = [];
  box.refreshCount = 0;
  box.hold = null;
  box.ports = [];
  box.offline = 0;
}

describe("useSidecarTauriListeners", () => {
  it("polls quickly while busy and slowly while idle", async () => {
    const cases: Array<{
      ms: number;
      props: { user?: boolean; orch?: boolean; side?: ServicePhase; engine?: ServicePhase };
    }> = [
      { ms: 3000, props: {} },
      { ms: 750, props: { user: true } },
      { ms: 750, props: { side: "starting" } },
      { ms: 750, props: { side: "stopping" } },
      { ms: 750, props: { side: "running" } },
      { ms: 750, props: { engine: "starting" } },
      { ms: 750, props: { engine: "stopping" } },
      { ms: 750, props: { engine: "running" } },
      { ms: 750, props: { orch: true } },
    ];
    for (const item of cases) {
      resetTauri();
      const delays: number[] = [];
      const orig = globalThis.setTimeout.bind(globalThis);
      const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((
        fn: TimerHandler,
        ms?: number,
        ...args: unknown[]
      ) => {
        if (ms === 0 || ms === 750 || ms === 3000) delays.push(ms);
        return orig(fn, ms, ...(args as []));
      }) as typeof window.setTimeout);
      const view = renderWithProviders(<Harness {...item.props} />);
      await tick();
      expect(delays).toContain(item.ms);
      view.unmount();
      spy.mockRestore();
    }
  });

  it("stops the poll when refresh is still in flight at unmount", async () => {
    resetTauri();
    const view = renderWithProviders(<Harness holdRefresh />);
    await tick();
    expect(box.refreshCount).toBe(1);
    view.unmount();
    await act(async () => {
      box.hold?.();
      await Promise.resolve();
    });
    expect(box.refreshCount).toBe(1);
  });

  it("applies boot, ready, failed, and exited events", async () => {
    resetTauri();
    const view = renderWithProviders(<Harness />);
    await tick();
    const boot = tauri.handlers.get("sidecar-boot-progress");
    const ready = tauri.handlers.get("sidecar-ready");
    const failed = tauri.handlers.get("sidecar-failed");
    const exited = tauri.handlers.get("sidecar-exited");
    expect(boot && ready && failed && exited).toBeTruthy();

    act(() => {
      boot?.({ payload: { stage: "spawning", progress: 0.2 } });
    });
    expect(view.container.querySelector("[data-stage]")?.textContent).toBe("");

    box.side!.current = "starting";
    act(() => {
      boot?.({ payload: { stage: "spawning", progress: 0.4 } });
    });
    expect(view.container.querySelector("[data-stage]")?.textContent).toBe("spawning");
    expect(view.container.querySelector("[data-progress]")?.textContent).toBe("0.4");
    act(() => {
      boot?.({ payload: { stage: "nope", progress: "x" } });
    });
    expect(view.container.querySelector("[data-stage]")?.textContent).toBe("spawning");
    act(() => {
      boot?.({ payload: { progress: 0.9 } });
    });
    expect(view.container.querySelector("[data-progress]")?.textContent).toBe("0.9");

    const refreshes = box.refreshCount;
    box.side!.current = "stopped";
    box.user!.current = false;
    box.orch!.current = false;
    act(() => {
      ready?.({ payload: { port: 12 } });
    });
    expect(box.ports).toEqual([]);
    box.user!.current = true;
    act(() => {
      ready?.({ payload: { port: 12 } });
    });
    expect(box.streak?.current).toBe(0);
    expect(box.ports).toEqual([12]);
    expect(view.container.querySelector("[data-stage]")?.textContent).toBe("ready");
    expect(view.container.querySelector("[data-progress]")?.textContent).toBe("1");
    expect(box.refreshCount).toBeGreaterThan(refreshes);
    act(() => {
      ready?.({ payload: {} });
    });
    expect(box.ports).toEqual([12]);

    act(() => {
      failed?.({ payload: "sidecar boom" });
    });
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("error");
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    expect(box.offline).toBe(1);

    act(() => {
      exited?.({ payload: "Sidecar process exited" });
    });
    expect(box.streak?.current).toBe(HEALTH_FAIL_THRESHOLD);
    expect(box.offline).toBe(2);
    expect(view.container.querySelector("[data-phase]")?.textContent).toBe("error");

    view.unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(tauri.unlistens.length).toBeGreaterThan(0);
    expect(tauri.unlistens.every((fn) => fn.mock.calls.length >= 1)).toBe(true);
  });

  it("drops listeners that resolve after unmount and swallows listen failures", async () => {
    resetTauri();
    tauri.delay = true;
    const view = renderWithProviders(<Harness />);
    await tick();
    expect(tauri.pending.length).toBe(4);
    view.unmount();
    const unlistens = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    await act(async () => {
      tauri.pending.forEach((resolve, index) => resolve(unlistens[index]!));
      await Promise.resolve();
    });
    expect(unlistens.every((fn) => fn.mock.calls.length === 1)).toBe(true);

    resetTauri();
    tauri.fail = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failed = renderWithProviders(<Harness />);
    await tick();
    expect(warn).toHaveBeenCalled();
    failed.unmount();
    warn.mockRestore();
  });
});
