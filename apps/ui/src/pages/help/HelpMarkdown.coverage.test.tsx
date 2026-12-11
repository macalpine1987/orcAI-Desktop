import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../test/render";
import { HelpExternalLink, HelpMarkdown } from "./HelpMarkdown";

vi.mock("../../platform/openUrl", () => ({
  openExternalUrl: vi.fn(async () => undefined),
}));

const SOURCE = `# Title

## Section

### Detail

A paragraph with \`code\`, **bold**, *italic*, and [docs](https://example.com).

- one
- two

1. first
2. second

| Name | Value |
| --- | --- |
| seed | \`0\` |
`;

describe("help markdown", () => {
  it("renders headings, lists, a table, and an external link", async () => {
    const { openExternalUrl } = await import("../../platform/openUrl");
    const view = renderWithProviders(
      <MemoryRouter>
        <HelpMarkdown source={SOURCE} className="extra" />
        <HelpExternalLink href="https://example.com">site</HelpExternalLink>
        <HelpExternalLink href="mailto:a@b.c">mail</HelpExternalLink>
      </MemoryRouter>,
    );
    expect(view.container.querySelector("h1")?.textContent).toBe("Title");
    expect(view.container.querySelector("table")).toBeTruthy();
    const link = view.container.querySelector('a[href="https://example.com"]');
    act(() => link?.dispatchEvent(new window.MouseEvent("click", { bubbles: true })));
    expect(openExternalUrl).toHaveBeenCalled();
    view.unmount();
  });
});
