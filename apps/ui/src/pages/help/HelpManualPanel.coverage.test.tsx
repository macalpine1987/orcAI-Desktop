import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { renderWithProviders } from "../../test/render";

vi.mock("../../lib/helpManualLoad", () => ({
  loadManualChapter: () =>
    "# Старт\n\nТекст главы.\n\n## Очередь\n\nФайлы WAV.\n",
}));

import { HelpManualPanel } from "./HelpManualPanel";

describe("HelpManualPanel", () => {
  it("renders a chapter and a topic section from the manual", () => {
    const view = renderWithProviders(
      <MemoryRouter>
        <HelpManualPanel topicId="predict-queue" />
      </MemoryRouter>,
    );
    expect(view.container.textContent).toMatch(/Старт|Очередь|WAV/);
    const link = view.container.querySelector("a");
    expect(link).toBeTruthy();
    view.unmount();
  });
});
