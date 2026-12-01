// @vitest-environment jsdom
/**
 * The grid reads itself back once on mount, not three times.
 *
 * Mounting used to decorate the seeded grid a second time in an effect, which gave
 * react-spreadsheet a new `data` reference (a full table rebuild) and fired `onDataChange`
 * twice; the screen answers every `onDataChange` with a full read-back of the sheet. The
 * content never differed, so the second pass was pure cost. A genuinely new grid from the
 * caller must still re-hydrate.
 */
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { SpreadSheetComp, gridToJson, type SheetGrid } from "./SpreadSheet";
import { outputRowsToSheetRows } from "./adapter";
import { ADDCOST_MSG, validateMissingMetadata } from "../rules";
import { FALLBACK_VISIBLE_ROWS, OVERSCAN_ROWS } from "./rowWindow";

const grid = (description: string): SheetGrid => [
  [{ value: "Account Number" }, { value: "Account Name" }, { value: "Cost Description" },
    { value: "Cost Paid By" }, { value: "Depreciation" }, { value: "Apply VAT" }, { value: "01/2020" }],
  [{ value: "80000" }, { value: "Turbine" }, { value: "*Account*" }, { value: "" }, { value: "" },
    { value: "" }, { value: "" }],
  [{ value: "" }, { value: "" }, { value: description }, { value: "SPV" }, { value: "Yes" },
    { value: "No" }, { value: "5" }],
];

const props = { addRowToken: 0, deleteRowToken: 0, copyTableToken: 0 };

describe("SpreadSheetComp mount", () => {
  it("UT-ADDCOST-070 reports the seeded grid exactly once on mount", () => {
    const onDataChange = vi.fn();
    render(<SpreadSheetComp data={grid("Alpha")} onDataChange={onDataChange} {...props} />);
    expect(onDataChange).toHaveBeenCalledTimes(1);
    const reported = onDataChange.mock.calls[0]?.[0] as SheetGrid;
    expect(reported[2]?.[2]?.value).toBe("Alpha");
    // Decorated, as every later report is: rows dressed and locked the same way.
    expect(reported[1]?.[0]?.className).toBe("filled-row");
  });

  it("UT-ADDCOST-071 still re-hydrates when the caller hands it a new grid", () => {
    const onDataChange = vi.fn();
    const first = grid("Alpha");
    const { rerender } = render(<SpreadSheetComp data={first} onDataChange={onDataChange} {...props} />);
    // The same reference again is not new data.
    rerender(<SpreadSheetComp data={first} onDataChange={onDataChange} {...props} />);
    expect(onDataChange).toHaveBeenCalledTimes(1);
    rerender(<SpreadSheetComp data={grid("Beta")} onDataChange={onDataChange} {...props} />);
    expect(onDataChange).toHaveBeenCalledTimes(2);
    const reported = onDataChange.mock.calls[1]?.[0] as SheetGrid;
    expect(reported[2]?.[2]?.value).toBe("Beta");
  });
});

/** Two years: 6 fixed columns, then 12 months of 2020 ("m0"…"m11") and 12 of 2021 ("n0"…"n11"). */
const twoYears = (): SheetGrid => {
  const months = (p: string, fill = "") => Array.from({ length: 12 }, (_, i) => ({ value: fill || `${p}${i}` }));
  const fixed = (a: string, b: string, c: string) => [{ value: a }, { value: b }, { value: c }, { value: "" }, { value: "" }, { value: "" }];
  return [
    [...fixed("Account Number", "Account Name", "Cost Description"), ...months("m"), ...months("n")],
    [...fixed("80000", "Turbine", "*Account*"), ...months("", "0"), ...months("", "0")],
    [...fixed("", "", "Alpha"), ...months("", "3"), ...months("", "4")],
  ];
};

