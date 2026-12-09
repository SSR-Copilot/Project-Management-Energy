/**
 * Add Cost from Table — composition only. The canvas shows it as a modal; here it is the
 * right-docked `FormPanel` (see the DIVERGENCE note at the render).
 *
 * Every decision still lives in `./rules.ts` (validation, the diff, contract/cost upserts,
 * the past-cost delete guard) or in `src/data/addCostSheet.ts` (the actual Dataverse
 * reads/writes) — unchanged. What changed in this round is the grid/UI layer: instead of a
 * plain HTML table, the actual `react-spreadsheet`-based grid the canvas's `vsb_Dev.SpreadSheet`
 * PCF control used is ported under `./spreadsheet/`. It sits in the panel body under the title
 * and cancel "X": toolbar (Add Row / Delete Row / Copy Table) -> the grid, scrollable ->
 * footer Save / Cancel (`Add Costs from Table.pa.yaml`).
 *
 * DELETION BEHAVIOUR is a single switch — `CANVAS_PARITY_DELETION` below.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@fluentui/react-components";
import { Add20Regular, Delete20Regular, Copy20Regular, ErrorCircle16Regular, Warning16Regular } from "@fluentui/react-icons";
import { useNavigate, useSearchParams } from "react-router-dom";
import { EmptyState, ExpandChevron, FormPanel, LoadingOverlay, PanelButtons, WriteStatus } from "@/components";
import { useSession } from "@/app/SessionContext";
import { serverEnforcedProvider } from "@/platform/privileges";
import { costAllowedStart } from "@/features/cost/capex-costs/clusters";
import { CATEGORY_LABELS, resolveCategory } from "@/features/cost/capex-costs/rules";
import { useAddCostSheet, useSaveAddCostSheet } from "@/features/cost/costing/useCostBook";
import { useCostWriteInFlight, useWriteFailureReport } from "@/features/cost/costing/useCostWriteFlight";
import {
  BACKGROUND_SAVE, backgroundSaveApplies, useBackgroundSaveRunning,
} from "@/features/cost/costing/backgroundSave";
import { costWriteStatusLabel } from "@/domain/writeGuard";
import { prepareLogReport, screenSaveFailureReport, toSaveFailure } from "@/data/addCostSheet";
import { deferSaveLog, emitSaveLog } from "@/data/saveLog";
import { addCostSaveTimeline } from "@/features/cost/costing/saveTimeline";
import { rootCauseDetail } from "@/platform/errors";
import { probeRender } from "@/platform/renderProbe";
import {
  ADDCOST_MSG, ADDCOST_SPINNER, buildInitialSheet, canOpenBulkEdit, canSaveBulkEdit, payerDefaultsByNumber,
  saveFailureText, sheetTitle, sheetYears, showsCheckingPhase, subAccountKey, validateCostDescription, validateSheet,
  warnCostPaidByDiffers, type SheetRow, type ValidationError,
} from "./rules";

/**
 * Resolves once the browser has had a frame to paint what was just rendered: a `requestAnimationFrame`, then a
 * task (the frame's paint happens between the two). Without `requestAnimationFrame` (jsdom), one task.
 */
function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    const task = () => { setTimeout(resolve, 0); };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(task);
    else task();
  });
}
import { outputRowsToSheetRows, prepareSheetSave, sheetRowsToGrid } from "./spreadsheet/adapter";
import { SpreadSheetComp, gridToJson, type SheetGrid } from "./spreadsheet/SpreadSheet";
import { saveButtonDisabled, saveRequestRows, sheetLocked } from "./saveRetry";

/**
 * Canvas-exact deletion, ON — the client's explicit choice.
 *
 * `planContractDeletionsCanvasParity` (SOURCE DEFECT A-1) deletes any contract that
 * disappears from the sheet together with its ENTIRE cost history, unconditionally. That is
 * literally what the canvas does, and parity with the canvas is the requirement here.
 *
 * It is only safe while the sheet's identity round trip is perfect, and it once was not: a
 * single save on project Wirmighausen removed ~168 CAPEX cost rows nobody had touched. The
 * cause was the grid layer, not this flag — the sheet opened on the wrong year range and the
 * original rows carried ids the round trip could not match. Both are fixed and pinned by
 * tests, and the two guards below (`identityRoundTripFailures`, `alignOriginalRowIds`) stay
 * in force regardless of this constant: they refuse the save when OUR mapping breaks, which
 * is a different thing from the user genuinely removing a row.
 *
 * Flip to `false` for `planContractDeletions`, which additionally spares any contract
 * carrying costs in a past year and reports it (`ADDCOST_MSG.pastCostGuard`).
 */
