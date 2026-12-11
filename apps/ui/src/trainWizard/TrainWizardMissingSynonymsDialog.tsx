import { useEffect, useId } from "react";
import { useTranslation } from "react-i18next";
import { ModalCloseButton } from "../components/ModalCloseButton";
import {
  PREDICT_APP_MODAL_OVERLAY_CLASS,
  PredictAppModalPortal,
} from "../lib/predictAppModal";

type Props = {
  classIds: string[];
  onCancel: () => void;
  onContinue: () => void;
};

/** Step 2 «Далее» when at least one selected class has no synonym. */
export function TrainWizardMissingSynonymsDialog({
  classIds,
  onCancel,
  onContinue,
}: Props) {
  const { t } = useTranslation();
  const titleId = useId();
  const one = classIds.length === 1;
  const names = classIds.join(", ");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <PredictAppModalPortal>
      <div
        className={PREDICT_APP_MODAL_OVERLAY_CLASS}
        role="presentation"
        onClick={onCancel}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="tw-syn-modal tw-missing-syn-modal"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="tw-syn-modal-head">
            <div className="tw-syn-modal-titles">
              <h2 id={titleId}>{t("wizard.missingSynonymsTitle")}</h2>
            </div>
            <ModalCloseButton onClick={onCancel} />
          </div>
          <div className="tw-missing-syn-copy">
            <p>
              {one
                ? t("wizard.missingSynonymsOne", { name: classIds[0] })
                : t("wizard.missingSynonymsMany", { names })}
            </p>
            <p>{t("wizard.missingSynonymsExplain")}</p>
            <p>
              {one
                ? t("wizard.missingSynonymsDefaultOne")
                : t("wizard.missingSynonymsDefaultMany")}{" "}
              {t("wizard.missingSynonymsTypeNote")}
            </p>
          </div>
          <div className="tw-syn-modal-foot tw-missing-syn-foot">
            <div className="tw-syn-modal-actions">
              <button type="button" className="ps-btn" onClick={onCancel}>
                {t("common.cancel")}
              </button>
              <button type="button" className="ps-btn ps-btn-primary" onClick={onContinue}>
                {t("wizard.missingSynonymsContinue")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </PredictAppModalPortal>
  );
}
