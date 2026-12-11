import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/projects", () => ({
  startProjectSyncTableJob: vi.fn(),
}));

vi.mock("./waitForJob", () => ({
  waitForJobTerminal: vi.fn(),
}));

import { startProjectSyncTableJob } from "../api/projects";
import { getFileChangeEpisode, setFileChangeEpisode } from "./fileChangeEpisode";
import { runProjectRecordingTableSync } from "./runProjectRecordingTableSync";
import { waitForJobTerminal } from "./waitForJob";

const start = vi.mocked(startProjectSyncTableJob);
const wait = vi.mocked(waitForJobTerminal);

beforeEach(() => {
  setFileChangeEpisode(null);
  start.mockReset();
  wait.mockReset();
});

describe("runProjectRecordingTableSync", () => {
  it("refuses a second update while the first is still running", async () => {
    let release: (job: { id: string; status: string }) => void = () => {};
    start.mockResolvedValue({
      id: "job-1",
      command: "create-recording-table",
      status: "running",
    } as never);
    wait.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );

    const first = runProjectRecordingTableSync("p1", "merge");
    await expect(runProjectRecordingTableSync("p1", "merge")).rejects.toThrow(
      /already being updated/,
    );
    expect(start).toHaveBeenCalledTimes(1);

    release({ id: "job-1", status: "completed" });
    await expect(first).resolves.toMatchObject({ status: "completed" });
    expect(getFileChangeEpisode()).toBeNull();
  });

  it("clears its strip when the job fails to start, then allows another update", async () => {
    start.mockRejectedValueOnce(new Error("offline"));
    await expect(runProjectRecordingTableSync("p1", "merge")).rejects.toThrow("offline");
    expect(getFileChangeEpisode()).toBeNull();

    start.mockResolvedValue({
      id: "job-2",
      command: "create-recording-table",
      status: "running",
    } as never);
    wait.mockResolvedValue({ id: "job-2", status: "completed" } as never);
    await expect(runProjectRecordingTableSync("p1", "merge")).resolves.toMatchObject({
      status: "completed",
    });
  });

  it("leaves a strip that was already showing", async () => {
    setFileChangeEpisode({ statusKey: "lab.tableSyncRunning", done: 1, total: 4 });
    start.mockResolvedValue({
      id: "job-3",
      command: "create-recording-table",
      status: "running",
    } as never);
    wait.mockResolvedValue({ id: "job-3", status: "completed" } as never);
    await runProjectRecordingTableSync("p1", "merge");
    expect(getFileChangeEpisode()).toEqual({
      statusKey: "lab.tableSyncRunning",
      done: 1,
      total: 4,
    });
    setFileChangeEpisode(null);
  });
});