describe("SpreadSheetComp year view (D73)", () => {
  it("UT-ADDCOST-VIEW-020 a one-year view draws only that year's columns but reports the whole grid", () => {
    const onDataChange = vi.fn();
    const { container } = render(<SpreadSheetComp data={twoYears()} onDataChange={onDataChange} {...props} visibleYearIndex={1} />);
    const header = Array.from(container.querySelectorAll("tr")[1]?.querySelectorAll("td") ?? []).map((td) => td.textContent);
    expect(header).toContain("n0");
    expect(header).not.toContain("m0");
    expect(header).toHaveLength(6 + 12);
    const reported = onDataChange.mock.calls[0]?.[0] as SheetGrid;
    expect(reported[0]).toHaveLength(6 + 24);
    expect(reported[2]?.[6]?.value).toBe("3");
    expect(reported[2]?.[18]?.value).toBe("4");
  });

  it("UT-ADDCOST-VIEW-021 all years (null) draws every column", () => {
    const { container } = render(<SpreadSheetComp data={twoYears()} onDataChange={vi.fn()} {...props} visibleYearIndex={null} />);
    expect(container.querySelectorAll("tr")[1]?.querySelectorAll("td")).toHaveLength(6 + 24);
  });

  it("UT-ADDCOST-VIEW-022 switching the view never changes what is reported", () => {
    const onDataChange = vi.fn();
    const grid = twoYears();
    const { rerender } = render(<SpreadSheetComp data={grid} onDataChange={onDataChange} {...props} visibleYearIndex={0} />);
    rerender(<SpreadSheetComp data={grid} onDataChange={onDataChange} {...props} visibleYearIndex={null} />);
    const last = onDataChange.mock.calls.at(-1)?.[0] as SheetGrid;
    expect(last[0]).toHaveLength(6 + 24);
    expect(last[2]?.[18]?.value).toBe("4");
  });
});

/*
 * Typing in the real react-spreadsheet grid (19 Nov 2026). An edit rebuilds only the row it touched,
 * and the grid is not handed back to the library when the library already shows what the cell rules
 * produce; neither may change what is reported or shown.
 */
