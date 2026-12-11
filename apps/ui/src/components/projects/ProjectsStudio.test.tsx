import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import type {
  ProjectAnnotations,
  ProjectRecord,
  ProjectRecordingTable,
  ProjectSummary,
  ProjectTableRow,
} from "../../api/projects";
import { renderWithProviders } from "../../test/render";
import { ProjectAnnotationsTab } from "./ProjectAnnotationsTab";
import { ProjectCreateWizard } from "./ProjectCreateWizard";
import { ProjectHeaderCard } from "./ProjectHeaderCard";
import { ProjectNextSteps, ProjectReadinessPanel } from "./ProjectReadinessPanel";
import { ProjectCsvToggles } from "./ProjectCsvToggles";
import { ProjectRecordingsTab } from "./ProjectRecordingsTab";
import { ProjectStudioMetrics } from "./ProjectStudioMetrics";
import { ProjectsActionsBar } from "./ProjectsActionsBar";
import { ProjectTabs } from "./ProjectTabs";

const summary = (over: Partial<ProjectSummary> = {}): ProjectSummary => ({
  project_id: "p1",
  display_name: "Isafjordur-2026",
  project_kind: "recognition",
  focus: "full",
  metrics: {
    recordings: 12,
    annotations: 9,
    predicted: 7,
    trained_models: 1,
    recordings_total: 12,
    annotations_total: 12,
  },
  primary_model_name: "orcai-isl-v1",
  recording_table: { path: "/p/recording_table.csv", sync_status: "current" },
  readiness: {
    recordings: "ready",
    annotations: "ready",
    predict: "ready",
    datasets: "ready",
    model: "ready",
  },
  readiness_lines: {
    recordings: { state: "ready", wav_count: 12, table_rows: 12 },
    annotations: { state: "ready", annotated: 9, total: 12 },
    predict: { state: "ready", predicted: 7, total: 12 },
    datasets: { state: "ready", file_count: 3, has_tvt_dir: true },
    model: { state: "ready", checkpoint_count: 1, model_name: "orcai-isl-v1" },
  },
  next_actions: ["predict", "train", "filter"],
  ...over,
});

const row = (over: Partial<ProjectTableRow> = {}): ProjectTableRow => ({
  recording: "01.wav",
  in_table: true,
  cells: { recording: "01.wav", channel: "1" },
  wav_path: "/p/recordings/01.wav",
  wav_exists: true,
  size_bytes: 1024,
  duration_sec: 60,
  sample_rate_hz: 48_000,
  channels: 2,
  resample_to_hz: null,
  annotation_path: null,
  annotation_exists: false,
  predict_status: "none",
  predicted_path: null,
  channel: 1,
  duplicate: false,
  ...over,
});

const table = (rows: ProjectTableRow[], over: Partial<ProjectRecordingTable> = {}): ProjectRecordingTable => ({
  project_id: "p1",
  table_path: "/p/recording_table.csv",
  table_exists: true,
  updated_at: 1_757_000_000,
  columns: ["recording", "channel", "HERDING"],
  standard_columns: ["recording", "channel"],
  class_columns: ["HERDING"],
  calls: ["HERDING"],
  target_sampling_rate_hz: 48_000,
  default_channel: 1,
  row_count: rows.length,
  rows,
  ...over,
});

const recordingsProps = {
  loading: false,
  mode: "full" as const,
  selected: new Set<string>(),
  busy: false,
  canModify: true,
  engineReady: true,
  showAllColumns: false,
  autoSyncCsv: true,
  tableNeedsRefresh: false,
  onToggleRow: vi.fn(),
  onSelectAll: vi.fn(),
  onClearSelection: vi.fn(),
  onRefreshTable: vi.fn(),
  onAddWav: vi.fn(),
  onImportWavPaths: vi.fn(),
  onDeleteSelected: vi.fn(),
  onChannelChange: vi.fn(),
};

