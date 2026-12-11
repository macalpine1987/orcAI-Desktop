import { act, createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectParameters } from "../api/projects";
import { coverageProject } from "../test/coverageFixtures";
import { renderWithProviders } from "../test/render";
import { useProjectParametersActions } from "./useProjectParametersActions";

const api = vi.hoisted(() => ({
  validate: vi.fn(async () => ({ valid: true, errors: [], warnings: [] })),
  save: vi.fn(),
  pick: vi.fn(async () => "/out/params.json" as string | null),
  write: vi.fn(async () => undefined),
  beginBusy: true,
}));

vi.mock("../api/projects", async () => {
  const actual = await vi.importActual<typeof import("../api/projects")>("../api/projects");
  return {
    ...actual,
    validateProjectParameters: (...args: unknown[]) => api.validate(...args),
    saveProjectParameters: (...args: unknown[]) => api.save(...args),
  };
});
vi.mock("../platform/dialog", () => ({
  pickJsonOutputFile: (...args: unknown[]) => api.pick(...args),
}));
vi.mock("../platform/shell", () => ({
  writeTextFileAbsolute: (...args: unknown[]) => api.write(...args),
}));

const savedParams = (text: string): ProjectParameters => ({
  project_id: "p1",
  path: "/proj/Fjord/fjord_orcai_parameter.json",
  filename: "fjord_orcai_parameter.json",
  exists: true,
  text,
  updated_at: 2,
  validation: { valid: true, errors: [], warnings: [] },
});

function Probe() {
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const actions = useProjectParametersActions({
    t: ((key: string) => key) as never,
    detail: coverageProject(),
    selectedId: "p1",
    parameters: savedParams('{"calls":["SS"]}'),
    beginBusy: () => api.beginBusy,
    endBusy: () => undefined,
    setError,
    setParameters: () => undefined,
    setAnnotations: () => undefined,
    loadDetail: async () => coverageProject(),
    loadTable: async () => undefined,
    refreshSummary: async () => undefined,
    syncAfterChange: async () => {
      setNote("synced");
    },
    notifySaved: (message) => setNote(message),
  });
  return createElement(
    "div",
    null,
    createElement(
      "button",
      { onClick: () => void actions.onSaveParameters('{"calls":["SS","WH"]}').catch(() => undefined) },
      "save-new",
    ),
    createElement(
      "button",
      { onClick: () => void actions.onSaveParameters('{"calls":["SS"]}').catch(() => undefined) },
      "save-same",
    ),
    createElement("button", { onClick: () => void actions.onExportParameters('{"calls":["SS"]}') }, "export"),
    createElement("div", null, error ?? ""),
    createElement("div", null, note),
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
  api.beginBusy = true;
  api.pick.mockResolvedValue("/out/params.json");
  api.save.mockReset();
  api.write.mockReset();
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

describe("useProjectParametersActions", () => {
  it("saves a new class through table sync and exports outside the desktop app", async () => {
    api.save.mockResolvedValue(savedParams('{"calls":["SS","WH"]}'));
    const view = renderWithProviders(createElement(Probe));
    click("save-new");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain("synced");
    click("export");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(view.container.textContent).toContain("projects.desktopRequired");
    view.unmount();
  });

  it("refreshes the table when calls stay the same and writes an export inside Tauri", async () => {
    api.save.mockImplementation(async (_id: string, text: string) => savedParams(text));
    const view = renderWithProviders(createElement(Probe));
    click("save-same");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain("projects.studio.params.saved");
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    click("export");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(api.write).toHaveBeenCalled();
    expect(view.container.textContent).toContain("projects.studio.params.exported");
    view.unmount();
  });

  it("reports a save failure and skips a cancelled export", async () => {
    api.save.mockRejectedValue(new Error("disk full"));
    api.pick.mockResolvedValue(null);
    const view = renderWithProviders(createElement(Probe));
    click("save-new");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain("disk full");
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    click("export");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(api.write).not.toHaveBeenCalled();
    view.unmount();
  });
});
