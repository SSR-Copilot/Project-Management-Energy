// @vitest-environment jsdom
/**
 * CA-38 (2 Dec 2026), Cost Paid By in the Add Costs from Table grid:
 *  - Add Row leaves the new row selected, so a second Add Row stays under the same sub-account (the PCF sent it to the end of the
 *    sheet, under the LAST sub-account, with that sub-account's Cost Paid By);
 *  - a contract row a paste brings in with a BLANK Cost Paid By takes the DevCo/SPV default of its sub-account; a value the user
 *    pasted is never replaced, and one that is not DevCo or SPV stays blank so the validation names it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { SpreadSheetComp, gridToJson, type SheetGrid } from "./SpreadSheet";
import { outputRowsToSheetRows } from "./adapter";
import { validateSheet, warnCostPaidByDiffers } from "../rules";

const props = { addRowToken: 0, deleteRowToken: 0, copyTableToken: 0 };
const mapping = new Map([["80000_0", "SPV"], ["81001_0", "DevCo"]]);

const cells = (...values: string[]) => [...values, "", "", "", ""].slice(0, 7).map((value) => ({ value }));
const sheet = (): SheetGrid => [
  cells("Account Number", "Account Name", "Cost Description", "Cost Paid By", "Depreciation", "Apply VAT", "01/2025"),
  cells("80000", "Turbine", "*Account*"),
  cells("80000_0", "Turbine"),
  cells("", "", "Alpha", "SPV", "Yes", "No", "5"),
  cells("81001", "Planning", "*Account*"),
  cells("81001_0", "Planning"),
  cells("", "", "Gamma", "DevCo", "Yes", "No", "5"),
];
const column3 = (grid: SheetGrid) => grid.map((r) => r[3]?.value);
const column2 = (grid: SheetGrid) => grid.map((r) => r[2]?.value);
const reported = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)?.[0] as SheetGrid;

describe("Add Row keeps the sub-account (CA-38)", () => {
  it("UT-ADDCOST-CPB-010 two Add Rows after one click land together under the clicked sub-account, both with its Cost Paid By", () => {
    const onDataChange = vi.fn();
    const g = sheet();
    const view = render(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} payerDefaults={mapping} />);
    // Click a cell of Alpha's row (grid row 3 is table row 4: the first row is the column letters).
    const alphaCell = view.container.querySelectorAll("tr")[4]?.querySelector("td") as HTMLElement;
    act(() => { fireEvent.mouseDown(alphaCell); });
    view.rerender(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} payerDefaults={mapping} addRowToken={1} />);
    view.rerender(<SpreadSheetComp data={g} onDataChange={onDataChange} {...props} payerDefaults={mapping} addRowToken={2} />);
    const after = reported(onDataChange);
    // Before the fix the second row went to the end of the sheet, under 81001_0, with DevCo.
    expect(column2(after)).toEqual(["Cost Description", "*Account*", "", "Alpha", "", "", "*Account*", "", "Gamma"]);
    expect(column3(after).slice(3, 6)).toEqual(["SPV", "SPV", "SPV"]);
    expect(column3(after).slice(6)).toEqual(["", "", "DevCo"]);
  });
});

/*
 * CA-40, the stakeholders' paste: two accounts of ten contracts each, every Cost Paid By DevCo. 80000_0 is INACTIVE in DEV, so the
 * sheet does not hold it; 80001_0 is active and mapped SPV. The read-back and the checks, as the screen runs them.
 */
