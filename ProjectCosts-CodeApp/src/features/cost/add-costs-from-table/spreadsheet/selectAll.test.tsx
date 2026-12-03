// @vitest-environment jsdom
/**
 * CA-41 (3 Dec 2026): Ctrl+A (Cmd+A) selects the whole worksheet. react-spreadsheet 0.9.5 has no such shortcut, so after Ctrl+A the
 * selection stayed on the last clicked cell and a table pasted next landed THERE (rows 26 to 33 where 25 were pasted, the account
 * columns written into month columns). Pressing the corner cell selects the worksheet and starts a paste at A1; the shortcut does that.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { SpreadSheetComp, type SheetGrid } from "./SpreadSheet";

const props = { addRowToken: 0, deleteRowToken: 0, copyTableToken: 0 };
const MONTHS = 3;
const header = ["Account Number", "Account Name", "Cost Description", "Cost Paid By", "Depreciation", "Apply VAT", "01/2025", "02/2025", "03/2025"];
const tableRows = (changedContract?: number): string[][] => {
  const rows: string[][] = [header];
  for (const [number, name] of [["80000", "Turbine"], ["80001", "Additional"]] as const) {
    rows.push([number, name, "*Account*", "", "", "", ...Array.from({ length: MONTHS }, () => "")]);
    rows.push([`${number}_0`, name, "", "", "", "", ...Array.from({ length: MONTHS }, () => "")]);
    for (let c = 1; c <= 10; c += 1) {
      rows.push(["", "", String(c), "DevCo", "Yes", "No", number === "80000" && c === changedContract ? "8999" : "1388", "1388", "1388"]);
    }
  }
  return rows;
};
const toGrid = (rows: string[][]): SheetGrid => rows.map((r) => r.map((value) => ({ value })));
const clipboard = (rows: string[][]) => `${rows.map((r) => r.join("\t")).join("\r\n")}\r\n`;
const descriptions = (g: SheetGrid) => g.map((r) => r[2]?.value ?? "");
const reported = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as SheetGrid;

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

describe("Ctrl+A selects the whole worksheet (CA-41)", () => {
  beforeEach(() => {
    vi.stubGlobal("ClipboardEvent", StubClipboardEvent);
    vi.stubGlobal("DataTransfer", StubDataTransfer);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const mount = () => {
    const onDataChange = vi.fn();
    const view = render(<SpreadSheetComp data={toGrid(tableRows())} onDataChange={onDataChange} {...props} />);
    return { ...view, onDataChange };
  };
  const cellOfRow = (container: HTMLElement, gridRow: number, column = 0) =>
    container.querySelectorAll("tr")[gridRow + 1]?.querySelectorAll("td")[column] as HTMLElement;
  const pasteAtActive = (container: HTMLElement, text: string) => {
    const data = new StubDataTransfer();
    data.setData("text/plain", text);
    const target = (container.querySelector(".Spreadsheet__active-cell") ?? container.querySelector("td")) as HTMLElement;
    act(() => { fireEvent.keyDown(target, { key: "v", ctrlKey: true }); });
    act(() => { target.dispatchEvent(new StubClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); });
  };

  it("UT-ADDCOST-SELALL-001 click a contract cell, Ctrl+A, paste the changed table: it replaces the sheet from its first row", () => {
    const { container, onDataChange } = mount();
    act(() => { fireEvent.mouseDown(cellOfRow(container, 5, 6)); }); // a month cell of contract 3: the library keeps the selection here
    let allowed = true;
    act(() => { allowed = fireEvent.keyDown(cellOfRow(container, 5, 6), { key: "a", ctrlKey: true }); });
    expect(allowed).toBe(false); // the shortcut was taken: no browser select-all of the page text
    pasteAtActive(container, clipboard(tableRows(6)));
    const after = reported(onDataChange);
    expect(after).toHaveLength(25); // without the shortcut: 28, the table starting at the clicked row
    expect(descriptions(after)).toEqual(tableRows(6).map((r) => r[2]));
    expect(after[8]?.[6]?.value).toBe("8999"); // the changed contract is where Excel had it
    expect(after.at(-1)?.[2]?.value).toBe("10"); // and the unchanged rows after it are all there
  });

  it("UT-ADDCOST-SELALL-002 Cmd+A (meta) does the same", () => {
    const { container, onDataChange } = mount();
    act(() => { fireEvent.mouseDown(cellOfRow(container, 4, 2)); });
    act(() => { fireEvent.keyDown(cellOfRow(container, 4, 2), { key: "A", metaKey: true }); });
    pasteAtActive(container, clipboard(tableRows(2)));
    expect(descriptions(reported(onDataChange))).toEqual(tableRows(2).map((r) => r[2]));
  });

  it("UT-ADDCOST-SELALL-003 other keys, Shift or Alt with A, and Ctrl+A inside an editor are left alone", () => {
    const { container } = mount();
    const cell = cellOfRow(container, 5, 6);
    act(() => { fireEvent.mouseDown(cell); });
    let notPrevented = false;
    act(() => { notPrevented = fireEvent.keyDown(cell, { key: "b", ctrlKey: true }); });
    expect(notPrevented).toBe(true);
    act(() => { notPrevented = fireEvent.keyDown(cell, { key: "a", ctrlKey: true, shiftKey: true }); });
    expect(notPrevented).toBe(true);
    act(() => { notPrevented = fireEvent.keyDown(cell, { key: "a", ctrlKey: true, altKey: true }); });
    expect(notPrevented).toBe(true);
    act(() => { notPrevented = fireEvent.keyDown(cell, { key: "a" }); });
    expect(notPrevented).toBe(true); // a plain "a" is typing into the cell
    const input = document.createElement("input"); // a cell editor: Ctrl+A selects its text
    cell.appendChild(input);
    act(() => { notPrevented = fireEvent.keyDown(input, { key: "a", ctrlKey: true }); });
    expect(notPrevented).toBe(true);
  });

  it("UT-ADDCOST-SELALL-005 a table pasted WITH its header after a click on a data cell (no Ctrl+A) still replaces the sheet from row 1 (CA-41, second part)", () => {
    const { container, onDataChange } = mount();
    act(() => { fireEvent.mouseDown(cellOfRow(container, 5, 6)); }); // the user last clicked a month cell
    pasteAtActive(container, clipboard(tableRows(6)));
    const after = reported(onDataChange);
    expect(after).toHaveLength(25); // without it: the table started at the clicked cell, 28 rows
    expect(descriptions(after)).toEqual(tableRows(6).map((r) => r[2]));
    expect(after[8]?.[6]?.value).toBe("8999");
  });

  it("UT-ADDCOST-SELALL-006 rows pasted WITHOUT a header still go to the clicked cell", () => {
    const { container, onDataChange } = mount();
    act(() => { fireEvent.mouseDown(cellOfRow(container, 4, 2)); }); // the description of a contract row
    pasteAtActive(container, clipboard([["X1", "DevCo", "Yes", "No", "1", "1", "1"], ["X2", "DevCo", "Yes", "No", "2", "2", "2"]]));
    const after = reported(onDataChange);
    expect(after).toHaveLength(25);
    expect(after[4]?.[2]?.value).toBe("X1");
    expect(after[5]?.[2]?.value).toBe("X2");
    expect(after[3]?.[2]?.value).toBe("1"); // the row above (contract 1) is untouched
  });

  it("UT-ADDCOST-SELALL-004 Ctrl+A leaves the data alone: nothing is reported, nothing is typed into the active cell", () => {
    const { container, onDataChange } = mount();
    const before = onDataChange.mock.calls.length;
    act(() => { fireEvent.mouseDown(cellOfRow(container, 5, 2)); });
    act(() => { fireEvent.keyDown(cellOfRow(container, 5, 2), { key: "a", ctrlKey: true }); });
    expect(onDataChange.mock.calls.length).toBe(before);
    expect(container.querySelector("input")).toBeNull(); // no edit mode started by the "a"
  });
});
