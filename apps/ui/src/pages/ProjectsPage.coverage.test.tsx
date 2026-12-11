import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { coverageProject, coverageSummary, coverageTableRow } from "../test/coverageFixtures";
import { renderWithProviders } from "../test/render";

const reveal = vi.hoisted(() => vi.fn(async () => true));

vi.mock("../platform/shell", () => ({
  revealInFileManager: (...args: unknown[]) => reveal(...args),
}));

vi.mock("../components/PageHelpButton", () => ({
  PageHelpButton: () => null,
}));

vi.mock("../components/projects/ProjectCreateWizard", () => ({
  ProjectCreateWizard: (props: { onNext: () => void; onCancel: () => void }) => (
    <div>
      <button type="button" onClick={props.onNext}>
        wizard-next
      </button>
      <button type="button" onClick={props.onCancel}>
        wizard-cancel
      </button>
    </div>
  ),
}));

vi.mock("../components/projects/ProjectHeaderCard", () => ({
  ProjectHeaderCard: (props: {
    onDelete: () => void;
    onInit: () => void;
    onChangeFocus: (focus: string) => void;
  }) => (
    <div>
      <button type="button" onClick={props.onDelete}>
        header-delete
      </button>
      <button type="button" onClick={props.onInit}>
        header-init
      </button>
      <button type="button" onClick={() => props.onChangeFocus("training")}>
        header-focus
      </button>
    </div>
  ),
}));

