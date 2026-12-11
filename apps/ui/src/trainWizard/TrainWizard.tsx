import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PageHelpButton } from "../components/PageHelpButton";
import { classColorsEditable } from "../lib/classColors";
import { estimateTrain, hpsFileNameForModel, wizardPathAbsolute } from "./defaults";
import { estimateFromSnippetCount } from "./snippetCalc";
import { finetuneBaseSharesExamples } from "./finetune";
import { FinetuneDataStep } from "./FinetuneDataStep";
import { TrainWizardDataStep } from "./TrainWizardDataStep";
import { TrainWizardFooter } from "./TrainWizardFooter";
import { TrainWizardLaunchPlan } from "./TrainWizardLaunchPlan";
import { TrainWizardModelStep } from "./TrainWizardModelStep";
import {
  TrainWizardScenarioNav,
  TrainWizardScenarioStep,
} from "./TrainWizardScenarioShell";
import { TrainWizardSpectroStep } from "./TrainWizardSpectroStep";
import { TrainWizardHpsModal } from "./TrainWizardHpsModal";
import { TrainWizardParamsJsonModal } from "./TrainWizardParamsJsonModal";
import { TrainWizardSnippetCalcModal } from "./TrainWizardSnippetCalcModal";
import { selectedClassesMissingSynonym } from "./equivalences";
import { TrainWizardMissingSynonymsDialog } from "./TrainWizardMissingSynonymsDialog";
import { WIZARD_STEP_IDS, type TrainScenario } from "./types";
import { useTrainWizardDraft } from "./useTrainWizardDraft";
import { wizardErrorMessage } from "./wizardHelpers";
import { useSaveNotice } from "../ui/saveNotice";
import {
  WizardFieldErrorsProvider,
  missingParameterMessage,
  useWizardFieldErrorState,
} from "./wizardFieldErrors";

type Props = {
  onClose: (result?: {
    planId?: string;
    firstJobId?: string;
    jobCount?: number;
    includesHpsearch?: boolean;
    commands?: string[];
  }) => void;
  /** Deep-link from Models card: open on finetune card. */
  initialScenario?: TrainScenario;
  /** Base model id or path for finetune. */
  initialBaseModel?: string | null;
};

