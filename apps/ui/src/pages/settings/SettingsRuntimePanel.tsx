import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "../../components/SegmentedControl";
import { ToggleSwitch } from "../../components/ToggleSwitch";
import { useSidecarStatus } from "../../hooks/useSidecarStatus";
import { applyComputeDeviceChange } from "../../lib/computeDeviceChange";
import { formatUserFacingErrorRequired } from "../../lib/userFacingError";
import { usePreferences } from "../../preferences/PreferencesContext";
import type { ComputeDevice } from "../../preferences/storage";
import { useSaveNotice } from "../../ui/saveNotice";
import { SettingsPathsPanel } from "./SettingsPathsPanel";
import { SettingsRow } from "./SettingsRow";

export function SettingsRuntimePanel() {
  const { t } = useTranslation();
  const { notifyHeaderError } = useSaveNotice();
  const {
    computeDevice,
    setComputeDevice,
    runtimeAutostart,
    setRuntimeAutostart,
    showSpectrogram,
    setShowSpectrogram,
  } = usePreferences();
  const {
    online,
    sidecarPhase,
    enginePhase,
    restartRuntimeForComputeDevice,
  } = useSidecarStatus();

  const onComputeDeviceChange = useCallback(
    async (device: ComputeDevice) => {
      await applyComputeDeviceChange({
        device,
        current: computeDevice,
        online,
        sidecarPhase,
        enginePhase,
        setComputeDevice,
        restart: restartRuntimeForComputeDevice,
        onError: (err) => notifyHeaderError(formatUserFacingErrorRequired(err, t)),
      });
    },
    [
      computeDevice,
      enginePhase,
      notifyHeaderError,
      online,
      restartRuntimeForComputeDevice,
      setComputeDevice,
      sidecarPhase,
      t,
    ],
  );

  return (
    <div className="settings-runtime-grid">
      <section className="settings-studio-card" aria-labelledby="settings-runtime-engine">
        <h2 id="settings-runtime-engine" className="settings-studio-card-title">
          {t("settings.runtimeEngineTitle")}
        </h2>
        <div className="settings-studio-card-body">
          <SettingsRow
            title={t("settings.runtimeAutostart")}
            hint={t("settings.runtimeAutostartHint")}
          >
            <ToggleSwitch
              label={t("settings.runtimeAutostart")}
              checked={runtimeAutostart}
              onChange={setRuntimeAutostart}
            />
          </SettingsRow>

          <div
            className="settings-studio-inset"
            role="group"
            aria-labelledby="settings-analysis-display"
          >
            <h3
              id="settings-analysis-display"
              className="settings-studio-inset-title"
            >
              {t("settings.analysisDisplayTitle")}
            </h3>
            <SettingsRow
              title={t("settings.showSpectrogram")}
              hint={t("settings.showSpectrogramHint")}
            >
              <ToggleSwitch
                label={t("settings.showSpectrogram")}
                checked={showSpectrogram}
                onChange={setShowSpectrogram}
              />
            </SettingsRow>
          </div>

          <SettingsRow title={t("settings.compute")} hint={t("settings.computeHint")}>
            <SegmentedControl<ComputeDevice>
              aria-label={t("settings.compute")}
              value={computeDevice}
              options={[
                { value: "cpu", label: t("settings.computeCpu") },
                { value: "gpu", label: t("settings.computeGpu") },
              ]}
              onChange={(d) => void onComputeDeviceChange(d)}
            />
          </SettingsRow>
        </div>
      </section>

      <SettingsPathsPanel />
    </div>
  );
}
