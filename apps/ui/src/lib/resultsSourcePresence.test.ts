import { describe, expect, it } from "vitest";
import {
  fallbackResultsSource,
  readResultsSourceFlags,
  resultsSectionInactive,
  resultsSourceUnavailable,
} from "./resultsSourcePresence";

describe("results source presence", () => {
  it("leaves the section open until the scan is known", () => {
    expect(readResultsSourceFlags(undefined)).toBeNull();
    expect(readResultsSourceFlags(null)).toBeNull();
    expect(resultsSectionInactive(null)).toBe(false);
    expect(resultsSourceUnavailable(null, "filtered")).toBe(false);
  });

  it("blocks Results only when predicted, filtered, and annotations are all absent", () => {
    const empty = readResultsSourceFlags({
      predicted: false,
      filtered: false,
      annotations: false,
    });
    expect(resultsSectionInactive(empty)).toBe(true);
    const predicted = readResultsSourceFlags({
      predicted: true,
      filtered: false,
      annotations: false,
    });
    expect(resultsSectionInactive(predicted)).toBe(false);
    expect(resultsSourceUnavailable(predicted, "filtered")).toBe(true);
    expect(resultsSourceUnavailable(predicted, "annotations")).toBe(true);
    expect(resultsSourceUnavailable(predicted, "predicted")).toBe(false);
  });

  it("moves off an empty source onto the first one that has files", () => {
    const flags = readResultsSourceFlags({
      predicted: true,
      filtered: false,
      annotations: false,
    });
    expect(fallbackResultsSource(flags, "filtered")).toBe("predicted");
    expect(fallbackResultsSource(flags, "predicted")).toBeNull();
    expect(
      fallbackResultsSource(
        { predicted: false, filtered: false, annotations: false },
        "predicted",
      ),
    ).toBeNull();
  });
});
