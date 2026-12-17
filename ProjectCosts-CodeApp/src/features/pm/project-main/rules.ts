/**
 * Main Project Overview — business rules.
 *
 * Canvas screen: `Project Main Screen.pa.yaml` in the **Project Management** app
 * (101 controls, 2,672 lines of Power Fx). This is now the Cost app's landing screen: the
 * project list, with `Edit Costs` as the way into the cost module.
 *
 * Ported from the skeleton's `src/features/pm/project-main/rules.ts`, which is a good and
 * thorough piece of work. Five things in it disagree with the canvas source and are corrected
 * here — each marked `SKELETON FIX` so the difference is reviewable rather than silent:
 *
 *   1. `keywordClause` searched `_vsb_countryarea_value`. The canvas searches
 *      **'Project ID'** (`vsb_name`) as its fourth field, not the area — and the input's own
 *      placeholder says "Search for Project Name, Short Name and ID". Filtering a GUID column
 *      with `contains()` would also have been a 400 against live Dataverse.
 *   2. `simulateProject` was gated `environmentName === "Dev"`. CORRECTED AGAIN below: the
 *      canvas's `ItemVisible`/`ItemEnabled` for this item each carry a commented-out formula
 *      (`/* Or(IsEmpty(colAnalyticsAppUsers), User().Email in colAnalyticsAppUsers) *\/`,
 *      `/* …RecordInfo EditPermission…'Cluster State'.Order > 0 *\/`) that is DEAD — the LIVE
 *      value right after each comment is `ItemVisible: true` and
 *      `ItemEnabled: Not(IsBlank(locDetailsListRowKey))`. So Simulate is always visible and
 *      enabled by selection alone, same as Edit Project / Edit Costs. Everything the
 *      commented-out formulas tried to check — Wind/PV technology, Cluster State Order 1–5,
 *      and whether a 'Base cases' row exists — happens in the OnSelect handler instead, exactly
 *      where the canvas puts it. See `simulateGate` below and its use in `Screen.tsx`.
 *   3. `dashboard` was gated on having a selection. The canvas item has **no** `ItemEnabled`,
 *      so it is always enabled. Same for Show Portfolio Overview.
 *   4. `REPORT_VIEWERS` listed three addresses the canvas does not have and omitted three it
 *      does. The canvas `colReportViewers` is transcribed below.
 *   5. The SharePoint / Teams / Power BI labels and icons were paraphrased. The canvas strings
 *      are "View Sharepoint Site", "View Teams", "Show Project Overview (Beta)",
 *      "Show Portfolio Overview (Beta)", all with icon `View`.
 *
 * The skeleton's own documented divergence — filtering Area and Status by lookup GUID rather
 * than by related NAME — is kept, and for its stated reason: reaching a related name needs
 * `$expand`. It also fixes a real canvas bug, where two identically-named areas in different
 * countries matched each other.
 *
 * ## The command bar is now wired
 *
 * This file originally shipped with the ten command GATES but no destinations — the screen
 * rendered every command with its canvas label and then enabled only `Edit Costs`. All ten
 * `ItemEnabled` / `ItemVisible` formulas were re-checked against the canvas source while
 * wiring them, and they were already correct. What is new here is the wording and the two
 * pure helpers the handlers need: `DELETE_DIALOG`, `deleteMessages` (+ its canvas-parity
 * twin), `COST_LOCK`, `SPO_MSG`, `isPagerVisible` and `applyOptimisticDelete`.
 *
 * Two commands still have no screen to reach. `Add Project` and `Edit Project` both open
 * **Project General Data**, which is screen #9 and is not migrated; they navigate to real
 * routes that currently render a not-yet-built notice. See `features/general-data/Screen.tsx`.
 *
 * `Simulate` launches the Analytics canvas app, which stays canvas for this phase, so that one
 * is a genuine external launch rather than a route.
 */
import { f } from "@/data/odata";
import { isDecimal, parseNumber } from "@/domain/numeric";
import { numberFormat } from "@/domain/locale";
import { technologyLabel, technologyValue, APPROVAL_STATE, approvalDecoration, rowAccentColor } from "@/domain/project";

/* ═══════════════════════════════════════════════════════════ column names ══ */

/**
 * The `vsb_projects` columns this screen reads. Every read goes through this map, so a
 * corrected logical name is a one-line edit. All of them were checked against
 * `src/generated/models/Vsb_projectsModel.ts`.
 */
export const COL = {
  id: "vsb_projectid",
  /** 'Project Name'. NOT `vsb_name`, which is the auto-numbered primary column. */
  name: "vsb_projectname",
  shortName: "vsb_shortname",
  /**
   * 'Project ID' — the autonumber primary column. The keyword search covers it; the grid does
   * not show it.
   */
  projectIdCode: "vsb_name",
  /**
   * 'Internal Project ID' — what the grid's "Project ID" column shows. Confirmed from the
   * canvas grid projection, which aliases it: `vsb_name: ThisRecord.'Internal Project ID'`.
   */
  internalProjectId: "vsb_internalprojectid",
  technology: "vsb_technology",
  totalCapacity: "vsb_totalcapacity",
  weightedMw: "vsb_weightedmw",
  approvalState: "vsb_approvalstates",
  spoSharepointUrl: "vsb_sposharepointurl",
  spoTeamsUrl: "vsb_spoteamsurl",
  projectStartDate: "vsb_projectstartdate",
  netYieldP50: "vsb_netyieldp50",
  m1FeasibilityStudies: "vsb_feasibilitystudies",
  m2ProjectDevelopmentStarted: "vsb_projectdevelopmentstarted",
  m3ApplicationSubmitted: "vsb_applicationsubmitted",
  m4LegallyBindingPermits: "vsb_legallybindingpermits",
  m5Construction: "vsb_construction",
  country: "_vsb_country_value",
  area: "_vsb_countryarea_value",
  clusterState: "_vsb_clusterstate_value",
  /** Points at `aadusers`, so the value is an Entra object id. */
  projectManager: "_vsb_projectmanager_value",
} as const;

/** `<col>@OData.Community.Display.V1.FormattedValue` — a lookup or choice label. */
export const fv = (col: string): string => `${col}@OData.Community.Display.V1.FormattedValue`;

