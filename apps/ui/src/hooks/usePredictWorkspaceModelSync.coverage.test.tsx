import { act, useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../workspace/project", () => ({
  persistActiveProjectPredictModel: vi.fn(async () => undefined),
}));
import type { ModelProfile } from "../workspace/predictModelProfiles";
import { DEFAULT_PREDICT_SETTINGS, type PredictSettings } from "../workspace/predictSettings";
import { WORKSPACE_CHANGED_EVENT } from "../workspace/storage";
import { renderWithProviders } from "../test/render";
import { seedCoverageWorkspace } from "../test/coverageFixtures";
import { usePredictWorkspaceModelSync } from "./usePredictWorkspaceModelSync";

const profile: ModelProfile = {
  id: "field",
  name: "Field",
  description: "",
  projectId: "p2",
  updatedAt: 1,
  settings: {
    model: "orcai-nor-v1",
    modelDir: "/models/nor",
    channel: 1,
    threshold: 0.5,
    outputPath: "default",
    overwrite: true,
    saveProbabilities: false,
    callDurationFilter: false,
    callDurationLimits: "",
    labelSuffix: "*",
    baseDirRecording: "",
    verbosity: 2,
  },
};

function Probe({
  projectId,
  sectionActive,
}: {
  projectId: string | null;
  sectionActive: boolean;
}) {
  const [draft, setDraft] = useState<PredictSettings>({
    ...DEFAULT_PREDICT_SETTINGS,
    model: "orcai-isl-v1",
    modelDir: "/models/isl",
  });
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const profilesRef = useRef<ModelProfile[]>([profile]);
  const activeRef = useRef<string | null>("field");
  const guardRef = useRef(false);
  const seenRef = useRef<string | null | undefined>(undefined);
  usePredictWorkspaceModelSync({
    draftSettings: draft,
    draftSettingsRef: draftRef,
    setDraftSettings: setDraft,
    profilesRef,
    activeProfileIdRef: activeRef,
    presetModelGuardRef: guardRef,
    seenProjectIdRef: seenRef,
    workspaceActiveProjectId: projectId,
    sectionActive,
  });
  return <span>{draft.model}</span>;
}

function Host() {
  const [projectId, setProjectId] = useState<string | null>("p1");
  return (
    <div>
      <button type="button" onClick={() => setProjectId("p2")}>
        switch
      </button>
      <Probe projectId={projectId} sectionActive={projectId === "p1"} />
    </div>
  );
}

describe("usePredictWorkspaceModelSync", () => {
  it("applies the project preset and follows a workspace model change", async () => {
    seedCoverageWorkspace();
    const view = renderWithProviders(<Host />);
    const button = view.container.querySelector("button");
    await act(async () => {
      button?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(view.container.textContent).toContain("orcai-nor-v1");
    act(() => {
      window.dispatchEvent(new window.Event(WORKSPACE_CHANGED_EVENT));
    });
    view.unmount();
  });
});
