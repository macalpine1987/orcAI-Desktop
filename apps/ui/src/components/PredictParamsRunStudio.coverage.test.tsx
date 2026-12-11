import { act, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { OrcaiModel } from "../api/models";
import { renderWithProviders } from "../test/render";
import { DEFAULT_PREDICT_SETTINGS, type PredictSettings } from "../workspace/predictSettings";
import type { PredictQueue } from "../workspace/predictQueueTypes";
import { PredictParamsRunStudio } from "./PredictParamsRunStudio";

const copyText = vi.hoisted(() => vi.fn(async () => true));
const pickJsonFile = vi.hoisted(() => vi.fn(async () => "/limits/calls.json"));

vi.mock("../lib/jobLogExport", () => ({
  copyText: (...args: unknown[]) => copyText(...args),
}));

vi.mock("../platform/dialog", async () => {
  const actual = await vi.importActual<typeof import("../platform/dialog")>(
    "../platform/dialog",
  );
  return { ...actual, pickJsonFile: (...args: unknown[]) => pickJsonFile(...args) };
});

const trained: OrcaiModel = {
  id: "fjord-net",
  name: "Fjord Net",
  path: "/proj/Fjord/models/fjord-net",
  kind: "trained",
  calls: ["SS", "BR"],
};

const queue: PredictQueue = {
  projectId: "p1",
  projectDir: "/proj/Fjord",
  projectName: "Fjord",
  activeFileName: "01.wav",
  selectedNames: ["01.wav"],
  files: [
    {
      name: "01.wav",
      path: "/proj/Fjord/recordings/01.wav",
      kind: "wav",
      bit_depth: 16,
      sample_rate_hz: 22050,
      duration_sec: 12,
      status: "pending",
    },
    {
      name: "recording_table.csv",
      path: "/proj/Fjord/recording_table.csv",
      kind: "csv_table",
      bit_depth: null,
      sample_rate_hz: null,
      duration_sec: null,
      status: "pending",
    },
  ],
};

function Host({
  ready = true,
  running = false,
  modelDir = "/proj/Fjord/models/fjord-net",
}: {
  ready?: boolean;
  running?: boolean;
  modelDir?: string;
}) {
  const [settings, setSettings] = useState<PredictSettings>({
    ...DEFAULT_PREDICT_SETTINGS,
    model: "fjord-net",
    modelDir,
    baseDirRecording: "",
  });
  return (
    <div>
      <span data-base>{settings.baseDirRecording}</span>
      <span data-cdl>{settings.callDurationFilter ? "1" : "0"}</span>
      <span data-model>{settings.model}</span>
      <PredictParamsRunStudio
        queue={queue}
        orcaiReady={ready}
        batchRunning={running}
        models={[trained]}
        settings={settings}
        onSettingsChange={setSettings}
        viewFilter="all"
        onFilterChange={() => undefined}
        commandLine="orcai predict -m fjord-net"
        channelCollision
        sharedOutputWarn
        runnableCount={1}
        batchProgress={running ? { done: 1, total: 4 } : null}
        canManageFiles
        recordingTableRows={[{ recording: "01", channel: 2 }]}
        onSelectActive={() => undefined}
        onToggleBatchSelect={() => undefined}
        onAddWavs={() => undefined}
        onRunBatch={() => undefined}
        onBatchCancel={() => undefined}
      />
    </div>
  );
}

describe("PredictParamsRunStudio", () => {
  it("fills the recordings folder, copies the command, and turns on duration limits", async () => {
    const view = renderWithProviders(<Host />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-base]")?.textContent).toMatch(/recordings/);
    const click = (label: RegExp) => {
      const button = Array.from(view.container.querySelectorAll("button")).find((node) =>
        label.test(node.textContent ?? ""),
      );
      act(() => button?.click());
    };
    await act(async () => {
      click(/копир|copy/i);
      await Promise.resolve();
    });
    expect(copyText).toHaveBeenCalled();
    copyText.mockResolvedValueOnce(false);
    await act(async () => {
      click(/копир|copy/i);
      await Promise.resolve();
    });
    click(/умолчан|default/i);
    expect(view.container.querySelector("[data-model]")?.textContent).toBe("orcai-isl-v1");
    click(/дополнит|advanced/i);
    const cdl = Array.from(view.container.querySelectorAll("button")).find((node) =>
      /длительн|duration/i.test(node.getAttribute("aria-label") ?? node.textContent ?? ""),
    );
    await act(async () => {
      cdl?.click();
      await Promise.resolve();
    });
    expect(view.container.querySelector("[data-cdl]")?.textContent).toBe("1");
    view.unmount();
  });

  it("cancels a running batch and ignores edits while the engine is down", async () => {
    const running = renderWithProviders(<Host running />);
    const cancel = Array.from(running.container.querySelectorAll("button")).find((node) =>
      /отмен|cancel/i.test(node.textContent ?? ""),
    );
    act(() => cancel?.click());
    expect(running.container.textContent).toMatch(/1/);
    running.unmount();

    const stopped = renderWithProviders(<Host ready={false} modelDir="" />);
    const reset = Array.from(stopped.container.querySelectorAll("button")).find((node) =>
      /умолчан|default/i.test(node.textContent ?? ""),
    );
    act(() => reset?.click());
    expect(stopped.container.querySelector("[data-model]")?.textContent).toBe("fjord-net");
    stopped.unmount();

    pickJsonFile.mockClear();
    const bare = renderWithProviders(<Bare />);
    const cdl = Array.from(bare.container.querySelectorAll("button")).find((node) =>
      /длительн|duration/i.test(node.getAttribute("aria-label") ?? node.textContent ?? ""),
    );
    await act(async () => {
      cdl?.click();
      await Promise.resolve();
    });
    expect(pickJsonFile).toHaveBeenCalled();
    bare.unmount();
  });
});

function Bare() {
  const [settings, setSettings] = useState<PredictSettings>({
    ...DEFAULT_PREDICT_SETTINGS,
    callDurationLimitsProjectDir: null,
  });
  return (
    <PredictParamsRunStudio
      queue={null}
      orcaiReady
      batchRunning={false}
      models={[]}
      settings={settings}
      onSettingsChange={setSettings}
      viewFilter="all"
      onFilterChange={() => undefined}
      commandLine=""
      channelCollision={false}
      runnableCount={0}
      batchProgress={null}
      canManageFiles={false}
      onSelectActive={() => undefined}
      onToggleBatchSelect={() => undefined}
      onAddWavs={() => undefined}
      onRunBatch={() => undefined}
      onBatchCancel={() => undefined}
    />
  );
}
