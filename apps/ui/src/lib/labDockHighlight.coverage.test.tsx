import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../test/render";
import {
  HighlightedJson,
  highlightJsonLine,
  labLogLineIndentPx,
  labLogLineTone,
} from "./labDockHighlight";

describe("lab dock highlight", () => {
  it("tones log lines and colors json tokens", () => {
    expect(labLogLineTone("Output: /tmp/model")).toBe("success");
    expect(labLogLineTone("wrote 01.wav")).toBe("path");
    expect(labLogLineTone("Error: failed")).toBe("error");
    expect(labLogLineTone("warning: low disk")).toBe("warn");
    expect(labLogLineTone("epoch 1")).toBe("default");
    expect(labLogLineIndentPx("    nested")).toBe(24);
    expect(labLogLineIndentPx("flat")).toBe(0);

    const nodes = highlightJsonLine('  "calls": true, 1.5e-2, null, "plain"');
    const classes = nodes
      .filter((node) => typeof node === "object" && node && "props" in node)
      .map((node) => (node as { props: { className: string } }).props.className);
    expect(classes).toContain("lab-json-key");
    expect(classes).toContain("lab-json-literal");
    expect(classes).toContain("lab-json-number");
    expect(classes).toContain("lab-json-string");

    const view = renderWithProviders(
      createElement(HighlightedJson, { data: { calls: ["SS"], ok: true, n: 1 } }),
    );
    expect(view.container.textContent).toContain("SS");
    view.unmount();
  });
});
