import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { ModelDetail, OrcaiModel } from "../api/models";
import { renderWithProviders } from "../test/render";
import { ModelsStudio } from "./ModelsStudio";

const trained: OrcaiModel = {
  id: "fjord-net",
  name: "Fjord Net",
  path: "/proj/Fjord/models/fjord-net",
  kind: "trained",
  calls: ["BR", "SS"],
  class_count: 2,
  description: "field model",
  monitor: "val_MBA",
  monitor_value: 0.7,
};

const builtin: OrcaiModel = {
  id: "orcai-isl-v1",
  name: "orcAI ISL",
  path: "/app/orcai-isl-v1",
  kind: "builtin",
  calls: ["SS"],
};

const detail: ModelDetail = {
  ...trained,
  files: [{ name: "model.keras", role: "weights" }],
  spectrogram: { sampling_rate: 22050 },
  model: { epochs: 30 },
  architecture: "cnn",
  shape: null,
  compatibility: {
    ok: false,
    checked: false,
    reason: "no_project_parameter",
    issues: [{ code: "calls", field: "calls", detail: "SS" }],
  },
  test: {
    dataset: "tvt",
    metrics_path: "/proj/Fjord/test/metrics.json",
    confusion_path: null,
    mba: 0.7,
    loss: 0.2,
    precision: 0.8,
    recall: 0.6,
    f1: 0.7,
    classes: [
      { label: "SS", precision: 0.9, recall: 0.8, f1: 0.85, total: 10 },
      { label: "BR", precision: null, recall: null, f1: null, total: 0 },
    ],
  },
};

describe("ModelsStudio", () => {
  it("shows a trained card, a builtin row, and an empty catalog", () => {
    const onSelect = vi.fn();
    const onUse = vi.fn();
    const onFinetune = vi.fn();
    const onTest = vi.fn();
    const onOpenFolder = vi.fn();
    const onImport = vi.fn();
    const onExport = vi.fn();
    const view = renderWithProviders(
      <MemoryRouter>
        <ModelsStudio
          models={[trained, builtin]}
          selectedId="fjord-net"
          detail={detail}
          activeModelId={trained.path}
          error="catalog note"
          notice="imported"
          compatUnchecked
          finetuneBlocked
          finetuneBlockedTitle="need recordings"
          onSelect={onSelect}
          onUse={onUse}
          onFinetune={onFinetune}
          onTest={onTest}
          onOpenFolder={onOpenFolder}
          onImport={onImport}
          onExport={onExport}
        />
      </MemoryRouter>,
    );
    expect(view.container.textContent).toContain("metrics.json");
    expect(view.container.textContent).toContain("SS");
    const row = view.container.querySelector("tr.jobs-table-row");
    act(() => row?.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
    expect(onSelect).toHaveBeenCalled();
    for (const selector of [
      ".models-card-use",
      "button",
    ]) {
      const button = view.container.querySelector(selector);
      act(() => (button as HTMLButtonElement | null)?.click());
    }
    for (const button of view.container.querySelectorAll("button")) {
      act(() => button.click());
    }
    expect(onUse).toHaveBeenCalled();
    expect(onImport).toHaveBeenCalled();
    view.unmount();

    const empty = renderWithProviders(
      <MemoryRouter>
        <ModelsStudio
          models={[]}
          selectedId={null}
          detail={null}
          detailLoading
          activeModelId={null}
          onSelect={onSelect}
          onUse={onUse}
          onFinetune={onFinetune}
          onTest={onTest}
          onOpenFolder={onOpenFolder}
          onImport={onImport}
          onExport={onExport}
        />
      </MemoryRouter>,
    );
    expect(empty.container.textContent).toMatch(/No models found|не найдены/);
    empty.unmount();
  });
});
