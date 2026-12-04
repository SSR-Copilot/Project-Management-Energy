// @vitest-environment jsdom
/**
 * Add Cost from Table — the Save's retry and reload wiring (F-A, F1).
 *
 * After a save that failed (and may have partly landed) the screen keeps its pre-save snapshot
 * on purpose, so the retry-id cache survives. The retry must therefore NOT be diffed against
 * that snapshot: it sends every current row and asks the data layer to re-read before planning.
 * A successful save or a fresh load returns to the diff. And Save stays greyed while the sheet
 * reloads.
 *
 * The pure halves are in `./saveRetry`; the render tests pin that the screen wires them. The
 * data hooks and the session are mocked, and the grid is a stub that reports the grid it is
 * handed (the real `react-spreadsheet` grid is covered in `spreadsheet/SpreadSheet.test.tsx`).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { AddCostSheetData } from "@/data/addCostSheet";
import {
  ADDCOST_CHECKING_MIN_ROWS, ADDCOST_SPINNER, CHOICE, rowIdentity, type ExistingContract, type SheetRow,
} from "./rules";
import { saveButtonDisabled, saveRequestRows, sheetLocked } from "./saveRetry";
import type { SheetGrid } from "./spreadsheet/SpreadSheet";
import { countRenders } from "@/test/renderCounts";

/* ── the doubles ──────────────────────────────────────────────────────────── */

interface SheetState { data: AddCostSheetData | undefined; isFetching: boolean; isLoading?: boolean }
let sheet: SheetState;
let savePending = false;
const refetch = vi.fn(async () => undefined);
const mutateAsync = vi.fn(async (_args: unknown) => undefined);
let reportGrid: ((g: SheetGrid) => void) | null = null;
let lastGrid: SheetGrid | null = null;
/** Every prop set the grid was rendered with, in order. */
let gridProps: Record<string, unknown>[] = [];

// One stable session object: the screen re-hydrates the grid whenever `project` changes identity.
vi.mock("@/app/SessionContext", () => {
  const session = {
    projectId: "p-1",
    project: {
      projectId: "p-1",
      projectName: "Wirmighausen",
      startDate: new Date(2026, 0, 1),
      acquisitionDate: null,
      startClusterNo: 0,
      milestones: { operationsStartCod: new Date(2026, 5, 1) },
    },
    loading: false,
  };
  return { useSession: () => session };
});

/** CA-15 — the project-wide "Cost write in flight" flag and the failure reporter. */
vi.mock("@/features/cost/costing/useCostWriteFlight", () => ({
  useCostWriteInFlight: () => false,
  useWriteFailureReport: () => (text: string, show?: (t: string) => void) => { show?.(text); },
}));
vi.mock("@/features/cost/costing/useCostBook", () => ({
  useAddCostSheet: () => ({
    data: sheet.data, isFetching: sheet.isFetching, isLoading: sheet.isLoading ?? false, error: null, refetch,
  }),
  useSaveAddCostSheet: () => ({ mutateAsync, isPending: savePending, error: null, reset: () => undefined }),
}));

/** FE-C1-04: full grid read-backs (`gridToJson`, the expensive half) and what Save's prepare was handed. */
const traced = vi.hoisted(() => ({ gridToJson: 0, prepareArgs: [] as unknown[] }));
vi.mock("./spreadsheet/adapter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./spreadsheet/adapter")>();
  return {
    ...actual,
    prepareSheetSave: (args: Parameters<typeof actual.prepareSheetSave>[0]) => {
      traced.prepareArgs.push(args);
      return actual.prepareSheetSave(args);
    },
  };
});

vi.mock("./spreadsheet/SpreadSheet", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./spreadsheet/SpreadSheet")>();
  return {
    ...actual,
    gridToJson: (...args: Parameters<typeof actual.gridToJson>) => {
      traced.gridToJson += 1;
      return actual.gridToJson(...args);
    },
    // Reports the grid it is handed once, as the real grid does on mount; `reportGrid` plays an edit.
    // Keyed on `data` only, as the real grid is.
    SpreadSheetComp: (props: { data: SheetGrid; onDataChange: (g: SheetGrid) => void }) => {
      const { data, onDataChange } = props;
      gridProps.push(props);
      reportGrid = onDataChange;
      useEffect(() => {
        lastGrid = data;
        onDataChange(data);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [data]);
      return null;
    },
  };
});

import AddCostsFromTableScreen, { READ_BACK_DELAY_MS } from "./Screen";

/* ── fixtures ─────────────────────────────────────────────────────────────── */

