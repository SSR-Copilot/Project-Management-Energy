/**
 * Azure bug 15568 (D185): the Add Costs from Table sheet's years are the Add / Edit panel's list (and the Years dropdown's, D182),
 * widened to every year that already carries a cost. The canvas range (`sheetYearRange`) is kept as the twin.
 */
import { describe, expect, it } from "vitest";
import { panelYears, dropdownYearWindow } from "@/features/cost/capex-costs/clusters";
import {
  buildInitialSheet, CHOICE, SHEET_YEARS_FOLLOW_PANEL, sheetYearRange, sheetYears, validateSheet,
  type ExistingContract, type ExistingCost,
} from "./rules";
import { outputRowsToSheetRows, sheetRowsToGrid } from "./spreadsheet/adapter";
import { gridToJson } from "./spreadsheet/SpreadSheet";

type P = Parameters<typeof sheetYears>[0];
const d = (iso: string) => new Date(`${iso}T12:00:00`);
const TODAY = d("2026-12-09");
const project = (o: { cod?: string; end?: string; construction?: string } = {}): P => ({
  endDate: o.end ? d(o.end) : undefined,
  milestones: {
    ...(o.cod ? { operationsStartCod: d(o.cod) } : {}),
    ...(o.construction ? { construction: d(o.construction) } : {}),
  },
} as unknown as P);

describe("sheetYears (D185)", () => {
  it("UT-ADDYEARS-001 is exactly the panel's list: start to Year(Coalesce(COD, End Date, 5-Construction, Today())) + 3", () => {
    const cases: Array<[P, number[]]> = [
      [project({ cod: "2027-03-25", end: "2059-11-24" }), []],
      [project({ end: "2040-06-01", construction: "2025-06-13" }), []],      // no COD: the End Date, not 2050
      [project({ construction: "2025-06-13" }), []],                          // neither: Construction
      [project(), []],                                                        // nothing: today
      [project({ cod: "2027-03-25" }), [2031, 2032]],                         // booked past COD + 3
      [project({ cod: "2027-03-25" }), [2015]],                               // booked before the start
    ];
    for (const [p, booked] of cases) {
      const r = sheetYears(p, 2019, booked, TODAY);
      const panel = panelYears(p, 2019, booked, TODAY);
      expect(r.years).toEqual(panel);
      expect(r.start).toBe(panel[0]);
      expect(r.end).toBe(panel[panel.length - 1]);
    }
    expect(sheetYears(project({ cod: "2027-03-25", end: "2059-11-24" }), 2019, [], TODAY)).toMatchObject({ start: 2019, end: 2030 });
    expect(sheetYears(project({ end: "2040-06-01" }), 2019, [], TODAY).end).toBe(2043); // the canvas twin said 2050
    expect(sheetYears(project(), 2019, [], TODAY).end).toBe(2029);                      // today's year + 3
  });

  it("UT-ADDYEARS-002 the Years dropdown beside Show All Cost lists the same years", () => {
    const p = project({ cod: "2027-03-25", end: "2059-11-24", construction: "2025-06-13" });
    const booked = [2031, 2032];
    const w = dropdownYearWindow(p as never, [], 2019, 2026, booked, TODAY);
    const s = sheetYears(p, 2019, booked, TODAY);
    expect({ min: s.start, max: s.end }).toEqual(w);
  });

  it("UT-ADDYEARS-003 a booked year widens the range at either end, and a year that is no date is ignored", () => {
    const p = project({ cod: "2027-03-25" });
    expect(sheetYears(p, 2019, [2032], TODAY)).toMatchObject({ start: 2019, end: 2032 });
    expect(sheetYears(p, 2019, [2015], TODAY)).toMatchObject({ start: 2015, end: 2030 });
    expect(sheetYears(p, 2019, [0, Number.NaN], TODAY)).toMatchObject({ start: 2019, end: 2030 });
    // contiguous and ascending
    const years = sheetYears(p, 2019, [2032], TODAY).years;
    expect(years).toEqual(Array.from({ length: 14 }, (_, i) => 2019 + i));
  });

  it("UT-ADDYEARS-004 the canvas twin: follow = false, or a start year that is no number, is COD + 3 / 2050", () => {
    expect(SHEET_YEARS_FOLLOW_PANEL).toBe(true);
    const p = project({ cod: "2027-03-25", end: "2059-11-24" });
    expect(sheetYears(p, 2019, [2031, 2032], TODAY, false)).toEqual(sheetYearRange(2019, 2027));
    expect(sheetYears(project({ end: "2040-06-01" }), 2019, [], TODAY, false).end).toBe(2050);
    expect(sheetYears(p, Number.NaN, [2031], TODAY)).toEqual(sheetYearRange(Number.NaN, 2027));
  });
});

