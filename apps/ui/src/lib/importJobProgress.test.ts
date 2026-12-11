import { describe, expect, it } from "vitest";
import type { JobRecord } from "../api/jobs";
import {
  importJobBarPercent,
  importJobDoneCount,
  importJobPathTotal,
} from "./importJobProgress";

function job(
  partial: Partial<JobRecord> & Pick<JobRecord, "command">,
): JobRecord {
  return {
    id: "j1",
    status: "running",
    progress: null,
    params: {},
    created_at: 0,
    updated_at: 0,
    log: [],
    ...partial,
  } as JobRecord;
}

describe("importJobProgress", () => {
  it("reads path total for import commands only", () => {
    expect(
      importJobPathTotal(
        job({ command: "import-audio", params: { paths: ["a", "b"] } }),
      ),
    ).toBe(2);
    expect(
      importJobPathTotal(
        job({
          command: "import-annotations",
          params: { paths: ["a.txt"] },
        }),
      ),
    ).toBe(1);
    expect(
      importJobPathTotal(job({ command: "predict", params: { paths: ["a"] } })),
    ).toBe(0);
  });

  it("maps progress fraction to done count and bar percent", () => {
    const base = job({
      command: "import-audio",
      params: { paths: ["a", "b", "c", "d"] },
      progress: 0,
    });
    expect(importJobDoneCount(base, 4)).toBe(0);
    expect(importJobBarPercent(base, 4)).toBe(0);

    const mid = { ...base, progress: 0.5 };
    expect(importJobDoneCount(mid, 4)).toBe(2);
    expect(importJobBarPercent(mid, 4)).toBe(50);

    const done = { ...base, progress: 1 };
    expect(importJobDoneCount(done, 4)).toBe(4);
    expect(importJobBarPercent(done, 4)).toBe(100);
  });
});
