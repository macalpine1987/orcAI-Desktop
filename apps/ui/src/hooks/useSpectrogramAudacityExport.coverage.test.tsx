import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { useSpectrogramAudacityExport } from "./useSpectrogramAudacityExport";

const api = vi.hoisted(() => ({
  save: vi.fn(async () => "/tmp/labels_audacity.txt" as string | null),
  exportLabels: vi.fn(async () => ({
    content: "0\t1\tSS",
    suggested_name: "labels_audacity.txt",
    output_path: "",
  })),
  download: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  save: (...args: unknown[]) => api.save(...args),
}));
vi.mock("../api/labels", () => ({
  exportAudacityLabels: (...args: unknown[]) => api.exportLabels(...args),
}));
vi.mock("../lib/downloadBlob", () => ({
  downloadTextFile: (...args: unknown[]) => api.download(...args),
}));

const slot: { run: () => Promise<void> } = { run: async () => undefined };

function Probe({ labelPath }: { labelPath: string | null }) {
  const [, setTick] = useState(0);
  const model = useSpectrogramAudacityExport({
    labelPath,
    wavPath: "/proj/01.wav",
    channel: 1,
    orcaiParameter: "/proj/p.json",
  });
  slot.run = async () => {
    await model.onExportAudacity();
    setTick((n) => n + 1);
  };
  return createElement("span", null, `${model.exporting ? "busy" : "idle"}:${model.exportMsg ?? ""}`);
}

async function runExport() {
  await act(async () => {
    await slot.run();
  });
}

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  api.save.mockReset();
  api.save.mockResolvedValue("/tmp/labels_audacity.txt");
  api.exportLabels.mockReset();
  api.download.mockReset();
});

describe("useSpectrogramAudacityExport", () => {
  it("downloads label text outside the desktop app", async () => {
    api.exportLabels.mockResolvedValue({
      content: "0\t1\tSS",
      suggested_name: "labels_audacity.txt",
      output_path: "",
    });
    const view = renderWithProviders(createElement(Probe, { labelPath: "/proj/01_predicted.txt" }));
    await runExport();
    expect(api.download).toHaveBeenCalled();
    expect(view.container.textContent).toMatch(/downloaded|скач/i);
    view.unmount();
  });

  it("writes a chosen path inside Tauri and ignores a cancelled dialog", async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    api.exportLabels.mockResolvedValue({
      content: "",
      suggested_name: "labels_audacity.txt",
      output_path: "/tmp/labels_audacity.txt",
    });
    const view = renderWithProviders(createElement(Probe, { labelPath: "/proj/01_predicted.txt" }));
    await runExport();
    expect(view.container.textContent).toContain("/tmp/labels_audacity.txt");
    api.save.mockResolvedValue(null);
    api.exportLabels.mockClear();
    await runExport();
    expect(api.exportLabels).not.toHaveBeenCalled();
    view.unmount();
  });

  it("shows an export error and skips an empty label path", async () => {
    api.exportLabels.mockRejectedValue(new Error("export broke"));
    const view = renderWithProviders(createElement(Probe, { labelPath: "/proj/01_predicted.txt" }));
    await runExport();
    expect(view.container.textContent).toContain("export broke");
    view.unmount();
    api.exportLabels.mockClear();
    const empty = renderWithProviders(createElement(Probe, { labelPath: null }));
    await runExport();
    expect(api.exportLabels).not.toHaveBeenCalled();
    empty.unmount();
  });
});
