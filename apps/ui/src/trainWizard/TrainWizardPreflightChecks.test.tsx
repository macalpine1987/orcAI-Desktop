import { afterEach, describe, expect, it } from "vitest";
import i18n from "../i18n";
import { renderWithProviders } from "../test/render";
import { emptyDraft } from "./defaults";
import { TrainWizardPreflightChecks } from "./TrainWizardPreflightChecks";
import type { ClassStatRow, TrainWizardDraft } from "./types";

function row(id: string, count: number): ClassStatRow {
  return {
    id,
    count,
    recordings: 1,
    duration_sec: 1,
    coverage: 1,
    selected: true,
  };
}

function draftWith(
  classes: ClassStatRow[],
  callWeights: TrainWizardDraft["model"]["call_weights"] = "none",
): TrainWizardDraft {
  const draft = emptyDraft("fjord");
  draft.classes = classes;
  draft.model.call_weights = callWeights;
  return draft;
}

function imbalanceItem(container: HTMLElement) {
  return Array.from(container.querySelectorAll(".tw-checks li")).find((li) =>
    li.textContent?.includes("Дисбаланс классов"),
  );
}

function renderChecks(draft: TrainWizardDraft) {
  return renderWithProviders(
    <TrainWizardPreflightChecks
      draft={draft}
      pipeline={null}
      selectedCalls={draft.classes.filter((c) => c.selected).map((c) => c.id)}
      annotated={3}
      paramsOk
      planEtaTotalMin={10}
      modelDirTaken={false}
      locale="ru"
    />,
  );
}

describe("TrainWizardPreflightChecks imbalance line", () => {
  const previous = i18n.language;

  afterEach(async () => {
    await i18n.changeLanguage(previous);
  });

  it("names both ends of a 5× gap", async () => {
    await i18n.changeLanguage("ru");
    const { container, unmount } = renderChecks(
      draftWith([row("BR", 200), row("SS", 1000)]),
    );
    const item = imbalanceItem(container);
    expect(item?.className).toContain("is-warn");
    expect(item?.querySelector(".tw-check-detail")?.textContent).toBe(
      "Самый частый — SS, меток: 1000. Самый редкий — BR, меток: 200 (реже в 5 раз).",
    );
    unmount();
  });

  it("says weights compensate and still warns about fewer than 200 marks", async () => {
    await i18n.changeLanguage("ru");
    const { container, unmount } = renderChecks(
      draftWith([row("BR", 80), row("SS", 2400)], "balanced"),
    );
    const item = imbalanceItem(container);
    expect(item?.className).toContain("is-warn");
    const line = item?.querySelector(".tw-check-detail");
    expect(line?.textContent).toContain(
      "Самый частый — SS, меток: 2400. Самый редкий — BR, меток: 80 (реже в 30 раз). Веса balanced компенсируют разрыв по частоте.",
    );
    expect(line?.textContent).toContain(
      "Меньше 200 меток — качество по этому классу останется слабым.",
    );
    unmount();
  });

  it("lists every class under 200 marks and does not repeat the rare name twice", async () => {
    await i18n.changeLanguage("ru");
    const { container, unmount } = renderChecks(
      draftWith([row("DOP", 663), row("WH", 40), row("NIB", 1)]),
    );
    const line = imbalanceItem(container)?.querySelector(".tw-check-detail");
    expect(line?.textContent).toBe(
      "Самый частый — DOP, меток: 663. Самый редкий — NIB, меток: 1 (реже в 663 раза). Меньше 200 меток: NIB (1), WH (40). Качество по этим классам останется слабым.",
    );
    unmount();
  });

  it("stays quiet when the classes are close and each has 200 marks", async () => {
    await i18n.changeLanguage("ru");
    const { container, unmount } = renderChecks(
      draftWith([row("BR", 200), row("SS", 400)]),
    );
    const item = imbalanceItem(container);
    expect(item?.className).toContain("is-ok");
    expect(item?.querySelector(".tw-check-detail")?.textContent).toBe(
      "критичного дисбаланса нет",
    );
    unmount();
  });
});