vi.mock("../components/projects/ProjectTabs", () => ({
  ProjectTabs: (props: {
    capsuleEnd?: React.ReactNode;
    tools?: React.ReactNode;
    trailing?: React.ReactNode;
    onChange: (tab: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => props.onChange("annotations")}>
        tab-annotations
      </button>
      {props.capsuleEnd}
      {props.tools}
      {props.trailing}
    </div>
  ),
}));

vi.mock("../components/projects/ProjectRecordingsTab", () => ({
  ProjectRecordingsTab: (props: {
    onAddWav: () => void;
    onRefreshTable: () => void;
    onDeleteSelected: () => void;
    onSelectAll: () => void;
    onImportWavPaths: (paths: string[]) => void;
    metrics?: React.ReactNode;
  }) => (
    <div>
      {props.metrics}
      <button type="button" onClick={props.onAddWav}>
        add-wav
      </button>
      <button type="button" onClick={props.onRefreshTable}>
        refresh
      </button>
      <button type="button" onClick={props.onDeleteSelected}>
        delete-selected
      </button>
      <button type="button" onClick={props.onSelectAll}>
        select-all
      </button>
      <button type="button" onClick={() => props.onImportWavPaths(["/tmp/01.wav"])}>
        import-wav
      </button>
    </div>
  ),
}));

vi.mock("../components/projects/ProjectAnnotationsTab", () => ({
  ProjectAnnotationsTab: (props: {
    actions?: React.ReactNode;
    onAddAnnotations: () => void;
    onImportPaths: (paths: string[]) => void;
    onDeleteAnnotations: (names: string[]) => void;
  }) => (
    <div>
      {props.actions}
      <button type="button" onClick={props.onAddAnnotations}>
        add-ann
      </button>
      <button type="button" onClick={() => props.onImportPaths(["/tmp/01.txt"])}>
        import-ann
      </button>
      <button type="button" onClick={() => props.onDeleteAnnotations(["01.txt"])}>
        delete-ann
      </button>
    </div>
  ),
}));

vi.mock("../components/projects/ProjectArtifactsTab", () => ({
  ProjectArtifactsTab: (props: { onOpen: (path: string) => void }) => (
    <button type="button" onClick={() => props.onOpen("/proj/Fjord/model")}>
      open-artifact
    </button>
  ),
}));

vi.mock("../components/projects/ProjectParametersTab", () => ({
  ProjectParametersTab: (props: {
    onValidate: (text: string) => void;
    onSave: (text: string) => void;
    onExport: (text: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => props.onValidate("{}")}>
        validate
      </button>
      <button type="button" onClick={() => props.onSave("{}")}>
        save-params
      </button>
      <button type="button" onClick={() => props.onExport("{}")}>
        export-params
      </button>
    </div>
  ),
}));

vi.mock("../components/projects/ProjectsActionsBar", () => ({
  ProjectsActionsBar: (props: {
    onCreate: () => void;
    onOpenFolder: () => void;
    onSwitchProject: () => void;
    onOpenProjectList: () => void;
  }) => (
    <div>
      <button type="button" onClick={props.onCreate}>
        create
      </button>
      <button type="button" onClick={props.onOpenFolder}>
        folder
      </button>
      <button type="button" onClick={props.onSwitchProject}>
        switch
      </button>
      <button type="button" onClick={props.onOpenProjectList}>
        list
      </button>
    </div>
  ),
}));

vi.mock("../components/projects/ProjectListModal", () => ({
  ProjectListModal: (props: {
    open: boolean;
    projects: { id: string }[];
    onOpen: (project: { id: string }) => void;
    onDelete: (project: { id: string }) => void;
    onClose: () => void;
  }) =>
    props.open ? (
      <div>
        <button type="button" onClick={() => props.onOpen(props.projects[0]!)}>
          list-open
        </button>
        <button type="button" onClick={() => props.onDelete(props.projects[0]!)}>
          list-delete
        </button>
        <button type="button" onClick={props.onClose}>
          list-close
        </button>
      </div>
    ) : null,
}));

vi.mock("../components/projects/ProjectDialogs", () => ({
  RefreshTableDialog: (props: { open: boolean; onConfirm: (choice: string) => void }) =>
    props.open ? (
      <button type="button" onClick={() => props.onConfirm("merge")}>
        confirm-refresh
      </button>
    ) : null,
  DeleteRecordingsDialog: (props: { open: boolean; onConfirm: () => void }) =>
    props.open ? (
      <button type="button" onClick={props.onConfirm}>
        confirm-files
      </button>
    ) : null,
  DeleteProjectDialog: (props: { open: boolean; onDelete: (files: boolean) => void; onClose: () => void }) =>
    props.open ? (
      <div>
        <button type="button" onClick={() => props.onDelete(true)}>
          confirm-project
        </button>
        <button type="button" onClick={props.onClose}>
          close-project
        </button>
      </div>
    ) : null,
}));

const pageModel = vi.hoisted(() => ({ value: null as Record<string, unknown> | null }));

vi.mock("../hooks/useProjectsPageModel", () => ({
  useProjectsPageModel: () => pageModel.value,
}));

import { ProjectsPage } from "./ProjectsPage";

function click(label: string) {
  const button = Array.from(document.body.querySelectorAll("button")).find(
    (node) => node.textContent === label,
  );
  act(() => {
    button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  });
}

function studio(over: Record<string, unknown> = {}) {
  const project = coverageProject();
  return {
    t: (key: string) => key,
    engineReady: true,
    sidecarOnline: true,
    workspace: { activeProjectId: "p1" },
    projects: [project],
    selectedId: "p1",
    detail: project,
    summary: coverageSummary(),
    summaryLoading: false,
    table: { rows: [coverageTableRow()], table_exists: true, default_channel: 1 },
    tableLoading: false,
    annotations: { annotations_dir: "/proj/Fjord/annotations", rows: [] },
    annotationsLoading: false,
    artifacts: { present_count: 1, items: [] },
    artifactsLoading: false,
    parameters: null,
    parametersLoading: false,
    tab: "recordings",
    setTab: vi.fn(),
    showNextSteps: true,
    setShowNextSteps: vi.fn(),
    showAllColumns: false,
    setShowAllColumns: vi.fn(),
    selectedRows: new Set(["01.wav"]),
    refreshOpen: true,
    setRefreshOpen: vi.fn(),
    deleteFilesOpen: true,
    setDeleteFilesOpen: vi.fn(),
    deleteProjectOpen: true,
    setDeleteProjectOpen: vi.fn(),
    listOpen: true,
    setListOpen: vi.fn(),
    deleteTarget: project,
    setDeleteTarget: vi.fn(),
    error: "import failed",
    setError: vi.fn(),
    busy: false,
    focus: "full",
    visibleTabs: [],
    nextSteps: [{}],
    guidedAction: "predict",
    guidedTab: "recordings",
    wavCount: 1,
    mode: "full",
    isActive: true,
    canModify: true,
    autoSyncCsv: true,
    tableNeedsRefresh: false,
    predictBlocked: false,
    onConfirmRefresh: vi.fn(async () => undefined),
    view: "studio",
    wizardFocus: "full",
    setWizardFocus: vi.fn(),
    wizardName: "Fjord",
    wizardParent: "/proj",
    wizardPhase: "name",
    wizardError: null,
    openWizard: vi.fn(),
    cancelWizard: vi.fn(),
    onWizardPickParent: vi.fn(async () => undefined),
    onWizardNext: vi.fn(async () => undefined),
    onWizardDisplayName: vi.fn(),
    selectProject: vi.fn(),
    onOpenFolder: vi.fn(),
    onOpenExisting: vi.fn(async () => undefined),
    onChangeFocus: vi.fn(async () => undefined),
    onDeleteProject: vi.fn(async () => undefined),
    onInit: vi.fn(async () => undefined),
    onAddWav: vi.fn(async () => undefined),
    onAddAnnotations: vi.fn(async () => undefined),
    onDeleteAnnotations: vi.fn(async () => undefined),
    onConfirmDeleteFiles: vi.fn(async () => undefined),
    onChannelChange: vi.fn(async () => undefined),
    toggleRow: vi.fn(),
    onToggleAutoSyncCsv: vi.fn(async () => undefined),
    onPredict: vi.fn(async () => undefined),
    trainWizardBlocked: false,
    onOpenTraining: vi.fn(),
    onNextStep: vi.fn(),
    onValidateParameters: vi.fn(async () => undefined),
    onSaveParameters: vi.fn(async () => undefined),
    onExportParameters: vi.fn(async () => undefined),
    subtitle: "studio",
    tabCounts: {},
    importWavPaths: vi.fn(async () => undefined),
    importAnnotationPaths: vi.fn(async () => undefined),
    refreshList: vi.fn(async () => undefined),
    setSelectedRows: vi.fn(),
    ...over,
  };
}

describe("ProjectsPage", () => {
  it("runs the open-project actions", () => {
    pageModel.value = studio();
    const view = renderWithProviders(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    );
    for (const label of [
      "header-delete",
      "header-init",
      "header-focus",
      "add-wav",
      "refresh",
      "delete-selected",
      "select-all",
      "import-wav",
      "create",
      "folder",
      "switch",
      "list",
      "list-open",
      "confirm-refresh",
      "confirm-files",
      "confirm-project",
      "close-project",
    ]) {
      click(label);
    }
    const dismiss = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("dismiss"),
    );
    act(() => {
      dismiss?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });
    expect(view.container.textContent).toContain("studio");
    view.unmount();
  });

  it("shows the wizard, an empty library, and the annotation actions", () => {
    pageModel.value = studio({ view: "wizard", detail: null });
    const wizard = renderWithProviders(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    );
    click("wizard-next");
    click("wizard-cancel");
    wizard.unmount();

    pageModel.value = studio({
      detail: null,
      selectedId: null,
      sidecarOnline: false,
      error: null,
      listOpen: false,
      refreshOpen: false,
      deleteFilesOpen: false,
      deleteProjectOpen: false,
      deleteTarget: null,
    });
    const empty = renderWithProviders(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    );
    expect(empty.container.textContent?.length).toBeGreaterThan(0);
    empty.unmount();

    pageModel.value = studio({ tab: "annotations" });
    const notes = renderWithProviders(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    );
    click("add-ann");
    click("import-ann");
    click("delete-ann");
    const openFolder = Array.from(notes.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes("openFolder"),
    );
    act(() => {
      openFolder?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });
    expect(reveal).toHaveBeenCalled();
    notes.unmount();

    pageModel.value = studio({ tab: "artifacts" });
    const artifacts = renderWithProviders(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    );
    click("open-artifact");
    artifacts.unmount();

    pageModel.value = studio({ tab: "parameters" });
    const params = renderWithProviders(
      <MemoryRouter>
        <ProjectsPage />
      </MemoryRouter>,
    );
    click("validate");
    click("save-params");
    click("export-params");
    params.unmount();
  });
});
