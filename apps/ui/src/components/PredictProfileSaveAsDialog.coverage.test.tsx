import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { PredictProfileSaveAsDialog } from "./PredictProfileSaveAsDialog";

describe("PredictProfileSaveAsDialog", () => {
  it("confirms a new profile name", () => {
    const onConfirm = vi.fn();
    const view = renderWithProviders(
      <PredictProfileSaveAsDialog
        open
        initialName="field"
        onCancel={() => undefined}
        onConfirm={onConfirm}
      />,
    );
    const input = document.body.querySelector("input");
    act(() => {
      input?.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onConfirm).toHaveBeenCalled();
    view.unmount();
  });
});
