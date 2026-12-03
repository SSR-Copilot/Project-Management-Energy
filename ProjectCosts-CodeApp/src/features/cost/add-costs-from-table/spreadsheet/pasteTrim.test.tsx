// @vitest-environment jsdom
/**
 * Bug 15333 — an Excel row pasted into the Add Costs grid showed as two rows. Excel ends a copied range with one
 * line break, which react-spreadsheet 0.9.5 read as a second, empty row (a two-row selection, the cell under the
 * paste blanked, an extra row when pasted into the last one). Verified against the real library in Chrome; here
 * jsdom has no `ClipboardEvent` / `DataTransfer`, so minimal stand-ins carry the text, and a `document` bubble
 * listener plays the library's part.
 */
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  WHOLE_SHEET_PASTE_EXTENT, pastedLineCount, startsWithTableHeader, trimTrailingLineBreak, useTrimmedGridPaste, wholeSheetKeepRows,
  wholeSheetKeepRowsCanvasParity,
} from "./pasteTrim";

class StubDataTransfer {
  private readonly items = new Map<string, string>();
  setData(type: string, value: string) { this.items.set(type, value); }
  getData(type: string) { return this.items.get(type) ?? ""; }
}
class StubClipboardEvent extends Event {
  readonly clipboardData: StubDataTransfer | null;
  constructor(type: string, init?: EventInit & { clipboardData?: StubDataTransfer }) {
    super(type, init);
    this.clipboardData = init?.clipboardData ?? null;
  }
}

