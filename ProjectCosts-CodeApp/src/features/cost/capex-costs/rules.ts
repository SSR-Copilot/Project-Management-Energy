/**
 * DEVEX/CAPEX — the screen's rules.
 *
 * Stage 2.0 of `ProjectDocs/app-docs/06-DEMO-COMPLETION-PLAN.md`. All of this was inline in `Screen.tsx`, which
 * is where three shipped defects came from: logic in a component cannot be tested, so nothing
 * caught them. The convention here is the one both references use and the one that worked for
 * Contracts — `rules.ts` pure, `Screen.tsx` composition only.
 *
 * Names follow the skeleton's (`ProjectDocs/skeleton-reference/features/cost/capex-costs/
 * rules.ts`) wherever an equivalent exists, so the two can be diffed.
 */
import {
  inRange, isInteger, isOneDecimalCanvasParity, parseNumber, round,
} from "@/domain/numeric";
import {
  CATEGORIES, total, type CostAccount, type CostLine, type Payment,
} from "../costing/model";
import { DISTRIBUTION_FREQUENCY } from "@/data/dataverseNames";
import { dateOnly } from "@/domain/dates";
import { canvasNumberText, localeInfo, numberFormat } from "@/domain/locale";
import { distributionSchedule, equalDistributionAmounts } from "./distribution";

/* ═══════════════════════════════════════════════════════════════ constants ══ */

/**
 * Field limit, transcribed — not chosen.
 *
 * `ProjectDocs/app-docs/VSBCloud-Harness-Plan.md` §19: "the 512-character description". The comment counter
 * moved to `./comments.ts` (`COMMENT_MAX_LENGTH = 250`) with the rest of the threaded-comment
 * model in stage 2.4 — kept separate from the CONTRACTS panel's own 255-character limit.
 */
export const DESCRIPTION_MAX_LENGTH = 512;

/** `SUMMARY_TAB_NAME` in the skeleton. The tab strip is this plus the five categories. */
export const SUMMARY_TAB_NAME = "DEVEX/CAPEX Summary";

/**
 * The five category labels, re-exported so the screen has one import for its vocabulary.
 *
 * They are also the names the level-1 accounts carry in Dataverse — `loadCostAccounts` matches
 * on them to decide a category — so this list and the chart of accounts have to agree.
 */
export const CATEGORY_LABELS = CATEGORIES;

/** The Summary tab is category `-1`; a real category is an index into `CATEGORIES`. */
export const SUMMARY_CATEGORY = -1;

/**
 * The payment frequencies the Add/Edit Contract right panel offers.
 *
 * `drp_AddContract_RightPanel_PaymentFrequency_1` (`Capex Costs Screen.pa.yaml:11855`) has
 * `Items: =colDistributionFrequency`, and `colDistributionFrequency` is declared in the Cost
 * app's `App.pa.yaml` under `Formulas` (`:161-187`) with FIVE rows — ID 1 → 1 month,
 * 2 → 2 months, 3 → 3 months, 4 → 6 months, 5 → 12 months. So the values are 1, 2, 3, 6, 12.
 *
 * Derived from the one shared definition (`DISTRIBUTION_FREQUENCY` in `data/dataverseNames.ts`,
 * which OPEX and Land Lease also use) rather than re-declared here: this list previously said
 * `[1, 3, 6, 12]`, which made a bi-monthly contract impossible to create and rendered a stored
 * `vsb_distributionfrequency = 2` as a dropdown value absent from its own option list.
 */
export const FREQUENCY_OPTIONS: readonly number[] = DISTRIBUTION_FREQUENCY.map((f) => f.value);

export const PAYER_FILTERS = ["Show All Cost", "DevCo", "SPV"] as const;

/* ══════════════════════════════════════════════════════════════════ tabs ══ */

export const isSummaryTab = (category: number): boolean => category < 0;

/**
 * The tab strip, Summary first.
 *
 * `categories` defaults to the hard-coded `CATEGORIES` and should be passed
 * `loadCapexCategories()` (`data/costBook.ts`) once the screen has it — the canvas builds this
 * strip from `SortByColumns(Filter(colCapexAccountCategoriesNew, Not(Name = "Overleveraging")),
 * "vsb_order")`, i.e. from Dataverse, not from a literal. The two agree on VSBCloud_Dev today;
 * the argument exists so a category added by an admin gets a tab instead of vanishing.
 *
 * An EMPTY list falls back to `CATEGORIES` rather than rendering a strip with only Summary on
 * it: `loadCapexCategories` returns `[]` when the account tree has no "00001" root, and a
 * transient query failure must not blank the navigation.
 */
export const categoryTabs = (
  categories: readonly string[] = CATEGORY_LABELS,
): string[] => [SUMMARY_TAB_NAME, ...(categories.length > 0 ? categories : CATEGORY_LABELS)];

/**
 * The category a URL asks for.
 *
 * Anything absent, non-integer or out of range is the Summary tab rather than an error — a
 * hand-edited or stale deep link must not break the screen. `categoryCount` is how many tabs
 * there actually are; see `categoryTabs` for why it is an argument.
 */
export function resolveCategory(
  raw: string | null,
  categoryCount: number = CATEGORY_LABELS.length,
): number {
  if (raw === null || raw.trim() === "") return SUMMARY_CATEGORY;
  const count = categoryCount > 0 ? categoryCount : CATEGORY_LABELS.length;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n < count ? n : SUMMARY_CATEGORY;
}

/** Blank until the query lands, rather than flashing a `0` that is not a real figure. */
export const formatSummaryAmount = (value: number | undefined, locale?: string): string =>
  value === undefined
    ? ""
    // In the user's language ("1.234.567" in German). Corrected 13 Nov 2026 (D117): always en-GB.
    : canvasNumberText(value, locale, { maximumFractionDigits: 0 });

/* ══════════════════════════════════════════════════════════════ the panel ══ */

/** A brand-new cost line, with the canvas' defaults. */
export function newCostLine(accountId: string, id: string, defaultPayer?: CostLine["payer"]): CostLine {
  return {
    // The sub-account's mapping default, else SPV (D90, CAPEX-064): the canvas Cost Paid By opens on `Coalesce(Cost Type, mapping)`.
  id, accountId, description: "", payer: defaultPayer ?? "SPV",
    depreciation: true, vat: true, standard: false,
    distribution: "equal", equalMode: "cluster", distributionScheme: "absolute",
    // Blank, as the canvas Add trigger sets `locDistributionDatesRecord: Blank()` (`Capex Costs Screen.pa.yaml:19679`),
    // so the two `MM/YYYY` boxes open on their placeholder. They opened on sample dates (04/2025, 07/2027) before
    // (user, 18 Nov 2026).
    startDate: "", endDate: "",
    frequency: 1, clusters: [], payments: [], comments: [],
  };
}

/**
 * What the Total Costs box opens with — `Coalesce('Total Cost', Sum(existing costs), typed)`.
 *
 * The canvas binds the box to `locAllYearsCost = contract.'Total Cost'`
 * (`CapexScreenCode.txt:7212`, control value `:10841`), NOT to the sum of the monthly rows. The
 * two differ whenever the stored total was set independently, and reading the sum alone showed
 * the wrong figure on every edit.
 */
export function totalCostForPercent(
  contractTotal: number | undefined,
  existingSum: number,
  typed: string,
  locale?: string,
): number | undefined {
  if (contractTotal !== undefined && contractTotal !== null) return contractTotal;
  if (existingSum) return existingSum;
  const parsed = parseNumber(typed, locale);
  return parsed === undefined || Number.isNaN(parsed) ? undefined : parsed;
}

/** The string the panel puts in the box — `""` rather than `"undefined"` when there is nothing. */
export const initialCostValue = (line: CostLine | undefined): string => {
  if (!line) return "";
  const value = totalCostForPercent(line.totalCost, total(line.payments), "");
  return value === undefined ? "" : String(value);
};

/* ═══════════════════════════════════════════════════════ proposed payments ══ */

/** `YYYY-MM-DD` → the schedule's year/month pair, or `undefined` for an unusable date. */
function monthOf(iso: string): { year: number; month: number } | undefined {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? undefined
    : { year: d.getFullYear(), month: d.getMonth() + 1 };
}

/**
 * An equal distribution over a date range, in the canvas' arithmetic.
 *
 * `distributionSchedule` + `equalDistributionAmounts` — rounds DOWN to whole currency units with
 * the whole remainder on the final payment. See `distribution.ts`.
 */
export function equalPayments(
  amount: number,
  from: string,
  to: string,
  frequency: number,
): Payment[] {
  const start = monthOf(from);
  const end = monthOf(to);
  if (!start || !end || !Number.isFinite(amount)) return [];
  const schedule = distributionSchedule({
    startYear: start.year, startMonth: start.month,
    endYear: end.year, endMonth: end.month,
    frequency,
  });
  const { amounts } = equalDistributionAmounts(amount, schedule.length);
  return schedule.map((point, i) => ({
    year: point.year, month: point.month, amount: amounts[i] ?? 0, paid: false,
  }));
}

