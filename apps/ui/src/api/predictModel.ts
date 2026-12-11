import type { PredictJobParams } from "./jobs";
import type { OrcaiModel } from "./models";

function findModel(modelId: string, models: OrcaiModel[]): OrcaiModel | undefined {
  return models.find((m) => m.id === modelId || m.path === modelId);
}

/** Catalog row for the Parameters model field: id, path, or the saved model folder. */
export function matchCatalogModel(
  modelId: string,
  models: OrcaiModel[],
  modelDir?: string,
): OrcaiModel | undefined {
  const direct = findModel(modelId, models);
  if (direct) return direct;
  const dir = modelDir?.trim();
  if (!dir) return undefined;
  return findModel(dir, models);
}

/** Build sidecar predict params: trained models require `model_dir` (orcAI CLI parity). */
export function predictJobModelParams(
  modelId: string,
  models: OrcaiModel[],
  options?: { modelDir?: string },
): Pick<PredictJobParams, "model" | "model_dir"> {
  const entry = findModel(modelId, models);

  if (entry?.kind === "trained" && entry.path) {
    return { model: entry.name, model_dir: entry.path };
  }

  if (entry) {
    return { model: entry.id };
  }

  const modelDir = options?.modelDir?.trim();
  if (modelDir) {
    const byPath = models.find((m) => m.path === modelDir);
    if (byPath?.kind === "trained") {
      return { model: byPath.name, model_dir: byPath.path };
    }
    if (models.length === 0) {
      const name = modelDir.split(/[/\\]/).pop() ?? modelId;
      return { model: name, model_dir: modelDir };
    }
  }

  return { model: modelId };
}
