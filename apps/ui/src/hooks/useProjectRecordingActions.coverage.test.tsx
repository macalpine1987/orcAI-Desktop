import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProjectRecord, ProjectRecordingTable } from "../api/projects";
import i18n from "../i18n";
import { coverageProject, coverageTableRow } from "../test/coverageFixtures";
import { renderWithProviders } from "../test/render";
import { useProjectRecordingActions } from "./useProjectRecordingActions";

const pickAudioFiles = vi.hoisted(() => vi.fn());
const pickAnnotationFiles = vi.hoisted(() => vi.fn());
const runProjectAudioImportJob = vi.hoisted(() => vi.fn());
const runProjectAnnotationsImportJob = vi.hoisted(() => vi.fn());
const deleteProjectRecordings = vi.hoisted(() => vi.fn());
const deleteProjectAnnotations = vi.hoisted(() => vi.fn());
const setProjectRecordingChannel = vi.hoisted(() => vi.fn());
const notes = vi.hoisted(() => ({
  error: vi.fn(),
  saved: vi.fn(),
  info: vi.fn(),
}));
const gate = vi.hoisted(() => ({ busy: true }));
const lab = vi.hoisted(() => ({
  presentJob: vi.fn(),
  selectJob: vi.fn(),
}));

vi.mock("../platform/dialog", async () => {
  const actual = await vi.importActual<typeof import("../platform/dialog")>(
    "../platform/dialog",
  );
  return {
    ...actual,
    pickAudioFiles: (...args: unknown[]) => pickAudioFiles(...args),
    pickAnnotationFiles: (...args: unknown[]) => pickAnnotationFiles(...args),
  };
});

vi.mock("../lib/importProjectAudio", async () => {
  const actual = await vi.importActual<typeof import("../lib/importProjectAudio")>(
    "../lib/importProjectAudio",
  );
  return {
    ...actual,
    runProjectAudioImportJob: (...args: unknown[]) => runProjectAudioImportJob(...args),
    formatPartialImportError: () => "partial",
  };
});

vi.mock("../lib/importProjectAnnotations", () => ({
  runProjectAnnotationsImportJob: (...args: unknown[]) =>
    runProjectAnnotationsImportJob(...args),
}));

