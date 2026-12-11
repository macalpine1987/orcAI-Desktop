import { act, useState } from "react";
import { describe, expect, it } from "vitest";
import i18n from "../i18n";
import { renderWithProviders } from "../test/render";
import { emptyDraft } from "./defaults";
import { TrainWizardModelStep } from "./TrainWizardModelStep";
import type { TrainWizardDraft } from "./types";

function Host({ locked = false }: { locked?: boolean }) {
  const [draft, setDraft] = useState<TrainWizardDraft>(() => emptyDraft("Fjord"));
  return (
    <div>
      <span data-name>{draft.model.name}</span>
      <span data-arch>{draft.model.architecture}</span>
      <TrainWizardModelStep
        draft={draft}
        setDraft={setDraft}
        inheritedLocked={locked}
        projectId="p1"
        trainEst={{ hours: 2, minutes: 10 }}
        trainSnippets={1200}
        onOpenSnippetCalc={() => undefined}
      />
    </div>
  );
}

describe("TrainWizardModelStep", () => {
  it("edits the model fields and restores the factory values", async () => {
    const view = renderWithProviders(<Host />);
    const setValue = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set;
    await act(async () => {
      for (const input of view.container.querySelectorAll("input")) {
        setValue?.call(input, input.inputMode === "decimal" ? "4" : "fjord-net");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      for (const select of view.container.querySelectorAll("select")) {
        const option = select.options[1] ?? select.options[0];
        if (!option) continue;
        select.value = option.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      for (const button of view.container.querySelectorAll("button")) {
        button.click();
      }
    });
    expect(view.container.querySelector("[data-name]")?.textContent?.length).toBeGreaterThan(0);
    view.unmount();

    const locked = renderWithProviders(<Host locked />);
    const reset = Array.from(locked.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("умолчан") || node.textContent?.includes("default"),
    );
    expect(reset?.disabled).toBe(true);
    locked.unmount();
  });
});

function setControl(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const key = Object.getOwnPropertyNames(el).find((name) => name.startsWith("__reactProps$"));
  const props = key
    ? (el as unknown as Record<string, { onChange?: (event: { target: { value: string } }) => void }>)[key]
    : null;
  const proto =
    el instanceof window.HTMLSelectElement
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  act(() => {
    if (props?.onChange) props.onChange({ target: { value } });
    else {
      el.dispatchEvent(new window.Event("input", { bubbles: true }));
      el.dispatchEvent(new window.Event("change", { bubbles: true }));
    }
  });
}

function ModelHost({
  locked = false,
  projectId = "p1" as string | null,
  name = "fjord-net",
  snippets = 1200 as number | null,
}: {
  locked?: boolean;
  projectId?: string | null;
  name?: string;
  snippets?: number | null;
}) {
  const [draft, setDraft] = useState<TrainWizardDraft>(() => {
    const next = emptyDraft("Fjord");
    next.model = { ...next.model, name };
    return next;
  });
  const [calcCount, setCalcCount] = useState(0);
  return (
    <div>
      <output data-name>{draft.model.name}</output>
      <output data-arch>{draft.model.architecture}</output>
      <output data-filters>{draft.model.filters}</output>
      <output data-epochs>{draft.model.epochs}</output>
      <output data-weights>{draft.model.call_weights}</output>
      <output data-shuffle>{draft.model.shuffle ? "1" : "0"}</output>
      <output data-init>{draft.model.conv_initializer}</output>
      <output data-calc>{calcCount}</output>
      <TrainWizardModelStep
        draft={draft}
        setDraft={setDraft}
        inheritedLocked={locked}
        projectId={projectId}
        trainEst={{ hours: 0, minutes: 0 }}
        trainSnippets={snippets}
        onOpenSnippetCalc={() => setCalcCount((count) => count + 1)}
      />
    </div>
  );
}

describe("TrainWizardModelStep field edits", () => {
  it("writes each model control and keeps a blank name on factory reset", async () => {
    await i18n.changeLanguage("en");
    const view = renderWithProviders(<ModelHost />);
    const textInputs = Array.from(view.container.querySelectorAll("input")).filter(
      (input) => input.inputMode !== "decimal" && input.type !== "checkbox",
    );
    for (const input of textInputs) setControl(input, input === textInputs[0] ? "  " : "custom");
    const numbers = Array.from(view.container.querySelectorAll("input")).filter(
      (input) => input.inputMode === "decimal",
    );
    for (const input of numbers) setControl(input, "0");
    const arch = Array.from(view.container.querySelectorAll("select")).find((select) =>
      Array.from(select.options).some((option) => option.value === "ResNet1DConv"),
    )!;
    setControl(arch, "ResNet1DConv");
    const weights = Array.from(view.container.querySelectorAll("select")).find((select) =>
      Array.from(select.options).some((option) => option.value === "balanced"),
    )!;
    setControl(weights, "balanced");
    const initializer = Array.from(view.container.querySelectorAll("select")).find(
      (select) => select.value === "he_normal",
    )!;
    setControl(initializer, "orthogonal");
    const shuffle = view.container.querySelector("[role=switch]") as HTMLButtonElement;
    act(() => shuffle.click());
    expect(view.container.querySelector("[data-arch]")?.textContent).toBe("ResNet1DConv");
    expect(view.container.querySelector("[data-weights]")?.textContent).toBe("balanced");
    expect(view.container.querySelector("[data-shuffle]")?.textContent).toBe("0");
    expect(view.container.querySelector("[data-init]")?.textContent).toBe("orthogonal");
    expect(view.container.querySelector("[data-filters]")?.textContent).toBe("custom");
    expect(view.container.querySelector("[data-epochs]")?.textContent).toBe("0");

    const calc = view.container.querySelector("button.tw-calc-open") as HTMLButtonElement;
    act(() => calc.click());
    expect(view.container.querySelector("[data-calc]")?.textContent).toBe("1");

    const reset = view.container.querySelector("button.tw-reset-btn") as HTMLButtonElement;
    act(() => reset.click());
    expect(view.container.querySelector("[data-name]")?.textContent).toBe("orcai-model");
    expect(view.container.querySelector("[data-arch]")?.textContent).toBe("ResNetLSTM");
    expect(view.container.querySelector("[data-epochs]")?.textContent).toBe("30");
    view.unmount();

    const named = renderWithProviders(<ModelHost name="kept-net" projectId={null} snippets={null} locked />);
    const lockedArch = Array.from(named.container.querySelectorAll("select"))[0] as HTMLSelectElement;
    expect(lockedArch.disabled).toBe(true);
    expect(lockedArch.title).toBe(i18n.t("wizard.finetuneInherited"));
    const lockedCalc = named.container.querySelector("button.tw-calc-open") as HTMLButtonElement;
    expect(lockedCalc.disabled).toBe(true);
    const lockedReset = named.container.querySelector("button.tw-reset-btn") as HTMLButtonElement;
    act(() => lockedReset.click());
    expect(named.container.querySelector("[data-name]")?.textContent).toBe("kept-net");
    named.unmount();
  });
});