const pasteOn = (target: Element, text: string) => {
  const data = new StubDataTransfer();
  data.setData("text/plain", text);
  target.dispatchEvent(new StubClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
};

const told: number[] = [];
const interactions: string[] = [];

function Grid() {
  const ref = React.useRef<HTMLDivElement>(null);
  useTrimmedGridPaste(ref, (lines) => { told.push(lines); }, () => { interactions.push("interaction"); });
  return (
    <div>
      <div ref={ref}>
        <div tabIndex={0} data-testid="cell">cell</div>
        <input data-testid="editor" />
      </div>
      <div tabIndex={0} data-testid="outside">outside</div>
    </div>
  );
}

describe("Bug 15333: a pasted Excel row is one row", () => {
  it("UT-ADDCOST-PASTE-001 drops the ONE line break Excel puts after the last row", () => {
    expect(trimTrailingLineBreak("72000\t72000\t72000\r\n")).toBe("72000\t72000\t72000");
    expect(trimTrailingLineBreak("1\t2\n")).toBe("1\t2");
    expect(trimTrailingLineBreak("1\t2\r")).toBe("1\t2");
    // Several rows: only the terminator goes, the breaks between rows stay.
    expect(trimTrailingLineBreak("1\t2\r\n3\t4\r\n")).toBe("1\t2\r\n3\t4");
    // A range that really ends in an empty row keeps it; text without a final break is untouched.
    expect(trimTrailingLineBreak("1\r\n\r\n")).toBe("1\r\n");
    expect(trimTrailingLineBreak("1\t2")).toBe("1\t2");
    // Trailing EMPTY CELLS are cells, not a break.
    expect(trimTrailingLineBreak("1\t\t\r\n")).toBe("1\t\t");
  });

  describe("the paste the grid's library receives", () => {
    let received: string[];
    const library = (e: Event) => { received.push((e as StubClipboardEvent).clipboardData?.getData("text/plain") ?? ""); };

    beforeEach(() => {
      vi.stubGlobal("ClipboardEvent", StubClipboardEvent);
      vi.stubGlobal("DataTransfer", StubDataTransfer);
      received = [];
      // react-spreadsheet listens on `document` in the bubble phase.
      document.addEventListener("paste", library);
      render(<Grid />);
    });
    afterEach(() => {
      document.removeEventListener("paste", library);
      cleanup();
      vi.unstubAllGlobals();
    });

    it("UT-ADDCOST-PASTE-002 a paste into the grid reaches the library once, without the final break", () => {
      pasteOn(screen.getByTestId("cell"), "72000\t72000\t72000\r\n");
      expect(received).toEqual(["72000\t72000\t72000"]);
    });

    it("UT-ADDCOST-PASTE-003 text with no final break, a cell editor's paste, and a paste outside the grid are left alone", () => {
      pasteOn(screen.getByTestId("cell"), "1\t2");
      pasteOn(screen.getByTestId("editor"), "typed\r\n");
      pasteOn(screen.getByTestId("outside"), "elsewhere\r\n");
      expect(received).toEqual(["1\t2", "typed\r\n", "elsewhere\r\n"]);
    });

    it("UT-ADDCOST-PASTE-020 the grid is told how many lines the library receives, for a grid paste only (CA-34)", () => {
      told.length = 0;
      pasteOn(screen.getByTestId("cell"), "a\tb\r\nc\td\r\ne\tf\r\n");
      expect(told.every((n) => n === 3)).toBe(true);
      expect(told.length).toBeGreaterThan(0);
      told.length = 0;
      pasteOn(screen.getByTestId("editor"), "typed\r\nmore\r\n");
      pasteOn(screen.getByTestId("outside"), "elsewhere\r\n");
      expect(told).toEqual([]);
    });

    it("UT-ADDCOST-PASTE-026 the user's next mouse or key press in the grid is reported, a held key and anything outside the grid are not (CA-34)", () => {
      interactions.length = 0;
      fireEvent.mouseDown(screen.getByTestId("cell"));
      fireEvent.keyDown(screen.getByTestId("cell"), { key: "v", ctrlKey: true });
      expect(interactions).toHaveLength(2);
      fireEvent.keyDown(screen.getByTestId("cell"), { key: "v", ctrlKey: true, repeat: true });
      fireEvent.mouseDown(screen.getByTestId("outside"));
      fireEvent.keyDown(screen.getByTestId("outside"), { key: "a" });
      expect(interactions).toHaveLength(2);
    });
  });
});

describe("CA-41: a table copied with its header row", () => {
  it("UT-ADDCOST-PASTE-040 the first line starting with the sheet's own first three headers is a whole table", () => {
    const head = "Account Number\tAccount Name\tCost Description\tCost Paid By\tDepreciation\tApply VAT";
    expect(startsWithTableHeader(`${head}\tJan-26\tFeb-26\r\n80000\tTurbine\t*Account*\r\n`)).toBe(true); // Excel turns 01/2026 into Jan-26: only 3 cells count
    expect(startsWithTableHeader(`  account number \tACCOUNT NAME\tcost description\r\nx`)).toBe(true); // case and spaces
    expect(startsWithTableHeader(head)).toBe(true); // a header alone
  });

  it("UT-ADDCOST-PASTE-041 anything else is not: rows without a header, a partial header, other columns, empty text", () => {
    expect(startsWithTableHeader("80000\tTurbine\t*Account*\r\n")).toBe(false);
    expect(startsWithTableHeader("Account Number\tAccount Name\r\nx\ty")).toBe(false);
    expect(startsWithTableHeader("Account Name\tAccount Number\tCost Description")).toBe(false);
    expect(startsWithTableHeader("x\r\nAccount Number\tAccount Name\tCost Description")).toBe(false); // the FIRST line only
    expect(startsWithTableHeader("")).toBe(false);
  });

  it("UT-ADDCOST-PASTE-042 the paste hook calls beforePaste with the text, before the library's own listener, for a grid paste only", () => {
    vi.stubGlobal("ClipboardEvent", StubClipboardEvent);
    vi.stubGlobal("DataTransfer", StubDataTransfer);
    const order: string[] = [];
    const library = () => { order.push("library"); };
    document.addEventListener("paste", library);
    function Probe() {
      const ref = React.useRef<HTMLDivElement>(null);
      useTrimmedGridPaste(ref, undefined, undefined, (text) => { order.push(`before:${text.length}`); });
      return <div><div ref={ref}><div tabIndex={0} data-testid="in">in</div><input data-testid="ed" /></div><div data-testid="out">out</div></div>;
    }
    render(<Probe />);
    pasteOn(screen.getByTestId("in"), "abc"); // no final break: not re-dispatched
    expect(order).toEqual(["before:3", "library"]);
    order.length = 0;
    pasteOn(screen.getByTestId("ed"), "typed");
    pasteOn(screen.getByTestId("out"), "elsewhere");
    expect(order).toEqual(["library", "library"]); // a cell editor's paste and a paste outside the grid never reach it
    document.removeEventListener("paste", library);
    cleanup();
    vi.unstubAllGlobals();
  });
});

describe("CA-34: how far a whole-worksheet paste runs", () => {
  it("UT-ADDCOST-PASTE-021 counts one row per line, without Excel's final break; an empty paste covers none", () => {
    expect(pastedLineCount("a\tb\r\nc\td\r\n")).toBe(2);
    expect(pastedLineCount("a\tb")).toBe(1);
    expect(pastedLineCount("a\nb\rc\r\nd")).toBe(4);
    // A range that really ends in an empty row keeps it (only ONE break is a terminator).
    expect(pastedLineCount("a\r\n\r\n")).toBe(2);
    expect(pastedLineCount("")).toBe(0);
    expect(pastedLineCount("\r\n")).toBe(0);
  });

  it("UT-ADDCOST-PASTE-022 the canvas rule keeps the table only up to the last changed row, one more than its index", () => {
    expect(wholeSheetKeepRowsCanvasParity(8)).toBe(9);
    expect(wholeSheetKeepRowsCanvasParity(1)).toBe(2);
  });

  it("UT-ADDCOST-PASTE-023 the paste's own length keeps the unchanged rows after the last change (the stakeholders' case)", () => {
    // 25 lines pasted from A1 over a 25-row sheet; contract 6 (row 8) is the only row that differs.
    expect(wholeSheetKeepRows({ lastChangedRow: 8, rowCount: 25, pasted: { lines: 25, startRow: 0 } })).toBe(25);
    // The canvas rule gave 9: that is the cut-off the stakeholders saw.
    expect(wholeSheetKeepRows({ lastChangedRow: 8, rowCount: 25, pasted: { lines: 25, startRow: 0 } }, false)).toBe(9);
    // A table pasted from row 1 (the header stays) runs one row further.
    expect(wholeSheetKeepRows({ lastChangedRow: 3, rowCount: 25, pasted: { lines: 12, startRow: 1 } })).toBe(13);
  });

  it("UT-ADDCOST-PASTE-024 a shorter table still replaces the sheet, a changed row is never dropped, the sheet never grows", () => {
    expect(wholeSheetKeepRows({ lastChangedRow: 5, rowCount: 25, pasted: { lines: 13, startRow: 0 } })).toBe(13);
    expect(wholeSheetKeepRows({ lastChangedRow: 20, rowCount: 25, pasted: { lines: 13, startRow: 0 } })).toBe(21);
    expect(wholeSheetKeepRows({ lastChangedRow: 4, rowCount: 10, pasted: { lines: 40, startRow: 0 } })).toBe(10);
  });

  it("UT-ADDCOST-PASTE-025 a change that is not a paste has no clipboard reading and keeps the canvas rule", () => {
    expect(wholeSheetKeepRows({ lastChangedRow: 8, rowCount: 25, pasted: null })).toBe(9);
    expect(WHOLE_SHEET_PASTE_EXTENT).toBe(true);
  });
});
