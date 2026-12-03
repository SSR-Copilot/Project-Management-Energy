/**
 * CA-42 (3 Dec 2026): a row without a Cost Description no longer starts a new `Row_ID` group.
 *
 * `sanitizeSpreadsheetData` (the PCF's fill-down step) bumped its group counter at every row with an empty description, then dropped
 * that row. The contracts after it got a different `Row_ID` than the ones before it, so ONE sub-account looked like it sat at two
 * places, and the sheet said "<number - name> is duplicated. Please ensure it is unique." for an Add Row row or a blank line in Excel.
 * Seen with a real Excel round trip: clearing one description gave "is duplicated" next to "Cost description required".
 */
import { describe, expect, it } from "vitest";
import { gridToJson, type SheetGrid } from "./SpreadSheet";
import { outputRowsToSheetRows } from "./adapter";
import { validateDuplicateSubaccounts, validateSheet } from "../rules";

const c = (value: string) => ({ value });
const row = (...v: string[]) => [...v, "", "", "", "", "", "", "", "", ""].slice(0, 7).map(c);
const sheet = (middle: string[]): SheetGrid => [
  row("Account Number", "Account Name", "Cost Description", "Cost Paid By", "Depreciation", "Apply VAT", "01/2025"),
  row("80000", "Turbines", "*Account*"),
  row("80000_0", "Turbine"),
  row("", "", "LOT 1", "DevCo", "Yes", "No", "100"),
  row(...middle),
  row("", "", "LOT 3", "DevCo", "Yes", "No", "300"),
];
const subs = [{ id: "sub-1", number: "80000_0", name: "Turbine" }];

describe("a row without a description does not split a sub-account (CA-42)", () => {
  it("UT-ADDCOST-ROWGROUP-001 the contracts before and after an Add Row row share one Row_ID", () => {
    const json = gridToJson(sheet(["", "", "", "DevCo", "Yes", "Yes", ""]), "2025");
    expect(json.map((r) => r.Description)).toEqual(["LOT 1", "LOT 3"]); // the blank row is dropped, as before
    expect(json[0]?.Row_ID).toBe(json[1]?.Row_ID); // the PCF gave LOT 3 the next id
  });

  it("UT-ADDCOST-ROWGROUP-002 a fully empty line, or one with only months, does not split it either", () => {
    for (const middle of [["", "", "", "", "", "", ""], ["", "", "", "", "", "", "55"]]) {
      const json = gridToJson(sheet(middle), "2025");
      expect(json[0]?.Row_ID, middle.join("|")).toBe(json[1]?.Row_ID);
    }
  });

  it("UT-ADDCOST-ROWGROUP-003 so the sheet no longer says 'is duplicated' for such a row", () => {
    const rows = outputRowsToSheetRows(gridToJson(sheet(["", "", "", "DevCo", "Yes", "Yes", ""]), "2025"), subs, []);
    expect(validateDuplicateSubaccounts(rows)).toEqual([]);
    expect(validateSheet(rows).some((e) => e.message.includes("is duplicated"))).toBe(false);
  });

  it("UT-ADDCOST-ROWGROUP-004 a sub-account that really sits at two places is still reported", () => {
    const grid = [...sheet(["", "", "LOT 2", "DevCo", "Yes", "No", "200"]), row("80000_0", "Turbine"), row("", "", "LOT 4", "DevCo", "Yes", "No", "400")];
    const rows = outputRowsToSheetRows(gridToJson(grid, "2025"), subs, []);
    // `validateSheet` lists each message once (one entry per row below it).
    expect(validateSheet(rows).map((e) => e.message).filter((m) => m.includes("is duplicated")))
      .toEqual(["80000_0 - Turbine is duplicated. Please ensure it is unique."]);
  });
});