const SUB = { id: "sub-1", number: "80000_0", name: "Turbine" };
const contract: ExistingContract = {
  id: "c-1", name: "My Cost", subaccountId: "sub-1", isStandardContract: false,
  initialContractSource: CHOICE.initialContractSource.pcf, distribution: CHOICE.distributionType.individual,
  distributionScheme: CHOICE.distributionScheme.absoluteValues, isEditedFromPcf: true,
  costType: CHOICE.costPaidType.devCo, depreciation: true, applyVat: true, totalCost: 150,
};
const freshData = (): AddCostSheetData => ({
  accounts: [{ id: "acc-1", number: "80000", name: "Turbines", subaccounts: [SUB] }],
  subaccounts: [SUB],
  contracts: [contract],
  costs: [
    { id: "k-jan", contractId: "c-1", year: 2026, month: 1, cost: 100 },
    { id: "k-feb", contractId: "c-1", year: 2026, month: 2, cost: 50 },
  ],
  payerDefaults: new Map(),
});

/** The grid with column `col` of the contract's row set to `value`, as a user edit. */
const editCell = (col: number, value: string) => {
  const grid = lastGrid!.map((row) => row.map((c) => (c ? { ...c } : c))) as SheetGrid;
  const r = grid.findIndex((row) => row[2]?.value === "My Cost");
  expect(r).toBeGreaterThan(0);
  grid[r]![col] = { ...grid[r]![col], value };
  act(() => reportGrid!(grid));
};
/** The contract's January 2026 cell set to `value`, as a user edit. */
const editJanuary = (value: string) => editCell(6, value);

const saveButton = () => screen.getByTestId("pcf_Spreadsheet_Costs_ProjectCosts_BodyButtons_Save");
const clickSave = async () => { await act(async () => { fireEvent.click(saveButton()); }); };
const sentArgs = (call: number) => mutateAsync.mock.calls[call]![0] as {
  changedRows: SheetRow[]; refreshBeforePlan?: boolean;
};
const sentJanuary = (call: number) => sentArgs(call).changedRows
  .filter((r) => r.projectContractId === "c-1" && r.year === 2026).map((r) => r.months[0]);

const renderScreen = () => render(
  <MemoryRouter initialEntries={["/costs/add-from-table?category=1"]}><AddCostsFromTableScreen /></MemoryRouter>,
);

