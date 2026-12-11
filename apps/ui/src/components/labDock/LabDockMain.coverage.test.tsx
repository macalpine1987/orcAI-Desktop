import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobRecord } from "../../api/jobs";
import { JobsListProvider } from "../../jobs/JobsListContext";
import { LabJobProvider, useLabJob } from "../../lab/LabJobContext";
import { LAB_DOCK_INSPECTOR_WIDTH_KEY } from "../../lib/labDockLayout";
import { COPY_FEEDBACK_MS } from "../../lib/timeouts";
import i18n from "../../i18n";
import { renderWithProviders } from "../../test/render";
import { coverageJob } from "../../test/coverageFixtures";
import { useHeaderError } from "../../ui/saveNotice";
import type { LabDockProgressModel } from "../../hooks/useLabDockProgress";
import { LabDockMain } from "./LabDockMain";

const fetchJobs = vi.hoisted(() => vi.fn());
const fetchJob = vi.hoisted(() => vi.fn());
const writeText = vi.hoisted(() => vi.fn());

vi.mock("../../api/jobs", () => ({
  fetchJobs: (...args: unknown[]) => fetchJobs(...args),
  fetchJob: (...args: unknown[]) => fetchJob(...args),
  retryJob: vi.fn(),
  cancelJob: vi.fn(),
}));

vi.mock("../../hooks/useSidecarStatus", () => ({
  useSidecarStatus: () => ({
    online: true,
    engineReady: true,
    engineStatus: "ready",
  }),
}));

vi.mock("../../hooks/useJobsProgressStream", () => ({
  useJobsProgressStream: () => undefined,
}));

vi.mock("./LabDockPanes", () => ({
  DockPaneContent: ({ tab }: { tab: string }) => <div data-pane>{tab}</div>,
  JobInspectorParamsBody: () => <div data-inspector>params</div>,
}));

function model(partial: Partial<LabDockProgressModel> = {}): LabDockProgressModel {
  return {
    statusJob: null,
    statusText: "Idle",
    showProgress: false,
    barPercent: null,
    forceIndeterminate: false,
    accentBatch: false,
    filesLabel: null,
    pctLabel: null,
    durationLabel: null,
    ledStatus: null,
    predictBatchActive: false,
    ...partial,
  };
}

function ErrorLine() {
  const { headerError } = useHeaderError();
  return <span data-herr>{headerError ?? ""}</span>;
}

function DockHarness({
  progress,
  onCollapse,
}: {
  progress: LabDockProgressModel;
  onCollapse: () => void;
}) {
  const { selectJob, setDockTab } = useLabJob();
  return (
    <>
      <button type="button" onClick={() => selectJob("job-1")}>
        select
      </button>
      <button type="button" onClick={() => setDockTab("inspector")}>
        tab-inspector
      </button>
      <button type="button" onClick={() => setDockTab("log")}>
        tab-log
      </button>
      <LabDockMain dockExpanded onCollapse={onCollapse} progress={progress} />
      <ErrorLine />
    </>
  );
}

function reactProps(el: Element): Record<string, (event: never) => void> | null {
  const key = Object.keys(el).find((name) => name.startsWith("__reactProps$"));
  if (!key) return null;
  return (el as unknown as Record<string, Record<string, (event: never) => void>>)[key] ?? null;
}

function selectedJob(): JobRecord {
  return {
    ...coverageJob("running"),
    id: "job-1",
    log: ["line-a", "line-b"],
    params: { project_dir: "/proj/Fjord" },
  };
}

