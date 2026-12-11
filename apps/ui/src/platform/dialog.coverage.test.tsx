import { afterEach, describe, expect, it, vi } from "vitest";

const openDialog = vi.hoisted(() => vi.fn());
const saveDialog = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => openDialog(...args),
  save: (...args: unknown[]) => saveDialog(...args),
}));

import {
  basename,
  isAbsolutePath,
  pickAnnotationFiles,
  pickAudioFiles,
  pickCsvFile,
  pickCsvOutputFile,
  pickDirectory,
  pickJsonFile,
  pickJsonOutputFile,
  pickLabelOutputFile,
  pickRecordingFile,
} from "./dialog";

function asTauri() {
  Object.defineProperty(window, "__TAURI_INTERNALS__", {
    configurable: true,
    value: {},
  });
}

function clearTauri() {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
}

function stubInputClick(fire: "change" | "cancel", name: string) {
  const proto = window.HTMLInputElement.prototype;
  const original = proto.click;
  proto.click = function click(this: HTMLInputElement) {
    if (fire === "change") {
      const file = new window.File(["x"], name);
      Object.defineProperty(this, "files", { configurable: true, value: [file] });
      this.dispatchEvent(new window.Event("change"));
    } else {
      this.dispatchEvent(new window.Event("cancel"));
    }
  };
  return () => {
    proto.click = original;
  };
}

describe("file dialogs", () => {
  afterEach(() => {
    clearTauri();
    openDialog.mockReset();
    saveDialog.mockReset();
  });

  it("reads a path chosen in the desktop dialog", async () => {
    asTauri();
    openDialog.mockResolvedValueOnce("/rec/clip.wav");
    await expect(pickRecordingFile("wav-only")).resolves.toEqual({
      path: "/rec/clip.wav",
      kind: "wav",
    });
    openDialog.mockResolvedValueOnce("/rec/table.csv");
    await expect(pickRecordingFile()).resolves.toEqual({
      path: "/rec/table.csv",
      kind: "csv",
    });
    openDialog.mockResolvedValueOnce(null);
    await expect(pickRecordingFile()).resolves.toBeNull();
    openDialog.mockResolvedValueOnce(["/a.wav"]);
    await expect(pickRecordingFile()).resolves.toBeNull();

    openDialog.mockResolvedValueOnce("/t.csv");
    await expect(pickCsvFile("CSV", "/proj")).resolves.toBe("/t.csv");
    openDialog.mockResolvedValueOnce("/limits.json");
    await expect(pickJsonFile()).resolves.toBe("/limits.json");
    openDialog.mockResolvedValueOnce("/proj/data");
    await expect(pickDirectory("Folder", "/proj")).resolves.toBe("/proj/data");
    openDialog.mockResolvedValueOnce(["/a.wav", "/b.wav"]);
    await expect(pickAudioFiles()).resolves.toEqual(["/a.wav", "/b.wav"]);
    openDialog.mockResolvedValueOnce("/only.wav");
    await expect(pickAudioFiles()).resolves.toEqual(["/only.wav"]);
    openDialog.mockResolvedValueOnce(null);
    await expect(pickAnnotationFiles()).resolves.toEqual([]);

    saveDialog.mockResolvedValueOnce("/out/labels.txt");
    await expect(pickLabelOutputFile("Save", "/out/labels.txt")).resolves.toBe(
      "/out/labels.txt",
    );
    saveDialog.mockResolvedValueOnce(null);
    await expect(pickCsvOutputFile()).resolves.toBeNull();
    saveDialog.mockResolvedValueOnce("/out/params.json");
    await expect(pickJsonOutputFile()).resolves.toBe("/out/params.json");
  });

  it("falls back to the browser file input outside the desktop shell", async () => {
    const restore = stubInputClick("change", "clip.wav");
    await expect(pickRecordingFile("wav-only")).resolves.toEqual({
      path: "clip.wav",
      kind: "wav",
    });
    restore();
    const restoreCsv = stubInputClick("change", "table.csv");
    await expect(pickRecordingFile()).resolves.toEqual({
      path: "table.csv",
      kind: "csv",
    });
    restoreCsv();
    const restoreCancel = stubInputClick("cancel", "clip.wav");
    await expect(pickRecordingFile()).resolves.toBeNull();
    restoreCancel();
    const restoreAudio = stubInputClick("change", "herd.wav");
    await expect(pickAudioFiles()).resolves.toEqual(["herd.wav"]);
    restoreAudio();
    const restoreTxt = stubInputClick("change", "01.txt");
    await expect(pickAnnotationFiles()).resolves.toEqual([]);
    restoreTxt();
    await expect(pickDirectory()).resolves.toBeNull();
    await expect(pickCsvFile()).resolves.toBeNull();
  });

  it("classifies paths", () => {
    expect(basename("/proj/Fjord/01.wav")).toBe("01.wav");
    expect(basename("01.wav")).toBe("01.wav");
    expect(isAbsolutePath("/proj/a")).toBe(true);
    expect(isAbsolutePath("C:\\rec\\a.wav")).toBe(true);
    expect(isAbsolutePath("rec/a.wav")).toBe(false);
    expect(isAbsolutePath("")).toBe(false);
  });
});
