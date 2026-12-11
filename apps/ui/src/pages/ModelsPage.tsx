import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { pathExists, resolveOrcaiParameterPath } from "../api/fs";
import { createJob } from "../api/jobs";
import {
  checkModelCompatibility,
  exportModelDirectory,
  fetchModelDetail,
  fetchModels,
  peekModels,
  importModelDirectory,
  type ModelDetail,
  type OrcaiModel,
} from "../api/models";
import { ModelsStudio } from "../components/ModelsStudio";
import { useBusyGuard } from "../hooks/useBusyGuard";
import { useSidecarStatus } from "../hooks/useSidecarStatus";
import { useTrackJobInLab } from "../hooks/useTrackJobInLab";
import { useProjectSummary } from "../hooks/useProjectSummary";
import { useWorkspace } from "../hooks/useWorkspace";
import { isAbortError } from "../lib/fetchErrors";
import { joinFsPath } from "../lib/joinFsPath";
import {
  navNeedsRecordingRow,
  pipelineNavInactiveForWorkspace,
} from "../layout/navigation";
import { modelRowKey, modelTestAwaitingCompat } from "../lib/modelsStudio";
import { formatUserFacingErrorRequired } from "../lib/userFacingError";
import { pickDirectory } from "../platform/dialog";
import { revealInFileManager } from "../platform/shell";
import { isTauri } from "../platform/tauri";
import {
  persistActiveProjectPredictModel,
} from "../workspace/project";
import { savePredictSettings } from "../workspace/predictSettings";

