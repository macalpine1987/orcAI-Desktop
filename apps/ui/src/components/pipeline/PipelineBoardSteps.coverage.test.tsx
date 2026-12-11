import { act, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { PipelineStepState, ProjectPipeline } from "../../api/projects";
import i18n from "../../i18n";
import { coveragePipeline } from "../../test/coverageFixtures";
import { renderWithProviders } from "../../test/render";
import { PipelineBoardSteps } from "./PipelineBoardSteps";

function step(id: string, patch: Partial<PipelineStepState>): PipelineStepState {
  const base = coveragePipeline().steps.find((row) => row.id === id)!;
  return { ...base, ...patch, id };
}

function invokeClick(node: HTMLElement) {
  const key = Object.keys(node).find((name) => name.startsWith("__reactProps$"));
  const props = key
    ? (node as unknown as Record<string, { onClick?: () => void }>)[key]
    : null;
  act(() => {
    props?.onClick?.();
  });
}

function Board({
  steps,
  engineReady = true,
  plan = false,
  hpsearchBlocked = false,
  hint = null as string | null,
  busy = null as string | null,
}: {
  steps: PipelineStepState[];
  engineReady?: boolean;
  plan?: boolean;
  hpsearchBlocked?: boolean;
  hint?: string | null;
  busy?: string | null;
}) {
  const [moreId, setMoreId] = useState<string | null>(null);
  const [parallel, setParallel] = useState(false);
  const [cancelId, setCancelId] = useState("");
  const [openId, setOpenId] = useState("");
  const [runId, setRunId] = useState("");
  const board = { ...coveragePipeline(), steps } as ProjectPipeline;
  return (
    <div>
      <output data-more>{moreId ?? ""}</output>
      <output data-parallel>{parallel ? "1" : "0"}</output>
      <output data-cancel>{cancelId}</output>
      <output data-open>{openId}</output>
      <output data-run>{runId}</output>
      <PipelineBoardSteps
        board={board}
        locale="ru"
        t={i18n.t.bind(i18n)}
        busyId={busy}
        moreId={moreId}
        setMoreId={setMoreId}
        hpsearchParallel={parallel}
        setHpsearchParallel={setParallel}
        wizardPlanActive={plan}
        hpsearchBlockedByPlan={hpsearchBlocked}
        manualHintStepId={hint}
        engineReady={engineReady}
        cancelStep={(step) => setCancelId(step.id)}
        openArtifact={(step) => setOpenId(step.id)}
        runStep={(step, force) => setRunId(`${step.id}:${String(Boolean(force))}`)}
      />
    </div>
  );
}

describe("PipelineBoardSteps coverage", () => {
  it("cancels a live step, reruns a finished one, and runs a stale step", async () => {
    await i18n.changeLanguage("ru");
    const view = renderWithProviders(
      <Board
        hint="train"
        steps={[
          step("test", { status: "running", order: 8, updated_at: null, optional: false }),
          step("train", {
            status: "done",
            order: 1,
            can_run: true,
            run_block: "upstream_failed",
            updated_at: 1_700_000_000,
            optional: true,
          }),
          step("hpsearch", { status: "queued", order: 3, updated_at: 1_700_000_000 }),
          step("create-spectrograms", {
            status: "stale",
            order: 2,
            can_run: true,
            updated_at: null,
            error: null,
            reason: "upstream_failed",
          }),
        ]}
      />,
    );
    const titles = Array.from(view.container.querySelectorAll(".pp-step-title")).map(
      (node) => node.textContent,
    );
    expect(titles.map((title) => title ?? "")).toEqual([
      i18n.t("pipeline.steps.create-spectrograms"),
      i18n.t("pipeline.steps.hpsearch"),
      i18n.t("pipeline.steps.train"),
      i18n.t("pipeline.steps.test"),
    ]);
    expect(view.container.textContent).toContain(i18n.t("pipeline.optional"));
    expect(view.container.querySelector(".pp-step-meta-stamp")).toBeTruthy();

    const buttons = () => Array.from(view.container.querySelectorAll("button"));
    const byText = (label: string) => buttons().find((node) => node.textContent?.includes(label));

    const running = view.container.querySelector("[data-status=running]") as HTMLElement;
    act(() => running.querySelector("button")?.click());
    expect(view.container.querySelector("[data-cancel]")?.textContent).toBe("test");

    const more = buttons().find((node) => node.textContent?.includes(i18n.t("pipeline.more")))!;
    expect(more.title).toBe(i18n.t("pipeline.reason.upstream_failed"));
    act(() => more.click());
    expect(view.container.querySelector("[data-more]")?.textContent).toBe("train");
    const rerun = byText(i18n.t("pipeline.rerun"))!;
    expect(rerun.title).toBe(i18n.t("pipeline.reason.upstream_failed"));
    act(() => rerun.click());
    expect(view.container.querySelector("[data-run]")?.textContent).toContain("train:true");
    act(() => more.click());
    expect(view.container.querySelector("[data-more]")?.textContent).toBe("");

    act(() => byText(i18n.t("pipeline.open"))?.click());
    expect(view.container.querySelector("[data-open]")?.textContent).toContain("train");

    const queuedCancel = buttons().filter((node) => node.textContent?.includes(i18n.t("pipeline.cancel")));
    act(() => queuedCancel[0]?.click());
    expect(view.container.querySelector("[data-cancel]")?.textContent).toContain("hpsearch");

    act(() => byText(i18n.t("pipeline.run"))?.click());
    expect(view.container.querySelector("[data-run]")?.textContent).toContain("create-spectrograms:true");
    view.unmount();
  });

  it("shows plan waiting, an outside hpsearch step, and a blocked run", async () => {
    await i18n.changeLanguage("en");
    const waiting = renderWithProviders(
      <Board
        plan
        hpsearchBlocked
        engineReady={false}
        busy="train"
        hint="create-spectrograms"
        steps={[
          step("hpsearch", { status: "idle", can_run: false, updated_at: null }),
          step("create-spectrograms", {
            status: "blocked",
            can_run: false,
            updated_at: null,
            error: null,
            run_block: "upstream_failed",
          }),
          step("train", { status: "done", can_run: false, updated_at: 10 }),
        ]}
      />,
    );
    expect(waiting.container.textContent).toContain(i18n.t("pipeline.hpsearchOutsidePlan"));
    expect(waiting.container.textContent).toContain(i18n.t("pipeline.planWaiting"));
    const more = Array.from(waiting.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(i18n.t("pipeline.more")),
    ) as HTMLButtonElement;
    expect(more.disabled).toBe(true);
    invokeClick(more);
    expect(waiting.container.querySelector(".pp-more-menu")).toBeNull();
    waiting.unmount();

    const blocked = renderWithProviders(
      <Board
        engineReady={false}
        hint="create-spectrograms"
        steps={[
          step("create-spectrograms", {
            status: "blocked",
            can_run: false,
            updated_at: null,
            error: null,
            run_block: null,
          }),
        ]}
      />,
    );
    const run = Array.from(blocked.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(i18n.t("pipeline.run")),
    ) as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    expect(run.title).toBe(i18n.t("pipeline.runHint"));
    invokeClick(run);
    expect(blocked.container.querySelector("[data-run]")?.textContent).toContain(
      "create-spectrograms:false",
    );
    blocked.unmount();

    const idle = renderWithProviders(
      <Board
        engineReady
        steps={[step("test", { status: "idle", can_run: true, updated_at: null, error: null, reason: null })]}
      />,
    );
    const idleRun = Array.from(idle.container.querySelectorAll("button")).find((node) =>
      node.textContent?.includes(i18n.t("pipeline.run")),
    )!;
    expect(idleRun.title).toBe("");
    act(() => idleRun.click());
    expect(idle.container.querySelector("[data-run]")?.textContent).toContain("test:false");
    expect(idle.container.querySelector(".pp-step-meta-stamp")?.textContent).toBe("—");
    idle.unmount();
  });
});