describe("a pasted table with an unavailable sub-account (CA-40)", () => {
  const months = (v: string) => ["", ...Array.from({ length: 2 }, () => v)];
  const table = (): SheetGrid => {
    const rows: string[][] = [["Account Number", "Account Name", "Cost Description", "Cost Paid By", "Depreciation", "Apply VAT", "01/2025", "02/2025", "03/2025"]];
    for (const [number, name] of [["80000", "Turbine / PV Supply Agreement"], ["80001", "Additional WTG / PV Costs"]] as const) {
      rows.push([number, name, "*Account*", "", "", "", "", "", ""]);
      rows.push([`${number}_0`, name, "", "", "", "", "", "", ""]);
      for (let c = 1; c <= 10; c += 1) rows.push(["", "", String(c), "DevCo", "Yes", "No", "1388", ...months("1388").slice(1)]);
    }
    return rows.map((r) => r.map((value) => ({ value })));
  };
  const loaded = [{ id: "sub-1", number: "80001_0", name: "Additional WTG / PV Costs" }]; // 80000_0 is not in the list
  // As the screen builds it (`payerDefaultsByNumber`): the mapping of the sub-accounts the sheet holds.
  const mapped = new Map([["80001_0", "SPV"]]);

  it("UT-ADDCOST-SUBUNAVAIL-010 one clear error for the unavailable sub-account, none about 'below Account', and notices only for the loaded one", () => {
    const rows = outputRowsToSheetRows(gridToJson(table(), "2025"), loaded, []);
    const errors = validateSheet(rows).map((e) => e.message);
    expect(errors).toEqual(["80000_0 - Turbine / PV Supply Agreement : Sub-account not found in this category or inactive. Please remove its rows."]);
    const notices = warnCostPaidByDiffers(rows, mapped, []);
    expect(notices).toHaveLength(10);
    expect(notices.every((n) => n.message.startsWith("80001_0 - Additional WTG / PV Costs - "))).toBe(true);
  });
});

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

describe("a paste seeds a blank Cost Paid By from the mapping (CA-38)", () => {
  beforeEach(() => {
    vi.stubGlobal("ClipboardEvent", StubClipboardEvent);
    vi.stubGlobal("DataTransfer", StubDataTransfer);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  const table = (payer1: string, payer2: string, payer3: string): string[][] => [
    ["Account Number", "Account Name", "Cost Description", "Cost Paid By", "Depreciation", "Apply VAT", "01/2025"],
    ["80000", "Turbine", "*Account*", "", "", "", ""],
    ["80000_0", "Turbine", "", "", "", "", ""],
    ["", "", "Alpha", payer1, "Yes", "No", "5"],
    ["", "", "Beta", payer2, "Yes", "No", "6"],
    ["81001", "Planning", "*Account*", "", "", "", ""],
    ["81001_0", "Planning", "", "", "", "", ""],
    ["", "", "Gamma", payer3, "Yes", "No", "7"],
  ];
  const clipboard = (rows: string[][]) => `${rows.map((r) => r.join("\t")).join("\r\n")}\r\n`;

  const pasteWholeSheet = (rows: string[][]): SheetGrid => {
    const onDataChange = vi.fn();
    const view = render(<SpreadSheetComp data={sheet()} onDataChange={onDataChange} {...props} payerDefaults={mapping} />);
    const corner = view.container.querySelector("tr th") as HTMLElement;
    act(() => { fireEvent.mouseDown(corner); });
    act(() => { fireEvent.click(corner); });
    const data = new StubDataTransfer();
    data.setData("text/plain", clipboard(rows));
    const target = (view.container.querySelector(".Spreadsheet__active-cell") ?? view.container.querySelector("td")) as HTMLElement;
    act(() => { fireEvent.keyDown(target, { key: "v", ctrlKey: true }); });
    act(() => { target.dispatchEvent(new StubClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); });
    return reported(onDataChange);
  };

  it("UT-ADDCOST-CPB-020 blank Cost Paid By in the pasted table is filled per sub-account; a pasted DevCo or SPV is kept", () => {
    const after = pasteWholeSheet(table("", "DevCo", ""));
    expect(column2(after)).toEqual(["Cost Description", "*Account*", "", "Alpha", "Beta", "*Account*", "", "Gamma"]);
    // Alpha and Beta sit under 80000_0 (mapping SPV): Alpha was blank, so SPV; Beta was pasted as DevCo, so DevCo stays.
    // Gamma sits under 81001_0 (mapping DevCo).
    expect(column3(after).slice(3)).toEqual(["SPV", "DevCo", "", "", "DevCo"]);
  });

  it("UT-ADDCOST-CPB-021 a value that is not DevCo or SPV is NOT replaced by the default: it stays blank for the validation to name", () => {
    const after = pasteWholeSheet(table("Dev Co", "spv ", "SPV/DevCo"));
    // "spv " is DevCo/SPV in another case with a space: accepted, as the cell rule always did.
    expect(column3(after).slice(3)).toEqual(["", "SPV", "", "", ""]);
  });

  it("UT-ADDCOST-CPB-022 label rows are never seeded", () => {
    const after = pasteWholeSheet(table("", "", ""));
    for (const i of [1, 2, 5, 6]) expect(after[i]?.[3]?.value, `row ${i}`).toBe("");
  });
});
