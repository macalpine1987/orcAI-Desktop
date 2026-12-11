/** Snippet estimate abort/seq for TrainWizard step 3 (move-only extract). */
import { useEffect, useMemo, useRef, useState } from "react";
import { hasRuntimeSidecarBase } from "../api/sidecar";
import { calculateProjectSnippets } from "../api/projects";
import { isAbortError } from "../lib/fetchErrors";
import type { PlanSnippetCounts } from "./planCommands";
import {
  snippetCalculatorBody,
  snippetInventoryTotal,
} from "./snippetCalc";
import type { TrainWizardDraft } from "./types";

function splitCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0;
}

type Args = {
  projectId: string | null;
  draft: TrainWizardDraft;
  draftRef: { current: TrainWizardDraft };
  sidecarPhase: string;
};

export function useTrainWizardSnippetEstimate({
  projectId,
  draft,
  draftRef,
  sidecarPhase,
}: Args) {
  /** Post-filter snippet count for the step-3 line. Null until the calculator answers. */
  const [snippetInventory, setSnippetInventory] = useState<number | null>(null);
  /** Train split only, for the step-4 time estimate. */
  const [trainSnippets, setTrainSnippets] = useState<number | null>(null);
  /** Raw and post-filter counts for the step-5 plan. */
  const [planSnippets, setPlanSnippets] = useState<PlanSnippetCounts | null>(null);

  const clearSnippetEstimate = () => {
    setSnippetInventory(null);
    setTrainSnippets(null);
    setPlanSnippets(null);
  };

  const snippetEstimateKey = useMemo(
    () => JSON.stringify(snippetCalculatorBody(draft)),
    [draft],
  );
  const snippetEstimateSeq = useRef(0);

  useEffect(() => {
    clearSnippetEstimate();
  }, [projectId]);

  useEffect(() => {
    const estimatesThisStep =
      draft.step === "spectro" || draft.step === "model" || draft.step === "preflight";
    if (!projectId || !estimatesThisStep) return;
    if (sidecarPhase !== "running" || !hasRuntimeSidecarBase()) {
      clearSnippetEstimate();
      return;
    }
    const seq = ++snippetEstimateSeq.current;
    clearSnippetEstimate();
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const current = draftRef.current;
      void calculateProjectSnippets(
        projectId,
        snippetCalculatorBody(current),
        ctrl.signal,
      )
        .then((res) => {
          if (seq !== snippetEstimateSeq.current) return;
          setSnippetInventory(snippetInventoryTotal(res));
          const train = res.splits.train?.available;
          setTrainSnippets(
            typeof train === "number" && Number.isFinite(train) ? train : 0,
          );
          setPlanSnippets({
            raw: {
              train: splitCount(res.splits.train?.total),
              val: splitCount(res.splits.val?.total),
              test: splitCount(res.splits.test?.total),
            },
            available: {
              train: splitCount(res.splits.train?.available),
              val: splitCount(res.splits.val?.available),
              test: splitCount(res.splits.test?.available),
            },
          });
        })
        .catch((err) => {
          if (seq !== snippetEstimateSeq.current || isAbortError(err)) return;
          clearSnippetEstimate();
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [projectId, draft.step, sidecarPhase, snippetEstimateKey, draftRef]);

  return { snippetInventory, trainSnippets, planSnippets };
}
