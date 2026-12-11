import { useState } from "react";
import { act } from "react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import { PredictProjectModelFrames } from "../PredictProjectModelFrames";
import { SpectrogramSpecHeaderBar } from "../SpectrogramSpecHeaderBar";
import { SpectrogramZoomSlider } from "../SpectrogramZoomSlider";
import {
  SpectrogramAudioLogicLcd,
  SpectrogramAudioLogicOpacity,
  SpectrogramAudioLogicRightSliders,
  SpectrogramAudioLogicVolume,
  SpectrogramAudioLogicZoom,
} from "./SpectrogramAudioStudioControls";

function Controls() {
  const [zoom, setZoom] = useState(0.2);
  const [volume, setVolume] = useState(0.8);
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PredictProjectModelFrames
        projectName="Fjord"
        modelId="orcai-isl-v1"
        modelSettingsOpen={open}
        onToggleModelSettings={() => setOpen((v) => !v)}
      />
      <SpectrogramSpecHeaderBar
        fileName="01.wav"
        sampleRateHz={48000}
        channel={1}
        durationSec={60}
      />
      <SpectrogramZoomSlider value={zoom} onChange={setZoom} onCommit={() => undefined} />
      <SpectrogramAudioLogicLcd
        studioTransport
        playheadSec={1.5}
        duration={60}
        channel={1}
        lcdTransport="playing"
        lcdWindowT0={0}
        lcdWindowT1={20}
      />
      <SpectrogramAudioLogicVolume volume={volume} canControl onVolumeChange={setVolume} />
      <SpectrogramAudioLogicZoom
        studioZoom={{ value: zoom, onChange: setZoom, onCommit: () => undefined, disabled: false }}
      />
      <SpectrogramAudioLogicOpacity
        studioMarkOpacity={{ value: 0.6, onChange: () => undefined, disabled: false }}
      />
      <SpectrogramAudioLogicRightSliders
        volume={volume}
        setVolume={setVolume}
        studioSlidersReset={{ atDefault: false, onReset: () => setZoom(0) }}
        studioHandPan={{ armed: false, onToggle: () => undefined }}
        logicZoom={<span>zoom</span>}
        logicVolume={<span>vol</span>}
      />
    </div>
  );
}

describe("spectrogram chrome controls", () => {
  it("renders the project frames, header, zoom, and transport tools", () => {
    const view = renderWithProviders(<Controls />);
    expect(view.container.textContent).toMatch(/Fjord/);
    expect(view.container.textContent).toMatch(/01\.wav/);
    const range = view.container.querySelector("input");
    act(() => {
      if (range) {
        range.value = "0.8";
        range.dispatchEvent(new Event("input", { bubbles: true }));
        range.dispatchEvent(new Event("change", { bubbles: true }));
      }
      view.container.querySelector("button")?.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true }),
      );
    });
    view.unmount();
  });
});