describe("SpreadSheetComp typing", () => {
  /** Data row `row`, column `col` of the drawn table (the first <tr> holds the column letters). */
  const cellAt = (container: HTMLElement, row: number, col: number) =>
    container.querySelectorAll("tr")[row + 1]!.querySelectorAll("td")[col]!;
  const typeInto = (container: HTMLElement, row: number, col: number, value: string) => {
    act(() => { fireEvent.mouseDown(cellAt(container, row, col)); });
    act(() => { fireEvent.click(container.querySelector(".Spreadsheet__active-cell")!); });
    const input = container.querySelector<HTMLInputElement>(".Spreadsheet__active-cell input");
    expect(input).not.toBeNull();
    act(() => { fireEvent.change(input!, { target: { value } }); });
  };
  const lastReport = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as SheetGrid;

  it("UT-ADDCOST-120 an edit rebuilds only its own row: every other row is reported as the same objects", () => {
    const onDataChange = vi.fn();
    const { container } = render(<SpreadSheetComp data={twoYears()} onDataChange={onDataChange} {...props} />);
    const before = lastReport(onDataChange);
    typeInto(container, 2, 6, "7");
    const after = lastReport(onDataChange);
    expect(after).not.toBe(before);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).not.toBe(before[2]);
    expect(after[2]?.[6]?.value).toBe("7");
    // The edited row keeps its dressing; the account row stays grey and locked.
    expect(after[2]?.every((c) => c.className === "empty-row" && c.readOnly === false)).toBe(true);
    expect(after[1]?.every((c) => c.className === "filled-row" && c.readOnly === true)).toBe(true);
  });

  it("UT-ADDCOST-121 two edits in a row are both reported and both shown", () => {
    const onDataChange = vi.fn();
    const { container } = render(<SpreadSheetComp data={twoYears()} onDataChange={onDataChange} {...props} />);
    typeInto(container, 2, 6, "5");
    typeInto(container, 2, 7, "6");
    const last = lastReport(onDataChange);
    expect(last[2]?.slice(6, 9).map((c) => c.value)).toEqual(["5", "6", "3"]);
    expect(cellAt(container, 2, 6).textContent).toBe("5");
    expect(cellAt(container, 2, 7).textContent).toBe("6");
  });

  it("UT-ADDCOST-122 a typed decimal is rounded in the report AND in the grid shown", () => {
    const onDataChange = vi.fn();
    const { container } = render(<SpreadSheetComp data={twoYears()} onDataChange={onDataChange} {...props} />);
    typeInto(container, 2, 6, "12.5");
    expect(lastReport(onDataChange)[2]?.[6]?.value).toBe("13");
    expect(cellAt(container, 2, 6).textContent).toBe("13");
  });

  it("UT-ADDCOST-123 the first edit still applies the cell rules to every row, as before (a stored decimal elsewhere)", () => {
    const g = twoYears();
    g.push(g[2]!.map((c, j) => ({ value: j === 2 ? "Beta" : j === 6 ? "7.6" : c.value })));
    const onDataChange = vi.fn();
    const { container } = render(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} />);
    expect(lastReport(onDataChange)[3]?.[6]?.value).toBe("7.6");
    typeInto(container, 2, 6, "1");
    expect(lastReport(onDataChange)[3]?.[6]?.value).toBe("8");
    expect(cellAt(container, 3, 6).textContent).toBe("8");
  });

  it("UT-ADDCOST-124 a row Add Row inserted is dressed by the next edit", () => {
    const onDataChange = vi.fn();
    const g = twoYears();
    const { container, rerender } = render(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} />);
    rerender(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} addRowToken={1} />);
    expect(lastReport(onDataChange)[3]?.[0]?.className).toBeUndefined();
    typeInto(container, 2, 6, "9");
    expect(lastReport(onDataChange)[3]?.every((c) => c.className === "empty-row")).toBe(true);
  });
});

/*
 * D140: only the rows in view are drawn with their cells. jsdom has no layout, so the fallback
 * applies: the first FALLBACK_VISIBLE_ROWS + OVERSCAN_ROWS rows after the header, every column.
 */
describe("SpreadSheetComp row window (D140)", () => {
  const tall = (rows: number): SheetGrid => [
    [{ value: "Account Number" }, { value: "Account Name" }, { value: "Cost Description" },
      { value: "Cost Paid By" }, { value: "Depreciation" }, { value: "Apply VAT" }, { value: "01/2026" }],
    ...Array.from({ length: rows }, (_, r) => [{ value: "" }, { value: "" }, { value: `C${r + 1}` },
      { value: "SPV" }, { value: "Yes" }, { value: "No" }, { value: String(r + 1) }]),
  ];
  const bodyRows = (container: HTMLElement) =>
    Array.from(container.querySelectorAll(".Spreadsheet__table > tbody > tr")).slice(1);
  const drawn = (container: HTMLElement) => bodyRows(container).map((tr) => tr.querySelectorAll("td").length > 0);
  const lastDrawn = FALLBACK_VISIBLE_ROWS + OVERSCAN_ROWS;

  it("UT-ADDCOST-WIN-020 rows past the window are empty rows; the reported grid still holds every row", () => {
    const onDataChange = vi.fn();
    const { container } = render(<SpreadSheetComp data={tall(120)} onDataChange={onDataChange} {...props} />);
    const rows = drawn(container);
    expect(rows).toHaveLength(121);
    expect(rows.slice(0, lastDrawn + 1).every(Boolean)).toBe(true);
    expect(rows.slice(lastDrawn + 1).some(Boolean)).toBe(false);
    expect(bodyRows(container)[lastDrawn + 1]?.className).toBe("Spreadsheet__row--placeholder");
    const reported = onDataChange.mock.calls.at(-1)?.[0] as SheetGrid;
    expect(reported).toHaveLength(121);
    expect(reported[120]?.[6]?.value).toBe("120");
  });

  it("UT-ADDCOST-WIN-021 the active cell's row is drawn even outside the window (an arrow key past it)", () => {
    const { container } = render(<SpreadSheetComp data={tall(120)} onDataChange={vi.fn()} {...props} />);
    const cellAt = (row: number, col: number) => bodyRows(container)[row]!.querySelectorAll("td")[col]!;
    act(() => { fireEvent.mouseDown(cellAt(lastDrawn, 6)); });
    expect(drawn(container)[lastDrawn + 1]).toBe(false);
    act(() => { fireEvent.keyDown(container.querySelector(".Spreadsheet")!, { key: "ArrowDown" }); });
    expect(drawn(container)[lastDrawn + 1]).toBe(true);
    expect(cellAt(lastDrawn + 1, 6).textContent).toBe(String(lastDrawn + 1));
  });

  it("UT-ADDCOST-WIN-022 drawAllRows draws every row, as before D140", () => {
    const { container } = render(<SpreadSheetComp data={tall(120)} onDataChange={vi.fn()} {...props} drawAllRows />);
    expect(drawn(container).every(Boolean)).toBe(true);
  });
});

