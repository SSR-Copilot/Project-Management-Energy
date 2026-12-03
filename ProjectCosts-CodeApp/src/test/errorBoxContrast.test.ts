/**
 * UT-ERRBOX — the validation boxes of Add Costs from Table stay readable (CA-46, 3 Dec 2026).
 *
 * The error box has a light red tint behind the red error text and the warning box an amber one behind its amber text. The tint of the
 * error box was made a little darker so it stands out as an error; the text colour was kept. jsdom cannot compute the cascade, so this
 * reads the two rules from `canvas.css` and checks the WCAG 2 contrast ratio of each text on its own background (AA: 4.5 for text).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "..", "styles", "canvas.css"), "utf8");

/** The hex value of `property` in the (first) rule whose selector is exactly `selector`. */
function colour(selector: string, property: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rule = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  expect(rule, `rule ${selector}`).not.toBeNull();
  const value = new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(rule![1]!);
  expect(value, `${property} in ${selector}`).not.toBeNull();
  return value![1]!.toLowerCase();
}

const channel = (hex: string, i: number) => {
  const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe("UT-ERRBOX: the error and warning boxes stay readable", () => {
  it("UT-ERRBOX-001 the error text keeps its red, on a tint a little darker than before, and stays above WCAG AA", () => {
    const text = colour(".canvas-error", "color");
    const tint = colour(".canvas-error-box", "background");
    expect(text).toBe("#a4262c"); // the error colour convention, unchanged
    expect(tint).not.toBe("#fdf3f4"); // darker than the first version...
    expect(luminance(tint)).toBeLessThan(luminance("#fdf3f4"));
    expect(luminance(tint)).toBeGreaterThan(luminance("#f4c7cb")); // ...but only a little: still a LIGHT tint
    expect(contrast(text, tint)).toBeGreaterThanOrEqual(4.5);
  });

  it("UT-ERRBOX-002 the warning keeps its amber text and tint, also above WCAG AA", () => {
    const text = colour(".canvas-warning", "color");
    const tint = colour(".canvas-warning", "background");
    expect(text).toBe("#8a4b08");
    expect(tint).toBe("#fff4ce");
    expect(contrast(text, tint)).toBeGreaterThanOrEqual(4.5);
  });

  it("UT-ERRBOX-003 the error accent bar keeps the error red", () => {
    expect(css).toMatch(/\.canvas-error-box \{[^}]*border-left: 3px solid #a4262c;/);
  });
});
