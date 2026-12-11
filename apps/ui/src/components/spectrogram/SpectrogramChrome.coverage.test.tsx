import { act, createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PREDICT_SETTINGS } from "../../workspace/predictSettings";
import { renderWithProviders } from "../../test/render";
import { PredictAdvancedParamsDialog } from "../PredictAdvancedParamsDialog";
import { PredictResultsClassesToolsPanel } from "../PredictResultsClassesToolsPanel";
import { ALL_COLUMNS, DEFAULT_VISIBLE } from "./detectionTableColumns";
import { DetectionsTableModals } from "./DetectionsTableModals";
import { SpectrogramSimplePlot } from "./SpectrogramSimplePlot";
import { SpectrogramStudioSegmentRail } from "./SpectrogramStudioSegmentRail";

describe("spectrogram chrome", () => {
  it("draws the plot, the segment rail, class tools, and the detection dialogs", () => {
    const seekAreaRef = createRef<HTMLDivElement>();
    const typesDialogRef = createRef<HTMLDivElement>();
    const columnsDialogRef = createRef<HTMLDivElement>();
    const onToggle = vi.fn();
    const onApply = vi.fn();
    const view = renderWithProviders(
      <div>
        <SpectrogramSimplePlot
          studioChrome
          isScientific
          seekAreaRef={seekAreaRef}
          handPanArmed
          canScrollTime
          specHeight={180}
          onSeekPointerDown={() => undefined}
          onSeekPointerMove={() => undefined}
          onSeekPointerUp={() => undefined}
          onSeekClick={() => undefined}
          updateHoverFromClient={() => undefined}
          setHoverCoords={() => undefined}
          seekToTime={() => undefined}
          viewStart={0}
          viewSpan={20}
          visibleSpan={20}
          duration={60}
          tileMediaStyle={{}}
          grayTileSrc=""
          colormap="gray"
          tileReloadToken="1"
          wavPath="/proj/01.wav"
          plotWidth={400}
          onTileLoading={() => undefined}
          onTileLoaded={() => undefined}
          onTileFailed={() => undefined}
          showTileLoadingOverlay={false}
          overlayOnSpec
          hasLabels
          overlaySegments={[]}
          labelNames={["BR"]}
          labelDeltaT={0.01}
          labelTimeUnit="seconds"
          labelColorMap={{}}
          hiddenLabels={new Set()}
          soloLabel={null}
          selectedSegment={null}
          markOpacity={0.6}
          showProbabilityLabels
          axisMaxHz={16000}
          onSegmentClick={() => undefined}
          loopRegion={null}
          timeSelectionDraft={null}
          timeSelection={{ start: 1, end: 3 }}
          playheadFrac={0.2}
          setViewStartClamped={() => undefined}
        />
        <SpectrogramStudioSegmentRail
          meta={{ path: "/proj/01.wav", duration_sec: 60, sample_rate: 22050, channels: 1 }}
          channel={1}
          duration={60}
          wavPath="/proj/01.wav"
          viewStart={0}
          viewSpan={20}
          segmentIndex={0}
          showSpectrogram
          onViewStartChange={() => undefined}
          onSegmentSelect={() => undefined}
          studioFilePicker={{
            open: true,
            onToggle: () => undefined,
            files: [{ name: "01.wav" }, { name: "02.wav" }],
            activeFileName: "01.wav",
            onSelect: () => undefined,
            canPrev: true,
            canNext: true,
            onPrev: () => undefined,
            onNext: () => undefined,
          }}
          classesFilterOpen={false}
          classesToolsOpen={false}
          setClassesFilterOpen={() => undefined}
          onClassesToolsOpenChange={() => undefined}
          labelSource={{
            kind: "original",
            originalAvailable: true,
            filteredAvailable: true,
            fileName: "01_predicted.txt",
            onChange: () => undefined,
          }}
          colormap="gray"
          setColormap={() => undefined}
        />
        <PredictResultsClassesToolsPanel
          entries={[
            { label: "BR", count: 2 },
            { label: "SS", count: 0 },
          ]}
          modelClasses={["BR", "SS"]}
          hidden={new Set(["BR"])}
          colorMap={new Map()}
          probabilityFloor={50}
          onProbabilityFloorChange={() => undefined}
          showProbability
          showAnnotations
          annotationsAvailable
          onToggle={onToggle}
          onShowProbabilityChange={() => undefined}
          onShowAnnotationsChange={() => undefined}
          onResetAll={() => undefined}
        />
        <DetectionsTableModals
          typesOpen
          columnsOpen
          setTypesOpen={() => undefined}
          setColumnsOpen={() => undefined}
          typesDialogRef={typesDialogRef}
          columnsDialogRef={columnsDialogRef}
          effectiveScope="file"
          typeSummary={[{ label: "BR", count: 2 }]}
          rowsLength={2}
          filteredByConfidence={false}
          colorMap={new Map()}
          publicationNames={{}}
          visibleCols={DEFAULT_VISIBLE}
          visibleCount={ALL_COLUMNS.length}
          toggleColumn={() => undefined}
        />
        <PredictAdvancedParamsDialog
          open
          settings={{ ...DEFAULT_PREDICT_SETTINGS, outputPath: "", verbosity: 2 }}
          suggestedPath="/proj/01_predicted.txt"
          onCancel={() => undefined}
          onApply={onApply}
        />
      </div>,
    );
    expect(view.container.textContent).toContain("BR");
    const apply = Array.from(document.body.querySelectorAll("button")).find((node) =>
      /Применить|Apply/.test(node.textContent ?? ""),
    );
    if (apply) act(() => apply.click());
    view.unmount();
  });
});
