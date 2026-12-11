import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { HomePlanRailPreviewPage } from "./HomePlanRailPreviewPage";

vi.mock("../../hooks/useWorkspace", () => ({
  useWorkspace: () => ({
    activeProjectId: "p1",
    projectDir: "/proj/Fjord",
    projectName: "Fjord",
    activeProjectFocus: "full",
    activeProjectInitialized: true,
    activeProjectKind: "full",
  }),
}));

vi.mock("../../hooks/useProjectSummary", () => ({
  useProjectSummary: () => ({ summary: null, loading: false }),
}));

vi.mock("../../hooks/useAppAccess", () => ({
  useSectionsAccessible: () => true,
}));

describe("home plan rail preview", () => {
  it("switches the demo plan between running, idle, and error", () => {
    const view = renderWithProviders(
      <MemoryRouter>
        <HomePlanRailPreviewPage />
      </MemoryRouter>,
    );
    expect(view.container.textContent).toContain("Fjord-Field-2026");
    const click = (label: string) => {
      const button = Array.from(view.container.querySelectorAll("button")).find(
        (node) => node.textContent === label,
      );
      expect(button).toBeTruthy();
      act(() => button!.click());
    };
    click("Без плана");
    click("Сбой");
    expect(view.container.textContent).toContain("create-snippet-table");
    click("План идёт");
    view.unmount();
  });
});
