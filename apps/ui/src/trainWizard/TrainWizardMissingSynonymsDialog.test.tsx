import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { renderWithProviders } from "../test/render";
import { TrainWizardMissingSynonymsDialog } from "./TrainWizardMissingSynonymsDialog";

describe("TrainWizardMissingSynonymsDialog", () => {
  const previous = i18n.language;

  afterEach(async () => {
    await i18n.changeLanguage(previous);
  });

  it("uses the singular sentence for one class and continues", async () => {
    await i18n.changeLanguage("ru");
    const onCancel = vi.fn();
    const onContinue = vi.fn();
    const { unmount } = renderWithProviders(
      <TrainWizardMissingSynonymsDialog
        classIds={["SS"]}
        onCancel={onCancel}
        onContinue={onContinue}
      />,
    );
    expect(document.body.textContent).toContain("У класса SS нет синонима.");
    expect(document.body.textContent).toContain("buzzing для класса BUZZ");
    expect(document.body.textContent).toContain("BUZZ → BUZZ");
    const buttons = Array.from(document.body.querySelectorAll("button"));
    act(() => {
      buttons.find((b) => b.textContent === "Всё равно продолжить")?.click();
    });
    expect(onContinue).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
    unmount();
  });

  it("lists several classes in the plural sentence", async () => {
    await i18n.changeLanguage("ru");
    const { unmount } = renderWithProviders(
      <TrainWizardMissingSynonymsDialog
        classIds={["SS", "PHS"]}
        onCancel={() => undefined}
        onContinue={() => undefined}
      />,
    );
    expect(document.body.textContent).toContain("У классов SS, PHS нет синонимов.");
    expect(document.body.textContent).toContain("для этих классов");
    unmount();
  });
});