/** Everything the grid and the command gates need, and nothing else. */
export const PROJECT_SELECT: string[] = [
  COL.id, COL.name, COL.shortName, COL.projectIdCode, COL.internalProjectId,
  COL.technology, COL.totalCapacity, COL.weightedMw, COL.approvalState,
  COL.spoSharepointUrl, COL.spoTeamsUrl, COL.projectStartDate, COL.netYieldP50,
  COL.m1FeasibilityStudies, COL.m2ProjectDevelopmentStarted, COL.m3ApplicationSubmitted,
  COL.m4LegallyBindingPermits, COL.m5Construction,
  COL.country, COL.area, COL.clusterState, COL.projectManager,
];

/* ══════════════════════════════════════════════════════════════ the filter ══ */

export type CapacityOperator =
  | "Equals"
  | "Greater than"
  | "Greater than or equal to"
  | "Less than"
  | "Less than or equal to";

/**
 * `colFilterOperators`, in the canvas's order. The stored value **is** the display string,
 * not a code — `First(colFilterOperators).Name` is the fallback the capacity box uses.
 */
export const CAPACITY_OPERATORS: readonly CapacityOperator[] = [
  "Equals",
  "Greater than",
  "Greater than or equal to",
  "Less than",
  "Less than or equal to",
];

const CAPACITY_ODATA: Record<CapacityOperator, "eq" | "gt" | "ge" | "lt" | "le"> = {
  "Equals": "eq",
  "Greater than": "gt",
  "Greater than or equal to": "ge",
  "Less than": "lt",
  "Less than or equal to": "le",
};

export interface ProjectFilter {
  keyword: string;
  /** An Entra object id, matching `_vsb_projectmanager_value`. */
  projectManagerId: string | null;
  countryId: string | null;
  areaId: string | null;
  technology: number | null;
  /** Raw text, exactly as the canvas stored it. Validation is a separate rule. */
  capacity: string;
  capacityOperator: CapacityOperator | "";
  clusterStateId: string | null;
}

export const EMPTY_FILTER: ProjectFilter = {
  keyword: "",
  projectManagerId: null,
  countryId: null,
  areaId: null,
  technology: null,
  capacity: "",
  capacityOperator: "",
  clusterStateId: null,
};

/** The canvas requires three characters before the keyword search applies at all. */
export const KEYWORD_MIN = 3;

/**
 * The keyword clause.
 *
 * Canvas: `Or(kw in 'Project Name', kw in 'Project ID', kw in 'Internal Project ID',
 *             kw in 'Short Name')`, skipped entirely below three characters.
 * Power Fx `in` on text is a case-insensitive substring test, which is what Dataverse's
 * `contains` is.
 *
 * SKELETON FIX 1 — the fourth field is 'Project ID' (`vsb_name`), not the country area.
 */
export function keywordClause(keyword: string): string | undefined {
  const q = keyword.trim();
  if (q.length < KEYWORD_MIN) return undefined;
  return f.or(
    f.contains(COL.name, q),
    f.contains(COL.projectIdCode, q),
    f.contains(COL.internalProjectId, q),
    f.contains(COL.shortName, q),
  );
}

/**
 * Typing a capacity with no operator defaults it to "Equals"
 * (`First(colFilterOperators).Name`). Shared by the input's change handler and the filter
 * builder so the two cannot drift. Null when there is no capacity to compare.
 */
export function resolveCapacityOperator(
  capacity: string,
  operator: CapacityOperator | "",
): CapacityOperator | null {
  if (!capacity.trim()) return null;
  return operator === "" ? CAPACITY_OPERATORS[0] ?? null : operator;
}

/** `lbl_..._Capacity_ErrorMessage` — `fn_Numeric.IsTwoDecimal`. Null when valid or blank. */
export function capacityError(capacity: string, locale?: string): string | null {
  const v = capacity.trim();
  if (!v) return null;
  // The canvas IsTwoDecimal accepts a leading minus; see ProjectDocs/app-docs/01-BUGS-FOUND.md B-2.
  return isDecimal(v, { places: 2, allowNegative: true, locale })
    ? null
    : "Value must be a numeric";
}

/** The capacity the list is actually filtered by: what was last applied, as typed. */
export interface AppliedCapacity {
  capacity: string;
  capacityOperator: CapacityOperator | "";
}

export const EMPTY_APPLIED_CAPACITY: AppliedCapacity = { capacity: "", capacityOperator: "" };

/**
 * Which capacity filter the list should carry, given what is in the box (PO-007).
 *
 * Canvas `txt_..._Capacity.OnChange` (`Project Main Screen.pa.yaml` 1504-1518) changes the stored filter only
 * when `IsTwoDecimal(Self.Value)` holds: a text that is not a number leaves the list filtered by the LAST
 * applied capacity while the red message shows. The first build dropped the clause instead, so a typo such as
 * "12a" listed every project under the red label. So:
 *   - blank: no capacity filter, and no operator. DIVERGENCE (kept, as before): the canvas also leaves a blank
 *     box alone until the funnel is pressed (`IsTwoDecimal("")` is false); here an emptied box clears the filter.
 *   - a valid number: that number, with the operator defaulted to "Equals" as the canvas does.
 *   - anything else: `lastApplied`, unchanged.
 * Pure: the caller keeps `lastApplied` (it is state, not a rule).
 */
export function resolveAppliedCapacity(
  input: AppliedCapacity,
  lastApplied: AppliedCapacity,
  locale?: string,
): AppliedCapacity {
  if (!input.capacity.trim()) return EMPTY_APPLIED_CAPACITY;
  if (capacityError(input.capacity, locale)) return lastApplied;
  return {
    capacity: input.capacity,
    capacityOperator: resolveCapacityOperator(input.capacity, input.capacityOperator) ?? "",
  };
}

export function capacityClause(
  capacity: string,
  operator: CapacityOperator | "",
  locale?: string,
): string | undefined {
  const op = resolveCapacityOperator(capacity, operator);
  if (!op) return undefined;
  if (capacityError(capacity, locale)) return undefined;
  const n = parseNumber(capacity, locale);
  if (n === undefined) return undefined;
  return f[CAPACITY_ODATA[op]](COL.totalCapacity, n);
}

