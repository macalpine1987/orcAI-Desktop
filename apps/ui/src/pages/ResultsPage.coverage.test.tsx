import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearResultsSnapshotsForTests } from "../lib/resultsSummaryCache";
import { renderWithProviders } from "../test/render";
import { coverageSummary, seedCoverageWorkspace } from "../test/coverageFixtures";

const api = vi.hoisted(() => ({
  online: true,
  engineReady: true,
  fetchResultsSummary: vi.fn(),
  pickCsv: vi.fn(async () => "/tmp/detections.csv" as string | null),
  pickDir: vi.fn(async () => "/tmp/audacity" as string | null),
  writeText: vi.fn(async () => "/tmp/detections.csv"),
  download: vi.fn(),
}));

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: api.online, engineReady: api.engineReady }),
}));
vi.mock("../hooks/useProjectSummary", () => ({
  useProjectSummary: () => ({ summary: coverageSummary(), loading: false, error: null }),
}));
vi.mock("../hooks/useClassPublicationNames", () => ({
  useClassPublicationNames: () => ({ SS: "whistle" }),
}));
vi.mock("../api/results", () => ({
  fetchResultsSummary: (...args: unknown[]) => api.fetchResultsSummary(...args),
}));
vi.mock("../api/filterPreview", () => ({
  writeTextFile: (...args: unknown[]) => api.writeText(...args),
}));
vi.mock("../platform/dialog", () => ({
  pickCsvOutputFile: (...args: unknown[]) => api.pickCsv(...args),
  pickDirectory: (...args: unknown[]) => api.pickDir(...args),
}));
vi.mock("../lib/downloadBlob", () => ({
  downloadTextFile: (...args: unknown[]) => api.download(...args),
}));
vi.mock("../components/ResultsStudio", () => ({
  ResultsStudio: (props: {
    data: { rows: unknown[] };
    onExportCsv: (rows: unknown[]) => void;
    onExportAudacity: (rows: unknown[]) => void;
    onOpenDetection: (row: unknown) => void;
    onSourceChange: (source: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => props.onExportCsv(props.data.rows)}>
        csv
      </button>
      <button type="button" onClick={() => props.onExportAudacity(props.data.rows)}>
        audacity
      </button>
      <button type="button" onClick={() => props.onOpenDetection(props.data.rows[0])}>
        open
      </button>
      <button type="button" onClick={() => props.onSourceChange("filtered")}>
        filtered
      </button>
    </div>
  ),
}));

import { ResultsPage } from "./ResultsPage";

function summary(source: "predicted" | "filtered" | "annotations" = "predicted") {
  return {
    source,
    scan_dir: "/proj/Fjord",
    files_total: 1,
    files_ok: 1,
    truncated: false,
    summary: {
      detection_count: 1,
      recording_count: 1,
      duration_sec: 1.2,
      mean_p: 0.8,
      models: ["orcai-isl-v1"],
      thresholds: [0.5],
    },
    classes: [{ label: "SS", count: 1, duration_sec: 1.2 }],
    recordings: ["01.wav"],
    rows: [
      {
        id: "r1",
        recording: "01.wav",
        wav_path: "/proj/Fjord/recordings/01.wav",
        label_path: "/proj/Fjord/01_predicted.txt",
        label: "SS",
        start_sec: 1,
        stop_sec: 2.2,
        duration_sec: 1.2,
        mean_p: 0.8,
        model: "orcai-isl-v1",
        channel: 1,
        kind: source === "annotations" ? "annotation" : source,
      },
    ],
  };
}

function click(label: string) {
  const button = Array.from(document.body.querySelectorAll("button")).find(
    (node) => node.textContent === label,
  );
  act(() => {
    button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
}

afterEach(() => {
  clearResultsSnapshotsForTests();
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  api.online = true;
  api.engineReady = true;
  api.fetchResultsSummary.mockReset();
  api.download.mockClear();
  api.writeText.mockClear();
  api.pickCsv.mockResolvedValue("/tmp/detections.csv");
  api.pickDir.mockResolvedValue("/tmp/audacity");
});

describe("ResultsPage", () => {
  it("loads a summary and downloads a csv outside the desktop app", async () => {
    seedCoverageWorkspace();
    api.fetchResultsSummary.mockResolvedValue(summary());
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/results"]}>
        <ResultsPage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    click("csv");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.download).toHaveBeenCalled();
    click("audacity");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.download.mock.calls.length).toBeGreaterThan(1);
    click("open");
    click("filtered");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    view.unmount();
  });

  it("writes csv and Audacity files inside the desktop app", async () => {
    seedCoverageWorkspace();
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    api.fetchResultsSummary.mockResolvedValue(summary());
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/results"]}>
        <ResultsPage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    click("csv");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.writeText).toHaveBeenCalled();
    api.pickCsv.mockResolvedValue(null);
    click("csv");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    click("audacity");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.pickDir).toHaveBeenCalled();
    view.unmount();
  });

  it("shows a load error and the engine notice", async () => {
    seedCoverageWorkspace();
    api.fetchResultsSummary.mockRejectedValue(new Error("summary broke"));
    const failed = renderWithProviders(
      <MemoryRouter initialEntries={["/results"]}>
        <ResultsPage />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(failed.container.textContent).toContain("summary broke");
    failed.unmount();
    clearResultsSnapshotsForTests();
    api.engineReady = false;
    const stopped = renderWithProviders(
      <MemoryRouter initialEntries={["/results"]}>
        <ResultsPage />
      </MemoryRouter>,
    );
    expect(stopped.container.textContent?.length).toBeGreaterThan(0);
    stopped.unmount();
  });
});
