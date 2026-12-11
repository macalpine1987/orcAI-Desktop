import { act, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { renderWithProviders } from "../test/render";
import { emptyDraft } from "./defaults";
import { TrainWizardDataStep } from "./TrainWizardDataStep";
import type { ClassStatRow, TrainWizardDraft } from "./types";

function invokeClick(node: HTMLElement) {
  const key = Object.keys(node).find((name) => name.startsWith("__reactProps$"));
  const props = key
    ? (node as unknown as Record<string, { onClick?: (event: { preventDefault: () => void }) => void }>)[key]
    : null;
  act(() => {
    props?.onClick?.({ preventDefault() {} });
  });
}

function classes(): ClassStatRow[] {
  return [
    { id: "BR", count: 4, recordings: 2, duration_sec: 0, coverage: 0.2, selected: true },
    { id: "SS", count: 8, recordings: 3, duration_sec: 3660, coverage: 1.4, selected: false },
    { id: "wh", count: 1, recordings: 1, duration_sec: 90, coverage: -0.2, selected: true },
  ];
}

function Host({
  rows = classes(),
  fileExists = true,
  rules = 0,
  editable = true,
  disabled = [] as ClassStatRow[],
}: {
  rows?: ClassStatRow[];
  fileExists?: boolean;
  rules?: number;
  editable?: boolean;
  disabled?: ClassStatRow[];
}) {
  const [draft, setDraft] = useState<TrainWizardDraft>(() => ({
    ...emptyDraft("Fjord"),
    classes: rows,
    recordingTableRel: "recording_table.csv",
    annotationsRel: "annotations",
    equivalencesRel: "call_equivalences.json",
  }));
  const [picker, setPicker] = useState<string | null>(null);
  const [colors, setColors] = useState<Record<string, string>>({ WH: "#abcdef" });
  const [synonyms, setSynonyms] = useState<Record<string, string[]>>({ BR: ["alias"] });
  const [browsed, setBrowsed] = useState("");
  return (
    <div>
      <output data-selected>{draft.classes.filter((row) => row.selected).map((row) => row.id).join(",")}</output>
      <output data-picker>{picker ?? ""}</output>
      <output data-colors>{JSON.stringify(colors)}</output>
      <output data-syn>{(synonyms.BR ?? []).join(",")}</output>
      <output data-browse>{browsed}</output>
      <TrainWizardDataStep
        draft={draft}
        setDraft={setDraft}
        projectDir="/proj/Fjord"
        totalRec={3}
        annotated={2}
        skippedRec={1}
        selectedCalls={draft.classes.filter((row) => row.selected).map((row) => row.id)}
        disabledClasses={disabled}
        synonymRuleCount={rules}
        equivalencesFileExists={fileExists}
        synonymsByClass={synonyms}
        classColorOverrides={colors}
        colorsEditable={editable}
        colorPickerFor={picker}
        setColorPickerFor={setPicker}
        setClassColor={(id, color) => {
          setColors((prev) => {
            const next = { ...prev };
            if (!color) {
              delete next[id];
              delete next[id.toUpperCase()];
              return next;
            }
            next[id] = color;
            return next;
          });
        }}
        commitClassSynonyms={(id, next) => setSynonyms((prev) => ({ ...prev, [id]: next }))}
        browsePath={(field) => setBrowsed(field)}
      />
    </div>
  );
}

describe("TrainWizardDataStep coverage", () => {
  it("browses paths, toggles a class, and paints a custom color", async () => {
    await i18n.changeLanguage("ru");
    const view = renderWithProviders(
      <Host rules={2} disabled={[{ id: "XX", count: 3, recordings: 1, duration_sec: 0, coverage: 0, selected: false }]} />,
    );
    expect(view.container.textContent).toContain(
      i18n.t("wizard.equivalencesHintConfigured", { count: 2 }),
    );
    expect(view.container.textContent).toContain(i18n.t("wizard.durationHm", { h: 1, m: 1 }));
    expect(view.container.textContent).toContain("—");
    expect(view.container.textContent).toContain(i18n.t("wizard.classDisabled", { name: "XX", count: 3, recordings: 1 }));
    expect(view.container.querySelector(".is-warn")).toBeTruthy();
    expect(view.container.querySelector(".is-custom")).toBeTruthy();

    const browse = view.container.querySelectorAll("button.settings-path-btn");
    act(() => browse[0]?.click());
    expect(view.container.querySelector("[data-browse]")?.textContent).toContain("recordingTableRel");

    const checkbox = view.container.querySelector("input[type=checkbox]") as HTMLInputElement;
    act(() => checkbox.click());
    expect(view.container.querySelector("[data-selected]")?.textContent).not.toContain("BR");

    const swatch = view.container.querySelector("button.tw-class-swatch") as HTMLButtonElement;
    act(() => swatch.click());
    expect(view.container.querySelector("[data-picker]")?.textContent).toBe("BR");
    const preset = view.container.querySelector("button.tw-color-swatch-opt") as HTMLButtonElement;
    act(() => preset.click());
    expect(view.container.querySelector("[data-colors]")?.textContent).toContain(preset.title);
    expect(view.container.querySelector(".tw-color-pop")).toBeNull();

    act(() => (view.container.querySelector("button.tw-class-swatch") as HTMLButtonElement).click());
    const reset = view.container.querySelector("button.tw-color-reset") as HTMLButtonElement;
    expect(reset.disabled).toBe(false);
    act(() => reset.click());
    expect(view.container.querySelector("[data-colors]")?.textContent).not.toContain("BR");

    const remove = view.container.querySelector(".tw-syn-chip button") as HTMLButtonElement;
    act(() => remove.click());
    expect(view.container.querySelector("[data-syn]")?.textContent).toBe("");
    view.unmount();
  });

  it("keeps an empty class table and a missing equivalences file closed", async () => {
    await i18n.changeLanguage("en");
    const view = renderWithProviders(<Host rows={[]} fileExists={false} editable={false} />);
    expect(view.container.textContent).toContain(i18n.t("wizard.classesEmpty"));
    expect(view.container.textContent).toContain(i18n.t("wizard.equivalencesHint"));
    const inputs = view.container.querySelectorAll("input.tw-path-input");
    expect((inputs[2] as HTMLInputElement).value).toBe("");
    const browse = view.container.querySelectorAll("button.settings-path-btn");
    const locked = browse[2] as HTMLButtonElement;
    expect(locked.disabled).toBe(true);
    expect(locked.title).toBe(i18n.t("wizard.equivalencesBrowseDisabled"));
    invokeClick(locked);
    expect(view.container.querySelector("[data-browse]")?.textContent).toContain("equivalencesRel");

    const swatch = view.container.querySelector("button.tw-class-swatch");
    expect(swatch).toBeNull();
    view.unmount();

    const colored = renderWithProviders(<Host editable={false} />);
    const lockedSwatch = colored.container.querySelector("button.tw-class-swatch") as HTMLButtonElement;
    expect(lockedSwatch.disabled).toBe(true);
    expect(lockedSwatch.title).toBe(i18n.t("wizard.colorLockedHint"));
    invokeClick(lockedSwatch);
    expect(colored.container.querySelector(".tw-color-pop")).toBeNull();
    act(() => lockedSwatch.click());
    colored.unmount();
  });
});