/**
 * One `$filter`, with each clause **omitted when its filter is blank** — which is what the
 * canvas's `Or(IsBlank(x), field = x)` per-clause idiom means.
 *
 * Returns undefined when nothing applies, so the request carries no `$filter` at all rather
 * than an empty string.
 */
export function buildProjectFilter(
  filter: ProjectFilter,
  locale?: string,
): string | undefined {
  return f.and(
    keywordClause(filter.keyword),
    filter.projectManagerId ? f.lookupEq("vsb_projectmanager", filter.projectManagerId) : undefined,
    filter.countryId ? f.lookupEq("vsb_country", filter.countryId) : undefined,
    filter.areaId ? f.lookupEq("vsb_countryarea", filter.areaId) : undefined,
    filter.technology !== null ? f.eq(COL.technology, filter.technology) : undefined,
    capacityClause(filter.capacity, filter.capacityOperator, locale),
    filter.clusterStateId ? f.lookupEq("vsb_clusterstate", filter.clusterStateId) : undefined,
  );
}

/**
 * The two cascades: clearing (or changing) Country clears Area, and clearing Capacity clears
 * its operator. Also applies the operator default, so a capacity typed with no operator is
 * never left in a state that filters nothing.
 *
 * Returns `cur` unchanged when the patch is a no-op, so a memoised consumer keeps a stable
 * reference and does not re-render forever.
 */
export function applyFilterPatch(
  cur: ProjectFilter,
  patch: Partial<ProjectFilter>,
): ProjectFilter {
  const next: ProjectFilter = { ...cur, ...patch };

  // DIVERGENCE (PO-022, proposed, not approved): changing the Country clears the Area filter at once.
  // The canvas `cbx_Main_Project_Overview_Context_Filter_Country.OnChange` sets only `Country`
  // (`Project Main Screen.pa.yaml` 1138-1144); the Area is cleared only by the Country funnel, so a
  // stale Area from the other country stays applied. To reproduce the canvas, drop this line.
  if ("countryId" in patch && patch.countryId !== cur.countryId) next.areaId = null;

  if ("capacity" in patch) {
    if (!String(patch.capacity ?? "").trim()) next.capacityOperator = "";
    else if (next.capacityOperator === "") next.capacityOperator = CAPACITY_OPERATORS[0] ?? "";
  }

  const keys = Object.keys(EMPTY_FILTER) as (keyof ProjectFilter)[];
  return keys.every((k) => next[k] === cur[k]) ? cur : next;
}

/** True when any filter is set — drives the "clear all" affordance. */
export function isFilterActive(filter: ProjectFilter): boolean {
  const keys = Object.keys(EMPTY_FILTER) as (keyof ProjectFilter)[];
  return keys.some((k) => filter[k] !== EMPTY_FILTER[k]);
}

/**
 * The per-filter funnel icon flips between filled and outline and is disabled while its
 * filter is blank — `ico_Main_Project_Overview_Context_Filter_*`.
 */
export function clearIconState(value: unknown): { active: boolean; disabled: boolean } {
  const blank =
    value === null || value === undefined || value === "" ||
    (Array.isArray(value) && value.length === 0);
  return { active: !blank, disabled: blank };
}

/* ═════════════════════════════════════════════════════════════════ sorting ══ */

/**
 * The columns that may reach `$orderby`. An allow-list, not interpolation: an unexpected
 * value is a 400 against Dataverse.
 *
 * Status, Project Manager, Country and Area are deliberately absent — they are lookup
 * FormattedValues, and ordering by them needs `$orderby` over a navigation path. Sorting
 * them client-side within one page would order the page differently from the table, which is
 * a lie visible at every page boundary, so the grid marks them unsortable instead.
 */
export const SORTABLE: readonly string[] = [
  COL.name, COL.shortName, COL.internalProjectId, COL.technology,
  COL.totalCapacity, COL.weightedMw, COL.approvalState, COL.projectStartDate,
  COL.m1FeasibilityStudies, COL.m2ProjectDevelopmentStarted, COL.m3ApplicationSubmitted,
  COL.m4LegallyBindingPermits, COL.m5Construction,
];

export interface SortState { col: string; asc: boolean }

/** `SortCol: "vsb_projectname", SortAsc: true` from `colFiltersOverview`. */
export const DEFAULT_SORT: SortState = { col: COL.name, asc: true };

export const resolveSortColumn = (col: string): string =>
  SORTABLE.includes(col) ? col : DEFAULT_SORT.col;

/** Clicking the sorted column flips direction; any other column starts ascending. */
export function nextSortState(cur: SortState, clicked: string): SortState {
  const col = resolveSortColumn(clicked);
  return col === cur.col ? { col, asc: !cur.asc } : { col, asc: true };
}

/* ══════════════════════════════════════════════════════════════ the rows ══ */

export interface ProjectRow {
  id: string;
  name: string;
  shortName: string;
  /** The Status column — the Cluster State lookup's name. */
  statusName: string;
  managerName: string;
  countryName: string;
  areaName: string;
  technology: string;
  totalCapacity: number | null;
  weightedMw: number | null;
  /** What the grid's "Project ID" column shows. */
  internalProjectId: string;
  /** `vsb_name` — used to derive names on the Cost screens. */
  projectIdCode: string;
  approvalState: number | null;
  approvalLabel: string;
  milestones: (string | null)[];
  projectStartDate: string | null;
  netYieldP50: number | null;
  spoSharepointUrl: string | null;
  spoTeamsUrl: string | null;
  clusterStateId: string | null;
  countryId: string | null;
  /** The 4 px left accent bar. Undefined means no bar. */
  accentColor: string | undefined;
}

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

