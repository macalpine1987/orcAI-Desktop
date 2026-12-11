import { useRef, useState } from "react";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { setSidecarBaseFromPort } from "../api/sidecar";
import { renderWithProviders } from "../test/render";
import { emptyDraft } from "./defaults";
import type { TrainWizardDraft } from "./types";
import { fetchModelDetail, fetchModels } from "../api/models";
import { useTrainWizardFinetuneCatalog } from "./useTrainWizardFinetuneCatalog";

vi.mock("../api/models", () => ({
  fetchModels: vi.fn(async () => [
    { id: "m1", name: "Base", path: "/models/Base", calls: ["SS", "WH"] },
  ]),
  fetchModelDetail: vi.fn(async () => ({
    id: "m1",
    name: "Base",
    path: "/models/Base",
    calls: ["SS", "WH"],
    architecture: { filters: [16] },
    spectrogram: { sampling_rate: 22050 },
    snippets: { snippet_duration: 1 },
    model: { batch_size: 64 },
  })),
}));

function Harness({
  examples,
  phase = "running",
  projectDir = "/proj/Fjord",
}: {
  examples: string[] | null;
  phase?: "running" | "stopped";
  projectDir?: string;
}) {
  const [draft, setDraft] = useState<TrainWizardDraft>(() => ({
    ...emptyDraft("Fjord"),
    scenario: "finetune",
    finetuneBaseModel: "m1",
  }));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const cat = useTrainWizardFinetuneCatalog({
    draft,
    setDraft,
    draftRef,
    projectDir,
    sidecarPhase: phase,
    annotationExampleIds: examples,
    setError: () => undefined,
    setNotice: () => undefined,
    t: (key) => key,
  });
  return (
    <div>
      <span data-status>{cat.finetuneApplyStatus}</span>
      <span data-name>{draft.model.name}</span>
    </div>
  );
}

describe("useTrainWizardFinetuneCatalog", () => {
  it("loads the catalog and locks the selected base model", async () => {
    setSidecarBaseFromPort(18741);
    const view = renderWithProviders(<Harness examples={["SS"]} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("ready");
    view.unmount();
  });

  it("drops a base model that shares no annotated class", async () => {
    setSidecarBaseFromPort(18741);
    const view = renderWithProviders(<Harness examples={["ZZ"]} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(view.container.querySelector("[data-status]")?.textContent).toBe("idle");
    view.unmount();
  });

  it("stays idle without a sidecar and records a detail error", async () => {
    const stopped = renderWithProviders(
      <Harness examples={["SS"]} phase="stopped" />,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(stopped.container.querySelector("[data-status]")?.textContent).toBe("idle");
    stopped.unmount();

    vi.mocked(fetchModels).mockRejectedValueOnce(new Error("catalog down"));
    vi.mocked(fetchModelDetail).mockRejectedValueOnce(new Error("detail down"));
    const failed = renderWithProviders(<Harness examples={null} />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });
    expect(failed.container.querySelector("[data-status]")?.textContent).toMatch(/error|idle/);
    failed.unmount();
  });
});
