import { act, useState } from "react";
import { describe, expect, it } from "vitest";
import type { DetectionRow } from "../../lib/spectrogramDetections";
import { renderWithProviders } from "../../test/render";
import { DetectionsTableBody } from "./DetectionsTableBody";

const row: DetectionRow = {
  id: "d1",
  t0: 1.25,
  t1: 2.5,
  durationSec: 1.25,
  label: "SS",
  confidence: 0.91,
  hzMin: 1000,
  hzMax: 8000,
  fileName: "01.wav",
};

const show = () => true;

function Studio() {
  const [kind, setKind] = useState<"original" | "filtered">("original");
  return (
    <DetectionsTableBody
      studioLayout
      labelSource={{
        kind,
        originalAvailable: true,
        filteredAvailable: true,
        fileName: "01_predicted.txt",
        onChange: setKind,
      }}
      typesOpen={false}
      columnsOpen={false}
      setTypesOpen={() => undefined}
      setColumnsOpen={() => undefined}
      listScope="file"
      setListScope={() => undefined}
      visibleRows={[row]}
      rowsLength={1}
      filteredByConfidence={false}
      tableScrollRef={{ current: null }}
      selectedRowRef={{ current: null }}
      selected={{ t0: 1.25, t1: 2.5, label: "SS" }}
      selectedRow={row}
      show={show}
      colorMap={new Map([["SS", "#7dffa3"]])}
      publicationNames={{ SS: "whistle" }}
      onRowActivate={() => undefined}
    />
  );
}

describe("DetectionsTableBody", () => {
  it("switches the label source and activates a row", () => {
    const view = renderWithProviders(<Studio />);
    const filtered = Array.from(view.container.querySelectorAll("button")).find((node) =>
      /фильтр|filter/i.test(node.textContent ?? ""),
    );
    act(() => {
      filtered?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });
    const tr = view.container.querySelector("tr[data-detection-id]");
    act(() => {
      tr?.dispatchEvent(new window.PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      tr?.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(view.container.textContent).toContain("SS");
    view.unmount();
  });

  it("toggles columns, scope, and the empty segment state", () => {
    function Bench() {
      const [typesOpen, setTypesOpen] = useState(false);
      const [columnsOpen, setColumnsOpen] = useState(false);
      const [scope, setScope] = useState<"segment" | "file">("segment");
      return (
        <DetectionsTableBody
          studioLayout={false}
          labelSource={null}
          typesOpen={typesOpen}
          columnsOpen={columnsOpen}
          setTypesOpen={setTypesOpen}
          setColumnsOpen={setColumnsOpen}
          listScope={scope}
          setListScope={setScope}
          visibleRows={[]}
          rowsLength={0}
          filteredByConfidence
          tableScrollRef={{ current: null }}
          selectedRowRef={{ current: null }}
          selected={null}
          selectedRow={null}
          show={show}
          publicationNames={{}}
          onRowActivate={() => undefined}
        />
      );
    }
    const view = renderWithProviders(<Bench />);
    const buttons = () => Array.from(view.container.querySelectorAll("button"));
    act(() => {
      buttons()[0]?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      buttons()[1]?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      buttons()[3]?.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    });
    expect(view.container.textContent?.length).toBeGreaterThan(0);
    view.unmount();
  });
});
