import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import { MemoryRouter } from "react-router-dom";
import i18n from "../../i18n";
import { coverageSummary } from "../../test/coverageFixtures";
import { renderWithProviders } from "../../test/render";
import { SaveNoticeProvider } from "../../ui/saveNotice";
import { HomeProjectCard, HomeReadinessPanel, shortHomeModelLabel } from "./HomeProjectCard";

const notifyHeaderError = vi.hoisted(() => vi.fn());
const revealInFileManager = vi.hoisted(() => vi.fn(async () => undefined));
const openOrFocusTrainMonitorWindow = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("../../platform/shell", () => ({
  revealInFileManager: (...args: unknown[]) => revealInFileManager(...args),
}));

vi.mock("../../platform/trainMonitorWindow", () => ({
  openOrFocusTrainMonitorWindow: (...args: unknown[]) => openOrFocusTrainMonitorWindow(...args),
}));

vi.mock("../../ui/saveNotice", async () => {
  const actual = await vi.importActual<typeof import("../../ui/saveNotice")>("../../ui/saveNotice");
  return {
    ...actual,
    useSaveNotice: () => ({
      notifySaved: vi.fn(),
      notifyHeaderError,
      notifyHeaderInfo: vi.fn(),
      setHeaderTip: vi.fn(),
      headerError: null,
      dismissHeaderError: vi.fn(),
      activeNotice: null,
    }),
  };
});

function invokeClick(node: HTMLElement) {
  const key = Object.keys(node).find((name) => name.startsWith("__reactProps$"));
  const props = key
    ? (node as unknown as Record<string, { onClick?: () => void }>)[key]
    : null;
  act(() => {
    props?.onClick?.();
  });
}

