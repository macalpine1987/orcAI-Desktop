import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n, { i18nReady } from "../i18n";
import {
  prepareAnnotationImportDropPaths,
  prepareWavImportDropPaths,
} from "./prepareImportDropPaths";

vi.mock("../platform/collectMatchingFiles", () => ({
  collectMatchingFiles: vi.fn(),
}));

import { collectMatchingFiles } from "../platform/collectMatchingFiles";

const collectMock = vi.mocked(collectMatchingFiles);

beforeAll(async () => {
  await i18nReady;
});

function t(lng: "ru" | "en") {
  return (key: string, options?: Record<string, unknown>) =>
    i18n.t(key, { lng, ...options });
}

describe("prepareWavImportDropPaths", () => {
  it("imports wavs from a mixed folder without listing junk", async () => {
    collectMock.mockResolvedValueOnce({
      files: ["/data/a.wav", "/data/nested/b.WAV"],
      dirs: ["/data"],
      topLevelFiles: [],
    });
    const result = await prepareWavImportDropPaths(["/data"], t("ru"));
    expect(result.paths.map((p) => p.split("/").pop())).toEqual([
      "a.wav",
      "b.WAV",
    ]);
    expect(result.notice).toBeNull();
  });

  it("reports an empty folder in the header notice", async () => {
    collectMock.mockResolvedValueOnce({
      files: [],
      dirs: ["/Sessions/Trip"],
      topLevelFiles: [],
    });
    const result = await prepareWavImportDropPaths(["/Sessions/Trip"], t("ru"));
    expect(result.paths).toEqual([]);
    expect(result.notice).toBe('В папке «Trip» нет файлов WAV.');
  });

  it("keeps top-level reject notice when importing mixed loose files", async () => {
    collectMock.mockResolvedValueOnce({
      files: ["/rec/a.wav"],
      dirs: [],
      topLevelFiles: ["/rec/a.wav", "/rec/noise.mp3"],
    });
    const result = await prepareWavImportDropPaths(
      ["/rec/a.wav", "/rec/noise.mp3"],
      t("ru"),
    );
    expect(result.paths).toEqual(["/rec/a.wav"]);
    expect(result.notice).toContain("noise.mp3");
  });
});

describe("prepareAnnotationImportDropPaths", () => {
  it("imports txt from a folder and ignores other formats", async () => {
    // Host collect returns extension matches only.
    collectMock.mockResolvedValueOnce({
      files: ["/ann/clip.txt"],
      dirs: ["/ann"],
      topLevelFiles: [],
    });
    const result = await prepareAnnotationImportDropPaths(["/ann"], t("en"));
    expect(result.paths).toEqual(["/ann/clip.txt"]);
    expect(result.notice).toBeNull();
  });

  it("prefers predict-export rename notice over empty-folder text", async () => {
    collectMock.mockResolvedValueOnce({
      files: ["/ann/clip_predicted.txt"],
      dirs: ["/ann"],
      topLevelFiles: [],
    });
    const result = await prepareAnnotationImportDropPaths(["/ann"], t("ru"));
    expect(result.paths).toEqual([]);
    expect(result.notice).toContain("clip.txt");
    expect(result.notice).not.toContain("нет файлов аннотаций");
  });

  it("reports empty annotation folder", async () => {
    collectMock.mockResolvedValueOnce({
      files: [],
      dirs: ["/labels"],
      topLevelFiles: [],
    });
    const result = await prepareAnnotationImportDropPaths(["/labels"], t("en"));
    expect(result.paths).toEqual([]);
    expect(result.notice).toBe(
      'The folder "labels" contains no .txt annotation files.',
    );
  });
});
