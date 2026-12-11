import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";

const access = vi.hoisted(() => ({ sections: false, project: false }));

vi.mock("../layout/LabKeepAliveHost", () => ({
  LabKeepAliveHost: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../hooks/useAppAccess", () => ({
  useSectionsAccessible: () => access.sections,
}));

vi.mock("../hooks/useWorkspace", () => ({
  useWorkspace: () =>
    access.project
      ? {
          activeProjectId: "p1",
          projectDir: "/proj/Fjord",
          activeProjectFocus: "full",
          activeProjectKind: "recognition",
        }
      : {
          activeProjectId: null,
          projectDir: null,
          activeProjectFocus: null,
          activeProjectKind: null,
        },
}));

vi.mock("../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: false, runtimeStatusKey: "runtime.stopped" }),
}));

import { RuntimeRouteGuard } from "./RuntimeRouteGuard";

function tree() {
  return (
    <MemoryRouter initialEntries={["/predict"]}>
      <Routes>
        <Route element={<RuntimeRouteGuard />}>
          <Route path="/predict" element={<div>predict-body</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

describe("RuntimeRouteGuard", () => {
  it("blocks a work page until the runtime and a project are ready", () => {
    access.sections = false;
    access.project = false;
    const blocked = renderWithProviders(tree());
    expect(blocked.container.textContent).not.toMatch(/predict-body/);
    blocked.unmount();

    access.sections = true;
    const needsProject = renderWithProviders(tree());
    expect(needsProject.container.textContent).not.toMatch(/predict-body/);
    needsProject.unmount();

    access.project = true;
    const open = renderWithProviders(tree());
    expect(open.container.textContent).toMatch(/predict-body/);
    open.unmount();
  });
});
