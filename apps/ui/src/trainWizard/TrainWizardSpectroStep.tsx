import { useState, type Dispatch, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { FACTORY_SPECTRO, splitSumOk } from "./defaults";
import { WizardNumberInput } from "./WizardNumberInput";
import {
  formatFinetuneArchLine,
  formatFinetuneInputLine,
  formatFinetuneSpectroLine,
} from "./finetune";
import type { TrainWizardDraft } from "./types";

type Props = {
  draft: TrainWizardDraft;
  setDraft: Dispatch<SetStateAction<TrainWizardDraft>>;
  inheritedLocked: boolean;
  locale: "ru" | "en";
  /** Snippet estimate for unlocked spectro footer. */
  est: { snippets: number; gb: number; minutes: number } | null;
};

export function TrainWizardSpectroStep({
  draft,
  setDraft,
  inheritedLocked,
  locale,
  est,
}: Props) {
  const { t } = useTranslation();
  const [fieldEpoch, setFieldEpoch] = useState(0);

  if (inheritedLocked) {
    return (
      <div className="tw-spectro tw-ft-spectro-locked">
        <h2 className="tw-main-kicker">{t("wizard.step3Title")}</h2>
        <p className="tw-warn">{t("wizard.finetuneSpectroLockedHint")}</p>
        <div className="tw-ft-inherit" role="group">
          <div className="tw-ft-inherit-head">
            <svg
              className="tw-ft-lock-icon"
              width="16"
              height="16"
              viewBox="0 0 16 16"
              aria-hidden
            >
              <path
                fill="currentColor"
                d="M8 1.5A2.75 2.75 0 0 0 5.25 4.25V6H4.5A1.5 1.5 0 0 0 3 7.5v5A1.5 1.5 0 0 0 4.5 14h7a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 11.5 6h-.75V4.25A2.75 2.75 0 0 0 8 1.5Zm1.25 4.5h-2.5V4.25a1.25 1.25 0 1 1 2.5 0V6Z"
              />
            </svg>
            <span>{t("wizard.finetuneInheritedTitle")}</span>
          </div>
          <dl className="tw-ft-inherit-grid">
            <div>
              <dt>{t("wizard.finetuneInheritSpectro")}</dt>
              <dd>{formatFinetuneSpectroLine(draft.spectro, locale)}</dd>
            </div>
            <div>
              <dt>{t("wizard.finetuneInheritInput")}</dt>
              <dd>{formatFinetuneInputLine(draft.spectro, locale)}</dd>
            </div>
            <div>
              <dt>{t("wizard.finetuneInheritArch")}</dt>
              <dd>{formatFinetuneArchLine(draft.model, locale)}</dd>
            </div>
          </dl>
        </div>
        <div className="tw-param-section">
          <h3 className="tw-card-kicker">{t("wizard.split")}</h3>
          <div className="tw-param-rows">
            <div className="tw-param-row tw-param-row-split">
              <span className="tw-param-label">{t("wizard.split")}</span>
              <div className="tw-split-controls">
                <div className="tw-split-bar is-labeled" aria-hidden>
                  <span
                    className="is-train"
                    style={{ flex: Math.max(0.01, draft.spectro.train) }}
                  >
                    train {draft.spectro.train}
                  </span>
                  <span
                    className="is-val"
                    style={{ flex: Math.max(0.01, draft.spectro.val) }}
                  >
                    val {draft.spectro.val}
                  </span>
                  <span
                    className="is-test"
                    style={{ flex: Math.max(0.01, draft.spectro.test) }}
                  >
                    test {draft.spectro.test}
                  </span>
                </div>
                {(
                  [
                    ["train", "train"],
                    ["val", "val"],
                    ["test", "test"],
                  ] as const
                ).map(([key]) => (
                  <WizardNumberInput
                    key={`${fieldEpoch}-${key}`}
                    fieldId={`spectro.${key}`}
                    fieldLabel={key}
                    className="tw-input tw-param-input tw-split-num"
                    aria-label={key}
                    value={draft.spectro[key]}
                    onValue={(n) =>
                      setDraft((d) => ({
                        ...d,
                        spectro: { ...d.spectro, [key]: n },
                      }))
                    }
                  />
                ))}
                <span
                  className={clsx(
                    "tw-param-hint tw-split-sum",
                    !splitSumOk(draft.spectro) && "tw-error",
                  )}
                >
                  {t("wizard.splitSum", {
                    sum: (
                      draft.spectro.train +
                      draft.spectro.val +
                      draft.spectro.test
                    ).toFixed(1),
                  })}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

    );
  }

  return (
    <div className="tw-spectro">
      <div className="tw-form-head">
        <h2 className="tw-main-kicker">{t("wizard.step3Title")}</h2>
        <button
          type="button"
          className="tw-reset-btn"
          onClick={() => {
            setDraft((d) => ({ ...d, spectro: { ...FACTORY_SPECTRO } }));
            setFieldEpoch((n) => n + 1);
          }}
        >
          {t("wizard.resetDefaults")}
        </button>
      </div>

      <div className="tw-param-section">
        <h3 className="tw-card-kicker">{t("wizard.spectroSection")}</h3>
        <div className="tw-param-rows">
          {(
            [
              ["sampling_rate", "samplingRate"],
              ["nfft", "nfft"],
              ["n_overlap", "overlap"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="tw-param-row">
              <span className="tw-param-label">{t(`wizard.${label}`)}</span>
              <WizardNumberInput
                key={`${fieldEpoch}-${key}`}
                fieldId={`spectro.${key}`}
                fieldLabel={t(`wizard.${label}`)}
                className="tw-input tw-param-input"
                value={draft.spectro[key]}
                onValue={(n) =>
                  setDraft((d) => ({
                    ...d,
                    spectro: { ...d.spectro, [key]: n },
                  }))
                }
              />
              <span className="tw-param-hint">{t(`wizard.${label}Hint`)}</span>
            </label>
          ))}
          <div className="tw-param-row tw-param-row-range">
            <span className="tw-param-label">{t("wizard.freqRange")}</span>
            <span className="tw-param-range">
              <WizardNumberInput
                key={`freq-low-${fieldEpoch}`}
                fieldId="spectro.freq_low"
                fieldLabel={t("wizard.freqLow")}
                className="tw-input tw-param-input"
                aria-label={t("wizard.freqLow")}
                value={draft.spectro.freq_low}
                onValue={(n) =>
                  setDraft((d) => ({
                    ...d,
                    spectro: { ...d.spectro, freq_low: n },
                  }))
                }
              />
              <span className="tw-param-dash" aria-hidden>
                —
              </span>
              <WizardNumberInput
                key={`freq-high-${fieldEpoch}`}
                fieldId="spectro.freq_high"
                fieldLabel={t("wizard.freqHigh")}
                className="tw-input tw-param-input"
                aria-label={t("wizard.freqHigh")}
                value={draft.spectro.freq_high}
                onValue={(n) =>
                  setDraft((d) => ({
                    ...d,
                    spectro: { ...d.spectro, freq_high: n },
                  }))
                }
              />
            </span>
            <span className="tw-param-hint">{t("wizard.freqRangeHint")}</span>
          </div>
          <div className="tw-param-row tw-param-row-range">
            <span className="tw-param-label">{t("wizard.quantiles")}</span>
            <span className="tw-param-range">
              <WizardNumberInput
                key={`q-low-${fieldEpoch}`}
                fieldId="spectro.quantile_low"
                fieldLabel={t("wizard.quantileLow")}
                className="tw-input tw-param-input"
                aria-label={t("wizard.quantileLow")}
                value={draft.spectro.quantile_low}
                onValue={(n) =>
                  setDraft((d) => ({
                    ...d,
                    spectro: { ...d.spectro, quantile_low: n },
                  }))
                }
              />
              <span className="tw-param-dash" aria-hidden>
                —
              </span>
              <WizardNumberInput
                key={`q-high-${fieldEpoch}`}
                fieldId="spectro.quantile_high"
                fieldLabel={t("wizard.quantileHigh")}
                className="tw-input tw-param-input"
                aria-label={t("wizard.quantileHigh")}
                value={draft.spectro.quantile_high}
                onValue={(n) =>
                  setDraft((d) => ({
                    ...d,
                    spectro: { ...d.spectro, quantile_high: n },
                  }))
                }
              />
            </span>
            <span className="tw-param-hint">{t("wizard.quantilesHint")}</span>
          </div>
        </div>
      </div>

      <div className="tw-param-section">
        <h3 className="tw-card-kicker">{t("wizard.snippetsSection")}</h3>
        <div className="tw-param-rows">
          {(
            [
              ["snippet_duration", "snippetDuration"],
              ["snippets_per_sec", "snippetsPerSec"],
              ["segment_duration", "segmentDuration"],
              ["fraction_removal", "fractionRemoval"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="tw-param-row">
              <span className="tw-param-label">{t(`wizard.${label}`)}</span>
              <WizardNumberInput
                key={`${fieldEpoch}-${key}`}
                fieldId={`spectro.${key}`}
                fieldLabel={t(`wizard.${label}`)}
                className="tw-input tw-param-input"
                value={draft.spectro[key]}
                onValue={(n) =>
                  setDraft((d) => ({
                    ...d,
                    spectro: { ...d.spectro, [key]: n },
                  }))
                }
              />
              <span className="tw-param-hint">{t(`wizard.${label}Hint`)}</span>
            </label>
          ))}
          <div className="tw-param-row tw-param-row-split">
            <span className="tw-param-label">{t("wizard.split")}</span>
            <div className="tw-split-controls">
              <div className="tw-split-bar is-labeled" aria-hidden>
                <span
                  className="is-train"
                  style={{ flex: Math.max(0.01, draft.spectro.train) }}
                >
                  train {draft.spectro.train}
                </span>
                <span
                  className="is-val"
                  style={{ flex: Math.max(0.01, draft.spectro.val) }}
                >
                  val {draft.spectro.val}
                </span>
                <span
                  className="is-test"
                  style={{ flex: Math.max(0.01, draft.spectro.test) }}
                >
                  test {draft.spectro.test}
                </span>
              </div>
              {(
                [
                  ["train", "train"],
                  ["val", "val"],
                  ["test", "test"],
                ] as const
              ).map(([key]) => (
                <WizardNumberInput
                  key={`${fieldEpoch}-${key}`}
                  fieldId={`spectro.${key}`}
                  fieldLabel={key}
                  className="tw-input tw-param-input tw-split-num"
                  aria-label={key}
                  value={draft.spectro[key]}
                  onValue={(n) =>
                    setDraft((d) => ({
                      ...d,
                      spectro: { ...d.spectro, [key]: n },
                    }))
                  }
                />
              ))}
              <span
                className={clsx(
                  "tw-param-hint tw-split-sum",
                  !splitSumOk(draft.spectro) && "tw-error",
                )}
              >
                {t("wizard.splitSum", {
                  sum: (
                    draft.spectro.train +
                    draft.spectro.val +
                    draft.spectro.test
                  ).toFixed(1),
                })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {est ? (
        <p className="tw-estimate">
          {t("wizard.spectroEstimate", {
            snippets: est.snippets.toLocaleString(locale),
          })}
        </p>
      ) : null}
    </div>

  );
}
