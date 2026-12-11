import { useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../api/jobs";
import { renderWithProviders } from "../test/render";
import { coverageJob } from "../test/coverageFixtures";
import { useJobsProgressStream } from "./useJobsProgressStream";

vi.mock("../lib/jobEventStream", async () => {
  const actual = await vi.importActual<typeof import("../lib/jobEventStream")>(
    "../lib/jobEventStream",
  );
  return {
    ...actual,
    connectJobEventStream: (
      _id: string,
      _since: number,
      handlers: {
        onLog: (payload: { type: string; line: string }) => void;
        onProgress: (payload: { progress: number }) => void;
        onStatus: (payload: { status: string }) => void;
        onSnapshot: (payload: { status: string; progress: number }) => void;
      },
    ) => {
      handlers.onLog({ type: "log", line: "epoch 1" });
      handlers.onProgress({ progress: 0.4 });
      handlers.onStatus({ status: "completed" });
      handlers.onSnapshot({ status: "completed", progress: 1 });
      return () => undefined;
    },
  };
});

function Harness() {
  const [status, setStatus] = useState("running");
  const [terminal, setTerminal] = useState("");
  useJobsProgressStream({
    online: true,
    jobs: [{ ...coverageJob("running"), id: "job-live", log: ["start"] } as JobRecord],
    onPatch: (_id, patch) => {
      const next = patch(coverageJob("running"));
      setStatus(next.status);
    },
    onTerminal: (id) => setTerminal(id),
  });
  return (
    <div>
      <span data-status>{status}</span>
      <span data-term>{terminal}</span>
    </div>
  );
}

describe("useJobsProgressStream", () => {
  it("patches a running job from the event stream and notices the finish", async () => {
    const view = renderWithProviders(<Harness />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("completed");
    expect(view.container.querySelector("[data-term]")?.textContent).toBe("job-live");
    view.unmount();
  });
});
