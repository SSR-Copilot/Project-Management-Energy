// @vitest-environment jsdom
/**
 * UT-ERRWEIGHT-007 — the DEVEX drawer's regular-message class really produces a three-class rule (it must beat `canvas.css`' 0,2,0
 * rule that draws every Field message 600), and the contract / period drawer's `error` class stays semibold. Rendered through Griffel,
 * so what is checked is the CSS that is actually injected, not the source text.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { useDrawerStyles } from "./drawerStyles";

/** Griffel adds its rules through the style sheet's rule list (`insertRule`), so the `<style>` tags' text is empty: read the rules. */
function injectedCss(): string {
  const out: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    for (const rule of Array.from(sheet.cssRules)) out.push(rule.cssText);
  }
  return out.join("\n");
}

function Probe({ onClasses }: { onClasses: (c: Record<string, string>) => void }) {
  const styles = useDrawerStyles();
  onClasses({ devexMessages: styles.devexMessages, error: styles.error });
  return null;
}

describe("UT-ERRWEIGHT-007 drawer styles, as injected", () => {
  it("the DEVEX class sets 400 on a descendant `.fui-Field .fui-Field__validationMessage`; `error` stays semibold", () => {
    let classes: Record<string, string> = {};
    render(<Probe onClasses={(c) => { classes = c; }} />);
    const css = injectedCss();
    const devex = (classes.devexMessages ?? "").split(" ").filter(Boolean);
    expect(devex.length).toBeGreaterThan(0);
    // `.<hash> .fui-Field .fui-Field__validationMessage { font-weight: var(--fontWeightRegular) }`: three classes, so stronger than
    // canvas.css' two. Griffel writes a theme token as its CSS variable (400 / 600 once the theme is applied).
    const rule = devex
      .map((c) => new RegExp(`\\.${c}\\s+\\.fui-Field\\s+\\.fui-Field__validationMessage\\s*\\{[^}]*font-weight:\\s*(400|var\\(--fontWeightRegular\\))`))
      .find((re) => re.test(css));
    expect(rule).toBeDefined();
    // The shared `error` class is the semibold one the contract / period drawer uses.
    const error = (classes.error ?? "").split(" ").filter(Boolean);
    expect(error.some((c) => new RegExp(`\\.${c}\\s*\\{[^}]*font-weight:\\s*(600|var\\(--fontWeightSemibold\\))`).test(css))).toBe(true);
  });
});
