import { act, useState } from "react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../test/render";
import { WizardNumberInput } from "./WizardNumberInput";

function Harness({ initial }: { initial: number }) {
  const [value, setValue] = useState(initial);
  return <WizardNumberInput aria-label="nfft" value={value} onValue={setValue} />;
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

describe("WizardNumberInput", () => {
  it("lets a field be cleared and replaced", () => {
    const { container, unmount } = renderWithProviders(<Harness initial={512} />);
    const input = container.querySelector("input") as HTMLInputElement;
    expect(input.value).toBe("512");
    act(() => input.focus());
    setInput(input, "");
    expect(input.value).toBe("");
    setInput(input, "256");
    act(() => input.blur());
    expect(input.value).toBe("256");
    unmount();
  });

  it("keeps a trailing decimal while the rest of the number is typed", () => {
    const { container, unmount } = renderWithProviders(<Harness initial={0.5} />);
    const input = container.querySelector("input") as HTMLInputElement;
    act(() => input.focus());
    setInput(input, "");
    setInput(input, "0.");
    expect(input.value).toBe("0.");
    setInput(input, "0,25");
    act(() => input.blur());
    expect(input.value).toBe("0.25");
    unmount();
  });

  it("keeps an empty field empty after blur", () => {
    const { container, unmount } = renderWithProviders(<Harness initial={512} />);
    const input = container.querySelector("input") as HTMLInputElement;
    act(() => input.focus());
    setInput(input, "");
    act(() => input.blur());
    expect(input.value).toBe("");
    unmount();
  });
});
