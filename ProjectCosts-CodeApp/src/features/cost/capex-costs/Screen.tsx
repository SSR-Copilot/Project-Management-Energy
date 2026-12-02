/**
 * DEVEX/CAPEX — composition only.
 *
 * Every decision this screen makes lives in `./rules.ts` (and, for the panel's own
 * presentation arithmetic, `./panelRules.ts`); every write in `useCapexWrites`. That split is
 * stage 2.0 of `ProjectDocs/app-docs/06-DEMO-COMPLETION-PLAN.md`, and it exists because the three defects that
 * shipped from this feature were all in logic that sat inline here, where no test could reach
 * it.
 *
 * Layout references for the Add/Edit Costs panel:
 *   `ProjectDocs/Existing Solution/UI Screenshots/Cost App Landing Screen - Devex Capex Screen - Add Cost Panel.png`
 *   `ProjectDocs/Existing Solution/UI Screenshots/Cost App - Edit Contract - Year Cost Inputs.png`
 *
 * Two columns. LEFT is the form, in the canvas' order, with red `*` markers. RIGHT is the year
 * gallery: one 42 px row per year reading `2015  Allocated Cost: 0 EUR` with a chevron at the
 * far right, and — for the ONE year that is open — twelve rows of `January 2020` + a number
 * box. It was `<details>/<summary>` with a floated `⌄` glyph and a two-across month grid,
 * which is what the client saw as "distorted".
 */
import { useMemo, useRef, useState } from "react";
import {
  Button, Checkbox, Dropdown, Input, Option, Switch, makeStyles, mergeClasses, tokens,
} from "@fluentui/react-components";
import {
  AddRegular, ArrowLeftRegular, ArrowRightRegular, InfoRegular, WarningRegular,
} from "@fluentui/react-icons";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Choices,
  ConfirmDialog,
  CostField,
  CostSelect,
  EmptyState,
  FormPanel,
  LoadingOverlay,
  PanelButtons,
  PanelExtraButton,
  WriteStatus,
  useStandardValueClass,
  ExpandChevron, useNotify,
} from "@/components";
import { costLocation } from "@/app/deepLinks";
import { useSession } from "@/app/SessionContext";
import { palette, space } from "@/theme/tokens";
import { parseNumber } from "@/domain/numeric";
import { CLUSTERS, type CostAccount, type CostLine } from "../costing/model";
import {
  useCapexCategories, useCapexComments, useCapexTotals, useCapexWrites, useCostBook,
  useMilestoneDurations, useProjectStates, useStandardAssumptions,
} from "../costing/useCostBook";
import { commentCosts, commentThreads, gridCommentIndicators, referencedCostIds } from "./comments";
import { costLabel, currencyCode } from "../contracts/rules";
import { PcfGrid } from "./PcfGrid";
import { CommentsPanel } from "./CommentsPanel";
import {
  buildStandardOptions, checkStandardContractClick, isPerWtgUnit, standardAssumptionAmount, standardContractRefusal,
} from "./standardContracts";
import {
  clusterPayments as clusterMoneyPayments, clusterRangeEnd, contractTotalToStore, EDITED_FROM_SPREADSHEET_WARNING, individualSaveError, showEditedFromSpreadsheetWarning,
} from "./rules";
import type { GridCallback } from "./pcf/ui/GridRenderer";
import {
  clusterBoundaries, clusterDurations, costAllowedStart, canGoNextYear, canGoPreviousYear,
  clusterBandDates, navigationWindow, panelYears, projectPeriods, synthesiseClusterDates,
} from "./clusters";
import {
  DESCRIPTION_MAX_LENGTH, FREQUENCY_OPTIONS,
  LINK_TO_MILESTONE_LABEL, NO_MILESTONE, PAYER_FILTERS,
  accountsInCategory, allocatedForYear, averagePaymentText, canSaveContract, categoryTabs,
  clusterLinkageChanged, clusterLinkageConfirmation, clustersHavingCost,
  formatSummaryAmount, frequencyLabel, initialCostValue, isSummaryTab, newCostLine, panelTitle,
  linkToMilestoneVisible, milestoneOptions, milestoneRelinkResetNeeded,
  needsClusterLinkageConfirmation,
  paymentsAsPercent, proposedPayments, reconcilePayments, resolveCategory, resolvedPayments,
  clearedMonthKeys, withoutClearedMonths, monthAmountText,
  applyDescriptionChange, describeDescriptionError, paidToggleNeedsConfirmation,
  monthAmountErrors, validateMonthAmount,
  resolvePaidTarget, validateEndMonthYear, validateStartMonthYear, validateTotalCost,
} from "./rules";
import {
  MSG,
  PAID_CONFIRM_BOX_HEIGHT, PAID_CONFIRM_DESCRIPTION, PAID_CONFIRM_TEXT_HEIGHT,
  PAID_CONFIRM_TITLE,
  RECALCULATE_ALLOCATED_COST,
  allocatedCostLabel, capexWriteStatusLabel, PAID_SAVING, PAID_CONFIRMED_SAVING, clusterCheckboxState, confirmButtonWidth,
  defaultSelectedYear, deleteContractDescription,
  LOADING_COST, LOADING_DATA,
  distributionLocked, enabledClusters, gridActionAllowed, isoToMonthYear, monthYearLabel,
  monthYearToIso,
  onStartSelectedYear, previousYearFloor, recalculateEnabled, recalculateVisible, recalculatedPayments,
  savingCostLabel,
} from "./panelRules";
import { costWriteStatusLabel, writeCommandsDisabled } from "@/domain/writeGuard";
import { SMALL_FIXES } from "@/data/smallFixesFlags";
import { useCostWriteInFlight, useWriteFailureReport } from "../costing/useCostWriteFlight";
import { useSavePaintMark } from "../costing/useSavePaintMark";

/**
 * CA-15 — while the screen is mounted a failed CAPEX write is already shown, by the banner built
 * from `writes.*.error`; the reporter is only needed for the toast once the screen is gone.
 */
const SHOWN_BY_WRITE_BANNER = () => undefined;

const MONTH_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/**
 * `makeStyles` in this codebase rejects CSS shorthands (`border`, `background`, mixed-unit
 * `padding`), so every edge is written out longhand.
 */
const useStyles = makeStyles({
  /* ── toolbar ─────────────────────────────────────────────────────────── */
  /** Fluent's `Dropdown` defaults to a 250 px `minWidth`, which blows the toolbar apart. */
  payerFilter: { minWidth: "150px", maxWidth: "180px" },
  yearFilter: { minWidth: "96px", maxWidth: "120px" },

  /* ── the Add/Edit Costs panel ────────────────────────────────────────── */
  panelColumns: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
    // No gap: the canvas body splits the panel in half with the 1 px `Rectangle1_1` divider at the
    // centre (`con_…_PvModuleType_Context_2` `Width`, `X: =Parent.Width/2`), and each half carries its
    // own padding below.
    columnGap: "0",
    rowGap: space.xl,
    // Left as `stretch` on purpose: it is what carries the year column's divider the full
    // height of the panel body, as the reference shows.
    // The one row is the body's remaining height, so each column scrolls inside it (`.capex-canvas-panel
    // .canvas-panel-body` in canvas.css keeps the body itself from scrolling); stacked on a narrow window, the
    // body scrolls instead.
    gridTemplateRows: "minmax(0, 1fr)", flexGrow: 1, minHeight: 0, height: "100%",
    "@media (max-width: 899px)": { gridTemplateColumns: "minmax(0, 1fr)", gridTemplateRows: "none", overflowY: "auto" },
  },
  /**
   * `con_…_PvModuleType_Fields_3`: `PaddingLeft: =10`; each field sits at `gblAppSizes.Position.X` (20) and is
   * `Parent.Width - Self.X*2` wide, so the boxes end well short of the divider. The labels of the radio groups
   * are separate canvas `lbl_…` controls that never take the group's `DisplayMode`, so they stay #242424 when
   * Distribution / Distribution Scheme lock on an existing contract — only the options grey out.
   */
  formColumn: {
    display: "flex", flexDirection: "column", gap: space.l, minWidth: "0",
    paddingLeft: "9px", paddingRight: "37px",
    // Scrolls on its own only when a short window cannot hold the form; the year gallery never drags it along.
    minHeight: 0, overflowY: "auto",
    "& .canvas-radio-group legend > span": { color: "#242424" },
    "@media (max-width: 899px)": { paddingRight: "0", overflowY: "visible" },
  },
  /**
   * `con_Warning_OnEditFromPCF` (`:12426-12500`): `Fill: RGBA(245, 145, 30, 0.5)`, `Height: 80`, 10 px padding, a horizontal
   * layout centred vertically, a 40 x 40 warning image, then the `HtmlViewer` text at 11 pt (14.7 px).
   */
  editedWarning: {
    display: "flex", flexDirection: "row", alignItems: "center", columnGap: "10px",
    minHeight: "80px", boxSizing: "border-box", padding: "10px",
    backgroundColor: "rgba(245, 145, 30, 0.5)", fontSize: "14.7px",
  },
  yearColumn: {
    display: "flex", flexDirection: "column", minWidth: "0",
    borderLeftWidth: "1px", borderLeftStyle: "solid",
    borderLeftColor: tokens.colorNeutralStroke2,
    // `con_…_Fields_4` `PaddingLeft: =10` + `gal_IndividualCost_Items_1` `X: =10` + the year label's `X: =10`.
    paddingLeft: "28px",
    // `gal_IndividualCost_Items_1` is `Height: =Parent.Height-Self.Y` (`:12538-12540`): the gallery fills the column and
    // scrolls inside it, its scrollbar at the column's own right edge. A little right padding keeps the month boxes
    // clear of that bar.
    minHeight: 0, overflowY: "auto", paddingRight: "4px",
    "@media (max-width: 899px)": {
      borderLeftStyle: "none", paddingLeft: "0", paddingRight: "0", paddingTop: space.l, overflowY: "visible",
    },
  },

  /** `Select Cluster` — the five checkboxes under a standard `.canvas-field` label. */
  clusterList: { display: "flex", flexDirection: "column", gap: "0" },
  /** `labelPosition="before"` already lays the row out; this only keeps it flush left. */
  toggle: { alignSelf: "flex-start", marginLeft: "0" },
  /**
   * `tgl_…_ApplyVAT_1` / `tgl_…_Depreciation_1` are both `Width: =200` with the label inside, so the two
   * switches line up in one column whatever the label length (the reference: both at the same x).
   */
  toggleLabel: { width: "128px", boxSizing: "border-box" },
  /**
   * The Depreciation row: its container is `Height: =60` with the toggle at `Y: =(Parent.Height-Self.Height)/2-10`
   * under the 40 px Apply VAT row, i.e. the two switches sit ~38 px apart, not a full field gap.
   */
  toggleTight: { marginTop: "-10px" },
  footerError: {
    display: "flex", alignItems: "center", columnGap: "14px",
    color: "#d20532", fontSize: "12px", lineHeight: "14px",
  },
  footerErrorIcon: { fontSize: "16px", flexShrink: 0 },
  /** The component's text box is narrow and centred, so "Total percentage is below 100%" breaks onto two lines. */
  footerErrorText: { maxWidth: "150px", textAlign: "center" },
  /** The canvas `DisplayMode.Disabled` look (`canvas.css`, `.canvas-field[data-display="disabled"]`). */
  disabledLook: {
    "& .canvas-field > input:disabled": {
      backgroundColor: "#ffffff", borderTopWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px",
      borderLeftWidth: "1px", borderTopStyle: "solid", borderRightStyle: "solid", borderBottomStyle: "solid",
      borderLeftStyle: "solid", borderTopColor: "#e3e3e3", borderRightColor: "#e3e3e3", borderBottomColor: "#e3e3e3",
      borderLeftColor: "#e3e3e3", color: "#a19f9d", WebkitTextFillColor: "#a19f9d",
    },
  },

  /* ── the year gallery ────────────────────────────────────────────────── */
  yearRow: {
    display: "flex", alignItems: "center", gap: "0", width: "100%",
    minHeight: "42px", textAlign: "left", cursor: "pointer", fontFamily: "inherit",
    paddingTop: space.s, paddingBottom: space.s, paddingLeft: "0", paddingRight: space.s,
    backgroundColor: "transparent",
    borderTopStyle: "none", borderRightStyle: "none",
    borderBottomStyle: "none", borderLeftStyle: "none",
    ":hover": { backgroundColor: palette.Grayscale40 },
  },
  /**
   * `lbl_Production_CardHeader_LabelWithDescription_3`: bold, `gblAppSizes.Font.Large` (12 pt), `Width: =45` —
   * a fixed cell, so `Allocated Cost:` (`…_4`, `X: =year.X + year.Width`) starts at the same place on every row.
   */
  yearNumber: {
    fontWeight: tokens.fontWeightBold, fontSize: tokens.fontSizeBase400,
    color: tokens.colorNeutralForeground1, width: "45px", flexShrink: 0,
  },
  /** `…_LabelWithDescription_4`: `gblAppSizes.Font.Medium` = 11 pt (14.7 px). */
  yearAllocated: { fontSize: "14.7px", color: tokens.colorNeutralForeground1 },
  yearChevron: {
    marginLeft: "auto", display: "flex", alignItems: "center",
    color: palette.themePrimary, fontSize: tokens.fontSizeBase500,
  },
  /** The month rows sit ~40 px apart in the canvas (measured 12 Nov 2026): the 30 px Fluent box plus 10 px. */
  monthList: {
    display: "flex", flexDirection: "column", gap: "10px", paddingBottom: space.m,
  },
  monthRow: { display: "flex", alignItems: "flex-start", gap: "0", minHeight: "32px" },
  /**
   * `lbl_Costs_RightPanel_EditCostsInSubaccount_BodyContent_FirstMonth_*`: `Width: =gblAppSizes.Form.Label200Width`
   * (150), `Size: =gblAppSizes.Font.Medium` (11 pt = 14.7 px); the box starts right after it and takes the rest
   * (`Width: =Parent.Width - label.X*2 - label.Width`).
   */
  monthLabel: {
    flexGrow: 0, flexShrink: 0, width: "150px", lineHeight: "32px",
    fontSize: "14.7px", color: tokens.colorNeutralForeground1,
  },
  monthField: {
    display: "flex", flexDirection: "column", gap: space.xxs,
    flexGrow: 1, flexShrink: 1, minWidth: "0",
  },
  monthInput: { width: "100%", minWidth: "0" },
});

