import { describe, expect, it } from "vitest";
import type { ResultsSummaryResponse } from "../api/results";
import {
  RESULTS_SUMMARY_TTL_MS,
  clearResultsSnapshotsForTests,
  dropResultsSnapshotsForDirs,
  readResultsSnapshot,
  rememberResultsSnapshot,
  resultsDirsAfterLabelJobs,
  resultsSnapshotIsFresh,
  resultsSnapshotKey,
  resultsSnapshotRevision,
  type ResultsLabelJob,
  type ResultsSnapshotEntry,
} from "./resultsSummaryCache";

function stubRes(): ResultsSummaryResponse {
  return {
    source: "predicted",
    scan_dir: "/p",
    files_total: 0,
    files_ok: 0,
    files_failed: 0,
    truncated: false,
    summary: {
      detection_count: 0,
      recording_count: 0,
      duration_sec: 0,
      mean_p: null,
      models: [],
      thresholds: [],
    },
    classes: [],
    recordings: [],
    rows: [],
  };
}

describe("resultsSnapshotIsFresh", () => {
  it("is false for missing entry", () => {
    expect(resultsSnapshotIsFresh(undefined)).toBe(false);
  });

  it("is true within TTL and false after", () => {
    const entry: ResultsSnapshotEntry = {
      res: stubRes(),
      fetchedAt: 1_000,
    };
    expect(resultsSnapshotIsFresh(entry, 1_000 + RESULTS_SUMMARY_TTL_MS - 1)).toBe(
      true,
    );
    expect(resultsSnapshotIsFresh(entry, 1_000 + RESULTS_SUMMARY_TTL_MS)).toBe(
      false,
    );
  });
});

function labelJob(
  id: string,
  command: string,
  status: ResultsLabelJob["status"],
  projectDir = "/proj",
): ResultsLabelJob {
  return { id, command, status, params: { project_dir: projectDir } };
}

describe("resultsDirsAfterLabelJobs", () => {
  it("ignores the first list, including finished recognition", () => {
    const { dirs, next } = resultsDirsAfterLabelJobs(
      new Map(),
      [labelJob("a", "predict", "completed")],
      false,
    );
    expect(dirs).toEqual([]);
    expect(next.get("a")).toBe("completed");
  });

  it("names the project when recognition or filter becomes terminal", () => {
    const previous = new Map<string, ResultsLabelJob["status"]>([
      ["p", "running"],
      ["f", "pending"],
    ]);
    const { dirs } = resultsDirsAfterLabelJobs(
      previous,
      [
        labelJob("p", "predict", "completed", "/proj/"),
        labelJob("f", "filter-predictions", "failed", "/proj"),
        labelJob("t", "train", "completed", "/other"),
      ],
      true,
    );
    expect(dirs).toEqual(["/proj"]);
  });

  it("does not name a job that was already terminal", () => {
    const previous = new Map<string, ResultsLabelJob["status"]>([
      ["p", "completed"],
    ]);
    const { dirs } = resultsDirsAfterLabelJobs(
      previous,
      [labelJob("p", "predict", "completed")],
      true,
    );
    expect(dirs).toEqual([]);
  });

  it("uses the fallback folder when the job has no project_dir", () => {
    const { dirs } = resultsDirsAfterLabelJobs(
      new Map([["p", "running"]]),
      [{ id: "p", command: "predict", status: "cancelled", params: {} }],
      true,
      "/proj/a/",
    );
    expect(dirs).toEqual(["/proj/a"]);
  });
});

describe("dropResultsSnapshotsForDirs", () => {
  it("forgets that folder and bumps the revision", () => {
    clearResultsSnapshotsForTests();
    const key = resultsSnapshotKey("p1", "/proj", "predicted");
    rememberResultsSnapshot(key, stubRes());
    expect(resultsSnapshotRevision()).toBe(0);
    dropResultsSnapshotsForDirs(["/proj/"]);
    expect(readResultsSnapshot(key)).toBeUndefined();
    expect(resultsSnapshotRevision()).toBe(1);
    clearResultsSnapshotsForTests();
  });
});
