import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { emptyDraft, FACTORY_HPS } from "./defaults";
import { TrainWizardHpsModal } from "./TrainWizardHpsModal";
import { TrainWizardSnippetCalcModal } from "./TrainWizardSnippetCalcModal";

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>("../api/projects");
  return {
    ...actual,
    calculateProjectSnippets: vi.fn(async () => ({
      project_id: "p1",
      source: "estimate",
      batch_size: 32,
      recordings_annotated: 2,
      recordings_used: 2,
      recordings_too_short: 0,
      recordings_no_duration: 0,
      snippet_table: { exists: false, matches_params: false },
      safety_margin: 1,
      splits: {
        train: { total: 120, labelled: 100, kept: 90, measured: null, available: 90, max: 4, suggested: 4 },
        val: { total: 30, labelled: 20, kept: 18, measured: null, available: 18, max: 2, suggested: 2 },
        test: { total: 30, labelled: 20, kept: 18, measured: null, available: 18, max: 2, suggested: 2 },
      },
    })),
  };
});

describe("train wizard modals", () => {
  it("opens the hyperparameter and snippet calculators", async () => {
    const onSave = vi.fn();
    const onApply = vi.fn();
    const view = renderWithProviders(
      <>
        <TrainWizardHpsModal
          open
          hps={FACTORY_HPS}
          fileRel="default_hps_parameter.json"
          onClose={() => undefined}
          onSave={onSave}
        />
        <TrainWizardSnippetCalcModal
          open
          projectId="p1"
          draft={emptyDraft("Fjord")}
          onClose={() => undefined}
          onApply={onApply}
        />
      </>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(document.body.textContent).toContain("Hyperparameter");
    expect(
      Array.from(document.body.querySelectorAll("input")).some((node) =>
        (node as HTMLInputElement).value.includes("64"),
      ),
    ).toBe(true);
    const save = Array.from(document.body.querySelectorAll("button")).find((node) =>
      /Сохранить|Save/.test(node.textContent ?? ""),
    );
    if (save) act(() => save.click());
    view.unmount();
  });
});