export function toProjectRow(r: Record<string, unknown>): ProjectRow {
  const approvalState = num(r[COL.approvalState]);
  const statusName = str(r[fv(COL.clusterState)]);
  return {
    id: str(r[COL.id]),
    name: str(r[COL.name]),
    shortName: str(r[COL.shortName]),
    statusName,
    managerName: str(r[fv(COL.projectManager)]),
    countryName: str(r[fv(COL.country)]),
    areaName: str(r[fv(COL.area)]),
    technology: technologyLabel(r[COL.technology], r[fv(COL.technology)]),
    totalCapacity: num(r[COL.totalCapacity]),
    weightedMw: num(r[COL.weightedMw]),
    internalProjectId: str(r[COL.internalProjectId]),
    projectIdCode: str(r[COL.projectIdCode]),
    approvalState,
    approvalLabel: str(r[fv(COL.approvalState)]) || approvalDecoration(approvalState).label,
    milestones: [
      txt(r[COL.m1FeasibilityStudies]),
      txt(r[COL.m2ProjectDevelopmentStarted]),
      txt(r[COL.m3ApplicationSubmitted]),
      txt(r[COL.m4LegallyBindingPermits]),
      txt(r[COL.m5Construction]),
    ],
    projectStartDate: txt(r[COL.projectStartDate]),
    netYieldP50: num(r[COL.netYieldP50]),
    spoSharepointUrl: txt(r[COL.spoSharepointUrl]),
    spoTeamsUrl: txt(r[COL.spoTeamsUrl]),
    clusterStateId: txt(r[COL.clusterState]),
    countryId: txt(r[COL.country]),
    accentColor: rowAccentColor(approvalState, statusName),
  };
}

/* ═══════════════════════════════════════════════════════════ formatting ══ */

/**
 * `Text('Total Capacity', "#,##0.0#")` — one mandatory decimal, a second only when non-zero.
 * The screenshot shows both `136.0` and `47.13`, so the fraction digits are a range.
 */
export function formatCapacity(v: number | null | undefined, locale = "en-GB"): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "";
  return numberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(v);
}

/** `Text(DateValue(x), "dd.mm.yyyy")` — the grid's date format. */
export function formatGridDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}

/* ════════════════════════════════════════════════════════ the cost module ══ */

export interface CostLockInput {
  projectStartDate: string | null;
  totalCapacity: number | null;
  netYieldP50: number | null;
  statusName: string | null;
}

/**
 * The prerequisites the "cannot edit costs yet" dialog lists, in the canvas's order.
 */
export function costModuleLock(p: CostLockInput): string[] {
  const out: string[] = [];
  if (!p.projectStartDate) out.push("Milestones");
  if (!p.totalCapacity) out.push("Generator");
  if (!p.netYieldP50) out.push("Production");
  if (p.statusName === "Draft") out.push("Change the project status from Draft");
  return out;
}

/**
 * Whether Edit Costs is actually blocked.
 *
 * The gate is the Draft test **alone** — the canvas handler is
 * `If(varProjectRecord.'Cluster State'.Name = "Draft", <show popup>, <launch cost app>)`.
 * A project with a blank start date but a status of "Cluster 2" is NOT blocked, even though
 * `costModuleLock` still lists "Milestones". Conflating the list with the gate is the easy
 * mistake here; both are tested.
 */
export const isCostModuleLocked = (p: CostLockInput): boolean => p.statusName === "Draft";

/* ════════════════════════════════════════════════════════ the command bar ══ */

export type CommandKey =
  | "addProject"
  | "editProject"
  | "editCosts"
  | "deleteProject"
  | "simulateProject"
  | "viewSharepoint"
  | "viewTeams"
  | "viewDashboardFunctionality";

export interface CommandState {
  key: CommandKey;
  visible: boolean;
  enabled: boolean;
  label: string;
  /** A Fluent icon NAME. The screen maps it to a component, so this stays React-free. */
  icon: string;
  /** Why it is disabled, for a tooltip. Undefined when enabled. */
  reason?: string;
}

const SELECT_FIRST = "Select a project first.";

/** The selected row reduced to exactly what the ten gates branch on. */
export interface SelectedProject {
  id: string;
  name: string;
  approvalState: number | null;
  statusName: string | null;
  /** From the `Project States` lookup, not from the project row. */
  statusOrder: number | null;
  countryName: string | null;
  spoSharepointUrl: string | null;
  spoTeamsUrl: string | null;
}

export interface CommandBarContext {
  selected: SelectedProject | null;
  /** `DataSourceInfo(Projects, CreatePermission)` — answered by the server. */
  canCreate: boolean;
  /** `RecordInfo(record, EditPermission)` — per record, from the server. */
  canEditSelected: boolean;
  userMail: string | null;
  /** `vsb_EnvironmentName` as the environment variable holds it (`gblEnvironmentName` in the canvas). */
  environmentName: string | null | undefined;
  /** The environment variables have been answered (`useSession().envVarsReady`). */
  environmentKnown: boolean;
}

/** The `vsb_EnvironmentName` value of the Budgeting environment, where Simulate is not offered (D192). */
export const BUDGETING_ENVIRONMENT = "Budgeting";

/**
 * `vsb_EnvironmentName` = `Budgeting`, ignoring letter case and surrounding spaces (as Power Fx's `=` on text and the
 * Production console gate, D164, both do).
 */
export function isBudgetingEnvironment(name: string | null | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === BUDGETING_ENVIRONMENT.toLowerCase();
}

/**
 * Whether Simulate is on the command bar. DIVERGENCE (product owner, 17 Dec 2026, D192): the canvas shows it to everyone
 * (`ItemVisible: true`, the live formula, see below); the code app also hides it where `vsb_EnvironmentName` is `Budgeting`.
 * The two conditions are ANDed: the canvas condition (`true`) stays, and the environment must not be Budgeting.
 *
 * The variable loads in the background, so until it has been answered the button is HIDDEN: a Budgeting user never sees it
 * flash or click it. If the read fails there is no environment name and the button shows (a failed read must not take
 * Simulate away everywhere).
 */
export function simulateVisible(args: { environmentName: string | null | undefined; environmentKnown: boolean }): boolean {
  const canvasVisible = true; // `ItemVisible: true` — the live canvas formula
  return canvasVisible && args.environmentKnown && !isBudgetingEnvironment(args.environmentName);
}