/**
 * An equal distribution across the ticked clusters.
 *
 * The months come from each cluster's window; the money is then split across ALL of them at
 * once, so the remainder lands on the last month overall rather than once per cluster.
 *
 * DUPLICATE MONTHS ARE COLLAPSED FIRST. The canvas builds the same per-cluster slots and then
 * runs them through `Distinct(colCapexCostDataToPatch, ThisRecord)` BEFORE counting them
 * (`CapexScreenCode.txt:1756-1775`) — `locNumPayments` is the DEDUPED count, and it is what
 * both the amounts and the stored Average Payment divide by. This is not merely defensive: a
 * project whose milestone chain repeats a date (two adjacent milestones on the same day) gives
 * two clusters that both schedule the same month, and without the dedupe the money is split one
 * way too many and two rows are written for one month.
 */
export function clusterPayments(
  amount: number,
  clusters: readonly number[],
  frequency: number,
  clusterDates: readonly (string | undefined)[],
): Payment[] {
  const raw = clusters.flatMap((i) => {
    const from = clusterDates[i - 1];
    const boundary = clusterDates[i];
    if (!from || !boundary) return [];
    // A cluster runs up to the day before the next cluster starts. The canvas expresses the
    // same boundary as `DateAdd(nextMilestone, -1, TimeUnit.Months)`; because every boundary
    // is the first of a month, one day back and one month back land in the same month.
    const end = new Date(`${boundary}T12:00:00`);
    end.setDate(end.getDate() - 1);
    const to = dateOnly(end);
    return equalPayments(0, from, to, frequency);
  });
  const seen = new Set<string>();
  const slots = raw.filter((p) => {
    const key = `${p.year}-${p.month}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const { amounts } = equalDistributionAmounts(amount, slots.length);
  return slots.map((p, i) => ({ ...p, amount: amounts[i] ?? 0 }));
}

/**
 * The month boxes of an EXISTING individual / % Values contract, as the canvas opens them: Dataverse stores money
 * (`vsb_cost`), but the panel works in percent, so each stored month becomes `Round(cost / 'Total Cost' * 100, 1)`
 * (`JanUIv` … `DecUIv`: `If(schemeIsPct, If(!IsBlank(mX), Round(mX / locContract.'Total Cost' * 100, 1), Blank()), …)`).
 * Without this the boxes showed the euro amounts ("12016") against a 0-100 rule. Any other line, or a contract
 * with no usable total, is returned unchanged.
 */
export function paymentsAsPercent(line: CostLine): CostLine {
  const total = line.totalCost;
  if (line.distribution !== "individual" || line.distributionScheme !== "percent" || !total) return line;
  return {
    ...line,
    payments: line.payments.map((p) => ({ ...p, amount: Math.round((p.amount / total) * 100 * 10) / 10 })),
  };
}

/**
 * An ABSOLUTE individual distribution's months as the canvas Save stores them: `Round(JanUIv, 0)`, whole currency units
 * (`JanSv`, `Capex Costs Screen.pa.yaml:17574`). A month that is not a finite number is not a row at all (the canvas turns it
 * into `Blank()`). Percent months are never rounded here; `resolvedPayments` converts them to money.
 */
export const roundedAbsoluteMonths = (payments: readonly Payment[]): Payment[] =>
  payments
    .filter((p) => Number.isFinite(p.amount))
    .map((p) => ({ ...p, amount: Math.round(p.amount) }));

/** Everything the panel would write, for the current form state. */
export function proposedPayments(
  line: CostLine | null,
  costValue: string,
  clusterDates: readonly (string | undefined)[],
): Payment[] {
  if (!line) return [];
  if (line.distribution === "individual") return line.payments;
  const amount = Number(costValue) || 0;
  return line.equalMode === "cluster"
    ? clusterPayments(amount, line.clusters, line.frequency, clusterDates)
    : equalPayments(amount, line.startDate, line.endDate, line.frequency);
}

/**
 * What the read-only Average Amount per Payment box SHOWS (D90, CAPEX-083): `Text(Total / n, "########0.0#")`
 * (`Capex Costs Screen.pa.yaml:12084-12087`, `:12136-12139`), i.e. the mean to at most two decimals and at least one
 * (1000 / 12 = 83.33, 1000 / 10 = 100.0), blank without a valid total or without payments. The STORED figure is the
 * rounded-down base (`averagePayment`, `vsb_averagepayment`), which is a different number.
 */
export function averagePaymentText(costValue: string, count: number, locale?: string): string {
  const total = Number(costValue);
  if (costValue.trim() === "" || !Number.isFinite(total) || count <= 0) return "";
  return numberFormat(locale ?? "en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 2, useGrouping: false })
    .format(total / count);
}

/** `RoundDown(total / n, 0)` — the figure the canvas STORES in `vsb_averagepayment` (not what its box shows, see above). */
export function averagePayment(costValue: string, count: number): number | undefined {
  if (count <= 0) return undefined;
  return equalDistributionAmounts(Number(costValue) || 0, count).averagePayment;
}

/** The Allocated Cost figure on a year's accordion header. */
export const allocatedForYear = (payments: readonly Payment[], year: number): number =>
  total(payments.filter((p) => p.year === year));

/* ═══════════════════════════════════════════════════════════════ the gate ══ */

/**
 * Whether Save is enabled.
 *
 * A description is required; the distribution must actually produce months; no month may be
 * negative or unparseable; and an EQUAL distribution additionally needs a total. An individual
 * distribution does not — its money is typed month by month.
 */
export function canSaveContract(
  line: CostLine | null,
  costValue: string,
  proposed: readonly Payment[],
): boolean {
  if (!line) return false;
  // `Not(IsBlank(txt_AddContract_RightPanel_Description_1.Value))` (`:17513`): no `Trim`, so a Description of
  // only spaces counts as filled and Save stays enabled (D90, "follow the Canvas"). It was `.trim()` here.
  if (line.description === "") return false;
  if (line.distribution === "individual") {
    // Individual + % Values needs a non-blank Total Costs (D90, CAPEX-093/100): the canvas Save is
    // `And(Not(IsBlank(txt_AddContract_RightPanel_TotalCost_1.Value)), Not(IsBlank(scheme)))` (`:17517-17522`).
    // Absolute Values has no Total box and stays exempt.
    if (line.distributionScheme === "percent" && costValue.trim() === "") return false;
    // Nothing else about the months gates Save (D91, CAPEX-105): the canvas `locValidCostInContract` (the % sum of 100, or
    // "No cost is allocated.") is evaluated in the Save `OnSelect` (`:17574`), not in its `DisplayMode`, and no month error
    // label is read there either (D90). `individualSaveError` does the click-time check. The earlier code blocked Save here on a
    // sum other than 100, on no months, on a zero total and on a negative month.
    return true;
  }
  // EQUAL: the distribution must produce months, none negative, and a total is needed.
  if (proposed.length === 0) return false;
  if (!proposed.every((p) => Number.isFinite(p.amount) && p.amount >= 0)) return false;  const typed = costValue.trim();
  return typed !== "" && Number.isFinite(Number(typed)) && Number(typed) >= 0;
}

/** The Total Costs box as a number, or `undefined` while it is blank or unreadable. */
function typedTotal(costValue: string): number | undefined {
  if (costValue.trim() === "") return undefined;
  const typed = Number(costValue);
  return Number.isFinite(typed) ? typed : undefined;
}

/**
 * The payments actually written to Dataverse.
 *
 * For an equal distribution, and for an individual/ABSOLUTE one, `proposed` already holds
 * money. For an individual/PERCENT one, `proposed`'s `amount` field holds a PERCENTAGE and has
 * no meaning as money until it is converted against the contract's total.
 *
 * THE TYPED TOTAL WINS. The canvas Save converts every % box with
 * `locTotalCost: Value(txt_AddContract_RightPanel_TotalCost_1.Value)` and
 * `Round(Round(Value(Current.JanUI), 1) * locTotalCost / 100, 0)` (`Capex Costs Screen.pa.yaml:17574`,
 * `:17687`), so a total changed on Edit re-prices every month. The stored total is only the
 * fallback for a blank box (which the Save gate refuses anyway, `canSaveContract`).
 * `totalCostForPercent` stays the rule for what the box OPENS with; it is the wrong order at save
 * time: using it here converted an edited contract's months against the OLD stored total, so a
 * change from 100,000 to 200,000 wrote the new total and left every month unchanged (QA 25 Nov 2026,
 * regression pack DEVEX CAPEX 028–030).
 */
export function resolvedPayments(
  line: CostLine,
  costValue: string,
  proposed: readonly Payment[],
): Payment[] {
  /*
   * DIVERGENCE (D177): the "Recalculate Allocated Cost" button is removed (product owner, 8 Dec 2026). The canvas Save
   * runs that button's pass itself (`JanSv: Round(JanUIv, 0)`, `Capex Costs Screen.pa.yaml:17574`) and writes the `*Save`
   * values, so an ABSOLUTE individual month is saved as a whole number whether or not the button was pressed. This app's
   * Save had no such rounding (only the button did), so the rounding now lives here, in the one place every save, total and
   * check reads `proposed` from. `roundedAbsoluteMonths` is the same `Math.round` the button used.
   */
  if (line.distribution === "individual" && line.distributionScheme === "absolute") return roundedAbsoluteMonths(proposed);
  if (line.distribution !== "individual" || line.distributionScheme !== "percent") return [...proposed];
  const totalForPct = typedTotal(costValue) ?? line.totalCost ?? 0;
  const converted = individualDistribution(
    proposed.map((p) => ({ year: p.year, month: p.month, value: p.amount, costId: p.id })),
    "percent",
    totalForPct,
  );
  return converted.map((r) => ({
    id: r.costId, year: r.year, month: r.month, amount: r.cost ?? 0, paid: false,
  }));
}

/* ══════════════════════════════════════════════════════════════════ labels ══ */

/** `Add Costs - <account>` / `Edit Costs - <account>`. */
export const panelTitle = (isEdit: boolean, accountName: string): string =>
  `${isEdit ? "Edit" : "Add"} Costs - ${accountName}`;

export const frequencyLabel = (months: number): string =>
  `${months} month${months === 1 ? "" : "s"}`;

/** The accounts a category tab shows. */
export const accountsInCategory = (
  accounts: readonly CostAccount[],
  category: number,
): CostAccount[] => accounts.filter((a) => a.category === category);

/**
 * The existing cost-row id for each month of a line, keyed `year-month`.
 *
 * `capexWriteSet` distinguishes "update this row" from "create one" by whether an id is present,
 * so the panel has to carry the ids of the months it started with.
 */
export function paymentIdsByMonth(line: CostLine | undefined): Map<string, string | undefined> {
  return new Map((line?.payments ?? []).map((p) => [`${p.year}-${p.month}`, p.id]));
}

/** One month as `saveCostLine` wants it — `amount: null` is "delete the row that was here". */
export interface PaymentWrite {
  id?: string;
  year: number;
  month: number;
  amount: number | null;
}

/**
 * The full set of month writes for a save: the proposed months, plus a tombstone for every
 * month the contract HAD and no longer has.
 *
 * Without the second half a save is additive only. Re-saving a contract with a wider frequency
 * or a shorter date range left every month the old schedule touched sitting in Dataverse with
 * its old money, so the grid's Total went up rather than changing — the contract's rows were
 * the union of every schedule it had ever had.
 *
 * The canvas has no such problem because it is blunt about it: it deletes the contract's whole
 * cost set and rewrites it (`RemoveIf('CAPEX Costs', Contract = ...)` then `Patch`,
 * `CapexScreenCode.txt:1776-1781`). Reconciling instead of deleting everything is a deliberate
 * divergence — it keeps the `vsb_capexcostid` of a month that survives, and with it the month's
 * paid flag and any payment-date comment hanging off that row, all of which the canvas
 * destroys on every save. The set of rows that ends up in Dataverse is the same either way.
 *
 * A dropped month with no id is simply absent: nothing existed, so nothing is deleted.
 */
export function reconcilePayments(
  existing: readonly Payment[],
  proposed: readonly Payment[],
): PaymentWrite[] {
  const idOf = new Map(existing.map((p) => [`${p.year}-${p.month}`, p.id]));
  const kept = new Set(proposed.map((p) => `${p.year}-${p.month}`));
  const writes: PaymentWrite[] = proposed.map((p) => ({
    id: idOf.get(`${p.year}-${p.month}`),
    year: p.year,
    month: p.month,
    amount: p.amount,
  }));
  for (const p of existing) {
    const key = `${p.year}-${p.month}`;
    if (kept.has(key) || !p.id) continue;
    writes.push({ id: p.id, year: p.year, month: p.month, amount: null });
  }
  return writes;
}

/**
 * The error strip the Canvas shows when Save is clicked on an Individual contract that fails `locValidCostInContract`
 * (`cmp_ShowErrorInContract.ErrorTitle`, `Capex Costs Screen.pa.yaml:19760-19790`), verbatim:
 * % Values: "Total percentage is over 100%" / "Total percentage is below 100%" (`Round(Sum(TotalUI), 1) = 100`);
 * Absolute Values: "No cost is allocated." when the months total 0. `null` = nothing to refuse.
 */
export const INDIVIDUAL_SAVE_ERROR = {
  over: "Total percentage is over 100%",
  below: "Total percentage is below 100%",
  none: "No cost is allocated.",
} as const;

export function individualSaveError(
  distribution: CostLine["distribution"],
  scheme: CostLine["distributionScheme"],
  rawProposed: readonly { amount: number }[],
): string | null {
  if (distribution !== "individual") return null;
  const sum = rawProposed.reduce((a, p) => a + (Number.isFinite(p.amount) ? p.amount : 0), 0);
  if (scheme === "percent") {
    const rounded = Math.round(sum * 10) / 10;
    if (rounded > 100) return INDIVIDUAL_SAVE_ERROR.over;
    if (rounded < 100) return INDIVIDUAL_SAVE_ERROR.below;
    return null;
  }
  // Absolute: the canvas tests `Sum(colNewEditPanelCost, TotalSave) > 0`, the sum of the ROUNDED months (D177), so 0.4 alone is "No cost".
  const roundedSum = rawProposed.reduce((a, p) => a + (Number.isFinite(p.amount) ? Math.round(p.amount) : 0), 0);
  return roundedSum === 0 ? INDIVIDUAL_SAVE_ERROR.none : null;
}

/**
 * The `Total Cost` the contract stores (D90, CAPEX-121): `Coalesce(Value(txt_AddContract_RightPanel_TotalCost_1.Value), locAllYearsCost)`
 * (`Capex Costs Screen.pa.yaml:17574`, `:17687`).
 *
 * A typed total wins; an equal contract without one stores nothing. An INDIVIDUAL / ABSOLUTE VALUES contract always
 * stores the sum of its months: it has no Total Costs box on screen, and the canvas Save first sets
 * `locAllYearsCost: Round(Sum(colNewEditPanelCost, TotalSave), 1)` for exactly that branch, which is also what its
 * hidden box is bound to (`txt_…_TotalCost_1.Value = locAllYearsCost`, `:11008`). The screen keeps the box's text in
 * state whether or not the box is shown, and on Edit that state opens with the STORED total (`initialCostValue`), so
 * treating it as "typed" stored the opening figure over the edited months — 110/111/112 edited to 123/222/321 kept
 * a total of 333 (QA 25 Nov 2026, regression pack DEVEX CAPEX 042).
 */
export function contractTotalToStore(
  line: Pick<CostLine, "distribution" | "distributionScheme">,
  costValue: string,
  proposedMoney: readonly { amount: number }[],
): number | undefined {
  const absolute = line.distribution === "individual" && line.distributionScheme === "absolute";
  if (!absolute) {
    if (costValue.trim() !== "") return typedTotal(costValue);
    if (line.distribution !== "individual") return undefined;
  }
  const sum = proposedMoney.reduce((a, p) => a + (Number.isFinite(p.amount) ? p.amount : 0), 0);
  return Math.round(sum * 10) / 10;
}

/**
 * `html_Warning_OnEditFromPCF.HtmlText` (`Capex Costs Screen.pa.yaml:12492`), verbatim: a bold "Warning:" and the sentence.
 * (`txt_Warning_OnEditFromPCF.Text` carries the same sentence but is `Visible: =false`.)
 */
export const EDITED_FROM_SPREADSHEET_WARNING = {
  label: "Warning:",
  text: " Distribution scheme changed to absolute values due to edits in the spreadsheet component.",
} as const;

/**
 * `con_Warning_OnEditFromPCF.Visible` (`:12444-12451`): the stored contract was edited from the spreadsheet and came from
 * Powerapps, and the panel is on a stored contract (`Not(IsBlank(locSelectedProjectContract))`, i.e. an Edit, not an Add).
 */
export function showEditedFromSpreadsheetWarning(
  stored: Pick<CostLine, "editedFromSpreadsheet"> | undefined, isEdit: boolean,
): boolean {
  return isEdit && stored?.editedFromSpreadsheet === true;
}

/**
 * The payer the grid shows (`CostPaidBy` and the `[…]` sub-label): the contract's own Cost Type, blank when it is
 * blank (D90, `Capex Costs Screen.pa.yaml:1220-1235`). A line with no `costTypePayer` (not read from Dataverse)
 * shows its `payer`.
 */
export function gridPayer(line: Pick<CostLine, "payer" | "costTypePayer">): string {
  return line.costTypePayer === undefined ? line.payer : line.costTypePayer ?? "";
}

/* ═══════════════════════════════════════════════════════ panel validation ══ */

/** `totalCostMax` — Poland's ceiling is 2.25bn; everywhere else 500m. */
export function totalCostMax(countryName: string | null | undefined): number {
  return countryName === "Poland" ? 2_250_000_000 : 500_000_000;
}

/**
 * `lbl_AddContract_RightPanel_TotalCost_ErrorMessage_1`:
 *
 *   If(Country.Name = "Poland",
 *      $"Value must be between 0 and {If(Lower(…Language()…) = "en", "2,250,000,000",
 *                                                                   "2.250.000.000")}",
 *      $"Value must be between 0 and {If(… = "en", "500,000,000", "500.000.000")}")
 *
 * Three things this had wrong, all visible in the message itself: the lower bound reads **0**,
 * not 1; there is **no full stop** at the end; and the thousands separator follows the app
 * LANGUAGE — `en` gets commas, every other language gets dots — which `Intl` reproduces with the
 * `en-GB`/`de-DE` pair the canvas is choosing between.
 *
 * The accepted RANGE is left alone: the canvas Save gate rejects 0 elsewhere, so only the
 * sentence changes here.
 */
export function validateTotalCost(
  value: string,
  countryName: string | null | undefined,
  locale?: string,
): { valid: boolean; message: string | null } {
  const max = totalCostMax(countryName);
  const ok = isInteger(value, locale) && inRange(value, 1, max, locale);
  const grouped = numberFormat(
    (locale ?? "en-GB").toLowerCase().startsWith("en") ? "en-GB" : "de-DE",
  ).format(max);
  return { valid: ok, message: ok ? null : `Value must be between 0 and ${grouped}` };
}

/**
 * `lbl_Costs_RightPanel_EditCostsInSubaccount_BodyContent_FirstMonth_ErrorMessage_*` — the
 * message under each month box in the Edit panel's right-hand gallery. One control per month,
 * all twelve carrying the same formula, which branches on the distribution SCHEME:
 *
 *   Absolute Values   Not(IsInteger(v))                    → "Value must be a numeric"
 *                     Not(InRange(v, 0, <max>))            → "Value must be between 0 and
 *                                                            {max}."
 *                     where <max> is `If(Country.Name = "Poland", 2250000000, 500000000)`
 *
 *   % Values          Not(IsOneDecimal(v))                 → "Value must be numeric upto one
 *                                                            decimal"
 *                     Not(InRange(v, 0, 100))              → "Value must be between 0 and 100."
 *
 * Both range sentences END IN A FULL STOP here, unlike `validateTotalCost` above, whose canvas
 * text does not — they are different controls and the punctuation genuinely differs.
 *
 * A blank month is not an error: the canvas gates every branch on `Not(IsBlank(...))`, and an
 * empty box simply means no cost in that month.
 */
export function validateMonthAmount(
  value: string,
  scheme: CostLine["distributionScheme"],
  countryName: string | null | undefined,
  locale?: string,
): { valid: boolean; message: string | null; kind: "ok" | "format" | "range" } {
  if (value.trim() === "") return { valid: true, message: null, kind: "ok" };

  if (scheme === "percent") {
    if (!isOneDecimalCanvasParity(value, locale)) {
      return { valid: false, message: "Value must be numeric upto one decimal", kind: "format" };
    }
    if (!inRange(value, 0, 100, locale)) {
      return { valid: false, message: "Value must be between 0 and 100.", kind: "range" };
    }
    return { valid: true, message: null, kind: "ok" };
  }

  if (!isInteger(value, locale)) {
    return { valid: false, message: "Value must be a numeric", kind: "format" };
  }
  const max = totalCostMax(countryName);
  if (!inRange(value, 0, max, locale)) {
    // The raw number, NO thousands separator (D90, CAPEX-102): the canvas interpolates
    // `{If(Country.Name="Poland",2250000000,500000000)}` (`Capex Costs Screen.pa.yaml:13364-13368`). The Total Costs
    // message, a different control, does group it (`validateTotalCost`).
    return { valid: false, message: `Value must be between 0 and ${max}.`, kind: "range" };
  }
  return { valid: true, message: null, kind: "ok" };
}

/** Every month box that currently reads as invalid, keyed `"<year>-<month>"`. */
/**
 * A stored month amount as its box shows it: the user's decimal separator. The checks re-read `String(12.5)` = "12.5"
 * with a German locale and flagged every decimal % as "Value must be numeric upto one decimal" (6 Nov 2026).
 */
export const monthAmountText = (amount: number, locale?: string): string => {
  const sep = localeInfo(locale).decimalSeparator;
  const en = String(amount);
  return sep === "." ? en : en.replace(".", sep);
};

/**
 * The month boxes the user cleared, or filled with text that is not a number (D117). The canvas reads such a box as
 * `Blank()` (`JanUIv: If(IsBlank(box) || !IsNumeric(box), Blank(), Value(box))`, Capex Costs Screen.pa.yaml:12785), and
 * its Save then DELETES that month's stored row (`capexWriteSet`: no cost with an id is a delete; without one, nothing).
 * The panel's model keeps 0 for them, so its sums and checks match the canvas `Sum(Value())`; only the Save leaves them
 * out. Before, a cleared month was saved as a 0-cost row (the D96 leftover).
 */
export function clearedMonthKeys(monthText: Readonly<Record<string, string>>, locale?: string): Set<string> {
  const keys = new Set<string>();
  for (const [key, text] of Object.entries(monthText)) {
    const n = text.trim() === "" ? null : parseNumber(text, locale);
    if (n === null || n === undefined || Number.isNaN(n)) keys.add(key);
  }
  return keys;
}

/** The schedule the Save reconciles, without the cleared months, so `reconcilePayments` deletes their stored rows. */
export const withoutClearedMonths = (payments: readonly Payment[], cleared: ReadonlySet<string>): Payment[] =>
  payments.filter((p) => !cleared.has(`${p.year}-${p.month}`));

export function monthAmountErrors(
  payments: readonly { year: number; month: number; amount: number }[],
  scheme: CostLine["distributionScheme"],
  countryName: string | null | undefined,
  locale?: string,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of payments) {
    const { message } = validateMonthAmount(monthAmountText(p.amount, locale), scheme, countryName, locale);
    if (message) out.set(`${p.year}-${p.month}`, message);
  }
  return out;
}

/**
 * Whether any month is out of RANGE — the subset of `monthAmountErrors` that Save blocks on.
 *
 * A format error (a decimal where the scheme wants a whole number, two decimals where it
 * wants one) is NOT a Save blocker: Save itself does `Round(…, 0)` (D177) and so fixes
 * those, and refusing to Save would also make the rounding unreachable. A
 * figure past the ceiling, or a percentage over 100, is a different matter — rounding cannot
 * rescue it and the canvas' own gate lets it through, which is a source defect rather than a
 * design.
 */
export function hasMonthRangeError(
  payments: readonly { year: number; month: number; amount: number }[],
  scheme: CostLine["distributionScheme"],
  countryName: string | null | undefined,
  locale?: string,
): boolean {
  return payments.some(
    (p) => validateMonthAmount(monthAmountText(p.amount, locale), scheme, countryName, locale).kind === "range",
  );
}

const MM_YYYY = /^(0[1-9]|1[0-2])\/[0-9]{4}$/;
const mmYYYY = (month: number, year: number) => `${String(month).padStart(2, "0")}/${year}`;

/**
 * `lbl_AddContract_RightPanel_StartDate_ErrorMessage_1`.
 *
 * A blank value is valid — blankness is handled by the Save gate, not here. Anything not in
 * `MM/YYYY` fails the format check before the "must be on or after" check even runs.
 *
 *   If(Not(IsMatch(…, "^(0[1-9]|1[0-2])/[0-9]{4}$")), "Date must be in MM/YYYY format",
 *      If(varEnteredDate < locCostAllowedStartDate,
 *         "Start Date must be in or after " & Text(locCostAllowedStartDate, "mm/yyyy")))
 *
 * (`CapexScreenCode.txt:11413-11444`; the older `Start Date must take place after the milestone
 * Project Start` version directly above it is commented out in the source and never renders.)
 */
export function validateStartMonthYear(value: string, allowedStart: Date): string | null {
  if (!value.trim()) return null;
  if (!MM_YYYY.test(value)) return "Date must be in MM/YYYY format";
  const parts = value.split("/").map(Number);
  const entered = new Date(parts[1] as number, (parts[0] as number) - 1, 1);
  if (entered < allowedStart) {
    return `Start Date must be in or after ${
      mmYYYY(allowedStart.getMonth() + 1, allowedStart.getFullYear())}`;
  }
  return null;
}

/**
 * `lbl_AddContract_RightPanel_EndDate_ErrorMessage_1` — a DIFFERENT rule from the start date's,
 * not the same one re-pointed:
 *
 *   If(Not(IsMatch(End, MM/YYYY)), "Date must be in MM/YYYY format",
 *      IsMatch(End, …) && IsMatch(Start, …) && DateValue("01/" & Start) >= DateValue("01/" & End),
 *      "End Date must take place after Start Date")
 *
 * The end date is compared against the START DATE the user typed, never against
 * `locCostAllowedStartDate` — and the comparison is `>=`, so an end date in the SAME month as
 * the start is an error too. This used to reuse the start date's "must be in or after {month}"
 * check and message, which accepted `03/2026 → 03/2026` and rejected nothing the canvas rejects.
 */
export function validateEndMonthYear(value: string, startValue: string): string | null {
  if (!value.trim()) return null;
  if (!MM_YYYY.test(value)) return "Date must be in MM/YYYY format";
  if (!MM_YYYY.test(startValue.trim())) return null;
  const end = value.split("/").map(Number);
  const start = startValue.trim().split("/").map(Number);
  const endDate = new Date(end[1] as number, (end[0] as number) - 1, 1);
  const startDate = new Date(start[1] as number, (start[0] as number) - 1, 1);
  return startDate >= endDate ? "End Date must take place after Start Date" : null;
}

/**
 * `lbl_GeneratorData_..._ErrorMessage_2` — the description field's duplicate/reserved-word
 * guard. Unchanged from its own original value never re-triggers, so opening Edit on a
 * standard contract does not immediately flag its own name.
 */
export function describeDescriptionError(
  value: string,
  originalDescription: string | null,
  existingNames: readonly string[],
): string | null {
  if (!value.trim()) return null;
  if (value === originalDescription) return null;
  if (value.toLowerCase().includes("standard")) {
    return 'The term "Standard" is applicable only for system-prefilled contracts.';
  }
  const needle = value.trim().toLowerCase();
  const clash = existingNames.some((n) => n.trim().toLowerCase() === needle);
  return clash ? "There cannot be two contracts with the same name under the same sub-account" : null;
}

/**
 * `Substitute(txt_..._Description_1.Value, "Standard", "")` — editing a standard contract's
 * description clears the standard flag and strips every occurrence of the word.
 */
export function applyDescriptionChange(
  value: string,
  wasStandard: boolean,
): { description: string; isStandardContract: boolean } {
  if (!wasStandard) return { description: value, isStandardContract: false };
  return { description: value.replace(/Standard/g, "").trim(), isStandardContract: false };
}

/* ═══════════════════════════════════════════════════ cluster JSON columns ══ */

/**
 * The panel's five cluster checkboxes.
 *
 * FIVE, not six. `clusterDurations` yields six clusters (the sixth is COD -> End Date) but the
 * canvas panel only ever offers `chk_AddContract_RightPanel_SelectCluster1_1` … `…Cluster5_1`
 * (`CapexScreenCode.txt:10930+`), and both JSON columns carry exactly `Cluster1`..`Cluster5`.
 * Verified against VSBCloud_Dev: every populated `vsb_byclusterjson` has five keys.
 */
export const PANEL_CLUSTER_COUNT = 5;

/**
 * `vsb_byclusterjson` — which clusters are ticked.
 *
 * The canvas writes `JSON([{Cluster1: ..., Cluster5: ...}])` — an ARRAY holding ONE record, not
 * a bare object — and reads it back with `First(ParseJSON(...))` (`CapexScreenCode.txt:1544`
 * writes, `:19542` reads). Live rows in VSBCloud_Dev confirm it:
 *
 *     [{"Cluster1":false,"Cluster2":true,"Cluster3":false,"Cluster4":true,"Cluster5":false}]
 *
 * Writing a bare object here would still round-trip through OUR parser but would break the
 * canvas app reading the same row, so the wrapper is not cosmetic.
 *
 * Every cluster is written explicitly, including the unticked ones as `false`. The canvas is
 * emphatic about that — `Checked && DisplayMode = DisplayMode.Edit`, so a cluster that is
 * ticked but DISABLED (below the project's start cluster) serialises as `false`.
 */
export function byClusterJson(clusters: readonly number[]): string {
  const record: Record<string, boolean> = {};
  for (let i = 1; i <= PANEL_CLUSTER_COUNT; i += 1) record[`Cluster${i}`] = clusters.includes(i);
  return JSON.stringify([record]);
}

/**
 * The inverse of `byClusterJson` — `Boolean(locClusters.ClusterN)` for each of the five.
 *
 * Accepts the canvas' array wrapper and a bare object alike, so a row written by an earlier
 * build still reads. Only a literal `true` counts: the column always lists all five keys, so
 * "the key is present" says nothing at all about whether the cluster was ticked.
 *
 * A malformed value yields no clusters rather than throwing — a contract whose JSON cannot be
 * parsed must still render with its money intact.
 */
export function parseByClusterJson(json: string | undefined | null): number[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    const record = (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown>;
    if (!record || typeof record !== "object") return [];
    return Object.entries(record)
      .filter(([k, v]) => /^Cluster\d+$/.test(k) && v === true)
      .map(([k]) => Number(k.replace("Cluster", "")))
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

/* ═════════════════════════════════════════════════ start/end JSON column ══ */

/** `YYYY-MM-DD` (what the panel's date inputs hold) -> `MM/YYYY` (what the column stores). */
function isoToMonthYear(iso: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(iso.trim());
  return m ? `${m[2]}/${m[1]}` : "";
}

/**
 * `vsb_bystartenddatejson` — the By Start and End Date pair.
 *
 * Same array-of-one-record shape as `byClusterJson`, and the two dates are `MM/YYYY` STRINGS,
 * not ISO dates and not Dataverse dates. `CapexScreenCode.txt:1555` writes the raw values of
 * `txt_AddContract_RightPanel_StartDate_1` / `…EndDate_1`, whose `Placeholder` is `"MM/YYYY"`,
 * and the save then splits them back apart on `"/"` to get the month and year
 * (`:1702-1717`). Live rows agree: `[{"EndDate":"06/2026","StartDate":"12/2017"}]`.
 *
 * The skeleton's `parseStartEndJson` expects `{StartMonth, StartYear, EndMonth, EndYear}`
 * instead. That shape exists nowhere in the canvas or in the dev org, so it is not followed.
 *
 * An unset pair writes `""` for both, exactly as the canvas does when the boxes are empty —
 * that is the value the "By Cluster / By Start and End Date" radio tests for on reopen.
 */
export function startEndJson(startDate: string, endDate: string): string {
  // `EndDate` BEFORE `StartDate` (D90): a Power Fx record serialises its fields alphabetically, so the canvas rows
  // read `[{"EndDate":"06/2026","StartDate":"12/2017"}]` (above). The stored text is now identical, not just equal as data.
  return JSON.stringify([{
    EndDate: isoToMonthYear(endDate),
    StartDate: isoToMonthYear(startDate),
  }]);
}

/**
 * The inverse of `startEndJson`, as the `YYYY-MM-01` the panel's date inputs want.
 *
 * Reads the canvas' `MM/YYYY` first and falls back to a full ISO date, so a row written by an
 * earlier build (which stored ISO) still opens. The day is always the 1st: the column carries
 * no day, and every consumer — `distributionSchedule`, the grid — works in whole months.
 */
export function parseStartEndJson(
  json: string | undefined | null,
): { startDate: string; endDate: string } {
  const empty = { startDate: "", endDate: "" };
  if (!json) return empty;
  let record: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(json);
    record = (Array.isArray(parsed) ? parsed[0] : parsed) as Record<string, unknown>;
    if (!record || typeof record !== "object") return empty;
  } catch {
    return empty;
  }
  const toIso = (value: unknown): string => {
    if (typeof value !== "string") return "";
    const mmYyyy = /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(value.trim());
    if (mmYyyy) return `${mmYyyy[2]}-${mmYyyy[1]}-01`;
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    return iso ? value.trim() : "";
  };
  return { startDate: toIso(record.StartDate), endDate: toIso(record.EndDate) };
}

/**
 * Which of the two equal-distribution modes a stored contract opens in.
 *
 * `rad_AddContract_RightPanel_DistributionBy_1.DefaultSelectedItems`
 * (`Capex Costs Screen.pa.yaml:10860`): any cluster ticked -> By Cluster; otherwise a non-blank
 * `StartDate & EndDate` (EITHER date: the canvas concatenates them, D90, CAPEX-067) -> By Start and
 * End Date; otherwise **By Cluster**. That last fallback is the one worth stating — a contract
 * with neither stored opens on By Cluster, not on dates.
 */
export function resolveEqualMode(
  clusters: readonly number[],
  startDate: string,
  endDate: string,
): "cluster" | "dates" {
  if (clusters.length > 0) return "cluster";
  return startDate || endDate ? "dates" : "cluster";
}

/* ══════════════════════════════════════════════════ the grid's sub-label ══ */

/**
 * The grid contract row's second line — `SubLabel` (`Capex Costs Screen.pa.yaml:1222-1330`).
 *
 * The canvas builds it as three concatenated segments:
 *
 *     "[" & CostPaidBy & "]"
 *   & If(Not(IsBlank('Linked Cluster')), " Link to Cluster " & 'Linked Cluster'.Order, "")
 *   & <the distribution half>
 *
 * THE MIDDLE SEGMENT reads the contract's `Project States` lookup — `linkedClusterOrder` on
 * `CostLine`, from `_vsb_linkedcluster_value` resolved through `loadProjectStates`. It is
 * `" Link to Cluster " & Order` with a LEADING space and no trailing one, so an unlinked
 * contract's label is byte-for-byte what it was before this segment existed.
 *
 * The distribution half is EQUAL-DISTRIBUTION ONLY — both branches of the canvas' `If` test
 * `CPC.Distribution = 'Distribution Type'.'Equal Distribution'` first, so an individually
 * distributed contract never gets one. Ticked clusters win over the date pair, and the cluster
 * list is joined with `", "` when there are MORE THAN TWO and with `" & "` otherwise:
 *
 *     Concat(locSelectedClusters, label, If(CountRows(locSelectedClusters) > 2, ", ", " & "))
 *
 * THE SEPARATOR BEFORE THE DISTRIBUTION HALF IS CONDITIONAL — transcribed, not chosen. The canvas
 * emits the `", "` from inside each distribution branch and guards it with
 * `If(Not(IsBlank(CPC.'Linked Cluster')), ", ", "")` (`:1299-1302` and `:1313-1317`), so the
 * comma exists only to separate the distribution text from a "Link to Cluster N" that precedes
 * it. With no linked cluster the canvas really does render `[SPV]Distribution to Cluster 1 & 2`,
 * with the bracket butted straight against the D. (The `" " & Text(CPC.Distribution)` that would
 * have separated them is commented out in the source, `:1237-1241`.) Reproduced exactly: this
 * string is also the PCF's fallback source for the payer tag and the distribution type
 * (`DatasetParser.ts:243`/`:293`), so inventing a space here is a divergence, not a tidy-up.
 *
 * The separator is emitted per BRANCH, not once before the half — a linked contract with an
 * equal distribution that has neither clusters nor dates falls out of both branches and gets no
 * trailing comma, because the canvas' `If` returns blank rather than reaching either `", "`.
 * Same for a linked contract distributed individually.
 *
 * The date branch fires when EITHER date is set — the canvas tests
 * `Not(IsBlank(StartDate & EndDate))`, a concatenation, so one date alone still produces the
 * segment with the other half empty.
 */
export function contractSubLabel(
  contract: Pick<
    CostLine,
    "payer" | "costTypePayer" | "distribution" | "clusters" | "startDate" | "endDate" | "linkedClusterOrder"
  >,
): string {
  const linked = contract.linkedClusterOrder;
  const base = `[${gridPayer(contract)}]`
    + (linked === undefined ? "" : ` Link to Cluster ${linked}`);
  // `If(Not(IsBlank(CPC.'Linked Cluster')), ", ", "")`, prepended inside each branch below.
  const lead = linked === undefined ? "" : ", ";
  if (contract.distribution !== "equal") return base;

  const clusters = [...contract.clusters].sort((a, b) => a - b);
  if (clusters.length > 0) {
    const separator = clusters.length > 2 ? ", " : " & ";
    return `${base}${lead}Distribution to Cluster ${clusters.join(separator)}`;
  }

  const from = isoToMonthYear(contract.startDate);
  const to = isoToMonthYear(contract.endDate);
  if (!from && !to) return base;
  return `${base}${lead}Distribution from ${from} to ${to}`;
}

/* ═══════════════════════════════════════════════════════ individual mode ══ */

export type DistributionScheme = "percent" | "absolute";

export interface PanelMonthRow {
  year: number;
  month: number;
  value: number | null;
  costId?: string;
}

/**
 * Rule — a percentage row converts against the contract's total; an absolute row is the money
 * itself. Both round to whole currency units, half away from zero (`RoundDown` is for equal
 * distribution's arithmetic; individual amounts use ordinary rounding).
 */
export function individualDistribution(
  rows: readonly PanelMonthRow[],
  scheme: DistributionScheme,
  totalCostForPct: number,
): { year: number; month: number; cost: number | null; costId?: string }[] {
  return rows.map((r) => ({
    year: r.year,
    month: r.month,
    cost: r.value === null || r.value === undefined
      ? null
      : scheme === "percent" ? round((totalCostForPct * r.value) / 100, 0) : round(r.value, 0),
    costId: r.costId,
  }));
}

/**
 * Whether an individual distribution is saveable: a percent scheme must sum to exactly 100 (to
 * one decimal, to absorb rounding); an absolute scheme just needs a positive sum.
 */
export function canPersistIndividual(
  rows: readonly PanelMonthRow[],
  scheme: DistributionScheme,
): boolean {
  const sum = rows.reduce((a, r) => a + (r.value ?? 0), 0);
  return scheme === "percent" ? round(sum, 1) === 100 : sum > 0;
}

/* ═══════════════════════════════════════════════════════════ paid toggle ══ */

/**
 * `Self.SetCostPaidUnpaidTriggered` guard — a cluster-LINKED, individually-distributed contract
 * asks for confirmation before its paid state changes, because marking it paid also clears the
 * cluster link (the canvas' `cmp_PopUp_Confirmation_For_SetasPaidUnpaidCostConfirmation`).
 */
export function paidToggleNeedsConfirmation(
  contract: Pick<CostLine, "distribution"> & { linkedClusterOrder?: number },
): boolean {
  return contract.distribution === "individual" && contract.linkedClusterOrder !== undefined;
}

/** Resolves a grid click (contract + year + month) back to the cost row it should update. */
export function resolvePaidTarget(
  payments: readonly Payment[],
  year: number,
  month: number,
): { costId: string } | { error: string } {
  const hit = payments.find((p) => p.year === year && p.month === month);
  return hit?.id
    ? { costId: hit.id }
    : { error: "No monthly cost row found for selected contract/month/year." };
}

/* ═══════════════════════════════════════════════════════ link to milestone ══ */

/**
 * `con_Add_Edit_Cost_Data_RightPanel_Form_Link_to_Cluster` — the "Link to Milestone" dropdown.
 *
 * `CapexScreenCode.txt:11178-11345`. The group container's label is `"Link to Milestone"`
 * (`:11216`) with a red asterisk (`:11222-11231`), so the field is REQUIRED on screen — but see
 * `NO_MILESTONE` below for what "required" actually means here.
 */

/** The first entry of `Items` — `Table({vsb_name: "None"}, Sort(Filter(…)))`, `:11265`. */
export const NO_MILESTONE = "None";

/** The label above the dropdown, and the asterisk that goes with it (`:11216`, `:11226`). */
export const LINK_TO_MILESTONE_LABEL = "Link to Milestone";

/**
 * Whether the dropdown is on screen at all.
 *
 * `Visible` on the container (`:11192-11199`):
 *
 *     Or(DistributionType = 'Individual Distribution',
 *        And(DistributionType = 'Equal Distribution', DistributionBy = "By Start and End Date"))
 *
 * so an equal distribution spread BY CLUSTER never offers it — the clusters are the
 * distribution, and linking one of them as a milestone as well is meaningless.
 */
export const linkToMilestoneVisible = (
  line: Pick<CostLine, "distribution" | "equalMode"> | null,
): boolean =>
  line !== null
  && (line.distribution === "individual"
    || (line.distribution === "equal" && line.equalMode === "dates"));

/** One `Project States` row, structurally — `data/costBook.ts`'s `ProjectState`. */
export interface MilestoneOption {
  id: string;
  name: string;
  order: number;
}

/**
 * `Items` — the milestones this cost may be linked to (`:11244-11281`).
 *
 *     Filter('Project States',
 *            Order in [1, 2, 3, 4, 5, 6]
 *            && Order > gblSelectedProject.'Cluster State'.Order
 *            && Order >= Max(1, varStartClusterNo))
 *     sorted by Order ascending
 *
 * Three clauses, each doing different work and none redundant:
 *
 *   `Order in [1..6]`  the table also holds Draft (0), Abandoned (8) and Inactive/On-hold (9),
 *                      which are project states but not clusters. Without it the dropdown would
 *                      offer "Abandoned".
 *   `> clusterStateOrder`  a cost can only be linked to a milestone the project has NOT reached.
 *   `>= Max(1, startClusterNo)`  an ACQUIRED project never had the clusters before the one it
 *                      was bought at. `Max(1, …)` is why Greenfield (0) still starts at 1.
 *
 * `varStartClusterNo` is `Coalesce(locProjectStartClusterNo, Switch(project.'Start Cluster', …))`
 * (`:11246-11263`) — the same 0..6 `vsb_startcluster` value `ProjectContext.startClusterNo`
 * already carries, so no mapping is needed here.
 *
 * The caller prepends `NO_MILESTONE`; this returns the rows, because the confirmation copy and
 * the write both need the selected row's `id` and `order`, not just its name.
 */
export function milestoneOptions(
  projectStates: readonly MilestoneOption[],
  clusterStateOrder: number | undefined,
  startClusterNo: number | undefined,
): MilestoneOption[] {
  const reached = clusterStateOrder ?? 0;
  const floor = Math.max(1, startClusterNo ?? 0);
  return projectStates
    .filter((s) => s.order >= 1 && s.order <= 6 && s.order > reached && s.order >= floor)
    .slice()
    .sort((a, b) => a.order - b.order);
}

/**
 * `locClusterLinkageChanged` (`:11289-11292`).
 *
 *     And(Selected.Name <> "None",
 *         Selected.Name <> locSelectedProjectContract.'Linked Cluster'.Name)
 *
 * BY NAME, not by id — transcribed, not chosen. It also means UNLINKING (picking "None" over a
 * stored link) is NOT a "linkage change" and never asks for confirmation: only moving a cost
 * ONTO a milestone does. A contract with no stored link has a blank `.Name`, and
 * `"Cluster 3" <> Blank()` is true, so a first link counts as a change.
 */
export function clusterLinkageChanged(
  selectedName: string,
  storedName: string | undefined,
): boolean {
  return selectedName !== NO_MILESTONE && selectedName !== (storedName ?? "");
}

/**
 * `locMilestoneRelinkResetNeeded` (`Capex Costs Screen.pa.yaml:11466-11479`, solution 1.21.709).
 *
 * The linkage change above, AND the contract has a month marked Paid:
 *
 *     And(Self.Selected.Name <> "None",
 *         Self.Selected.Name <> locSelectedProjectContract.'Linked Cluster'.Name,
 *         Or(CountRows(Filter('CAPEX Costs', Contract = … && 'Cost Paid' = true)) > 0))
 *
 * PAID MONTHS ONLY (D90, "follow the Canvas"). The older `CapexScreenCode.txt` formula also had a second `Or` arm for
 * a "Comments to payment date" comment, and its `OnConfirm` deleted those comments. In the live YAML the second arm
 * is gone and the `RemoveIf('Capex Comments', …)` sits inside a block comment (`:20061-20065`), so the canvas never
 * asks about, and never deletes, payment-date comments. Accepting the dialog resets the Paid markers only (see
 * `saveCostLine`'s `resetPaidAndPaymentDateComments`, a name kept for its pins; it no longer touches comments).
 */
export function milestoneRelinkResetNeeded(args: {
  selectedName: string;
  storedName: string | undefined;
  payments: readonly Pick<Payment, "paid">[];
}): boolean {
  if (!clusterLinkageChanged(args.selectedName, args.storedName)) return false;
  return args.payments.some((p) => p.paid);
}

/**
 * How a cluster's END month counts when the Save looks for money in other clusters.
 *
 * `gblClusterDurations` gives every cluster `EndMonth`/`EndYear` = the month its SUCCESSOR starts (`App.pa.yaml:205`),
 * so the two windows share that month, and the canvas resolves the overlap differently per distribution type:
 *
 *   Individual Distribution  `Date(C.Year, m, 1) >= s && Date(C.Year, m, 1) < e`, `e = Date(EndYear, EndMonth, 1)`
 *                            — HALF-OPEN: the handover month belongs to the NEXT cluster only
 *                            (`Capex Costs Screen.pa.yaml:839-…` and inlined in both Save buttons, `:17574`, `:17687`).
 *   Equal Distribution       `Or(y < ey, And(y = ey, m <= em))` — INCLUSIVE: the handover month counts in both
 *                            (`:788-838` and the equal branch of the same Save buttons).
 *
 * SOURCE DEFECT (kept): the canvas is inconsistent with itself here. Reproduced per branch rather than unified, so an
 * Individual cost that starts in its linked cluster's first month saves silently, as the canvas does (QA 25 Nov 2026,
 * regression pack DEVEX CAPEX 033 / 044: the inclusive form asked "costs in Cluster 4, 5" for a January 2034 cost
 * linked to Cluster 5, where 5-Construction is 1 Jan 2034), while an Equal one starting there still asks (019).
 */
export type ClusterRangeEnd = "inclusive" | "exclusive";

export const clusterRangeEnd = (distribution: CostLine["distribution"]): ClusterRangeEnd =>
  distribution === "individual" ? "exclusive" : "inclusive";

/**
 * `colOtherClusterHavingCost` — the clusters whose window contains a month that carries money
 * (`btn_Capex_Cost_Add_New_*_Distribution_Cost_Calculate_Cluster_Range_Out_Of_LinkedCost`,
 * `CapexScreenCode.txt:645-760`). `end` is `clusterRangeEnd(distribution)`; see it for the two canvas forms.
 *
 * A zero month is not "cost entered": the canvas tests `Coalesce(C.<Month>Save, 0) > 0`.
 */
export function clustersHavingCost<
  C extends { order: number; startYear: number; startMonth: number; endYear: number; endMonth: number },
>(
  clusters: readonly C[],
  rows: readonly { year: number; month: number; cost: number | null }[],
  end: ClusterRangeEnd = "inclusive",
): C[] {
  const live = rows.filter((r) => (r.cost ?? 0) !== 0);
  const idx = (y: number, m: number) => y * 12 + m;
  const inWindow = (at: number, c: C) =>
    at >= idx(c.startYear, c.startMonth)
    && (end === "inclusive" ? at <= idx(c.endYear, c.endMonth) : at < idx(c.endYear, c.endMonth));
  return clusters.filter((c) => live.some((r) => inWindow(idx(r.year, r.month), c)));
}

/**
 * Whether Save has to stop and ask — the gate on `locShowClusterLinkageConfirmation`
 * (`CapexScreenCode.txt:17413` / `:17526`, inside the Save button's `If(locValidCostInContract,
 * …)`):
 *
 *     Or(And(CountRows(Filter(colOtherClusterHavingCost,
 *                             Order <> drp_…_Link_to_Cluster.Selected.Order)) > 0,
 *            locClusterLinkageChanged),
 *        locCostPaidByChanged,
 *        locMilestoneRelinkResetNeeded)
 *
 * Note the exclusion of the SELECTED cluster from the count: money inside the cluster you are
 * linking to is the normal case and is not worth a dialog. Money in any OTHER cluster is,
 * because the link is about to move it.
 */
export function needsClusterLinkageConfirmation(args: {
  clusters: readonly { order: number; startYear: number; startMonth: number; endYear: number; endMonth: number }[];
  rows: readonly { year: number; month: number; cost: number | null }[];
  selectedClusterOrder: number | undefined;
  clusterLinkageChanged: boolean;
  costPaidByChanged: boolean;
  milestoneRelinkResetNeeded: boolean;
  /** `clusterRangeEnd(distribution)`; inclusive when absent. */
  rangeEnd?: ClusterRangeEnd;
}): boolean {
  const others = clustersHavingCost(args.clusters, args.rows, args.rangeEnd ?? "inclusive")
    .filter((c) => c.order !== args.selectedClusterOrder);
  return (others.length > 0 && args.clusterLinkageChanged)
    || args.costPaidByChanged
    || args.milestoneRelinkResetNeeded;
}

/**
 * Everything the relink dialog renders — `cmp_PopUp_Confirmation_For_SetClusterLinkingConfirmationPopup`
 * (`CapexScreenCode.txt:19853-19980`), the one whose `Visible` really is
 * `locShowClusterLinkageConfirmation` (`:19965`).
 *
 * There is an OLDER `cmp_PopUp_Confirmation_1` in the same file with a four-armed `If` that
 * produces one sentence per case; it is DEAD — its `Visible` is a commented-out
 * `locShowClusterLinkageConfirmation` followed by a bare `false`
 * (`Capex Costs Screen.pa.yaml:426-428`).
 *
 * THE LIVE CONTROL IS NOT SIMPLY "THE BULLETED ONE", which is what this comment used to say and
 * what the implementation assumed. The live `Description` branches on how many of the three
 * conditions hold: more than one gives the header-plus-bullets form, EXACTLY ONE gives a
 * separately worded single sentence. So the dead component's "one sentence per case" shape
 * survives in the live control as its single-message branch, with different text again.
 *
 * Verified line anchors in `ProjectDocs/_extracted/msapp/projectcosts/Src/Capex Costs Screen.pa.yaml`,
 * instance `cmp_PopUp_Confirmation_For_SetClusterLinkingConfirmationPopup` declared at `:19884`:
 *
 *     BoxHeight           :19888-19936      TextHeight           :20078-20126
 *     Description         :19937-20027      Title                :20127-20170
 *     TextConfirmButton   :20072-20077      WidthConfirmButton   :20173-20178
 *
 * (Earlier comments here cited `CapexScreenCode.txt` line numbers, which are a different
 * extraction of the same screen and do not line up with the `.pa.yaml`.)
 */
export interface ClusterLinkageConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  /**
   * `BoxHeight` — the dialog surface's height, which is NOT fixed
   * (`Capex Costs Screen.pa.yaml:19906-19936`):
   *
   *     With({locCount: …}, Switch(locCount, 1, 200, 2, 250, 3, 280))
   *
   * The `Switch` has NO default arm, so a count of 0 yields `Blank()` — reproduced here as
   * `undefined`. That state is unreachable in practice: `needsClusterLinkageConfirmation` is
   * what opens the dialog and it requires at least one of the three conditions, so a 0-message
   * dialog never renders. `undefined` is therefore the faithful answer rather than an invented
   * fallback height.
   */
  boxHeight: number | undefined;
  /**
   * `TextHeight` — the fixed height of the description band
   * (`:20096-20126`): `Switch(locCount, 1, 60, 2, 120, 3, 150)`.
   *
   * Live. Two earlier formulas sit commented out directly above it (`:20079-20095`,
   * `40 + locCount * 30` and `If(locCount > 1, 25, 8) + locCount * 40`); neither runs.
   * Same no-default behaviour as `boxHeight`.
   */
  textHeight: number | undefined;
}

export function clusterLinkageConfirmation(args: {
  /** `locCostPaidByChanged`, and the payer the radio now shows. */
  costPaidByChanged: boolean;
  payer: CostLine["payer"];
  /** `locClusterLinkageChanged`. */
  clusterLinkageChanged: boolean;
  /** `locMilestoneRelinkResetNeeded`. */
  milestoneRelinkResetNeeded: boolean;
  /** `colOtherClusterHavingCost`, UNFILTERED — see the two counts below. */
  clustersWithCost: readonly { order: number }[];
  /** `drp_…_Link_to_Cluster.Selected.Name`. */
  selectedName: string;
  /** `drp_…_Link_to_Cluster.Selected.Order`, absent for "None". */
  selectedOrder: number | undefined;
}): ClusterLinkageConfirmation {
  /*
   * THE CANVAS USES TWO DIFFERENT COUNTS OF THE SAME COLLECTION, and the difference is not a
   * typo to tidy up. `locShowC2` and the Title test `Filter(colOtherClusterHavingCost,
   * Order <> Selected.Order)` — the selected cluster excluded — while the confirm button's
   * label tests the RAW `CountRows(colOtherClusterHavingCost)` (`:19929`, `:19974`). A cost
   * whose only money sits in the cluster it is being linked to therefore gets "Confirm All"
   * width on a dialog that shows no cluster bullet. Reproduced.
   */
  const others = args.clustersWithCost.filter((c) => c.order !== args.selectedOrder);
  const showC1 = args.costPaidByChanged;
  const showC2 = args.clusterLinkageChanged && others.length > 0;
  const showC3 = args.milestoneRelinkResetNeeded;

  // `Concat(locClusterItems, Order, ", ")` — `locClusterItems` is the UNFILTERED collection.
  const orders = args.clustersWithCost.map((c) => c.order).join(", ");

  /**
   * `locCount` — the SAME count the canvas computes four times over, for the description, the
   * title, `BoxHeight` and `TextHeight`. All four use the FILTERED C2 (`locShowC2`), i.e. the
   * selected cluster excluded. Only `WidthConfirmButton` / `confirmLabel` use the raw count —
   * the quirk documented above.
   */
  const messageCount = (showC1 ? 1 : 0) + (showC2 ? 1 : 0) + (showC3 ? 1 : 0);

  /*
   * `locMsg1` … `locMsg3` (`Capex Costs Screen.pa.yaml:19983-19989`), verbatim. In Power Fx a
   * doubled `""` inside a string literal is one `"`, so `""Cost Paid By""` is `"Cost Paid By"`.
   *
   * NOTE THE TRAILING SPACE ON `locMsg3` (`:19989`). It is load-bearing: the single-message
   * branch concatenates `locMsg3 & "Do you want to continue?"` with no separator of its own, so
   * the space is what keeps the two sentences apart. The multi-message branch uses `locMsg3`
   * as-is, which means that bullet really does end in a space. Both halves reproduced.
   */
  const msg1 = `Switch the "Cost Paid By" to ${args.payer}. This will impact liquidity planning and BoP.`;
  const msg2 = `Costs have been entered for Cluster ${orders} and linked to ${args.selectedName}.`;
  const msg3 = '"Paid" markers are not supported for milestone-linked costs. '
    + "Linking this cost to a milestone will reset all costs to unpaid. ";

  /*
   * `Description` (`:19991-20025`) is a BRANCH, which this function previously ignored —
   * it always produced the multi-message form:
   *
   *     If(locCount > 1,
   *        // MORE THAN ONE → header + one bullet per condition
   *        "Are you sure you want to proceed with the following changes?" & …Char(10) & "• " & locMsgN…,
   *        // EXACTLY ONE → just the statement, no header, no bullet
   *        <a differently worded sentence per condition>)
   *
   * The single-message wording is not the bulleted wording minus the bullet — the canvas
   * rewrites each sentence. C1 switches to single quotes and lowercase "by" (`'Cost Paid by'`)
   * and says "influence the liquidity planning" where the bullet says "impact liquidity
   * planning"; C2 becomes "You have entered costs in … and linked them to … Would you like to
   * proceed?"; C3 appends "Do you want to continue?". One message is the common case, so this
   * branch is what a user usually sees — and it is also why `BoxHeight` starts at 200 for a
   * single message: there is no header line to fit.
   *
   * The canvas concatenates all three single-message arms; exactly one is non-empty when
   * `locCount = 1`, so the concatenation is the one sentence.
   */
  const description = messageCount > 1
    ? "Are you sure you want to proceed with the following changes?"
      + (showC1 ? `\n• ${msg1}` : "")
      + (showC2 ? `\n• ${msg2}` : "")
      + (showC3 ? `\n• ${msg3}` : "")
    : (showC1
      ? `Are you sure you want to switch the 'Cost Paid by' to ${args.payer}?`
        + " This will influence the liquidity planning and BoP."
      : "")
      + (showC2
        ? `You have entered costs in Cluster ${orders} and linked them to ${args.selectedName}.`
          + " Would you like to proceed?"
        : "")
      + (showC3 ? `${msg3}Do you want to continue?` : "");

  /*
   * `Title` (`:20127-20170`), which keys on the COUNT, not on a pair of flags:
   *
   *     If(locCountOfMessages >= 2, "Confirm Changes",
   *        locCostPaidByChanged,     "Change Cost Paid By",
   *        And(locClusterLinkageChanged, CountRows(Filter(…)) > 0), "Change Cluster Link",
   *        locMilestoneRelinkResetNeeded, "Cluster-linked Costs")
   *
   * This was `showC1 && showC2 ? "Confirm Changes" : showC1 ? … : "Change Cluster Link"`, which
   * was wrong twice over: C1+C3 and C2+C3 are two messages and should read "Confirm Changes"
   * but fell through to a single-condition title, and the FOURTH arm — "Cluster-linked Costs",
   * for a relink-reset on its own — was missing entirely, so that case showed "Change Cluster
   * Link". No default arm, so 0 messages is `Blank()`; `""` here, and unreachable as above.
   */
  const title = messageCount >= 2
    ? "Confirm Changes"
    : showC1 ? "Change Cost Paid By"
      : showC2 ? "Change Cluster Link"
        : showC3 ? "Cluster-linked Costs" : "";

  /** `Switch(locCount, 1, 200, 2, 250, 3, 280)` / `(…, 1, 60, 2, 120, 3, 150)`. */
  const boxHeight = ({ 1: 200, 2: 250, 3: 280 } as Record<number, number>)[messageCount];
  const textHeight = ({ 1: 60, 2: 120, 3: 150 } as Record<number, number>)[messageCount];

  const confirmLabel = args.costPaidByChanged
    && args.clusterLinkageChanged
    && args.clustersWithCost.length > 0
    && args.selectedName !== ""
    && args.selectedName !== NO_MILESTONE
    ? "Confirm All"
    : "Confirm";

  return { title, description, confirmLabel, cancelLabel: "Cancel", boxHeight, textHeight };
}

/* ══════════════════════════════════════════════════════════ delete plan ══ */

/** Deleting a contract takes its comments with it — the canvas' `RemoveIf('Capex Comments', ...)`. */
export function planDeleteContract(
  contractId: string,
  commentIds: readonly { id: string; contractId: string }[],
): { contractId: string; commentIds: string[] } {
  return {
    contractId,
    commentIds: commentIds.filter((c) => c.contractId === contractId).map((c) => c.id),
  };
}
