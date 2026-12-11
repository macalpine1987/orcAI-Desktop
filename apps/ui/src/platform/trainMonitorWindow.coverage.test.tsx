import { afterEach, describe, expect, it, vi } from "vitest";

const tauri = vi.hoisted(() => ({ on: false }));
const wins = vi.hoisted(() => ({
  existing: null as FakeWindow | null,
  current: null as FakeWindow | null,
  created: [] as FakeWindow[],
}));

type FakeWindow = {
  label: string;
  listeners: Map<string, (event?: { payload?: unknown }) => void>;
  outerSize: ReturnType<typeof vi.fn>;
  outerPosition: ReturnType<typeof vi.fn>;
  scaleFactor: ReturnType<typeof vi.fn>;
  setMinSize: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  setIcon: ReturnType<typeof vi.fn>;
  setSkipTaskbar: ReturnType<typeof vi.fn>;
  show: ReturnType<typeof vi.fn>;
  setFocus: ReturnType<typeof vi.fn>;
  setTitle: ReturnType<typeof vi.fn>;
  hide: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  once: (event: string, cb: (event?: { payload?: unknown }) => void) => void;
};

function fakeWindow(label = "train-monitor"): FakeWindow {
  const listeners = new Map<string, (event?: { payload?: unknown }) => void>();
  return {
    label,
    listeners,
    once(event, cb) {
      listeners.set(event, cb);
    },
    outerSize: vi.fn(async () => ({ width: 2400, height: 1600 })),
    outerPosition: vi.fn(async () => ({ x: 20, y: 40 })),
    scaleFactor: vi.fn(async () => 2),
    setMinSize: vi.fn(async () => undefined),
    setSize: vi.fn(async () => undefined),
    setIcon: vi.fn(async () => undefined),
    setSkipTaskbar: vi.fn(async () => undefined),
    show: vi.fn(async () => undefined),
    setFocus: vi.fn(async () => undefined),
    setTitle: vi.fn(async () => undefined),
    hide: vi.fn(async () => undefined),
    destroy: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
  };
}

vi.mock("../api/sidecarControl", () => ({
  isTauriRuntime: () => tauri.on,
}));

vi.mock("@tauri-apps/api/dpi", () => ({
  LogicalSize: class LogicalSize {
    width: number;
    height: number;
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
  },
}));

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: class WebviewWindow {
    label: string;
    listeners = new Map<string, (event?: { payload?: unknown }) => void>();
    outerSize = vi.fn(async () => ({ width: 2400, height: 1600 }));
    outerPosition = vi.fn(async () => ({ x: 8, y: 8 }));
    scaleFactor = vi.fn(async () => 2);
    setMinSize = vi.fn(async () => undefined);
    setSize = vi.fn(async () => undefined);
    setIcon = vi.fn(async () => undefined);
    setSkipTaskbar = vi.fn(async () => undefined);
    show = vi.fn(async () => undefined);
    setFocus = vi.fn(async () => undefined);
    setTitle = vi.fn(async () => undefined);
    hide = vi.fn(async () => undefined);
    destroy = vi.fn(async () => undefined);
    close = vi.fn(async () => undefined);
    constructor(label: string) {
      this.label = label;
      wins.created.push(this as unknown as FakeWindow);
      queueMicrotask(() => this.listeners.get("tauri://created")?.());
    }
    once(event: string, cb: (event?: { payload?: unknown }) => void) {
      this.listeners.set(event, cb);
    }
    static getByLabel() {
      return wins.existing;
    }
    static getCurrent() {
      return wins.current;
    }
  },
}));

vi.mock("@tauri-apps/api/event", () => ({
  emitTo: async () => undefined,
}));

vi.mock("@tauri-apps/api/path", () => ({
  join: async (...parts: string[]) => parts.join("/"),
  resourceDir: async () => "/app/Resources",
}));

import {
  closeTrainMonitorWindow,
  openOrFocusTrainMonitorWindow,
  persistTrainMonitorWindowGeom,
  TRAIN_MONITOR_WINDOW_TITLE,
} from "./trainMonitorWindow";

describe("train monitor window", () => {
  afterEach(() => {
    tauri.on = false;
    wins.existing = null;
    wins.current = null;
    wins.created.length = 0;
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    localStorage.clear();
  });

  it("opens the monitor route in the browser", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    await openOrFocusTrainMonitorWindow({ projectId: "p1" });
    expect(assign).toHaveBeenCalledWith("/train-monitor?project=p1");
  });

  it("focuses an existing desktop window and remembers its size", async () => {
    tauri.on = true;
    const existing = fakeWindow();
    wins.existing = existing;
    wins.current = existing;
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
    await openOrFocusTrainMonitorWindow({ projectId: "p1" });
    expect(existing.show).toHaveBeenCalled();
    expect(existing.setTitle).toHaveBeenCalledWith(TRAIN_MONITOR_WINDOW_TITLE);
    await persistTrainMonitorWindowGeom();
    const saved = JSON.parse(
      localStorage.getItem("orcai-desktop.train-monitor-window") ?? "{}",
    );
    expect(saved.width).toBeGreaterThan(1100);
    await closeTrainMonitorWindow();
    expect(existing.hide).toHaveBeenCalled();
  });

  it("creates the window when none is open and closes it if hide fails", async () => {
    tauri.on = true;
    localStorage.setItem(
      "orcai-desktop.train-monitor-window",
      JSON.stringify({ width: 800, height: 400, x: 3, y: 4 }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      })),
    );
    await openOrFocusTrainMonitorWindow({ projectId: "p1" });
    expect(wins.created).toHaveLength(1);
    const created = wins.created[0]!;
    created.hide.mockRejectedValueOnce(new Error("hide failed"));
    created.destroy.mockRejectedValueOnce(new Error("destroy failed"));
    wins.current = created;
    await closeTrainMonitorWindow();
    expect(created.close).toHaveBeenCalled();
  });
});
