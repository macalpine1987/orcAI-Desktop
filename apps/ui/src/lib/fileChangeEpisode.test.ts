import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  episodeBarPercent,
  getFileChangeEpisode,
  setFileChangeEpisode,
} from "./fileChangeEpisode";

const actionsSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../hooks/useProjectRecordingActions.ts"),
  "utf8",
);

describe("fileChangeEpisode", () => {
  afterEach(() => {
    setFileChangeEpisode(null);
  });

  it("starts at 0% and advances by done/total", () => {
    const episode = {
      statusKey: "lab.importAudioRunning",
      done: 0,
      total: 4,
    };
    expect(episodeBarPercent(episode)).toBe(0);
    expect(episodeBarPercent({ ...episode, done: 2 })).toBe(50);
    expect(episodeBarPercent({ ...episode, done: 4 })).toBe(100);
  });

  it("publishes the active episode and clears it", () => {
    setFileChangeEpisode({
      statusKey: "lab.tableSyncRunning",
      done: 1,
      total: 3,
    });
    expect(getFileChangeEpisode()?.statusKey).toBe("lab.tableSyncRunning");
    setFileChangeEpisode(null);
    expect(getFileChangeEpisode()).toBeNull();
  });

  it("import and delete keep the console collapsed", () => {
    expect(actionsSource).not.toContain("setDefaultDockMode");
    expect(actionsSource).toContain("presentJob");
    expect(actionsSource).toContain("lab.importAudioRunning");
    expect(actionsSource).toContain("lab.importAnnotationsRunning");
    expect(actionsSource).toContain("lab.tableSyncRunning");
    expect(actionsSource).toContain("lab.tableRemoved");
  });
});