describe("ProjectCreateWizard · m32", () => {
  it("renders three focus cards as radios and disables Next until name + dir", () => {
    const onFocus = vi.fn();
    const { container, unmount } = renderWithProviders(
      <ProjectCreateWizard
        focus="recognition"
        displayName=""
        parentDir=""
        phase="form"
        busy={false}
        sidecarOnline
        error={null}
        onFocus={onFocus}
        onDisplayName={vi.fn()}
        onPickParent={vi.fn()}
        onCancel={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    const radios = container.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(radios.length).toBe(3);
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
    expect(container.querySelectorAll(".ps-focus-card.is-selected").length).toBe(1);
    // CLI hint per focus card (soft focus, not a lock)
    const cmds = Array.from(container.querySelectorAll(".ps-focus-card-cmd")).map(
      (el) => el.textContent ?? "",
    );
    expect(cmds.length).toBe(3);
    expect(cmds[0]).toMatch(/predict/);
    expect(cmds[1]).toMatch(/train/);
    expect(cmds[2]).toMatch(/predict.*train/);
    expect(container.querySelectorAll(".ps-focus-tile-search").length).toBe(2);
    expect(container.querySelectorAll(".ps-focus-tile-train").length).toBe(2);
    expect(container.querySelectorAll(".ps-focus-plus").length).toBe(1);
    expect(radios[2].classList.contains("is-full")).toBe(true);

    act(() => radios[2].click());
    expect(onFocus).toHaveBeenCalledWith("full");

    const next = container.querySelector<HTMLButtonElement>(".ps-btn-primary");
    expect(next?.disabled).toBe(true);
    unmount();
  });

  it("enables Next with name + dir and shows slug preview; init phase hides Next", () => {
    const onNext = vi.fn();
    const { container, unmount } = renderWithProviders(
      <ProjectCreateWizard
        focus="full"
        displayName="Fjord Field 2026"
        parentDir="/Users/me/orcai"
        phase="form"
        busy={false}
        sidecarOnline
        error={null}
        onFocus={vi.fn()}
        onDisplayName={vi.fn()}
        onPickParent={vi.fn()}
        onCancel={vi.fn()}
        onNext={onNext}
      />,
    );
    const dir = container.querySelector<HTMLInputElement>(".ps-input.is-mono");
    expect(dir?.value).toMatch(/\/Users\/me\/orcai\/fjord[-_]field[-_]2026/i);
    const next = container.querySelector<HTMLButtonElement>(".ps-btn-primary");
    expect(next?.disabled).toBe(false);
    act(() => next!.click());
    expect(onNext).toHaveBeenCalledTimes(1);
    unmount();

    const r2 = renderWithProviders(
      <ProjectCreateWizard
        focus="full"
        displayName="X"
        parentDir="/p"
        phase="init"
        busy
        sidecarOnline
        error={null}
        onFocus={vi.fn()}
        onDisplayName={vi.fn()}
        onPickParent={vi.fn()}
        onCancel={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    expect(r2.container.querySelector(".ps-btn-primary")).toBeNull();
    expect(r2.container.querySelector('[role="status"]')).toBeTruthy();
    expect(r2.container.querySelectorAll('[role="radio"]').length).toBe(0);
    r2.unmount();
  });

  it("Enter continues when Next is enabled; Escape cancels like the button", () => {
    const onNext = vi.fn();
    const onCancel = vi.fn();
    const ready = renderWithProviders(
      <ProjectCreateWizard
        focus="recognition"
        displayName="Fjord"
        parentDir="/Users/me"
        phase="form"
        busy={false}
        sidecarOnline
        error={null}
        onFocus={vi.fn()}
        onDisplayName={vi.fn()}
        onPickParent={vi.fn()}
        onCancel={onCancel}
        onNext={onNext}
      />,
    );
    const name = ready.container.querySelector<HTMLInputElement>("input.ps-input:not(.is-mono)")!;
    const dir = ready.container.querySelector<HTMLInputElement>("input.ps-input.is-mono")!;
    act(() => {
      name.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onNext).toHaveBeenCalledTimes(1);
    act(() => {
      dir.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onNext).toHaveBeenCalledTimes(2);
    const goal = ready.container.querySelectorAll<HTMLButtonElement>('[role="radio"]')[1]!;
    act(() => {
      goal.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onNext).toHaveBeenCalledTimes(3);
    const pick = Array.from(ready.container.querySelectorAll("button")).find((node) =>
      node.classList.contains("ps-btn") && !node.classList.contains("ps-btn-primary"),
    )!;
    act(() => {
      pick.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(onNext).toHaveBeenCalledTimes(3);
    act(() => {
      window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    ready.unmount();

    const blocked = renderWithProviders(
      <ProjectCreateWizard
        focus="recognition"
        displayName=""
        parentDir="/Users/me"
        phase="form"
        busy={false}
        sidecarOnline
        error={null}
        onFocus={vi.fn()}
        onDisplayName={vi.fn()}
        onPickParent={vi.fn()}
        onCancel={vi.fn()}
        onNext={onNext}
      />,
    );
    const emptyName = blocked.container.querySelector<HTMLInputElement>("input.ps-input:not(.is-mono)")!;
    act(() => {
      emptyName.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(onNext).toHaveBeenCalledTimes(3);
    const blockedGoal = blocked.container.querySelector<HTMLButtonElement>('[role="radio"]')!;
    act(() => {
      blockedGoal.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(onNext).toHaveBeenCalledTimes(3);
    blocked.unmount();

    const offline = renderWithProviders(
      <ProjectCreateWizard
        focus="recognition"
        displayName="Fjord"
        parentDir="/Users/me"
        phase="form"
        busy={false}
        sidecarOnline={false}
        error={null}
        onFocus={vi.fn()}
        onDisplayName={vi.fn()}
        onPickParent={vi.fn()}
        onCancel={vi.fn()}
        onNext={onNext}
      />,
    );
    const offlineName = offline.container.querySelector<HTMLInputElement>(
      "input.ps-input:not(.is-mono)",
    )!;
    act(() => {
      offlineName.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(onNext).toHaveBeenCalledTimes(3);
    offline.unmount();

    const creatingCancel = vi.fn();
    const creating = renderWithProviders(
      <ProjectCreateWizard
        focus="recognition"
        displayName="Fjord"
        parentDir="/Users/me"
        phase="init"
        busy
        sidecarOnline
        error={null}
        onFocus={vi.fn()}
        onDisplayName={vi.fn()}
        onPickParent={vi.fn()}
        onCancel={creatingCancel}
        onNext={onNext}
      />,
    );
    act(() => {
      window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(creatingCancel).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(3);
    creating.unmount();
  });
});

describe("ProjectRecordingsTab · m33 / m34", () => {
  it("m33 empty state: title, steps, drop hint, WAV icon and add WAV action", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectRecordingsTab {...recordingsProps} table={table([])} mode="empty" />,
    );
    expect(container.querySelector(".ps-drop-fill .ps-empty")).toBeTruthy();
    expect(container.querySelector(".ps-empty-title")).toBeTruthy();
    expect(container.querySelector(".ps-empty-drop-hint")).toBeTruthy();
    expect(container.querySelector(".ps-empty-icon")).toBeTruthy();
    expect(container.querySelector(".ps-empty-icon")?.textContent).toMatch(/WAV/);
    expect(container.querySelectorAll(".ps-empty-actions .ps-btn").length).toBe(1);
    expect(container.querySelector(".ps-empty-drop-mark")).toBeTruthy();
    expect(container.querySelector(".ps-table")).toBeNull();
    unmount();
  });

  it("renders CSV rows with computed columns, editable channel and 96k resample mark", () => {
    const onChannelChange = vi.fn();
    const rows = [
      row(),
      row({
        recording: "02.wav",
        sample_rate_hz: 96_000,
        resample_to_hz: 48_000,
        annotation_exists: true,
        annotation_path: "/p/a/02.txt",
        predict_status: "done",
        channel: 2,
      }),
      row({ recording: "03.wav", in_table: false, wav_exists: false }),
    ];
    const { container, unmount } = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={table(rows)}
        onChannelChange={onChannelChange}
        selected={new Set(["01.wav"])}
      />,
    );
    expect(container.querySelectorAll("tbody tr").length).toBe(3);
    expect(container.querySelectorAll("tbody tr.is-selected").length).toBe(1);
    // 96 kHz → 48 kHz mark
    expect(container.textContent).toMatch(/96/);
    expect(container.querySelectorAll(".ps-tag.is-warn").length).toBeGreaterThanOrEqual(2); // resample + not in table
    expect(container.querySelectorAll(".ps-tag.is-err").length).toBe(1); // wav missing
    expect(container.querySelector(".ps-hint-bar.is-warn")).toBeTruthy(); // table stale
    const staleKids = Array.from(
      container.querySelector(".ps-recordings-drop")?.children ?? [],
    );
    expect(staleKids[0]?.classList.contains("ps-keybar-row")).toBe(true);
    expect(staleKids[0]?.firstElementChild?.classList.contains("ps-keybar")).toBe(true);
    expect(staleKids.findIndex((el) => el.classList.contains("ps-hint-bar"))).toBeGreaterThan(0);
    expect(container.querySelector(".ps-pill.is-done")).toBeTruthy();

    const channelInputs = container.querySelectorAll<HTMLInputElement>(".ps-channel-input");
    expect(channelInputs.length).toBe(3);
    expect(channelInputs[1].value).toBe("2");
    expect(channelInputs[2].disabled).toBe(true); // not in table → cannot edit

    // Channel is editable inline and bounded by the file's channel count.
    expect(channelInputs[0].getAttribute("min")).toBe("1");
    expect(channelInputs[0].getAttribute("max")).toBe("2");
    expect(channelInputs[0].disabled).toBe(false);

    // footer: updated + rows + base channel (filename only when missing, in header metrics)
    expect(container.querySelector(".ps-footer")?.textContent).toMatch(/3 rows|default channel/i);
    expect(container.querySelectorAll(".ps-footer .ps-footer-stat").length).toBe(3);
    // Predict CTA lives on the page tab strip. The light key in the table bar is Add WAV.
    expect(container.textContent).not.toMatch(/Распознать|\bPredict\b/);
    expect(container.querySelector(".ps-btn-primary")?.textContent).toMatch(/Добавить WAV|Add WAV/);
    unmount();
  });

  it("shows auto-sync latch and disables refresh when auto-sync is on", () => {
    const onToggleAutoSyncCsv = vi.fn();
    const onRefreshTable = vi.fn();
    const toggles = renderWithProviders(
      <ProjectCsvToggles
        showAllColumns={false}
        autoSyncCsv={false}
        busy={false}
        onToggleColumns={vi.fn()}
        onToggleAutoSyncCsv={onToggleAutoSyncCsv}
      />,
    );
    expect(toggles.container.textContent).toMatch(
      /Обновлять столбцы CSV автоматически|Update CSV columns automatically/,
    );
    const sync = Array.from(toggles.container.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
      /Обновлять столбцы CSV автоматически|Update CSV columns automatically/i.test(b.textContent ?? ""),
    );
    act(() => {
      sync?.click();
    });
    expect(onToggleAutoSyncCsv).toHaveBeenCalledWith(true);
    toggles.unmount();

    const { container, unmount } = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={table([row({ in_table: false })])}
        autoSyncCsv={false}
        tableNeedsRefresh
        onRefreshTable={onRefreshTable}
      />,
    );
    expect(container.textContent).not.toMatch(
      /Обновлять столбцы CSV автоматически|Update CSV columns automatically/,
    );

    const manual = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={table([row()])}
        autoSyncCsv={false}
        tableNeedsRefresh
        onRefreshTable={onRefreshTable}
      />,
    );
    const refreshManual = Array.from(
      manual.container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => /Обновить таблицу|Refresh table/i.test(b.textContent ?? ""));
    expect(refreshManual?.disabled).toBe(false);
    expect(refreshManual?.classList.contains("ps-btn-attention")).toBe(true);
    manual.unmount();

    const auto = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={table([row()])}
        autoSyncCsv
        tableNeedsRefresh
        guidedAction="sync_table"
        onRefreshTable={onRefreshTable}
      />,
    );
    const refreshAuto = Array.from(
      auto.container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => /Обновить таблицу|Refresh table/i.test(b.textContent ?? ""));
    expect(refreshAuto?.disabled).toBe(true);
    expect(refreshAuto?.classList.contains("ps-btn-attention")).toBe(false);
    auto.unmount();

    const locked = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={table([row()])}
        autoSyncCsv={false}
        tableNeedsRefresh
        busy
        onRefreshTable={onRefreshTable}
      />,
    );
    const refreshLocked = Array.from(
      locked.container.querySelectorAll<HTMLButtonElement>("button"),
    ).find((b) => /Обновить таблицу|Refresh table/i.test(b.textContent ?? ""));
    expect(refreshLocked?.disabled).toBe(true);
    expect(refreshLocked?.classList.contains("ps-btn-attention")).toBe(false);
    locked.unmount();

    const css = readFileSync(new URL("../../styles/projects-studio.css", import.meta.url), "utf8");
    expect(css).toMatch(
      /\.ps-keybar \.ps-keybar-refresh:disabled\s*\{[^}]*opacity:\s*0\.45/s,
    );
    unmount();
  });

  it("places the csv capsule between the section tabs and the trailing action", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectTabs
        active="recordings"
        counts={{}}
        onChange={vi.fn()}
        tools={
          <ProjectCsvToggles
            showAllColumns
            autoSyncCsv={false}
            busy={false}
            onToggleColumns={vi.fn()}
            onToggleAutoSyncCsv={vi.fn()}
          />
        }
        trailing={<button type="button">Распознать</button>}
      />,
    );
    const row = container.querySelector(".ps-tabs-row");
    const kids = Array.from(row?.children ?? []);
    expect(kids[0]?.classList.contains("ps-tabs")).toBe(true);
    expect(kids[0]?.querySelector('[role="tablist"]')).toBeTruthy();
    expect(kids[1]?.classList.contains("ps-csv-toggles")).toBe(true);
    expect(kids[2]?.classList.contains("ps-tabs-trailing")).toBe(true);
    const columns = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
      /Показать все столбцы CSV|Show all CSV columns/i.test(b.textContent ?? ""),
    );
    expect(columns?.classList.contains("predict-tab")).toBe(true);
    expect(columns?.classList.contains("is-on")).toBe(true);
    expect(columns?.getAttribute("aria-pressed")).toBe("true");
    const sync = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find((b) =>
      /Обновлять столбцы CSV автоматически|Update CSV columns automatically/i.test(b.textContent ?? ""),
    );
    expect(sync?.classList.contains("is-on")).toBe(false);
    expect(sync?.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector('[role="tablist"] .ps-csv-toggles')).toBeNull();
    const css = readFileSync(new URL("../../styles/projects-studio.css", import.meta.url), "utf8");
    expect(css).toMatch(
      /\.ps-tabs-row\s*\{[^}]*grid-template-columns:\s*auto minmax\(max-content, 1fr\) auto/s,
    );
    expect(css).toMatch(/\.ps-tabs-row > \.ps-csv-toggles\s*\{[^}]*justify-self:\s*center/s);
    expect(css).toMatch(
      /\.ps-tabs-row > \.ps-csv-toggles\.is-end\s*\{[^}]*justify-self:\s*end/s,
    );
    expect(css).toMatch(/\.ps-tabs-trailing\s*\{[^}]*grid-column:\s*3/s);
    const shifted = renderWithProviders(
      <ProjectCsvToggles
        showAllColumns={false}
        autoSyncCsv={false}
        busy={false}
        alignEnd
        onToggleColumns={vi.fn()}
        onToggleAutoSyncCsv={vi.fn()}
      />,
    );
    expect(shifted.container.querySelector(".ps-csv-toggles")?.classList.contains("is-end")).toBe(
      true,
    );
    shifted.unmount();
    unmount();
  });

  it("orders recording keys and keeps the counter on the button line", () => {
    const chosen = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={table([row(), row({ recording: "02.wav" })])}
        selected={new Set(["01.wav"])}
      />,
    );
    const bar = chosen.container.querySelector(".ps-keybar");
    const buttons = Array.from(bar?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    expect(buttons.map((b) => b.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      expect.stringMatching(/Добавить WAV|Add WAV/),
      expect.stringMatching(/^Удалить WAV$|^Delete WAV$/),
      expect.stringMatching(/Обновить таблицу|Refresh table/),
    ]);
    expect(buttons[0]?.classList.contains("ps-btn-primary")).toBe(true);
    expect(buttons[1]?.classList.contains("ps-btn-danger")).toBe(true);
    expect(buttons[1]?.querySelector(".ps-icon-cross")).toBeTruthy();
    expect(buttons[1]?.disabled).toBe(false);
    expect(buttons[2]?.classList.contains("ps-keybar-refresh")).toBe(true);
    expect(chosen.container.querySelector(".ps-table-recordings")).toBeTruthy();
    expect(chosen.container.querySelector(".ps-table-wrap.is-fill")).toBeTruthy();
    expect(chosen.container.querySelector(".ps-table-wrap")?.className).not.toContain("max-h-");
    const selectAll = chosen.container.querySelector(
      "thead .ps-col-select input[type=checkbox]",
    ) as HTMLInputElement | null;
    expect(selectAll).toBeTruthy();
    expect(selectAll?.indeterminate).toBe(true);
    recordingsProps.onSelectAll.mockClear();
    act(() => selectAll?.click());
    expect(recordingsProps.onSelectAll).toHaveBeenCalled();
    const css = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../styles/projects-studio.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.ps-table th\.ps-col-select,\s*\.ps-table td\.ps-col-select\s*\{[^}]*box-shadow:\s*inset -1px 0 0 var\(--m16-table-rim-outer, #2a2c2f\)/s,
    );
    expect(css).not.toMatch(/\.ps-table:has\(th\.ps-col-select\)/);
    expect(css).not.toMatch(/\.ps-table-recordings[^{]*position:\s*sticky/);
    expect(css).not.toMatch(/\.ps-table th\s*\{[^}]*inset 0 -1px 0/s);
    expect(css).toMatch(
      /\.ps-table tbody tr\s*\{[^}]*background:\s*var\(--m16-table-row-a, #101112\)/s,
    );
    expect(css).toMatch(
      /\.ps-table tbody tr:nth-child\(even\)\s*\{[^}]*background:\s*var\(--m16-table-row-b, #0f1011\)/s,
    );
    expect(css).toMatch(
      /\.ps-footer-stat\s*\{[^}]*color:\s*var\(--lcd-accent, #7dffa3\)/s,
    );
    expect(css).toMatch(/\.ps-table-wrap\.is-fill\s*\{[^}]*flex:\s*1 1 auto/s);
    expect(css).toMatch(
      /\.ps-project-tabpanel > \.ps-recordings-drop\s*\{[^}]*flex:\s*1 1 auto/s,
    );
    expect(css).toMatch(/\.ps-keybar\s*\{[^}]*width:\s*fit-content/s);
    expect(css).toMatch(/\.ps-keybar\s*\{[^}]*max-width:\s*100%/s);
    expect(css).not.toMatch(/\.ps-keybar\s*\{[^}]*(?<!-)width:\s*100%/s);
    expect(css).toMatch(/\.ps-keybar\s*\{[^}]*border-radius:\s*999px/s);
    expect(css).toMatch(/\.ps-keybar\s*\{[^}]*flex-wrap:\s*nowrap/s);
    expect(css).toMatch(/\.ps-keybar-slot\s*\{[^}]*display:\s*grid/s);
    expect(css).toMatch(/\.ps-keybar-match\s*\{[^}]*visibility:\s*hidden/s);
    expect(css).toMatch(
      /\.ps-keybar\s*\{[^}]*height:\s*calc\(var\(--ctrl-h, 2rem\) \+ 0\.5rem \+ 2px\)/s,
    );
    expect(chosen.container.querySelector(".ps-keybar-row")?.firstElementChild).toBe(bar);
    expect(css).toMatch(/\.ps-keybar \.ps-btn\s*\{[^}]*border-radius:\s*999px/s);
    expect(css).not.toMatch(
      /\.ps-keybar \.ps-keybar-refresh[^{]*\{[^}]*margin-left:\s*auto/,
    );
    expect(css).toMatch(/\.ps-keybar-count\s*\{[^}]*border-radius:\s*999px/s);
    const count = bar?.querySelector(".ps-keybar-count");
    expect(count?.querySelector(".ps-keybar-count-n")?.textContent).toBe("1");
    expect(count?.querySelector(".ps-keybar-count-of")?.textContent).toBe("/ 2");
    expect(count?.getAttribute("aria-label")).toMatch(/Выбрано 1 из 2|Selected 1 of 2/);
    chosen.unmount();

    const none = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={table([row()])}
        selected={new Set()}
      />,
    );
    const del = Array.from(none.container.querySelectorAll<HTMLButtonElement>(".ps-keybar button")).find(
      (b) => /Удалить WAV|Delete WAV/.test(b.textContent ?? ""),
    );
    expect(del?.disabled).toBe(true);
    expect(del?.classList.contains("ps-btn-danger")).toBe(false);
    expect(del?.querySelector(".ps-icon-cross")).toBeTruthy();
    none.unmount();
  });

  it("m35 lab/field recordings share table chrome (no mode-specific hint bars)", () => {
    // Recordings tab dropped data-hint="field"|"predict-seed"; lab vs field no longer
    // forks hint chrome here (soft focus lives elsewhere). Both modes show the table toolbar.
    const rows = [row()];
    const lab = renderWithProviders(
      <ProjectRecordingsTab {...recordingsProps} table={table(rows)} mode="lab" />,
    );
    expect(lab.container.querySelector('[data-hint="field"]')).toBeNull();
    expect(lab.container.querySelector('[data-hint="predict-seed"]')).toBeNull();
    expect(lab.container.querySelector(".ps-keybar")).toBeTruthy();
    lab.unmount();

    const field = renderWithProviders(
      <ProjectRecordingsTab {...recordingsProps} table={table(rows)} mode="field" />,
    );
    expect(field.container.querySelector('[data-hint="field"]')).toBeNull();
    expect(field.container.querySelector('[data-hint="predict-seed"]')).toBeNull();
    expect(field.container.querySelector(".ps-keybar")).toBeTruthy();
    field.unmount();
  });
});

describe("ProjectReadinessPanel · m36", () => {
  it("renders five lamp cards; ready → is-ready, attention → is-attention", () => {
    const s = summary({
      readiness: {
        recordings: "ready",
        annotations: "needed",
        predict: "needed",
        datasets: "empty",
        model: "ready",
      },
      readiness_lines: {
        ...summary().readiness_lines,
        annotations: { state: "needed", annotated: 3, total: 12 },
        predict: { state: "needed", predicted: 0, total: 12 },
        datasets: { state: "empty", file_count: 0, has_tvt_dir: false },
      },
    });
    const { container, unmount } = renderWithProviders(
      <ProjectReadinessPanel
        summary={s}
        focus="full"
        loading={false}
        online
      />,
    );
    const cards = container.querySelectorAll(".ps-readiness-card");
    expect(cards.length).toBe(5);
    expect(container.querySelectorAll(".ps-readiness-card.is-ready").length).toBe(2);
    expect(container.querySelectorAll(".ps-readiness-card.is-attention").length).toBe(1);
    expect(container.querySelectorAll(".ps-lamp").length).toBe(5);
    unmount();
  });

  it("next steps toggle lists actions with CLI commands; partial predict hides the full-cycle line", () => {
    const onNextStep = vi.fn();
    const { container, unmount } = renderWithProviders(
      <ProjectNextSteps
        summary={summary()}
        focus="full"
        onNextStep={onNextStep}
      />,
    );
    const steps = container.querySelectorAll<HTMLButtonElement>(".ps-next-step");
    expect(steps.length).toBeGreaterThan(0);
    const cmds = Array.from(container.querySelectorAll(".ps-next-step-cmd")).map(
      (el) => el.textContent ?? "",
    );
    expect(cmds.join(" ")).toMatch(/predict/);
    expect(cmds.join(" ")).toMatch(/train/);
    expect(cmds.join(" ")).toMatch(/filter-predictions/);
    expect(container.querySelector(".ps-full-cycle")).toBeNull();
    expect(container.querySelector(".ps-next-step.is-guided")).toBeTruthy();
    act(() => steps[0].click());
    expect(onNextStep).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("full-cycle line appears only after every recording is predicted", () => {
    const done = summary({
      readiness_lines: {
        ...summary().readiness_lines,
        predict: { state: "ready", predicted: 12, total: 12 },
      },
    });
    const { container, unmount } = renderWithProviders(
      <ProjectNextSteps
        summary={done}
        focus="full"
        onNextStep={vi.fn()}
      />,
    );
    expect(container.querySelector(".ps-full-cycle")?.textContent).toMatch(
      /полному циклу|full cycle/i,
    );
    unmount();
  });

  it("offline → hint instead of cards", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectReadinessPanel
        summary={null}
        focus="full"
        loading={false}
        online={false}
      />,
    );
    expect(container.querySelectorAll(".ps-readiness-card").length).toBe(0);
    expect(container.textContent?.length).toBeGreaterThan(0);
    unmount();
  });

  it("field focus dims annotations/datasets/model; not-required copy", () => {
    const s = summary({
      readiness: {
        recordings: "ready",
        annotations: "empty",
        predict: "needed",
        datasets: "empty",
        model: "empty",
      },
      readiness_lines: {
        ...summary().readiness_lines,
        annotations: { state: "empty", annotated: 0, total: 12 },
        predict: { state: "needed", predicted: 0, total: 12 },
        datasets: { state: "empty", file_count: 0, has_tvt_dir: false },
        model: { state: "empty", checkpoint_count: 0, model_name: null },
      },
    });
    const { container, unmount } = renderWithProviders(
      <ProjectReadinessPanel
        summary={s}
        focus="recognition"
        loading={false}
        online
      />,
    );
    expect(container.querySelectorAll(".ps-readiness-card.is-inactive").length).toBe(3);
    expect(container.querySelectorAll(".ps-readiness-card.is-ready").length).toBe(1);
    expect(container.textContent).toMatch(/не требуется|not required/i);
    expect(container.textContent).not.toMatch(/нет аннотаций|no annotations/i);
    unmount();
  });

  it("annotation lamp shows the paired count and turns yellow when that is the first step", () => {
    const s = summary({
      readiness_lines: {
        ...summary().readiness_lines,
        recordings: { state: "ready", wav_count: 12, table_rows: 20 },
        annotations: { state: "ready", annotated: 9, total: 20, paired_files: 5 },
      },
    });
    const { container, unmount } = renderWithProviders(
      <>
        <ProjectReadinessPanel
          summary={s}
          focus="full"
          loading={false}
          online
        />
        <ProjectNextSteps summary={s} focus="full" onNextStep={vi.fn()} />
      </>,
    );
    const annotations = container.querySelectorAll(".ps-readiness-card")[1];
    expect(annotations?.textContent).toMatch(/5 из 12|5 of 12/);
    expect(annotations?.classList.contains("is-attention")).toBe(true);
    expect(annotations?.classList.contains("is-ready")).toBe(false);
    expect(container.querySelector(".ps-next-step-title")?.textContent).toMatch(/7/);
    unmount();
  });

  it("annotation lamp is not green when the table count has no matching txt", () => {
    const s = summary({
      readiness_lines: {
        ...summary().readiness_lines,
        annotations: { state: "ready", annotated: 9, total: 12, paired_files: 0 },
      },
    });
    const { container, unmount } = renderWithProviders(
      <ProjectReadinessPanel
        summary={s}
        focus="training"
        loading={false}
        online
      />,
    );
    const annotations = container.querySelectorAll(".ps-readiness-card")[1];
    expect(annotations?.textContent).toMatch(/нет аннотаций|no annotations/i);
    expect(annotations?.classList.contains("is-ready")).toBe(false);
    unmount();
  });

  it("lab focus dims only predict with not-required copy", () => {
    const s = summary({
      readiness: {
        recordings: "ready",
        annotations: "ready",
        predict: "empty",
        datasets: "needed",
        model: "empty",
      },
    });
    const { container, unmount } = renderWithProviders(
      <ProjectReadinessPanel
        summary={s}
        focus="training"
        loading={false}
        online
      />,
    );
    expect(container.querySelectorAll(".ps-readiness-card.is-inactive").length).toBe(1);
    expect(container.textContent).toMatch(/не требуется|not required/i);
    unmount();
  });
});

describe("ProjectTabs · m02", () => {
  it("four tabs with counts, active tab marked", () => {
    const onChange = vi.fn();
    const { container, unmount } = renderWithProviders(
      <ProjectTabs
        active="recordings"
        counts={{ recordings: 12, annotations: 9, artifacts: 3, parameters: null }}
        onChange={onChange}
      />,
    );
    const tabs = container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(tabs.length).toBe(4);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[0].classList.contains("predict-tab")).toBe(true);
    expect(container.querySelector(".predict-tabs-m03")).toBeTruthy();
    expect(tabs[0].querySelector(".predict-tab-badge")).toBeNull();
    expect(tabs[1].querySelector(".predict-tab-badge")).toBeNull();
    expect(tabs[2].querySelector(".predict-tab-badge")).toBeNull();
    expect(tabs[3].querySelector(".predict-tab-badge")?.textContent).toBe("…");
    act(() => tabs[3].click());
    expect(onChange).toHaveBeenCalledWith("parameters");
    expect(container.querySelectorAll('button:not([role="tab"])').length).toBe(0);
    unmount();
  });

  it("places the steps icon after Parameters inside the section capsule", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectTabs
        active="recordings"
        counts={{}}
        onChange={vi.fn()}
        capsuleEnd={
          <button type="button" className="ps-tabs-steps" aria-label="Показать шаги">
            steps
          </button>
        }
      />,
    );
    const capsule = container.querySelector(".ps-tabs.predict-tabs-m03");
    const tabs = Array.from(capsule?.querySelectorAll('[role="tab"]') ?? []);
    const icon = capsule?.querySelector(".ps-tabs-steps");
    expect(tabs.at(-1)?.id).toBe("projects-tab-parameters");
    expect(icon).toBeTruthy();
    expect(tabs.at(-1)?.compareDocumentPosition(icon as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector(".ps-tabs-row > .ps-tabs-steps")).toBeNull();
    const css = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../styles/projects-studio.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.ps-tabs\.predict-tabs-m03 \.ps-tabs-steps\s*\{[^}]*color:\s*#ffe566/s,
    );
    expect(css).toMatch(
      /\.ps-tabs-steps\.is-on[^{]*\{[^}]*color:\s*#7dffa3/s,
    );
    expect(css).toMatch(
      /\.ps-tabs-steps\.is-on[^{]*\{[^}]*background:\s*transparent/s,
    );
    expect(css).not.toMatch(/\.ps-tabs-steps\.is-on[^{]*\{[^}]*#2a2c2f/s);
    unmount();
  });

  it("field focus shows only recordings and parameters", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectTabs
        active="recordings"
        tabs={["recordings", "parameters"]}
        counts={{ recordings: 4, parameters: null }}
        onChange={vi.fn()}
      />,
    );
    const tabs = container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    expect(tabs.length).toBe(2);
    expect(container.textContent).not.toMatch(/аннотац|annotat/i);
    expect(container.textContent).not.toMatch(/артефакт|artifact/i);
    unmount();
  });

  it("marks the guided next-step tab without selecting it", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectTabs
        active="recordings"
        guidedTab="annotations"
        counts={{ recordings: 1, annotations: 0, artifacts: 0, parameters: null }}
        onChange={vi.fn()}
      />,
    );
    const recordings = container.querySelector('#projects-tab-recordings');
    const annotations = container.querySelector('#projects-tab-annotations');
    expect(recordings?.getAttribute("aria-selected")).toBe("true");
    expect(annotations?.getAttribute("aria-selected")).toBe("false");
    expect(annotations?.classList.contains("is-guided")).toBe(true);
    expect(recordings?.classList.contains("is-guided")).toBe(false);
    unmount();
  });
});

const projectRecord = (over: Partial<ProjectRecord> = {}): ProjectRecord => ({
  id: "p1",
  path: "/tmp/Isafjordur-2026",
  display_name: "Isafjordur-2026",
  description: "",
  orcai_name: "Isafjordur-2026",
  project_kind: "recognition",
  focus: "full",
  focus_source: "stored",
  created_at: 1,
  updated_at: 1,
  recording_table_path: "/tmp/Isafjordur-2026/recording_table.csv",
  recordings_dir: "/tmp/Isafjordur-2026/recordings",
  wav_count: 12,
  initialized: true,
  ...over,
});

describe("ProjectStudioMetrics beside the keybar", () => {
  const metricTable = table([
    row({ duration_sec: 1440 }),
    row({ recording: "02.wav", duration_sec: 1440 }),
  ]);

  it("places recordings, annotations, artifacts and classes outside the capsule", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectRecordingsTab
        {...recordingsProps}
        table={metricTable}
        metrics={
          <ProjectStudioMetrics
            wavCountFallback={0}
            summary={summary()}
            table={metricTable}
            focus="full"
            artifactCount={0}
          />
        }
      />,
    );
    const bar = container.querySelector(".ps-keybar");
    const metrics = container.querySelector(".ps-keybar-metrics");
    expect(bar?.nextElementSibling).toBe(metrics);
    expect(bar?.contains(metrics)).toBe(false);
    expect(metrics?.textContent).toMatch(/Записи|Recordings/);
    expect(metrics?.textContent).toMatch(/2 WAV · 48/);
    expect(metrics?.textContent).toMatch(/Аннотации|Annotations/);
    expect(metrics?.textContent).toMatch(/9 из 12|9 of 12/);
    expect(metrics?.textContent).toMatch(/Артефакты|Artifacts/);
    expect(metrics?.querySelector(".ps-metric-value")?.textContent).toBeTruthy();
    const artifact = Array.from(metrics?.querySelectorAll(".ps-keybar-metric") ?? []).find((el) =>
      /Артефакты|Artifacts/.test(el.textContent ?? ""),
    );
    expect(artifact?.querySelector(".ps-metric-value")?.textContent).toBe("0");
    expect(metrics?.textContent).toMatch(/Классы|Classes/);
    const classes = Array.from(metrics?.querySelectorAll(".ps-keybar-metric") ?? []).find((el) =>
      /Классы|Classes/.test(el.textContent ?? ""),
    );
    expect(classes?.querySelector(".ps-metric-value")?.textContent).toBe("1");
    const css = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../styles/projects-studio.css"),
      "utf8",
    );
    expect(css).toMatch(/\.ps-keybar-metrics\s*\{[^}]*border-radius:\s*999px/s);
    expect(css).toMatch(/\.ps-keybar-row\s*\{[^}]*flex-wrap:\s*nowrap/s);
    expect(css).toMatch(/\.ps-keybar-row\s*\{[^}]*flex:\s*0 0 auto/s);
    expect(css).not.toMatch(/\.ps-keybar-row\s*\{[^}]*flex-wrap:\s*wrap/s);
    expect(css).not.toMatch(/\.ps-keybar-metrics \.ps-metric-label\s*\{[^}]*font-size:\s*0\.62rem/s);
    expect(css).toMatch(/\.ps-tabs\.predict-tabs-m03 \.predict-tab\s*\{[^}]*font-size:\s*0\.8125rem/s);
    expect(css).toMatch(/\.ps-keybar-metrics\s*\{[^}]*flex:\s*1 1 auto/s);
    expect(css).toMatch(/\.ps-keybar-metrics\s*\{[^}]*flex-wrap:\s*nowrap/s);
    expect(css).toMatch(/\.ps-keybar-metrics\s*\{[^}]*min-width:\s*0/s);
    expect(css).toMatch(/\.ps-keybar-metrics\s*\{[^}]*overflow:\s*hidden/s);
    expect(css).not.toMatch(/\.ps-keybar-metrics\s*\{[^}]*overflow-x:\s*auto/s);
    expect(css).not.toMatch(/\.ps-keybar-metrics\s*\{[^}]*width:\s*fit-content/s);
    expect(css).not.toMatch(/\.ps-keybar-metrics\s*\{[^}]*min-width:\s*max-content/s);
    expect(css).toMatch(/\.ps-keybar-metric\s*\{[^}]*flex-direction:\s*column/s);
    expect(css).toMatch(/\.ps-keybar-metric\s*\{[^}]*flex:\s*1 1 auto/s);
    unmount();
  });

  it("hides annotation and artifact facts for recognition focus", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectStudioMetrics
        wavCountFallback={2}
        summary={summary({ focus: "recognition" })}
        table={metricTable}
        focus="recognition"
        artifactCount={0}
      />,
    );
    const metrics = container.querySelector(".ps-keybar-metrics");
    expect(metrics?.textContent).not.toMatch(/Аннотации|Annotations/);
    expect(metrics?.textContent).not.toMatch(/Артефакты|Artifacts/);
    expect(metrics?.textContent).toMatch(/Записи|Recordings/);
    expect(metrics?.textContent).toMatch(/Классы|Classes/);
    unmount();
  });

  it("keeps annotation facts on the section-tab line and actions on the keybar line", () => {
    const metrics = (
      <ProjectStudioMetrics
        wavCountFallback={0}
        summary={summary()}
        table={metricTable}
        focus="full"
        artifactCount={0}
      />
    );
    const annotations = renderWithProviders(
      <ProjectAnnotationsTab
        data={{
          project_id: "p1",
          classes: ["WH"],
          classes_source: "annotations",
          has_mask_columns: false,
          rows: [
            {
              recording: "01.wav",
              annotation_path: "/p/annotations/01.txt",
              counts: { WH: 1 },
              total_labels: 1,
            },
          ],
          unlisted_labels: [],
          annotated_count: 1,
          total_count: 1,
          unpaired: [],
          annotations_dir: "/p/annotations",
        }}
        loading={false}
        mode="full"
        busy={false}
        canModify
        onAddAnnotations={vi.fn()}
        onImportPaths={vi.fn()}
        onDeleteAnnotations={vi.fn()}
        actions={<button type="button">Мастер обучения</button>}
      />,
    );
    expect(annotations.container.querySelector(".ps-keybar-metrics")).toBeNull();
    const actionRow = annotations.container.querySelector(".ps-annotations-actions");
    expect(actionRow?.querySelector(".ps-keybar")?.textContent).toMatch(
      /Добавить аннотации|Add annotations/,
    );
    expect(actionRow?.querySelector(".ps-annotations-actions-side")?.textContent).toMatch(
      /Мастер обучения/,
    );
    annotations.unmount();

    const onTabs = renderWithProviders(
      <ProjectTabs
        active="artifacts"
        counts={{}}
        onChange={vi.fn()}
        trailing={metrics}
      />,
    );
    const tabsRow = onTabs.container.querySelector(".ps-tabs-row");
    expect(tabsRow?.querySelector('[role="tablist"]')).toBeTruthy();
    expect(tabsRow?.querySelector(".ps-tabs-trailing > .ps-keybar-metrics")).toBe(
      tabsRow?.querySelector(".ps-keybar-metrics"),
    );
    expect(onTabs.container.querySelector(".ps-keybar-match")).toBeNull();
    const css = readFileSync(new URL("../../styles/projects-studio.css", import.meta.url), "utf8");
    expect(css).toMatch(
      /\.ps-tabs-trailing:has\(> \.ps-keybar-metrics\)\s*\{[^}]*grid-column:\s*2 \/ -1/s,
    );
    expect(css).toMatch(/\.ps-project-tabpanel\.is-annotations\s*\{[^}]*margin-top:\s*-0\.14rem/s);
    expect(css).toMatch(/\.ps-annotations-actions-side\s*\{[^}]*margin-left:\s*auto/s);
    onTabs.unmount();
  });
});

describe("ProjectHeaderCard · m02 metrics / focus", () => {
  const headerProps = {
    isActive: true,
    busy: false,
    engineReady: true,
    onChangeFocus: vi.fn(),
    onDelete: vi.fn(),
    onInit: vi.fn(),
  };

  it("does not repeat project facts under the focus capsule", () => {
    for (const focus of ["recognition", "full", "training"] as const) {
      const { container, unmount } = renderWithProviders(
        <ProjectHeaderCard
          {...headerProps}
          project={projectRecord({ focus })}
          focus={focus}
        />,
      );
      expect(container.querySelector(".ps-header-name")?.textContent).toBe("Isafjordur-2026");
      expect(container.querySelector(".ps-focus-radios")).toBeTruthy();
      expect(container.querySelector(".ps-header-metrics")).toBeNull();
      expect(container.textContent).not.toMatch(/Записи|Recordings/);
      expect(container.textContent).not.toMatch(/Аннотации|Annotations/);
      expect(container.textContent).not.toMatch(/Артефакты|Artifacts/);
      expect(container.textContent).not.toMatch(/Классы|Classes/);
      unmount();
    }
  });

  it("focus radios call onChangeFocus and disable while busy", () => {
    const onChangeFocus = vi.fn();
    const idle = renderWithProviders(
      <ProjectHeaderCard
        {...headerProps}
        project={projectRecord()}
        focus="full"
        onChangeFocus={onChangeFocus}
      />,
    );
    const radios = idle.container.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(radios.length).toBe(3);
    const training = Array.from(radios).find((r) =>
      /Обучение|Model training/i.test(r.textContent ?? ""),
    );
    expect(training).toBeTruthy();
    act(() => training!.click());
    expect(onChangeFocus).toHaveBeenCalledWith("training");
    idle.unmount();

    const busy = renderWithProviders(
      <ProjectHeaderCard
        {...headerProps}
        project={projectRecord()}
        focus="full"
        busy
        onChangeFocus={onChangeFocus}
      />,
    );
    expect(
      Array.from(busy.container.querySelectorAll<HTMLButtonElement>('[role="radio"]')).every(
        (r) => r.disabled,
      ),
    ).toBe(true);
    busy.unmount();
  });
});

describe("ProjectAnnotationsTab · empty m23", () => {
  const emptyAnnotations = (): ProjectAnnotations => ({
    project_id: "p1",
    classes: [],
    classes_source: "parameters",
    has_mask_columns: false,
    rows: [],
    unlisted_labels: [],
    annotated_count: 0,
    total_count: 0,
    unpaired: [],
    annotations_dir: "/p/annotations",
  });

  it("empty state shows TXT icon and add action", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectAnnotationsTab
        data={emptyAnnotations()}
        loading={false}
        mode="full"
        busy={false}
        canModify
        onAddAnnotations={vi.fn()}
        onImportPaths={vi.fn()}
        onDeleteAnnotations={vi.fn()}
      />,
    );
    expect(container.querySelector(".ps-drop-fill .ps-empty")).toBeTruthy();
    expect(container.querySelector(".ps-empty-icon")?.textContent).toMatch(/TXT/);
    expect(container.querySelectorAll(".ps-empty-actions .ps-btn").length).toBe(1);
    expect(container.querySelector(".ps-empty-drop-mark")).toBeTruthy();
    const css = readFileSync(new URL("../../styles/projects-studio.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.ps-empty-drop-mark\s*\{[^}]*background:\s*#d4b04a/s);
    expect(css).toMatch(/\.ps-empty-drop-mark\s*\{[^}]*right:\s*1\.15rem/s);
    expect(css).toMatch(/\.ps-empty-drop-mark\s*\{[^}]*bottom:\s*1rem/s);
    expect(css).toMatch(/\.ps-empty-actions \.ps-btn\s*\{[^}]*border-radius:\s*999px/s);
    unmount();
  });

  it("header checkbox selects every annotation file and the toolbar has no select-all button", () => {
    const data: ProjectAnnotations = {
      project_id: "p1",
      classes: ["WH"],
      classes_source: "annotations",
      has_mask_columns: false,
      rows: [
        {
          recording: "01.wav",
          annotation_path: "/p/annotations/01.txt",
          counts: { WH: 1 },
          total_labels: 1,
        },
        {
          recording: "02.wav",
          annotation_path: "/p/annotations/02.txt",
          counts: { WH: null },
          total_labels: 0,
        },
      ],
      unlisted_labels: [],
      annotated_count: 2,
      total_count: 2,
      unpaired: [],
      annotations_dir: "/p/annotations",
    };
    const { container, unmount } = renderWithProviders(
      <ProjectAnnotationsTab
        data={data}
        loading={false}
        mode="full"
        busy={false}
        canModify
        onAddAnnotations={vi.fn()}
        onImportPaths={vi.fn()}
        onDeleteAnnotations={vi.fn()}
      />,
    );
    expect(container.textContent).not.toMatch(/Выбрать все|Select all/);
    const bar = container.querySelector(".ps-keybar");
    const labels = Array.from(bar?.querySelectorAll("button") ?? []).map((b) =>
      b.textContent?.replace(/\s+/g, " ").trim(),
    );
    expect(labels).toEqual([
      expect.stringMatching(/Добавить аннотации|Add annotations/),
      expect.stringMatching(/^Удалить аннотации$|^Delete annotations$/),
    ]);
    expect(bar?.textContent).not.toMatch(
      /Открыть папку с аннотациями|Open annotations folder/,
    );
    expect(bar?.querySelector(".ps-btn-primary svg")).toBeTruthy();
    const del = Array.from(bar?.querySelectorAll("button") ?? []).find((b) =>
      /^Удалить аннотации$|^Delete annotations$/.test(b.textContent?.replace(/\s+/g, " ").trim() ?? ""),
    );
    expect(del?.classList.contains("ps-btn-danger")).toBe(false);
    expect(del?.querySelector(".ps-icon-cross")).toBeTruthy();
    expect(container.querySelector(".ps-table-annotations")).toBeTruthy();
    expect(container.querySelector(".ps-keybar-row")?.firstElementChild).toBe(bar);
    const css = readFileSync(new URL("../../styles/projects-studio.css", import.meta.url), "utf8");
    expect(css).toMatch(
      /\.ps-table-annotations th:nth-child\(2\),\s*\.ps-table-annotations td:nth-child\(2\)\s*\{[^}]*position:\s*sticky[^}]*left:\s*2rem/s,
    );
    const afterBar = Array.from(
      container.querySelector(".ps-recordings-drop")?.children ?? [],
    );
    expect(afterBar[1]?.classList.contains("ps-toolbar")).toBe(true);
    expect(afterBar[1]?.textContent).toMatch(/С метками|Labeled/);
    expect(afterBar[1]?.textContent).not.toMatch(/маск|mask|create-label-arrays/);
    expect(container.querySelector("tbody td.is-mono[title]")?.getAttribute("title")).toMatch(
      /Нет значения|No value/,
    );
    expect(afterBar[1]?.querySelector(".ps-hint-bar")).toBeNull();
    expect(bar?.querySelector(".ps-keybar-count-n")?.textContent).toBe("0");
    expect(bar?.querySelector(".ps-keybar-count-of")?.textContent).toBe("/ 2");
    const header = container.querySelector(
      "thead .ps-col-select input[type=checkbox]",
    ) as HTMLInputElement;
    act(() => header.click());
    const boxes = Array.from(
      container.querySelectorAll<HTMLInputElement>("tbody input[type=checkbox]"),
    );
    expect(boxes.every((box) => box.checked)).toBe(true);
    expect(del?.classList.contains("ps-btn-danger")).toBe(true);
    act(() => header.click());
    expect(boxes.every((box) => !box.checked)).toBe(true);
    unmount();
  });

  it("puts an annotation without a WAV in the same table and tags it", () => {
    const data: ProjectAnnotations = {
      project_id: "p1",
      classes: ["WH"],
      classes_source: "annotations",
      has_mask_columns: false,
      rows: [
        {
          recording: "01.wav",
          annotation_path: "/p/annotations/01.txt",
          counts: { WH: 2 },
          total_labels: 2,
        },
      ],
      unlisted_labels: [],
      annotated_count: 1,
      total_count: 1,
      unpaired: [
        {
          name: "orphan.txt",
          path: "/p/annotations/orphan.txt",
          stem: "orphan",
          size_bytes: 12,
        },
      ],
      annotations_dir: "/p/annotations",
    };
    const onDelete = vi.fn();
    const { container, unmount } = renderWithProviders(
      <ProjectAnnotationsTab
        data={data}
        loading={false}
        mode="full"
        busy={false}
        canModify
        onAddAnnotations={vi.fn()}
        onImportPaths={vi.fn()}
        onDeleteAnnotations={onDelete}
      />,
    );
    expect(container.querySelectorAll(".ps-table")).toHaveLength(1);
    expect(container.querySelector(".ps-hint-bar")).toBeNull();
    const rows = Array.from(container.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(2);
    const orphan = rows[1];
    expect(orphan?.textContent).toMatch(/orphan\.txt/);
    expect(orphan?.querySelector(".ps-tag.is-warn")?.textContent).toMatch(/^Нет WAV$|^No WAV$/);
    expect(orphan?.querySelector(".ps-tag.is-warn")?.getAttribute("title")).toMatch(
      /например clip\.wav ↔ clip\.txt|for example clip\.wav ↔ clip\.txt/,
    );
    expect(orphan?.textContent).toMatch(/–/);
    expect(orphan?.querySelector("button")).toBeNull();
    const header = container.querySelector(
      "thead .ps-col-select input[type=checkbox]",
    ) as HTMLInputElement;
    act(() => header.click());
    const boxes = Array.from(
      container.querySelectorAll<HTMLInputElement>("tbody input[type=checkbox]"),
    );
    expect(boxes.every((box) => box.checked)).toBe(true);
    const del = Array.from(container.querySelectorAll("button")).find((b) =>
      /^Удалить аннотации$|^Delete annotations$/.test(
        b.textContent?.replace(/\s+/g, " ").trim() ?? "",
      ),
    );
    act(() => del?.click());
    expect(onDelete).toHaveBeenCalledWith(["01.txt", "orphan.txt"]);
    unmount();
  });
});

describe("ProjectsActionsBar · busy gating", () => {
  it("create, open folder, and list are disabled while busy", () => {
    const { container, unmount } = renderWithProviders(
      <ProjectsActionsBar
        hasProject
        busy
        onCreate={vi.fn()}
        onOpenFolder={vi.fn()}
        onSwitchProject={vi.fn()}
        onOpenProjectList={vi.fn()}
      />,
    );
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
    const create = buttons.find((b) => /Создать|Create/i.test(b.textContent ?? ""));
    const openFolder = buttons.find((b) =>
      /Открыть папку проекта|Open project folder/i.test(b.textContent ?? ""),
    );
    const list = buttons.find((b) => /Список|Project list/i.test(b.textContent ?? ""));
    const change = buttons.find((b) => /Сменить проект|Change project/i.test(b.textContent ?? ""));
    expect(create?.disabled).toBe(true);
    expect(list?.disabled).toBe(true);
    expect(openFolder?.disabled).toBe(true);
    expect(change?.disabled).toBe(true);
    const css = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../styles/projects-studio.css"),
      "utf8",
    );
    expect(css).toMatch(/\.ps-actions \.ps-btn\s*\{[^}]*border-radius:\s*999px/s);
    expect(css).toMatch(
      /\.ps-header-tools \.ps-btn-danger\s*\{[^}]*border-radius:\s*999px/s,
    );
    expect(css).toMatch(/\.ps-tabs-trailing \.ps-btn\s*\{[^}]*border-radius:\s*999px/s);
    unmount();
  });
});
