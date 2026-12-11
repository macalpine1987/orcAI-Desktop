import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";
import { coverageProject } from "../test/coverageFixtures";
import { useReconcileWorkspaceOnRuntime } from "./useReconcileWorkspaceOnRuntime";

const api = vi.hoisted(() => ({
  online: true,
  engineReady: true,
  fetchProjects: vi.fn(async () => [coverageProject()]),
  reconcile: vi.fn(),
}));

vi.mock("./useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: api.online, engineReady: api.engineReady }),
}));
vi.mock("../api/projects", () => ({
  fetchProjects: () => api.fetchProjects(),
}));
vi.mock("../workspace/project", () => ({
  reconcileWorkspaceWithProjects: (...args: unknown[]) => api.reconcile(...args),
}));

function Probe() {
  useReconcileWorkspaceOnRuntime();
  const [, setTick] = useState(0);
  return createElement("button", { onClick: () => setTick((n) => n + 1) }, "tick");
}

afterEach(() => {
  api.online = true;
  api.fetchProjects.mockReset();
  api.fetchProjects.mockResolvedValue([coverageProject()]);
  api.reconcile.mockReset();
});

describe("useReconcileWorkspaceOnRuntime", () => {
  it("reconciles the open project when the sidecar is online and the window focuses", async () => {
    const view = renderWithProviders(createElement(Probe));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.reconcile).toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new window.Event("focus"));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.fetchProjects.mock.calls.length).toBeGreaterThan(1);
    view.unmount();
  });

  it("keeps a failed refresh quiet", async () => {
    api.fetchProjects.mockRejectedValue(new Error("warming"));
    const view = renderWithProviders(createElement(Probe));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.reconcile).not.toHaveBeenCalled();
    view.unmount();
  });
});
