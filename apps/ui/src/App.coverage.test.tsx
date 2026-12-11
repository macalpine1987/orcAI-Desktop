import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "./test/render";

vi.mock("./hooks/useOpenedFiles", () => ({ useOpenedFiles: () => undefined }));
vi.mock("./hooks/useReconcileWorkspaceOnRuntime", () => ({
  useReconcileWorkspaceOnRuntime: () => undefined,
}));
vi.mock("./layout/AppShell", () => ({
  AppShell: () => {
    const { Outlet } = require("react-router-dom") as typeof import("react-router-dom");
    return (
      <div data-shell>
        <Outlet />
      </div>
    );
  },
}));
vi.mock("./pages/HomePage", () => ({ HomePage: () => <div>home-page</div> }));
vi.mock("./pages/home/HomePlanRailPreviewPage", () => ({
  HomePlanRailPreviewPage: () => <div>plan-rail</div>,
}));
vi.mock("./pages/ProjectsPage", () => ({ ProjectsPage: () => <div>projects-page</div> }));
vi.mock("./pages/PipelinePage", () => ({ PipelinePage: () => <div>pipeline-page</div> }));
vi.mock("./pages/ModelsPage", () => ({ ModelsPage: () => <div>models-page</div> }));
vi.mock("./pages/SpectrogramPage", () => ({ SpectrogramPage: () => <div>spectrogram-page</div> }));
vi.mock("./pages/JobsPage", () => ({ JobsPage: () => <div>jobs-page</div> }));
vi.mock("./pages/SettingsPage", () => ({ SettingsPage: () => <div>settings-page</div> }));
vi.mock("./pages/HelpPage", () => ({ HelpPage: () => <div>help-page</div> }));
vi.mock("./trainMonitor/TrainMonitor", () => ({ TrainMonitor: () => <div>train-monitor</div> }));
vi.mock("./preferences/PreferencesContext", () => ({
  usePreferences: () => ({ uiScale: "125" }),
}));
vi.mock("./predict/PredictSessionContext", () => ({
  PredictSessionProvider: ({ children }: { children: React.ReactNode }) => children,
}));

import App from "./App";

describe("App", () => {
  it("mounts help, redirects recordings, and opens the train monitor", () => {
    window.history.pushState({}, "", "/help");
    const help = renderWithProviders(<App />);
    expect(help.container.textContent).toContain("help-page");
    help.unmount();
    window.history.pushState({}, "", "/recordings");
    const recordings = renderWithProviders(<App />);
    expect(recordings.container.textContent).toContain("projects-page");
    recordings.unmount();
    window.history.pushState({}, "", "/train-monitor");
    const monitor = renderWithProviders(<App />);
    expect(monitor.container.textContent).toContain("train-monitor");
    monitor.unmount();
  });
});