/** The accounts of one category tab, memoised on the book's accounts (OPT-25, D160): one array identity per (book, tab). */
function useCategoryAccounts(accounts: readonly CostAccount[] | undefined, category: number): CostAccount[] {
  return useMemo(() => (accounts ? accountsInCategory(accounts, category) : []), [accounts, category]);
}

export default function CapexCostsScreen() {
  const styles = useStyles();
  const notify = useNotify();
  /* `FontColor: themePrimary` + `FontItalic` when the contract is a standard one (rule 20). */
  const standardClass = useStandardValueClass();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  /*
   * The tab strip and the Summary table come from Dataverse, not from a literal — the canvas
   * builds both from `SortByColumns(Filter(colCapexAccountCategoriesNew,
   * Not(Name = "Overleveraging")), "vsb_order")`. `categoryTabs` prepends the Summary tab and
   * falls back to `CATEGORY_LABELS` on an empty list, which is what keeps the navigation from
   * blanking on a transient query failure — see its own doc comment; it is NOT reimplemented here.
   *
   * PARTIAL (D38 §4): this makes the STRIP data-driven, not the whole screen. `loadCostAccounts`
   * (`data/costBook.ts`) still derives `CostAccount.category` with
   * `CATEGORIES.indexOf(level1.name)` and skips a level-1 account whose name is not in that
   * hard-coded list, so a category an admin adds today gets a tab with no accounts behind it.
   * Re-basing that index touches every consumer of `category` at once and is deliberately out of
   * scope here.
   */
  const categoriesQuery = useCapexCategories();
  const tabs = categoryTabs(categoriesQuery.data);
  /** The real categories, Summary removed — index `i` here is category `i`. */
  const categoryNames = tabs.slice(1);
  const category = resolveCategory(search.get("category"), categoryNames.length);

  /*
   * The category is resolved BEFORE the fetch so only the open tab's costs are requested. The
   * Summary tab uses `SUMMARY_CATEGORY` (-1, from `resolveCategory`) rather than `undefined` —
   * no CAPEX account has that category, so it still fetches zero cost lines (the Summary tab
   * reads the far cheaper per-category totals instead), but it stays a real number. `undefined`
   * is reserved for the O&M / Land Lease / Other OPEX screens (`useCostBook()` with no
   * argument), which is how `loadCostBook` knows to also load period rows — passing `undefined`
   * here as well made every CAPEX Summary-tab load run those period queries too and fail
   * whenever they errored, which is what broke the CAPEX tab entirely.
   */
  const scoped = category;
  const { data: book, isLoading, error, save, projectId } = useCostBook(scoped);
  const totals = useCapexTotals(isSummaryTab(category));
  /** CA-15 — the banner while this screen is mounted, the error toast once it has been left. */
  const reportFailure = useWriteFailureReport("DEVEX/CAPEX");
  const writes = useCapexWrites(scoped, {
    onWriteError: (e) => reportFailure(e instanceof Error ? e.message : String(e), SHOWN_BY_WRITE_BANNER),
  });
  // The user's language: the range messages group their numbers the way the canvas does for it.
  const { project, locale } = useSession();
  const isoCurrencyCode = project?.isoCurrencyCode;
  /** `Coalesce(gblRecordSelectedProjectCountry.'ISO Currency Code', "EUR")`, once. */
  const currency = currencyCode(project ?? {});
  /** `locProjectStartClusterNo` — 0 = Greenfield. Gates the five cluster checkboxes. */
  const startClusterNo = project?.startClusterNo ?? 0;

  const busy = writes.setPaid.isPending || writes.saveLine.isPending || writes.deleteLine.isPending;
  /** The Comments panel's whole-commit flag, reported up so the grid cannot reopen it mid-save. */
  const [commentsSaving, setCommentsSaving] = useState(false);
  /** CA-15 — a Cost write of this project still running, from any screen or an earlier visit. */
  const writeInFlight = useCostWriteInFlight(projectId);
  /*
   * The Add Costs from Table route mounts this screen UNDER the sheet. Its Save shows the canvas texts in its own
   * overlay ("Checking subaccounts validations..." / "Saving costs..."); this screen's "a change started on another
   * screen" overlay, a later full-screen portal, covered them (QA, 30 Nov 2026). The commands stay locked by
   * `writeInFlight`; only the overlay text leaves the sheet's write out while the sheet is open.
   */
  const sheetOpen = useLocation().pathname.endsWith("/add-from-table");
  const writeInFlightOutsideSheet = useCostWriteInFlight(projectId, "add-cost-sheet");
  /** D58 decision 2b — every write-starting command is greyed or ignored while this holds. */
  const writesDisabled = writeCommandsDisabled({
    loading: isLoading, writePending: busy || commentsSaving, writeInFlight,
  });
  const writeError = writes.setPaid.error ?? writes.saveLine.error ?? writes.deleteLine.error;

  /*
   * The cluster timeline and the year window come from the project's own milestone columns —
   * `gblClusterDurations` in `OnStart.txt`. They replace the six hard-coded dates and the fixed
   * 2015-2030 stepper. A project with gaps in its milestone chain simply yields fewer clusters
   * and a narrower window rather than dates in year 0.
   */
  const clusters = clusterDurations(project?.milestones);
  const boundaries = clusterBoundaries(project?.milestones);
  // `locProjectStartClusterNo` decides whether the acquisition date or the project start date
  // is preferred (`CapexScreenCode.txt:75-115`) — defaulting it to 0 picks the wrong one for
  // every acquired project.
  const allowedStart = costAllowedStart(project ?? {}, startClusterNo);
  const [pickedYear, setYear] = useState<number | null>(null);
  /** `gblSelectedProjectYear` — the user's pick, else the `App.OnStart` seed. */
  const rawYear = pickedYear ?? onStartSelectedYear(project ?? {}, startClusterNo);
  const window = navigationWindow(project ?? {}, clusters, allowedStart.year, rawYear);
  /*
   * `Coalesce(gblSelectedProjectYear, locCostAllowedStartYear, locNavigationMinYear,
   * Year(Today()))`, clamped — NOT `Year(Today())` on its own, which opened a 2015-2019
   * project on a year it has no periods for. The clamp is what still moves a finished
   * project back into its own window.
   */
  const year = defaultSelectedYear({
    selectedYear: rawYear,
    costAllowedStartYear: allowedStart.year,
    navigationMinYear: window.min,
    navigationMaxYear: window.max,
  });
  /** The ◀ floor, which is allowed to be LATER than the dropdown's first entry. */
  const yearFloor = previousYearFloor({
    costAllowedStartYear: allowedStart.year, navigationMinYear: window.min,
  });
  const [showEmpty, setShowEmpty] = useState(true);
  const [showPlanned, setShowPlanned] = useState(false);
  const [payer, setPayer] = useState<string>(PAYER_FILTERS[0]);
  const [edit, setEdit] = useState<CostLine | null>(null);
  /** `locInitialCostPaidBy` — the payer the panel opened with (Add: the mapping default). */
  const [initialPayer, setInitialPayer] = useState<CostLine["payer"] | null>(null);
  const [costValue, setCostValue] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [commentFor, setCommentFor] = useState<string | null>(null);
  // Every year folds on its own (`ThisItem.IsFolded` per gallery row, `ico_Production_CardHeader_Down_3` /
  // `_Up_3`), so several years can be open at once, as in the canvas.
  const [openYears, setOpenYears] = useState<ReadonlySet<number>>(() => new Set());
  /** What the `MM/YYYY` boxes hold while the user is still typing. */
  const [startText, setStartText] = useState("");
  const [endText, setEndText] = useState("");
  /** The description the panel opened with, so Edit does not flag a contract's own name. */
  const [originalDescription, setOriginalDescription] = useState<string | null>(null);
  /**
   * `locEditSaveButtonEnabled` (D90, CAPEX-101): false when the panel opens, true from the first change of ANY control
   * (their `OnChange` sets it), and part of the Save `DisplayMode` (`Capex Costs Screen.pa.yaml:17548`). So Save stays
   * disabled on a contract that is merely opened. It is not undone by reverting a change, as in the canvas.
   */
  const [touched, setTouched] = useState(false);
  /**
   * `rad_…_DistributionScheme_1.OnChange` rebuilds `colNewEditPanelCost` with every month `Blank()`: the typed months are
   * dropped and each box shows its "0.00" placeholder instead of the opening 0.
   */
  const [monthsBlank, setMonthsBlank] = useState(false);
  /** A standard contract's live duplicate check is in flight: a second click meanwhile is ignored (CAPEX-135, D90). */
  const standardChecking = useRef(false);
  /** The Canvas error strip shown when Save is clicked on an Individual contract whose months do not add up (CAPEX-105, D91). */
  const [contractError, setContractError] = useState<string | null>(null);
  /** The spinner text of the Paid write in flight (CAPEX-055, D91). */
  const [paidLabel, setPaidLabel] = useState<string | null>(null);
  /** Standard options the live lookup found already created: removed from the menu, as the Canvas `RemoveIf` does (CAPEX-135, D91). */
  // Tied to the lines it was learnt from: once the book reloads (a new `lines` array) the list is forgotten, so an option whose
  // contract was deleted meanwhile comes back (retest of CAPEX-135).
  const [staleStandard, setStaleStandard] = useState<{ lines: unknown; keys: ReadonlySet<string> }>({ lines: undefined, keys: new Set() });
  /**
   * What the user TYPED in each month box, keyed `"<year>-<month>"` (D93/D90). A `type="number"` box reports `""` for a
   * letter and the model keeps a number, so a typed "abc" was swallowed and its message ("Value must be a numeric") could
   * never show. The canvas box is a text input (`FirstMonth_*`); the text is kept here and validated as typed.
   */
  const [monthText, setMonthText] = useState<Record<string, string>>({});
  const [paidRequest, setPaidRequest] = useState<
    { lineId: string; year: number; month: number; paid: boolean; costId: string } | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [standardName, setStandardName] = useState<string | null>(null);
  /** `locShowClusterLinkageConfirmation` — Save stopped and asked. */
  const [linkConfirmOpen, setLinkConfirmOpen] = useState(false);
  /**
   * `locSpinnerInformationText` for the save that is in flight.
   *
   * Latched rather than derived, because `persist()` closes the panel BEFORE it awaits the
   * write (see the note there) and `edit` — which decides between "the cost" and "costs" — is
   * null from that moment on.
   */
  const [savingLabel, setSavingLabel] = useState<string | null>(null);

  /*
   * Standard-contract options need the sub-accounts on THIS tab, which need `book` — but hooks
   * cannot run conditionally, so this is computed defensively (empty before `book` loads) and
   * called unconditionally, ahead of the loading/error guards below.
   */
  // OPT-25: memoised, so a panel keystroke hands the grid and the standard-assumption query the SAME array.
  const categoryAccounts = useCategoryAccounts(book?.accounts, category);
  const subaccountIds = useMemo(() => categoryAccounts.filter(a => a.parentId).map(a => a.id), [categoryAccounts]);
  const std = useStandardAssumptions(subaccountIds);
  /** `Project States` — the "Link to Milestone" dropdown's `Items`. Ten rows, session-cached. */
  const projectStates = useProjectStates();
  /** `varMilestoneDurations` — consumed ONLY by the standard-contract path below. */
  const milestoneDurations = useMilestoneDurations(std.countryId, std.technology);

  /*
   * The grid's red dots — `colCapexCommentsInSelectedContracts` + `colCapexCommentsLatest`
   * (`Comments_PCF_CodeSnippets.txt`), loaded once for the whole open category rather than per
   * contract when the panel opens, because `HasComments` is asked of EVERY contract row.
   *
   * The month a payment-date comment belongs to lives on the COST row it links to, not on the
   * comment — so the `{id, contractId, year, month}` projection the indicators need comes
   * straight off the cost book's payments (`Payment.id` IS `vsb_capexcostid`), with no second
   * query. `year` is the year the grid is showing, which is the whole reason a dot appears on
   * one year's March and not another's.
   */
  const contractIds = useMemo(() => (book?.lines ?? []).map(l => l.id), [book]);
  // SCC-16 / T-E06: the dots stay while the next id list (a contract added or deleted, another category) loads. Opt-in: only this
  // caller; the comments panel (one contract) keeps today's no-placeholder behaviour. Rollback: `CAPEX_KEEP_COMMENT_DOTS`.
  const comments = useCapexComments(contractIds, { keepPrevious: SMALL_FIXES.CAPEX_KEEP_COMMENT_DOTS });
  const bookLines = book?.lines;
  const commentFlags = useMemo(() => {
    const threads = commentThreads(comments.data ?? []);
    // OPT-25 (D160): project only the payments a thread links to, not one object per payment.
    return gridCommentIndicators(threads, commentCosts(bookLines, referencedCostIds(threads)), year);
  }, [bookLines, comments.data, year]);

  const chooseCategory = (i: number) => {
    const next = new URLSearchParams(search);
    if (isSummaryTab(i)) next.delete("category"); else next.set("category", String(i));
    setSearch(next, { replace: true });
  };

  /*
   * The tab strip and the toolbar need nothing from `book`, so they are built here, ahead of the
   * loading guard, and shared by the loading render and the loaded one.
   */
  const tabStrip = (
    <div role="tablist" aria-label="CAPEX categories" className="canvas-capex-tabs">
      {tabs.map((label, i) => (
        <button key={label} role="tab" aria-selected={category === i - 1} aria-label={label}
          data-testid={`tab_Costs_ContentAssignableAccountCategories-${i - 1}`}
          onClick={() => chooseCategory(i - 1)}>{label}</button>
      ))}
    </div>
  );

  const toolbar = (
    <div className="canvas-cost-toolbar">
      {/* Opens the bulk cost editor, so it is a write-starting command (D58 decision 2b). */}
      <Button appearance="transparent" icon={<AddRegular />} aria-label="btn_Costs_ProjectCosts_TableCommandBar_AddCostFromTable"
        data-testid="btn_Costs_ProjectCosts_TableCommandBar_AddCostFromTable"
        disabled={writesDisabled} onClick={() => {
        const to = costLocation("/costs/add-from-table", projectId!);
        navigate({ ...to, search: `${to.search}&category=${category}` });
      }}>Add Cost from Table</Button>
      <Switch label="Show Empty Accounts" aria-label="tgl_Costs_ProjectCostbtn_ShowEmptyAccounts"
        data-testid="tgl_Costs_ProjectCostbtn_ShowEmptyAccounts" checked={showEmpty}
        onChange={(_, d) => setShowEmpty(d.checked)} />
      <Switch label="Show Total Planned/Paid" aria-label="tgl_Costs_ProjectCostbtn_ShowPlannedPaid"
        data-testid="tgl_Costs_ProjectCostbtn_ShowPlannedPaid" checked={showPlanned}
        onChange={(_, d) => setShowPlanned(d.checked)} />
      <Dropdown className={styles.payerFilter} aria-label="drp_Costs_ProjectCostbtn_ShowCostPaidBy"
        data-testid="drp_Costs_ProjectCostbtn_ShowCostPaidBy"
        value={payer} selectedOptions={[payer]}
        onOptionSelect={(_, d) => { if (d.optionValue) setPayer(d.optionValue); }}>
        {PAYER_FILTERS.map(v => <Option key={v} value={v}>{v}</Option>)}
      </Dropdown>
      <Button appearance="transparent" icon={<ArrowLeftRegular />} aria-label="btn_Costs_ProjectCostbtn_ShowPreviousYear"
        data-testid="btn_Costs_ProjectCostbtn_ShowPreviousYear"
        disabled={!canGoPreviousYear(year, yearFloor)}
        onClick={() => setYear(Math.max(year - 1, yearFloor))} />
      <Dropdown className={styles.yearFilter} aria-label="drp_Costs_ProjectCostbtn_ShowSelectedYear"
        data-testid="drp_Costs_ProjectCostbtn_ShowSelectedYear"
        value={String(year)} selectedOptions={[String(year)]}
        onOptionSelect={(_, d) => { if (d.optionValue) setYear(Number(d.optionValue)); }}>
        {projectPeriods(window.min, window.max).map(y => (
          <Option key={y} value={String(y)}>{String(y)}</Option>
        ))}
      </Dropdown>
      <Button appearance="transparent" icon={<ArrowRightRegular />} aria-label="btn_Costs_ProjectCostbtn_ShowNextYear"
        data-testid="btn_Costs_ProjectCostbtn_ShowNextYear"
        disabled={!canGoNextYear(year, window.max)} onClick={() => setYear(year + 1)} />
    </div>
  );

  /*
   * DIVERGENCE (D58): the canvas showed `spn_LoadingSpinnerCost` (`Visible:
   * =locIsVisibleLoadingCostSpinner`) with "Please wait, loading cost ..." while the cost book
   * loaded. This app renders the screen chrome — tabs and toolbar, the write commands greyed by
   * `writeCommandsDisabled` — over an EMPTY body until the data arrives, and no spinner.
   *
   * The loading check stays AHEAD of the error check, so a load in progress never reads as
   * "Cost data is unavailable"; a real failure still does (rule 19).
   */
  /*
   * DIVERGENCE (D58): `cmp_Costs_PopUpLoading` (`cmp_PopUp_Loading`, `Visible:
   * =locIsVisiblePopUpSpinner`, `:18045-18056`) was a blocking spinner pop-up over the whole
   * screen. It is replaced by this non-blocking status line, beside the screen's error
   * banners, carrying the SAME `InformationText` — `capexWriteStatusLabel` keeps the
   * overlay's precedence (standard contract → panel save → "costs" → "Saving comments..."). What
   * the scrim used to block is now blocked by `writeCommandsDisabled` / `gridActionAllowed`.
   *
   * Built ahead of the loading guard and rendered by BOTH branches: a write started on one tab
   * can still be running (or have failed) after a switch puts the next tab on its first load.
   */
  const writeFeedback = <>
    {/* CA-15: a write still running from another screen (or an earlier visit) says so. */}
    <WriteStatus testId="capex-write-status" label={costWriteStatusLabel({
      ownLabel: capexWriteStatusLabel({
        pending: busy, standardName, savingLabel, commentsSaving,
        paidLabel: writes.setPaid.isPending ? paidLabel : null,
      }),
      ownPending: busy || commentsSaving,
      writeInFlight: sheetOpen ? writeInFlightOutsideSheet : writeInFlight,
    })} />
    {actionError ? <div className="canvas-error" role="alert">{actionError}</div> : null}
    {writeError ? (
      <div className="canvas-error" role="alert">{(writeError as Error).message}</div>
    ) : null}
  </>;

  /*
   * P0.1 (measurement only): the grid has committed a book. An Add Cost from Table Save waiting for
   * this ends its client timeline on the next paint (`saveTimeline.ts`); otherwise a no-op. After the
   * grid's own layout effects, which build its DOM (`PcfGrid`). Fires on every navigation too,
   * since Add Cost from Table is a right panel over this screen (D62, `useSavePaintMark`).
   */
  const gridShown = !isLoading && Boolean(book) && !error && !isSummaryTab(category);
  useSavePaintMark(gridShown);

  if (isLoading) {
    return <div className="canvas-cost-screen">
      {tabStrip}
      {isSummaryTab(category) ? null : toolbar}
      {/* D60: an inline spinner in the body, so a tab change never shows an empty screen. */}
      <LoadingOverlay mode="inline" label={LOADING_COST} testId="capex-loading" />
      {writeFeedback}
    </div>;
  }
  if (!book || error) {
    return <EmptyState title="Cost data is unavailable"
      description="This project's Cost data could not be loaded." />;
  }

  const update = (patch: Partial<CostLine>) => {
    setTouched(true);
    setContractError(null);
    setEdit(current => current ? { ...current, ...patch } : null);
  };

  /**
   * Any hand-edit of a standard contract clears its flag and strips the reserved word from its
   * description (`CapexScreenCode.txt:11328-11344`, `:11480-11497`). Left set, the contract
   * keeps the blue italic styling and still counts as "already created", so its standard
   * option never comes back.
   */
  const clearStandardFlag = (description: string, wasStandard: boolean) => {
    const next = applyDescriptionChange(description, wasStandard);
    return { description: next.description, standard: next.isStandardContract };
  };

  const open = (accountId: string, line?: CostLine) => {
    setCostValue(initialCostValue(line));
    // A cluster below the project's start cluster is not offered, so it must not be carried
    // either — the canvas serialises a ticked-but-disabled cluster as `false`.
    const next = line
      ? paymentsAsPercent({ ...structuredClone(line), clusters: enabledClusters(line.clusters, startClusterNo) })
      : newCostLine(accountId, crypto.randomUUID(), book.accounts.find(a => a.id === accountId)?.defaultPayer);
    setEdit(next);
    // `locInitialCostPaidBy` (`Capex Costs Screen.pa.yaml:3461`, `:7303`) — set on BOTH Add and
    // Edit: the stored 'Cost Type', else the account's SPV/DevCo mapping default.
    setInitialPayer(next.payer);
    setTouched(false);
    setContractError(null);
    setMonthText({});
    setMonthsBlank(false);
    setStartText(isoToMonthYear(next.startDate));
    setEndText(isoToMonthYear(next.endDate));
    setOriginalDescription(line ? line.description : null);
    setOpenYears(new Set());
    // `locShowClusterLinkageConfirmation: false` on both the Add and the Edit trigger
    // (`CapexScreenCode.txt:7156`, `:7192`) — a dialog dismissed on the last contract must not
    // reappear over the next one.
    setLinkConfirmOpen(false);
  };

  const closePanel = () => { setEdit(null); setOpenYears(new Set()); setLinkConfirmOpen(false); setContractError(null); };

  /*
   * ── the standard-contract cluster timeline ───────────────────────────────────────────────
   *
   * `synthesiseClusterDates` back-computes the milestones an ACQUIRED project never had, from
   * the country's and technology's average durations. It is applied HERE AND NOWHERE ELSE, and
   * that placement is canvas-exact and deliberate:
   *
   *   - `OnStart.txt:849-900` builds `gblClusterDurations` from the project's own milestone
   *     columns with NO synthesis, and everything downstream of it — the grid, the cluster
   *     picker, the year window — reads those raw values;
   *   - the back-computation exists solely inside `btn_Capex_Cost_Add_Standard_Contract_Code`
   *     (`CapexScreenCode.txt:18062` opens the control, `:18138-18356` is the block), feeding
   *     `colStandardCostAllSelectedClusters`.
   *
   * So `clusters` / `boundaries` above stay raw, and a project with milestone gaps really does
   * keep losing clusters from the picker and from the year window. `06-DEMO-COMPLETION-PLAN.md:
   * 97-101` proposes applying the synthesis to those as well; that was considered and DECLINED
   * by the client in favour of canvas parity.
   */
  const standardMilestones = synthesiseClusterDates(project ?? {}, milestoneDurations.data);
  const standardClusters = clusterDurations(standardMilestones);
  const standardBoundaries = clusterBoundaries(standardMilestones);

  // `buildStandardOptions` — country + technology + category + not already created. Existing
  // standard contracts are read from the lines already loaded for this tab.
  const standardOptions = buildStandardOptions({
    assumptions: std.assumptions,
    subaccountIdsInCategory: subaccountIds,
    // `startClusterNo` was hard-coded to 0 here while the real value sat in scope 100 lines
    // above, so assumptions were offered — AND created with money — for clusters the project
    // had already passed (`CapexScreenCode.txt:18289-18300`).
    project: { countryId: std.countryId, technology: std.technology, startClusterNo },
    existingContracts: book.lines
      .filter(l => l.standard)
      .map(l => ({ subaccountId: l.accountId, standardAssumptionId: l.standardAssumptionId })),
    clusters: standardClusters,
  });
  const pcfStandardOptions = standardOptions
    .filter(o => !(staleStandard.lines === book.lines && staleStandard.keys.has(`${o.assumption.subaccountId}|${o.assumption.id}`)))
    .map(o => ({
    id: o.assumption.id, subaccountId: o.assumption.subaccountId, name: o.assumption.description,
  }));

  const addStandardContract = (subaccountId: string, assumptionId: string, wtgCount?: number) => {
    const option = standardOptions.find(o => o.assumption.id === assumptionId);
    const check = checkStandardContractClick({
      subaccountSelected: Boolean(subaccountId),
      alreadyExists: !option,
    });
    // The canvas `Notify(…, Warning)` (`:7371-7393`), as the app's toast rather than a browser alert (D90).
    // "Select a valid sub-account" is a Warning; "already created" is an Information notice (`:7371-7393`).
    if (!check.ok) {
      if (check.message) (subaccountId ? notify.info : notify.warning)(check.message);
      return;
    }
    const { assumption, eligible } = option!;
    // No cluster with usable dates: the canvas refuses here with an Information notice and creates nothing
    // (`:18609-18634`). The menu offers the assumption by start cluster only (`isOfferedByStartCluster`).
    const refusal = standardContractRefusal(eligible);
    if (refusal) { notify.info(refusal); return; }
    // CA-16: the active-WTG count is read lazily (only a category that offers a per-WTG standard contract reads it). A click that
    // beats that read waits for it (one read, or the cache) and then runs again with the count, instead of booking 0.
    if (wtgCount === undefined && isPerWtgUnit(assumption.unit) && !std.activeWtgCountReady) {
      void std.ensureActiveWtgCount().then(
        (count) => addStandardContract(subaccountId, assumptionId, count),
        () => addStandardContract(subaccountId, assumptionId, 0), // the query's failure left 0, as before
      );
      return;
    }
    const amt = standardAssumptionAmount(assumption.unit, assumption.costAmount, {
      totalCapacity: std.totalCapacity, activeWtgCount: wtgCount ?? std.activeWtgCount,
    });
    // The SYNTHESISED boundaries, matching `eligible` — which came from `standardClusters`.
    // Distributing over the raw `boundaries` would skip exactly the clusters the synthesis
    // just made eligible, and the money would silently go nowhere.
    const payments = clusterMoneyPayments(
      amt, eligible.map(c => c.order), assumption.distributionFrequency, standardBoundaries,
    );
    // The Canvas' second guard (`:18758-18795`): the eligible clusters gave no payment at all, so nothing is created and the
    // same Information notice is shown (it created the contract first and removed it again; the end state is the same).
    if (payments.length === 0) { notify.info(standardContractRefusal([]) ?? ""); return; }
    const newLine: CostLine = {
      id: crypto.randomUUID(), accountId: subaccountId, description: assumption.description,
      payer: assumption.costPaidBy === 952850001 ? "DevCo" : "SPV",
      depreciation: assumption.depreciation, vat: assumption.applyVat, standard: true,
      distribution: "equal", equalMode: "cluster", distributionScheme: "absolute",
      startDate: "", endDate: "", frequency: assumption.distributionFrequency,
      clusters: eligible.map(c => c.order), payments: [], comments: [],
      totalCost: amt, standardAssumptionId: assumption.id,
    };
    const create = () => {
      // Two round trips (the contract row, then its months) — the status line names which one.
      setStandardName(assumption.description);
      writes.saveLine.mutate({
        line: newLine, accountId: subaccountId, isNew: true,
        payments: payments.map(p => ({ year: p.year, month: p.month, amount: p.amount })),
      }, { onSettled: () => setStandardName(null) });
    };
    /*
     * The canvas looks the contract up in Dataverse at the moment of the click (`LookUp('CAPEX Project Contracts', …)`,
     * `:7378-7393`), so a contract created meanwhile in another tab or by another user is refused too. The menu above is
     * built from the lines this screen already loaded, which cannot see that (D90, CAPEX-135). A lookup that itself fails
     * does not block the create: the canvas `LookUp` has no failure path either.
     */
    if (standardChecking.current) return;
    standardChecking.current = true;
    void writes.standardExists(subaccountId, assumption.id).then(
      exists => {
        standardChecking.current = false;
        if (exists) {
          // Information, and the option leaves the menu (`RemoveIf(colStandardContractOptionsForPCF, …)`, `:7383-7393`).
          notify.info(checkStandardContractClick({ subaccountSelected: true, alreadyExists: true }).message ?? "");
          setStaleStandard(prev => ({
            lines: book.lines,
            keys: new Set(prev.lines === book.lines ? prev.keys : []).add(`${subaccountId}|${assumption.id}`),
          }));
        } else create();
      },
      () => { standardChecking.current = false; create(); },
    );
  };

  const onAction: GridCallback = (action, id, standardContractId, paid) => {
    /*
     * D58 decision 2b: the vendored grid has no disabled state, and the overlay scrim that used
     * to block it is gone, so a write-starting action that arrives while a write is pending is
     * ignored here instead. Expand/collapse never reaches this callback.
     */
    if (!gridActionAllowed(action, writesDisabled)) return;
    if (action === "Add") open(id);
    if (action === "AddStandardContract" && standardContractId) {
      addStandardContract(id, standardContractId);
    }
    if (action === "Edit") {
      const line = book.lines.find(c => c.id === id);
      if (line) open(line.accountId, line);
    }
    if (action === "Delete") setDeleting(id);
    if (action === "Comment") setCommentFor(id);
    if (action === "SetCostPaidUnpaid" && paid) {
      // Dataverse updates the COST row; the grid only knows the contract row, so the month is
      // resolved back to its payment here. A month with no row is TOLD to the user rather than
      // patched as `costId: undefined`, which silently did nothing.
      const line = book.lines.find(c => c.id === id);
      const target = line
        ? resolvePaidTarget(line.payments, paid.year, paid.month)
        : { error: "No monthly cost row found for selected contract/month/year." };
      if ("error" in target) { setActionError(target.error); return; }
      setActionError(null);
      const request = {
        lineId: id, year: paid.year, month: paid.month, paid: paid.paid, costId: target.costId,
      };
      // Marking a cluster-linked, individually-distributed cost paid also clears the cluster
      // link for the WHOLE contract, so the canvas asks first (`:19833`).
      if (line && paidToggleNeedsConfirmation(line)) setPaidRequest(request);
      else { setPaidLabel(PAID_SAVING); writes.setPaid.mutate(request); }
    }
  };

  const rawProposed = proposedPayments(edit, costValue, boundaries);
  // Individual + percent proposes PERCENTAGES; everything downstream — the year totals, the
  // save, the average — needs MONEY. `resolvedPayments` is the one place that conversion
  // happens, so the panel's month boxes stay showing the raw percent the user typed.
  const proposed = edit ? resolvedPayments(edit, costValue, rawProposed) : [];
  const isEdit = book.lines.some(c => c.id === edit?.id);
  /** The contract the delete confirmation is about — it names both it and its sub-account. */
  const deletingLine = book.lines.find(c => c.id === deleting);

  /* ── inline validation (`lbl_..._ErrorMessage_1`) ───────────────────────── */

  const siblingNames = edit
    ? book.lines.filter(l => l.accountId === edit.accountId && l.id !== edit.id)
      .map(l => l.description)
    : [];
  const descriptionError = edit
    ? describeDescriptionError(edit.description, originalDescription, siblingNames)
    : null;
  /*
   * `totalCostMax` is `gblRecordSelectedProjectCountry.Name = "Poland" ? 2.25bn : 500m`
   * (`CapexScreenCode.txt:10770`), so the ceiling needs the country's NAME, not its id.
   * `loadProject` reads it in the same request it already makes for the ISO currency.
   */
  const countryName = project?.countryName;
  const showsTotalCost = Boolean(edit)
    && (edit?.distribution === "equal" || edit?.distributionScheme === "percent");
  const totalCostCheck = validateTotalCost(costValue, countryName, locale);
  const totalCostError = showsTotalCost && costValue.trim() !== "" && !totalCostCheck.valid
    ? totalCostCheck.message
    : null;
  const showsDates = edit?.distribution === "equal" && edit.equalMode === "dates";
  const startDateError = showsDates
    ? validateStartMonthYear(startText, allowedStart.date)
    : null;
  // The end date is checked against the typed START date, not the allowed start — see the rule.
  const endDateError = showsDates ? validateEndMonthYear(endText, startText) : null;

  /**
   * `lbl_Costs_RightPanel_EditCostsInSubaccount_BodyContent_FirstMonth_ErrorMessage_*` — one
   * per month box, keyed here by `"<year>-<month>"`. Only an Individual distribution has
   * typed months; an Equal one computes them, so there is nothing to reject.
   */
  const monthErrors = edit && edit.distribution === "individual"
    ? monthAmountErrors(edit.payments, edit.distributionScheme, countryName, locale)
    : new Map<string, string>();
  // A month the user has typed in is judged on the TEXT as typed, not on the number it was reduced to.
  if (edit && edit.distribution === "individual") {
    for (const [key, text] of Object.entries(monthText)) {
      const { message } = validateMonthAmount(text, edit.distributionScheme, countryName, locale);
      if (message) monthErrors.set(key, message); else monthErrors.delete(key);
    }
  }

  /*
   * SAVE IS NOT GATED ON `monthErrors`, and that is the canvas' own choice. All twelve
   * references to `lbl_…_FirstMonth_ErrorMessage_*.Visible` are layout arithmetic —
   * `If(…Visible, LabelBeforeHeight+12, LabelBeforeHeightErr)` — and no Save or Recalculate
   * DisplayMode reads them. It has to be that way for Absolute Values: "Recalculate Allocated
   * Cost" exists to `Round(…, 0)` the months you typed, so gating it on "this month is not a
   * whole number" would make the rounding unreachable.
   *
   * The consequence is that a % month above 100 can still be saved. That is a SOURCE DEFECT,
   * REPRODUCED on purpose (D90, product decision "follow the Canvas"): the message shows, Save stays
   * enabled. An earlier build also gated Save on `hasMonthRangeError`; that stricter rule was removed.
   * `hasMonthRangeError` is kept in `rules.ts` as the one place the range test lives, should the
   * product owner later approve the stricter gate (a `…CanvasParity` twin, CONVENTIONS rule 8).
   */
  const valid = canSaveContract(edit, costValue, rawProposed) && touched
    && !descriptionError && !totalCostError && !startDateError && !endDateError;

  /* ── Link to Milestone (`drp_…_Form_Link_to_Cluster`) ───────────────────── */

  /** The row the panel opened on — `locSelectedProjectContract`. */
  const storedLine = book.lines.find(c => c.id === edit?.id);
  /** `Items` minus the "None" the dropdown prepends. */
  const milestones = milestoneOptions(
    projectStates.data ?? [], project?.clusterStateOrder, startClusterNo,
  );
  const selectedMilestone = edit?.linkedClusterName ?? NO_MILESTONE;
  /**
   * The three canvas context variables the Save gate reads. All THREE are derived from the
   * form rather than latched in an `OnChange`: the canvas resets them to `false` every time the
   * panel opens (`CapexScreenCode.txt:7156-7158`, `:7192-7194`) and sets them from exactly these
   * comparisons, so recomputing them is equivalent and cannot go stale.
   */
  const linkageChanged = clusterLinkageChanged(selectedMilestone, storedLine?.linkedClusterName);
  // `locCostPaidByChanged: locInitialCostPaidBy <> Self.Selected.Value` (`:12127`), where
  // `locInitialCostPaidBy` is the coalesced payer the panel opened with — captured in `open()`
  // for Add as well as Edit, so switching the payer on a NEW cost also asks for confirmation.
  const costPaidByChanged = edit !== null && initialPayer !== null && edit.payer !== initialPayer;
  const relinkResetNeeded = edit !== null && milestoneRelinkResetNeeded({
    selectedName: selectedMilestone,
    storedName: storedLine?.linkedClusterName,
    payments: storedLine?.payments ?? [],
  });
  /**
   * `colOtherClusterHavingCost` — against the RAW timeline, as the canvas' `gblClusterDurations`. The handover month
   * between two clusters counts for the next cluster only on an Individual Distribution and for both on an Equal one
   * (`clusterRangeEnd`; the canvas differs per branch).
   */
  const rangeEnd = clusterRangeEnd(edit?.distribution ?? "equal");
  const clustersWithCost = clustersHavingCost(
    clusters, proposed.map(p => ({ year: p.year, month: p.month, cost: p.amount })), rangeEnd,
  );
  const needsLinkConfirmation = edit !== null && needsClusterLinkageConfirmation({
    clusters,
    rows: proposed.map(p => ({ year: p.year, month: p.month, cost: p.amount })),
    selectedClusterOrder: edit.linkedClusterOrder,
    clusterLinkageChanged: linkageChanged,
    costPaidByChanged,
    milestoneRelinkResetNeeded: relinkResetNeeded,
    rangeEnd,
  });
  const linkConfirmation = clusterLinkageConfirmation({
    costPaidByChanged,
    payer: edit?.payer ?? "SPV",
    clusterLinkageChanged: linkageChanged,
    milestoneRelinkResetNeeded: relinkResetNeeded,
    clustersWithCost,
    selectedName: selectedMilestone,
    selectedOrder: edit?.linkedClusterOrder,
  });

  /**
   * The dropdown itself, rendered in whichever branch is live — see `linkToMilestoneVisible`.
   *
   * A STORED LINK MAY NOT BE IN `Items`. The canvas sets `DefaultSelectedItems` to the
   * contract's own `'Linked Cluster'` (`:11237-11243`) independently of the `Items` filter, so a
   * project that has since advanced past the linked cluster shows a selection it can no longer
   * offer. Two live contracts on "Leuvanneva" are exactly that today — linked to Cluster 3 on a
   * project whose Cluster State is Cluster 3, which `Order > 3` excludes. Reproduced: `value` is
   * the stored name whether or not it is among the options, and re-picking it is impossible,
   * which is the canvas' behaviour and not a bug to fix here.
   */
  const linkToMilestoneField = edit && linkToMilestoneVisible(edit) ? (
    <CostSelect label={LINK_TO_MILESTONE_LABEL} required value={selectedMilestone}
      testId="drp_Add_Edit_Cost_Data_RightPanel_Form_Link_to_Cluster"
      ariaLabel="drp_Add_Edit_Cost_Data_RightPanel_Form_Link_to_Cluster"
      options={[NO_MILESTONE, ...milestones.map(m => m.name)]}
      onChange={v => {
        const hit = milestones.find(m => m.name === v);
        update(hit
          ? { linkedClusterId: hit.id, linkedClusterName: hit.name, linkedClusterOrder: hit.order }
          : { linkedClusterId: undefined, linkedClusterName: undefined, linkedClusterOrder: undefined });
      }} />
  ) : null;

  const persist = async () => {
    if (!edit) return;
    /*
     * THE PANEL CLOSES FIRST, THEN THE SPINNER APPEARS.
     *
     * Both save branches of the canvas Save button raise the spinner and dismiss the panel in
     * ONE `UpdateContext` — `{locIsVisiblePopUpSpinner: true, locSpinnerInformationText: …,
     * locIsVisibleRightPanelAddContract: false, …}` (`CapexScreenCode.txt:17413`, the extracted
     * `OnSelect` at lines 717-721 and 1487-1493) — and only then start patching. The relink
     * popup's `OnConfirm` does the same before it re-triggers Save (`:19906-19912`).
     *
     * This used to `await` the write with the panel still mounted and close it afterwards, so
     * the spinner was drawn on top of the panel it was saving. The client's reference is
     * explicit about the order, filename and all: "Panel Closes and Spinner is shown".
     *
     * Since D58 there is no spinner: the panel still closes first, and the same text then
     * shows as the `WriteStatus` line (decision 7a keeps the order).
     */
    setSavingLabel(savingCostLabel(edit.distribution));
    closePanel();
    /*
     * `reconcilePayments` carries the ids of the months the line already had — so a month that
     * had a row updates it and one that did not creates it — AND emits an `amount: null`
     * tombstone for every month the new schedule drops, which `capexWriteSet` turns into a
     * delete. Mapping `proposed` alone made a save purely additive: widening the frequency or
     * shortening the range left the old months behind with their old money.
     */
    /*
     * DIVERGENCE: the canvas recomputes an EQUAL distribution's cost rows only when something
     * that shapes the schedule actually moved — the whole `RemoveIf('CAPEX Costs', …)` + re-Patch
     * block in the Save button's equal branch is wrapped in
     *
     *     If(Or(locChangedByDate, locChangedDistribution, locChangedFrequency,
     *           locClusterChanged, loctotalCostChanged) && !IsBlank(locSelectedProjectContract), …)
     *
     * so editing only the description, the payer or a toggle leaves every month untouched. This
     * app recomputes the schedule and reconciles on EVERY save. The rows that end up in
     * Dataverse are the same — reconciliation is idempotent, and unlike the canvas it does not
     * delete-and-recreate, so paid flags and payment-date comments survive either way — but it
     * does issue update requests the canvas would not. Recorded in D38 §6; no twin, because no
     * number differs.
     */
    /*
     * SOURCE DEFECT (canvas), fixed here: on an ADD of an equal-distribution contract the canvas
     * never stores `Average Payment` or `Linked Cluster`. Its final Patch resolves the contract
     * with `LookUp(colCapexProjectContracts, 'CAPEX Project Contract' =
     * locSelectedCostRow.vsb_capexaccountlistid)`, but on an Add `locSelectedCostRow` is the
     * SUB-ACCOUNT row, so that lookup is blank and the Patch writes nothing. Only a subsequent
     * Edit — where the selected row really is the contract — fills them in.
     *
     * `saveCostLine` (`data/capexWrites.ts`) writes both on create, so a contract added here is
     * complete from the first save. Recorded in D38 §8 and as a canvas bug in `01-BUGS-FOUND.md`;
     * no `…CanvasParity` twin, because reproducing it would mean deliberately omitting a column.
     */
    const stored = storedLine?.payments ?? [];
    try {
      await writes.saveLine.mutateAsync({
        line: { ...edit, totalCost: contractTotalToStore(edit, costValue, proposed) },
        accountId: edit.accountId,
        isNew: !isEdit,
        // A cleared (or unreadable) month box is left out, so its stored row is deleted, as the canvas Save does (D117).
        payments: reconcilePayments(stored, edit.distribution === "individual"
          ? withoutClearedMonths(proposed, clearedMonthKeys(monthText, locale))
          : proposed),
        // The dialog's third bullet is a promise; `saveCostLine` keeps it.
        resetPaidAndPaymentDateComments: relinkResetNeeded,
        // Lets the bulk path skip a month whose amount did not change (D56 §3).
        storedPayments: stored,
        // CA-12: the contract as it was opened, so an Edit sends only the columns that changed.
        ...(storedLine ? { storedLine } : {}),
      });
    } catch {
      // Swallowed on purpose: `writes.saveLine.error` is already rendered as the screen's error
      // banner below, and re-throwing here only produces an unhandled rejection because the
      // Save button calls this as `void commit()`.
    } finally {
      setSavingLabel(null);
    }
  };

  /**
   * Save — which, on the canvas, is not always a save.
   *
   * `If(locValidCostInContract, If(<the three conditions>, show the popup, save))`
   * (`CapexScreenCode.txt:17413` / `:17526`). The popup's `OnConfirm` re-triggers the same Save
   * button with the flags cleared, which is what `persist()` is here.
   */
  const commit = async () => {
    if (!edit || !valid) return;
    // The Canvas checks the months when Save is clicked, and shows its error strip instead of saving (`locShowErrorInContractCost`).
    const refusal = individualSaveError(edit.distribution, edit.distributionScheme, rawProposed);
    if (refusal) { setContractError(refusal); return; }
    if (needsLinkConfirmation) { setLinkConfirmOpen(true); return; }
    await persist();
  };

  /**
   * What the year gallery shows. The canvas gallery is `colNewEditPanelCost`, built when the panel opens; an Equal
   * Distribution is only spread on Save, so the gallery keeps the opening figures — 0 for a new contract, the stored
   * months for an existing one — instead of previewing the split (there is no Recalculate button in that mode).
   */
  const galleryPayments = edit?.distribution === "equal" ? edit.payments : rawProposed;

  /** The year gallery's `Allocated Cost:` figure — percent rows show what was TYPED. */
  const allocatedLabel = (y: number) => allocatedCostLabel(
    edit?.distribution === "equal"
      ? allocatedForYear(galleryPayments, y)
      : edit?.distributionScheme === "percent"
      ? allocatedForYear(rawProposed, y)
      : allocatedForYear(proposed, y),
    edit?.distributionScheme ?? "absolute",
    currency,
  );

  return <div className="canvas-cost-screen">
    {tabStrip}

    {isSummaryTab(category) ? (
      /*
       * `cmp_Costs_PopUpLoading` showed "Please wait, loading data..." over the Summary until
       * `colFinatCostDataOptimized` filled (its `InformationText`, `:18052`). D60 shows the same
       * text as an inline spinner in the table area until the totals land.
       */
      totals.isLoading ? <LoadingOverlay mode="inline" label={LOADING_DATA} testId="capex-summary-loading" /> : (
        <table className="canvas-capex-summary" aria-label="DEVEX/CAPEX Summary"><tbody>
          {categoryNames.map((name, i) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{formatSummaryAmount(totals.data?.find(t => t.category === i)?.total, locale)} {currency}</td>
            </tr>
          ))}
          <tr>
            <td>Total CAPEX</td>
            <td>
              {formatSummaryAmount((totals.data ?? []).reduce((sum, t) => sum + t.total, 0), locale)}
              {" "}{currency}
            </td>
          </tr>
        </tbody></table>
      )
    ) : <>
      {toolbar}
      <PcfGrid key={category} accounts={categoryAccounts}
        lines={book.lines} year={year} showEmpty={showEmpty} showPlanned={showPlanned}
        payer={payer} clusterDates={clusterBandDates(boundaries, window.min)} standardOptions={pcfStandardOptions}
        commentFlags={commentFlags} onAction={onAction}
        // CA-16: the grid greys its write menu items while `gridActionAllowed` would ignore them.
        writeActionsDisabled={writesDisabled} />
    </>}

    <FormPanel centerClose open={!!edit} width="cost" onDismiss={closePanel}
      // Canvas label / radio geometry for this panel only (canvas.css `.capex-canvas-panel`).
      panelClassName="capex-canvas-panel"
      title={panelTitle(isEdit, book.accounts.find(a => a.id === edit?.accountId)?.name ?? "")}
      footer={<PanelButtons onSave={() => { void commit(); }} onCancel={closePanel}
        disabled={!valid || writesDisabled}
        /*
         * `cmp_ShowErrorInContract` (a `cmp_Information_Button_PCF`) sits at the FOOTER's left edge, not over the form:
         * a red info icon and the red `ErrorTitle` text wrapped in a narrow box.
         */
        hint={contractError ? (
          <span className={styles.footerError} role="alert">
            <InfoRegular className={styles.footerErrorIcon} aria-hidden="true" />
            <span className={styles.footerErrorText}>{contractError}</span>
          </span>
        ) : undefined}
        saveTestId="btn_GeneratorData_RightPanel_Form_PvModuleType_Buttons_Save"
        cancelTestId="pcf_btn_GeneratorData_RightPanel_Form_PvModuleType_Buttons_Cancel_2"
        /*
         * `btn_Right_Panel_Add_Contract_Calculate_Allocated_Cost` — the third footer button,
         * between Save and Cancel (`CapexScreenCode.txt:17537-17993`). Present only for an
         * Individual Distribution, because that is the only mode whose months are typed.
         */
        extra={recalculateVisible(edit) ? (
          <PanelExtraButton label={RECALCULATE_ALLOCATED_COST}
            testId="btn_Right_Panel_Add_Contract_Calculate_Allocated_Cost"
            // `locEditSaveButtonEnabled` is the canvas DIRTY flag (set `true` by every field's OnChange), not the Save gate:
            // Recalculate is live once anything is edited, even while Save is still disabled (e.g. no Description).
            disabled={busy || !recalculateEnabled({ line: edit, costValue, saveEnabled: touched })}
            onClick={() => {
              if (!edit) return;
              // The boxes show the rounded figures, not the text that was typed (D93/D90). Text that could not be read
              // as a number ("abc") leaves its box BLANK, as the Canvas does (`Value()` of it is blank), not "0" (CAPEX-085, D91).
              // The model keeps 0 for it, so nothing stored is deleted by typing a letter.
              setMonthText(Object.fromEntries(
                Object.entries(monthText)
                  .filter(([, text]) => parseNumber(text, locale) === undefined)
                  .map(([key]) => [key, ""]),
              ));
              update({ payments: recalculatedPayments(edit.payments, edit.distributionScheme) });
            }} />
        ) : undefined} />}>
      {edit ? <div className={styles.panelColumns}>
        {/* ── left: the form ─────────────────────────────────────────────── */}
        <div className={styles.formColumn}>
          {/* `Visible: Is Edited from PCF? = Yes && Initial Contract Source = Powerapps && a contract is selected` (D90). */}
          {showEditedFromSpreadsheetWarning(storedLine, isEdit) ? (
            <div className={styles.editedWarning} role="status" data-testid="con_Warning_OnEditFromPCF">
              <WarningRegular fontSize={40} aria-hidden="true" data-testid="capex-edited-from-spreadsheet-icon" />
              <span data-testid="html_Warning_OnEditFromPCF">
                <b>{EDITED_FROM_SPREADSHEET_WARNING.label}</b>{EDITED_FROM_SPREADSHEET_WARNING.text}
              </span>
            </div>
          ) : null}
          <CostField label="Description" name="txt_AddContract_RightPanel_Description_1"
            required maxLength={DESCRIPTION_MAX_LENGTH} standard={edit.standard}
            value={edit.description} error={descriptionError ?? undefined}
            onChange={v => update(clearStandardFlag(v, edit.standard))} />
          {/*
            * BOTH radio groups go read-only on an existing contract —
            * `=If(Not(locSelectedCostRow.IsContract), DisplayMode.Edit, DisplayMode.View)` on
            * `rad_…_DistributionType_1` (`:10445`) and `rad_…_DistributionScheme_1` (`:10585`).
            * Nothing else in the panel is gated: `rad_…_DistributionBy_1` carries the same
            * formula COMMENTED OUT followed by a bare `DisplayMode.Edit` (`:10697`), and Link
            * to Milestone / Cost Paid By / Apply VAT / Depreciation set no `DisplayMode` at all.
            */}
          <Choices label="Distribution" name="rad_AddContract_RightPanel_DistributionType_1"
            disabled={distributionLocked(isEdit)}
            value={edit.distribution === "equal" ? "Equal Distribution" : "Individual Distribution"}
            options={["Equal Distribution", "Individual Distribution"]}
            // `rad_…_DistributionType_1.OnChange`: `Reset()` the scheme (back to % Values) and Equal Distribution (back to
            // By Cluster), then rebuild `colNewEditPanelCost` with every month `Blank()` — nothing is carried across.
            onChange={v => {
              setMonthText({});
              setMonthsBlank(true);
              update({
                distribution: v.startsWith("Equal") ? "equal" : "individual",
                distributionScheme: "percent", equalMode: "cluster", payments: [],
              });
            }} />
          {edit.distribution === "individual" ? <>
            {/*
              * `required` because `lbl_…_Fields_Label_Asterisk` next to the Distribution Scheme
              * label is `Visible: =true` (`CapexScreenCode.txt:10545`+), while the ones beside
              * `Distribution` (`:10409`+) and `Cost Paid By` (`:12053`+) are `Visible: =false`.
              * The client's screenshot shows exactly that: a star on Distribution Scheme and
              * Link to Milestone, none on Distribution or Cost Paid By.
              */}
            <Choices label="Distribution Scheme" name="rad_AddContract_RightPanel_DistributionScheme_1"
              required disabled={distributionLocked(isEdit)}
              value={edit.distributionScheme === "percent" ? "% Values" : "Absolute Values"}
              // `Items: =colContractDistributionScheme` = `Choices('Distribution Scheme')` (App OnStart):
              // option-set order, % Values (952850000) first, then Absolute Values (952850001).
              options={["% Values", "Absolute Values"]}
              onChange={v => {
                setMonthText({});
                setMonthsBlank(true);
                update({ distributionScheme: v === "% Values" ? "percent" : "absolute", payments: [] });
              }} />
            {edit.distributionScheme === "percent" ? (
              <CostField label={costLabel("Total Costs", { isoCurrencyCode })}
                name="txt_AddContract_RightPanel_TotalCost_1" required
                value={costValue} type="text" inputMode="numeric" maxLength={512} standard={edit.standard} error={totalCostError ?? undefined}
                onChange={v => { setTouched(true); setContractError(null); setCostValue(v); }} />
            ) : null}
            {/* `con_…_Form_Link_to_Cluster` sits above the Cost Paid By radio (`:11178` vs
              * `:12100`), and an individual distribution has no cluster or date fields between
              * them. */}
            {linkToMilestoneField}
          </> : null}
          {edit.distribution === "equal" ? <>
            <Choices label="Equal Distribution" name="rad_AddContract_RightPanel_DistributionBy_1"
              required standard={edit.standard}
              value={edit.equalMode === "cluster" ? "By Cluster" : "By Start and End Date"}
              options={["By Cluster", "By Start and End Date"]}
              onChange={v => update({ equalMode: v === "By Cluster" ? "cluster" : "dates" })} />
            {/* control-labels-ignore: mutually exclusive with line 745 (same canvas control, the % Values branch) */}
            <CostField label={costLabel("Total Costs", { isoCurrencyCode })}
              name="txt_AddContract_RightPanel_TotalCost_1" required
              value={costValue} type="text" inputMode="numeric" maxLength={512} standard={edit.standard} error={totalCostError ?? undefined}
              onChange={v => { setTouched(true); setContractError(null); setCostValue(v); }} />
            {edit.equalMode === "cluster" ? (
              // `.canvas-field` so the label matches every other field's, star and all.
              <div className="canvas-field">
                <span data-required="true">Select Cluster</span>
                <div className={styles.clusterList}>{CLUSTERS.map((label, i) => {
                  const clusterNo = i + 1;
                  // `Checked = stored && startClusterNo <= N`, `DisplayMode` likewise.
                  const state = clusterCheckboxState(
                    clusterNo, startClusterNo, edit.clusters.includes(clusterNo),
                  );
                  return <Checkbox key={label} checked={state.checked} disabled={!state.enabled}
                    // `AccessibleLabel: ="chk_AddContract_RightPanel_SelectCluster1_1"` (`:11100`, `:11151` ...), verbatim (rule 16, CAPEX-171).
                    aria-label={`chk_AddContract_RightPanel_SelectCluster${clusterNo}_1`} value={String(clusterNo)}
                    data-testid={`chk_AddContract_RightPanel_SelectCluster${clusterNo}_1`}
                    label={<span className={standardClass(edit.standard)}>
                      {`Cluster ${clusterNo}: ${label}`}
                    </span>}
                    onChange={(_, d) => update({
                      ...clearStandardFlag(edit.description, edit.standard),
                      clusters: d.checked
                        ? [...edit.clusters, clusterNo].sort((a, b) => a - b)
                        : edit.clusters.filter(c => c !== clusterNo),
                    })} />;
                })}</div>
              </div>
            ) : <>
              {/* Canvas order: Link to Cluster (`:11178`) THEN the Start/End Date group
                * (`:11345`). `linkToMilestoneVisible` is what makes it absent in By Cluster
                * mode, so rendering it in both branches shows it in exactly one. */}
              {linkToMilestoneField}
              {/*
                * `txt_AddContract_RightPanel_StartDate_1` is a TextInput with an `MM/YYYY`
                * placeholder (`CapexScreenCode.txt:11420-11445`) — there is no day component
                * anywhere in this feature, and a `type="date"` picker invented one.
                */}
              {/*
                * The CAPTIONS are `lbl_…_Fields_Label_17` / `_18`, which read "Start Date
                * Distribution" / "End Date Distribution" — not "Start Date" / "End Date", which
                * is what this app had. `name` stays the canvas CONTROL name, because that is
                * what the canvas puts on `AccessibleLabel` and what the identity gate compares.
                */}
              <CostField label={MSG.startDateLabel} name="txt_AddContract_RightPanel_StartDate_1"
                required placeholder="MM/YYYY" value={startText}
                error={startDateError ?? undefined}
                onChange={v => { setStartText(v); update({ startDate: monthYearToIso(v) }); }} />
              <CostField label={MSG.endDateLabel} name="txt_AddContract_RightPanel_EndDate_1"
                required placeholder="MM/YYYY" value={endText}
                error={endDateError ?? undefined}
                onChange={v => { setEndText(v); update({ endDate: monthYearToIso(v) }); }} />
            </>}
            <CostSelect label="Distribution Frequency" required
              testId="drp_AddContract_RightPanel_PaymentFrequency_1"
              ariaLabel="drp_AddContract_RightPanel_PaymentFrequency_1"
              value={frequencyLabel(edit.frequency)}
              options={FREQUENCY_OPTIONS.map(frequencyLabel)}
              onChange={v => update({ frequency: parseInt(v, 10) })} />
            {/* `txt_AddContract_RightPanel_AverageAmountPerPayment_1` is `DisplayMode.Disabled` (not View): white box, light outline, grey text. */}
            <div className={styles.disabledLook}>
              <CostField label={costLabel("Average Amount per Payment", { isoCurrencyCode })}
                name="txt_AddContract_RightPanel_AverageAmountPerPayment_1"
                value={totalCostError ? "" : averagePaymentText(costValue, proposed.length, locale)} disabled />
            </div>
          </> : null}
          <Choices label="Cost Paid By" name="rad_AddContract_RightPanel_CostPaidBy_1" standard={edit.standard}
            value={edit.payer} options={["DevCo", "SPV"]}
            onChange={v => update({ payer: v as CostLine["payer"] })} />
          {/* Label LEFT of the toggle, as the reference shows. */}
          <Switch className={styles.toggle} labelPosition="before" label={{ children: "Apply VAT", className: mergeClasses(styles.toggleLabel, standardClass(edit.standard)) }}
            aria-label="Apply VAT" data-testid="tgl_AddContract_RightPanel_ApplyVAT_1"
            checked={edit.vat} onChange={(_, d) => update({ vat: d.checked })} />
          <Switch className={mergeClasses(styles.toggle, styles.toggleTight)} labelPosition="before" label={{ children: "Depreciation", className: mergeClasses(styles.toggleLabel, standardClass(edit.standard)) }}
            aria-label="Depreciation" data-testid="tgl_AddContract_RightPanel_Depreciation_1"
            checked={edit.depreciation}
            onChange={(_, d) => update({ depreciation: d.checked })} />
        </div>

        {/* ── right: the year gallery ────────────────────────────────────── */}
        <div className={styles.yearColumn}>
          {panelYears(project ?? {}, allowedStart.year, [
            ...edit.payments.map(p => p.year), ...proposed.map(p => p.year),
          ]).map(y => {
            const expanded = openYears.has(y);
            return <div key={y}>
              {/*
                * The name is given explicitly: the two spans are inline, so the computed
                * accessible name would otherwise run the year straight into the figure
                * ("2015Allocated Cost: 0 EUR").
                */}
              <button type="button" className={styles.yearRow} aria-expanded={expanded}
                aria-label={`${y} ${allocatedLabel(y)}`}
                data-testid={`btn_Production_CardHeader_TransparentButton_3-${y}`}
                onClick={() => setOpenYears(current => {
                  const next = new Set(current);
                  if (next.has(y)) next.delete(y); else next.add(y);
                  return next;
                })}>
                <span className={styles.yearNumber}>{y}</span>
                <span className={styles.yearAllocated}>{allocatedLabel(y)}</span>
                <span className={styles.yearChevron} aria-hidden="true">
                  <ExpandChevron open={expanded} />
                </span>
              </button>
              {expanded ? (
                <div className={styles.monthList}>{MONTH_NUMBERS.map(month => {
                  const label = monthYearLabel(month, y);
                  const stored = galleryPayments.find(p => p.year === y && p.month === month);
                  const monthError = monthErrors.get(`${y}-${month}`);
                  return <div key={month} className={styles.monthRow}>
                    <span className={styles.monthLabel}>{label}</span>
                    <div className={styles.monthField}>
                      <Input className={styles.monthInput} type="text" inputMode="decimal" appearance="filled-lighter"
                        aria-label={label}
                        data-testid={`txt_Costs_RightPanel_EditCostsInSubaccount_BodyContent_FirstMonth_${23 + month}-${y}`}
                        aria-invalid={monthError ? true : undefined}
                        // `DisplayMode.View` for an Equal Distribution: read-only, but drawn in normal dark text, not greyed.
                        readOnly={edit.distribution !== "individual"}
                        // `Value: =ThisItem.MarUI`: a NEW contract's rows start at 0 and an absolute month is `Round(mX, 0)`, so both
                        // show "0"; an existing % month with no cost is Blank(), which shows the "0.00" placeholder.
                        placeholder="0.00"
                        value={monthText[`${y}-${month}`] ?? (stored === undefined
                          ? (monthsBlank || (isEdit && edit.distributionScheme === "percent") ? "" : "0")
                          // The stored month in the user's language ("12,5"), as the box is read (D117).
                          : monthAmountText(stored.amount, locale))}
                        onChange={(_, d) => {
                          setMonthText(t => ({ ...t, [`${y}-${month}`]: d.value }));
                          // What the model holds: the parsed number, 0 for blank or unreadable text (the canvas sums `Value()`).
                          update({
                            payments: [
                              ...edit.payments.filter(p => !(p.year === y && p.month === month)),
                              { year: y, month, amount: parseNumber(d.value, locale) ?? 0, paid: false },
                            ],
                          });
                        }} />
                      {monthError
                        // Bug 15434: `lbl_…_FirstMonth_ErrorMessage_24…35` (the twelve month boxes) are `FontWeight.Semibold` in the canvas;
                        // the other Capex errors (Description, Total Costs, dates) are regular and stay so.
                        ? <span className="canvas-field-error" data-error-weight="semibold" role="alert">{monthError}</span>
                        : null}
                    </div>
                  </div>;
                })}</div>
              ) : null}
            </div>;
          })}
        </div>
      </div> : null}
    </FormPanel>

    <CommentsPanel
      // CA-15 / CA-18: a refused comment write shows on this screen's error banner, and the next
      // commit clears it, so a successful retry does not leave the old error up.
      onSaveError={setActionError}
      onSaveStart={() => setActionError(null)}
      open={!!commentFor}
      contractId={commentFor}
      contractDescription={book.lines.find(c => c.id === commentFor)?.description ?? ""}
      breadcrumb={`${categoryNames[category] ?? ""} / ${book.accounts.find(a => a.id === book.lines.find(c => c.id === commentFor)?.accountId)?.name ?? ""}`}
      payments={book.lines.find(c => c.id === commentFor)?.payments ?? []}
      distribution={book.lines.find(c => c.id === commentFor)?.distribution ?? "equal"}
      onDismiss={() => setCommentFor(null)}
      onSavingChange={setCommentsSaving}
      // The screen's own `capex-write-status` carries "Saving comments..." (it survives a tab switch).
      writeStatus={false}
    />

    {/*
      * `cmp_PopUp_SubaccountCostsDeletion_Confirmation` — `Visible:
      * =locIsVisibleSubaccountCostsDeletionDialog`. All four strings are transcribed in `MSG` /
      * `deleteContractDescription` (`panelRules.ts`); this app had invented every one of them.
      *
      * No `destructive`: the canvas component is a plain `cmp_PopUp_Confirmation` with
      * `IconConfirmButton: ="CheckMark"` and `IconCancelButton: ="Cancel"`, which are
      * `ConfirmDialog`'s own defaults, so Confirm is the themePrimary button with a ✓ rather
      * than a red one. The canvas relied on the wording to convey the risk (D38 §3).
      *
      * The description carries record data, which is fine for a description — `ConfirmDialog`
      * builds its accessible name from `title` alone (`aria-label={title}` on `DialogSurface`),
      * and `title` is a constant. Rule 16's "never bound data" applies to labels, not copy.
      */}
    <ConfirmDialog open={!!deleting} title={MSG.deleteTitle}
      description={deleteContractDescription(
        deletingLine?.description ?? "",
        book.accounts.find(a => a.id === deletingLine?.accountId)?.name ?? "",
      )}
      confirmText={MSG.deleteConfirm} cancelText={MSG.deleteCancel}
      onCancel={() => setDeleting(null)}
      onConfirm={() => {
        if (deletingLine) writes.deleteLine.mutate(deletingLine);
        setDeleting(null);
      }} />

    {/*
      * `cmp_PopUp_Confirmation_For_SetClusterLinkingConfirmationPopup` (`:19853-19980`). Cancel
      * is `locContinueToSavelinkedCluster: false` — the panel simply stays open with the
      * selection the user made, exactly as the canvas leaves it.
      *
      * It is the ONE instance of `cmp_PopUp_Confirmation_New` on this screen, hence the ⓘ block
      * (`variant="info"`), and the one that passes `IconConfirmButton: ="Text"` /
      * `IconCancelButton: ="CheckMark"` (`:19884-19885`) — so Confirm carries no icon and
      * Cancel carries a ✓, which is what the client's screenshot shows.
      */}
    <ConfirmDialog open={linkConfirmOpen} title={linkConfirmation.title}
      description={linkConfirmation.description} confirmText={linkConfirmation.confirmLabel}
      cancelText={linkConfirmation.cancelLabel}
      variant="info" confirmIcon="none" cancelIcon="checkmark"
      confirmWidth={confirmButtonWidth(linkConfirmation.confirmLabel)}
      /*
       * `BoxHeight` / `TextHeight` on this instance are LIVE FORMULAS, not literals — both
       * `Switch` on how many of the three changes the dialog is reporting (`BoxHeight`
       * 1 → 200 · 2 → 250 · 3 → 280, `TextHeight` 1 → 60 · 2 → 120 · 3 → 150). The card grows
       * because the description does: at one message the canvas drops the "following changes"
       * header and the bullet and prints a single tailored sentence, which is why 1 is the
       * shortest arm. `clusterLinkageConfirmation` computes both alongside that text, so the
       * copy and the box it sits in can never disagree.
       */
      boxHeight={linkConfirmation.boxHeight}
      textHeight={linkConfirmation.textHeight}
      onCancel={() => setLinkConfirmOpen(false)}
      onConfirm={() => { setLinkConfirmOpen(false); void persist(); }} />

    {/*
      * `cmp_PopUp_Confirmation_For_SetasPaidUnpaidCostConfirmation` (`:19833-19852`) — the
      * screen's other `cmp_PopUp_Confirmation_New`, with the same `IconConfirmButton: ="Text"` /
      * `IconCancelButton: ="CheckMark"` pair and `WidthConfirmButton: =96`.
      *
      * Its `BoxHeight: =200` and `TextHeight: =75` are LITERALS (`:19868`, `:19878`), where the
      * relink dialog above computes both — this one always shows the same single sentence, so
      * there is no message count to branch on. Both are cited constants in `panelRules.ts`
      * rather than numbers inlined here.
      */}
    <ConfirmDialog open={!!paidRequest} title={PAID_CONFIRM_TITLE}
      description={PAID_CONFIRM_DESCRIPTION} confirmText="Confirm"
      variant="info" confirmIcon="none" cancelIcon="checkmark"
      boxHeight={PAID_CONFIRM_BOX_HEIGHT} textHeight={PAID_CONFIRM_TEXT_HEIGHT}
      onCancel={() => setPaidRequest(null)}
      onConfirm={() => {
        // `OnConfirm` clears the contract's Linked Cluster, THEN marks the month paid (`:19875`, D90).
        if (paidRequest) { setPaidLabel(PAID_CONFIRMED_SAVING); writes.setPaid.mutate({ ...paidRequest, clearLinkedCluster: true }); }
        setPaidRequest(null);
      }} />

    {/* D58: the status line and write banners, shared with the loading branch (`writeFeedback`). */}
    {writeFeedback}
    {save.error ? (
      <p className="canvas-error" role="alert">{(save.error as Error).message}</p>
    ) : null}
  </div>;
}