/* ── the QA record of bug 15568, through the real grid ─────────────────────────────────────────────────────────────── */

const SUBS = [
  { id: "sub-plan", number: "81001_0", name: "Internal planning costs (DEVEX)" },
  { id: "sub-wind", number: "81002_0", name: "Wind Studies" },
];
const ACCOUNTS = [
  { id: "acc-1", number: "81001", name: "Internal planning costs (DEVEX)", subaccounts: [SUBS[0]!] },
  { id: "acc-2", number: "81002", name: "Studies and Reports", subaccounts: [SUBS[1]!] },
];
const base: Omit<ExistingContract, "id" | "name" | "subaccountId" | "totalCost"> = {
  initialContractSource: CHOICE.initialContractSource.powerapps, distribution: CHOICE.distributionType.equal,
  distributionScheme: CHOICE.distributionScheme.absoluteValues, isEditedFromPcf: false, isStandardContract: true,
  costType: CHOICE.costPaidType.devCo, depreciation: true, applyVat: true,
};
const CONTRACTS: ExistingContract[] = [
  { ...base, id: "c-cl4", name: "Standard Internal planning costs (DEVEX) - Int. Planungsaufwand - CL4", subaccountId: "sub-plan", totalCost: 230000 },
  { ...base, id: "c-wind", name: "Standard Wind Studies - Windertragsdaten, Windmessung", subaccountId: "sub-wind", totalCost: 80000 },
];
const cost = (id: string, contractId: string, year: number, month: number, amount: number): ExistingCost =>
  ({ id, contractId, year, month, cost: amount });
// CL4: every row in 2031-2032, after COD 2027 + 3 = 2030 (as in QA); the other contract sits inside the range.
const COSTS: ExistingCost[] = [
  cost("k1", "c-cl4", 2031, 6, 46000), cost("k2", "c-cl4", 2031, 9, 46000), cost("k3", "c-cl4", 2031, 12, 46000),
  cost("k4", "c-cl4", 2032, 3, 46000), cost("k5", "c-cl4", 2032, 6, 46000),
  cost("k6", "c-wind", 2028, 3, 40000), cost("k7", "c-wind", 2028, 6, 40000),
];

function sheetErrors(years: { start: number; years: number[] }) {
  const rows = buildInitialSheet({ subaccounts: SUBS, contracts: CONTRACTS, costs: COSTS, currentYear: 2026, payerDefaults: new Map() });
  const grid = sheetRowsToGrid(rows, ACCOUNTS, years.years);
  const readBack = outputRowsToSheetRows(gridToJson(grid, String(years.start)), SUBS, CONTRACTS);
  return { readBack, errors: validateSheet(readBack).map((e) => e.message) };
}

describe("a contract booked after COD + 3 (Azure bug 15568, QA 'Test Bug 15404 CodeApp')", () => {
  const p = project({ cod: "2027-03-25", end: "2059-11-24", construction: "2025-06-13" });

  it("UT-ADDYEARS-010 the canvas range hides its costs and blocks the Save: 'Each cost item must be assigned a cost.'", () => {
    const { errors } = sheetErrors(sheetYearRange(2019, 2027));
    expect(errors.some((m) => m.includes("CL4") && m.includes("Each cost item must be assigned a cost."))).toBe(true);
  });

  it("UT-ADDYEARS-011 the panel's range shows all five cost rows: no error, every amount read back", () => {
    const years = sheetYears(p, 2019, [...new Set(COSTS.map((c) => c.year))], TODAY);
    expect(years.end).toBe(2032);
    const { readBack, errors } = sheetErrors(years);
    expect(errors).toEqual([]);
    const sum = (desc: string) => readBack.filter((r) => r.description.includes(desc))
      .reduce((a, r) => a + r.months.reduce<number>((b, m) => b + (m ?? 0), 0), 0);
    expect(sum("CL4")).toBe(230000);
    expect(sum("Windertragsdaten")).toBe(80000);
  });
});