export const CANVAS_PARITY_DELETION = true;

/**
 * How long the grid must be still before an edit is read back and validated. The read-back
 * (`gridToJson` + `outputRowsToSheetRows`) and validation re-read the whole sheet, so running them
 * on every keystroke made typing lag; Save reads back at once (`flushReadBack`), so it is never
 * behind the grid.
 */
export const READ_BACK_DELAY_MS = 200;

/** The grid's content as `SheetRow`s, the shape the validation and the save work on. */
function readBackGrid(
  grid: SheetGrid, startYear: number,
  subaccounts: Parameters<typeof outputRowsToSheetRows>[1], contracts: Parameters<typeof outputRowsToSheetRows>[2],
): SheetRow[] {
  return outputRowsToSheetRows(gridToJson(grid, String(startYear)), subaccounts, contracts);
}

/** No canvas equivalent — the canvas has no notion of its own round trip failing. */
const ROUND_TRIP_FAILED = (names: string[]): string =>
  "This cost table could not be matched back to the contracts it was built from "
  + `(${names.join(", ")}), so saving it could delete costs you did not change. `
  + "Nothing was saved. Please reload the screen and report this if it persists.";

export default function AddCostsFromTableScreen() {
  probeRender("AddCostsFromTableScreen");
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const category = resolveCategory(search.get("category"));
  const { project, projectId, loading: sessionLoading } = useSession();

  const sheetQuery = useAddCostSheet(category);
  const save = useSaveAddCostSheet(category);
  /** CA-15 — a Cost write of this project still running, from any screen or an earlier visit. */
  const writeInFlight = useCostWriteInFlight(projectId);
  /** CA-15 — the banner while this screen is mounted, the error toast once it has been left. */
  const reportFailure = useWriteFailureReport("Add Costs from Table");
  /** WS-F — a background Save of this project still runs: this sheet was opened meanwhile. */
  const backgroundRunning = useBackgroundSaveRunning(projectId);
  /** WS-F — this sheet has already handed a Save to the background (a second click is ignored). */
  const handedOff = useRef(false);
  /**
   * The Save of a large sheet (`showsCheckingPhase`) shows the canvas' "Checking subaccounts validations..." from
   * the click until its checks are done and the request has left; `doSave` yields one frame so it paints.
   */
  const [checking, setChecking] = useState(false);

  const currentYear = new Date().getFullYear();
  /*
   * `locCostAllowedStartYear` — the sheet's FIRST year, and the single most dangerous number on
   * this screen: get it wrong and every already-booked year below it falls outside the grid.
   *
   * The canvas computes `varPreferredStartDate = If(locProjectStartClusterNo > 0,
   * 'Acquisition date', 'Project Start Date')` (`CapexScreenCode.txt:75-115`), so the real
   * start-cluster number has to be passed — defaulting it to 0 silently picks the wrong date
   * for every acquired project. (The other half of that defect was in the project loader,
   * which read the wrong column entirely; see `loadProject` in `src/data/project.ts`.)
   */
  const costAllowedStartYear = costAllowedStart(project ?? {}, project?.startClusterNo ?? 0).year;
  /*
   * D185 (Azure bug 15568): the sheet's years are the Add / Edit panel's list (`sheetYears` -> `panelYears`), widened to every year of
   * the loaded cost rows, so a contract booked after COD + 3 is on the grid instead of reading back empty.
   */
  const loadedCosts = sheetQuery.data?.costs;
  const costYears = useMemo(() => [...new Set((loadedCosts ?? []).map((c) => c.year))], [loadedCosts]);
  const years = sheetYears(project ?? {}, costAllowedStartYear, costYears);

  const [originalRows, setOriginalRows] = useState<SheetRow[]>([]);
  const [currentRows, setCurrentRows] = useState<SheetRow[]>([]);
  /*
   * CA-39: rows without a Cost Description. The read-back drops such a row, so `currentRows` cannot show it; the grid read at the
   * same moment can (`validateCostDescription`). Set with `currentRows`, cleared by a fresh load (a loaded sheet has none).
   */
  const [descriptionErrors, setDescriptionErrors] = useState<ValidationError[]>([]);
  /* CA-45: the validation errors and the warnings each fold on their own; both start open and keep the user's choice while the lists change. */
  const [errorsOpen, setErrorsOpen] = useState(true);
  const [warningsOpen, setWarningsOpen] = useState(true);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [addRowToken, setAddRowToken] = useState(0);
  const [deleteRowToken, setDeleteRowToken] = useState(0);
  const [copyTableToken, setCopyTableToken] = useState(0);
  /*
   * Identity key → id of every NEW row a save attempt of THIS loaded sheet sent. Kept across a
   * failed save on purpose: the retry sends the same ids, so it updates what the failed attempt
   * created instead of duplicating it. Cleared after a successful save and on every fresh load.
   */
  const idCache = useRef(new Map<string, string>());
  /*
   * Row identities sent by failed saves of THIS loaded sheet: they may have landed, so for them
   * the snapshot (`originalRows`, `existingContracts`, `existingCosts`) no longer matches
   * Dataverse. The next save re-sends them and asks the data layer to re-read before it plans
   * (`saveRequestRows`). Same lifecycle as `idCache`: cleared after a successful save and on
   * every fresh load.
   */
  const sentInFailedAttempts = useRef(new Set<string>());

  const subaccounts = sheetQuery.data?.subaccounts ?? [];
  const existingContracts = sheetQuery.data?.contracts ?? [];
  const existingCosts = sheetQuery.data?.costs ?? [];
  // Bug 15410: Add Row seeds Cost Paid By from the mapping of the sub-account it lands under; the grid knows rows by
  // sub-account NUMBER, the loader keys the mapping by id.
  const payerDefaultsByNumberMap = useMemo(
    () => payerDefaultsByNumber(sheetQuery.data?.subaccounts ?? [], sheetQuery.data?.payerDefaults ?? new Map()),
    [sheetQuery.data],
  );

  /*
   * Built once per fresh load — this is what re-hydrates the grid; it must NOT be recreated on
   * every keystroke, or the grid (which owns its own edit state internally, PCF-style) would
   * reset mid-edit.
   *
   * `roundTripped` is the SAME data pushed straight back out through the grid. It, not
   * `loadedRows`, is what the save diffs against: `Row_ID` is positional and the grid drops
   * anything outside its year range, so comparing a user's edits against `buildInitialSheet`'s
   * raw output pairs rows that have nothing to do with each other — which is precisely how a
   * project's historical costs were emptied in one save.
   */
  /*
   * CA-31 (D162, FE-C1-02): the memo keys on WHETHER a project is loaded, never on the `project` object. `ProjectContext` holds
   * `Date`s, so every refetch of an unchanged project (window focus after its 5-minute stale time, any `qk.project` invalidation)
   * hands over a NEW object; keyed on it, the sheet was rebuilt from the server snapshot and the grid re-seeded, silently dropping
   * the user's unsaved edits. The only project facts the sheet uses are its first and last year, already keys below.
   */
  const hasProject = Boolean(project);
  const loaded = useMemo(() => {
    if (!sheetQuery.data || !hasProject) return null;
    const loadedRows = buildInitialSheet({
      subaccounts: sheetQuery.data.subaccounts,
      contracts: sheetQuery.data.contracts,
      costs: sheetQuery.data.costs,
      currentYear,
      payerDefaults: sheetQuery.data.payerDefaults,
    });
    const grid = sheetRowsToGrid(loadedRows, sheetQuery.data.accounts, years.years);
    const roundTripped = outputRowsToSheetRows(
      gridToJson(grid, String(years.start)),
      sheetQuery.data.subaccounts,
      sheetQuery.data.contracts,
    );
    return { loadedRows, grid, roundTripped };
    // `currentYear` is stable for the component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetQuery.data, hasProject, years.start, years.end]);

  const initialGrid: SheetGrid | null = loaded?.grid ?? null;

  // Re-hydrates whenever fresh data lands — first load, or a refetch after a save elsewhere.
  /*
   * A fresh snapshot (first load, another project or category, a refetch after a save) already
   * holds whatever an earlier attempt created, as stored rows, so the cache starts over. Keyed on
   * the sheet DATA, not on `loaded`: a session refresh rebuilds `loaded` from the same, older
   * snapshot, and clearing then would let a retry duplicate rows a failed attempt created.
   */
  useEffect(() => {
    idCache.current.clear();
    sentInFailedAttempts.current.clear();
  }, [sheetQuery.data]);

  useEffect(() => {
    if (!loaded) return;
    /*
     * D162 (review of FE-C1-04): an edit's pending read-back belongs to the grid this load replaces. The grid re-seeds one commit
     * later and its first report is no longer read back, so a timer firing in between would put the OLD grid's edits back into
     * `currentRows`, which Save sends, while the grid shows the reloaded data.
     */
    if (readBackTimer.current !== null) clearTimeout(readBackTimer.current);
    readBackTimer.current = null;
    setOriginalRows(loaded.roundTripped);
    setCurrentRows(loaded.roundTripped);
    setDescriptionErrors([]);
  }, [loaded]);



  const permissions = useMemo(() => ({
    canCreateCost: serverEnforcedProvider.forTable("vsb_capexcosts").canCreate,
    canCreateContract: serverEnforcedProvider.forTable("vsb_capexprojectcontracts").canCreate,
  }), []);

  /*
   * How long the latest grid read-back and validation took, for the Save's one-line timing
   * log. Both run once the grid has been still for `READ_BACK_DELAY_MS`, and on Save only for an
   * edit made within that time (`flushReadBack`) — but they are the client-side work a Save waits behind.
   */
  const readBackMs = useRef(0);
  const validationMs = useRef(0);

  const errors: ValidationError[] = useMemo(() => {
    const t0 = performance.now();
    const out = [...validateSheet(currentRows), ...descriptionErrors];
    validationMs.current = performance.now() - t0;
    return out;
  }, [currentRows, descriptionErrors]);

  /*
   * CA-38 (option (a)): rows whose Cost Paid By differs from the mapping of their sub-account. Shown as the sheet changes, in the
   * same shape as the validation list, but they never block Save (`errors` above is what blocks).
   */
  // CA-43: every row that differs from the mapping, stored ones too. The stored contracts are read only by the old rule
  // (`COST_PAID_BY_NOTICE_ONLY_FOR_CHANGES`), the way back; keyed on the loaded array itself, which is stable (`existingContracts` is a new `[]` each render before the load).
  const loadedContracts = sheetQuery.data?.contracts;
  const warnings: ValidationError[] = useMemo(
    () => warnCostPaidByDiffers(currentRows, payerDefaultsByNumberMap, loadedContracts),
    [currentRows, payerDefaultsByNumberMap, loadedContracts],
  );

  /*
   * CA-45: a section that empties starts open again, so a problem that comes back later is not hidden behind an old fold. Set while
   * rendering (React's "adjust state when a prop changes" pattern), not in an effect.
   */
  const [seenErrorCount, setSeenErrorCount] = useState(0);
  if (seenErrorCount !== errors.length) {
    setSeenErrorCount(errors.length);
    if (errors.length === 0) setErrorsOpen(true);
  }
  const [seenWarningCount, setSeenWarningCount] = useState(0);
  if (seenWarningCount !== warnings.length) {
    setSeenWarningCount(warnings.length);
    if (warnings.length === 0) setWarningsOpen(true);
  }

  const back = () => navigate({ pathname: "/costs/capex", search: `?category=${category}` });

  /*
   * The grid reports every edit; reading it back waits until the grid has been still for
   * `READ_BACK_DELAY_MS`. The first report after a (re)load is read back at once, as every report
   * used to be, so a freshly loaded sheet is never even briefly behind. `handleDataChange` is
   * stable (it reads everything through refs), so the memoized grid never re-renders because the
   * screen did.
   */
  const latestGrid = useRef<SheetGrid | null>(null);
  const readBackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readBackInputs = useRef({ start: years.start, subaccounts, existingContracts, loaded });
  useLayoutEffect(() => {
    readBackInputs.current = { start: years.start, subaccounts, existingContracts, loaded };
  });
  /** The `loaded` snapshot whose first grid report has been read back. */
  const readBackOf = useRef<typeof loaded>(null);
  useEffect(() => () => {
    if (readBackTimer.current !== null) clearTimeout(readBackTimer.current);
  }, []);

  const readBackNow = useCallback((grid: SheetGrid): SheetRow[] => {
    const { start, subaccounts: subs, existingContracts: contracts } = readBackInputs.current;
    const t0 = performance.now();
    const rows = readBackGrid(grid, start, subs, contracts);
    readBackMs.current = performance.now() - t0;
    setCurrentRows(rows);
    setDescriptionErrors(validateCostDescription(grid, new Set(subs.map((x) => subAccountKey(x.number, x.name)))));
    return rows;
  }, []);

  const handleDataChange = useCallback((grid: SheetGrid) => {
    latestGrid.current = grid;
    if (readBackTimer.current !== null) clearTimeout(readBackTimer.current);
    readBackTimer.current = null;
    if (readBackOf.current !== readBackInputs.current.loaded) {
      readBackOf.current = readBackInputs.current.loaded;
      /*
       * FE-C1-04 (D162): the first report after a (re)load is the grid seeded from `loaded.grid` (`SpreadSheetComp` only
       * dresses its cells, never their values), so reading it back gives `loaded.roundTripped` again — which the effect
       * above sets as `currentRows` anyway (on the first mount it even overwrote this read-back in the same commit). It is
       * not read back a second time; `latestGrid` is recorded, and a pending edit timer was cleared above, as before.
       * UT-ADDCOST-FE-001 pins `currentRows` = `roundTripped` after load.
       */
      return;
    }
    readBackTimer.current = setTimeout(() => {
      readBackTimer.current = null;
      readBackNow(grid);
    }, READ_BACK_DELAY_MS);
  }, [readBackNow]);

  /** Reads a pending edit back now, for Save. The rows read, or `null` when none was pending. */
  const flushReadBack = (): SheetRow[] | null => {
    if (readBackTimer.current === null || latestGrid.current === null) return null;
    clearTimeout(readBackTimer.current);
    readBackTimer.current = null;
    return readBackNow(latestGrid.current);
  };

  const doSave = async () => {
    // WS-F: a click that lands before the navigation has unmounted this sheet. Only a background
    // Save sets it, so with the flag off this never returns.
    if (handedOff.current) return;
    // P0.1: the Save's client timeline starts at the click (measurement only, `saveTimeline.ts`).
    addCostSaveTimeline.begin();
    /*
     * The canvas' first spinner text, for a sheet large enough for its checks to be worth a label
     * (`ADDCOST_CHECKING_MIN_ROWS`): shown, painted (one frame), then the checks run under it and
     * "Saving costs..." takes over once the request has left. A smaller sheet skips the frame: its
     * checks take about a millisecond, and the request leaves in the click's own tick (WS-E).
     */
    const checkingShown = showsCheckingPhase(loaded?.loadedRows.length ?? currentRows.length);
    const endChecking = () => { if (checkingShown) setChecking(false); };
    if (checkingShown) {
      setChecking(true);
      await nextPaint();
      if (handedOff.current) { endChecking(); return; }
    }
    /*
     * WS-E checked: these two stay here. React bails out when they are already null (the usual
     * first Save); only a showing banner (a retry) costs a render before the first request, and
     * clearing it after the send could wipe the banner of a Save refused within the same tick.
     */
    setSaveError(null);
    setSaveNotice(null);
    // An edit made within `READ_BACK_DELAY_MS` of the click is read back and validated now: Save
    // always works on the grid as it is, never on the last settled read-back.
    const flushed = flushReadBack();
    const rowsNow = flushed ?? currentRows;
    let errorsNow = errors;
    if (flushed) {
      const t0 = performance.now();
      errorsNow = [...validateSheet(flushed), ...validateCostDescription(latestGrid.current ?? [])];
      validationMs.current = performance.now() - t0;
    }
    if (!canSaveBulkEdit(permissions, errorsNow) || !loaded) {
      addCostSaveTimeline.cancel();
      endChecking();
      return;
    }

    /*
     * Refuse to save at all if a contract the sheet was BUILT from no longer resolves once the
     * grid is read back. To every deletion planner that looks exactly like "the user removed
     * this row", and the contract plus its whole cost history goes. It is never a real user
     * action, so it must fail loudly instead.
     *
     * That refusal, the identity alignment, the diff, the deletion plan and the orphan clean-up
     * (which blanks the months of every (contract, year) that left the sheet, keyed on
     * identity, never on the positional `rowId`) are one pure function, `prepareSheetSave`,
     * with the same steps in the same order as when they were written out here.
     */
    const prepared = prepareSheetSave({
      loadedRows: loaded.loadedRows,
      roundTripped: loaded.roundTripped,
      originalRows,
      currentRows: rowsNow,
      contracts: existingContracts,
      costs: existingCosts,
      currentYear,
      canvasParityDeletion: CANVAS_PARITY_DELETION,
      now: () => performance.now(),
    });
    addCostSaveTimeline.mark("prepared");
    addCostSaveTimeline.measure("prepareMs", prepared.timings.total);
    // One line (plus a collapsed group, D59), so a slow Save can be pinned on the client side or
    // the network side at a glance.
    const readBack = readBackMs.current;
    const validation = validationMs.current;
    const rowCount = rowsNow.length;
    const prepareLog = () => prepareLogReport(prepared.timings, readBack, validation, rowCount);
    if (prepared.kind === "lost") {
      // Nothing is sent, so nothing waits behind the log: it prints now, and no timeline line.
      emitSaveLog(prepareLog);
      addCostSaveTimeline.cancel();
      setSaveError(ROUND_TRIP_FAILED(prepared.lost.map((l) => l.description)));
      endChecking();
      return;
    }
    const { changed, orphanCleanup, deletion } = prepared;
    const contractDeleteIds = deletion.deleteIds;
    // After a failed attempt: re-send the rows it sent, and re-read before planning (F-A, M1).
    const { changedRows, refreshBeforePlan, sentIdentities } = saveRequestRows({
      changed, orphanCleanup, currentRows: rowsNow, sentBefore: sentInFailedAttempts.current,
    });

    /*
     * WS-F (`BACKGROUND_SAVE`, OFF): DIVERGENCE, see `costing/backgroundSave.ts`. The Save is
     * started and the sheet left at once; the hook finishes it (status, lock, unload guard, patch
     * or refetch). Never when the past-cost guard spared something: that Save must stay to say so.
     */
    const background = backgroundSaveApplies({
      enabled: BACKGROUND_SAVE, blockedByPastCosts: deletion.blockedByPastCosts.length,
    });

    // Drop the previous attempt's technical line so it never sits under a newer outcome.
    save.reset();
    try {
      // Started inside an async wrapper, so even a synchronous throw arrives as a rejection and
      // the deferred prepare log below is still scheduled.
      const sending = (async () => save.mutateAsync({
        changedRows,
        existingContracts,
        existingCosts,
        contractDeleteIds,
        idCache: idCache.current,
        refreshBeforePlan,
        // Left out entirely when off, so the call is exactly what it was.
        ...(background ? { background: true } : {}),
      }))();
      // The request is on its way: "Saving costs..." (the mutation's own `isPending`) takes over.
      endChecking();
      if (background) {
        handedOff.current = true;
        // The client timeline now ends on the DEVEX/CAPEX paint, before the Save resolves; the bulk
        // save's own line still times the requests.
        addCostSaveTimeline.awaitPaint();
        back();
      }
      /*
       * WS-E: the prepare line prints one task later, not on the critical path. Everything from
       * `mutateAsync` to the save's first request runs in microtasks (no timer in between), so the
       * request has left when this prints; `console.table` / `groupCollapsed` are slow with DevTools
       * open. Same content; any save line emitted earlier (a plan refused within the same tick)
       * still prints after it (`deferSaveLog`).
       */
      deferSaveLog(prepareLog, (startedAt, ms) => {
        addCostSaveTimeline.mark("prepareLog", startedAt);
        addCostSaveTimeline.measure("prepareLogMs", ms);
      });
      await sending;
      addCostSaveTimeline.mark("returned");
      idCache.current.clear();
      sentInFailedAttempts.current.clear();
      // WS-F: already navigated; the hook has patched the book and cleared the status.
      if (background) return;
      if (deletion.blockedByPastCosts.length > 0) {
        // Saved, but something the user asked to remove was deliberately spared — stay put and
        // say so rather than navigating away from a half-applied intention.
        setSaveNotice(ADDCOST_MSG.pastCostGuard(deletion.blockedByPastCosts.map((c) => c.name)));
        // The save no longer waits for a reload (it navigates away), so staying here reloads now.
        void sheetQuery.refetch();
        addCostSaveTimeline.end("stayed");
        return;
      }
      // Before `navigate`, so the DEVEX/CAPEX screen's first commit already finds it waiting.
      addCostSaveTimeline.awaitPaint();
      back();
    } catch (error) {
      addCostSaveTimeline.mark("returned");
      // The canvas wording, plus what the bulk save says about the failure. The id cache is
      // deliberately NOT cleared here: a retry must reuse the ids this attempt sent. Part of
      // this attempt may have landed, so the retry plans against a fresh read, not the snapshot.
      for (const id of sentIdentities) sentInFailedAttempts.current.add(id);
      const failure = toSaveFailure(error);
      const userText = saveFailureText(failure);
      // CA-15: the sheet's banner while it is mounted; the error toast if the user has left. A
      // background Save (WS-F) has left by definition, even if the unmount has not committed yet.
      reportFailure(userText, background ? undefined : setSaveError);
      // The full chain (phase → chunk → Dataverse fault) for support, readable with ids replaced,
      // then the raw error object in its own collapsed group (D59); the screen shows one line.
      emitSaveLog(() => screenSaveFailureReport(error, failure.kind, userText));
      addCostSaveTimeline.end("failed");
    }
  };

  const categoryName = CATEGORY_LABELS[category] ?? "";
  const title = project ? sheetTitle(project.projectName ?? "", categoryName) : "Add Cost from Table";
  const canSave = canSaveBulkEdit(permissions, errors);
  // D58: no scrim while saving, so the sheet and its edit/leave controls lock instead.
  // WS-F: also while a background Save of this project runs (this sheet was opened meanwhile; it is
  // re-read when that Save settles). Never true with the flag off.
  const locked = sheetLocked({ isPending: save.isPending || backgroundRunning || checking });

  /*
   * The panel is always mounted so the CAPEX screen behind it never flashes; what it holds depends
   * on the state of the sheet. Each non-grid state is the one the full-screen modal used to show.
   */
  let body: ReactNode;
  // Save and Cancel belong to the grid, not to the empty / loading states (the modal drew none of them there either).
  let gridShown = false;
  if (!projectId) {
    body = <EmptyState title="No project selected"
      description="Open this table from a project's DEVEX/CAPEX screen." />;
  } else if (!canOpenBulkEdit(permissions)) {
    body = <EmptyState title="Read-only" description={ADDCOST_MSG.noPermission} />;
  } else if (sheetQuery.error) {
    body = <EmptyState title="Cost data is unavailable"
      description="This category's contracts and costs could not be loaded." />;
  } else if (!sessionLoading && !project) {
    /*
     * The project itself gates the grid: its start/COD dates ARE the sheet's columns. Rendering
     * before it lands would build the grid around the current year and hide every earlier year.
     */
    body = <EmptyState title="Project is unavailable"
      description="This project's dates could not be read, so the cost table's years cannot be established." />;
  } else if (sheetQuery.isLoading || sessionLoading || initialGrid === null) {
    body = <LoadingOverlay mode="inline" label="Loading the cost table…" testId="add-costs-loading" />;
  } else {
    gridShown = true;
    body = (
      <div className="add-cost-table">
        <div className="add-cost-table-toolbar">
          <Button aria-label="Add Row" data-testid="btn_AddRow_SpreadSheet_Costs_ProjectCosts_TableCommandBar_AddDataTable" appearance="transparent" icon={<Add20Regular />} disabled={locked} onClick={() => setAddRowToken((t) => t + 1)}>
            Add Row
          </Button>
          <Button aria-label="Delete Row" data-testid="btn_DeleteRow_SpreadSheet_Costs_ProjectCosts_TableCommandBar_AddDataTable" appearance="transparent" icon={<Delete20Regular />} disabled={locked} onClick={() => setDeleteRowToken((t) => t + 1)}>
            Delete Row
          </Button>
          <Button aria-label="Copy Table" data-testid="btn_CopyData_SpreadSheet_Costs_ProjectCosts_TableCommandBar_AddDataTable_3" appearance="transparent" icon={<Copy20Regular />} disabled={locked} onClick={() => setCopyTableToken((t) => t + 1)}>
            Copy Table
          </Button>
        </div>

        {saveError ? <div className="canvas-error" role="alert">{saveError}</div> : null}
        {saveNotice ? <div className="canvas-error" role="status">{saveNotice}</div> : null}
        {save.error ? (
          <div className="canvas-error" role="alert">
            {[(save.error as Error).message, rootCauseDetail(save.error)].filter(Boolean).join(" Dataverse: ")}
          </div>
        ) : null}
        {errors.length > 0 ? (
          <div className="canvas-error canvas-error-box" role="alert" data-testid="add-costs-validation-errors">
            {/* CA-46: the same box as the warnings below (tinted background, accent bar, icon, heading with the chevron at its right end,
                same spacing), in the error colours (red); the warnings keep theirs (amber). */}
            {/* Bug 15434 (error messages are bold): the heading was a `<strong>` (700). The canvas sets no FontWeight on its validation text
                (`cmp_Information_Button_PCF`, only the unique id in each list row is `<b>`), so it is regular. The text is unchanged. */}
            {/* CA-45: the heading folds the list, on its own (the warnings below fold apart from it). The count stays visible when
                folded, so a blocking error is never out of sight; folding changes nothing about Save. */}
            <button type="button" className="canvas-fold" aria-expanded={errorsOpen} aria-controls="add-costs-errors-list"
              aria-label="Validation errors" data-testid="add-costs-errors-toggle" onClick={() => setErrorsOpen((o) => !o)}>
              <ErrorCircle16Regular aria-hidden="true" />
              <span>{`${errors.length} validation error(s):`}</span>
              <ExpandChevron open={errorsOpen} />
            </button>
            {errorsOpen ? (
              <ul id="add-costs-errors-list" data-testid="add-costs-errors-list">
                {errors.map((e) => <li key={`${e.rowKey}-${e.message}`}>{e.message}</li>)}
              </ul>
            ) : null}
          </div>
        ) : null}
        {warnings.length > 0 ? (
          <div className="canvas-warning" role="status" data-testid="add-costs-cost-paid-by-notices">
            {/* CA-44: a WARNING, not an error: its own style (amber, not the red of the validation errors above) and wording, and it
                is never part of `errors`, so it cannot disable Save. A missing Cost Description, in the list above, is an error. */}
            <button type="button" className="canvas-fold canvas-warning-title" aria-expanded={warningsOpen} aria-controls="add-costs-warnings-list"
              aria-label="Warnings" data-testid="add-costs-warnings-toggle" onClick={() => setWarningsOpen((o) => !o)}>
              <Warning16Regular aria-hidden="true" />
              <span>{`${warnings.length} warning(s) – these do not prevent saving`}</span>
              <ExpandChevron open={warningsOpen} />
            </button>
            {warningsOpen ? (
              <ul id="add-costs-warnings-list" data-testid="add-costs-warnings-list">
                {warnings.map((e) => <li key={`${e.rowKey}-${e.message}`}>{e.message}</li>)}
              </ul>
            ) : null}
          </div>
        ) : null}

        <div className="add-cost-table-grid" data-testid="add-costs-grid" inert={locked}>
          <SpreadSheetComp
            data={initialGrid}
            onDataChange={handleDataChange}
            addRowToken={addRowToken}
            deleteRowToken={deleteRowToken}
            copyTableToken={copyTableToken}
            payerDefaults={payerDefaultsByNumberMap}
          />
        </div>
      </div>
    );
  }

  /*
   * DIVERGENCE: the canvas shows this table as a centred 90 % x 90 % modal over a scrim. Here it is
   * the right-docked panel every other screen uses (product owner, 26 Oct 2026), at ~95 % of the
   * screen so the grid keeps the room the modal gave it. Everything inside is unchanged: same
   * header text, same close and Save / Cancel identities. `dirty` stays false on purpose: the
   * modal's Cancel closed without asking, and so does this.
   *
   * DIVERGENCE (D58, merged from master): replaces `cmp_Costs_PopUpLoading_CostDescriptionAddCostFromTable`
   * (`Visible: =locIsVisiblePopUpSpinner`, `InformationText: =locSpinnerInformationText`) with one
   * non-blocking status line in the footer, same verbatim text; while it shows, `busy` keeps the
   * panel from closing and the sheet is `inert`. Save stays guarded by `saveButtonDisabled`.
   *
   * The texts are this screen's own (`ADDCOST_SPINNER`), not the single-cost panel's "Please wait, saving
   * costs..." (25 Nov 2026): the canvas Save button's "Checking subaccounts validations..." (`Add Costs from
   * Table.pa.yaml` :161) while a LARGE sheet's checks run (`showsCheckingPhase`, see `doSave`), then the
   * canvas timer's save branch's "Saving costs..." (:30) while the writes run. A smaller sheet shows only the
   * second: its checks take about a millisecond and the request leaves in the click's own tick (WS-E), so
   * there is no checking phase to label (27 Nov 2026).
   */
  return (
    <FormPanel centerClose
      open
      title={title}
      width="grid"
      panelClassName="add-cost-table-panel"
      closeTestId="ico_PopUpConfirmation_BodyHeader_2"
      closeLabel="Cancel"
      onDismiss={back}
      // The canvas pop-up's scrim never closed it, and it had no keyboard dismissal either: a click beside the sheet
      // or a stray Escape must not drop unsaved edits (the panel is not `dirty`-guarded). Only ✕ and Cancel close it
      // (D78; Escape added to the keep-open set for bug 15411's sibling report, 27 Nov 2026). Escape still does its
      // grid job: react-spreadsheet leaves a cell's edit mode on it.
      keepOpenOnOutsideClick
      keepOpenOnEscape
      busy={locked}
      footer={!gridShown ? null : (
        <>
          {/* CA-15: a write still running from another screen (or an earlier visit) says so. */}
          <WriteStatus testId="add-costs-write-status" label={costWriteStatusLabel({
            ownLabel: checking ? ADDCOST_SPINNER.checking : save.isPending ? ADDCOST_SPINNER.saving : null,
            ownPending: save.isPending || checking, writeInFlight,
          })} />
          <PanelButtons
            saving={locked}
            onSave={() => { void doSave(); }}
            // Not while the sheet reloads either, nor while a Cost write started elsewhere runs (`saveButtonDisabled`).
            disabled={saveButtonDisabled({
              canSave,
              isPending: save.isPending || writeInFlight,
              isFetching: sheetQuery.isFetching,
            })}
            saveTestId="pcf_Spreadsheet_Costs_ProjectCosts_BodyButtons_Save"
            cancelTestId="pcf_Spreadsheet_Costs_ProjectCosts_BodyButtons_Cancel"
          />
        </>
      )}
    >
      {body}
    </FormPanel>  );
}
