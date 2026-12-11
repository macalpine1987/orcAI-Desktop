import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";

vi.mock("./help/HelpManualPanel", () => ({
  HelpManualPanel: ({ topicId }: { topicId: string | null }) => (
    <div>manual {topicId ?? ""}</div>
  ),
}));

import { HelpPage } from "./HelpPage";

describe("HelpPage", () => {
  it("switches the manual, about, and license tabs", async () => {
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/help?topic=predict-queue"]}>
        <HelpPage />
      </MemoryRouter>,
    );
    expect(view.container.textContent).toMatch(/manual/);
    const click = (label: RegExp) => {
      const button = Array.from(view.container.querySelectorAll("button")).find((node) =>
        label.test(node.textContent ?? ""),
      );
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    };
    await act(async () => {
      click(/О программе|About/);
    });
    expect(view.container.textContent).toMatch(/orcAI|Desktop/);
    await act(async () => {
      click(/Лицензия|License/);
    });
    expect(view.container.textContent?.length).toBeGreaterThan(40);
    view.unmount();
  });
});