export function TrainWizard({
  onClose,
  initialScenario,
  initialBaseModel = null,
}: Props) {
  const [missingSynonymIds, setMissingSynonymIds] = useState<string[] | null>(null);
  const fields = useWizardFieldErrorState();
  const { notifyHeaderError, dismissHeaderError, headerError } = useSaveNotice();
  const postedRef = useRef<string | null>(null);
  const stepRef = useRef<string | null>(null);
  const w = useTrainWizardDraft({ onClose, initialScenario, initialBaseModel });
  const {
    t,
    classColorOverrides,
    setClassColor,
    projectId,
    projectDir,
    projectName,
    draft,
    setDraft,
    pipeline,
    busy,
    error,
    setError,
    notice,
    setNotice,
    colorPickerFor,
    setColorPickerFor,
    modelDirTaken,
    hpsOpen,
    setHpsOpen,
    paramsJsonOpen,
    setParamsJsonOpen,
    snippetCalcOpen,
    setSnippetCalcOpen,
    snippetInventory,
    trainSnippets,
    catalogModels,
    annotationExampleIds,
    finetuneApplyStatus,
    setFinetuneApplyStatus,
    setFinetuneLock,
    finetuneAppliedKeyRef,
    finetuneErrorRetriesRef,
    inheritedLocked,
    locale,
    idx,
    load,
    selectedCalls,
    disabledClasses,
    planFull,
    planEtaTotalMin,
    paramsOk,
    cmdPreview,
    cliCopied,
    onCopyCli,
    go,
    notifySaved,
    synonymRuleCount,
    equivalencesFileExists,
    persistEquivalences,
    synonymsByClass,
    commitClassSynonyms,
    canNext,
    nextBlockedReason,
    launchBlockedReason,
    canLaunch,
    saveDraftParams,
    saveParamsJsonToDisk,
    revealParamsJson,
    launch,
    browsePath,
  } = w;

  useEffect(() => {
    if (stepRef.current === null) {
      stepRef.current = draft.step;
      return;
    }
    if (stepRef.current === draft.step) return;
    stepRef.current = draft.step;
    fields.setShowErrors(false);
    if (postedRef.current && headerError === postedRef.current) dismissHeaderError();
    postedRef.current = null;
  }, [dismissHeaderError, draft.step, fields, headerError]);

  useEffect(() => {
    if (!fields.showErrors) return;
    const prefix =
      draft.step === "spectro" ? "spectro." : draft.step === "model" ? "model." : "";
    if (!prefix || fields.api.labels(prefix).length > 0) return;
    if (postedRef.current && headerError === postedRef.current) dismissHeaderError();
    postedRef.current = null;
    fields.setShowErrors(false);
  }, [dismissHeaderError, draft.step, fields, headerError]);

  if (!projectId) {
    return (
      <div className="tw-page">
        <p className="pp-empty">
          {t("pipeline.noProject")}{" "}
          <Link to="/projects" className="underline">
            {t("nav.projects")}
          </Link>
        </p>
      </div>
    );
  }

  const annotated = pipeline?.readiness.annotations.annotated ?? draft.classes.reduce(
    (n, c) => Math.max(n, c.recordings),
    0,
  );
  const totalRec = pipeline?.readiness.recordings.rows ?? 0;
  const skippedRec = Math.max(0, totalRec - annotated);
  const est =
    snippetInventory == null ? null : estimateFromSnippetCount(snippetInventory);
  const trainEst = estimateTrain(draft.model, trainSnippets);
  const colorsEditable = classColorsEditable(draft.scenario);

  const continueFromData = () => {
    setMissingSynonymIds(null);
    void (async () => {
      try {
        await persistEquivalences();
        if (projectDir) notifySaved(t("wizard.synonymsSaved"));
        go(WIZARD_STEP_IDS[idx + 1]!);
      } catch (err) {
        const msg = wizardErrorMessage(err, t);
        if (msg) setError(msg);
      }
    })();
  };

  return (
    <WizardFieldErrorsProvider value={fields.api}>
    <div className="tw-page">
      <div className="studio-panel tw-work-panel">
        <div className="tw-header">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-foreground">
              {inheritedLocked
                ? t("wizard.titleFinetune")
                : t("wizard.title")}
            </h1>
            <p className="mt-1 text-sm text-foreground-muted">
              {inheritedLocked && draft.step === "data"
                ? t("wizard.stepSubtitle.dataFinetune")
                : t(`wizard.stepSubtitle.${draft.step}`)}
            </p>
          </div>
          <div className="tw-header-actions">
            <PageHelpButton topic="train.wizard" hint={t("help.hint.train")} />
          </div>
        </div>

        <div className="tw-body">
          <TrainWizardScenarioNav
            draft={draft}
            inheritedLocked={inheritedLocked}
            idx={idx}
            go={go}
            projectName={projectName}
            totalRec={totalRec}
            annotated={annotated}
          />
          <section className="tw-main">
            {error ? <p className="tw-error">{error}</p> : null}
            {notice ? <p className="tw-notice">{notice}</p> : null}

            {draft.step === "scenario" ? (
              <TrainWizardScenarioStep
                draft={draft}
                setDraft={setDraft}
                finetuneAppliedKeyRef={finetuneAppliedKeyRef}
                setFinetuneLock={setFinetuneLock}
                setFinetuneApplyStatus={setFinetuneApplyStatus}
                onReloadFromScratch={() => void load()}
                onClose={() => onClose()}
              />
            ) : null}

            {draft.step === "data" && inheritedLocked ? (
              <FinetuneDataStep
                catalogModels={catalogModels}
                exampleClassIds={annotationExampleIds}
                baseModel={draft.finetuneBaseModel}
                classes={draft.classes}
                spectro={draft.spectro}
                model={draft.model}
                recordingTableRel={draft.recordingTableRel}
                recordingTableAbs={wizardPathAbsolute(
                  projectDir,
                  draft.recordingTableRel,
                )}
                dataHint={t("wizard.finetuneDataHint", {
                  total: totalRec,
                  annotated,
                })}
                locale={locale === "ru" ? "ru" : "en"}
                classColorOverrides={classColorOverrides}
                applyStatus={finetuneApplyStatus}
                onBaseChange={(v) => {
                  const picked = catalogModels.find((m) => m.path === v || m.id === v);
                  if (
                    v &&
                    picked &&
                    annotationExampleIds !== null &&
                    !finetuneBaseSharesExamples(picked.calls, annotationExampleIds)
                  ) {
                    return;
                  }
                  finetuneAppliedKeyRef.current = null;
                  finetuneErrorRetriesRef.current = 0;
                  setFinetuneLock(null);
                  setFinetuneApplyStatus(v ? "loading" : "idle");
                  setDraft((d) => ({
                    ...d,
                    scenario: "finetune",
                    finetuneBaseModel: v,
                  }));
                }}
                onBrowseTable={() => void browsePath("recordingTableRel")}
              />
            ) : null}

            {draft.step === "data" && !inheritedLocked ? (
              <TrainWizardDataStep
                draft={draft}
                setDraft={setDraft}
                projectDir={projectDir ?? ""}
                totalRec={totalRec}
                annotated={annotated}
                skippedRec={skippedRec}
                selectedCalls={selectedCalls}
                disabledClasses={disabledClasses}
                synonymRuleCount={synonymRuleCount}
                equivalencesFileExists={equivalencesFileExists}
                synonymsByClass={synonymsByClass}
                classColorOverrides={classColorOverrides}
                colorsEditable={colorsEditable}
                colorPickerFor={colorPickerFor}
                setColorPickerFor={setColorPickerFor}
                setClassColor={setClassColor}
                commitClassSynonyms={commitClassSynonyms}
                browsePath={browsePath}
              />
            ) : null}

            {draft.step === "spectro" ? (
              <TrainWizardSpectroStep
                draft={draft}
                setDraft={setDraft}
                inheritedLocked={inheritedLocked}
                locale={locale === "ru" ? "ru" : "en"}
                est={est}
              />
            ) : null}

            {draft.step === "model" ? (
              <TrainWizardModelStep
                draft={draft}
                setDraft={setDraft}
                inheritedLocked={inheritedLocked}
                projectId={projectId}
                trainEst={trainEst}
                trainSnippets={trainSnippets}
                onOpenSnippetCalc={() => setSnippetCalcOpen(true)}
              />
            ) : null}

            {draft.step === "preflight" ? (
              <TrainWizardLaunchPlan
                draft={draft}
                setDraft={setDraft}
                inheritedLocked={inheritedLocked}
                pipeline={pipeline}
                selectedCalls={selectedCalls}
                annotated={annotated}
                paramsOk={paramsOk}
                planFull={planFull}
                planEtaTotalMin={planEtaTotalMin}
                modelDirTaken={modelDirTaken}
                locale={locale === "ru" ? "ru" : "en"}
                onConfigureHps={() => setHpsOpen(true)}
              />
            ) : null}
          </section>
        </div>

        <TrainWizardFooter
          draft={draft}
          inheritedLocked={inheritedLocked}
          idx={idx}
          planFullLength={planFull.length}
          launchBlockedReason={launchBlockedReason}
          nextBlockedReason={nextBlockedReason}
          canLaunch={canLaunch}
          busy={busy}
          canNext={
            draft.step === "spectro" || draft.step === "model" ? true : canNext()
          }
          cmdPreview={cmdPreview}
          cliCopied={cliCopied}
          onCopyCli={() => void onCopyCli()}
          onClose={() => onClose()}
          go={go}
          onSaveDraft={() => void saveDraftParams()}
          onOpenParamsJson={() => setParamsJsonOpen(true)}
          onLaunch={(prepOnly) => void launch(prepOnly)}
          onNext={() => {
            if (draft.step === "spectro" || draft.step === "model") {
              const missing = missingParameterMessage(
                fields.api.labels(draft.step === "spectro" ? "spectro." : "model."),
                t,
              );
              if (missing) {
                postedRef.current = missing;
                fields.setShowErrors(true);
                notifyHeaderError(missing);
                return;
              }
              if (!canNext()) {
                const msg =
                  nextBlockedReason ??
                  t(
                    draft.step === "spectro"
                      ? "wizard.splitMustBeOne"
                      : "wizard.modelNumbersInvalid",
                  );
                postedRef.current = msg;
                notifyHeaderError(msg);
                return;
              }
              if (postedRef.current && headerError === postedRef.current) {
                dismissHeaderError();
              }
              postedRef.current = null;
              fields.setShowErrors(false);
            }
            if (draft.step === "data") {
              const missing = inheritedLocked
                ? []
                : selectedClassesMissingSynonym(draft.classes, draft.equivalencesMap);
              if (missing.length > 0) {
                setMissingSynonymIds(missing);
                return;
              }
              continueFromData();
              return;
            }
            go(WIZARD_STEP_IDS[idx + 1]!);
          }}
        />
      </div>
      {missingSynonymIds ? (
        <TrainWizardMissingSynonymsDialog
          classIds={missingSynonymIds}
          onCancel={() => setMissingSynonymIds(null)}
          onContinue={continueFromData}
        />
      ) : null}
      <TrainWizardHpsModal
        open={hpsOpen}
        hps={draft.hps}
        fileRel={hpsFileNameForModel(draft.model.name)}
        onClose={() => setHpsOpen(false)}
        onSave={(next) => {
          setDraft((d) => ({ ...d, hps: next, includeHpsearch: true }));
          setNotice(t("wizard.hpsSaved"));
        }}
      />
      <TrainWizardSnippetCalcModal
        open={snippetCalcOpen}
        projectId={projectId}
        draft={draft}
        onClose={() => setSnippetCalcOpen(false)}
        onApply={(batches) => {
          setDraft((d) => ({
            ...d,
            model: {
              ...d.model,
              n_batch_train: batches.train,
              n_batch_val: batches.val,
              n_batch_test: batches.test,
            },
          }));
          setNotice(t("wizard.calcApplied"));
        }}
      />
      <TrainWizardParamsJsonModal
        open={paramsJsonOpen}
        draft={draft}
        fileRel={
          pipeline?.parameter_filename?.trim() || "orcai_parameter.json"
        }
        busy={busy}
        onClose={() => setParamsJsonOpen(false)}
        onSave={saveParamsJsonToDisk}
        onReveal={revealParamsJson}
      />
    </div>
    </WizardFieldErrorsProvider>
  );
}