describe("HomeProjectCard extra branches", () => {
  it("shortens an empty model id and a prefix-only name", () => {
    expect(shortHomeModelLabel("")).toBeNull();
    expect(shortHomeModelLabel("   ")).toBeNull();
    expect(shortHomeModelLabel("orcai-")).toBeNull();
    expect(shortHomeModelLabel("/")).toBe("/");
  });

  it("shows loading placeholders and falls back to the change-project action", async () => {
    await i18n.changeLanguage("en");
    const onChange = vi.fn();
    const view = renderWithProviders(
      <HomeProjectCard
        projectName="Fjord"
        projectPath="/proj/Fjord"
        recordings={null}
        annotations={null}
        predicted={null}
        activeModelLabel={null}
        tableSyncStatus={null}
        loading
        onChangeProject={onChange}
      />,
    );
    expect(view.container.textContent).toContain("…");
    const change = Array.from(view.container.querySelectorAll("button")).find((node) =>
      /Change project|Сменить проект/.test(node.textContent ?? ""),
    )!;
    act(() => change.click());
    expect(onChange).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("reports a monitor that fails to open and ignores a monitor that is not ready", async () => {
    await i18n.changeLanguage("ru");
    openOrFocusTrainMonitorWindow.mockRejectedValueOnce(new Error("no window"));
    const live = renderWithProviders(
      <MemoryRouter>
        <HomeProjectCard
          projectName="Fjord"
          projectPath="/proj/Fjord"
          projectId="p1"
          recordings={1}
          annotations={1}
          predicted={1}
          activeModelLabel="orcai-isl-v1"
          tableSyncStatus="stale"
          onChangeProject={vi.fn()}
          wizardPlanSteps={[
            { id: "train", status: "running" },
            { id: "test", status: "queued" },
          ]}
          wizardPlanFoot="5/7"
        />
      </MemoryRouter>,
    );
    expect(live.container.textContent).toContain("5/7");
    const monitor = Array.from(live.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(i18n.t("pipeline.monitor")),
    )!;
    await act(async () => {
      monitor.click();
      await Promise.resolve();
    });
    expect(notifyHeaderError).toHaveBeenCalledWith(i18n.t("home.monitorOpenFailed"));
    live.unmount();

    const idle = renderWithProviders(
      <MemoryRouter>
        <HomeProjectCard
          projectName="Fjord"
          projectPath="/proj/Fjord"
          recordings={1}
          annotations={1}
          predicted={1}
          activeModelLabel="isl-v1"
          tableSyncStatus="missing"
          onChangeProject={vi.fn()}
          wizardPlanSteps={[{ id: "create-spectrograms", status: "running" }]}
        />
      </MemoryRouter>,
    );
    const blocked = Array.from(idle.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(i18n.t("pipeline.monitor")),
    ) as HTMLButtonElement;
    expect(blocked.disabled).toBe(true);
    expect(blocked.title).toBe(i18n.t("pipeline.monitorIdleHint"));
    openOrFocusTrainMonitorWindow.mockClear();
    invokeClick(blocked);
    expect(openOrFocusTrainMonitorWindow).not.toHaveBeenCalled();
    idle.unmount();

    const done = renderWithProviders(
      <MemoryRouter>
        <HomeProjectCard
          projectName="Fjord"
          projectPath="/proj/Fjord"
          recordings={2}
          annotations={2}
          predicted={1}
          activeModelLabel="C:\\models\\orcai-local"
          tableSyncStatus="current"
          onChangeProject={vi.fn()}
          wizardPlanSteps={[{ id: "train", status: "done" }]}
        />
      </MemoryRouter>,
    );
    const ready = Array.from(done.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(i18n.t("pipeline.monitor")),
    ) as HTMLButtonElement;
    expect(ready.disabled).toBe(false);
    expect(ready.getAttribute("title")).toBeNull();
    done.unmount();
  });

  it("drops the pulse delay when the plan rail goes away", () => {
    const props = {
      projectName: "Fjord",
      projectPath: "/proj/Fjord",
      recordings: 1,
      annotations: 1,
      predicted: 1,
      activeModelLabel: "orcai-isl-v1",
      tableSyncStatus: "current" as const,
      onChangeProject: vi.fn(),
    };
    const view = renderWithProviders(
      <MemoryRouter>
        <HomeProjectCard {...props} wizardPlanSteps={[{ id: "train", status: "running" }]} />
      </MemoryRouter>,
    );
    const card = view.container.querySelector(".home-project-card") as HTMLElement;
    expect(card.style.getPropertyValue("--home-wizard-pulse-delay")).toMatch(/ms$/);
    act(() => {
      view.root.render(
        <I18nextProvider i18n={i18n}>
          <SaveNoticeProvider>
            <MemoryRouter>
              <HomeProjectCard {...props} wizardPlanSteps={null} />
            </MemoryRouter>
          </SaveNoticeProvider>
        </I18nextProvider>,
      );
    });
    expect(card.style.getPropertyValue("--home-wizard-pulse-delay")).toBe("");
    view.unmount();
  });
});

describe("HomeReadinessPanel", () => {
  it("lists readiness with and without a project summary", async () => {
    await i18n.changeLanguage("ru");
    const empty = renderWithProviders(<HomeReadinessPanel summary={null} projectName={null} />);
    expect(empty.container.textContent).toContain(i18n.t("home.readinessNeedProject"));
    empty.unmount();

    const loading = renderWithProviders(
      <HomeReadinessPanel summary={null} projectName="Fjord" loading />,
    );
    expect(loading.container.textContent).toContain("…");
    expect(loading.container.querySelector(".opacity-60")).toBeTruthy();
    loading.unmount();

    const named = coverageSummary();
    const ready = renderWithProviders(<HomeReadinessPanel summary={named} projectName="Fjord" />);
    expect(ready.container.textContent).toContain(i18n.t("home.readinessTitleNamed", { name: "Fjord" }));
    expect(ready.container.textContent).toContain(i18n.t("home.readinessNextSteps", {
      steps: i18n.t("home.nextAction.predict"),
    }));
    ready.unmount();

    const mixed = coverageSummary();
    mixed.next_actions = [];
    mixed.readiness = {
      recordings: "needed",
      annotations: "empty",
      predict: "ready",
      datasets: "needed",
      model: "empty",
    };
    const quiet = renderWithProviders(
      <HomeReadinessPanel summary={mixed} projectName={null} loading />,
    );
    expect(quiet.container.textContent).toContain(i18n.t("home.readinessTitle"));
    expect(quiet.container.textContent).toContain("…");
    quiet.unmount();
  });
});
