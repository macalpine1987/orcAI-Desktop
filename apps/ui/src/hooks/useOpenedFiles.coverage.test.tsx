import { act } from "react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render";

const tauri = vi.hoisted(() => ({
  pending: ["/tmp/01.wav"] as string[],
  handler: null as ((event: { payload: string[] }) => void) | null,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => tauri.pending),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (_name: string, cb: (event: { payload: string[] }) => void) => {
    tauri.handler = cb;
    return () => {
      tauri.handler = null;
    };
  }),
}));

vi.mock("./useSidecarStatus", () => ({
  useSidecarStatus: () => ({ sectionsAccessible: true, online: true }),
}));

import { useOpenedFiles } from "./useOpenedFiles";

function Harness() {
  useOpenedFiles();
  const location = useLocation();
  return <div data-path>{location.pathname}</div>;
}

describe("useOpenedFiles", () => {
  it("opens a wav dropped on the app and a later label file", async () => {
    (window as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__ = {};
    tauri.pending = ["/tmp/01.wav"];
    const view = renderWithProviders(
      <MemoryRouter initialEntries={["/"]}>
        <Harness />
      </MemoryRouter>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector("[data-path]")?.textContent).toBe("/predict");
    await act(async () => {
      tauri.handler?.({ payload: ["/tmp/01_predicted.txt", ""] });
    });
    expect(view.container.querySelector("[data-path]")?.textContent).toBe("/predict");
    view.unmount();
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
  });
});