/**
 * The ten commands, with the canvas's gates.
 *
 * The subtlety worth naming: Edit Project and Edit Costs are gated on **selection only**.
 * Lacking edit rights changes the *label* to "View Project" / "View Costs" and the icon to
 * `ReadingMode` — it does not disable the command. Getting that backwards is what the
 * label-degradation test exists to catch.
 */
export function commandBarState(ctx: CommandBarContext): Record<CommandKey, CommandState> {
  const {
    selected, canCreate, canEditSelected, environmentName, environmentKnown,
  } = ctx;

  const has = Boolean(selected);
  const bothSpoUrls = Boolean(selected?.spoSharepointUrl && selected?.spoTeamsUrl);
  const isCroatia = selected?.countryName === "Croatia";

  const st = (
    key: CommandKey, visible: boolean, enabled: boolean,
    label: string, icon: string, reason?: string,
  ): [CommandKey, CommandState] => [
    key, { key, visible, enabled, label, icon, ...(enabled ? {} : { reason }) },
  ];

  return Object.fromEntries([
    st("addProject", true, canCreate, "Add Project", "Add", "You cannot create projects."),
    st(
      "editProject", true, has,
      canEditSelected ? "Edit Project" : "View Project",
      canEditSelected ? "Edit" : "ReadingMode",
      SELECT_FIRST,
    ),
    st(
      "editCosts", true, has,
      canEditSelected ? "Edit Costs" : "View Costs",
      canEditSelected ? "Edit" : "ReadingMode",
      SELECT_FIRST,
    ),
    st(
      "deleteProject", true,
      // An approved project cannot be deleted, whatever your privileges.
      has && canEditSelected && selected?.approvalState !== APPROVAL_STATE.approved,
      "Delete Project", "Delete",
      !has
        ? SELECT_FIRST
        : selected?.approvalState === APPROVAL_STATE.approved
          ? "An approved project cannot be deleted."
          : "You do not have permission to delete this project.",
    ),
    // `ItemVisible: true` and `ItemEnabled: Not(IsBlank(locDetailsListRowKey))` — the LIVE
    // formulas; the allow-list/permission/cluster-order checks beside them are commented out
    // in the canvas source. The real validation runs at launch time: see `simulateGate`.
    // Visibility also needs the environment not to be Budgeting (D192): see `simulateVisible`.
    st(
      "simulateProject", simulateVisible({ environmentName, environmentKnown }), has,
      "Simulate", "Play", SELECT_FIRST,
    ),
    st(
      "viewSharepoint", isCroatia, has && bothSpoUrls,
      "View Sharepoint Site", "View",
      has ? "This project has no SharePoint site yet." : SELECT_FIRST,
    ),
    st(
      "viewTeams", isCroatia, has && bothSpoUrls,
      "View Teams", "View",
      has ? "This project has no Teams site yet." : SELECT_FIRST,
    ),
    // "Show Project Overview (Beta)" / "Show Portfolio Overview (Beta)" are REMOVED (PO, 28 Oct
    // 2026): the live canvas does not offer them, so neither does this app.
    st("viewDashboardFunctionality", true, true, "Dashboard", "BIDashboard"),
  ]) as Record<CommandKey, CommandState>;
}

/* ═══════════════════════════════════════════════════════ the Simulate launch ══ */

/**
 * `simulateProject`'s `OnSelect`, transcribed verbatim (both `Notify` strings and their order):
 *
 * ```
 * With(
 *     { varProjectRecord: LookUp(Projects, …), varBaseCaseRecord: LookUp('Base cases', …) },
 *     Set(gblRecordSelectedProject, …);
 *     If(
 *         Not(And(
 *             Or(varProjectRecord.Technology = Technology.Wind, varProjectRecord.Technology = Technology.PV),
 *             varProjectRecord.'Cluster State'.Order >= 1,
 *             varProjectRecord.'Cluster State'.Order <= 5
 *         )),
 *         Notify("Simulation is supported only for Wind/PV …", NotificationType.Warning),
 *         IsBlank(varBaseCaseRecord),
 *         Notify("Base data missing: …", NotificationType.Warning),
 *         Launch(gblAnalyticsAppLaunchUrl, {projectId: …})
 *     )
 * )
 * ```
 *
 * Both `With` scope variables are evaluated EAGERLY — Power Fx resolves every named value
 * before the body runs — so the canvas always looks up `varBaseCaseRecord` on every Simulate
 * click, even when the technology/cluster check is about to fail and the result goes unused.
 * The caller (`Screen.tsx`) reproduces that: it fetches `hasBaseCase` before calling this,
 * rather than short-circuiting the read when the first check alone would already block.
 */
export const SIMULATE_MSG = {
  /** `Not(And(Or(Technology=Wind,Technology=PV), Order>=1, Order<=5))`. */
  unsupportedTechnologyOrCluster:
    "Simulation is supported only for Wind/PV projects in Clusters 1 to 5. Cluster 6, Draft, " +
    "Inactive, Abandoned, and BESS projects are not supported.",
  /** `IsBlank(varBaseCaseRecord)` — no 'Base cases' row for this project. */
  baseDataMissing:
    "Base data missing: The current VSB Cloud inputs do not produce a valid financial result " +
    "for the selected project. Please review and adjust your inputs to allow for a successful " +
    "financial result before using the simulation functionality.",
} as const;

/**
 * NEW — no canvas equivalent (rule 7). The canvas `Launch(gblAnalyticsAppLaunchUrl, …)` could not fail in a
 * way the user saw, and its two lookups could not fail visibly either.
 */
export const SIMULATE_NEW_MSG = {
  /** The Analytics app url could not be built (the environment variable or the session is missing). */
  notConfigured: "Simulation is not configured for this environment.",
  /** Completes "Could not …." through `userErrorText` when the Base cases or cluster state read fails. */
  checkFailedAction: "check this project for simulation",
} as const;

export type SimulateGateResult = { ok: true } | { ok: false; message: string };

/**
 * The `If(...)` body above, as a pure function. `technology` is the LABEL
 * (`"Wind"` / `"PV"`), matching `ProjectRow.technology` — any other label, including `null`,
 * fails the first check exactly as `Or(Technology = Wind, Technology = PV)` does for BESS,
 * Hybrid, Hydrogen, Hydro and Substation projects.
 */