export function ModelsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { online, engineReady } = useSidecarStatus();
  const workspace = useWorkspace();
  const { summary } = useProjectSummary(workspace.activeProjectId);
  const trainingFocusBlocked = pipelineNavInactiveForWorkspace(workspace);
  const trainingNeedsRecording = navNeedsRecordingRow(
    summary?.readiness_lines.recordings.table_rows,
  );
  const trackJobInLab = useTrackJobInLab();
  const { busy, runBusy } = useBusyGuard();
  const noticeTimer = useRef<number | null>(null);

  const projectDir = workspace.projectDir;
  const sidecarReady = online;

  const [models, setModels] = useState<OrcaiModel[]>(
    () => peekModels(workspace.projectDir ?? undefined) ?? [],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ModelDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [compatBlocked, setCompatBlocked] = useState(false);
  const [compatUnchecked, setCompatUnchecked] = useState(false);
  /** Selection key whose detail request succeeded. Anything else keeps «Тест» off. */
  const [compatSettledKey, setCompatSettledKey] = useState<string | null>(null);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current != null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimer.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimer.current != null) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const activeModelId = workspace.predictSettings?.model ?? null;

  const reload = useCallback(async (fresh = false) => {
    if (!sidecarReady) {
      setModels([]);
      return;
    }
    if (!fresh) {
      const peeked = peekModels(projectDir ?? undefined);
      if (peeked) setModels(peeked);
    }
    try {
      const list = await fetchModels(
        projectDir ?? undefined,
        fresh ? { fresh: true } : undefined,
      );
      setModels(list);
      setError(null);
      setSelectedId((cur) => {
        if (cur && list.some((m) => modelRowKey(m) === cur)) return cur;
        const active = list.find(
          (m) =>
            m.id === activeModelId ||
            m.path === activeModelId ||
            m.name === activeModelId,
        );
        return active ? modelRowKey(active) : list[0] ? modelRowKey(list[0]) : null;
      });
    } catch (err) {
      if (isAbortError(err)) return;
      setModels([]);
      setError(formatUserFacingErrorRequired(err, t));
    }
  }, [sidecarReady, projectDir, activeModelId, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const selected = useMemo(
    () => models.find((m) => modelRowKey(m) === selectedId) ?? null,
    [models, selectedId],
  );
  const selectionKey =
    selected && sidecarReady ? `${projectDir ?? ""}::${modelRowKey(selected)}` : "";
  const testAwaitingCompat = modelTestAwaitingCompat(
    selected?.kind,
    compatSettledKey,
    selectionKey,
  );

  useEffect(() => {
    if (!selected || !sidecarReady) {
      setDetail(null);
      setCompatBlocked(false);
      setCompatUnchecked(false);
      setCompatSettledKey(null);
      return;
    }
    const key = `${projectDir ?? ""}::${modelRowKey(selected)}`;
    let cancelled = false;
    setDetail(null);
    setCompatBlocked(false);
    setCompatUnchecked(false);
    setCompatSettledKey(null);
    setDetailLoading(true);
    void fetchModelDetail(selected.id, projectDir ?? undefined)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setCompatBlocked(Boolean(d.compatibility?.checked && !d.compatibility.ok));
        setCompatUnchecked(
          Boolean(
            d.compatibility &&
              !d.compatibility.checked &&
              (d.compatibility.reason === "no_project_parameter" ||
                d.compatibility.reason === "no_project"),
          ),
        );
        setCompatSettledKey(key);
        setError(null);
      })
      .catch((err) => {
        if (cancelled || isAbortError(err)) return;
        setDetail(null);
        setCompatBlocked(false);
        setCompatUnchecked(false);
        setCompatSettledKey(null);
        setError(formatUserFacingErrorRequired(err, t));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected, sidecarReady, projectDir]);

  const onSelect = (model: OrcaiModel) => {
    const next = modelRowKey(model);
    setNotice(null);
    if (next === selectedId) return;
    setSelectedId(next);
    setDetail(null);
    setCompatBlocked(false);
    setCompatUnchecked(false);
    setCompatSettledKey(null);
  };

  const onUse = async () => {
    if (!selected) return;
    if (!projectDir) {
      setError(t("models.needProject"));
      return;
    }
    await runBusy(async () => {
      setError(null);
      setNotice(null);
      try {
        const compat = await checkModelCompatibility(selected.id, projectDir);
        // Recognition lists every catalog model. Assignment follows that list.
        // Project-parameter mismatches still block Test, which reads that file.
        setCompatBlocked(Boolean(compat.checked && !compat.ok));
        const unchecked =
          !compat.checked &&
          (compat.reason === "no_project_parameter" ||
            compat.reason === "no_project");
        setCompatUnchecked(unchecked);
        const isTrained = selected.kind === "trained";
        savePredictSettings({
          model: selected.id,
          modelDir: isTrained ? selected.path : undefined,
        });
        await persistActiveProjectPredictModel(
          selected.id,
          isTrained ? selected.path : null,
        );
        if (unchecked) {
          showNotice(t("models.compatUncheckedNotice"));
        }
        navigate("/predict", {
          state: {
            tab: "run",
            model: selected.id,
            ...(isTrained ? { modelDir: selected.path } : {}),
          },
        });
      } catch (err) {
        if (!isAbortError(err)) {
          setError(formatUserFacingErrorRequired(err, t));
        }
      }
    });
  };

  const onFinetune = () => {
    if (trainingFocusBlocked || trainingNeedsRecording) return;
    if (!selected) {
      setError(t("models.finetuneNeedSelect"));
      return;
    }
    const base = selected.path || selected.id;
    navigate(
      `/pipeline?view=wizard&scenario=finetune&base=${encodeURIComponent(base)}`,
    );
  };

  const onTest = async () => {
    if (!selected || selected.kind !== "trained" || !projectDir) return;
    if (testAwaitingCompat) return;
    if (!engineReady) {
      setError(t("models.engineRequired"));
      return;
    }
    if (compatBlocked) {
      setError(t("models.compatBlockedTitle"));
      return;
    }
    await runBusy(async () => {
      setError(null);
      setNotice(null);
      try {
        const paramPath = await resolveOrcaiParameterPath(projectDir);
        const tvt = joinFsPath(projectDir, "tvt_data");
        const tvtTrain = joinFsPath(tvt, "train_dataset");
        const tvtTest = joinFsPath(tvt, "test_dataset");
        if (!paramPath) {
          setError(t("models.testNeedParameter"));
          return;
        }
        const hasTvt =
          (await pathExists(tvt)) &&
          ((await pathExists(tvtTrain)) || (await pathExists(tvtTest)));
        if (!hasTvt) {
          setError(t("models.testNeedTvt"));
          return;
        }
        const job = await createJob("test", {
          project_dir: projectDir,
          model_dir: selected.path,
          data_dir: tvt,
          orcai_parameter: paramPath,
          test_unfiltered: true,
        });
        trackJobInLab(job);
        showNotice(t("models.testQueued"));
        navigate("/jobs");
      } catch (err) {
        if (!isAbortError(err)) {
          setError(formatUserFacingErrorRequired(err, t));
        }
      }
    });
  };

  const onOpenFolder = async () => {
    if (!selected || selected.kind === "builtin") return;
    try {
      await revealInFileManager(selected.path);
    } catch (err) {
      setError(formatUserFacingErrorRequired(err, t));
    }
  };

  const onImport = async () => {
    if (!projectDir) {
      setError(t("models.needProject"));
      return;
    }
    if (!isTauri()) {
      setError(t("models.importNeedDesktop"));
      return;
    }
    await runBusy(async () => {
      setError(null);
      setNotice(null);
      try {
        const dir = await pickDirectory(t("models.importTitle"), projectDir);
        if (!dir) return;
        const { model } = await importModelDirectory({
          sourceDir: dir,
          projectDir,
        });
        await reload(true);
        setSelectedId(modelRowKey(model));
        showNotice(t("models.importOk", { name: model.name }));
      } catch (err) {
        if (!isAbortError(err)) {
          setError(formatUserFacingErrorRequired(err, t));
        }
      }
    });
  };

  const onExport = async () => {
    if (!selected || selected.kind !== "trained") {
      setError(
        !selected
          ? t("models.exportNeedSelect")
          : t("models.exportBuiltinBlocked"),
      );
      return;
    }
    if (!isTauri()) {
      setError(t("models.exportNeedDesktop"));
      return;
    }
    await runBusy(async () => {
      setError(null);
      setNotice(null);
      try {
        const destParent = await pickDirectory(
          t("models.exportTitle"),
          projectDir ?? undefined,
        );
        if (!destParent) return;
        const out = await exportModelDirectory({
          modelId: selected.id || selected.path,
          destParent,
          projectDir: projectDir ?? undefined,
        });
        showNotice(t("models.exportOk", { name: out.name }));
        try {
          await revealInFileManager(out.path);
        } catch {
          /* export succeeded even if reveal fails */
        }
      } catch (err) {
        if (!isAbortError(err)) {
          setError(formatUserFacingErrorRequired(err, t));
        }
      }
    });
  };

  if (!sidecarReady) {
    return (
      <div className="models-page">
        <div className="models-work-panel studio-panel">
          <p className="models-page-subtitle px-4 py-6">{t("predict.sidecarRequired")}</p>
        </div>
      </div>
    );
  }

  return (
    <ModelsStudio
      models={models}
      selectedId={selectedId}
      detail={detail}
      detailLoading={detailLoading}
      activeModelId={activeModelId}
      busy={busy}
      error={error}
      notice={notice}
      compatBlocked={compatBlocked}
      compatUnchecked={compatUnchecked}
      testAwaitingCompat={testAwaitingCompat}
      onSelect={onSelect}
      onUse={() => void onUse()}
      onFinetune={onFinetune}
      finetuneBlocked={trainingFocusBlocked || trainingNeedsRecording}
      finetuneBlockedTitle={
        !trainingFocusBlocked && trainingNeedsRecording
          ? t("app.navRequiresRecordingRow")
          : undefined
      }
      onTest={() => void onTest()}
      onOpenFolder={() => void onOpenFolder()}
      onImport={() => void onImport()}
      onExport={() => void onExport()}
    />
  );
}
