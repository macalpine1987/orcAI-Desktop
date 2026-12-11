import { Component, useState, type ReactNode } from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import { renderWithProviders } from "../test/render";
import { resetWorkspace, saveWorkspace } from "../workspace/storage";
import {
  JobsListProvider,
  useJobsListContext,
  useJobsListOptional,
} from "./JobsListContext";

const fetchJobs = vi.hoisted(() => vi.fn());
const stream = vi.hoisted(() => ({
  opts: null as null | {
    onPatch: (jobId: string, patch: (job: JobRecord) => JobRecord) => void;
    onTerminal?: (jobId: string) => void;
  },
}));
const net = vi.hoisted(() => {
  let online = true;
  const listeners = new Set<() => void>();
  return {
    get online() {
      return online;
    },
    setOnline(next: boolean) {
      online = next;
      listeners.forEach((fn) => fn());
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
});
const tauri = vi.hoisted(() => ({
  on: false,
  fail: false,
  delay: false,
  pending: [] as Array<(unlisten: () => void) => void>,
  handlers: new Map<string, (event: { payload: unknown }) => void>(),
}));

vi.mock("../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
}));

vi.mock("../hooks/useSidecarStatus", async () => {
  const React = await import("react");
  return {
    useSidecarStatus: () => {
      const online = React.useSyncExternalStore(
        (fn) => net.subscribe(fn),
        () => net.online,
        () => net.online,
      );
      return { online, engineReady: online };
    },
  };
});

vi.mock("../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: (opts: NonNullable<typeof stream.opts>) => {
    stream.opts = opts;
  },
}));

vi.mock("../platform/tauri", async () => {
  const actual = await vi.importActual<typeof import("../platform/tauri")>(
    "../platform/tauri",
  );
  return { ...actual, isTauri: () => tauri.on };
});

vi.mock("@tauri-apps/api/event", () => ({
  listen: (event: string, handler: (event: { payload: unknown }) => void) => {
    if (tauri.fail) return Promise.reject(new Error("no listen"));
    if (tauri.delay) {
      return new Promise<() => void>((resolve) => {
        tauri.pending.push(resolve);
      });
    }
    tauri.handlers.set(event, handler);
    return Promise.resolve(() => undefined);
  },
}));

function job(
  id: string,
  projectDir: string,
  status: JobRecord["status"] = "completed",
  extra: Partial<JobRecord> = {},
): JobRecord {
  return {
    id,
    command: "predict",
    params: { project_dir: projectDir },
    status,
    created_at: 10,
    updated_at: 20,
    started_at: status === "pending" ? null : 12,
    log: ["ready"],
    result: null,
    error: status === "failed" ? "boom" : null,
    progress: status === "running" ? 0.2 : null,
    ...extra,
  };
}

function Probe() {
  const { jobs, failedJobs, activeJob, loading, error, upsertJob, refresh, clearLocalJobs } =
    useJobsListContext();
  const optional = useJobsListOptional();
  return (
    <>
      <output data-ids>{jobs.map((row) => row.id).join(",")}</output>
      <output data-status>
        {jobs.map((row) => `${row.id}:${row.status}:${row.exit_code ?? ""}`).join(",")}
      </output>
      <output data-prog>{jobs.map((row) => row.progress ?? "").join(",")}</output>
      <output data-failed>{failedJobs.map((row) => row.id).join(",")}</output>
      <output data-active>{activeJob?.id ?? ""}</output>
      <output data-loading>{loading ? "1" : "0"}</output>
      <output data-err>{error ?? ""}</output>
      <output data-opt>{optional ? "yes" : "no"}</output>
      <button type="button" data-insert onClick={() => upsertJob(pending.current!)}>
        insert
      </button>
      <button type="button" data-refresh onClick={() => void refresh()}>
        refresh
      </button>
      <button type="button" data-clear onClick={() => clearLocalJobs()}>
        clear
      </button>
    </>
  );
}

class BoomBoundary extends Component<{ children: ReactNode }, { message: string }> {
  state = { message: "" };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    if (this.state.message) return <span data-boom>{this.state.message}</span>;
    return this.props.children;
  }
}

function Boom() {
  useJobsListContext();
  return <span>ok</span>;
}

const pending: { current: JobRecord | null } = { current: null };

function field(container: ParentNode, name: string) {
  return container.querySelector(`[data-${name}]`)?.textContent ?? "";
}

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

