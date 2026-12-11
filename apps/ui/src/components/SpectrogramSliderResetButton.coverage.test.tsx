import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { SpectrogramSliderResetButton } from "./SpectrogramSliderResetButton";

describe("SpectrogramSliderResetButton", () => {
  it("resets the slider when the chip is pressed", () => {
    const onClick = vi.fn();
    const view = renderWithProviders(
      createElement(SpectrogramSliderResetButton, {
        label: "Reset",
        hint: "Back to 50",
        onClick,
      }),
    );
    const button = view.container.querySelector("button");
    button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(onClick).toHaveBeenCalled();
    expect(button?.getAttribute("title")).toBe("Back to 50");
    view.unmount();
  });
});