describe("LabDockMain", () => {
  beforeEach(async () => {
    localStorage.setItem(LAB_DOCK_INSPECTOR_WIDTH_KEY, "400");
    fetchJobs.mockResolvedValue([{ ...selectedJob(), status: "completed", progress: 1 }]);
    fetchJob.mockResolvedValue(selectedJob());
    writeText.mockReset();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    await i18n.changeLanguage("en");
  });

  it("copies the log, switches panes, and collapses", async () => {
    const onCollapse = vi.fn();
    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord" pollMs={60_000}>
        <LabJobProvider>
          <DockHarness progress={model()} onCollapse={onCollapse} />
        </LabJobProvider>
      </JobsListProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const copy = view.container.querySelector<HTMLButtonElement>(".lab-dock-toolbar-btn")!;
    act(() => {
      reactProps(copy)?.onClick?.({} as never);
    });
    expect(writeText).not.toHaveBeenCalled();

    act(() => {
      view.container.querySelector("button")?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    act(() => copy.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(writeText).toHaveBeenCalledWith("line-a\nline-b");
    expect(copy.textContent).toContain(i18n.t("lab.copiedCommand"));
    const clear = vi.spyOn(window, "clearTimeout");
    act(() => copy.click());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(clear).toHaveBeenCalled();
    view.unmount();
    clear.mockRestore();

    const orig = window.setTimeout.bind(window);
    const spy = vi.spyOn(window, "setTimeout").mockImplementation(((
      fn: TimerHandler,
      ms?: number,
      ...args: unknown[]
    ) => {
      if (ms === COPY_FEEDBACK_MS && typeof fn === "function") {
        fn();
        return 99 as unknown as ReturnType<typeof setTimeout>;
      }
      return orig(fn, ms, ...(args as []));
    }) as typeof window.setTimeout);
    writeText.mockClear();
    const again = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord" pollMs={60_000}>
        <LabJobProvider>
          <DockHarness
            progress={model({
              ledStatus: "running",
              showProgress: true,
              barPercent: 40,
              statusText: "predict · running",
              pctLabel: "40%",
              filesLabel: "1/2",
              durationLabel: "0:12",
            })}
            onCollapse={onCollapse}
          />
        </LabJobProvider>
      </JobsListProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(again.container.querySelector(".lab-dock-header-progress")).toBeTruthy();
    expect(again.container.querySelector(".lab-dock-status-dot")).toBeNull();
    expect(again.container.querySelector(".lab-dock-status-pct")).toBeNull();
    expect(again.container.querySelector(".lab-dock-status-files")).toBeNull();
    expect(again.container.querySelector(".lab-dock-status-duration")).toBeNull();
    expect(again.container.querySelector(".lab-dock-status-progress-track")).toBeTruthy();
    expect(again.container.textContent).toContain("predict · running");
    act(() => {
      again.container.querySelector("button")?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const copyAgain = again.container.querySelector<HTMLButtonElement>(".lab-dock-toolbar-btn")!;
    act(() => copyAgain.click());
    expect(copyAgain.textContent).toContain(i18n.t("lab.copyLog"));
    const collapse = Array.from(again.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(i18n.t("lab.collapseShort")),
    );
    act(() => collapse?.click());
    expect(onCollapse).toHaveBeenCalled();
    act(() => {
      Array.from(again.container.querySelectorAll("button"))
        .find((node) => node.textContent === "tab-inspector")
        ?.click();
    });
    expect(again.container.querySelector("[role=separator]")).toBeNull();
    expect(again.container.querySelector("[data-pane]")?.textContent).toBe("inspector");
    again.unmount();
    spy.mockRestore();
  });

  it("reports a clipboard failure and resizes the inspector", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    const onCollapse = vi.fn();
    const listeners = new Map<string, (event: { pointerId?: number; clientX?: number }) => void>();
    const origAdd = window.addEventListener.bind(window);
    const spy = vi.spyOn(window, "addEventListener").mockImplementation(((
      type: string,
      fn: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      if (typeof fn === "function" && (type === "pointermove" || type === "pointerup" || type === "pointercancel" || type === "resize")) {
        listeners.set(type, fn as (event: { pointerId?: number; clientX?: number }) => void);
      }
      return origAdd(type, fn, options);
    }) as typeof window.addEventListener);

    const view = renderWithProviders(
      <JobsListProvider projectDir="/proj/Fjord" pollMs={60_000}>
        <LabJobProvider>
          <DockHarness progress={model({ showProgress: true, ledStatus: null, barPercent: 10 })} onCollapse={onCollapse} />
        </LabJobProvider>
      </JobsListProvider>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.querySelector(".lab-dock-status-dot")).toBeNull();
    expect(view.container.querySelector(".lab-dock-header-progress")).toBeTruthy();
    window.HTMLElement.prototype.setPointerCapture ??= () => undefined;
    window.HTMLElement.prototype.releasePointerCapture ??= () => undefined;
    const separator = view.container.querySelector<HTMLElement>("[role=separator]")!;
    expect(separator.getAttribute("aria-valuenow")).toBe("400");

    act(() => {
      view.container.querySelector("button")?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const copy = view.container.querySelector<HTMLButtonElement>(".lab-dock-toolbar-btn")!;
    act(() => copy.click());
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.container.querySelector("[data-herr]")?.textContent).toBe(
      i18n.t("common.clipboardFailed"),
    );

    const props = reactProps(separator)!;
    act(() => {
      props.onPointerDown?.({
        button: 2,
        pointerId: 1,
        clientX: 400,
        currentTarget: separator,
        preventDefault() {},
      } as never);
    });
    expect(separator.className).not.toContain("lab-dock-split-handle-active");

    act(() => {
      props.onPointerDown?.({
        button: 0,
        pointerId: 1,
        clientX: 400,
        currentTarget: separator,
        preventDefault() {},
      } as never);
    });
    expect(separator.className).toContain("lab-dock-split-handle-active");
    act(() => {
      listeners.get("pointermove")?.({ pointerId: 9, clientX: 100 });
      listeners.get("pointermove")?.({ pointerId: 1, clientX: 250 });
    });
    expect(Number(separator.getAttribute("aria-valuenow"))).toBeGreaterThan(400);
    act(() => {
      listeners.get("pointerup")?.({ pointerId: 9, clientX: 250 });
    });
    expect(separator.className).toContain("lab-dock-split-handle-active");
    const setItem = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    act(() => {
      props.onPointerUp?.({
        pointerId: 1,
        currentTarget: {
          releasePointerCapture() {},
        },
      } as never);
    });
    expect(separator.className).not.toContain("lab-dock-split-handle-active");
    setItem.mockRestore();

    act(() => {
      props.onPointerDown?.({
        button: 0,
        pointerId: 3,
        clientX: 100,
        currentTarget: separator,
        preventDefault() {},
      } as never);
    });
    act(() => {
      listeners.get("resize")?.({});
      listeners.get("pointercancel")?.({ pointerId: 3, clientX: 80 });
    });
    expect(localStorage.getItem(LAB_DOCK_INSPECTOR_WIDTH_KEY)).toBeTruthy();
    view.unmount();
    act(() => {
      listeners.get("pointermove")?.({ pointerId: 3, clientX: 10 });
    });
    spy.mockRestore();
  });
});