beforeEach(() => {
  sheet = { data: freshData(), isFetching: false };
  savePending = false;
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue(undefined);
  refetch.mockClear();
  reportGrid = null;
  lastGrid = null;
  gridProps = [];
  traced.gridToJson = 0;
  traced.prepareArgs = [];
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

/* ── the pure halves ──────────────────────────────────────────────────────── */

describe("saveRetry (pure)", () => {
  const row = (id: string): SheetRow => ({
    rowId: id, accountNumber: "80000_0", accountName: "Turbine", description: id, year: 2026,
    costPaidBy: "DevCo", depreciation: "Yes", applyVat: "Yes", months: new Array(12).fill(1),
    subAccountId: "sub-1", projectContractId: id,
  });
  const a = row("a"); const b = row("b"); const orphan = row("o");

  it("UT-ADDCOST-100 after a failed save, the rows it sent are re-sent with the new diff and orphans, with refreshBeforePlan", () => {
    // `b` was sent by the failed attempt and now diffs as unchanged (its cell was set back).
    const out = saveRequestRows({
      changed: [a], orphanCleanup: [orphan], currentRows: [a, b], sentBefore: new Set([rowIdentity(b)]),
    });
    expect(out.changedRows).toEqual([a, b, orphan]);
    expect(out.refreshBeforePlan).toBe(true);
    expect(out.sentIdentities).toEqual([rowIdentity(a), rowIdentity(b), rowIdentity(orphan)]);
  });

  it("UT-ADDCOST-101 otherwise only the diff and the orphans are sent, without refreshBeforePlan", () => {
    const out = saveRequestRows({ changed: [a], orphanCleanup: [orphan], currentRows: [a, b], sentBefore: new Set() });
    expect(out.changedRows).toEqual([a, orphan]);
    expect(out.refreshBeforePlan).toBe(false);
  });

  it("UT-ADDCOST-107 a retry never re-sends rows no failed attempt sent (E4 M1: untouched contracts stay untouched)", () => {
    const c = row("c");
    const out = saveRequestRows({
      changed: [], orphanCleanup: [], currentRows: [a, b, c], sentBefore: new Set([rowIdentity(a)]),
    });
    // `b` and `c` were never sent: re-sending them would force Individual/Absolute on their contracts.
    expect(out.changedRows).toEqual([a]);
  });

  it("UT-ADDCOST-108 a row in both the diff and the failed set is sent once", () => {
    const out = saveRequestRows({
      changed: [a], orphanCleanup: [], currentRows: [a], sentBefore: new Set([rowIdentity(a)]),
    });
    expect(out.changedRows).toEqual([a]);
  });

  it("UT-ADDCOST-102 Save is disabled while the sheet is fetching, and for the other two reasons", () => {
    expect(saveButtonDisabled({ canSave: true, isPending: false, isFetching: false })).toBe(false);
    expect(saveButtonDisabled({ canSave: true, isPending: false, isFetching: true })).toBe(true);
    expect(saveButtonDisabled({ canSave: true, isPending: true, isFetching: false })).toBe(true);
    expect(saveButtonDisabled({ canSave: false, isPending: false, isFetching: false })).toBe(true);
  });
});

/* ── the screen's wiring ──────────────────────────────────────────────────── */

describe("Add Cost from Table Save wiring", () => {
  it("UT-ADDCOST-103 Save is disabled while the sheet is fetching, and enabled once it settles", () => {
    sheet.isFetching = true;
    const view = renderScreen();
    expect(saveButton()).toHaveProperty("disabled", true);
    sheet.isFetching = false;
    view.rerender(
      <MemoryRouter initialEntries={["/costs/add-from-table?category=1"]}><AddCostsFromTableScreen /></MemoryRouter>,
    );
    expect(saveButton()).toHaveProperty("disabled", false);
  });

  it("UT-ADDCOST-104 a reverted cell is re-sent after a failed save (F-A), with refreshBeforePlan", async () => {
    renderScreen();
    editJanuary("200");
    mutateAsync.mockRejectedValueOnce(new Error("partly landed"));
    await clickSave();
    expect(sentJanuary(0)).toEqual([200]);
    expect(sentArgs(0).refreshBeforePlan).toBe(false);

    // Jan back to the snapshot's 100 — Dataverse may hold 200 from the failed attempt.
    editJanuary("100");
    await clickSave();
    expect(mutateAsync).toHaveBeenCalledTimes(2);
    expect(sentJanuary(1)).toEqual([100]);
    expect(sentArgs(1).refreshBeforePlan).toBe(true);
  });

  it("UT-ADDCOST-105 after a successful save the diff is used again", async () => {
    renderScreen();
    editJanuary("200");
    mutateAsync.mockRejectedValueOnce(new Error("failed"));
    await clickSave();
    await clickSave(); // the retry, which succeeds: the row the failed attempt sent goes again
    expect(sentArgs(1).refreshBeforePlan).toBe(true);
    expect(sentJanuary(1)).toEqual([200]);
    // The success cleared the failed-attempt set: the third save is a plain diff again (the mock
    // does not reload the snapshot, so January still differs from it; the app navigates away).
    await clickSave();
    expect(sentArgs(2).refreshBeforePlan).toBe(false);
    expect(sentJanuary(2)).toEqual([200]);
  });

  it("UT-ADDCOST-106 after a fresh sheet load the diff is used again", async () => {
    const view = renderScreen();
    editJanuary("200");
    mutateAsync.mockRejectedValueOnce(new Error("failed"));
    await clickSave();
    sheet.data = freshData(); // a refetch lands: a new snapshot of what is stored
    view.rerender(
      <MemoryRouter initialEntries={["/costs/add-from-table?category=1"]}><AddCostsFromTableScreen /></MemoryRouter>,
    );
    await clickSave();
    expect(sentArgs(1).refreshBeforePlan).toBe(false);
    expect(sentArgs(1).changedRows).toEqual([]);
  });
});

/* ── no spinners (D58) ────────────────────────────────────────────────────── */

describe("Add Cost from Table without spinners (D58)", () => {
  it("UT-ADDCOST-NOSPIN-001 while the sheet loads: the inline spinner with the verbatim text, no grid", () => {
    sheet = { data: undefined, isFetching: true, isLoading: true };
    renderScreen();
    const loading = screen.getByTestId("add-costs-loading");
    expect(loading.getAttribute("aria-busy")).toBe("true");
    expect(loading.getAttribute("role")).toBe("status");
    expect(loading.textContent).toBe("Loading the cost table…");
    expect(loading.querySelector(".fui-Spinner")).not.toBeNull();
    expect(screen.queryByTestId("pcf_Spreadsheet_Costs_ProjectCosts_BodyButtons_Save")).toBeNull();
  });

  it("UT-ADDCOST-NOSPIN-002 while saving: the blocking spinner with the verbatim text, Save disabled", () => {
    savePending = true;
    renderScreen();
    const status = screen.getByTestId("add-costs-write-status");
    // This screen's own canvas text (`Add Costs from Table.pa.yaml` line 30), not the CAPEX panel's.
    expect(status).toHaveTextContent("Saving costs...");
    expect(status).not.toHaveTextContent("Please wait");
    expect(status.getAttribute("role")).toBe("dialog");
    expect(status.getAttribute("aria-modal")).toBe("true");
    expect(status.querySelector(".fui-Spinner")).not.toBeNull();
    expect(saveButton()).toHaveProperty("disabled", true);
  });

  /** Starts a Save whose promise the test controls; `savePending` mirrors the mutation's `isPending`. */
  const startPendingSave = async () => {
    const view = renderScreen();
    editJanuary("200");
    let resolve!: () => void;
    let reject!: (e: Error) => void;
    mutateAsync.mockImplementationOnce(() => {
      savePending = true;
      return new Promise<undefined>((res, rej) => {
        resolve = () => { savePending = false; res(undefined); };
        reject = (e: Error) => { savePending = false; rej(e); };
      });
    });
    await clickSave();
    const rerender = () => view.rerender(
      <MemoryRouter initialEntries={["/costs/add-from-table?category=1"]}><AddCostsFromTableScreen /></MemoryRouter>,
    );
    return { resolve: () => resolve(), reject: (e: Error) => reject(e), rerender };
  };
  const expectBlocking = () => {
    const status = screen.getByTestId("add-costs-write-status");
    expect(status.getAttribute("role")).toBe("dialog");
    // "Saving costs..." from the click on: the canvas' "Checking subaccounts validations..." second is not replayed
    // (27 Nov 2026), the checks here are instant and the writes start at once.
    expect(status).toHaveTextContent(ADDCOST_SPINNER.saving);
    expect(status).not.toHaveTextContent(ADDCOST_SPINNER.checking);
    expect(status.querySelector(".fui-Spinner")).not.toBeNull();
  };

  it("UT-ADDCOST-BUSY-001 the blocking spinner stays up through other renders and goes when the save resolves", async () => {
    const pending = await startPendingSave();
    pending.rerender();
    expectBlocking();
    pending.rerender();
    expectBlocking();
    await act(async () => { pending.resolve(); });
    pending.rerender();
    const status = screen.getByTestId("add-costs-write-status");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("");
    expect(document.querySelector(".fui-Spinner")).toBeNull();
  });

  it("UT-ADDCOST-BUSY-003 a LARGE sheet shows the canvas' checking text, painted, before the request leaves; then 'Saving costs...'", async () => {
    // `ADDCOST_CHECKING_MIN_ROWS` contracts under the one sub-account, each with a January cost: one sheet row each.
    const data = freshData();
    for (let i = 0; i < ADDCOST_CHECKING_MIN_ROWS; i += 1) {
      data.contracts.push({ ...contract, id: `c-big-${i}`, name: `Cost ${i}` });
      data.costs.push({ id: `k-big-${i}`, contractId: `c-big-${i}`, year: 2026, month: 1, cost: 1 });
    }
    sheet = { data, isFetching: false };
    const view = renderScreen();
    editJanuary("200");
    let resolve!: () => void;
    mutateAsync.mockImplementationOnce(() => {
      savePending = true;
      return new Promise<undefined>((res) => { resolve = () => { savePending = false; res(undefined); }; });
    });
    await act(async () => { fireEvent.click(saveButton()); });
    // Before the frame: the checking text is on screen, the sheet is locked, and nothing has been sent.
    const status = screen.getByTestId("add-costs-write-status");
    expect(status).toHaveTextContent(ADDCOST_SPINNER.checking);
    expect(status.getAttribute("role")).toBe("dialog");
    expect(saveButton()).toHaveProperty("disabled", true);
    expect(mutateAsync).not.toHaveBeenCalled();
    // After the frame: the checks ran, the request left, and "Saving costs..." has taken over.
    await act(async () => { await new Promise((r) => setTimeout(r, 80)); });
    expect(mutateAsync).toHaveBeenCalledTimes(1);
    view.rerender(
      <MemoryRouter initialEntries={["/costs/add-from-table?category=1"]}><AddCostsFromTableScreen /></MemoryRouter>,
    );
    expect(screen.getByTestId("add-costs-write-status")).toHaveTextContent(ADDCOST_SPINNER.saving);
    expect(screen.getByTestId("add-costs-write-status")).not.toHaveTextContent(ADDCOST_SPINNER.checking);
    await act(async () => { resolve(); });
  });

  it("UT-ADDCOST-BUSY-002 the blocking spinner also goes when the save REJECTS, and the error banner shows", async () => {
    const pending = await startPendingSave();
    pending.rerender();
    expectBlocking();
    await act(async () => { pending.reject(new Error("HTTP 403")); });
    pending.rerender();
    const status = screen.getByTestId("add-costs-write-status");
    expect(status.getAttribute("role")).toBe("status");
    expect(document.querySelector(".fui-Spinner")).toBeNull();
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });

  it("UT-ADDCOST-NOSPIN-003 with no save pending the status line is empty", () => {
    renderScreen();
    expect(screen.getByTestId("add-costs-write-status").textContent).toBe("");
    expect(saveButton()).toHaveProperty("disabled", false);
  });

  it("UT-ADDCOST-NOSPIN-004 sheetLocked holds exactly while a save is pending", () => {
    expect(sheetLocked({ isPending: true })).toBe(true);
    expect(sheetLocked({ isPending: false })).toBe(false);
  });

  const lockable = [
    "btn_AddRow_SpreadSheet_Costs_ProjectCosts_TableCommandBar_AddDataTable",
    "btn_DeleteRow_SpreadSheet_Costs_ProjectCosts_TableCommandBar_AddDataTable",
    "btn_CopyData_SpreadSheet_Costs_ProjectCosts_TableCommandBar_AddDataTable_3",
    "pcf_Spreadsheet_Costs_ProjectCosts_BodyButtons_Cancel",
    "ico_PopUpConfirmation_BodyHeader_2",
  ];

  it("UT-ADDCOST-NOSPIN-005 while saving: Add Row, Delete Row, Copy Table, Cancel and X are disabled, the grid is inert", () => {
    savePending = true;
    renderScreen();
    for (const id of lockable) expect(screen.getByTestId(id), id).toHaveProperty("disabled", true);
    expect(screen.getByTestId("add-costs-grid").hasAttribute("inert")).toBe(true);
  });

  it("UT-ADDCOST-NOSPIN-006 with no save pending the same controls and the grid are live", () => {
    renderScreen();
    for (const id of lockable) expect(screen.getByTestId(id), id).toHaveProperty("disabled", false);
    expect(screen.getByTestId("add-costs-grid").hasAttribute("inert")).toBe(false);
  });
});

/* ── every year, and the read-back off the typing path (19 Nov 2026) ─────── */

describe("Add Cost from Table — all years, deferred read-back", () => {
  const validationBanner = () => screen.queryByText(/validation error\(s\):/);

  it("UT-ADDCOST-YEARS-001 there is no 'Show all years' switch, and the grid is never limited to one year", () => {
    renderScreen();
    expect(screen.queryByTestId("add-costs-show-all-years")).toBeNull();
    expect(screen.queryByText("Show all years")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(gridProps.length).toBeGreaterThan(0);
    for (const p of gridProps) expect(p.visibleYearIndex ?? null).toBeNull();
  });

  it("UT-ADDCOST-READBACK-001 the grid gets the same onDataChange on every render of the screen", () => {
    renderScreen();
    editJanuary("200");
    editCell(3, "");
    const handlers = new Set(gridProps.map((p) => p.onDataChange));
    expect(handlers.size).toBe(1);
  });

  it("UT-ADDCOST-READBACK-002 an edit is read back and validated once the grid has been still, not at once", async () => {
    renderScreen();
    editCell(3, ""); // Cost Paid By cleared: missing information
    expect(validationBanner()).toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, READ_BACK_DELAY_MS + 50)); });
    expect(validationBanner()).not.toBeNull();
  });

  it("UT-ADDCOST-READBACK-003 Save straight after an edit validates that edit: an invalid one is refused and shown", async () => {
    renderScreen();
    editCell(3, "");
    await clickSave();
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(validationBanner()).not.toBeNull();
  });

  /* CA-39: a row without a Cost Description is reported as the sheet changes, like the other validations. */
  const DESC_MSG = "80000_0 - Turbine : Cost Description is missing. Please enter a description.";
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, READ_BACK_DELAY_MS + 50)); });

  it("UT-ADDCOST-DESC-010 clearing a contract's description shows 'Cost description required' once the grid is still, and Save is refused", async () => {
    renderScreen();
    expect(screen.queryByText(DESC_MSG)).toBeNull();
    editCell(2, "");
    await settle();
    expect(screen.getByText(DESC_MSG)).toBeTruthy();
    expect(validationBanner()).not.toBeNull();
    expect(saveButton()).toHaveProperty("disabled", true);
  });

  it("UT-ADDCOST-DESC-011 Save straight after clearing it validates that edit: refused and shown", async () => {
    renderScreen();
    editCell(2, "");
    await clickSave();
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(screen.getByText(DESC_MSG)).toBeTruthy();
  });

  it("UT-ADDCOST-DESC-012 typing the description back clears the line again", async () => {
    renderScreen();
    editCell(2, "");
    await settle();
    expect(screen.getByText(DESC_MSG)).toBeTruthy();
    editCell(2, "My Cost");
    await settle();
    expect(screen.queryByText(DESC_MSG)).toBeNull();
    expect(validationBanner()).toBeNull();
  });

  it("UT-ADDCOST-DESC-013 a row Add Row inserted (Depreciation and Apply VAT 'Yes', no description) is reported", async () => {
    renderScreen();
    const grid = lastGrid!.map((row) => row.map((c) => (c ? { ...c } : c))) as SheetGrid;
    const last = grid[grid.length - 1]!;
    grid.push(last.map((c, i) => ({ ...c, value: i === 4 || i === 5 ? "Yes" : "" })));
    act(() => reportGrid!(grid));
    await settle();
    expect(screen.getByText(DESC_MSG)).toBeTruthy();
    expect(saveButton()).toHaveProperty("disabled", true);
  });

  it("UT-ADDCOST-DESC-014 a freshly loaded sheet shows none", () => {
    renderScreen();
    expect(screen.queryByText(/Cost Description is missing/)).toBeNull();
    expect(validationBanner()).toBeNull();
  });

  /* CA-43 / CA-44: a stored contract that differs from the SPV/DevCo mapping gets a WARNING on open, edited or not; it never blocks Save. */
  it("UT-ADDCOST-CPB-010 a stored DevCo contract under an SPV-mapped sub-account shows its warning as the sheet opens, and Save stays enabled", async () => {
    sheet = { data: { ...freshData(), payerDefaults: new Map([["sub-1", "SPV"]]) }, isFetching: false };
    renderScreen();
    const line = "80000_0 - Turbine - My Cost : Cost Paid By is set to DevCo instead of the standard value SPV. "
      + "This may impact liquidity planning.";
    expect(await screen.findByText(line)).toBeTruthy();
    expect(screen.getByText("1 warning(s) – these do not prevent saving")).toBeTruthy();
    expect(validationBanner()).toBeNull(); // not an error
    expect(saveButton()).toHaveProperty("disabled", false);
    // A warning, not an error: its own style class, role "status" (the errors are role "alert"), and no "notice" wording left.
    const box = screen.getByTestId("add-costs-cost-paid-by-notices");
    expect(box.className).toBe("canvas-warning");
    expect(box.getAttribute("role")).toBe("status");
    expect(box.className).not.toContain("canvas-error");
    expect(screen.queryByText(/notice\(s\)/)).toBeNull();
  });

  it("UT-ADDCOST-CPB-012 (CA-44) a mismatch warning never blocks Save, a missing description (an error) does: only the error disables it", async () => {
    sheet = { data: { ...freshData(), payerDefaults: new Map([["sub-1", "SPV"]]) }, isFetching: false };
    renderScreen();
    const warning = /1 warning\(s\) – these do not prevent saving/;
    expect(await screen.findByText(warning)).toBeTruthy();
    expect(saveButton()).toHaveProperty("disabled", false); // the mismatch alone: Save is possible
    editCell(2, ""); // the Cost Description cleared
    await settle();
    expect(screen.getByText("80000_0 - Turbine : Cost Description is missing. Please enter a description.")).toBeTruthy();
    // (the only contract has no description now, so its row is out of the mapping check and its warning goes with it)
    expect(saveButton()).toHaveProperty("disabled", true); // the description error disables Save
    editCell(2, "My Cost"); // description restored: the error goes, the mismatch warning is back, Save is possible again
    await settle();
    expect(screen.queryByText(/Cost Description is missing/)).toBeNull();
    expect(await screen.findByText(warning)).toBeTruthy();
    expect(saveButton()).toHaveProperty("disabled", false);
  });

  /* CA-45: the validation errors and the warnings each fold on their own. */
  const withBoth = async () => {
    sheet = { data: { ...freshData(), payerDefaults: new Map([["sub-1", "SPV"]]) }, isFetching: false };
    renderScreen();
    expect(await screen.findByText(/1 warning\(s\)/)).toBeTruthy(); // the stored DevCo contract under an SPV-mapped sub-account
    editCell(4, ""); // Depreciation cleared: the Depreciation "is missing" error, the row (and its warning) stays
    await settle();
    expect(screen.getByText(/1 validation error\(s\):/)).toBeTruthy();
  };
  const click = (id: string) => act(() => { fireEvent.click(screen.getByTestId(id)); });
  const ERR = "add-costs-errors-toggle", WARN = "add-costs-warnings-toggle";
  const ERR_LIST = "add-costs-errors-list", WARN_LIST = "add-costs-warnings-list";

  it("UT-ADDCOST-FOLD-001 both sections start open, each with its own toggle (aria-label, test id, aria-expanded, the list it controls)", async () => {
    await withBoth();
    for (const [toggle, list, label] of [[ERR, ERR_LIST, "Validation errors"], [WARN, WARN_LIST, "Warnings"]] as const) {
      const button = screen.getByTestId(toggle);
      expect(button.getAttribute("aria-label")).toBe(label);
      expect(button.getAttribute("aria-expanded")).toBe("true");
      expect(button.getAttribute("aria-controls")).toBe(screen.getByTestId(list).id);
      expect(screen.getByTestId(list).querySelectorAll("li").length).toBe(1);
      // The chevron is the LAST thing in the heading, at its right end after the text (not before it).
      expect(button.lastElementChild?.tagName.toLowerCase()).toBe("svg");
    }
    // Both headings: an icon first, then the text, then the chevron at the right end (CA-46: the errors follow the warnings).
    const tags = (id: string) => Array.from(screen.getByTestId(id).children).map((c) => c.tagName.toLowerCase());
    expect(tags(WARN)).toEqual(["svg", "span", "svg"]);
    expect(tags(ERR)).toEqual(["svg", "span", "svg"]);
  });

  it("UT-ADDCOST-FOLD-006 (CA-46) the error box is built like the warning box and keeps its own colours: red for errors, amber for warnings", async () => {
    await withBoth();
    const error = screen.getByTestId("add-costs-validation-errors");
    const warning = screen.getByTestId("add-costs-cost-paid-by-notices");
    // Same structure: the heading button, then the list, in both.
    const shape = (box: HTMLElement) => Array.from(box.children).map((c) => c.tagName.toLowerCase());
    expect(shape(error)).toEqual(["button", "ul"]);
    expect(shape(warning)).toEqual(["button", "ul"]);
    // Same box treatment (one extra class each), different colour classes: the error stays `canvas-error` (red), the warning `canvas-warning` (amber).
    expect(error.className.split(" ").sort()).toEqual(["canvas-error", "canvas-error-box"]);
    expect(warning.className).toBe("canvas-warning");
    expect(error.className).not.toContain("canvas-warning");
    expect(warning.className).not.toContain("canvas-error");
    // Their semantics stay different: an error is an alert, a warning a status.
    expect(error.getAttribute("role")).toBe("alert");
    expect(warning.getAttribute("role")).toBe("status");
  });

  it("UT-ADDCOST-FOLD-002 folding the errors hides their list only: the heading with its count stays, the warnings stay open", async () => {
    await withBoth();
    click(ERR);
    expect(screen.queryByTestId(ERR_LIST)).toBeNull();
    expect(screen.getByTestId(ERR).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText(/1 validation error\(s\):/)).toBeTruthy(); // the count is still in sight
    expect(screen.getByTestId(WARN).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId(WARN_LIST)).toBeTruthy();
    click(ERR); // and open again
    expect(screen.getByTestId(ERR_LIST)).toBeTruthy();
    expect(screen.getByTestId(ERR).getAttribute("aria-expanded")).toBe("true");
  });

  it("UT-ADDCOST-FOLD-003 folding the warnings hides their list only: the errors stay open", async () => {
    await withBoth();
    click(WARN);
    expect(screen.queryByTestId(WARN_LIST)).toBeNull();
    expect(screen.getByTestId(WARN).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText(/1 warning\(s\) – these do not prevent saving/)).toBeTruthy();
    expect(screen.getByTestId(ERR).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId(ERR_LIST)).toBeTruthy();
    click(ERR); // both folded at once is fine
    expect(screen.queryByTestId(ERR_LIST)).toBeNull();
    expect(screen.queryByTestId(WARN_LIST)).toBeNull();
  });

  it("UT-ADDCOST-FOLD-004 a fold changes nothing about Save: the error still disables it, folded or not; the warning never does", async () => {
    await withBoth();
    expect(saveButton()).toHaveProperty("disabled", true);
    click(ERR);
    expect(saveButton()).toHaveProperty("disabled", true); // the error is folded, it still blocks
    click(WARN);
    expect(saveButton()).toHaveProperty("disabled", true);
    editCell(4, "Yes"); // Depreciation back: the error goes, the warning stays folded, Save is possible
    await settle();
    expect(screen.queryByText(/validation error\(s\)/)).toBeNull();
    expect(screen.getByTestId(WARN).getAttribute("aria-expanded")).toBe("false");
    expect(saveButton()).toHaveProperty("disabled", false);
  });

  it("UT-ADDCOST-FOLD-005 a section that empties starts open again when its problem comes back; one that never emptied keeps its fold", async () => {
    await withBoth();
    click(ERR); click(WARN);
    editCell(4, "Yes"); // the error is fixed: its box goes
    await settle();
    expect(screen.queryByTestId(ERR)).toBeNull();
    expect(screen.getByTestId(WARN).getAttribute("aria-expanded")).toBe("false"); // the warning never went away: still folded
    editCell(4, ""); // the problem comes back
    await settle();
    expect(screen.getByTestId(ERR).getAttribute("aria-expanded")).toBe("true"); // open again, not behind the old fold
    expect(screen.getByTestId(ERR_LIST)).toBeTruthy();
    expect(screen.getByTestId(WARN).getAttribute("aria-expanded")).toBe("false");
  });

  it("UT-ADDCOST-CPB-011 no warning when the mapping agrees with the stored contract, or the sub-account has no mapping", async () => {
    sheet = { data: { ...freshData(), payerDefaults: new Map([["sub-1", "DevCo"]]) }, isFetching: false };
    const { unmount } = renderScreen();
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByText(/warning\(s\)/)).toBeNull();
    unmount();
    sheet = { data: freshData(), isFetching: false }; // payerDefaults empty
    renderScreen();
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByText(/warning\(s\)/)).toBeNull();
  });

  it("UT-ADDCOST-READBACK-004 Save straight after an edit sends that edit, read back once", async () => {
    renderScreen();
    editJanuary("300");
    await clickSave();
    expect(sentJanuary(0)).toEqual([300]);
    // Nothing is left pending to overwrite the saved rows later.
    await act(async () => { await new Promise((r) => setTimeout(r, READ_BACK_DELAY_MS + 50)); });
    expect(mutateAsync).toHaveBeenCalledTimes(1);
  });

  /* FE-C1-04 (D162): the grid's first report after a (re)load is the loaded grid itself, already read back as `roundTripped`. */

  it("UT-ADDCOST-FE-001 after load the current rows ARE the loaded round trip: an untouched Save diffs roundTripped against itself", async () => {
    renderScreen();
    await clickSave();
    expect(traced.prepareArgs).toHaveLength(1);
    const args = traced.prepareArgs[0] as { roundTripped: SheetRow[]; originalRows: SheetRow[]; currentRows: SheetRow[] };
    expect(args.roundTripped.length).toBeGreaterThan(0);
    expect(args.currentRows).toEqual(args.roundTripped);
    expect(args.originalRows).toEqual(args.roundTripped);
    expect(sentArgs(0).changedRows).toEqual([]);
  });

  it("UT-ADDCOST-FE-002 a sheet load reads the whole grid back once, not twice; a fresh load once more", () => {
    const renders = countRenders();
    try {
      const view = renderScreen();
      // The first render, then the one the load effect's `setCurrentRows` causes. This stub grid reports in the same commit
      // as that effect, so before FE-C1-04 the read-back's `setCurrentRows` was batched into it (2 as well); the real grid
      // re-hydrates through its own state, one commit later, where the read-back cost one more render and validation.
      expect(renders.of("AddCostsFromTableScreen")).toBe(2);
      // Before FE-C1-04: 2 (`loaded.roundTripped`, then the grid's first report read back again).
      expect(traced.gridToJson).toBe(1);

      traced.gridToJson = 0;
      renders.reset();
      sheet.data = freshData(); // a refetch lands: the grid re-hydrates
      view.rerender(
        <MemoryRouter initialEntries={["/costs/add-from-table?category=1"]}><AddCostsFromTableScreen /></MemoryRouter>,
      );
      expect(traced.gridToJson).toBe(1);
      expect(renders.of("AddCostsFromTableScreen")).toBe(2);
    } finally {
      renders.stop();
    }
  });

  it("UT-ADDCOST-FE-003 the first EDIT after a load is still read back and sent", async () => {
    renderScreen();
    traced.gridToJson = 0;
    editJanuary("250");
    await act(async () => { await new Promise((r) => setTimeout(r, READ_BACK_DELAY_MS + 50)); });
    expect(traced.gridToJson).toBe(1);
    await clickSave();
    expect(sentJanuary(0)).toEqual([250]);
  });
});

