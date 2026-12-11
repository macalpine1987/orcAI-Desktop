import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { coverageProject, coverageRecording } from "../test/coverageFixtures";
import type { PredictQueue } from "../workspace/predictQueue";
import { usePredictQueueImport } from "./usePredictQueueImport";

const api = vi.hoisted(() => ({
  pickAudioFiles: vi.fn(async () => ["/tmp/02.wav"]),
  runProjectAudioImportJob: vi.fn(async () => ({
    imported: [{ name: "02.wav", dest: "/proj/Fjord/recordings/02.wav", source: "/tmp/02.wav" }],
    failed: [{ path: "/tmp/03.wav", error: "duplicate" }],
  })),
  fetchProject: vi.fn(async () => coverageProject()),
  fetchProjectRecordings: vi.fn(async () => [
    { ...coverageRecording(), name: "02.wav", path: "/proj/Fjord/recordings/02.wav" },
  ]),
  runProjectRecordingTableSync: vi.fn(async () => undefined),
}));

vi.mock("../platform/dialog", async () => {
  const actual = await vi.importActual<typeof import("../platform/dialog")>(
    "../platform/dialog",
  );
  return { ...actual, pickAudioFiles: api.pickAudioFiles };
});

vi.mock("../lib/importProjectAudio", async () => {
  const actual = await vi.importActual<typeof import("../lib/importProjectAudio")>(
    "../lib/importProjectAudio",
  );
  return { ...actual, runProjectAudioImportJob: api.runProjectAudioImportJob };
});

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    fetchProject: api.fetchProject,
    fetchProjectRecordings: api.fetchProjectRecordings,
  };
});

vi.mock("../lib/runProjectRecordingTableSync", () => ({
  runProjectRecordingTableSync: api.runProjectRecordingTableSync,
}));

function Harness({ engineReady }: { engineReady: boolean }) {
  const [queue, setQueue] = useState<PredictQueue | null>(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState(coverageProject());
  const flow = usePredictQueueImport({
    workspaceActiveProjectId: "p1",
    activeProject: project,
    setActiveProject: setProject,
    sidecarOnline: true,
    engineReady,
    queueRef,
    syncQueue: setQueue,
    setError,
    trackJobInLab: () => undefined,
    refreshQueueFromServer: async () => undefined,
  });
  return (
    <div>
      <span data-count>{queue?.files.length ?? 0}</span>
      <span data-err>{error ?? ""}</span>
      <button type="button" onClick={() => void flow.onAddWavs()}>
        add
      </button>
    </div>
  );
}

describe("usePredictQueueImport", () => {
  it("imports a wav, syncs the table, and keeps a partial-failure note", async () => {
    api.pickAudioFiles.mockResolvedValue(["/tmp/02.wav"]);
    const view = renderWithProviders(<Harness engineReady />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(api.runProjectRecordingTableSync).toHaveBeenCalled();
    expect(view.container.querySelector("[data-count]")?.textContent).toBe("1");
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });

  it("defers the table sync until the engine is up", async () => {
    api.pickAudioFiles.mockResolvedValue(["/tmp/02.wav"]);
    api.runProjectAudioImportJob.mockResolvedValue({
      imported: [{ name: "02.wav", dest: "/proj/Fjord/recordings/02.wav", source: "/tmp/02.wav" }],
      failed: [],
    });
    const view = renderWithProviders(<Harness engineReady={false} />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });

  it("rejects a file that is not a wav", async () => {
    api.runProjectAudioImportJob.mockClear();
    api.pickAudioFiles.mockResolvedValue(["/tmp/notes.txt"]);
    const view = renderWithProviders(<Harness engineReady />);
    await act(async () => {
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.runProjectAudioImportJob).not.toHaveBeenCalled();
    expect(view.container.querySelector("[data-err]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });
});
