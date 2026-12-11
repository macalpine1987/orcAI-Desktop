import { describe, expect, it } from "vitest";
import {
  classImbalance,
  IMBALANCE_RATIO,
  imbalanceFactorLabel,
  imbalanceWeightsCompensate,
} from "./classImbalance";
import type { ClassStatRow } from "./types";

function row(
  id: string,
  count: number,
  selected = true,
): ClassStatRow {
  return {
    id,
    count,
    recordings: 1,
    duration_sec: 1,
    coverage: 1,
    selected,
  };
}

describe("classImbalance", () => {
  it("uses a 5× gap and the shared 200-mark floor", () => {
    expect(IMBALANCE_RATIO).toBe(5);
  });

  it("is quiet when nothing is selected", () => {
    expect(classImbalance([row("SS", 10, false)])).toEqual({
      rare: null,
      common: null,
      ratio: false,
      few: false,
      fewClasses: [],
    });
  });

  it("warns about few marks for one class and does not invent a gap", () => {
    expect(classImbalance([row("BR", 88)])).toMatchObject({
      rare: { id: "BR", count: 88 },
      common: null,
      ratio: false,
      few: true,
    });
  });

  it("treats 200 marks as enough for a single class", () => {
    expect(classImbalance([row("SS", 200)])).toMatchObject({
      ratio: false,
      few: false,
    });
  });

  it("flags 199 marks on every class as few, not as a gap", () => {
    const result = classImbalance([row("BR", 199), row("SS", 199)]);
    expect(result.ratio).toBe(false);
    expect(result.few).toBe(true);
    expect(result.rare?.count).toBe(199);
    expect(result.fewClasses.map((row) => row.id)).toEqual(["BR", "SS"]);
  });

  it("flags a 5× gap even when the rare class has 200 marks", () => {
    const result = classImbalance([row("BR", 200), row("SS", 1000)]);
    expect(result).toMatchObject({
      rare: { id: "BR", count: 200 },
      common: { id: "SS", count: 1000 },
      ratio: true,
      few: false,
    });
  });

  it("does not flag a gap just under 5×", () => {
    const result = classImbalance([row("BR", 200), row("SS", 999)]);
    expect(result.ratio).toBe(false);
    expect(result.few).toBe(false);
  });

  it("treats a zero count against a larger class as a gap and as few marks", () => {
    const result = classImbalance([row("BR", 0), row("SS", 40)]);
    expect(result.ratio).toBe(true);
    expect(result.few).toBe(true);
  });

  it("ignores an unselected class with a huge count", () => {
    const result = classImbalance([
      row("SS", 2400, false),
      row("BR", 80),
      row("WH", 90),
    ]);
    expect(result.common?.id).toBe("WH");
    expect(result.ratio).toBe(false);
    expect(result.few).toBe(true);
  });

  it("names the rarer id when counts tie", () => {
    const result = classImbalance([row("SS", 40), row("BR", 40)]);
    expect(result.rare?.id).toBe("BR");
    expect(result.ratio).toBe(false);
  });
});

describe("imbalanceFactorLabel", () => {
  it("names the fold in Russian and English and skips a zero count", () => {
    expect(imbalanceFactorLabel(663, 1, "ru")).toBe("663 раза");
    expect(imbalanceFactorLabel(5, 1, "ru")).toBe("5 раз");
    expect(imbalanceFactorLabel(22, 1, "ru")).toBe("22 раза");
    expect(imbalanceFactorLabel(11, 1, "ru")).toBe("11 раз");
    expect(imbalanceFactorLabel(1000, 180, "en")).toBe("5.6");
    expect(imbalanceFactorLabel(40, 0, "ru")).toBeNull();
  });
});

describe("imbalanceWeightsCompensate", () => {
  it("compensates balanced and max only", () => {
    expect(imbalanceWeightsCompensate("balanced")).toBe(true);
    expect(imbalanceWeightsCompensate("max")).toBe(true);
    expect(imbalanceWeightsCompensate("uniform")).toBe(false);
    expect(imbalanceWeightsCompensate("none")).toBe(false);
  });
});