vi.mock("../lab/LabJobContext", () => ({
  useLabJobOptional: () => lab,
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>(
    "../api/projects",
  );
  return {
    ...actual,
    deleteProjectRecordings: (...args: unknown[]) => deleteProjectRecordings(...args),
    deleteProjectAnnotations: (...args: unknown[]) => deleteProjectAnnotations(...args),
    setProjectRecordingChannel: (...args: unknown[]) =>
      setProjectRecordingChannel(...args),
  };
});

const job = {
  id: "job-import",
  command: "import-audio",
  params: { paths: ["/proj/Fjord/recordings/02.wav"] },
  status: "completed" as const,
  created_at: 1,
  updated_at: 2,
  log: [],
  result: null,
  error: null,
};

function Harness() {
  const [table, setTable] = useState<ProjectRecordingTable | null>({
    project_id: "p1",
    table_path: "/proj/Fjord/recording_table.csv",
    table_exists: true,
    updated_at: 1,
    columns: ["recording"],
    standard_columns: ["recording"],
    class_columns: [],
    calls: [],
    rows: [coverageTableRow()],
  });
  const [selected, setSelected] = useState(new Set<string>(["01.wav"]));
  const [error, setError] = useState<string | null>(null);
  const actions = useProjectRecordingActions({
    t: i18n.t.bind(i18n),
    detail: coverageProject() as ProjectRecord,
    table,
    selectedRows: selected,
    canModify: true,
    engineReady: true,
    beginBusy: () => gate.busy,
    endBusy: () => undefined,
    setError,
    setTable,
    setSelectedRows: setSelected,
    setDeleteFilesOpen: () => undefined,
    loadDetail: async () => coverageProject(),
    loadTable: async () => undefined,
    loadAnnotations: async () => undefined,
    refreshSummary: async () => undefined,
    syncAfterChange: async () => undefined,
    runTableSync: async () => undefined,
    trackJobInLab: () => undefined,
    notifySaved: notes.saved,
    notifyHeaderError: notes.error,
    notifyHeaderInfo: notes.info,
  });
  return (
    <div>
      <output data-channel>{table?.rows[0]?.channel}</output>
      <output data-error>{error ?? ""}</output>
      <button type="button" onClick={() => void actions.onAddWav()}>
        wav
      </button>
      <button type="button" onClick={() => void actions.onAddAnnotations()}>
        ann
      </button>
      <button type="button" onClick={() => void actions.onDeleteAnnotations(["01.txt"])}>
        del-ann
      </button>
      <button type="button" onClick={() => void actions.onConfirmDeleteFiles()}>
        del-wav
      </button>
      <button type="button" onClick={() => actions.onChannelChange("01.wav", 2)}>
        channel
      </button>
      <button type="button" onClick={() => void actions.importWavPaths(["notes.md"])}>
        junk-wav
      </button>
      <button type="button" onClick={() => void actions.importAnnotationPaths(["notes.md"])}>
        junk-ann
      </button>
      <button type="button" onClick={() => actions.toggleRow("01.wav")}>
        toggle
      </button>
    </div>
  );
}

describe("recording actions", () => {
  beforeEach(async () => {
    pickAudioFiles.mockResolvedValue(["/proj/Fjord/recordings/02.wav"]);
    pickAnnotationFiles.mockResolvedValue(["/proj/Fjord/annotations/01.txt"]);
    runProjectAudioImportJob.mockResolvedValue({ failed: [] });
    runProjectAnnotationsImportJob.mockResolvedValue({ failed: [] });
    deleteProjectRecordings.mockResolvedValue({ count: 1, job: job, removed_tables: [] });
    deleteProjectAnnotations.mockResolvedValue(undefined);
    setProjectRecordingChannel.mockResolvedValue(undefined);
    gate.busy = true;
    notes.error.mockClear();
    notes.saved.mockClear();
    notes.info.mockClear();
    lab.presentJob.mockClear();
    lab.selectJob.mockClear();
    await i18n.changeLanguage("ru");
  });

  it("imports, deletes, and saves a channel", async () => {
    const view = renderWithProviders(<Harness />);
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      )!;
      act(() => button.click());
    };
    click("wav");
    click("ann");
    click("del-ann");
    click("del-wav");
    click("channel");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(runProjectAudioImportJob).toHaveBeenCalled();
    expect(runProjectAnnotationsImportJob).toHaveBeenCalled();
    expect(deleteProjectRecordings).toHaveBeenCalled();
    expect(deleteProjectAnnotations).toHaveBeenCalled();
    expect(view.container.querySelector("[data-channel]")?.textContent).toBe("2");
    view.unmount();
  });

  it("reports a partial import, a rejected drop, and a failed delete", async () => {
    runProjectAudioImportJob.mockImplementation(async (_id, _paths, opts) => {
      const created = {
        ...job,
        command: "import-audio",
        params: { paths: ["/proj/Fjord/recordings/02.wav"] },
        progress: 1,
      };
      opts.onJobCreated(created);
      opts.onJobUpdate(created);
      return { failed: [{ path: "02.wav", error: "copy" }] };
    });
    runProjectAnnotationsImportJob.mockImplementation(async (_id, _paths, opts) => {
      opts.onJobCreated({
        ...job,
        command: "import-annotations",
        params: { paths: ["/proj/Fjord/annotations/01.txt"] },
      });
      return {
        failed: [],
        imported_count: 1,
        unpaired_imported_count: 1,
        added_calls: ["SS"],
      };
    });
    const view = renderWithProviders(<Harness />);
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      )!;
      act(() => button.click());
    };
    click("wav");
    click("ann");
    click("junk-wav");
    click("junk-ann");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(notes.error).toHaveBeenCalled();
    expect(notes.info).toHaveBeenCalled();
    expect(lab.presentJob).toHaveBeenCalled();

    deleteProjectRecordings.mockRejectedValueOnce(new Error("locked"));
    click("del-wav");
    setProjectRecordingChannel.mockRejectedValueOnce(new Error("channel"));
    click("channel");
    gate.busy = false;
    click("wav");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(view.container.querySelector("[data-error]")?.textContent).toMatch(/locked|channel/);
    view.unmount();
  });
});
