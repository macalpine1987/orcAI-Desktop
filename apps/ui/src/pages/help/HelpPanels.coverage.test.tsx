import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../test/render";
import { HeaderNoticeChip } from "../../components/HeaderNoticeChip";
import { HelpAboutPanel } from "./HelpAboutPanel";
import { HelpLicensePanel } from "./HelpLicensePanel";

describe("help panels", () => {
  it("renders about, license, and a dismissible header notice", () => {
    const view = renderWithProviders(
      <MemoryRouter>
        <HelpAboutPanel />
        <HelpLicensePanel />
        <HeaderNoticeChip
          kind="error"
          message="Импорт не удался"
          dismissible
          actionLabel="Задачи"
          actionTo="/jobs"
          onDismiss={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(view.container.textContent).toContain("orcAI");
    expect(view.container.textContent).toContain("Импорт не удался");
    view.unmount();
  });
});
