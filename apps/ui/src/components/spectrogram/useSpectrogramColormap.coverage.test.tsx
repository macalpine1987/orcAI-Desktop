import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { useSpectrogramColormap } from "./useSpectrogramColormap";

const api = vi.hoisted(() => ({
  project: { spectrogram_colormap: "viridis" } as { spectrogram_colormap?: string },
  fail: false,
  update: vi.fn(async () => ({})),
}));

vi.mock("../../api/projects", () => ({
  fetchProject: vi.fn(async () => {
    if (api.fail) throw new Error("offline");
    return api.project;
  }),
  updateProject: (...args: unknown[]) => api.update(...args),
}));

function Probe({ scientific, projectId }: { scientific: boolean; projectId: string | null }) {
  const [layout, setLayout] = useState(scientific ? "scientific" : "compact");
  const model = useSpectrogramColormap({
    layout: layout as "scientific" | "compact",
    isScientific: layout === "scientific",
    activeProjectId: projectId,
  });
  return createElement(
    "div",
    null,
    createElement("span", null, model.colormap),
    createElement("button", { onClick: () => model.setColormap("magma") }, "magma"),
    createElement("button", { onClick: () => setLayout("compact") }, "compact"),
  );
}

function click(label: string) {
  const button = Array.from(document.body.querySelectorAll("button")).find((node) =>
    node.textContent?.includes(label),
  );
  act(() => {
    button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
}

afterEach(() => {
  api.fail = false;
  api.project = { spectrogram_colormap: "viridis" };
  api.update.mockClear();
});

describe("useSpectrogramColormap", () => {
  it("loads the project map and stores a later choice", async () => {
    const view = renderWithProviders(
      createElement(Probe, { scientific: true, projectId: "p1" }),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain("viridis");
    click("magma");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(api.update).toHaveBeenCalled();
    expect(view.container.textContent).toContain("magma");
    click("compact");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(localStorage.getItem("orcai.spectrogram.colormap")).toBe("magma");
    view.unmount();
  });

  it("falls back to gray when the project has no map", async () => {
    api.fail = true;
    const view = renderWithProviders(
      createElement(Probe, { scientific: true, projectId: null }),
    );
    expect(view.container.textContent).toContain("gray");
    view.unmount();
    api.fail = true;
    const failed = renderWithProviders(
      createElement(Probe, { scientific: true, projectId: "p1" }),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(failed.container.textContent).toContain("gray");
    failed.unmount();
  });
});
