import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickJsonFile } from "../../platform/dialog";
import { renderWithProviders } from "../../test/render";
import { RefreshTableDialog } from "./ProjectDialogs";

vi.mock("../../platform/dialog", () => ({
  basename: (path: string) => path.split(/[/\\]/).pop() ?? path,
  pickJsonFile: vi.fn(),
}));

describe("RefreshTableDialog", () => {
  beforeEach(() => {
    vi.mocked(pickJsonFile).mockReset();
  });

  it("keeps channel and exclusions behind Advanced", () => {
    const { container, unmount } = renderWithProviders(
      <RefreshTableDialog
        open
        tableExists
        busy={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(container.querySelector("input[placeholder='noise, test']")).toBeNull();
    const more = Array.from(container.querySelectorAll("button")).find((button) =>
      /Дополнительно|Advanced/.test(button.textContent ?? ""),
    );
    expect(more?.getAttribute("aria-expanded")).toBe("false");
    act(() => more?.click());
    expect(container.querySelector("input[placeholder='noise, test']")).toBeTruthy();
    expect(more?.getAttribute("aria-expanded")).toBe("true");
    unmount();
  });

  it("sends a chosen JSON path and typed names as a JSON array", async () => {
    vi.mocked(pickJsonFile).mockResolvedValue("/tmp/skip.json");
    const onConfirm = vi.fn();
    const picked = renderWithProviders(
      <RefreshTableDialog
        open
        tableExists
        busy={false}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );
    const openMore = () =>
      Array.from(picked.container.querySelectorAll("button")).find((button) =>
        /Дополнительно|Advanced/.test(button.textContent ?? ""),
      );
    act(() => openMore()?.click());
    const choose = Array.from(picked.container.querySelectorAll("button")).find((button) =>
      /Выбрать…|Choose…/.test(button.textContent ?? ""),
    );
    await act(async () => {
      choose?.click();
    });
    const fileInput = picked.container.querySelector("input[disabled]");
    expect(fileInput).toHaveProperty("value", "skip.json");
    const refresh = Array.from(picked.container.querySelectorAll("button")).find(
      (button) => button.textContent === "Обновить" || button.textContent === "Refresh",
    );
    act(() => refresh?.click());
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "merge",
        extras: expect.objectContaining({ exclude_patterns: "/tmp/skip.json" }),
      }),
    );
    picked.unmount();

    const typed = renderWithProviders(
      <RefreshTableDialog
        open
        tableExists
        busy={false}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );
    const more = Array.from(typed.container.querySelectorAll("button")).find((button) =>
      /Дополнительно|Advanced/.test(button.textContent ?? ""),
    );
    act(() => more?.click());
    const input = typed.container.querySelector(
      "input[placeholder='noise, test']",
    ) as HTMLInputElement;
    await act(async () => {
      const propsKey = Object.keys(input).find((key) => key.startsWith("__reactProps$"));
      const props = propsKey
        ? (input as unknown as Record<string, { onChange?: (e: { target: HTMLInputElement }) => void }>)[
            propsKey
          ]
        : null;
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set?.call(
        input,
        "noise, test",
      );
      props?.onChange?.({ target: input });
    });
    const refreshTyped = Array.from(typed.container.querySelectorAll("button")).find(
      (button) => button.textContent === "Обновить" || button.textContent === "Refresh",
    );
    act(() => refreshTyped?.click());
    expect(onConfirm).toHaveBeenLastCalledWith(
      expect.objectContaining({
        extras: expect.objectContaining({ exclude_patterns: '["noise","test"]' }),
      }),
    );
    typed.unmount();
  });
});