describe("JobsListContext coverage", () => {
  beforeEach(() => {
    fetchJobs.mockReset();
    pending.current = null;
    stream.opts = null;
    net.setOnline(true);
    tauri.on = false;
    tauri.fail = false;
    tauri.delay = false;
    tauri.pending = [];
    tauri.handlers = new Map();
    resetWorkspace();
  });

  afterEach(() => {
    resetWorkspace();
  });

  it("merges polls and patches, and clears the local list", async () => {
    fetchJobs.mockResolvedValue([
      job("run", "/proj/a", "running"),
      job("bad", "/proj/a", "failed"),
    ]);
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/a" pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    expect(field(view.container, "ids")).toBe("run,bad");
    expect(field(view.container, "active")).toBe("run");
    expect(field(view.container, "failed")).toBe("bad");
    expect(field(view.container, "opt")).toBe("yes");

    fetchJobs.mockResolvedValue([
      job("run", "/proj/a", "running", { progress: 0.8, log: ["ready"] }),
      job("bad", "/proj/a", "failed"),
    ]);
    await act(async () => {
      view.container.querySelector<HTMLButtonElement>("[data-refresh]")?.click();
    });
    await settle();
    expect(field(view.container, "prog")).toContain("0.8");

    fetchJobs.mockResolvedValue([
      job("run", "/proj/a", "running", { progress: 0.8, log: ["ready"] }),
      job("bad", "/proj/a", "failed"),
    ]);
    await act(async () => {
      view.container.querySelector<HTMLButtonElement>("[data-refresh]")?.click();
    });
    await settle();
    expect(field(view.container, "ids")).toBe("run,bad");

    act(() => {
      stream.opts?.onPatch("missing", (row) => ({ ...row, progress: 1 }));
      stream.opts?.onPatch("run", (row) => row);
    });
    expect(field(view.container, "prog")).toContain("0.8");
    act(() => {
      stream.opts?.onPatch("run", (row) => ({ ...row, progress: 0.91 }));
    });
    expect(field(view.container, "prog")).toContain("0.91");

    pending.current = job("run", "/proj/a", "running", { progress: 0.2, created_at: 10 });
    act(() => {
      view.container.querySelector<HTMLButtonElement>("[data-insert]")?.click();
    });
    expect(field(view.container, "prog")).toContain("0.91");
    pending.current = job("next", "/proj/a", "pending", { created_at: 50, progress: null });
    act(() => {
      view.container.querySelector<HTMLButtonElement>("[data-insert]")?.click();
    });
    expect(field(view.container, "ids")).toContain("next");

    const calls = fetchJobs.mock.calls.length;
    act(() => {
      stream.opts?.onTerminal?.("run");
    });
    await settle();
    expect(fetchJobs.mock.calls.length).toBeGreaterThan(calls);

    fetchJobs.mockRejectedValueOnce(new Error("jobs down"));
    await act(async () => {
      view.container.querySelector<HTMLButtonElement>("[data-refresh]")?.click();
    });
    await settle();
    expect(field(view.container, "err")).toContain("jobs down");
    act(() => {
      view.container.querySelector<HTMLButtonElement>("[data-clear]")?.click();
    });
    expect(field(view.container, "ids")).toBe("");
    expect(field(view.container, "err")).toBe("");
    view.unmount();
  });

  it("ignores a stale response, keeps jobs while offline, and drops a null scope", async () => {
    let releaseFirst: ((rows: JobRecord[]) => void) | null = null;
    let releaseSecond: ((rows: JobRecord[]) => void) | null = null;
    fetchJobs.mockImplementation(
      () =>
        new Promise<JobRecord[]>((resolve) => {
          if (!releaseFirst) releaseFirst = resolve;
          else releaseSecond = resolve;
        }),
    );
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/a" pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    await act(async () => {
      view.container.querySelector<HTMLButtonElement>("[data-refresh]")?.click();
    });
    await act(async () => {
      releaseFirst?.([job("old", "/proj/a")]);
      releaseSecond?.([job("new", "/proj/a")]);
      await Promise.resolve();
    });
    await settle();
    expect(field(view.container, "ids")).toBe("new");
    expect(field(view.container, "err")).toBe("");
    view.unmount();

    let rejectFirst: ((err: Error) => void) | null = null;
    let resolveSecond: ((rows: JobRecord[]) => void) | null = null;
    fetchJobs.mockReset();
    fetchJobs.mockImplementation(
      () =>
        new Promise<JobRecord[]>((resolve, reject) => {
          if (!rejectFirst) rejectFirst = reject;
          else resolveSecond = resolve;
        }),
    );
    const raced = renderWithProviders(
      <JobsListProvider projectDir="/proj/a" pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    await act(async () => {
      raced.container.querySelector<HTMLButtonElement>("[data-refresh]")?.click();
    });
    await act(async () => {
      resolveSecond?.([job("kept", "/proj/a")]);
      rejectFirst?.(new Error("stale"));
      await Promise.resolve();
    });
    await settle();
    expect(field(raced.container, "ids")).toBe("kept");
    expect(field(raced.container, "err")).toBe("");
    raced.unmount();
  });

  it("follows the workspace when no project prop is passed and polls while idle", async () => {
    fetchJobs.mockResolvedValue([job("a", "/proj/a", "completed")]);
    saveWorkspace({ activeProjectId: "a", projectDir: "/proj/a" });
    const view = renderWithProviders(
      <JobsListProvider pollMs={30}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    expect(fetchJobs).toHaveBeenCalledWith("/proj/a");
    const calls = fetchJobs.mock.calls.length;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(fetchJobs.mock.calls.length).toBeGreaterThan(calls);
    view.unmount();
  });

  it("keeps the list across a brief offline and clears it when the scope is null", async () => {
    net.setOnline(false);
    fetchJobs.mockResolvedValue([job("a", "/proj/a", "running")]);
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/a" pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    expect(fetchJobs).not.toHaveBeenCalled();
    expect(field(view.container, "loading")).toBe("0");
    act(() => net.setOnline(true));
    await settle();
    expect(field(view.container, "ids")).toBe("a");
    const calls = fetchJobs.mock.calls.length;
    act(() => net.setOnline(false));
    await settle();
    expect(field(view.container, "ids")).toBe("a");
    expect(fetchJobs.mock.calls.length).toBe(calls);
    view.unmount();

    function Scope() {
      const [dir, setDir] = useState<string | null>("/proj/a");
      return (
        <JobsListProvider projectDir={dir} pollMs={60_000}>
          <Probe />
          <button type="button" data-swap onClick={() => setDir(null)}>
            swap
          </button>
        </JobsListProvider>
      );
    }
    net.setOnline(true);
    fetchJobs.mockResolvedValue([job("a", "/proj/a")]);
    const scoped = renderWithProviders(<Scope />);
    await settle();
    expect(field(scoped.container, "ids")).toBe("a");
    act(() => {
      scoped.container.querySelector<HTMLButtonElement>("[data-swap]")?.click();
    });
    await settle();
    expect(field(scoped.container, "ids")).toBe("");
    pending.current = job("ghost", "/proj/a");
    act(() => {
      scoped.container.querySelector<HTMLButtonElement>("[data-insert]")?.click();
    });
    expect(field(scoped.container, "ids")).toBe("");
    scoped.unmount();

    const empty = renderWithProviders(
      <JobsListProvider projectDir={null} pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    expect(field(empty.container, "ids")).toBe("");
    empty.unmount();
  });

  it("cancels live jobs when the sidecar exits and requires the provider", async () => {
    tauri.on = true;
    fetchJobs.mockResolvedValue([
      job("run", "/proj/a", "running"),
      job("wait", "/proj/a", "pending"),
      job("done", "/proj/a", "completed"),
    ]);
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/a" pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      tauri.handlers.get("sidecar-exited")?.({ payload: "Sidecar process exited" });
    });
    expect(field(view.container, "status")).toContain("run:cancelled:130");
    expect(field(view.container, "status")).toContain("wait:cancelled:130");
    expect(field(view.container, "status")).toContain("done:completed:");
    view.unmount();

    tauri.delay = true;
    const late = renderWithProviders(
      <JobsListProvider projectDir="/proj/a" pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    late.unmount();
    const unlisten = vi.fn();
    await act(async () => {
      tauri.pending.forEach((resolve) => resolve(unlisten));
      await Promise.resolve();
    });
    expect(unlisten).toHaveBeenCalled();

    tauri.delay = false;
    tauri.fail = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken = renderWithProviders(
      <JobsListProvider projectDir="/proj/a" pollMs={60_000}>
        <Probe />
      </JobsListProvider>,
    );
    await settle();
    expect(warn).toHaveBeenCalled();
    broken.unmount();
    warn.mockRestore();

    function OptionalProbe() {
      const ctx = useJobsListOptional();
      return <span data-opt>{ctx ? "yes" : "no"}</span>;
    }
    const bare = renderWithProviders(
      <>
        <BoomBoundary>
          <Boom />
        </BoomBoundary>
        <OptionalProbe />
      </>,
    );
    expect(bare.container.querySelector("[data-boom]")?.textContent).toContain(
      "JobsListProvider",
    );
    expect(field(bare.container, "opt")).toBe("no");
    bare.unmount();
  });
});
