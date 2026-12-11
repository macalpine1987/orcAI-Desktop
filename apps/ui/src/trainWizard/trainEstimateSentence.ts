import type { TFunction } from "i18next";

function durationWords(t: TFunction, est: { hours: number; minutes: number }): string {
  const hours = Math.max(0, Math.floor(est.hours));
  const minutes = Math.max(0, Math.floor(est.minutes));
  if (hours <= 0) return t("wizard.trainEstimateMinutePart", { count: minutes });
  if (minutes <= 0) return t("wizard.trainEstimateHourPart", { count: hours });
  return `${t("wizard.trainEstimateHourPart", { count: hours })} ${t("wizard.trainEstimateMinutePart", { count: minutes })}`;
}

/** Step-4 footer: how long the whole training run is expected to take. */
export function trainEstimateSentence(
  t: TFunction,
  est: { hours: number; minutes: number },
  basis?: {
    fit: number;
    requested: number;
    epochs?: number;
    actual?: { hours: number; minutes: number };
    /** Set when one epoch was held at the minute floor. */
    perEpoch?: { hours: number; minutes: number };
  } | null,
): string {
  const hours = Math.max(0, Math.floor(est.hours));
  const minutes = Math.max(0, Math.floor(est.minutes));
  const duration =
    hours <= 0
      ? t("wizard.trainEstimateMinutes", { count: minutes })
      : minutes <= 0
        ? t("wizard.trainEstimateHours", { count: hours })
        : t("wizard.trainEstimateBoth", {
            hours: t("wizard.trainEstimateHourPart", { count: hours }),
            minutes: t("wizard.trainEstimateMinutePart", { count: minutes }),
          });
  if (!basis) return duration;
  if (basis.epochs && basis.epochs > 0) {
    const epochs = t("wizard.trainEstimateEpochs", { count: Math.floor(basis.epochs) });
    const full = durationWords(t, est);
    const head =
      basis.fit < basis.requested
        ? t("wizard.trainEstimateAllFrom", {
            epochs,
            duration: full,
            asked: t("wizard.trainEstimateOfBatches", { count: basis.requested }),
          })
        : t("wizard.trainEstimateAll", { epochs, duration: full });
    const perEpoch = basis.perEpoch
      ? t("wizard.trainEstimatePerEpoch", { duration: durationWords(t, basis.perEpoch) })
      : "";
    if (basis.fit < basis.requested && basis.actual) {
      const run = `${head} ${t("wizard.trainEstimateThisRun", {
        fit: t("wizard.trainEstimateFitBatches", { count: basis.fit }),
        actual: durationWords(t, basis.actual),
      })}`;
      return perEpoch ? `${run} ${perEpoch}` : run;
    }
    if (perEpoch) {
      return `${t("wizard.trainEstimateAllOfBatches", {
        epochs,
        asked: t("wizard.trainEstimateFitBatches", { count: basis.requested }),
        duration: full,
      })} ${perEpoch}`;
    }
    return `${head} ${t("wizard.trainEstimateRough")}`;
  }
  if (basis.fit < basis.requested) {
    return `${duration} ${t("wizard.trainEstimateShort", {
      fit: basis.fit,
      asked: t("wizard.trainEstimateOfBatches", { count: basis.requested }),
    })}`;
  }
  return `${duration} ${t("wizard.trainEstimateRough")}`;
}
