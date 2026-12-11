import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { renderWithProviders } from "../test/render";
import { emptyDraft } from "./defaults";
import { FinetuneDataStep } from "./FinetuneDataStep";

const draft = emptyDraft("Fjord");

describe("FinetuneDataStep", () => {
  it("lists a base model and reports classes without examples", async () => {
    await i18n.changeLanguage("ru");
    const onBaseChange = vi.fn();
    const onBrowseTable = vi.fn();
    const view = renderWithProviders(
      <FinetuneDataStep
        catalogModels={[
          {
            id: "fjord-net",
            name: "Fjord Net",
            path: "/proj/Fjord/models/fjord-net",
            kind: "trained",
            calls: ["BR"],
            size_bytes: 1200,
          },
        ]}
        exampleClassIds={["SS"]}
        baseModel="/proj/Fjord/models/fjord-net"
        classes={[
          {
            id: "BR",
            count: 0,
            recordings: 0,
            duration_sec: 0,
            coverage: 0,
            selected: true,
          },
          {
            id: "SS",
            count: 4,
            recordings: 1,
            duration_sec: 1,
            coverage: 1,
            selected: true,
          },
        ]}
        spectro={draft.spectro}
        model={draft.model}
        recordingTableRel="recording_table.csv"
        recordingTableAbs="/proj/Fjord/recording_table.csv"
        dataHint=""
        locale="ru"
        applyStatus="ready"
        onBaseChange={onBaseChange}
        onBrowseTable={onBrowseTable}
      />,
    );
    expect(view.container.textContent).toContain("Fjord Net");
    expect(view.container.textContent).toContain("BR");
    const browse = Array.from(view.container.querySelectorAll("button")).find((node) =>
      node.textContent && node.textContent.length > 0,
    );
    expect(browse).toBeTruthy();
    act(() => browse!.click());
    view.unmount();
  });
});
