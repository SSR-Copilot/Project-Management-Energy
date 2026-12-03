/**
 * Bug 15333 — an Excel row pasted into the Add Costs grid showed as two rows. Kept out of `SpreadSheet.tsx` so
 * that file exports components only (fast refresh).
 */
import * as React from "react";

/**
 * Excel ends a copied range with ONE line break after its last row ("72000\t…\t72000\r\n"). react-spreadsheet
 * 0.9.5 splits a paste on every break (`split`, `/\r\n|\n|\r/`), so that break became a second, empty row: a
 * one-row paste selected two rows, wrote an empty value into the cell under the first pasted cell, and grew the
 * grid when pasted into the last row. The final break is a terminator, not a row, so exactly one is dropped —
 * a range that really ends in an empty row still keeps it.
 */
export const trimTrailingLineBreak = (text: string): string => text.replace(/(\r\n|\n|\r)$/, "");

/**
 * How many grid rows a paste covers: one per line of the text the library receives (it splits on every break, see above), after
 * the terminator is dropped. An empty paste covers none.
 */
export function pastedLineCount(text: string): number {
  const trimmed = trimTrailingLineBreak(text);
  return trimmed === "" ? 0 : trimmed.split(/\r\n|\n|\r/).length;
}

/** The first three cells of the sheet's header row (`Account Number`, `Account Name`, `Cost Description`), lower case. */
const TABLE_HEADER_START = ["account number", "account name", "cost description"] as const;

/**
 * CA-41: whether pasted text is a whole table copied WITH its header row, that is whether its first line starts with the sheet's own
 * first three header cells (ignoring case and spaces). Excel gives tab-separated cells; a month header it turned into a date does not
 * matter, only these three.
 */
export function startsWithTableHeader(text: string): boolean {
  const firstLine = text.split(/\r\n|\n|\r/, 1)[0] ?? "";
  const cells = firstLine.split("\t").map((cell) => cell.trim().toLowerCase());
  return TABLE_HEADER_START.every((header, i) => cells[i] === header);
}

/**
 * CA-34 (1 Dec 2026): whether a whole-worksheet paste takes the pasted table's own length from the clipboard. `true` is the fix;
 * `false` gives back the canvas rule (`wholeSheetKeepRowsCanvasParity`) with its cut-off.
 */
export const WHOLE_SHEET_PASTE_EXTENT = true;

/**
 * A whole-worksheet paste REPLACES the sheet with the pasted table: the rows after it go (`CASE_1_CLEAR_UNCHANGED_ROWS_AND_TRIM` in
 * the PCF's `SpreadSheet.tsx`, "Trim to only pasted rows"). `lastChangedRow` is the last row that differs from the sheet before the
 * paste (0 = only the header).
 *
 * SOURCE DEFECT: the PCF worked out "the pasted rows" from `lastChangedRow` alone, so a row that was pasted but equals what the sheet
 * already held counted as "not pasted". Pasting a table over its earlier version with ONE contract changed kept the table only up to
 * that contract and dropped every unchanged row after it (stakeholder bug, `Example Cost Data Load CAPEX & DEVEX 1.xlsx`). A Save
 * then deletes the dropped contracts (`CANVAS_PARITY_DELETION`). Kept here as the canvas rule, one row more than the last change.
 */
export const wholeSheetKeepRowsCanvasParity = (lastChangedRow: number): number => lastChangedRow + 1;

/**
 * The number of rows (header included) a whole-worksheet paste leaves in the sheet. The clipboard says how far the pasted table
 * runs (`startRow + lines`, the library writes it from the active cell); a changed row is never dropped, and the sheet never
 * grows past what it holds (`rowCount`). Without a clipboard reading (a non-paste edit) it is the canvas rule.
 */
export function wholeSheetKeepRows(
  args: { lastChangedRow: number; rowCount: number; pasted: { lines: number; startRow: number } | null },
  extent: boolean = WHOLE_SHEET_PASTE_EXTENT,
): number {
  const canvas = wholeSheetKeepRowsCanvasParity(args.lastChangedRow);
  if (!extent || args.pasted === null) return canvas;
  return Math.max(canvas, Math.min(args.rowCount, args.pasted.startRow + args.pasted.lines));
}

/**
 * The capture-phase `paste` listener that hands react-spreadsheet the trimmed text. The library listens on
 * `document` in the BUBBLE phase, and only while the grid has focus and no cell is being edited; this runs
 * first, on the same condition, stops the original event and re-dispatches it with `trimTrailingLineBreak`'s
 * text. A paste into a cell editor (an input) is the browser's own and is left alone.
 *
 * CA-34: `onPaste` is told how many lines the library is about to receive, for every paste it will handle. The reading is
 * meant for the change that paste causes; the library reports that change after it has rebuilt the table, which for a big
 * table takes seconds, so the reading is NOT timed out. `onInteraction` is told of the user's next mouse press or key press
 * inside the grid (not a key held down), which is when a reading the library never answered (a paste with no active cell)
 * must be forgotten. A key press comes BEFORE its paste (Ctrl+V), so it never cancels its own paste.
 */
export function useTrimmedGridPaste(
  gridRef: React.RefObject<HTMLElement | null>,
  onPaste?: (lines: number) => void,
  onInteraction?: () => void,
  beforePaste?: (text: string) => void,
): void {
  const told = React.useRef(onPaste);
  const interacted = React.useRef(onInteraction);
  const before = React.useRef(beforePaste);
  // The listeners below read the latest callbacks; kept current after each render, not during it.
  React.useEffect(() => {
    told.current = onPaste;
    interacted.current = onInteraction;
    before.current = beforePaste;
  });
  React.useEffect(() => {
    const interaction = (event: Event) => {
      const root = gridRef.current;
      if (!root || !(event.target instanceof Node) || !root.contains(event.target)) return;
      if (event instanceof KeyboardEvent && event.repeat) return;
      interacted.current?.();
    };
    document.addEventListener("mousedown", interaction, true);
    document.addEventListener("keydown", interaction, true);
    const listener = (event: ClipboardEvent) => {
      const root = gridRef.current;
      const target = event.target;
      if (!root || !(target instanceof Node) || !root.contains(target)) return;
      if (target instanceof HTMLElement
        && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      // No way to build the replacement event (an old engine): the library takes the paste as before.
      if (typeof ClipboardEvent === "undefined" || typeof DataTransfer === "undefined") return;
      const text = event.clipboardData?.getData("text/plain") ?? "";
      // CA-41: before the library sees the paste (it writes at its ACTIVE cell), so a selection made here applies to it.
      before.current?.(text);
      told.current?.(pastedLineCount(text));
      const trimmed = trimTrailingLineBreak(text);
      if (trimmed === text) return;
      event.preventDefault();
      event.stopPropagation();
      const data = new DataTransfer();
      data.setData("text/plain", trimmed);
      target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    };
    document.addEventListener("paste", listener, true);
    return () => {
      document.removeEventListener("paste", listener, true);
      document.removeEventListener("mousedown", interaction, true);
      document.removeEventListener("keydown", interaction, true);
    };
  }, [gridRef]);
}