describe("SpreadSheetComp Add Row", () => {
  it("UT-ADDCOST-109 Add Row without a mapping leaves Cost Paid By blank, Depreciation and Apply VAT 'Yes'", () => {
    const onDataChange = vi.fn();
    const g = grid("Alpha");
    const { rerender } = render(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} />);
    rerender(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} addRowToken={1} />);
    const last = onDataChange.mock.calls.at(-1)?.[0] as SheetGrid;
    expect(last).toHaveLength(4);
    expect(last[3]?.slice(0, 6).map((c) => c.value)).toEqual(["", "", "", "", "Yes", "Yes"]);
  });

  it("UT-ADDCOST-125 Add Row seeds Cost Paid By from the DevCo/SPV mapping of the sub-account the row lands under (bug 15410)", () => {
    // Header, account 80000, sub-account 80000_0, one contract row; Add Row with nothing selected goes after the last row.
    const g: SheetGrid = [
      ...grid("Alpha").slice(0, 2),
      [{ value: "80000_0" }, { value: "Turbine" }, { value: "" }, { value: "" }, { value: "" }, { value: "" }, { value: "" }],
      grid("Alpha")[2]!,
    ];
    const onDataChange = vi.fn();
    const payerDefaults = new Map([["80000_0", "SPV"]]);
    const { rerender } = render(
      <SpreadSheetComp data={g} onDataChange={onDataChange} {...props} payerDefaults={payerDefaults} />,
    );
    rerender(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} payerDefaults={payerDefaults} addRowToken={1} />);
    const last = onDataChange.mock.calls.at(-1)?.[0] as SheetGrid;
    expect(last).toHaveLength(5);
    expect(last[4]?.slice(0, 6).map((c) => c.value)).toEqual(["", "", "", "SPV", "Yes", "Yes"]);
    // A sub-account the mapping does not know keeps the cell blank.
    const unmapped = new Map([["99999_0", "DevCo"]]);
    rerender(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} payerDefaults={unmapped} addRowToken={2} />);
    expect((onDataChange.mock.calls.at(-1)?.[0] as SheetGrid).at(-1)?.[3]?.value).toBe("");
  });
});

/*
 * CA-34 (1 Dec 2026): pasting a whole Excel table over a sheet that already holds it, with ONE contract changed, cut the table
 * off at the changed row. The PCF's whole-worksheet rule worked out how many rows were pasted from which rows DIFFERED from the
 * sheet, so every unchanged row after the last difference counted as "not pasted" and was dropped. The paste's own length (the
 * clipboard's lines) now says how far the table runs. The example data is the stakeholders' workbook in shape: two accounts of
 * ten contracts each ("Example Cost Data Load CAPEX & DEVEX 1.xlsx"), every month 1388, contract 6 of account 80000 changed.
 */