export function simulateGate(args: {
  technology: string | null | undefined;
  clusterStateOrder: number | null | undefined;
  hasBaseCase: boolean;
}): SimulateGateResult {
  const supportedTechnology = args.technology === "Wind" || args.technology === "PV";
  const order = args.clusterStateOrder ?? 0;
  if (!(supportedTechnology && order >= 1 && order <= 5)) {
    return { ok: false, message: SIMULATE_MSG.unsupportedTechnologyOrCluster };
  }
  if (!args.hasBaseCase) {
    return { ok: false, message: SIMULATE_MSG.baseDataMissing };
  }
  return { ok: true };
}

/* ════════════════════════════════════════════════ dialogs and notifications ══ */

/**
 * `cmp_Project_PopUp_ConfirmationDeleteProject`, transcribed.
 *
 * The canvas description double-quotes the project name INSIDE the sentence
 * (`$"...the project ""{Name}""?"`), which renders as `the project "Foo"?`. The success
 * notification quotes it with single quotes instead. Both spellings are the canvas's and both
 * are kept.
 */
export const DELETE_DIALOG = {
  /** `cmp_Project_PopUp_ConfirmationDeleteProject.Title` — verbatim. */
  title: "Delete project?",
  /** `.Description` — verbatim, including the inner double quotes. */
  description: (name: string): string =>
    `Are you sure you want to delete the project "${name}"?`,
  /** `.ConfirmButtonText` — verbatim. NOT "Delete project". */
  confirmText: "Delete",
  /** `.CancelButtonText` — verbatim. */
  cancelText: "Cancel",
} as const;

/**
 * What the user is told after a delete.
 *
 * SOURCE DEFECT: the canvas error string says **"Permit"** where the record is a project —
 * a copy/paste from the Planning screen (`"Error: Permit could not be deleted. "`). Corrected
 * here, with the canvas wording kept reachable as `deleteMessagesCanvasParity` so the decision
 * is reversible; a test pins both halves.
 *
 * The canvas also concatenates `FirstError.Source`, `FirstError.Message` and
 * `FirstError.Details.HttpResponse` into the message the user reads. That is dropped from the
 * user-facing string and goes to `trace()` instead — an HTTP response body is not a sentence.
 */
export function deleteMessages(name: string): { success: string; error: string } {
  return {
    success: `The project '${name}' was successfully deleted!`,
    error:
      "Error: Project could not be deleted. It may have dependent records, " +
      "or you may lack the privilege.",
  };
}

/** The canvas strings exactly, including the wrong entity name. */
export function deleteMessagesCanvasParity(name: string): { success: string; error: string } {
  return {
    success: `The project '${name}' was successfully deleted!`,
    error: "Error: Permit could not be deleted. ",
  };
}

/**
 * `con_Main_PopUp_Common_Generators_PreventTotalCapacity_Information_2` — the cost-module lock.
 *
 * Not a confirmation: one `Close` button and no destructive action, which is why it is its own
 * dialog rather than a `ConfirmDialog`.
 *
 * The bullet glyph is presentation. The canvas labels carry it in the string
 * (`"• Milestones"`), but `costModuleLock` returns the section names so the list can be
 * rendered as a real list and read correctly by a screen reader; `bullet()` puts the glyph back
 * for anywhere that needs the canvas string literally.
 */
export const COST_LOCK = {
  /** `txt_PopUp_Common_Generators_PreventTotalCapacity_Title_2.Text` — verbatim. */
  title: (projectName: string): string => `Cost Module (${projectName})`,
  /** `lbl_ProjectRevenues_DisplayProjectBodyRightContent_Balancing_Price_VisibilityMessage_45.Text`. */
  intro: "Cost module is locked. To unlock it, please complete the following sections:",
  /** `..._VisibilityMessage_47` … `_50` — the glyph is part of the canvas string. */
  bullet: (section: string): string => `• ${section}`,
  /** `btn_PopUp_Common_Generators_PreventTotalCapacity_Information_Close_2.Text` — verbatim. */
  close: "Close",
} as const;

/**
 * The two SPO notifications, from the command bar's own `Notify` calls.
 *
 * Both are unreachable through the command bar as the canvas gates it — `ItemEnabled` already
 * requires BOTH urls to be non-blank — so they are the handler's own second guard. Transcribed
 * and kept for exactly that reason: the gate and the guard disagreeing is how the canvas ends
 * up with an enabled command that does nothing.
 */
export const SPO_MSG = {
  /** command bar `ViewSharepoint` → `Notify(...)` — verbatim. */
  noSharepoint: "For this Project, No Sharepoint site is available.",
  /** command bar `ViewTeams` → `Notify(...)` — verbatim. */
  noTeams: "For this Project, No Teams channel is available.",
} as const;

/** The report link could not be built because its environment variable is unset. */
export const REPORT_UNAVAILABLE =
  "This report is not configured for this environment.";

/**
 * NEW — no canvas equivalent.
 *
 * The canvas `Launch()` of another app could not fail in a way the user saw. Opening a tab of
 * this app can: the player URL has to be derivable from `IContext.app.appUrl` or the current
 * location, and a host that supplies neither leaves nothing to open.
 */
export const OPEN_FAILED =
  "This could not be opened in a new tab. Please select the project again and retry.";

/**
 * NEW, no canvas equivalent (rule 7). What the Project Manager chip says while the person's name is
 * being looked up, or when the lookup finds nobody or fails: the filter is applied either way, so it
 * is always visible.
 */
export const MANAGER_MSG = {
  unknown: "Selected project manager",
} as const;

/**
 * NEW, no canvas equivalent (rule 7, CONVENTIONS rule 19). The four lists the filters draw from. A failed
 * read of one of them used to look like an empty list; these name which list failed.
 */
export const FILTER_LIST_WHAT = {
  countries: "The country list",
  areas: "The area list",
  states: "The status list",
  managers: "The project manager search",
} as const;

export type FilterListName = keyof typeof FILTER_LIST_WHAT;

/**
 * The messages for the filter lists whose read failed, in a fixed order. `describe` turns an error and the
 * list's name into the user's sentence (the screen passes `userLoadErrorText`), so this stays pure.
 * A list with no error (`null` / `undefined`) has no message.
 */
