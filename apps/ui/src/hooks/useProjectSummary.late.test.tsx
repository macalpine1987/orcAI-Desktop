import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { SaveNoticeProvider } from "../ui/saveNotice";

const fetchProjectSummary = vi.hoisted(() => vi.fn());
const sidecarMock = vi.hoisted(() => ({ online: true }));

vi.mock("../api/projects", () => ({
  fetchProjectSummary: (...args: unknown[]) => fetchProjectSummary(...args),
}));

vi.mock("./useSidecarStatus", () => ({
  useSidecarStatus: () => ({ online: sidecarMock.online }),
}));

import {
  clearProjectSummariesForTests,
  useProjectSummary,
} from "./useProjectSummary";

function SummaryProbe({ projectId }: { projectId: string | null }) {
  const { summary } = useProjectSummary(projectId);
  const mark =
    summary && typeof summary === "object" && "mark" in summary
      ? String((summary as { mark: unknown }).mark)
      : "";
  return createElement("output", null, mark);
}

describe("useProjectSummary late response", () => {
  beforeEach(() => {
    fetchProjectSummary.mockReset();
    clearProjectSummariesForTests();
    sidecarMock.online = true;
  });

  function deferred(mark: string) {
    let release: (value: { mark: string }) => void = () => {};
    const promise = new Promise<{ mark: string }>((resolve) => {
      release = resolve;
    });
    return { promise, release: () => release({ mark }) };
  }

  async function settle(run: () => void) {
    await act(async () => {
      run();
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  function mount(projectId: string | null) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    const render = (next: string | null) => {
      act(() => {
        root.render(
          createElement(
            I18nextProvider,
            { i18n },
            createElement(
              SaveNoticeProvider,
              null,
              createElement(SummaryProbe, { projectId: next }),
            ),
          ),
        );
      });
    };
    render(projectId);
    return {
      container,
      render,
      unmount: () => {
        act(() => root.unmount());
        container.remove();
      },
    };
  }

  it("keeps the new project's summary when the previous request finishes later", async () => {
    const first = deferred("A");
    const second = deferred("B");
    fetchProjectSummary.mockImplementation((id: string) =>
      id === "proj-a" ? first.promise : second.promise,
    );
    const view = mount("proj-a");
    await settle(() => {});
    view.render("proj-b");
    await settle(() => second.release());
    expect(view.container.textContent).toBe("B");
    await settle(() => first.release());
    expect(view.container.textContent).toBe("B");
    view.unmount();
  });

  it("updates every open summary when one of them is refreshed", async () => {
    fetchProjectSummary.mockResolvedValueOnce({ mark: "0" });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    function Pair() {
      const side = useProjectSummary("proj-live");
      const page = useProjectSummary("proj-live");
      const markOf = (summary: { mark?: unknown } | null) =>
        summary && "mark" in summary ? String(summary.mark) : "";
      return createElement(
        "div",
        null,
        createElement("output", { id: "side" }, markOf(side.summary)),
        createElement("output", { id: "page" }, markOf(page.summary)),
        createElement("button", {
          type: "button",
          onClick: () => {
            void page.refresh();
          },
        }),
      );
    }
    await settle(() => {
      root.render(
        createElement(
          I18nextProvider,
          { i18n },
          createElement(SaveNoticeProvider, null, createElement(Pair)),
        ),
      );
    });
    expect(container.querySelector("#side")?.textContent).toBe("0");
    expect(container.querySelector("#page")?.textContent).toBe("0");
    fetchProjectSummary.mockResolvedValueOnce({ mark: "1" });
    await settle(() => {
      container.querySelector("button")?.click();
    });
    expect(container.querySelector("#side")?.textContent).toBe("1");
    expect(container.querySelector("#page")?.textContent).toBe("1");
    act(() => root.unmount());
    container.remove();
  });

  it("does not restore a summary after the project is cleared", async () => {
    const first = deferred("A");
    fetchProjectSummary.mockReturnValue(first.promise);
    const view = mount("proj-a");
    await settle(() => {});
    view.render(null);
    expect(view.container.textContent).toBe("");
    await settle(() => first.release());
    expect(view.container.textContent).toBe("");
    view.unmount();
  });
});
