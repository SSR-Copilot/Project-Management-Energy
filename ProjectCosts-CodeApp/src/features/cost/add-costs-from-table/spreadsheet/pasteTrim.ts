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

/** A paste is read at the capture phase and consumed by the change it causes, a render later; one that never causes one expires. */
export const PASTE_READING_MS = 2000;

/**
 * The capture-phase `paste` listener that hands react-spreadsheet the trimmed text. The library listens on
 * `document` in the BUBBLE phase, and only while the grid has focus and no cell is being edited; this runs
 * first, on the same condition, stops the original event and re-dispatches it with `trimTrailingLineBreak`'s
 * text. A paste into a cell editor (an input) is the browser's own and is left alone.
 *
 * `onPaste` (CA-34) is told how many lines the library is about to receive, for every paste it will handle.
 */
export function useTrimmedGridPaste(
  gridRef: React.RefObject<HTMLElement | null>,
  onPaste?: (lines: number) => void,
): void {
  const told = React.useRef(onPaste);
  told.current = onPaste;
  React.useEffect(() => {
    const listener = (event: ClipboardEvent) => {
      const root = gridRef.current;
      const target = event.target;
      if (!root || !(target instanceof Node) || !root.contains(target)) return;
      if (target instanceof HTMLElement
        && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      // No way to build the replacement event (an old engine): the library takes the paste as before.
      if (typeof ClipboardEvent === "undefined" || typeof DataTransfer === "undefined") return;
      const text = event.clipboardData?.getData("text/plain") ?? "";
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
    return () => document.removeEventListener("paste", listener, true);
  }, [gridRef]);
}
