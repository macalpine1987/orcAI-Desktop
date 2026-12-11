import type { ResultsSource } from "../api/results";

export type ResultsSourceFlags = {
  predicted: boolean;
  filtered: boolean;
  annotations: boolean;
};

const SOURCE_ORDER: readonly ResultsSource[] = [
  "predicted",
  "filtered",
  "annotations",
];

/** Flags from the project summary. Null until the scan is known. */
export function readResultsSourceFlags(value: unknown): ResultsSourceFlags | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.predicted !== "boolean" ||
    typeof row.filtered !== "boolean" ||
    typeof row.annotations !== "boolean"
  ) {
    return null;
  }
  return {
    predicted: row.predicted,
    filtered: row.filtered,
    annotations: row.annotations,
  };
}

/** Sidebar «Результаты» stays visible and is not clickable when every source is empty. */
export function resultsSectionInactive(flags: ResultsSourceFlags | null): boolean {
  if (!flags) return false;
  return !flags.predicted && !flags.filtered && !flags.annotations;
}

export function resultsSourceUnavailable(
  flags: ResultsSourceFlags | null,
  source: ResultsSource,
): boolean {
  if (!flags) return false;
  return !flags[source];
}

/** First source that still has files, when the current one does not. */
export function fallbackResultsSource(
  flags: ResultsSourceFlags | null,
  current: ResultsSource,
): ResultsSource | null {
  if (!flags || flags[current]) return null;
  return SOURCE_ORDER.find((id) => flags[id]) ?? null;
}