describe("SpreadSheetComp whole-worksheet paste (CA-34)", () => {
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
  const MONTHS = 3;
  const months = (v: string) => Array.from({ length: MONTHS }, () => v);
  /** The workbook's rows as tab-separated cells: header, then per account the account row, its sub-account row and 10 contracts. */
  const tableRows = (changed?: { contract: number; value: string }): string[][] => {
    const rows: string[][] = [["Account Number", "Account Name", "Cost Description", "Cost Paid By", "Depreciation", "Apply VAT", "01/2025", "02/2025", "03/2025"]];
    for (const [number, name] of [["80000", "Turbine / PV Supply Agreement"], ["80001", "Additional WTG / PV Costs"]] as const) {
      rows.push([number, name, "*Account*", "", "", "", ...months("")]);
      rows.push([`${number}_0`, name, "", "", "", "", ...months("")]);
      for (let c = 1; c <= 10; c += 1) {
        const hit = number === "80000" && changed?.contract === c;
        rows.push(["", "", String(c), "DevCo", "Yes", "No", hit ? changed.value : "1388", "1388", "1388"]);
      }
    }
    return rows;
  };
  const toGrid = (rows: string[][]): SheetGrid => rows.map((r) => r.map((value) => ({ value })));
  const asClipboard = (rows: string[][]) => `${rows.map((r) => r.join("\t")).join("\r\n")}\r\n`; // Excel ends the range with one break
  const firstCells = (g: SheetGrid) => g.map((r) => r[0]?.value);

  const mountAndSelectAll = (data: SheetGrid) => {
    const onDataChange = vi.fn();
    const view = render(<SpreadSheetComp data={data} onDataChange={onDataChange} {...props} />);
    const corner = view.container.querySelector("tr th") as HTMLElement;
    // As a user does: press the corner cell (it selects the whole worksheet and activates A1).
    act(() => { fireEvent.mouseDown(corner); });
    act(() => { fireEvent.click(corner); });
    return { ...view, onDataChange };
  };
  const pasteText = (container: HTMLElement, text: string) => {
    const data = new StubDataTransfer();
    data.setData("text/plain", text);
    const target = (container.querySelector(".Spreadsheet__active-cell") ?? container.querySelector("td")) as HTMLElement;
    // Ctrl+V comes first, then the paste: the key press must not cancel its own paste's reading.
    act(() => { fireEvent.keyDown(target, { key: "v", ctrlKey: true }); });
    act(() => { target.dispatchEvent(new StubClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); });
  };
  const reported = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as SheetGrid;

  beforeEach(() => {
    vi.stubGlobal("ClipboardEvent", StubClipboardEvent);
    vi.stubGlobal("DataTransfer", StubDataTransfer);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("UT-ADDCOST-PASTE-010 pasting the table again with ONE contract changed keeps every row after the changed one", () => {
    const { container, onDataChange } = mountAndSelectAll(toGrid(tableRows()));
    const before = reported(onDataChange);
    expect(before).toHaveLength(25);

    pasteText(container, asClipboard(tableRows({ contract: 6, value: "8999" })));

    const after = reported(onDataChange);
    // Contract 6 of account 80000 is grid row 8 (header 0, account 1, sub-account 2, contracts 1-6 = rows 3-8).
    expect(after[8]?.[6]?.value).toBe("8999");
    // Before the fix the table ended here (9 rows): contracts 7-10 and the whole of account 80001 were gone.
    expect(after).toHaveLength(25);
    expect(firstCells(after)).toEqual(firstCells(before));
    expect(after.at(-1)?.[2]?.value).toBe("10");
  });

  it("UT-ADDCOST-PASTE-011 a change in the FIRST contract keeps the rest, and a change in the LAST keeps all", () => {
    const first = mountAndSelectAll(toGrid(tableRows()));
    pasteText(first.container, asClipboard(tableRows({ contract: 1, value: "5" })));
    expect(reported(first.onDataChange)).toHaveLength(25);
    expect(reported(first.onDataChange)[3]?.[6]?.value).toBe("5"); // contract 1 is grid row 3
    first.unmount();

    const last = mountAndSelectAll(toGrid(tableRows()));
    pasteText(last.container, asClipboard(tableRows({ contract: 10, value: "7" })));
    expect(reported(last.onDataChange)).toHaveLength(25);
  });

  it("UT-ADDCOST-PASTE-012 a shorter table still REPLACES the sheet: rows past the pasted table go (the PCF's intent)", () => {
    const { container, onDataChange } = mountAndSelectAll(toGrid(tableRows()));
    // Only the first account (header + account + sub-account + 10 contracts = 13 lines), one contract changed.
    pasteText(container, asClipboard(tableRows({ contract: 6, value: "8999" }).slice(0, 13)));
    const after = reported(onDataChange);
    expect(after).toHaveLength(13);
    expect(after[8]?.[6]?.value).toBe("8999");
    expect(firstCells(after)).not.toContain("80001");
  });

  it("UT-ADDCOST-PASTE-014 a big table whose paste takes the sheet many seconds to handle still keeps every row", () => {
    // A real table (hundreds of rows, ~150 months) takes the library a while to render before it reports the change. The reading
    // of the paste must not depend on how long that takes: the clock jumps 30 s between the paste and the sheet's reaction.
    const real = Date.now.bind(Date);
    let jump = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => real() + jump);
    const afterOurListener = () => { jump = 30_000; };
    try {
      const { container, onDataChange } = mountAndSelectAll(toGrid(tableRows()));
      document.addEventListener("paste", afterOurListener, true); // registered after the sheet's own capture listener
      pasteText(container, asClipboard(tableRows({ contract: 6, value: "8999" })));
      document.removeEventListener("paste", afterOurListener, true);
      expect(reported(onDataChange)).toHaveLength(25);
      expect(reported(onDataChange)[8]?.[6]?.value).toBe("8999");
    } finally {
      document.removeEventListener("paste", afterOurListener, true);
      clock.mockRestore();
    }
  });

  it("UT-ADDCOST-PASTE-015 a tall table (300 contracts under one account) pasted again with one contract in the middle changed keeps all 300", () => {
    const tall = (changed?: number): string[][] => {
      const rows: string[][] = [tableRows()[0] as string[]];
      rows.push(["80000", "Turbine / PV Supply Agreement", "*Account*", "", "", "", ...months("")]);
      rows.push(["80000_0", "Turbine / PV Supply Agreement", "", "", "", "", ...months("")]);
      for (let c = 1; c <= 300; c += 1) rows.push(["", "", String(c), "DevCo", "Yes", "No", c === changed ? "4242" : "1388", "1388", "1388"]);
      return rows;
    };
    const { container, onDataChange } = mountAndSelectAll(toGrid(tall()));
    expect(reported(onDataChange)).toHaveLength(303);
    pasteText(container, asClipboard(tall(150)));
    const after = reported(onDataChange);
    expect(after).toHaveLength(303);
    expect(after[152]?.[6]?.value).toBe("4242"); // contract 150 = grid row 152
    expect(after.at(-1)?.[2]?.value).toBe("300");
  });

  /*
   * CA-35 (1 Dec 2026): "copy from Excel with a wrong entry (Apply VAT): it should copy the whole table and show the validation
   * error; instead it copies only down to the line with the error". The row with the wrong entry is the ONE row that differs
   * from what the sheet already holds, so the same last-changed-row rule as CA-34 ended the table there. The wrong entry itself
   * is cleaned to blank, as always, and the validation then reports the missing value.
   */
  /** The table with one cell of contract `contract` (of account 80000) overwritten: column 3 Cost Paid By, 4 Depreciation, 5 Apply VAT, 6+ months. */
  const withEntry = (contract: number, column: number, value: string): string[][] => {
    const rows = tableRows();
    const row = rows[2 + contract] as string[]; // header 0, account 1, sub-account 2, contracts from 3
    row[column] = value;
    return rows;
  };
  const SHEET_LENGTH = 25;

  it("UT-ADDCOST-PASTE-030 a wrong Apply VAT in one contract: the whole table is pasted, the cell is cleared and validation reports it", () => {
    const { container, onDataChange } = mountAndSelectAll(toGrid(tableRows()));
    pasteText(container, asClipboard(withEntry(6, 5, "Maybe")));
    const after = reported(onDataChange);
    expect(after).toHaveLength(SHEET_LENGTH); // before the fix: 9, the table ended at contract 6
    expect(after[8]?.[5]?.value).toBe(""); // "Maybe" is not Yes or No: cleared, as the cell rule always did
    expect(after[9]?.[5]?.value).toBe("No"); // the contracts after it are intact
    expect(after.at(-1)?.[2]?.value).toBe("10");
    // The checks the screen runs on the read-back name the row.
    const sheetRows = outputRowsToSheetRows(gridToJson(after, "2025"), [], []);
    const missing = validateMissingMetadata(sheetRows);
    expect(missing.length).toBeGreaterThan(0);
    expect(missing.every((e) => e.message.endsWith(ADDCOST_MSG.missingMetadata))).toBe(true);
    // And only that one contract: its three years' rows are the only ones missing a value.
    expect(sheetRows.filter((r) => r.applyVat === null).every((r) => r.description === "6")).toBe(true);
  });

  it("UT-ADDCOST-PASTE-031 every kind of wrong entry keeps the whole table: Cost Paid By, Depreciation, Apply VAT, a blank, a text month", () => {
    const cases: { label: string; column: number; value: string; cleared: string }[] = [
      { label: "Cost Paid By", column: 3, value: "Somebody", cleared: "" },
      { label: "Depreciation", column: 4, value: "Maybe", cleared: "" },
      { label: "Apply VAT", column: 5, value: "Nope", cleared: "" },
      { label: "Apply VAT left empty", column: 5, value: "", cleared: "" },
      { label: "a month with text", column: 6, value: "abc", cleared: "" },
    ];
    for (const c of cases) {
      const { container, onDataChange, unmount } = mountAndSelectAll(toGrid(tableRows()));
      pasteText(container, asClipboard(withEntry(3, c.column, c.value)));
      const after = reported(onDataChange);
      expect(after, c.label).toHaveLength(SHEET_LENGTH);
      expect(after[5]?.[c.column]?.value, c.label).toBe(c.cleared); // contract 3 = grid row 5
      expect(after.at(-1)?.[2]?.value, c.label).toBe("10");
      unmount();
    }
  });

  it("UT-ADDCOST-PASTE-032 a wrong entry in the FIRST and in the LAST contract keeps the whole table too", () => {
    const first = mountAndSelectAll(toGrid(tableRows()));
    pasteText(first.container, asClipboard(withEntry(1, 5, "Maybe")));
    expect(reported(first.onDataChange)).toHaveLength(SHEET_LENGTH);
    first.unmount();
    const last = mountAndSelectAll(toGrid(tableRows()));
    pasteText(last.container, asClipboard(withEntry(10, 5, "Maybe")));
    expect(reported(last.onDataChange)).toHaveLength(SHEET_LENGTH);
  });

  it("UT-ADDCOST-PASTE-033 two wrong entries in different contracts: the whole table, both cells cleared", () => {
    const rows = withEntry(2, 5, "Maybe");
    (rows[2 + 7] as string[])[4] = "Perhaps"; // contract 7: Depreciation
    const { container, onDataChange } = mountAndSelectAll(toGrid(tableRows()));
    pasteText(container, asClipboard(rows));
    const after = reported(onDataChange);
    expect(after).toHaveLength(SHEET_LENGTH);
    expect(after[4]?.[5]?.value).toBe("");
    expect(after[9]?.[4]?.value).toBe("");
  });

  it("UT-ADDCOST-PASTE-034 a wrong entry in a table pasted into a SHORTER sheet (a first paste) keeps every pasted row", () => {
    const short = toGrid(tableRows().slice(0, 6)); // header, account, sub-account and three contracts already there
    const { container, onDataChange } = mountAndSelectAll(short);
    pasteText(container, asClipboard(withEntry(6, 5, "Maybe")));
    const after = reported(onDataChange);
    expect(after).toHaveLength(SHEET_LENGTH);
    expect(after[8]?.[5]?.value).toBe("");
  });

  it("UT-ADDCOST-PASTE-013 pasting an identical table changes nothing, and the sheet is not wiped", () => {
    const { container, onDataChange } = mountAndSelectAll(toGrid(tableRows()));
    const before = reported(onDataChange);
    pasteText(container, asClipboard(tableRows()));
    expect(reported(onDataChange)).toHaveLength(25);
    expect(firstCells(reported(onDataChange))).toEqual(firstCells(before));
  });
});

describe("SpreadSheetComp under StrictMode (18 Nov 2026)", () => {
  /** Header, an account, its sub-account, a contract, then a second account and its sub-account LAST. */
  const sheet = (): SheetGrid => {
    const blank = () => Array.from({ length: 4 }, () => ({ value: "" }));
    return [
      [{ value: "Account Number" }, { value: "Account Name" }, { value: "Cost Description" }, ...blank()],
      [{ value: "84000" }, { value: "Substation" }, { value: "*Account*" }, ...blank()],
      [{ value: "84000_0" }, { value: "Substation" }, { value: "" }, ...blank()],
      [{ value: "" }, { value: "" }, { value: "test" }, { value: "DevCo" }, { value: "Yes" }, { value: "Yes" }, { value: "" }],
      [{ value: "84001" }, { value: "Grid Connection Costs" }, { value: "*Account*" }, ...blank()],
      [{ value: "84001_0" }, { value: "Grid Connection Costs" }, { value: "" }, ...blank()],
    ];
  };
  const firstCells = (g: SheetGrid) => g.map((r) => r[0]?.value);

  it("UT-ADDCOST-110 opening the sheet adds, deletes and copies nothing: the last row stays; a press acts once", () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const onDataChange = vi.fn();
    const g = sheet();
    const view = (tokens: { addRowToken: number; deleteRowToken: number; copyTableToken: number }) => (
      <StrictMode><SpreadSheetComp data={g} onDataChange={onDataChange} {...tokens} /></StrictMode>
    );
    const { rerender } = render(view({ addRowToken: 0, deleteRowToken: 0, copyTableToken: 0 }));
    const opened = onDataChange.mock.calls.at(-1)?.[0] as SheetGrid;
    expect(firstCells(opened)).toEqual(["Account Number", "84000", "84000_0", "", "84001", "84001_0"]);
    expect(writeText).not.toHaveBeenCalled();

    rerender(view({ addRowToken: 1, deleteRowToken: 0, copyTableToken: 0 }));
    const added = onDataChange.mock.calls.at(-1)?.[0] as SheetGrid;
    expect(added).toHaveLength(7);
    expect(firstCells(added).slice(0, 6)).toEqual(["Account Number", "84000", "84000_0", "", "84001", "84001_0"]);

    rerender(view({ addRowToken: 1, deleteRowToken: 1, copyTableToken: 0 }));
    expect(onDataChange.mock.calls.at(-1)?.[0] as SheetGrid).toHaveLength(6);

    rerender(view({ addRowToken: 1, deleteRowToken: 1, copyTableToken: 1 }));
    expect(writeText).toHaveBeenCalledTimes(1);
  });
});