export function filterListLoadMessages(
  errors: Partial<Record<FilterListName, unknown>>,
  describe: (error: unknown, what: string) => string,
): { name: FilterListName; text: string }[] {
  const order: FilterListName[] = ["countries", "areas", "states", "managers"];
  return order
    .filter((name) => errors[name] !== null && errors[name] !== undefined)
    .map((name) => ({ name, text: describe(errors[name], FILTER_LIST_WHAT[name]) }));
}

/**
 * Canvas hover texts that the first build left out (PO-014), verbatim from the live canvas
 * `Project Main Screen.pa.yaml` (solution published 2026-10-15). Shown as a native `title`.
 *
 * Deliberately NOT carried: the command bar's `Tooltip: ="Home screen navigation"` is a copy-paste
 * from another screen (SOURCE DEFECT: the same text sits on the Revenues grid), and the logo's
 * `VSB Cloud` belongs to the shared header.
 */
export const HOVER_TEXT = {
  /** `lbl_Main_Project_Overview_Context_Filter_ProjectKeyword.Tooltip` — verbatim. */
  project: "Search (Project name, Short Name, ID)",
  /** `pcf_Main_Project_Overview_Context_Filter_ProjectManager.Tooltip` — verbatim. */
  projectManager: "Search for project manager",
  /** `psf_MainScreen_DetailList_Container_FluentDetailsList.Tooltip` — verbatim. */
  grid: "Project overview list",
} as const;

/** Whether a stored address may be handed to `window.open` (PO-027, R-9). Defined in `@/domain/url` since D157 (the header shares it). */
export { isOpenableUrl } from "@/domain/url";

/* ══════════════════════════════════════════════════════════════════ paging ══ */

/** The canvas page size — `colFiltersOverview.PageSize`. */
export const PAGE_SIZE = 200;

export interface PageState {
  /** 1-based. */
  page: number;
  pageSize: number;
  totalRows: number;
  /**
   * The server's own page count, when it knows better than `ceil(total / size)`.
   *
   * `loadProjectPage` pages ONE continuous sequence (named rows, then blank ones), so the
   * count is the canvas `RoundUp(TotalRows / PageSize)` (D45). It still sends its own figure
   * because, once the walk reaches the end of the data, that page is the last page whatever a
   * stale or capped `@odata.count` says (D44). Left out, the even division applies.
   */
  totalPages?: number;
}

/**
 * `RoundUp(total / size, 0) + If(total = 0, 1, 0)` — the canvas shows "Page: 1 from 1" for an
 * empty list rather than "from 0".
 */
export function totalPages(totalRows: number, pageSize = PAGE_SIZE): number {
  if (pageSize <= 0) return 1;
  return totalRows === 0 ? 1 : Math.ceil(totalRows / pageSize);
}

/**
 * Clamp a page number for DISPLAY only: a non-finite or sub-1 page becomes 1, a page past the
 * last one becomes 1, anything in range passes through floored.
 *
 * Where it is actually used: `pagerLabels` alone, and only to build the `Page: X from Y`
 * caption. It is NOT used to decide whether Next is available: Dataverse caps `@odata.count`
 * at 5000, so past that the count would under-report the page total, whereas the skip token
 * the server hands back is always the truth. See `data/client.ts` → `countedPage`.
 *
 * DIVERGENCE: the canvas sends an out-of-range page back to page 1; this app shows the LAST
 * page instead, and leaves the out-of-range number in the URL. The canvas Apply handler
 * (`but_Main_Project_Overview_Context_Filter_Apply.OnSelect`, `Project Main Screen.pa.yaml`
 * line 1605) computes, verbatim:
 *
 *     adjustedPage: If(
 *         currentPage > Value(
 *             RoundUp(
 *                 totalRows / pageSize,
 *                 0
 *             ) + If(
 *                 totalRows = 0,
 *                 1,
 *                 0
 *             )
 *         ),
 *         1,
 *         currentPage
 *     )
 *
 * and writes it back with `UpdateIf(colFiltersOverview, true, {… Page: adjustedPage})`, so the
 * canvas genuinely NAVIGATES to page 1. Here `Screen.tsx` passes `page?.page ?? criteria.page`
 * — the page `loadProjectPage` actually SERVED, which `countedPage` already clamped to the last
 * existing page because its walk stops when the data runs out. So the `page > pages` branch
 * below is unreachable through the UI: `?p=999` on a 6-page list renders page 6, keeps `p=999`
 * in the URL, and re-walks to the end every time that link is opened.
 *
 * The branch is kept deliberately as a cheap guard for any caller that is NOT pre-clamped;
 * deleting it would make a future regression silent. Changing the app to match the canvas is a
 * product decision under CONVENTIONS rule 8 — see `ProjectDocs/app-docs/02-OPEN-DECISIONS.md`.
 */
export function clampPage(
  page: number,
  totalRows: number,
  pageSize = PAGE_SIZE,
  pages = totalPages(totalRows, pageSize),
): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return page > pages ? 1 : Math.floor(page);
}

/** `Total Rows: 1129` and `Page: 1 from 6`. */
export function pagerLabels(state: PageState): { totalRows: string; page: string } {
  const pages = state.totalPages ?? totalPages(state.totalRows, state.pageSize);
  return {
    totalRows: `Total Rows: ${state.totalRows}`,
    page: `Page: ${clampPage(state.page, state.totalRows, state.pageSize, pages)} from ${pages}`,
  };
}

/**
 * Whether the pager shows at all.
 *
 * `con_Main_Project_Overview_Context_Filter_Pagination_Buttons.Visible =
 *  If(First(colFiltersOverview).TotalPages > 1, true, false)` — a single page of results has no
 * pager and no "Page: 1 from 1" caption, which is what the filtered screenshot shows:
 * `Total Rows: 1` on its own, with the whole control strip gone rather than greyed.
 *
 * `Total Rows` is a separate label and stays visible either way.
 */
export function isPagerVisible(state: PageState): boolean {
  return (state.totalPages ?? totalPages(state.totalRows, state.pageSize)) > 1;
}

