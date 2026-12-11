import { FINETUNE_FEW_EXAMPLES_THRESHOLD } from "./finetune";
import type { CallWeightsMethod, ClassStatRow } from "./types";

/** Most common selected class is this many times the rarest → a gap. */
export const IMBALANCE_RATIO = 5;

export type ClassCount = { id: string; count: number };

export type ClassImbalance = {
  rare: ClassCount | null;
  common: ClassCount | null;
  /** Two selected classes, and the larger count is at least {@link IMBALANCE_RATIO}× the smaller. */
  ratio: boolean;
  /** At least one selected class has fewer than 200 annotation marks. */
  few: boolean;
  /** Selected classes under 200 marks, rarest first. */
  fewClasses: ClassCount[];
};

export function classImbalance(classes: ClassStatRow[]): ClassImbalance {
  const selected = classes
    .filter((row) => row.selected)
    .map((row) => ({ id: row.id, count: row.count }));
  if (!selected.length) {
    return { rare: null, common: null, ratio: false, few: false, fewClasses: [] };
  }
  const byCount = [...selected].sort(
    (a, b) => a.count - b.count || a.id.localeCompare(b.id),
  );
  const rare = byCount[0]!;
  const common = byCount[byCount.length - 1]!;
  const distinct = rare.id !== common.id;
  const ratio =
    distinct &&
    (rare.count <= 0
      ? common.count > 0
      : common.count >= IMBALANCE_RATIO * rare.count);
  const fewClasses = byCount.filter(
    (row) => row.count < FINETUNE_FEW_EXAMPLES_THRESHOLD,
  );
  return {
    rare,
    common: distinct ? common : null,
    ratio,
    few: fewClasses.length > 0,
    fewClasses,
  };
}

/** «663 раза» / «5.5». `null` when the rare class has no marks. */
export function imbalanceFactorLabel(
  common: number,
  rare: number,
  locale: "ru" | "en",
): string | null {
  if (!(rare > 0) || !(common > 0)) return null;
  const rounded = Math.round((common / rare) * 10) / 10;
  if (locale === "en") {
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1).replace(".", ",");
  if (!Number.isInteger(rounded)) return `${text} раза`;
  return `${text} ${ruTimesWord(rounded)}`;
}

function ruTimesWord(n: number): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 14) return "раз";
  if (mod10 >= 2 && mod10 <= 4) return "раза";
  return "раз";
}

/** `balanced` and `max` reweight the gap. `uniform` and `none` do not. */
export function imbalanceWeightsCompensate(method: CallWeightsMethod): boolean {
  return method === "balanced" || method === "max";
}
