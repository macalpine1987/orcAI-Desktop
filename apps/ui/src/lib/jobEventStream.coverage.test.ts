import { afterEach, describe, expect, it } from "vitest";
import { coverageJob } from "../test/coverageFixtures";
import {
  connectJobEventStream,
  isTerminalJobStatus,
  jobEventsUrl,
  parseJobStreamPayload,
  patchJobFromStream,
} from "./jobEventStream";

class FakeEventSource {
  static last: FakeEventSource | null = null;
  url = "";
  listeners = new Map<string, (ev: MessageEvent<string>) => void>();
  onerror: (() => void) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.last = this;
  }

  addEventListener(type: string, fn: (ev: MessageEvent<string>) => void) {
    this.listeners.set(type, fn);
  }

  close() {
    this.closed = true;
  }

  emit(type: string, data: string) {
    this.listeners.get(type)?.(new MessageEvent(type, { data }));
  }
}

afterEach(() => {
  FakeEventSource.last = null;
  delete (globalThis as { EventSource?: unknown }).EventSource;
});

describe("job event stream", () => {
  it("parses payloads and patches status, progress, and log lines", () => {
    expect(parseJobStreamPayload("not-json")).toBeNull();
    expect(parseJobStreamPayload("null")).toBeNull();
    expect(parseJobStreamPayload("42")).toBeNull();
    expect(parseJobStreamPayload('{"type":"ping"}')?.type).toBe("ping");
    expect(jobEventsUrl("job a", -3)).toContain("since=0");
    expect(isTerminalJobStatus("completed")).toBe(true);
    expect(isTerminalJobStatus("running")).toBe(false);
    expect(isTerminalJobStatus(undefined)).toBe(false);

    const base = coverageJob("running");
    const ignored = patchJobFromStream(base, {
      type: "progress",
      status: "nope",
      progress: null,
      exit_code: null,
      error: null,
      started_at: Number.NaN,
    });
    expect(ignored.status).toBe("running");
    expect(ignored.progress).toBeNull();

    const appended = patchJobFromStream(base, {
      type: "log",
      line: "epoch 1",
      index: 1,
      status: "running",
      progress: 0.5,
      exit_code: 0,
      error: "late",
      started_at: 12,
    });
    expect(appended.log).toEqual(["ready", "epoch 1"]);
    expect(appended.progress).toBe(0.5);
    expect(appended.exit_code).toBe(0);
    expect(appended.error).toBe("late");
    expect(appended.started_at).toBe(12);

    const gapped = patchJobFromStream(base, {
      type: "log",
      line: "jump",
      index: 9,
    });
    expect(gapped.log.at(-1)).toBe("jump");

    const replaced = patchJobFromStream(base, {
      type: "log",
      line: "replaced",
      index: 0,
    });
    expect(replaced.log[0]).toBe("replaced");

    const same = patchJobFromStream(base, {
      type: "log",
      line: "ready",
      index: 0,
    });
    expect(same.log).toEqual(["ready"]);

    const stale = patchJobFromStream(
      { ...base, log_base: 4, log: ["kept"] },
      { type: "log", line: "old", index: 1 },
    );
    expect(stale.log).toEqual(["kept"]);

    const noIndex = patchJobFromStream(base, { type: "log", line: "tail" });
    expect(noIndex.log.at(-1)).toBe("tail");

    const done = patchJobFromStream(
      { ...coverageJob("pending"), progress: null, status: "pending" },
      { type: "status", status: "completed" },
    );
    expect(done.progress).toBe(1);
  });

  it("dispatches stream events and closes the source", () => {
    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource;
    const seen: string[] = [];
    const stop = connectJobEventStream("job-1", 2, {
      onLog: (payload) => seen.push(payload.line ?? ""),
      onProgress: () => seen.push("progress"),
      onStatus: () => seen.push("status"),
      onSnapshot: () => seen.push("snapshot"),
      onPing: () => seen.push("ping"),
      onError: () => seen.push("error"),
    });
    const es = FakeEventSource.last;
    expect(es?.url).toContain("/v1/jobs/job-1/events");
    es?.emit("log", "not-json");
    es?.emit("log", JSON.stringify({ type: "log", line: "epoch" }));
    es?.emit("progress", JSON.stringify({ type: "progress" }));
    es?.emit("status", JSON.stringify({ type: "status" }));
    es?.emit("snapshot", JSON.stringify({ type: "snapshot" }));
    es?.emit("ping", JSON.stringify({ type: "ping" }));
    es?.onerror?.();
    stop();
    expect(seen).toEqual(["epoch", "progress", "status", "snapshot", "ping", "error"]);
    expect(es?.closed).toBe(true);
  });
});