describe("Add Cost from Table — the right panel keeps unsaved edits (D62, D78)", () => {
  const renderWithCapex = () => render(
    <MemoryRouter initialEntries={["/costs/add-from-table?category=1"]}>
      <Routes>
        <Route path="/costs/add-from-table" element={<AddCostsFromTableScreen />} />
        <Route path="/costs/capex" element={<div data-testid="capex-screen-stub" />} />
      </Routes>
    </MemoryRouter>,
  );
  const backdrop = () => document.querySelector<HTMLElement>(".fui-OverlayDrawer__backdrop, [class*='backdrop']");

  it("UT-ADDCOST-PANEL-001 a click beside the sheet (the backdrop) does not close it, as the canvas scrim did not", () => {
    renderWithCapex();
    expect(backdrop()).not.toBeNull();
    fireEvent.click(backdrop()!);
    expect(screen.queryByTestId("capex-screen-stub")).toBeNull();
    expect(screen.getByTestId("add-costs-grid")).toBeTruthy();
  });

  it("UT-ADDCOST-PANEL-002 the ✕ still goes back to DEVEX/CAPEX", () => {
    renderWithCapex();
    fireEvent.click(screen.getByTestId("ico_PopUpConfirmation_BodyHeader_2"));
    expect(screen.getByTestId("capex-screen-stub")).toBeTruthy();
  });

  it("UT-ADDCOST-PANEL-003 Escape does not close the sheet either: the canvas pop-up had no keyboard dismissal (27 Nov 2026)", () => {
    renderWithCapex();
    fireEvent.keyDown(screen.getByTestId("add-costs-grid"), { key: "Escape" });
    fireEvent.keyDown(screen.getByTestId("btn_AddRow_SpreadSheet_Costs_ProjectCosts_TableCommandBar_AddDataTable"), { key: "Escape" });
    expect(screen.queryByTestId("capex-screen-stub")).toBeNull();
    expect(screen.getByTestId("add-costs-grid")).toBeTruthy();
    // Cancel is still the way out.
    fireEvent.click(screen.getByTestId("pcf_Spreadsheet_Costs_ProjectCosts_BodyButtons_Cancel"));
    expect(screen.getByTestId("capex-screen-stub")).toBeTruthy();
  });
});
