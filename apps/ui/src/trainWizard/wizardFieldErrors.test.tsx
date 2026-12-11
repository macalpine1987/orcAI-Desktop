import { act, useState } from "react";
import { describe, expect, it } from "vitest";
import i18n from "../i18n";
import { renderWithProviders } from "../test/render";
import { WizardNumberInput } from "./WizardNumberInput";
import {
  WizardFieldErrorsProvider,
  missingParameterMessage,
  useWizardFieldErrorState,
} from "./wizardFieldErrors";

describe("missingParameterMessage", () => {
  it("names one field and lists several", async () => {
    await i18n.changeLanguage("ru");
    const t = i18n.t.bind(i18n);
    expect(missingParameterMessage([], t)).toBeNull();
    expect(missingParameterMessage(["nfft"], t)).toBe(
      "Не задано значение параметра «nfft».",
    );
    expect(missingParameterMessage(["nfft", "Шаг окна"], t)).toBe(
      "Не заданы значения параметров: nfft, Шаг окна.",
    );
  });
});

function Probe() {
  const fields = useWizardFieldErrorState();
  const [value, setValue] = useState(512);
  return (
    <WizardFieldErrorsProvider value={fields.api}>
      <WizardNumberInput
        aria-label="nfft"
        fieldId="spectro.nfft"
        fieldLabel="nfft"
        value={value}
        onValue={setValue}
      />
      <button type="button" onClick={() => fields.setShowErrors(true)}>
        check
      </button>
      <span data-testid="labels">{fields.api.labels("spectro.").join("|")}</span>
    </WizardFieldErrorsProvider>
  );
}

function setInput(input: HTMLInputElement, value: string) {
  const propsKey = Object.keys(input).find((key) => key.startsWith("__reactProps$"));
  const props = propsKey
    ? (input as unknown as Record<string, { onChange?: (e: { target: HTMLInputElement }) => void }>)[
        propsKey
      ]
    : null;
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set?.call(
    input,
    value,
  );
  act(() => {
    props?.onChange?.({ target: input });
  });
}

describe("wizard field borders", () => {
  it("marks an empty field after Next and clears the mark when a number is entered", () => {
    const { container, unmount } = renderWithProviders(<Probe />);
    const input = container.querySelector("input") as HTMLInputElement;
    setInput(input, "");
    expect(container.querySelector("[data-testid=labels]")?.textContent).toBe("nfft");
    expect(input.className).not.toContain("is-invalid");
    act(() => {
      container.querySelector("button")?.click();
    });
    const marked = container.querySelector("input") as HTMLInputElement;
    expect(marked.className).toContain("is-invalid");
    setInput(marked, "1024");
    const filled = container.querySelector("input") as HTMLInputElement;
    expect(filled.className).not.toContain("is-invalid");
    expect(container.querySelector("[data-testid=labels]")?.textContent).toBe("");
    unmount();
  });
});
