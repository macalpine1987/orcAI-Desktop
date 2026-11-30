import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import type { ProjectImportQueueState } from "../../lib/projectImportQueue";
import { ProjectImportQueuePanel } from "./ProjectImportQueuePanel";

function renderPanel(
  queue: ProjectImportQueueState,
  handlers: { onDismiss?: () => void; onCancel?: () => void } = {},
) {
  return renderWithProviders(
    <ProjectImportQueuePanel
      queue={queue}
      onDismiss={handlers.onDismiss}
      onCancel={handlers.onCancel}
    />,
  );
}

describe("ProjectImportQueuePanel", () => {
  it("shows Dismiss for settled duplicate annotation errors (same as WAV)", () => {
    const onDismiss = vi.fn();
    const { container, unmount } = renderPanel(
      {
        kind: "annotations",
        cancelling: false,
        jobId: null,
        items: [
          {
            path: "/tmp/a.txt",
            name: "a.txt",
            status: "error",
            error: "duplicate",
          },
        ],
      },
      { onDismiss },
    );

    const buttons = Array.from(container.querySelectorAll("button"));
    const dismiss = buttons.find((b) =>
      /Dismiss|Скрыть/i.test(b.textContent ?? ""),
    );
    expect(dismiss).toBeTruthy();
    dismiss?.click();
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(container.textContent).toMatch(/Duplicate|Дубликат/i);
    unmount();
  });

  it("hides Dismiss while an annotation row is still running", () => {
    const { container, unmount } = renderPanel(
      {
        kind: "annotations",
        cancelling: false,
        jobId: null,
        items: [
          {
            path: "/tmp/a.txt",
            name: "a.txt",
            status: "running",
          },
        ],
      },
      { onDismiss: vi.fn(), onCancel: vi.fn() },
    );

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(
      buttons.find((b) => /Dismiss|Скрыть/i.test(b.textContent ?? "")),
    ).toBeFalsy();
    expect(
      buttons.find((b) => /Cancel|Отмен/i.test(b.textContent ?? "")),
    ).toBeTruthy();
    unmount();
  });
});