/**
 * Drop the deleted row out of the page already on screen, and decrement its total.
 *
 * The canvas did `Refresh(Projects)` and then re-ran the whole filter by invoking another
 * control's handler (`Select(but_..._Filter_Apply)`). Here the cached page is patched directly
 * and the subtree invalidated behind it; without the `totalRows` decrement the footer keeps
 * reading the pre-delete count for as long as the refetch takes, which reads as a failed
 * delete.
 *
 * Returns `page` unchanged when the row is not on it, so a stale cache entry is not rewritten
 * with a fabricated count.
 */
export function applyOptimisticDelete<T extends { rows: { id: string }[]; totalRows: number }>(
  page: T,
  deletedId: string,
): T {
  const rows = page.rows.filter((r) => r.id !== deletedId);
  if (rows.length === page.rows.length) return page;
  return { ...page, rows, totalRows: Math.max(0, page.totalRows - 1) };
}

/* ══════════════════════════════════════════════════ URL serialisation ══ */

export interface Criteria {
  filter: ProjectFilter;
  sort: SortState;
  /** 1-based. */
  page: number;
}

export const DEFAULT_CRITERIA: Criteria = {
  filter: EMPTY_FILTER,
  sort: DEFAULT_SORT,
  page: 1,
};

/**
 * Search-parameter names. Short, because they end up in URLs people paste to each other,
 * and frozen, because a rename silently invalidates every link already sent.
 */
const PARAM = {
  keyword: "q",
  projectManagerId: "pm",
  countryId: "c",
  areaId: "a",
  technology: "t",
  capacity: "cap",
  capacityOperator: "capop",
  clusterStateId: "st",
  sortCol: "sort",
  sortDir: "dir",
  page: "p",
} as const;

const isCapacityOperator = (v: string): v is CapacityOperator =>
  (CAPACITY_OPERATORS as readonly string[]).includes(v);

/**
 * Read the criteria out of a query string.
 *
 * Every field is validated, never trusted: a hand-edited URL is untrusted input that would
 * otherwise reach `$orderby` and `$filter`. Nothing here can throw — a bad link must render
 * the default list, not an error boundary.
 */
export function parseCriteria(params: URLSearchParams): Criteria {
  const s = (k: string): string => params.get(k) ?? "";
  const id = (k: string): string | null => s(k).trim() || null;

  const capacity = s(PARAM.capacity).trim();
  const rawOperator = s(PARAM.capacityOperator).trim();

  const filter: ProjectFilter = {
    keyword: s(PARAM.keyword),
    projectManagerId: id(PARAM.projectManagerId),
    countryId: id(PARAM.countryId),
    areaId: id(PARAM.areaId),
    technology: technologyValue(s(PARAM.technology)),
    capacity,
    capacityOperator: isCapacityOperator(rawOperator) ? rawOperator : "",
    clusterStateId: id(PARAM.clusterStateId),
  };

  // A capacity with no usable operator is a filter that silently does nothing.
  if (capacity && filter.capacityOperator === "") {
    filter.capacityOperator = resolveCapacityOperator(capacity, "") ?? "";
  }
  // An area without a country is unreachable through the UI, so the link is malformed.
  if (!filter.countryId) filter.areaId = null;

  const page = Number.parseInt(s(PARAM.page), 10);
  return {
    filter,
    sort: { col: resolveSortColumn(s(PARAM.sortCol)), asc: s(PARAM.sortDir) !== "desc" },
    page: Number.isFinite(page) && page >= 1 ? page : 1,
  };
}

/**
 * Write the criteria back, omitting everything at its default so a pristine list has a clean
 * URL rather than eleven empty parameters.
 */
export function serialiseCriteria(c: Criteria): URLSearchParams {
  const p = new URLSearchParams();
  const put = (k: string, v: string | null | undefined) => {
    if (v !== null && v !== undefined && v !== "") p.set(k, v);
  };

  // The keyword is written EXACTLY as typed. The URL is the only store of the criteria and the
  // search box reads its value back from it (`useCriteria`), so trimming here erased every
  // trailing space on the keystroke that typed it: "Wind Park" could only be typed as "WindPark".
  // The canvas keeps `Self.Value` raw (`ProjectKeyword: Self.Value`); the query trims for itself
  // (`keywordClause`), so a space never reaches the `$filter`.
  put(PARAM.keyword, c.filter.keyword);
  put(PARAM.projectManagerId, c.filter.projectManagerId);
  put(PARAM.countryId, c.filter.countryId);
  put(PARAM.areaId, c.filter.areaId);
  put(PARAM.technology, c.filter.technology === null ? "" : String(c.filter.technology));
  put(PARAM.capacity, c.filter.capacity.trim());
  // Only meaningful alongside a capacity.
  if (c.filter.capacity.trim()) put(PARAM.capacityOperator, c.filter.capacityOperator);
  put(PARAM.clusterStateId, c.filter.clusterStateId);

  if (c.sort.col !== DEFAULT_SORT.col) put(PARAM.sortCol, c.sort.col);
  if (!c.sort.asc) put(PARAM.sortDir, "desc");
  if (c.page > 1) put(PARAM.page, String(c.page));

  return p;
}

/* ═════════════════════════════════════════════════ project manager picker ══ */

export interface PersonOption {
  /** The Entra object id — what `_vsb_projectmanager_value` holds. */
  id: string;
  label: string;
  mail: string | null;
}

/**
 * Which loaded people match what was typed.
 *
 * Word-wise, not one substring: typing "Shakti Singh" must match both "Shakti Singh" and
 * "Singh Rajput, Shakti (external)", and the surname-first form fails a plain
 * `includes("shakti singh")`. So every typed word must appear somewhere in the name or the
 * mail, in any order.
 *
 * An empty query returns nothing: the suggestion panel opens only once something is typed,
 * never as a click-to-browse-everyone list.
 */
export function filterPeople(
  people: readonly PersonOption[],
  query: string,
  limit = 8,
): PersonOption[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return people
    .filter((p) => {
      const haystack = `${p.label} ${p.mail ?? ""}`.toLowerCase();
      return words.every((w) => haystack.includes(w));
    })
    .slice(0, limit);
}
