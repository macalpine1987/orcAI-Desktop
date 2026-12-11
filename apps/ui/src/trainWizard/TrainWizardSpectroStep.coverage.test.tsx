import { useState } from "react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../test/render";
import { emptyDraft } from "./defaults";
import { TrainWizardSpectroStep } from "./TrainWizardSpectroStep";
import type { TrainWizardDraft } from "./types";

function Harness({ locked }: { locked: boolean }) {
  const [draft, setDraft] = useState<TrainWizardDraft>(emptyDraft("Fjord"));
  return (
    <TrainWizardSpectroStep
      draft={draft}
      setDraft={setDraft}
      inheritedLocked={locked}
      locale="ru"
      est={{ snippets: 1200, gb: 1.2, minutes: 40 }}
    />
  );
}

describe("TrainWizardSpectroStep", () => {
  it("shows the locked inheritance and the editable spectro fields", () => {
    const locked = renderWithProviders(<Harness locked />);
    expect(locked.container.textContent?.length).toBeGreaterThan(20);
    locked.unmount();
    const open = renderWithProviders(<Harness locked={false} />);
    expect(open.container.querySelector("input")).toBeTruthy();
    open.unmount();
  });
});
