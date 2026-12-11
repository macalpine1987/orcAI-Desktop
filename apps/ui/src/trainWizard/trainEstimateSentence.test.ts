import { beforeAll, describe, expect, it } from "vitest";
import i18n, { i18nReady } from "../i18n";
import { trainEstimateSentence } from "./trainEstimateSentence";

beforeAll(async () => {
  await i18nReady;
});

function sentence(
  lng: "ru" | "en",
  hours: number,
  minutes: number,
  basis?: {
    fit: number;
    requested: number;
    epochs?: number;
    actual?: { hours: number; minutes: number };
    perEpoch?: { hours: number; minutes: number };
  },
): string {
  return trainEstimateSentence(i18n.getFixedT(lng), { hours, minutes }, basis);
}

describe("trainEstimateSentence", () => {
  it("says the whole training duration in minutes when there are no hours", () => {
    expect(sentence("ru", 0, 1)).toBe("Обучение продлится примерно 1 минуту.");
    expect(sentence("ru", 0, 2)).toBe("Обучение продлится примерно 2 минуты.");
    expect(sentence("ru", 0, 4)).toBe("Обучение продлится примерно 4 минуты.");
    expect(sentence("ru", 0, 5)).toBe("Обучение продлится примерно 5 минут.");
    expect(sentence("ru", 0, 21)).toBe("Обучение продлится примерно 21 минуту.");
    expect(sentence("en", 0, 1)).toBe("Training takes about 1 minute.");
    expect(sentence("en", 0, 4)).toBe("Training takes about 4 minutes.");
  });

  it("writes hours and minutes as words", () => {
    expect(sentence("ru", 1, 0)).toBe("Обучение продлится примерно 1 час.");
    expect(sentence("ru", 2, 0)).toBe("Обучение продлится примерно 2 часа.");
    expect(sentence("ru", 5, 0)).toBe("Обучение продлится примерно 5 часов.");
    expect(sentence("ru", 2, 15)).toBe("Обучение продлится примерно 2 часа 15 минут.");
    expect(sentence("ru", 4, 1)).toBe("Обучение продлится примерно 4 часа 1 минуту.");
    expect(sentence("en", 1, 0)).toBe("Training takes about 1 hour.");
    expect(sentence("en", 2, 15)).toBe("Training takes about 2 hours 15 minutes.");
  });

  it("says the estimate is short because few batches fit", () => {
    expect(sentence("ru", 0, 4, { fit: 53, requested: 3750 })).toBe(
      "Обучение продлится примерно 4 минуты. В обучающую выборку помещается только 53 из 3750 батчей, поэтому оценка короткая. Это не замер компьютера.",
    );
    expect(sentence("en", 0, 4, { fit: 53, requested: 3750 })).toBe(
      "Training takes about 4 minutes. Only 53 of 3750 batches fit in the training set, so the estimate is short. This is not a measurement on this computer.",
    );
    expect(sentence("ru", 4, 10, { fit: 3750, requested: 3750 })).toBe(
      "Обучение продлится примерно 4 часа 10 минут. Грубая прикидка по эпохам и батчам, не замер этого компьютера.",
    );
    expect(sentence("ru", 0, 4, { fit: 1, requested: 21 })).toContain("из 21 батча");
    expect(sentence("ru", 0, 4, { fit: 1, requested: 2 })).toContain("из 2 батчей");
  });

  it("leads with the full training time for every epoch at the requested batches", () => {
    expect(
      sentence("ru", 4, 10, {
        fit: 53,
        requested: 3750,
        epochs: 30,
        actual: { hours: 0, minutes: 4 },
      }),
    ).toBe(
      "Всё обучение (30 эпох) продлится примерно 4 часа 10 минут: так выходит по 3750 батчей за эпоху. В выборку помещается только 53 батча, поэтому этот прогон займёт примерно 4 минуты.",
    );
    expect(
      sentence("en", 4, 10, {
        fit: 53,
        requested: 3750,
        epochs: 30,
        actual: { hours: 0, minutes: 4 },
      }),
    ).toBe(
      "All of training (30 epochs) takes about 4 hours 10 minutes, from 3750 batches per epoch. Only 53 batches fit in the training set, so this run takes about 4 minutes.",
    );
    expect(sentence("ru", 4, 10, { fit: 3750, requested: 3750, epochs: 30 })).toBe(
      "Всё обучение (30 эпох) продлится примерно 4 часа 10 минут. Грубая прикидка по эпохам и батчам, не замер этого компьютера.",
    );
    expect(sentence("ru", 0, 8, { fit: 1, requested: 1, epochs: 1 })).toContain("(1 эпоха)");
    expect(sentence("ru", 0, 8, { fit: 2, requested: 2, epochs: 2 })).toContain("(2 эпохи)");
  });

  it("says a short epoch is about 4 minutes and multiplies by the epoch count", () => {
    const short = {
      fit: 53,
      requested: 53,
      epochs: 30,
      perEpoch: { hours: 0, minutes: 4 },
    };
    expect(sentence("ru", 2, 0, short)).toBe(
      "Всё обучение (30 эпох по 53 батча) продлится примерно 2 часа. Одна эпоха — примерно 4 минуты.",
    );
    expect(sentence("en", 2, 0, short)).toBe(
      "All of training (30 epochs of 53 batches) takes about 2 hours. One epoch takes about 4 minutes.",
    );
    expect(
      sentence("ru", 4, 10, {
        fit: 53,
        requested: 3750,
        epochs: 30,
        actual: { hours: 2, minutes: 0 },
        perEpoch: { hours: 0, minutes: 4 },
      }),
    ).toBe(
      "Всё обучение (30 эпох) продлится примерно 4 часа 10 минут: так выходит по 3750 батчей за эпоху. В выборку помещается только 53 батча, поэтому этот прогон займёт примерно 2 часа. Одна эпоха — примерно 4 минуты.",
    );
  });
});
