# Open decisions — Project Costs code app

Each item is something the rebuild has already had to take a position on, where the position
is visible in one place and reversible. Nothing here is a blocker for the Contracts slice;
all of it has to be settled before anything goes to UAT.

Format: **what was decided** · why · where it lives · what changes if you decide otherwise.

---

## D1 · Command greying: the SDK has no `DataSourceInfo` / `RecordInfo`

**Decided (provisionally): commands are enabled, the server refuses, and a 403 becomes a
clear message.** `src/platform/privileges.ts`

**SETTLED FOR GO-LIVE (30 Nov 2026), option (a) accepted.** Decided in the open-decisions review
(HP-1 of `delivery-docs/decisions/18-HIGH-PRIORITY-DECISIONS-REPORT-2026-11-30.md`); product-owner confirmation to be noted here when given.
- **Kept:** commands stay enabled and Dataverse refuses (the 403 becomes the existing "You do not have permission to …" message). D5 and D12 follow this decision; D5 is therefore also accepted for go-live (the Delete command still receives `canWrite`).
- **Changed (DIVERGENCE):** the header's Permissions row no longer reads "Can edit Project" for every selected project. `serverEnforcedProvider` now says `answersPerRecord: false`, and `headerRules.projectPermissionLabel` returns `undefined`, so `App.tsx` omits the row on every screen. A provider that answers (option b or c) gets the canvas texts back with no other change (UT-HEADER-016, UT-HEADER-018).
- **Not decided, scheduled after go-live:** options (b) role matrix and (c) Custom API, decided **together with D6** (the same Custom API would also make the Contract save atomic). Until then D6 stays an accepted risk: a Contract save is three requests and can half-apply; messages and retry reduce, not remove, it.
- **Rollback:** restore `answersPerRecord` removal in `privileges.ts` (the row then reads "Can edit Project" again).

The canvas app greyed out commands from the platform's own answer:

```
ItemEnabled: DataSourceInfo('BoP Projects Contracts', DataSourceInfo.CreatePermission)
ItemEnabled: And(Not(IsBlank(rec)), RecordInfo(rec, RecordInfo.EditPermission))
```

`@microsoft/power-apps` 1.3.1 has **no equivalent**. `DataClient` gives CRUD plus
`executeAsync`, and `executeAsync` accepts only two Dataverse request shapes:
`getEntityMetadata` and `customapi`. `RetrievePrincipalAccess` is a Web API *function* (GET
with parameters), so it is not reachable through the `customapi` action path, and table
metadata describes which privileges **exist**, not which ones the caller **holds**.

Nothing can be wrongly *allowed* — Dataverse still enforces. What is lost is the pre-emptive
greying, so a user without rights learns on click rather than on sight.

**The alternatives, both one file away:**

| | What it buys | What it costs |
|---|---|---|
| A role→table matrix read at bootstrap | pre-emptive greying, fast | the app holds a second opinion about security that can drift from the server's |
| A Dataverse Custom API returning the caller's effective privileges | correct **and** pre-emptive | a solution component someone has to build and deploy |

**Needed from you:** which of the three. If it is the Custom API, it should be scoped now,
because five screens will want it.

**Addendum (5 Nov 2026) — the header's Permissions row.** The PM `cmp_Header` user menu carries a
`permissions` row, `If(gblCurrentUser.CanEditSelectedProject, "Can edit Project", "Can view
Project")`, where the flag is the same `DataSourceInfo` / `RecordInfo` pair, set in each screen's
`OnVisible`. Ported 5 Nov 2026 (`components/headerRules.projectPermissionLabel`, `App.tsx`): the
text goes through the same `PrivilegeProvider` seam, so under option (a) every selected project
reads "Can edit Project" — including for a user Dataverse would refuse, who learns on click, as
with every command today. It reads "Can view Project" with no project selected (the project list,
New Project, Application Settings), as the canvas does before any project screen sets the flag.
The row becomes truthful per record the moment this decision picks the role matrix or the Custom
API; nothing in the header changes then. The Cost app's `cmp_Header` has no such row, so the Cost
screens do not show it.

---

## D2 · The BoP standard-assumption margin: Fabric SQL or Dataverse?

**Decided (provisionally): read it from Dataverse.**
`src/data/contracts.ts` → `findBopStandardAssumption`

The canvas app seeds a new Development or Construction contract's margin from the **Fabric SQL
mirror**:

```
ClearCollect(colBoPStandardContractsFabric,
  Filter('Assumptions BoP Contracts', countryname = …, technology = …))
```

via connection reference `vsb_VSBCloudFabricSQL`, with the server, database and table name all
coming from environment variables (`vsb_FabricSQLServer`, `vsb_FabricSQLDatabase`,
`vsb_AssumptionsBoPContracts`).

The same data is in Dataverse as `vsb_bopcontractsstandardassumptionses`. Reading it there:

- drops the premium SQL connector and its connection reference from the code app entirely;
- drops the environment-variable indirection, which a code app data source cannot express
  anyway — a code-app data source is bound at design time, so dev and prod would need
  different bindings;
- gives fresher numbers, because the Fabric copy lags by `vsb_FabricSyncDelayMinutes`.

**Needed from you:** is the Fabric copy ever *deliberately* different from Dataverse? If yes,
this has to go back onto the SQL connector and the dev/prod binding problem needs an answer.

---

## D3 · The `Margin = No` calculation (source defect C-6)

**Decided: fixed, and the canvas behaviour kept as a testable twin.**
`src/features/contracts/rules.ts` → `totalCostOfContract` /
`totalCostOfContractCanvasParity`

The canvas `Total cost of contract` calculation adds the fixed margin **even when Margin is
set to No** — the `Margin = No` branch is byte-identical to the fixed-value branch. It is
masked while a user toggles the radio (that handler zeroes the field), but reachable on Edit of
a stored row, and on a NEW contract seeded from a standard assumption whose `marginvalue` is
non-zero while its `margin` flag is not set.

Second half of the same defect: the percentage branch has no `else`, so a non-numeric
percentage silently yields `Blank()` and wipes the stored total.

**This changes stored numbers.** UT-CON-029 and UT-CON-030 pin both behaviours, so the
difference is one line to flip.

**Needed from you:** confirm the fix, or say "parity" and we ship the defect knowingly.

---

## D4 · Blank required fields now say why (divergence D-4)

**Decided: diverged.** `src/features/contracts/rules.ts` → `contractErrors`

Every canvas `*_ErrorMessage.Visible` requires `Not(IsBlank(field))`, so a required field left
empty showed **no message** while still disabling Save. The user got a greyed-out Save button
and no explanation. The rebuild reports `"Input must not be blank"`.

Low risk, but it is a visible difference in a parity test, so it is recorded.

---

## D5 · Delete gated on Delete permission, not Edit (source defect D-5)

**Decided: the seam exists, the canvas behaviour is still what ships.**
`src/features/contracts/rules.ts` → `contractCommands`

`cmd_Contracts_CommandBar.Items` gates the **Delete** command on
`RecordInfo(rec, RecordInfo.EditPermission)`. A user who may edit but not delete sees Delete
enabled and gets a 403 from the server. `contractCommands` takes `canDelete` separately, so
passing the real answer fixes it — but under D1 there is no real answer to pass yet, so today
it receives the same value as `canWrite`.

Resolves itself once D1 is settled.

---

## D6 · Contract save is not transactional

**Decided: unchanged from the canvas app, and called out rather than inherited silently.**
`src/features/contracts/hooks.ts` → `useSaveContract`

A contract save is three separate requests: write the contract, delete its old DevCo links,
create the new ones. An interruption between them leaves the contract saved with the wrong
links. The canvas app had exactly the same exposure (`Patch` … `RemoveIf` … `Patch`), and the
SDK's `DataClient` has no changeset API, so making it atomic needs a Dataverse Custom API.

**Needed from you:** is this worth a Custom API? It is the same answer as D1's third option,
so the two should be decided together.

---

## D7 · Payment date stays free text

**Decided: kept as text.** `src/features/contracts/Screen.tsx`, the payment-target panel

`vsb_paymentdate` on `vsb_BoPContractsPaymentTargets` is an **`nvarchar`** column, not a date,
and the canvas control is a `TextInput` with an `MM/YYYY` placeholder. Substituting a date
picker would change the stored format and make existing rows incomparable with new ones.

The `MM/YYYY` format check and the "must be later than the project start" check are both
ported exactly (UT-CON-044 … UT-CON-049).

**Worth raising separately:** a date stored as text cannot be sorted, filtered or reported on
in Fabric without parsing. Changing the column type is a schema decision with a data migration
behind it, so it is not this project's call — but somebody should own it.

---

## D8 · InfoCenter opens in a new tab

**Decided: diverged.** `src/components/AppHeader.tsx`

The canvas Help menu used `Launch(gblInfoCenterLaunchUrl, Blank(), LaunchTarget.Replace)`,
which navigates the app away and discards anything unsaved in an open panel. A new tab is
strictly safer. Trivial to revert.

---

## D9 · "Report a problem" does not file anything yet (source defect B-1)

**Decided: the panel is honest about it.**
`src/features/report-problem/ReportProblemPanel.tsx`

The canvas Save button's entire body is commented out, including both notifications, so the
panel closes and the user believes a bug was filed. The flow `ReportDevOpsBug` **does exist in
the solution** — it is the only flow the Cost app references at all — so re-enabling it is a
decision, not a build.

Until then the panel shows the captured technical detail and offers "Copy report" rather than a
Save that does nothing. `onSubmit` is where the flow call goes.

**Needed from you:** re-enable the flow, or replace it with something else. Related: the
canvas `App.OnError` also has its `Notify` commented out, so today errors are silent
app-wide (B-4).

---

## D10 · Two constants the canvas save always writes

**Decided: copied unchanged.** `src/data/contracts.ts` → `contractPayload`

The canvas contract save always writes:

```
'BoP Standard Assumption Contract': Blank()
'Is Standard Contract':             No
```

…even when the margin **did** come from a standard assumption, and even though it separately
records `'Is Margin Standard Assumption?': locIsStandardAssumtions`. So the contract remembers
that a margin came from an assumption but never which one, and never identifies itself as a
standard contract.

That is probably deliberate — BoP standard contracts are created by the
`vsb_InitialP50StandardBoPContractsCreation` plugin, not by this screen — but it is worth
confirming, because the two fields disagree with each other.

---

## D11 · Screen1 and Screen2 are not ported

**Decided: dropped.**

Both are developer scratch screens, referenced by nothing except `_EditorState.pa.yaml`, so
they are unreachable in the canvas app too. `Screen1` still instances `cmp_Header` and
`cmp_ReportErrorRightPanel`, so it costs load time for nothing. Worth deleting from the canvas
app as well.

---

## D12 · Delete Project is disabled on the overview

**Decided: visible, permanently disabled, with a tooltip saying where to do it.**
`src/features/project-overview/Screen.tsx`

The Main Project Overview is now this app's landing screen, so its ten-command bar came with
it. Nine of those commands are serviceable here — `Edit Costs` navigates into the cost module,
and the rest are `Launch(url)` calls the canvas already made (the PM app deep-linked, the
Analytics app, the Power BI reports, SharePoint, Teams, the dashboard).

`Delete Project` is the exception. It removes a project row and everything hanging off it, and
its confirmation flow, its two notifications and its post-delete refresh all belong to Project
Management. Shipping a destructive action from the *Cost* app on the strength of a ported
`ItemEnabled` formula is not a call to make silently.

Its gate is still implemented and tested (`commandBarState`, UT-OV-049 — an approved project
cannot be deleted whatever your privileges), so enabling it is one line plus a mutation.

**Needed from you:** should the Cost app be able to delete projects at all? If yes, it also
needs an answer on D1, because the canvas gate reads `RecordInfo(record, EditPermission)`.

---

## D13 · Five gates in the skeleton disagreed with the canvas

**Decided: the canvas source wins, and each difference is marked `SKELETON FIX`.**
`src/features/project-overview/rules.ts`

The skeleton's `src/features/pm/project-main/rules.ts` is a careful piece of work and most of
it was reused verbatim. Five things in it did not match `Project Main Screen.pa.yaml`:

| | Skeleton | Canvas |
|---|---|---|
| keyword search, 4th field | `_vsb_countryarea_value` | `'Project ID'` (`vsb_name`) |
| Simulate visibility | `environmentName === "Dev"` | `User().Email in colAnalyticsAppUsers` |
| Dashboard, Portfolio Overview | gated on selection | no `ItemEnabled` — always enabled |
| `REPORT_VIEWERS` | 3 addresses not in the canvas, 3 missing | the 10 in `OnVisible` |
| SharePoint/Teams/PowerBI labels, icons | paraphrased | "View Sharepoint Site", "Show Project Overview (Beta)", … all icon `View` |

The first would have been a hard failure, not a cosmetic one: `contains()` on a GUID column is
a 400 against live Dataverse. The mock backend the skeleton tests against accepts it, which is
why its own suite is green.

Each is pinned by a test (UT-OV-005, 051, 057, 058, 053) so the difference is reviewable.

**Needed from you:** the two hard-coded address lists — `colReportViewers` (in the canvas
source) and `colAnalyticsAppUsers` (already an environment variable, `vsb_AnalyticsAppUsers`) —
should both be environment variables before go-live. Only one is.

## D14 · Administration and Project Management screens are built UI-first, not connected

> **Superseded.** Every Admin and PM screen is now connected (D18–D34). The six admin screens were then replaced on 22 Oct 2026 (D36).

**Decided (15 Oct 2026): their UI and pure rules are in the app now, and their data comes later.**
`src/features/admin/*`, `src/features/pm/*` (except `project-main`), `src/data/notConnected.ts`

The 16 Admin and PM screens follow this app's concept: Fluent v9, `@/components`, `@/theme/tokens`, `canvas.css`, verbatim canvas strings in `rules.ts`, and the app's own route table and rail.

- **No data is read or written yet.** Each screen's `hooks.ts` returns `notConnected(empty)`, and `Screen.tsx` shows `NotConnectedNotice` listing the tables to connect. Every write command is disabled.
- **There is no mock mode, and this is not one.** Lists are empty; nothing is invented.
- **Connecting a screen** is MIGRATION-STRATEGY steps 4 and 6:
  1. Register its `TABLES` with `pac code add-data-source`.
  2. Replace the `hooks.ts` body with queries over the generated services, via `data/client.ts`.
- **The query checklist** for each hook (table, filter, `$select`, writes) is in the JSDoc at the top of each `hooks.ts`.
- **Entity-set names** are in `src/data/dataverseNames.ts`, checked against `ProjectDocs/reference/dataverse-entities.json`. Two were corrected there:
  - `vsb_projectmemberdescriptionses`
  - `vsb_projectmemberses`

  Three are not in the reference and are marked `UNVERIFIED`.

**Needed from you:** the `pac` sign-in to VSBCloud_Dev, so the tables can be registered.

## D15 · Divergences and canvas mismatches found while building the D14 screens

None of these has been fixed silently. Each needs a decision before its screen is connected.

| # | Where | What | Current state |
|---|---|---|---|
| a | `app/navigation.ts` `ADMIN_NAV_ITEMS` | The canvas shows admin rail rows only when `Or(IsApplicationAdministrator, IsControllerOwnData)` is true. The app's `CurrentUser` does not load those role flags. | **Resolved 19 Oct 2026** (see D18): role-gated as in the canvas, with a local-run bypass. |
| b | `pm/finance/Screen.tsx` | With no rows, the canvas shows no category cards. | **Resolved D34:** the cards render from the Dataverse categories, only for a set, non-Draft cluster state, as the canvas. |
| c | `pm/generators/Screen.tsx` | The canvas nests BESS / Hydrogen / Substation under "Add Others". The app's `CommandBar` has no sub-menus. | Rendered flat after "Add Others" (`DIVERGENCE`). |
| d | `admin/admin-contract/rules.ts` | `CHOICE_ADMIN.bopContractTypes` is development 952850000 and construction 952850001. The real option set is None 952850000, Development 952850001, Construction 952850002 (`CHOICE_COST.bopContractTypes` is right). | Rule logic unchanged. **Fix before connecting.** |
| e | `pm/planning/rules.ts` | `MAX_LENGTH.cooperationDetails` is 55; the canvas counter uses `DefaultLongMaxLength` (300). | **Resolved 20 Oct 2026** (D31): 300, as the canvas and the column. |
| f | `pm/revenues/rules.ts` `pageLock` | The fifth bullet reads "• Cluster State"; the canvas reads "• Change the project status from Draft". It is shared with Finance. | **Resolved D33:** the canvas text (Finance shares it). |
| g | `pm/revenues/rules.ts` | `balancingYearOptions` offers 0–35; the canvas `colYearsForBalancingPriceDuration` offers 0–30. | **Resolved D33:** 0–30. |
| h | `admin/admin-gates-approvals/rules.ts` | `MSG.deleteChecklistTitle` is not the canvas text ("Delete Check List Approval Item?"). | The screen uses the canvas text from `SCREEN_LABELS`. |
| i | `admin/admin-cost/devexRules.ts` | `UNIT_ERROR` wording differs from the canvas label "{EUR\|PLN}/WTG only applicable for Wind". | Not shown yet. |
| j | Revenues, Production, Milestones, Finance | "Assumptions Revenues / Debt / Banks / KfW Tranche SQL" are Fabric SQL sources, not Dataverse tables. | Documented in each `hooks.ts`. How they connect is undecided (see D2). |

## D16 · Control labelling (aria-label + data-testid): what the gate cannot fix by itself

**Done (16 Oct 2026):** every interactive control in `ProjectCosts-CodeApp/src` now has an explicit
`aria-label` and a `data-testid` (`ProjectDocs/instructions/CONVENTIONS.md` rule 16). This is enforced by
`scripts/check-control-labels.mjs` / UT-LABELS, and the run reports 0 missing and 0 duplicates.
About 230 controls were fixed, and most of the test ids are canvas control names.

The open gaps below need a decision or a hand fix:

| # | Gap | Where |
|---|---|---|
| a | **The PCF grid renderer is outside the static check.** It builds its controls with the DOM API, and several have no `aria-label` and no `data-testid`: the account/subaccount +/− toggles, the "•••" actions button, the "Add" menu button and its items, the month-cell "Set as paid/unpaid" and "Comments" items, and Edit/Comment/Delete in `ActionDropdown.js`. Month-cell and comment-dot `aria-label`s carry bound data (amount, comment text). | `features/cost/capex-costs/pcf/ui/GridRenderer.js`, `ActionDropdown.js` |
| b | **Rule-2 deviations.** About 30 existing `aria-label`s are built from record data. They were left unchanged because tests and Tosca key on them, and each control now has a stable-id `data-testid`. They are listed by `npm run check:labels` (warnings). Decide whether to switch them to configuration captions. | `pm/project-main`, `cost/contracts`, `cost/periods`, `pm/{team,general-data,generators,checklist,production}`, all admin rails and tabs |
| c | **Per-row test ids that are not unique.** These are existing literal ids repeated on every row or card. They were not renamed, because existing values stay. Tosca can reach them only by position until a row id is appended, which would change ids existing modules use. | admin-capex-accounts, admin-contract, admin-gates-approvals, admin-cost, admin-default-checklists, admin-milestones (the same input id in every technology column), `pm/checklist` rows, `pm/revenues` individual-volume rows, `pm/planning` acquisition Edit, `pm/generators` WTG-card fields |
| d | **Older kebab ids where a canvas name exists,** for example `lease-start` / `opex-start` (`dte_…StartDate`), `lease-secured`, `opex-years`. They were kept. | `cost/periods/*` |
| e | **`aria-labelledby` instead of `aria-label`** on the Project Main manager suggestions and the Opex O&M card header, because the only caption there is bound data. Tosca may not resolve `aria-labelledby`, so confirm on a scan. | `pm/project-main`, `cost/periods/OpexScreen` |
| f | **New configuration labels with no canvas source**, used where the visible caption is data: "Select contract", "Expand account", "Payment target", "Select period", "Select cost". | `cost/contracts`, `cost/periods/*` |
| g | **Weak or inferred canvas names.** The CAPEX panel Save/Cancel names were inferred from position. The comment-filter controls are canvas defaults (`modernDropdown1`, `CheckboxCanvas1`). | `cost/capex-costs/*` |
| h | **Fluent `Switch` has no explicit `value`.** It is a checkbox underneath, so decide whether rule 3 covers it. | admin-cost, admin-default-checklists, admin-gates-approvals |

## D17 · Build-readiness audit (16 Oct 2026): what was fixed, and the consolidation backlog

**Done:**
- **Gates:**
  - `npm run verify` passes: typecheck 0 errors, lint warnings only, both label gates clean, 82 test files and 2,548 tests pass, and the build succeeds.
  - The new `check:power` gate runs first in `verify`, and `ProjectDocs/instructions/CONVENTIONS.md` now has a "Before pushing to DEV" checklist.
- **Fixed:**
  - Dates on Finance and Revenues were formatted with `toISOString()`, which stores the previous day east of UTC. Both now use `dateOnly`.
  - Contracts and Land Lease had no load-error state; both now render `EmptyState` on a failed read.
  - Seven unsafe optional-chaining lint warnings in tests.
- **De-duplicated, with no behaviour change:**
  - `bind`, `numberOf`, `money` and `idIn` (11 copies) are now in `data/odata.ts`.
  - `PlannedWrite`, `WritePlan`, `emptyPlan` and `refuse` (7 copies) are now in `data/writePlan.ts`, and `admin-cost/plan.ts` was removed.
  - A same-file twin of `isoToMonthYear` in capex rules was removed.
  - The dead `versionLabel` in `domain/session.ts` was removed.
- **Component kit:** the canvas field primitives moved from `features/cost/costing/Fields.tsx` to `components/CanvasFields.tsx` and are exported from `@/components`. That folder was imported by 18 files.
- **Dependencies:** removed the unused skeleton dependencies `zod`, `zustand` and `@tanstack/react-virtual`.

**Backlog — not changed, because each one alters rendered UI or the write path and needs a decision or a canvas check:**

| # | Item | Risk |
|---|---|---|
| a | **Two numeric libraries.** `domain/numeric.ts` and `domain/powerFxNumeric.ts` differ in behaviour: `undefined` vs `NaN`, and the locale source. Cost screens use one, Admin and PM the other. Pick one before Admin and PM are connected. | medium |
| b | **Option-set values re-declared in cost data and rules** instead of using `CHOICE_COST` / `CHOICE_PRODUCTION`: payer, distribution, aggregation, threshold, secured, period and contract type. | high (writes) |
| c | **`/businessunits(…)` owner binding hand-written about 45 times.** Some copies omit the field when there is no business-unit id; general-data, milestones and team write `null`. Add `owningBusinessUnitBind()` to `data/odata.ts` and settle omit vs `null`. | high (writes) |
| d | **No kit `DateField`.** Date entry is built four ways: Fluent `DatePicker`, `Input type=date`, `CostField type=date`, and a raw input. | medium (UI) |
| e | **No kit select.** There are five local Dropdown wrappers (generators, finance, planning, general-data, revenues). Extend `CostSelect` with `disabled`, `placeholder` and `{value,label}` options, then adopt it. | medium (UI) |
| f | **Page lock.** The banner is rendered 8 ways across the PM screens. `PAGE_LOCK_TITLE` has 8 copies, and grid-operator/planning have identical `pageLock` functions. Build one `PageLockNotice` plus a shared rule. | medium (UI) |
| g | **Info dialogs.** Four single-OK dialogs use a raw Fluent `Dialog` instead of the canvas-styled `ConfirmDialog`. Add an `InfoDialog` or a single-button mode. | medium (UI) |
| h | **Error notices.** Write errors appear in four styles (`.canvas-error`, two MessageBar variants, a custom div), and there are three error reds. Use one notice component and one token. | medium (UI) |
| i | **Admin and PM screens ignore `error`, and most ignore `isLoading`.** Fix each as part of connecting that screen (CONVENTIONS rule 19). | medium |
| j | **Opex and Land Lease copy `CommandBar` line for line**, and share about 100 lines of styles. Add a test-id prefix prop to `CommandBar` so the existing ids stay unchanged. | medium |
| k | **Four people pickers** (project-main, general-data, team, admin-gates). | medium-low |
| l | **Generators `PanelFooter` duplicates `PanelButtons`.** Add a `saveLabel` prop to `PanelButtons`. | low |
| m | **Small duplicates:** month-name arrays (5), `dd.mm.yy` formatters, `numericOr`, `canEditScope` (5), `charCounter` (3), and the project-states loader with its two query keys (two fetches). | low |
| n | **`milestones/rules.ts` `deriveNextDate` / `contractDates` use `toISOString()`.** The result is correct for UTC+ users only by accident; switch them to `dateOnly` when that screen is connected. | low now |
| o | **`pm/production/rules.ts` writes `vsb_startdate` as a full ISO timestamp.** The cost screens write `yyyy-mm-dd`. Check the column behaviour before connecting Production. | medium |
| p | **Remaining lint warnings (20):** 13 `only-export-components`, 4 `preserve-manual-memoization`, 2 `set-state-in-effect`, and 1 unused variable in vendored PCF code. These are behavioural refactors; do them alongside the screen they affect. | low |

## D18 · Admin Default Checklists (screen 001) redeveloped from the canvas YAML (19 Oct 2026)

> **Implementation replaced on 22 Oct 2026 (D36).** The decisions below still record the canvas analysis; the code is the RounakDev1 version.

Scope approved by the product owner: business rules, UI and docs. **No data connection yet**: the screen is still D14 "not connected", and the four tables below are not registered. Gap report: 69 requirements (37 covered, 20 partial, 3 missing, 9 wrong before this change). Flow and plugin effects come from `ProjectDocs/migration-plans/04-flow-inventory.md` (verified section).

**Decided with the product owner (19 Oct 2026):**

| # | Item | Canvas | Code app now |
|---|---|---|---|
| a | New task Active toggle | Off (`tgl_Active_ChecklistForm.Checked` false with no selection) | **Off, like the canvas.** `emptyTaskForm().active = false` |
| b | Reorder UX | PowerDragDrop list | Native drag-and-drop plus Move up/down buttons, no new library |
| c | Per-row test ids (D16-c) | Same id on every row | **Unchanged for now** |
| d | Canvas bugs | — | Fixed and documented (rows e–k below) |

**SOURCE DEFECTs fixed (each marked in `rules.ts` with the canvas original):**

| # | Defect | Fix | Parity twin / test |
|---|---|---|---|
| e | `vsb_order` on Checklist Country And Technology is TEXT, so the canvas sorts "10" before "2" | Numeric-aware sort; blanks last | `sortScopesCanvasParity`, UT-ADCHK-003c |
| f | Default tab is the first by name while the strip is sorted by order | First tab by order (already in code; now logged) | `defaultScopeCanvasParity`, UT-ADCHK-003b |
| g | "Decativate" typo in the title and the confirm button | "Deactivate" in both | UT-ADCHK-019c |
| h | Progress, success and error texts are set but never shown (the screen has no loading pop-up) | Texts ported verbatim for notifications (`savingText`, `MSG.saved`, `saveErrorText`, …). They are shown once the writes are connected | UT-ADCHK-019d |
| i | Delete text misspelt ("Deleteing") and names the Add/Edit panel's text box, not the row | "Deleting", names the row | UT-ADCHK-019d |
| j | Delete renumbering and reorder include rows already marked To Delete | Excluded | UT-ADCHK-016b |
| k | The row Activate/Deactivate writes Status only; the panel writes Status and Status Reason | Both paths write both | `toggleActiveCanvasParity`, UT-ADCHK-017b |

**Corrected to the canvas (they were wrong in code):**
- Text limit is `DefaultDefMaxLength` = 256, not 100.
- Gate captions map stored names through the canvas `Switch` ("Draft" shows "Draft to Cluster 1" … "Cluster 6" shows "Criteria After Cluster 6 Entry").
- `btn_Select` selects without folding; `ico_Down`/`ico_Up` fold and select.
- The Completion Date row button has its handler.
- Reorder has the `NumberedList` icon (added to the shared `CommandBar`); rows have activation icons.
- Every panel close resets all five fields (the hidden `but_Admin_Checklist_Form_Buttons_Reset`).
- Loading and load-error states added (rule 19).
- A blank Approval Mode locks the row, as Power Fx `Blank() <> X` does (UT-ADCHK-014b).

**Server-side automation: why the write plan is shaped this way.** The flow `SynchroniseProjectTaskList-Add_Update` fires on every add or modify of `vsb_projectdefaultchecklists` (Business Unit scope). It copies tasks into the project checklists of every project still working through that gate, but copies status only on update. On `vsb_todelete = true` it deletes the project copies and then the row itself. Therefore:
- a create stays the canvas **create-then-update** pair (`planSaveTask`, `CREATED_ROW_ID`). An earlier code version merged it into one write, which would have given every project an Active copy of a task created Inactive.
- delete stays a **soft delete**, never a real delete.
- the Owning Business Unit is the scope row's, on both writes.
- the app copies nothing into `vsb_projectchecklists`.

UT-ADCHK-012c and 012d test this.

**Shared header:** the canvas user menu's "Application Settings" item (`appSettingsKey`, the entry into this screen) was missing. It has been added (UT-HEADER-001/002).

**D14 a resolved (19 Oct 2026): admin entries are role-gated, with a local-run bypass.** Product owner decision.
- `loadCurrentUser` now derives `isApplicationAdministrator` / `isControllerOwnData` from the same VSB roles it already reads for the badge (`VSB - Application Administrator`, `VSB - Controller Own Data`, verbatim from `App.OnStart`).
- The header item and every admin rail row follow the canvas `ItemVisible: Or(IsApplicationAdministrator, IsControllerOwnData)`. The Dataverse "System Administrator" role does **not** count (canvas roles only).
- **Local-run bypass:** under `npm run dev` / `pac code run` (Vite DEV) every admin entry is shown, as for a system administrator, so the app can be validated without the roles. Any `npm run build`, and so any `pac code push`, applies the real check.
- No route guard was added: the canvas has none either (a deep link still opens the screen). This is UI hiding, not security (D1).
- Code: `app/adminAccess.ts`. Tests: UT-ADMINACCESS-001..007.

**Still open for the data step:**
- Register `vsb_checklistcountryandtechnologies`, `vsb_projectdefaultchecklistses`, `vsb_checklistdefaultapprovalses` and `vsb_projectdefaultapprovalses` (the last is refreshed only).
- Wire `canEditScope` once the role flags load.
- Show the progress texts as notifications.
- Confirm whether the PowerDragDrop `Position` is 1-based.
- Hidden canvas controls on this screen: the Reset button (ported as the form reset) and `lbl_ClusterName_Checklist_AdminScreen` (unreferenced, dropped).

**D18 follow-up (19 Oct 2026): screen 001 is now CONNECTED.** The product owner asked for every redeveloped screen to be connected.
- **Tables:** `vsb_checklistcountryandtechnologies`, `vsb_projectdefaultchecklistses`, `vsb_checklistdefaultapprovalses` and `vsb_projectdefaultapprovalses` were registered with `pac code add-data-source`, one at a time.
  - `dataSourcesInfo.ts` grew 38 → 42, one entry per table, with nothing dropped.
  - pac changed nothing outside `.power/` and the new generated files, apart from `power.config.json` (the new entries) and `src/generated/index.ts`.
- **Reads:** `data/adminDefaultChecklists.ts`.
- **Writes:** run through the shared `data/executePlan.ts` / `data/usePlanWrite.ts`, in plan order (create-then-update, soft delete only).
- **Messages:** progress, success and error texts are shown with `WriteFeedback`.
- **canEdit** is the admin rule (`useAdminAccess`). The country-scope gate (`canEditScope`, new and not in the canvas) is not wired; the canvas has none.

## D19 · Admin CAPEX Accounts (screen 002) redeveloped and connected (19 Oct 2026)

> **Implementation replaced on 22 Oct 2026 (D36).** The decisions below still record the canvas analysis; the code is the RounakDev1 version.

**Scope:** rules, UI, data and docs. All three tables (`vsb_capexaccountlists`, `vsb_capexprojectcontracts`, `vsb_capexcosts`) were already registered.
- No flow and no plugin step fires on them (04-flow-inventory.md, verified section).
- The screen has no hidden controls.
- `vsb_month` is the system option set `yearlymonth_options`, valued 1–12 (generated model). The cascade filter `vsb_month gt N` is therefore the canvas `Month > Month(Today())`.

**Product-owner decisions (19 Oct 2026):**
- **Delete Account:** also blocked when a contract references the account ITSELF (the canvas checks the subaccounts only). Safer, and it avoids orphaned contracts. A divergence.
- **Reorder subaccounts:** always enabled, exactly as the canvas (its `ItemEnabled` is commented out). Dataverse refuses the write for a user without the privilege.

**SOURCE DEFECTs fixed and documented in `rules.ts`:**

| Defect | Fix | Test |
|---|---|---|
| Deactivating an account sets its subaccounts to **Active**, though the dialog promises they are deactivated | Subaccounts are deactivated with the parent | `childStatusOnDeactivateCanvasParity`, UT-ADCAPEX-019b |
| The subaccount Activate icon can never appear (the Inactive branch tests `Status = Active`) | Shown for an inactive subaccount | `subaccountActivateIconCanvasParity`, UT-ADCAPEX-021 |
| The subaccount status dialog's Title reads the PARENT's status | Reads the subaccount | (Screen) |
| Reorder accounts is enabled from a different set (roots plus children of 10005) than the panel lists (the category's accounts) | Counts the category's accounts | `canReorderAccountsCanvasParity`, UT-ADCAPEX-004 |
| Duplicate number shown only after a failed Save | Shown inline, and re-checked on the server just before create | UT-ADCAPEX-011 |
| The spinner texts are set but the screen has no spinner | Shown while each write runs | UT-ADCAPEX-020b |
| Names stored untrimmed | Trimmed on save (minor) | UT-ADCAPEX-014 |

**Corrected to the canvas:**
- The Category dropdown is always disabled.
- The `<parent>_` prefix shows only for a new subaccount.
- Name `maxLength` is 55.
- The account panel uses its own "Account number must contain numbers only." text.
- The ordering panel lists the category's accounts by name, with drag plus Move up/down (shared `ReorderList`).
- Selection: a second click deselects; the chevrons and the subaccount actions select the parent; New clears it.
- The account reorder and the account delete clear the selection; a new account is selected after save.
- The canvas icons NumberedList, ActivateOrders and DeactivateOrders were added (shared `CommandBar`).
- Non-verbatim duplicate dialog strings in `MSG` were removed; the canvas texts are in `CAPEX_SCREEN_TEXT`.

**Kept as the canvas:** new accounts and subaccounts are created, then set Inactive (two writes). A Web API create cannot reliably set `statecode`.

**Data:**
- **Reads:** `data/adminCapexAccounts.ts`. Unlike the cost-screen loaders, these read every account, active or not.
- **Privileges:** `platform/privileges.ts` `serverEnforcedProvider` (Dataverse decides; a 403 becomes a message).
- **Cache:** every write also refreshes the cost screens' cached chart (`qk.capexAccounts`).

**Not ported:** Apply / Apply All, which is out of scope for the whole migration (D20). None of it exists on this screen.

## D20 · Apply / Apply All is out of scope for the whole migration (19 Oct 2026)

> **Contradicted by the code since 22 Oct 2026:** Admin Contract and Admin Cost show the Apply bars disabled. Decision needed: D36 §5.

Product-owner decision: no Apply or Apply All button, label or function is migrated. On the canvas screens these are:
- the hard-disabled Apply buttons on **Admin Milestones**, **Admin Contract** and **Admin Cost**;
- their commented-out flow calls (`SynchronizeStandardAssumptionCosts`, `ForCountriestriggerFabricrecalculationsforProjects`, the Fabric Sync Jobs patches);
- the per-card "last Apply" labels;
- the `Apply and Apply All Trackings` row the Admin Cost screen writes on every DEVEX delete.

Each screen's requirement doc notes the exclusion when that screen is redeveloped.

## D21 · Admin Milestones (screen 003) redeveloped and connected (19 Oct 2026)

> **Implementation replaced on 22 Oct 2026 (D36).** The decisions below still record the canvas analysis; the code is the RounakDev1 version.

**Scope:** rules, UI, data and docs.
- Both tables, `vsb_countries` and `vsb_milestonesstandardassumptionses`, were already registered.
- No flow and no plugin step fires on them.
- The plan's "blocked by missing flow" status was wrong: the flow call is commented out.

**Not ported (D20):** Apply All (`CommandBar1`), the per-country Apply, both Apply confirmations, and the "Currently recalculating…" badge (`Icon3_1`). The badge only shows Fabric jobs that Apply would create, so `vsb_fabricsyncjob` is **not** registered. Product decision, 19 Oct 2026.

**Corrected (would have failed or shown wrong data):**
- **Primary key:** `vsb_milestonesstandardassumptionsid`. The code had a singular `…assumptionid`.
- **"Sales End" column:** `vsb_salesduration`. The code had `vsb_salesend`, which does not exist. The old "documented defect" note had the mapping backwards.
- **Country order:** `Value(Key)`, where Key is `vsb_title`, sorted numerically in the app with blanks first. The hooks' plan named the non-existent `vsb_order` / `vsb_key`.
- **Grid cells, as each canvas cell builds them:**
  - FID: `Coalesce(D, 0.75)` / 1.
  - Cluster 5: D / 1.
  - Operational Lifetime: dash when blank.
  - Sales Start and Sales End: D or dash / dash.
- **Editor pre-fill:** "0" for FID, Cluster 5, Operational Lifetime, Sales Start and Sales End (`Coalesce(…,"0")`).
- **Technology labels** come from the generated choice map, so "BESS" no longer shows as "Bess".
- **Inputs:**
  - canvas control names as test ids;
  - `maxLength` 256;
  - a red border per invalid cell, including blank initial cells;
  - success-rate decimals validated in the player's language;
  - durations validated with no trim, as `IsMatch` does.
- **Save** is wired: one update per changed row, changed columns only.
- **Removed:** `SUMMARY_TABLE_FIELDS` and `buildMilestoneSummaryRows`, which followed a screenshot rather than the canvas.

**SOURCE DEFECTs fixed:**
- The save texts were set and cleared in the same step, so they were never seen. They are now shown, and the "Standart" typo is corrected to "Standard".

**DIVERGENCE kept from the canvas:** the duration message says "positive", but 0 is accepted.

**Tests:** UT-ADMILE-006, 007, 032 and 034–038, and screen tests 901–904.

## D22 · Admin Project Gates Approvals (screen 004) redeveloped and connected (19 Oct 2026)

> **Implementation replaced on 22 Oct 2026 (D36).** The decisions below still record the canvas analysis; the code is the RounakDev1 version. `src/components/PeoplePicker.tsx` is still used by PM; this screen now uses its own `PeoplePickerField`.

**Scope:** rules, UI, data and docs (`src/features/admin/admin-gates-approvals/`, `src/data/adminGatesApprovals.ts`, new kit control `src/components/PeoplePicker.tsx`).
- **Tables:** none registered. All seven were already in `power.config.json`: `vsb_countries`, `vsb_projectstates`, `vsb_projectdefaultapprovalses`, `vsb_checklistdefaultapprovalses`, `vsb_projectdefaultchecklistses`, `vsb_checklistcountryandtechnologies`, and `'Microsoft Entra IDs'` = the virtual table `aadusers` (key `microsoftentraids`). `ES.aadUsers = "aadusers"` was added to `dataverseNames.ts`; the unverified `ES.microsoftEntraIds` (`vsb_microsoftentraids`) is left for the not-yet-connected General Data and Team screens.
- **Flows and plugins:** none fires on `vsb_projectdefaultapprovals` or `vsb_checklistdefaultapprovals` (04-flow-inventory.md, verified 19 Oct 2026; no Dataverse trigger and no SDK step). `PerformCommonRequestofGateApproval`, `PerformCommonRequestofCheckListApproval`, `ComposeChecklistItems` and `RequestApproverApprovals` only **read** these rows later, from PM Checklist, so the persona JSON shape (`PersonaKey` / `PersonaName` / `PersonaRole`) is kept exactly. This screen starts no approval flow and sends no mail, so nothing on it falls under brief rule 4.
- **Permission:** `canEdit = useAdminAccess()`. The invented country-scope rule (`canEditScope`) was removed (brief rule 8).
- **Hidden controls:** `but_…_Form_Buttons_Reset` (Select()-ed by Save, Cancel, Close and Reset Gate) = `closePanel`; `lbl_…_Item_Hidden_Order` (read by the check-list gallery) = the gate row's id.

**Corrected (would have failed or shown wrong data):**
- **Columns:** check-list `Gate active` is `vsb_gateisactive` (the code wrote `vsb_gateactive`); check-list PM nav `vsb_PortfolioManagerId` (was the gate nav); template nav `vsb_ProjectDefaultCheckListId` (was `vsb_ProjectDefaultCheckList`); gate PM nav `vsb_Approvalparticipant1` (case). Two payload builders now, one per table.
- **People source:** `aadusers` (`accountenabled eq true` — a Boolean, not `952850000`; `contains` on `displayname`, `givenname`, `surname`, `mail`). `PersonaKey` = `aadusers.id`; the PM bind is `/aadusers(<PersonaKey>)` (for `aaduser` the key is the object id, as in `data/comments.ts`).
- **Country rail:** Spain, Greece and Romania are excluded, as the canvas `Countries` input does (`UT-ADGATE-001d` asserted the opposite).
- **Draft rule:** keyed on the gate's STATE name ("Draft"), not the transition label, and only on the gate branch. The panel toggle's lock uses the state name too.
- **Reset Gate:** writes exactly `{Gate active: false, Portfolio Manager, Default Contributors, Default Approvals, Default Notifications: blank}`, `false` also for Draft (canvas parity).
- **Save:** country, cluster state, technology (gate) and the template (check list) are written on every save, as the canvas does (they were create-only).
- **Gate description:** `Switch(Order, 0, "Draft to Cluster 1", "Cluster n to Cluster n+1")`.
- **Gate dropdown labels:** next state looked up over all states (not only visible ones), text sort on Order.
- **Person cells:** "Name / (mail)" blocks, collapsed to "N Contributors / N Approvers / N Notifications" from 4 people; the check-list Notifications rule (`(C<4 && A<4 && N<4) || N = 1`, ";" separators); per-cell tooltips; gate PM shows the name only.
- **Pickers:** `MaxPeople` 1 / 20 / 5 / 20; remove (×) per person; suggestions hide people already selected (not on the PM picker); canvas tooltips.
- **Add Task** stays visible when its gate is collapsed; Collapse shows whenever the gate has check-list rows.
- **Check List options** exclude templates already approved in the gate (create) or show only the record's own (edit).
- **Check-list status chip** wired (it was hard-disabled). **Gate chip** toggles with no confirmation (the invented dialog was removed).
- **Duplicate gate rows:** the first wins, as `LookUp`.
- **Asterisks:** none on Gate or Approval Mode (canvas `Visible: =false`).
- **Texts:** the canvas progress texts (save gate / save check list / delete), the success text "Approvals was successfully saved." and the save error text are shown through `WriteFeedback`.
- **Removed:** `NotConnectedNotice`, `canEditScope`, `planDeleteGateApproval` / `MSG.noGateDelete` (no canvas source), `MSG.deactivate*`, `MSG.deleteChecklistTitle`, `PANEL_LABELS.titleTask`, `MSG.noApprovals`, `MSG.addTaskAllApproved`, `personLines`.

**SOURCE DEFECTs fixed:**
- A blank Check List combobox showed "The cluster cannot be blank." but left Save enabled, and the save failed on the required template lookup. Save is now blocked; the wording is kept.
- The delete dialog's last line and the delete progress text read the panel combobox (`drp_…_State_1.Selected.Name`), i.e. a stale name. The deleted row's own template name is used.
- The check-list panel title tested the gate variable, so it showed whichever title the last gate panel left. Now "Add Approvers" for a new check-list approval, "Edit Approvers" for an existing one (gates stay "Edit Approvers", as the canvas always had a gate row).
- The check-list Edit pre-filled the Portfolio Manager from `Users` with columns the picker does not read, so it always showed empty. It is resolved from Entra, as for gates.

**DIVERGENCEs kept:**
- No row is created when Edit / Add Task is clicked (the canvas leaves an orphan on Cancel); the row is created on Save. Reset Gate is therefore disabled until the gate has a row.
- The canvas silently resets a non-Wind/PV gate on Edit; a banner is shown instead (unreachable from the Wind/PV picker).
- The Add Task check is scoped to the country × technology; for real data it equals the canvas whole-table check (a template belongs to one scope), pinned by `canAddChecklistApprovalCanvasParity`.
- New progress texts (marked NEW) for the status chips and Reset Gate, which had none.
- A placeholder gate (no row) shows no status chip; the canvas showed a disabled chip with the table default.
- Not ported: the rail flag images (`'Flag Image'`), and canvas test ids on the non-interactive error labels.

**Tests:** UT-ADGATE-001, 001c–e, 002–003, 005–027 (001d, 010, 017–019b, 021, 025 rewritten), 028–033f, 035–049, and screen tests 901–909. Removed: 001b (country scope), 004 (no assertion) and 034 (gate delete). `ScreenRoutes.test.tsx` lists the screen as connected.

**Product-owner answers (19 Oct 2026):**
1. Reset Gate on the Draft gate writes `Gate active = false`, while Save forces Draft to active. **Keep both, as the canvas does.** No change.
2. `contains` / `eq` on the Graph-backed `aadusers` virtual table (people search and PM lookup) is still **untested live**. The product owner asked to be told when to try it. It is item 1 of the next local smoke test (`pac code run`); see `08-SESSION-HANDOFF-2026-10-19.md`.
3. Non-Wind/PV banner: **kept** ("Yes, same as Canvas App"). Note: the canvas itself shows no message there; it silently resets the row on Edit. The banner stays because the answer was "Yes" and the case cannot be reached from the Wind/PV picker. If "same as Canvas" was meant literally, replace `nonWindPvBanner` with a silent reset in the Edit handler.
4. Dataverse privilege on the two default-approval tables: **same as today**. Only the client-side admin rule (`useAdminAccess`) guards them; no Dataverse privilege is planned.

## D23 · Admin Contract (screen 005) redeveloped and connected (19 Oct 2026)

> **Implementation replaced on 22 Oct 2026 (D36).** The decisions below still record the canvas analysis; the code is the RounakDev1 version.

**Scope:** rules, UI, data and docs.
- **Code:** `src/features/admin/admin-contract/` and `src/data/adminContract.ts`.
- **Shared changes:**
  - `data/executePlan.ts` and `data/writePlan.ts` gained `createdRowRef(n)`, an indexed created-row reference that also works inside a bind (UT-PLAN-005/006).
  - `FormPanel` takes an optional `closeTestId`.
  - `buildCountryPicker` takes an optional `technologies` list.
  - `CHOICE_ADMIN.bopContractTypes` now has the right values (D15-d).
- **Tables:** **registered `vsb_bopcontractsstandardassumptiondevcocosts`** (43 in total; exactly one added, none dropped). Also read: `vsb_countries` (with `vsb_isocurrencycode`), `vsb_capexaccountlists` (via the shared `listAllCapexAccounts`, same key) and `vsb_bopcontractsstandardassumptionses`.
- **Flows and plugins** (assemblies read from the solution zip, 04-flow-inventory.md updated):
  - Creating a DevCo cost fires `DevCoCostRootCapexPlugin`, which sets `vsb_rootcapexaccount`.
  - Deleting a contract fires `VSB.BoPContractAssumptionDeletion`, which removes the contract's template DevCo costs, every project's `vsb_bopcontractsdevcocosts`, and every `vsb_bopprojectscontracts` built from it. The DevCo-cost relationship is `CascadeDelete = Cascade` as well.
  - No flow fires.
- **Permission:** `canEdit = useAdminAccess()`. The invented country-scope rule (`canEditScope`) was removed (brief rule 8).
- **Hidden controls:**
  - `btn_Add_Edit_AdminContracts_Reset` → the panel form is rebuilt on open.
  - `btnGeneralPurposeReset` → query invalidation after a write; the caps come from the live list.
  - `fn_Numeric_AdminContracts` → `domain/powerFxNumeric`.
  - Not ported: the hidden duplicate tri-state checkbox and the debug label.
- **Not ported:** Apply / Apply to All, their info texts, the last-Apply labels and the `Apply and Apply All Trackings` write (D20). Also the rail flag images.

**Corrected (would have failed or shown wrong data):**
- **Contract types:** 952850001 / 952850002 (the code used 952850000 = None and 952850001). The caps, card types and payload were all off by one.
- **Primary keys:** `vsb_bopcontractsstandardassumptionsid` and `vsb_bopcontractsstandardassumptiondevcocostsid`.
- **DevCo Country and Technology:** `crc36_country` (bind `crc36_Country`) and `crc36_technology`.
- **No client RootCapexAccount write:** the plugin sets it, and the code's level-2 "root" was wrong anyway. No Owning Business Unit is written on either table, as the canvas.
- **Delete:** the parent row only. Dataverse and the plugin remove the rest; the code's explicit child deletes were removed.
- **Rail:** Wind, PV and BESS under every country (the canvas `Nestings`). The rail opens on Germany / Wind.
- **DevCo Cost Form:** grouped by **level-1** category, with all its level-3 accounts listed flat and sorted by number. Every category is listed. The open header is highlighted. A used account renders **ticked**, locked and orange (`Or(Selected, Used)`).
- **Cards:**
  - They fold independently; a saved card opens.
  - Margin Type and value show only when Margin = Yes.
  - The fixed-value heading uses the country's ISO currency code (fallback EUR). The panel keeps its Poland → PLN rule, as the canvas.
  - The DevCo group headers end in " :". The names are resolved from the account chart.
- **Panel defaults:** Closing Date Reference defaults to Cluster 4 (new or blank), and Margin Type to Percentage for a new contract. Changing Margin or Margin Type resets both values to 0.
- **Validation texts are the canvas `gblAppResx` strings:** "Input must not be blank", "Numeric value with maximum of one decimals" / "… two decimals", and "Please select a value between 0 and 100.0" / "… 1,000,000,000". The label is hidden for blank input. The invented "Select a margin type." was removed: a non-Percentage type takes the Fixed branch, as the canvas.
- **Payload:** every save writes Name, Description, Country, Technology and Contract Types, untrimmed, as the canvas (they were create-only and trimmed).
- **Test ids:**
  - `btn_AdminContract_Add_*`: the buttons are in the scope bar, as on the canvas.
  - `ico_Add_Edit_AdminContracts_Close`.
  - `img_Parent_TriState_Checkbox` (it had the hidden checkbox's id).
  - Description `maxLength` 256; Margin values 130.
- **Progress and error texts:** "Please wait, saving...", "Please wait, deleting..." and "Error saving Contract: …", shown through `WriteFeedback`.

**SOURCE DEFECTs fixed:**
- **Save stayed enabled after one tick.** `locContractDevCoCostsCahnged` is never reset, so after the first DevCo tick on the screen, Save's "changed" test passed in every later panel. The panel now always opens clean.
- **The month opened empty.** The month textbox prefill tested `'BoP Projects Contracts'` (the relationship), so a contract no project uses yet opened with an empty month. The stored value is now always shown; `monthPrefillCanvasParity` keeps the canvas rule.
- **Save accepted any month value.** Save checked the month only for non-blank, so "abc" or "123" saved. The month must now match `^\d{1,2}$`; `monthDifferenceSaveTermCanvasParity` keeps the canvas term.
- **Delete failures were silent.** Delete had no `IfError`; a refused delete is now shown.

**DIVERGENCEs kept:**
- The zero month difference opens with "-", exactly as the canvas `> 0` rule. Noted only; it saves 0 either way.
- The canvas could count a header's parent tick as a selection with no accounts. Here only level-3 accounts count.
- Rule 19 load-error and loading states are shown (NEW texts).

**Tests:**
- `rules.test.ts`: UT-ADCONTR-001–044, with 001b, 026 (old meaning), 032 and 033 removed.
- Screen tests 901–905.
- UT-PLAN-005/006.
- `ScreenRoutes.test.tsx` lists the screen as connected.

**Product-owner answers (19 Oct 2026):**
1. The delete dialog **keeps the canvas wording**, even though the server plugin also deletes the project contracts and DevCo costs built from the contract. No change.
2. Technologies on each admin rail: **follow each screen's own canvas, as today.** Contract offers Wind, PV and BESS; Gates offers Wind and PV; Admin Cost (006) takes its list from its own YAML.

## D24 · Admin Cost (screen 006) redeveloped and connected (19 Oct 2026)

> **Implementation replaced on 22 Oct 2026 (D36).** The decisions below still record the canvas analysis; the code is the RounakDev1 version.

**Scope:** rules, UI, data and docs.
- **Code:** `src/features/admin/admin-cost/` and `src/data/adminCost.ts`. The screen is now split into `Screen.tsx` (rail, breadcrumb, the four cards), `DevexSection.tsx`, `OpexSection.tsx` and a shared `styles.ts`.
- **Tables:** none registered; all ten were already in `power.config.json` (see 006 §7).
  - `ES.currencies` was corrected to `transactioncurrencies`. It was the unverified `vsb_currencies`, which the not-yet-connected PM Milestones and Revenues also use.
  - `ES_ADMIN.opexAccounts` and `ES_ADMIN.spvDevCoMapping` were added.
- **Option sets corrected in `CHOICE_ADMIN`:**
  - `costPaidType`: DevCo 952850001, SPV 952850002 (they were swapped, with an invented "Shared").
  - `thresholdType`: Net Yield p75 / p90 / Individual 952850002 (it had an invented "Portfolio").
- **Labels corrected from customizations.xml:** cost units "EUR/MW(p)" / "PLN/MW(p)" (not "EUR/MW"), and aggregation "SUM / MAX / MIN".
- **Flows and plugins:**
  - Deleting a DEVEX/CAPEX standard cost fires `VSB_CapexAssumptionDeletion`, which deletes the project CAPEX contracts and costs built from it (read from the DLL).
  - Nothing fires on the OPEX & Land Lease table. No flow.
- **Permission:** `canEdit = useAdminAccess()`.
  - Removed: the invented country scope (`canEditScope`).
  - Removed: the client privilege gates standing in for `DataSourceInfo` / `RecordInfo`. Per D1, the server decides and its refusal is shown.
- **Hidden controls:**
  - `btn_Filter_Devex_Capex_Assumptions` → `devexRows` and the open-category set.
  - The delete-confirm button → `planDeleteStandardCost`.
  - Both panel reset buttons → the forms are rebuilt on open.
  - `fn_Numeric_CC` → `domain/powerFxNumeric`.
- **Not ported (D20):** Apply / Apply to All, their info texts and tags, the Apply dialog, and the `Apply and Apply All Trackings` upsert, including the one the canvas appends to every DEVEX delete. Also the rail flag images.

**Corrected (would have failed or shown wrong data):**
- **Scope:** the screen opens on the first rail country and Wind, as the canvas picker does. The code app used to show nothing until a pick.
- **Cards:** all four start folded (`IsFolded: true`). The code had them open.
- **DEVEX grid:**
  - children sorted by account order, then subaccount order (the code sorted by description);
  - the Sub-Account cell is "Name - Number", with no account prefix;
  - clusters joined with ",";
  - a comment button with the canvas tooltip;
  - after a save or delete, only the touched category is open.
- **DEVEX payload:**
  - every column on every save (Country, Category, Subaccount and Technology were create-only, so an edited subaccount was lost);
  - Apply VAT and Depreciation `true`, Distribution Frequency 3 (fixed and disabled, as the canvas);
  - Name and Description untrimmed;
  - no Owning Business Unit (the canvas writes none).
- **DEVEX panel:**
  - Category and Sub-Account options (fewer than 50 costs per subaccount);
  - a category change clears the subaccount; a subaccount change back-fills the category and takes the SPV/DevCo mapping default;
  - unit options per technology and country, with the canvas unit error "EUR/WTG only applicable for Wind" (it read "A per-WTG unit can only be used for Wind.");
  - MaxLength 30 / 10 / 55.
- **OPEX grid:**
  - Period 1 rows with the +/− contract collapse; later periods hidden while collapsed;
  - Delete only on Period 1 and the last period;
  - "Add Period" only under the last period;
  - the OTP column for Land Lease only;
  - the canvas cell formats: cumulative end date "COD + y Years m Months", "n years" / "n months", the currency name, and inflation "No" / "Country Inflation" / %. The number formats reuse the Cost Land Lease grid's.
- **"Add Contract Type":** a menu with one item per family subaccount ("TCMA" / "E&CM" relabels), disabled once a contract of that subaccount exists in the scope.
- **OPEX panel:**
  - Description and Start Date are derived and locked.
  - Inflation Start Year is the literal "Cluster 6 : Operation + 1 Year".
  - Currency is locked to EUR / PLN.
  - Secured, Allocate to all WTGs, One-Time Payment, Threshold and Align are hard-wired, as the canvas.
  - The inflation, Area, payment and External Contract fields are editable only for Period 1 or a new contract.
  - The canvas defaults: inflation on for O&M / Other, Sum, and months 0 once a year is chosen.
  - Every field error uses the verbatim canvas text.
  - The "at least one commercial figure" hint blocks Save.
- **OPEX payload:**
  - now also writes `vsb_startdatestring`, the currency bind and `vsb_externalcontract`;
  - `vsb_inflationarea` and `vsb_inflationcountryarea` get the Area text (they got a boolean or an id);
  - no Owning Business Unit (its write is commented out in the canvas).
- **Texts:** the canvas progress texts ("Please wait, saving...", `Please wait, saving "<description>"...`, "Please wait, deleting...") and the three error texts are shown through `WriteFeedback`.

**SOURCE DEFECTs fixed (each with a parity twin where it applies):**
- **Save stayed enabled.** DEVEX `locEditSaveButtonEnabled` was never reset when Add Cost or Edit opened the panel. The panel now opens clean.
- **DEVEX save failures were silent.** The save had no `IfError`; a failure is now shown.
- **The Cost Paid By default could go missing.** It tested the SPV mapping by account number but read it by subaccount lookup. It now matches by lookup, else by number (`mappedCostPaidByCanvasParity`).
- **External Contract flipped on Edit.** A stored "No" opened and saved as "Yes", and the TCMA test was case-sensitive (`externalContractDefaultCanvasParity`).
- **An 11th "Add Period" created a second Period 1.** Add Period is now blocked at ten periods (`nextPeriodCanvasParity`).
- **The wrong row became the last period.** After a period delete the new tail was picked by Description, so "X - 10" sorted before "X - 2". It is now the highest remaining period (`newTailCanvasParity`).
- **A stored 0 rate opened blank.** `Text(0, "#")` printed nothing, so a stored 0 was saved back as blank. It now shows "0".
- **Payment sections went stale on Edit.** Edit kept the previous Add Period's second and third payment sections; they now come from the reference row on Add Period only.

**DIVERGENCEs kept:**
- Grid Yes/No columns show the two-option labels "Yes" / "No".
- Rule 19 load-error and loading states are shown (NEW texts).
- The DEVEX category and subaccount pickers are dropdowns, not searchable combo boxes; the canvas search placeholders are kept.

**Tests:**
- `rules.test.ts` rewritten. Ids were kept where the case survives; 001b, 028 (old meaning), 030/031, 041–045, 047 and 049 were removed with their code.
- Screen tests 901–908.
- The jsdom dialog lookups in 004 / 005 / 006 now use `hidden: true`. Tabster's modalizer can leave the dialog surface `aria-hidden` in jsdom, which caused the earlier flaky failures.

**Open questions for the product owner:** none blocking. The hard-wired toggles, the Apply exclusion and the opening scope follow the canvas or standing decisions.

## D25 · PM General Data (also New Project) redeveloped and connected (19 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection for **editing an existing project and creating a new one** (creation added by the PO on 20 Oct 2026, see below), and docs.
- Code: `src/features/pm/general-data/` and `src/data/generalData.ts`.
- Gap report: `gap-analysis/pm-general-data.md`.

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 43 to 48: exactly one table was added each time and none was dropped. `check:power` reports 48 registered and 0 problems.
- `vsb_projectstatetracking` (`vsb_projectstatetrackings`).
- `vsb_shareholderentitiy` (`vsb_shareholderentitiies`). This is the canvas `ShareholderEntityInProjects`. `ES.shareholderEntityInProjects` is corrected to this name; it was the unverified `vsb_shareholderentityinprojects`.
- `vsb_customchoicevalue` (Terrain Utilization).
- `vsb_assumptionslocaltaxgermany` and `vsb_assumptionslocaltaxfrance`. These are **Dataverse tables**, not Fabric SQL, despite the canvas names `colAssumptions…SQL`. They are connected.

Already registered and reused:
- `vsb_project`, `vsb_country`, `vsb_countryarea`, `vsb_projectstate`;
- `aaduser` (the canvas `'Microsoft Entra IDs'`), read through `searchEntraPeople` / `getEntraPeople`;
- `vsb_milestonesstandardassumptions`, read through `loadMilestoneDurations`.

`Project Default Approvals` is not read: it only fed the cancellation flow, which is not called.

**Left out (product decisions):**
- ~~Creating a project~~ — **reversed by the PO on 20 Oct 2026; creation is now in scope** (see "Creating a project" below). `MSG.createExcluded` was removed from the code.
- **The gate-approval cancellation flow** (`PerformRequestofGateApprovalCancellation`, which sends mails and Teams cards). It is never called.
  - A start-cluster change is **refused**: Save is disabled and the NEW text `MSG.approvalInProgress` is shown.
  - This happens exactly where the canvas would have called the flow: the Draft tracking has a `FlowRunId` and is In Progress.
  - This is the safest option. A rebuild without the flow would blank `FlowRunId` and leave the approval live in Outlook and Teams, with nothing pointing at it.
  - Every other start-cluster change saves and rebuilds the trackings as the canvas does.
  - **Decided (PO, 19 Oct):** keep the refusal. The Power Automate flow owns that change; when it has responded, the user refreshes.
- **Not ported, because it is dead in the canvas:**
  - the generator re-price (`locNeedPlantCostsRecalculation` is never set true);
  - `locIsUserInControllingGroup` and `locSubTechnologyVisibility`;
  - the hidden `…_Save_2` / `…_Reset_3`.
- **Documented gaps:**
  - **The map control.** No map library was added. Lat and Lng stay typed inputs, a placeholder is kept, and the location confirmation never opens.
  - **The unsaved-data leave guard.** The app uses a `HashRouter`, so it needs a data router in the shell, which is outside this screen's remit. The dialog texts are kept in `rules.ts`. **→ Built 20 Oct 2026: the shared `UnsavedChangesGuard` (D35).**

**Server automation fired by the writes** (verified against `04-flow-inventory.md`):
- **`UpdateTeamsandSPOSite`**, on `vsb_clusterstate`. Every save writes this column, as the canvas does. The flow acts only when the audit shows a real change and the country is Croatia.
- **`SynchroniseProjectState`**, on the tracking column `vsb_approvalclusterstate`. It fires for the tracking rebuild and for the Draft tracking create.
- **Plugin steps:** none fire. This screen writes none of the filtered project columns.
- **`WhenProjectDatagetsupdated-SendE-MailCardtoPortfolioManagers`** — not needed (PO, 19 Oct); no longer an open item.

**Creating a project (PO decision, 20 Oct 2026).** Add Project creates and saves a draft project from General Data with no `projectId` (`/project/general`).
- **Validation:** the same canvas required-field list and Save gates as an edit, including the exactly-100 % ownership gate. The canvas has no create-only validation.
- **Create defaults** come from Patch #1's `If(IsBlank(project), Defaults(Projects), project)`: Approval States Draft, Cluster State Draft, Share of Farmdown 50, Is Standard Share of Farmdown Yes, Standard Cost Created No, and Start Cluster Greenfield unless Acquired. The owning business unit is `Countries.'Besitzer (Unternehmenseinheit)'` of the selected country (`planProjectCreate`). A create carries no `@odata.bind: null` keys.
- **Two write jobs, in the canvas order:**
  1. Patch #1 creates the `vsb_projects` row.
  2. The new row is re-read, because Patch #2 needs the autonumber 'Project ID' (`vsb_name`) that only exists after the create — the canvas does the same `LookUp`. The follow-ups are then written (`planSaveFollowUps`): Patch #2 (the Internal Project ID back-fill and `Countries.'Business Unit'`), the shareholders, and the Draft tracking create. For an Acquired project with a start cluster, the full tracking rebuild runs instead, because the pre-save start cluster is Greenfield (`createdProjectSnapshot`).

  `CREATED_ROW_ID` is not used, because the follow-ups need the re-read *value* of `vsb_name`, not only the id; they bind to the returned id directly.
- **Server automation:** `CreatingTeamsandSPOSite-ProjectCreation` (`vsb_project` Added, Organization scope) fires on the server. The client never calls it and does none of its work.
- **After the save:** the canvas success text is shown, and the screen switches to the new project with `navigate("/project/general?projectId=<new>", { replace: true })`, so the session loads it and the left navigation works, as the canvas sets `gblRecordSelectedProject`. The navigation waits until the form is clean, so the leave guard (D35) never blocks it. If the follow-up job fails, the screen still switches to the new project, because the project already exists and must not be created twice. The error stays visible.
- **Errors** use the canvas text "Error: Project could not be saved. …". There is one NEW text, `MSG.createReadBackFailed`, for a create that cannot be read back.
- **Tests:** UT-GDATA-027 (updated), 080–082, and screen tests 906 (updated) and 909 (create plan, payload, binds, defaults, follow-ups, post-create navigation).

**Write order.** One `WritePlan` (`planGeneralDataSave`) runs these writes in turn:
1. Patch #1.
2. Patch #2: Internal Project ID and `Countries.'Business Unit'`.
3. On a start-cluster change only: Cluster State is forced to Draft, then one tracking is written per checklist cluster.
4. When the shareholders changed: their creates and updates.
5. When it is absent: the Draft tracking create.

The owning business unit is bound as follows:
- Patch #1 uses `Countries.'Besitzer (Unternehmenseinheit)'`.
- Patch #2 uses `Countries.'Business Unit'`.
- The child rows take the Patch #2 value.

The cluster panel's milestone patch runs as its own job, before the main save. A shareholder delete runs at once from the dialog, as on the canvas.

**Corrected (would have failed or shown wrong data):**
- **Logical names:**
  - 'Project Name' is `vsb_projectname`. The code wrote it into `vsb_name`, which is the Project ID.
  - 'Project ID' is `vsb_name`.
  - 'Is 2-Project development Standard Assumption ?' is `vsb_feasibilitystudiesstandardassumption`.
  - The navigation properties are `vsb_CountryArea`, `vsb_TerrainUtilizationLookUp`, `vsb_Projectmanager` and `vsb_DeputyprojectmanagerEntra`. The two manager lookups bind to `aadusers`.
  - A country's areas are filtered on `_vsb_areascountry_value`.
  - The Countries `Key` is `vsb_title`.
- **Choice columns** are written as Dataverse option values; the labels are transcribed from the solution option sets. Every hard-coded value list (Project Type, SPV Legal Structure, Development Type, Start Cluster, Technology, Shareholder Entity Types, and the approval values the save writes) is **pinned to the pac-generated enums** by UT-GDATA-076–078, so a schema change in Dataverse fails the suite (PO answer 9).
- **Area:** when nothing is picked, the existing value is kept (`Coalesce`) instead of being cleared.
- **Reverted to the canvas.** These had been changed to match GUIDE screenshots, without a log entry:
  - the ownership sum must be exactly 100 % to save (confirmed by the PO, 19 Oct);
  - SPV Company Code is required once SPV Name is set (confirmed by the PO, 19 Oct);
  - the Latitude format text is `##<sep>######` with no final period, and Longitude is `###<sep>######.`; the separator follows the language (confirmed by the PO, 19 Oct).
- **Validation and the Required-fields list:**
  - the list follows the canvas `ibtn` order, including the "…has to be 100 %" row and the terrain row's own text;
  - terrain size is checked only for country key 25;
  - the range and price bounds are formatted per language;
  - Custom Name shows only for Third Party, with "Input must not be blank";
  - the ownership range text is the canvas one;
  - Add is disabled at 100 %, and the panel hides its fields when the sum is full.
- **Field side effects:** `Reset` restores the record's value, not a blank:
  - on Country: terrain, French municipality and SPV legal;
  - when SPV Name is emptied: code and legal;
  - on Development Type: start cluster, acquisition date and acquisition price.

  Tax Factor goes blank on a Country or Area change and on a French pick.
- **Locks wired:** Technology (Order ≥ 1); Development Type and Start Cluster (Order > 0, Acquired only); Acquisition Date; Area; and Country (Approved, or out of scope). The name asterisks are hidden when the project is Approved. Project Name and Short Name stay editable, per the 1.21.753 delta; `fieldModesCanvas709` keeps the old rule.
- **The cluster-change panel:**
  - an upward view, read-only, listing what will be deleted;
  - pickers are editable only for `new ≤ i < previous`;
  - FID, Cluster 5 and Cluster 6 are read-only and never report "blank";
  - the canvas info text and the canvas Start text;
  - CalendarAdd buttons: Wind/PV only, previous date plus the average duration, marked standard;
  - the exact canvas payload: each flag is `false` above its threshold and `null` below it.
- `startClusterChanged` is `old ≠ new`, not the classifier's result.
- The invented log line "Draft approval tracking was created." is removed.
- **Rule 16 (labels):**
  - every field carries its canvas `AccessibleLabel`. To allow this, the shared components gained optional props: `ariaLabel` and `counter` on `TextField`, `ReadOnlyField` and `PeoplePicker`; `closeLabel` on `FormPanel`; `saveLabel` and `cancelLabel` on `PanelButtons`;
  - the Project Name label has no trailing spaces: the spaces in the YAML sit outside the string;
  - three canvas names differ from their control names: the French combobox is `…_France` (no `_1`), the panel pickers have no `_1`, and the close icon reads "Close Cluster Change panel";
  - the Shareholder Entity dropdown reads "Shareholder Entity", not the canvas typo (see SOURCE DEFECTs);
  - the footer name and date have their own test ids and the canvas three-space join.

**SOURCE DEFECTs fixed:**
- **Empty Project Manager picker.** The canvas lookup picked the first Entra row. The plan is now refused.
- **Ownership error label.** Its Text and Visible disagreed, so an out-of-range decimal showed the shape text. It now shows the range text.
- **Duplicate shareholder entity.** It could be saved although "already added" was shown. It is now blocked; the canvas gate is kept as `canSaveShareholderPanelCanvasParity`.
- **AccessibleLabel typo (PO decision, 19 Oct).** The canvas AccessibleLabel of `drp_GeneralData_RightPanel_ShareholdingEntity_InpForm_BodyForm_EntityName` is "hareholder Entity". The aria-label is now "Shareholder Entity" everywhere in the code app. The element carries `canvas-identity-ignore` with the canvas original cited, because it now differs from the canvas (C4).
- **Tax Factor fallback by municipality.** The canvas looked the project's municipality up in the German trade-tax table for any country. Only that table carries a rate (`vsb_tradetaxrate`; the French table is a municipality list, and no other table holds a rate). Fixed (PO decision, 19 Oct): the fallback applies to German projects only (`taxFactorFallbackMunicipality`). France keeps the canvas behaviour (a French pick clears the tax %); other countries are manual entry. The canvas rule is kept as `taxFactorFallbackMunicipalityCanvasParity` (UT-GDATA-079).
- **Delete dialog name.** It named saved rows by their type and unsaved non-Third-Party rows by a blank. It now uses the gallery's name; the canvas version is kept as `deleteShareholderNameCanvasParity`.

**DIVERGENCEs:**
- Dirty is derived from the save-relevant fields, so reverting a value makes the form clean again.
- Cancel also discards the edited shareholding list. The canvas kept it and wrote it on the next Save.
- The picker search and pre-selection use `aadusers`, not Office 365 Users — **approved by the PO, 19 Oct**.
- The municipality lists are server searches of 50 rows. The German one needs at least one typed character.
- The Notify texts name the table instead of `FirstError.Source`.
- NEW texts: the load-error state and the two exclusion reasons.

**Tests:**
- `rules.test.ts`: 88 tests. Ids were kept where the case survives; 060–079 are new.
- Screen tests 901–907.
- `ScreenRoutes.test.tsx`: General Data is now in `CONNECTED_PROJECT_HEADING`, with `@/data/generalData` mocked.

**Decided by the product owner (19 Oct 2026):**
1. Start-cluster change while a Draft gate approval runs: stays refused; the flow owns it and the user refreshes afterwards.
2. `WhenProjectDatagetsupdated-SendE-MailCardtoPortfolioManagers`: not needed.
3. Ownership must total exactly 100 % to save: yes.
4. SPV Company Code required once SPV Name is filled: yes.
5. The restored Latitude / Longitude format texts: correct.
6. `aadusers` instead of Office 365 Users: accepted.
8. The AccessibleLabel typo "hareholder Entity": corrected to "Shareholder Entity" (SOURCE DEFECT above).
9. Option sets: labels kept; the values are pinned to the generated schema by tests.
10. Tax Factor fallback: German projects only (SOURCE DEFECT above).

**Still open:**
7. **The map control — PARKED (product owner, 19 Oct 2026).** The PO wants both the map (with click-to-set location) and the Lat/Lng inputs, using the same map service as the canvas app. The canvas `Map@1.8.27` control uses Azure Maps through a Microsoft-managed Power Platform account that is not exposed, so a code app cannot reuse it. To build the map, the app needs its own Azure Maps account: Azure portal → create an "Azure Maps" resource → Authentication (a primary key, or Entra auth, which is preferred for a browser app). The key or client id then goes in a Dataverse environment variable, and `atlas.microsoft.com` must be allowed in the code app's content security policy. Until then the Lat/Lng inputs work and the map area stays a placeholder.
   **Update 6 Nov 2026 — built and merged to master (branch `feature/azure-maps-integration`), not pushed to DEV:** VSB's own Azure Maps account `map-vsbcloud-codeapps` with SAS tokens from the solution flow *Get Azure Maps SAS Token* (no key or id in the app: six `vsb_AzureMaps*` environment variables). Waits on the Azure Maps Contributor role for the service account. Details: `18-AZURE-MAPS-IN-THE-CODE-APP.md`.

- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the "General" header band (70 px, Grayscale30, bold 16), the group headers (50 px, Semibold 16, default colour, 1-px Grayscale20 rule inset 20), 300 × 70 field cells in wrapping rows instead of a stretched 3-column grid, Placement fields (FillPortions 3) beside the map placeholder (FillPortions 2), the Shareholding block capped at 3 cells wide (command bar 40 px, info strip, 38-px header, 26-px rows, 20-px icon-only Edit / Delete), and the bottom bar in canvas order (Cancel, Save, Required fields left; the record stamp right), sticky at the bottom of the scrolling content. Not matched: the canvas `LGroup.Width = Parent.Width / 2` would make the Placement cells ~113 px at 1366, so they stay `Min(…/3, 300)` of the fields column. No behaviour, caption, `aria-label` or `data-testid` changed. The shared layout pieces are in `general-data/pmLayout.ts` (also used by Milestones) until consolidated into `@/components`.
- **Modern field skin + General Data parity (20 Oct 2026).** UI only; no rule, hook or data change (one new pure helper, `auditStampParts`, UT-GDATA-083). The product owner compared the live canvas with the code app. The shared field primitives (`components/Fields.tsx`, skin in `components/fieldSkin.ts`) now render the canvas modern controls (`ModernTextInput` / `ModernCombobox` / `ModernDatePicker` / `DropDown@0.0.45`): a filled grey box with no outline (Fluent `filled-darker`, fill `Grayscale30`), the red `*` before the caption, and the `{Len}/N` counter right-aligned on the caption row. Read-only now follows the canvas `DisplayMode`. `View` (`readOnly`, also `ReadOnlyField`) keeps black text and stays focusable. `Disabled` keeps the greyed look. On General Data: Project ID, and Project Name / Short Name / Technology / Country / Area when locked, are View. Development Type, Start Cluster and Acquisition Date are Disabled, as their canvas formulas say. Latitude / Longitude are right-aligned (`Align.Right`). The shared `PeoplePicker` (also Admin Gates Approvals) shows each person as a chip (initials, name, ✕) inside a box with a dark 1-px outline; the full "Name (mail)" is the chip tooltip. Municipality Germany / France is a searchable `Combobox`. Shareholding: grid ≤ 910 px, Add + note ≤ 810 px, Ownership / Actions headers right-aligned, Add / Edit / Delete icons filled `themePrimary`. The Add button's 100 % gate (`Sum < 1`, Y:4533) already existed. Footer stamp: right-aligned labels, then the name and the date in separate columns. The "General" band is sticky while the form scrolls. Placement cells are 270 px, and the map placeholder is ~580 px (3 : 2, capped). Not matched: a View-mode dropdown keeps its chevron (the list just never opens). Dropdowns stay 2 px taller than text inputs (Fluent sizes). The other PM screens' own local `Dropdown`s do not wear the skin yet; they can adopt `useFieldControlClass` + `FIELD_APPEARANCE`. The Cost screens' `CostField` / `CostSelect` are unchanged.
- **PO feedback (21 Oct 2026), N6–N8 in `PM-OPEN-QUESTIONS-2026-10-20.md`.**
  - **DIVERGENCE N6:** the grey "General" band is removed; the groups start at the top of the form.
  - **N7:** the user badge now sits inside the header on every screen. Its margins are in the Griffel `userPill` style; Fluent dropped the plain `canvas-user-pill` class.
  - **N8:** Placement uses the same 300 px cells as Basic Information (it was 270 px), and Municipality fills its cell. The shared skin's `Field` gets `alignContent: start`, so a dropdown no longer sits 6 px lower and taller than a text input in the same row. This supersedes the "2 px taller" note above, for every form that uses the skin.

## D26 · PM Milestones (Project General Milestones Screen) redeveloped and connected (19 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and the save), and docs.
- Code: `src/features/pm/milestones/` and `src/data/milestones.ts`. `data/costBook.ts` gained `loadMilestoneAssumptionValues` (the same assumption query, blanks kept); `loadMilestoneDurations` now wraps it. `data/usePlanWrite.ts` gained an optional `success(plan)` function (additive).
- Gap report: `gap-analysis/pm-milestones.md`. Canvas: `Project General Milestones Screen.pa.yaml` (solution 1.21.709).

**The "formally blocked" status is cleared.** `PROJECT-MAP.md` / plan 010 call the screen blocked by the missing `ForaProjecttriggerFabricDEVEX/CAPEXrecalculation` flow. That call and its `Fabric Sync Jobs` insert sit inside a `/* … */` block in the save (Y:475-501): the live canvas never runs them. Nothing on the screen calls a flow, so no control had to be disabled for a flow. What the missing flow would have done: after each save, insert a `Fabric Sync Jobs` row (`Job Status` Dirty, `Job Type` "Project Milestones changed", regarding the project) and ask Fabric to recompute the project's DEVEX/CAPEX costs for the new dates.

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 48 to 52: exactly one was added each time, none dropped. `check:power` reports 52 registered and 0 problems.
- `vsb_projectrevenue` — the COD guard (individual-volume contracts) and the seed-notice row count.
- `vsb_estimationpriceinflation` — the FID re-pricing index.
- `vsb_fabricsyncjob` and `vsb_fabricjobtype` — the "Currently recalculating this projects CAPEX costs." notice (`Icon3.Visible`). `ES.fabricJobTypes` was added.

Already registered and reused: `vsb_project`, `vsb_country` (the country's `'Business Unit'`), `vsb_projectstate` (via `listProjectStates`), `vsb_milestonesstandardassumptions`, `vsb_generatortypeinproject`, `vsb_generator`.

**Not connected (product decisions):**
- **The default `Project Revenues` seed** (Y:509-1135). Its inputs are `Assumptions Revenues SQL`, which really is a Fabric SQL source (`References/DataSources.json`: `[dbo].[AssumptionsRevenue]` on a Fabric datawarehouse), so it stays unconnected (D2). The rules (`buildDefaultRevenue`) are kept and tested; the save passes no draft. A NEW notice (`MILESTONES_SCREEN_TEXT.revenueSeedNotConnected`) shows while the canvas seed would run (Draft / Cluster 1, no revenue rows). `vsb_revenuesubaccount` is therefore not registered. When the seed is connected, re-check `REVENUE_COL` against `Vsb_projectrevenuesModel` (not done here) and the 1.21.753 Italy changes (gap D20-D22).
- **The unsaved-data leave guard** (`cmp_PopUp_Leave_Milestones_Confirmation`): the header logo and left navigation are the app shell's, and the `HashRouter` has no navigation blocker. Same gap as D25. The dialog texts stay in `rules.ts`. **→ Built 20 Oct 2026: the shared `UnsavedChangesGuard` (D35).**
- No approval, project-create or Apply control exists on this screen.

**Server automation fired by the writes** (verified against `04-flow-inventory.md` and the workflow JSON filters):
- **Plugin steps on `vsb_project` Update:** `vsb_operationsstartdatecod` (COD shift: senior-debt repayment rebalancing, balancing-price date sync, negative-price sync), `vsb_construction` (senior-debt financial-close shift), and `vsb_construction, vsb_enddate, vsb_operationsstartdatecod` (decommissioning date sync, async). The canvas `Patch` writes all three columns on every save, and so does this app; the plugins do their own work.
- **No flow fires:** `UpdateTeamsandSPOSite` filters on `vsb_clusterstate` and `LoadDevexCapexCostTotalCapacityTrigger` on the plant capacity columns; neither is written. `WhenProjectDatagetsupdated-…` is not needed (D25).

**Write order** (one `WritePlan`, `planSaveMilestones`, run by `usePlanWrite`), as the canvas:
1. Patch Projects: the date chain (skipped clusters blanked), the nine flags, `'Operational Lifetime'` text, Share of Farmdown, and the owner bound to the country's `'Business Unit'` (omitted when the country has none).
2. When the saved FID differs from the stored one: one update per `GeneratorTypeInProjects` row (`vsb_generatorscost`), then a second Patch Projects with `'Plant WTG Cost [EUR]'` = the sum. (Before D26 the plant cost was folded into patch 1.)
Texts: progress "The project is being saved, please wait..", success = the `colProcessingSteps` lines joined `"{Value} \n"`, error = the canvas "Error: Project could not be saved. …" (`projectSaveErrorText`). After a save the project is re-read and nothing is dirty.

**Corrected (would have failed or shown wrong data):**
- Assumption columns: `vsb_cluster6` does not exist. Cluster 5 ← FID + `'Final Investment Decision'`; Cluster 6 ← Cluster 5 + `'Cluster 5'`; the End Date (`Coalesce('Operational Lifetime', 360)` months − 1 day), Sales Start (Cluster 4 + `'Sales Start'`) and Sales Completion (FID + `'Sales End'` = `vsb_salesduration`) buttons now work.
- Generator columns: `vsb_numberofgenerators`, `_vsb_generator_value`, `vsb_generatorscost` (the write went to a non-existent `vsb_totalcosteur`), and `vsb_wtgprice` … `vsb_wtgprice5`.
- Hedge Type "Individual Volumes" is **3** (`CHOICE_FINANCE`); `CHOICE.hedgingType.individualVolumes` (952850001) is wrong and is no longer used here. Option values are pinned to the generated enums by UT-MSTONE-076.
- The "Required fields" list uses the canvas row texts ("Check input for … date."; "Cluster 6 Date." with the capital D); the field-label copy stays under the fields. UT-MSTONE-007/010/047–053 had pinned the wrong text.
- Field error labels follow their own `Visible` formulas (hidden while the predecessor is blank).
- FID `Dirty` is `stored ≠ selected`; every other change sets Dirty.
- Share of Farmdown shows `Text(…, "##0.0")` ("50.0"); the ⓘ tooltip keeps its three lines and is disabled when locked.
- Rule 16: the 11 date pickers and the Save / Cancel buttons now carry the canvas `AccessibleLabel` (their control names) as `aria-label`; the captions stay as field labels / button text. The Required-fields InfoButton (`ibtn_…_Requered_Fileds_1`) and the footer values (Created By / Created / Modified By / Modified, ShortDateTime24) were added with their canvas test ids.
- The lock banner uses the canvas fill RGBA(89,89,89) with white text and icon.
- The CalendarAdd buttons are no longer disabled by the page lock (the canvas has no lock gate there; Save is still blocked).
- Dates are formatted from local parts (rule 18) and durations are whole months.
- The invented step "A default revenue contract was created." is removed.

**SOURCE DEFECTs fixed** (each with a `…CanvasParity` twin and a test):
- **FID set by the CalendarAdd button never re-prices the plant cost** — the canvas loads and re-prices the generators only in the FID picker's `OnChange`. Now the saved FID decides (`needsPlantCostRecalculation`; twin `…CanvasParity`, UT-MSTONE-072).
- **A missing `Estimation Price Inflations` row writes every generator cost as 0** — blanks are 0 in the index. Now re-pricing is skipped and the stored costs are kept (`accumulatedIndex` → null; twin, UT-MSTONE-025b). Before D26 the code assumed index 1.
- **A missing assumption row copies the predecessor date** (`DateAdd(x, Blank())`) and flags it standard, so it fails its own check. Now a no-op (`recalculateMilestone`; twin, UT-MSTONE-065).
- **Cancel keeps every row Dirty and keeps the typed farmdown**, so Save stays enabled after Cancel. Now Cancel returns to the page-entry state (`cancelMilestones`; twin, UT-MSTONE-070).
- (Kept from before) the `Text(Order)` label sort is numeric.

**DIVERGENCEs:**
- `DataSourceInfo` / `RecordInfo` have no SDK equivalent: the Save gate passes permitted and Dataverse decides (D1).
- The re-pricing inputs are read when Save runs, not on every FID keystroke; generator costs are written unrounded (as the canvas; Dataverse applies the column precision) and a blank rung price is 0 (as the canvas).
- Only `vsb_generatorscost` is written per generator type; the canvas `Patch(GeneratorTypeInProjects, colProjectGenerators)` sent the whole records back unchanged.
- The assumption read keeps `statecode eq 0` (shared with CAPEX); the canvas reads the whole table.
- The gap report's D24 item (`Year(COD)` default) is not a defect: it is the `Switch` default for non-Wind/PV technologies, where the type switch never applies.
- NEW texts: the load-error state and the revenue-seed notice.

**Tests:** `rules.test.ts` 93 (ids kept where the case survives; 063–079 new), `Screen.test.tsx` 901–909, `ScreenRoutes.test.tsx` (Milestones now checked as connected by its Save button — the canvas screen has no heading — with `@/data/milestones` mocked).

**Open questions for the product owner:**
1. **Fabric recalculation on a milestone save** stays off (commented out in the canvas, flow missing from the export). Confirm; if it should be restored, the server-side job pattern (insert a `Fabric Sync Jobs` row) is the way, not a client flow call.
2. **Missing inflation rows:** skip re-pricing (this app) or write 0 (canvas)?
3. **Cancel:** confirm the corrected behaviour (full reset, nothing dirty).
4. ~~**`Text('Foundation cost included') = "Yes"`**~~ — **answered (M4, 20 Oct 2026): canvas behaviour, implemented.** See below.
5. **The default revenue seed** stays unconnected until Fabric SQL is (D2). Is the notice wanted, and is 1.21.753 (the Italy changes in the rules) the target for it?
6. **The leave guard** needs a shell navigation blocker (shared with General Data). Build it as a shared change? **→ Built 20 Oct 2026: the shared `UnsavedChangesGuard` (D35).**

**Product-owner answers implemented (20 Oct 2026, `PM-OPEN-QUESTIONS-2026-10-20.md`):**
- **M4 — foundation cost: canvas behaviour, live.** Verified: `vsb_foundationcostincluded` is a Dataverse Yes/No column (`boolean` in `Vsb_generatorsModel`), which a canvas app reads as a Boolean; `Text()` of a Boolean is "true" / "false", never the label "Yes", so `varFoundationCostIncluded = "Yes"` (Y:2407, 2424) is always false and the canvas ALWAYS adds `'Additional foundation cost'`. `repriceGenerators` now does exactly that, whatever the flag. The previous boolean reading (included → no extra cost) is kept, NOT live, as `repriceGeneratorsBooleanReading` (UT-MSTONE-080 pins both; UT-MSTONE-027b updated: 48 → 54). Note: the Generators screen carries the same canvas formula (`Project Generators Screen.pa.yaml` Y:11631, 14994, 15862, 17111) and still reads the flag as a boolean; it was not touched here (another work stream owns it).
- M1, M2, M3, M5 confirmed with no code change; X1 (leave guard) is a separate shared build.

- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the screen no longer locks itself to the viewport (the shell scrolls); the date columns are `Min(380, Parent.Width)` wide in wrapping rows instead of two stretched halves; 70-px date cells (90 px for Sales, Share of Farmdown and Operation) inset 20 px; the 1-px `ButtonDisabledBg` separators are two columns wide; the lock message is `con_Milestones_Page_LockMessage` (dark fill, 50 px); the bottom bar is the canvas `…_Body_Content_Buttom` (record stamp left in two 300-px blocks, buttons right-aligned), sticky at the bottom. Not changed: the `con_Milestones_Tip` banner is not built (its `Visible` is a commented-out formula), and "Created:" stays shown although the canvas sets `Visible: false` on it. No behaviour, caption, `aria-label` or `data-testid` changed.

## D27 · PM Generators (Project Generators Screen) redeveloped and connected (19 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and writes), and docs.
- Code: `src/features/pm/generators/` and `src/data/generators.ts`. Additive shared changes: `data/odata.ts` gained `gtDate` (an unquoted date literal), `data/keys.ts` the generator keys, `data/dataverseNames.ts` `ES_PLANT.pvModules / inverters / substructures`, and `components/CommandBar.tsx` an optional `reason` (the tooltip of a disabled command).
- Gap report: `gap-analysis/pm-generators.md`. Canvas: `Project Generators Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml`.

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 52 to 62: exactly one was added each time, none dropped (checked by key list after every call). `check-power-sources` reports 62 registered and 0 problems.
- `vsb_projectplanning` (the height limitation), `vsb_invertertypeinproject`, `vsb_substructuretypeinproject`, `vsb_storagetypeinproject`, `vsb_hydrogentypeinproject`, `vsb_substationtypeinproject`, `vsb_devicecost` (`gblDiviceCoststConstants`), `vsb_pvmodule` (the PV Supplier combobox, App:1506), `vsb_inverter` and `vsb_substructure` (the `Supplier` the inverter / substructure cards show).
- All are Dataverse tables (`References/DataSources.json`, `default.cds`); no Fabric SQL source is read on this screen.

Already registered and reused: `vsb_project`, `vsb_country`, `vsb_generator`, `vsb_generatortypeinproject`, `vsb_generatorinproject`, `vsb_pvmoduletypeinproject`, `vsb_devicetypesinproject`, `vsb_landleaseprojectcost`, `vsb_landleaseallocationwtg`, `vsb_opexprojectcost`, `vsb_estimationpriceinflation` (through `loadPriceInflation`, `data/milestones.ts`).

**Left out (product decisions):**
- **The module-permission flows.** `RequestModulePermission` (the out-of-country "Request permission" save) and `Requestpermissioncancellation` (the cards' Cancel buttons) send mails / Teams cards. Both controls are visible and disabled, with `EXCLUDED.*` as tooltip; `planCreateGeneratorType` refuses the out-of-country plan.
- **A delete of a type with an open request** (`FlowRunId` set — WTG, PV, inverter, substructure). The canvas would run the cancellation flow first; the delete is refused (`EXCLUDED.deleteWithOpenRequest`), as D25 refuses the start-cluster change.
- ~~**Replace Generator / Replace PV Module Type**~~ (1.21.753) — superseded 20 Oct 2026 (G6): ported and enabled; see "PO answers implemented" below.
- ~~**Add Inverter / Add Substructure**~~ (`ItemVisible: false`) — superseded 20 Oct 2026 (G9): built and shown; see below.
- No Apply control exists on this screen (D20).

**Server automation fired by the writes** (verified against `04-flow-inventory.md`):
- **`LoadDevexCapexCostTotalCapacityTrigger`** — `vsb_project` Modified on the plant WTG / PV / storage / hydrogen / substation capacity columns. Every save and delete here writes a roll-up, as the canvas does, so the flow inserts its `Fabric Sync Jobs` row on the server. `'Total Capacity'` is a Dataverse formula column: re-read, never written.
- **No plugin step** filters on these tables or columns; `UpdateTeamsandSPOSite` (`vsb_clusterstate`) is not written.

**Write order** (each a `WritePlan` from `rules.ts`, run in order by `usePlanWrite`). Where a later write needs a value the first creates (an autonumber `Name`, the new turbine ids), a second job follows — the canvas' queued `Select`s also ran after the main formula:
1. **WTG type** (`planCreateGeneratorType`): the type (`'Cost per WTG'` = `Value(Text(cost, "#0.00"))`), N turbines named `WTG <Short Name>_<max + i>` (max over the whole project), the WTG roll-up. Second job (`planGeneratorTypeFollowUp`): the `DeviceTypesInProjects` shadow (`btn_AutomatedFlow_TriggerWork_ForWTG_PV`) when absent, then the AllWTG land-lease allocations (`btn_Trigger_New_AllocateWTGs_To_Land_Lease`).
2. **Turbine** (`planSaveTurbine`): the turbine, the apply-to-all patches, the type re-banded from its turbines, the roll-up, and — new turbine — its AllWTG allocations.
3. **Turbine delete** (`planDeleteTurbine`), **type delete** (`planDeleteGeneratorType`), **activate / deactivate** (`planToggleStatus`).
4. **PV type** (`planSavePvType`), second job `planPvFollowUp`: the PV unit (`GeneratorInProjects`), `'Plant PV Capacity / Cost'`, the device-type shadow. **PV delete** (`planDeletePvType`): delete, PV capacity, every substructure cost re-computed, PV cost.
5. **BESS / Hydrogen / Substation** save and delete (`planSaveSimple`, `planDeleteSimple`); **inverter / substructure delete** (`planDeleteInverterOrSubstructure`).

Every create binds `owningbusinessunit@odata.bind` to the project's owner (`'Besitzer (Unternehmenseinheit)'`), and the turbine updates carry it as the canvas `UpdateIf`s do. Polymorphic lookups use their per-table navigation properties (`vsb_ModuleTypeInProjectId_vsb_generatortypeinproject`, `…_vsb_pvmoduletypeinproject`, `vsb_TypeInProjectId_…`, from `customizations.xml`). Texts: the canvas progress, success and `Error: …` texts; the error names the table instead of `FirstError.Source` (as D25).

**Corrected (would have failed or shown wrong data):**
- **Type Save could never enable** (S7): the Cost row validated the hidden, always-blank field. It now reads the derived cost (`locGeneratorCostsPerWtg > 0`).
- **PV supplier** (W6, D12): the code wrote the supplier text to the hidden `vsb_type`; the canvas writes the `vsb_PVModule` lookup and `'Other Supplier'`. The combobox offers the `PVModules` catalogue (no "Imported" rows, "Other Supplier" last), not the project's own suppliers; Other Supplier shows only for that module.
- **Selection and folding** (B2, B3): one card selected screen-wide; every card starts collapsed; a non-WTG row click folds, the WTG row only selects; details show only while expanded.
- **Height gate** (S5): the non-PM block applies whenever a limit is set, flag or not; the approval popup opens for every user who can press Save (the code silently closed the panel for non-PMs).
- **Turbine panel**: the duplicate-name check and the next index are project-wide (B11, S12); new-turbine defaults come from the catalogue (S17); the plinth rule is −100…100, one decimal, not blank (S15); the panel shows an edited turbine's own name prefix (B12; the save writes `WTG <Short Name>_<n>`, as the canvas); the Reset button is hidden (U20); the apply-to-all hub-height / plinth patch carries `'Total Height'` (W2).
- **Type panel**: Number of Generators says "Numeric value without decimals" (S8) and is disabled until a height is chosen (S9); the Dummy hub-height input appears only for a Dummy supplier, captioned "Hub Height [m]" (S10); the cascade clears the number and the revised height (B15); the catalogue has no `statecode` filter (D8).
- **PV panel** (S19–S22): the canvas ranges and texts (capacity 2 dp 0…500; degradations 3 dp 0…100; "Value cannot be blank."; "Value must be a number with three decimal"); MaxLength 512 / 6 / 10 / 512; no dirty conjunct on Save; no asterisks on the degradations.
- **BESS / Hydrogen / Substation** (B7, S23, S24): the panel opens bound to the selected row; the canvas validation and Save gate; the hidden Type selects are gone.
- **Cards** (U3, U4, U7, U10–U14): the WTG tooltip is `Generator.DisplayName`; the WTG status label; Total Height is the catalogue column (`vsb_totalheight`), the Dummy hub height the first turbine's; the canvas formats (`#.0`, `#0.0`, `#,##0.00`, `#,##0.0`, `#,###.00`, `Int ? "#" : …`); PV supplier precedence; inverter types / count / power / warranty / cost; the substructure "* Please add Module Type…" note and ⓘ.
- **Command bar**: disabled while the lock shows (S2); "Add Others" does nothing (B8, extends D15c); the default selection after a delete (B20); the pager hides at one page and has its tooltips (B14, U9).
- **Rule 16**: the canvas `AccessibleLabel`s (control names) on the type, PV and BESS / Hydrogen / Substation inputs (U27), the fold icons and the plant capacity field; the selection radios use the selection-dot name, not bound data (D16b).
- `'Prevent capacity'` popup: back to the single 1.21.709 title "Generator can’t be deleted/deactivated" and body (U25).
- `substructureCost` defaults to 0 for an unknown type (W7).
- The load-error state (U31).

**SOURCE DEFECTs fixed** (each with a twin and a test where it applies):
- **Type-delete land lease** (Q1, G-05b): the 1.21.709 canvas filters the allocations by `locSelectedGeneratorInProject` — one turbine, usually blank — so a type's own land-lease costs stayed (and a blank turbine matched allocations with none). Now every allocation of the type's turbines follows the turbine-delete rule (`planTypeLandLeaseCleanup`, UT-GEN-122), as 1.21.753 does.
- **Apply-to-all total height**: the canvas wrote the edited turbine's total to every sibling. Each sibling now gets its own (`siblingTotalHeight`; twin `planApplyToAll`, UT-GEN-120).
- **Approval popup with no limit**: flag on and blank limit asked to approve every save (`heightLimitExceededCanvasParity`, UT-GEN-110).
- **Type-panel blank messages** never showed (filter on a non-existent `"Generator"` row); they show once touched (`typeFieldBlankMessageCanvasParity`, UT-GEN-112).
- **PV Other Supplier**: the error label tested the module label; and a stale other supplier was written for other modules (`pvOtherSupplierValueCanvasParity`, UT-GEN-103).
- **Expanding a WTG card deselected it** (the queued `Select`); it stays selected (`wtgFoldSelectionCanvasParity`, UT-GEN-099).
- **Country availability** was a substring match on the joined labels; now exact (`isAvailableInCountryCanvasParity`, UT-GEN-096).
- Kept from before: ambiguity 4 (capacity range on a Production-screen control), 5 (Substation without `CanEditSelectedProject` — still reproduced; Q11 in the gap report), 6 (no capacity guard on inverter / substructure), the substructure-cancellation `ModuleType.Inverter`.

**DIVERGENCEs:**
- `DataSourceInfo` / `RecordInfo` have no SDK equivalent: the command-bar privileges pass and Dataverse decides (D1).
- Dirty and valid are derived from the values; the canvas validation tables kept stale rows.
- Device costs: the project country's row wins, else the first of any country (canvas: first of any) — Q6.
- Add Generator uses each type's own turbine count (the canvas used one screen variable).
- The PV save creates the type's unit when an edited type has none (the canvas `Patch` of a blank lookup fails).
- BESS / Hydrogen / Substation: the hidden Type value is not re-written; Hydrogen / Substation prefill `"#0.0"`, not `"#,##0.0"`.
- The hub-height list keeps the supplier filter (canvas: turbine type only) — Q7.
- The selection radios and the turbine-grid Edit / Delete stay table controls (D15c layout); BESS / Hydrogen / Substation render flat after "Add Others".
- NEW texts: `EXCLUDED.*`, the load-error state, `WRITE_MSG.working` (the canvas shows no progress for deletes).

**Tests:** `rules.test.ts` 130 (ids kept where the case survives; UT-GEN-051 and the PV panel cases rewritten because they pinned the defects; 095–126 new, incl. the option values pinned to the generated enums, UT-GEN-095); `Screen.test.tsx` 901–909; `ScreenRoutes.test.tsx` (Generators checked as connected by its root test id, `@/data/generators` mocked). **20 Oct 2026:** `rules.test.ts` 144 (UT-GEN-127…140 new; UT-GEN-124 now pins the canvas PV-delete twin), `Screen.test.tsx` 13 (UT-GEN-909 rewritten, 910…913 new).

**PO answers implemented (20 Oct 2026)** — `gap-analysis/PM-OPEN-QUESTIONS-2026-10-20.md`. No table registered: the `"primaryKey"` count stays 81 (`vsb_inverter`, `vsb_substructure`, `vsb_devicetypesinproject`, `vsb_opexprojectcost` and the land-lease tables were already registered). Additive shared changes: `data/keys.ts` (`qk.plantSupplierCatalog`); `data/generators.ts` gained `listPlantSupplierCatalogue` and the inverter / substructure `label` / `typeValues`.
- **G1 / G3 / G4 / G5 / G8 confirmed** — no change (the type-delete land-lease rule, the stored height, country-first device cost, the supplier filter, no Substation edit check).
- **G2 — PV delete, SOURCE DEFECT fixed.** The confirmation says "All related cost in O&M and Land Lease will be removed", but the canvas only `Remove`s the type. Dataverse cascades the unit and the device-type row (`CascadeDelete` in `customizations.xml`), while the unit's allocations and the device-type row's O&M costs are only unlinked (`RemoveLink`) and keep their cost. `planDeletePvType` now writes, children first: the land-lease clean-up of the PV unit(s) with the G1 rule (`planTypeLandLeaseCleanup`), the O&M costs of the type's first device-type row, the PV unit(s), then the canvas body. Twin `planDeletePvTypeCanvasParity`; UT-GEN-127 (rules), UT-GEN-912 (screen). The device-type row still goes by cascade, as on the WTG type delete.
- **G6 — Replace Generator Type / Replace PV Module Type, ported from solution 1.21.753 and enabled.** No 1.21.753 YAML with these panels is on disk. Sources: `migration-plans/10-solution-1.21.753-gap-register.md` (G-05, G-05b, G-05c), `VSBCloud-Code-App-Skeleton/CHANGES-1.21.753.md`, the skeleton port (`hooks.ts` `replaceGeneratorTypeImpl` / `replacePvModuleTypeImpl`, `replace.test.ts`) and its `reference/canvas-labels.json` / `canvas-accessible-labels.json` (captions, control names, AccessibleLabels). Re-derived against this app's names and write plans, in two jobs each:
  - Job 1 (`planReplaceGeneratorType` / `planReplacePvType`), built after the T2a read (`loadReplaceInputs`): Detach (the O&M costs of the old device-type row get `vsb_DeviceTypeInProject@odata.bind: null`), Delete (old units, old device-type rows, old type), Add (`planCreateGeneratorType` with the OLD type's number of generators, names continuing after the other types' turbines; or `planSavePvType`).
  - Job 2 (`…FollowUp`): the new device-type row when absent; the AllWTG back-fill for the new units; the old manual allocations moved to the new units BY POSITION, surplus removed (`replaceSuccessText` counts them); the old units' AllWTG rows removed by id; for PV the `Plant PV Capacity / Cost` roll-up; then the O&M costs re-linked to the new device-type row.
  - SOURCE DEFECT 1.21.753-2 (G-05c) not reproduced: the allocations of the turbine selected at the time are re-pointed, not deleted.
  - Refused (D27 / X3): a replace out of country (`RequestModulePermission`) and a replace of a type with an open request (`EXCLUDED.replaceWithOpenRequest`, NEW text). The non-PM height block applies (`HEIGHT_LIMIT_PM_MESSAGE`).
  - Panels: "Replace from" (read-only) and "Replace to", with the 1.21.753 names (`cmb_Supplier_3…8`, `txt_…NumberOfGenerator_1/_2`, `txt_…HubHeight_2`, `tgl_…Filter_Country_1`, `txt_…PvModuleType_Fields_*_1/_2`, `pcf_btn_…Buttons_Save_1/Cancel_1`, `pcf_btn_…PvModuleType_Buttons_Save_2/Cancel_1`) and their canvas AccessibleLabels. The only literal 1.21.753 test id (the country Switch) carries `canvas-identity-ignore: 1.21.753-only control`. The PV "Replace to" Other Supplier input has no name in the corpora: stable id `generators-replace-pv-other-supplier`. The PV "Replace to" form reuses the PV panel's validation (the same rules as `replacePvSaveable`).
  - Tests: UT-GEN-137…140 (rules); UT-GEN-909 (rewritten: it pinned the disabled command) and UT-GEN-913 (screen). `EXCLUDED.replace` is removed.
- **G7 — PV land-lease back-fill (1.21.753, G-05b).** A NEW PV type's unit is allocated to every `AllWTGAllocated = Yes` land-lease cost (`planPvFollowUp`, `isNew`); an edit never back-fills, as the canvas gates it on `varIsNewPvModule`. UT-GEN-128.
- **G9 — Add / Edit Inverter and Substructure, DIVERGENCE (PO-approved).** The canvas panels exist but their commands are `ItemVisible: false`; `commandBarState(…, { exposeInverterSubstructure: true })` shows them (the default stays the canvas, UT-GEN-129). Ported from `Project Generators Screen.pa.yaml` (Y:8246, Y:9114):
  - fields, captions and error texts; the `colPanel…FormValidation` Save gates; the supplier catalogues (`colInverterSuppliers` keeps every "Other Supplier" row, `colSubstructuresSuppliers` only the first) shown as `FullDisplayName`; the type defaults from the chosen supplier;
  - the `Patch` payloads — `planSaveInverter` (cost per inverter = Inverter device cost × nominal power / 1000, type cost × count) and `planSaveSubstructure` (Fixed / Tracker mounting cost × `Plant PV Capacity`) — then the `Plant PV Cost` roll-up;
  - Add Substructure with no PV capacity opens the canvas information popup ("Add Substructure information", OK). Edit binds to the selected row; the supplier is read-only once stored (`DisplayMode: View`).
  - A non-blank Other Supplier is the excluded permission request: Save reads "Request permission" and is disabled with the reason.
  - SOURCE DEFECTs fixed, each with a twin: the inverter Save let a value through that its own error label rejects (`canSaveInverterCanvasParity`); the Other Supplier error labels never showed, and the substructure ones read the inverter panel's table (`plantOtherSupplierErrorCanvasParity`); the substructure type row was seeded inverted (`canSaveSubstructureCanvasParity`).
  - Tests: UT-GEN-129…136 (rules), UT-GEN-910 / 911 (screen).
- Not yet clicked through against VSBCloud_Dev (`pac code run`); the unit and render suites pass.

- **M4 applies here too (20 Oct 2026, cross-screen sweep D35) — foundation cost, canvas behaviour, live.** The Generators cost band uses the same canvas formula as Milestones: `With({varFoundationCostIncluded: Text(varRecordGenerator.'Foundation cost included')}, If(varFoundationCostIncluded = "Yes", net * index, (net + 'Additional foundation cost') * index))` (Y:14994, 15862, 17111). `Text()` of the Yes/No column is never "Yes", so the additional foundation cost is ALWAYS added. `costPerWtg` (and everything that uses it: the type form, the turbine save/delete re-banding, Replace) now reproduces that, through ONE shared rule for both screens, `foundationCostAdded` in `src/domain/foundationCost.ts` (Milestones' `repriceGenerators` uses it too). The boolean reading this screen used before is the twin `costPerWtgBooleanReading` (via `foundationCostAddedBooleanReading`). Tests: UT-GEN-914 (live and twin), UT-FOUND-001/002; UT-GEN-012/014 are unchanged (their models have no additional foundation cost, or the flag is No).
**Open questions after the PO answers (20 Oct 2026):**
1. **Replace and the height popup:** the 1.21.753 sources show the non-PM block on the Replace panel (`lbl_…ErrorMessageProjectManager_2`) but not whether the "Height Limitation Exceeded" approval popup also opens. The app applies the block only. Add the popup?
2. **Replace keeps no per-turbine data:** the new turbines get the new model's catalogue heights and capacity; the old turbines' plinths and edited capacities are not carried over (as in the skeleton port). Confirm.
3. **Replace runs as two non-transactional jobs** (as every multi-write here, KNOWN-RISKS): if job 2 fails, the new type exists, the O&M costs stay detached and the old allocations stay unlinked. Accept, or a Custom API (as D6)?
4. **Unnamed 1.21.753 controls:** the PV "Replace to" Other Supplier input (a stable id is used) and, on "Replace from", `txt_…HubHeight_3`, `tgl_…Filter_Country_2` and `lbl_…Filter_Message_2` (not rendered: their role cannot be determined from the corpora). Can the 1.21.753 YAML be provided to close them?
5. **Inverter / Substructure with Other Supplier** is always a permission request, so it cannot be saved until the X3 flows are connected. Confirm.
6. **G7 on an edit:** an edited PV type whose unit had to be created (D27 DIVERGENCE) is not back-filled, because the canvas gates the back-fill on a new module. Confirm.

**Open questions for the product owner (19 Oct 2026; answered 20 Oct, see above):**
1. **Type-delete land lease:** the fix removes the land-lease cost when all its allocations belong to the type, otherwise only the type's allocations. Confirm (1.21.709 removed none; 1.21.753 "removes all its units' allocations").
2. **PV delete** removes neither O&M nor land lease, nor the PV unit, although its text says so (gap Q2). Remove them?
3. **Turbine PM height block** uses the STORED total height (canvas, kept): a new turbine, or an edit that raises the height, is not blocked for non-PMs. Use the live height?
4. **Device costs:** country-specific (this app) or first of any country (canvas)?
5. **Hub-height options:** keep the supplier filter?
6. **Permission flows:** when should `RequestModulePermission` / `Requestpermissioncancellation` be connected (connection reference, flow client)? Until then out-of-country types and deletes of requested types are blocked.
7. **Replace (1.21.753):** port it now from the 1.21.753 source, or keep it disabled?
8. **1.21.753 PV backfill** ("a new PV module creates bridge + unit and backfills every AllWTG cost", G-05b) is not in the 1.21.709 source and is not ported. Wanted?
9. **Substation without `CanEditSelectedProject`** (ambiguity 5) is still reproduced; approve `fixSubstationPermission`?
10. **Inverter / substructure galleries:** add is unreachable but delete is live. Keep them visible, read-only and deletable?

- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the seven galleries are lists of CARDS instead of one table whose header row floated above empty cells: a 42-px header (selection dot, title, status / Height Limitation / permission chips right, fold icon, 1-px `RGBA(0,120,212)` rule) and, while expanded, the read-only fields in four 64-px columns (column by column, two rows when there are more than four), then the WTG Add Generator bar, pager and turbine grid (850 wide). The status chip has the canvas Green / SuccessLight fill when Active and Grayscale10 / Grayscale40 otherwise; the Height Limitation tag is `ColorFade(Warning, 60%)`. The plant-capacity cell is 280 × 70; the lock message is the dark `con_Milestones_Page_LockMessage_1` box (it was a Fluent warning bar). The screen no longer locks itself to the viewport. Not matched: the command bar stays in the shell header slot (the app's convention); it wraps to two lines at 1366. No behaviour, caption, `aria-label` or `data-testid` changed.

- **PO screenshot parity (20 Oct 2026):**
  - The command bar is in the body, with "Add Others" as a drop-down (D35).
  - Icons: Replace uses the sync arrows; Activate / Deactivate use the MDL2 document tick / cross.
  - The expanded WTG card has "Add Generator" at its top-left. Its details use the canvas 2 × 4 grid (Supplier · Total Height · Number of Generators · empty / Hub Height · Rotor Diameter · Height Limitation · Generators Capacity), with Semibold captions and right-aligned numbers.
  - The turbine grid has the NEW headers "Generator Name" and "Actions", which the PO asked for (N4); the canvas has none. Its rows are on the Grayscale30 fill.

## D28 · PM Production (Project Production Screen) redeveloped and connected (19 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and writes), and docs.
- Code: `src/features/pm/production/` and `src/data/production.ts`. Additive shared changes: `data/keys.ts` (`qk.production`, `qk.productionAll`) and `components/CanvasFields.tsx` (`Choices` gained an optional `ariaLabel`, for a canvas `AccessibleLabel` that differs from the group name).
- Gap report: `gap-analysis/pm-production.md`. Canvas: `Project Production Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml`.

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 62 to 65: exactly one was added each time, none dropped (checked by key list after every call).
- `vsb_energyyield`, `vsb_pvseasonalityvalues`, `vsb_pvnegativeprices`.

Already registered and reused: `vsb_project`, `vsb_projectrevenue`, `vsb_generatortypeinproject`, `vsb_pvmoduletypeinproject`, `vsb_generatorinproject`, `vsb_devicetypesinproject` (through `listGeneratorTypes` / `listPvTypes` / `listProjectTurbines` / `listDeviceTypes`, `data/generators.ts`), `vsb_countryinflationprofile` (`loadCountryInflation`, `data/landLease.ts`), `vsb_opexsubaccount`, `vsb_opexlandleasestandardassumptions`, `vsb_landleaseprojectcost`, `vsb_landleaseperiod`, `vsb_landleaseallocationwtg`, `vsb_opexprojectcost`, `vsb_landleasesubaccount`, `transactioncurrencies`, `businessunits`.

**Not connected (product decision D2):** `Assumptions Revenues SQL` is a Fabric SQL source (`[dbo].[AssumptionsRevenue]`, as D26 found), not a Dataverse table. The standard seasonality months and negative-price reductions it supplies are therefore blank: the seasonality seed shows empty months (the canvas `LookUp` is blank), the negative-price curve 0 and not standard. A NEW notice (`PRODUCTION_SCREEN_TEXT.fabricNotConnected`) shows in the panel while either toggle is on. The parsing rule (`parseFabricNumber`) is kept and tested. No approval flow, project create or Apply control exists on this screen, so nothing had to be disabled.

**Server automation fired by the writes** (verified against `04-flow-inventory.md`):
- **No flow is called.** `SynchroniseRecalculationCapexStandardCost` and its `Fabric Sync Jobs` insert are inside a `/* … */` block (Y:9062-9081).
- **Plugin steps on `vsb_project` Update**, fired by the flag write that closes the one-shot generation (`vsb_initialp50trigger` = Yes; `vsb_capexstandardcontractscreated`, `vsb_capexstandardcostscreated`, `vsb_bopstandardcontractscreated` = No): InitialP50StandardCapexContractCreate, InitialP50StandardBOPContractsCreate and InitialCapexCostsCreate (all async). The app does not do their work.
- No server-triggered flow fires: the plant capacity columns and `vsb_clusterstate` are not written; no step filters on the yield, seasonality, negative-price, revenue or generated cost tables.

**Write order.** Each step is a `WritePlan` from `rules.ts`, built from a fresh read when its job starts and run in order by `usePlanWrite`, as the canvas:
1. **Save** (`planSaveYield`): the yield; the seasonality upsert, or its `Remove` when the toggle is off; the negative-price upserts, or the removal of every stored year when the toggle is off; the revenue negative-price sync; an External assessment sets the project's active Internals of its type Inactive.
   - **Delete** (`planDeleteYield`): the yield, then the sync. Its seasonality and negative prices are removed by Dataverse: both relationships are `CascadeDelete` in `customizations.xml` (this answers gap Q5).
   - **Activate / deactivate** (`planStatusChange`): `statecode` + `statuscode`, then the sync.
2. **"Recalc"** (`btn_Load_StandardContracts_For_Project`), after every write: the project roll-up (`planRollUp`).
3. Only when `Net Yield p50 > 0` and `Standard Cost Created = No`: the standard contracts (`planStandardContracts`), then the four flags. In order: Land Lease costs (each followed by its AllWTG allocations), Land Lease periods, Other OPEX costs and periods, O&M costs and periods per device type. Each family is skipped when the project already has standard contracts of it.

Every create binds `owningbusinessunit@odata.bind` to the project's owner (`'Besitzer (Unternehmenseinheit)'`); children bind their parent through `createdRowRef`. Texts: "Please wait, saving...." and "Please wait, loading standard assumption contract..." (the canvas spinner). The canvas has no error text, so a failed save says "Energy yield could not be saved: …" (NEW).

**Corrected (would have failed or shown wrong data):**
- **Selection and order:** yields are sorted by `vsb_name` (Name), not `vsb_description`. The first yield is pre-selected on entry and after a delete. A save or a panel close clears the selection (`btn_Seasonality_NegativePrice_Reset_Hidden`).
- **Net p50 in "Input losses"** is derived (`Gross × (1 − Losses/100)`, whole MWh); the code saved a null p50. PV "Input Irradiation" derives Gross = `Round('Plant PV Capacity [MWp]' × Irradiation, 0)` (`vsb_plantpvcapacitymwp`).
- **Edit:** the three stored radio modes are restored; the modes and the assessment are locked once a yield exists; the PV Gross / Irradiation fields follow the allocation mode; the radio changes reset the fields the canvas resets.
- **Payload:** per technology (WTG: Wind, Allocation = Whole plant; PV: Irradiation, Production Allocation), with the Project and owner binds.
- **Validators the code lacked:** Wind Speed (two decimals, 0…15, "Please enter value between 0 and 15 " with its trailing space), Gross Yield (per-technology wording), Irradiation (three decimals, 0…3000); PV Total Losses' own range text; MaxLength on every field; the PV irradiation Save checks.
- **Cells:** the seasonality and negative-price cells keep the typed text (`TextValue`), so a decimal can be typed and an invalid entry reaches the validation.
- **Generation:** the Other OPEX family (it was missing); the Project / Subaccount / Currency / owner / parent binds; the Opex → Land Lease aggregation and period translation (pinned by test); date-only start dates from local parts (rule 18); a blank one-time amount stays blank.
- **Roll-up:** the averages skip blank values, as Power Fx `Average` does.
- **Display:** the summary shows the project's STORED roll-up in the canvas formats (it was recomputed client-side, with "—"); the card label is `Production - {Type} {Description}`; the details show "Yes"/"No", wind as `0.0#` and irradiation as `###,##0.0`.
- **Command bar and cards:** the bar is disabled while the page lock shows; Activate / Deactivate have their icons; the card header button only selects, and the chevrons fold (and select).
- **Panel close:** the close X and Cancel close at once. The code had added an "Unsaved data" confirmation that the canvas never shows.
- **Rule 16:** every summary, detail and panel input carries its canvas `AccessibleLabel`. That is the control name, including the canvas copy-paste labels on the two detail boxes and "rad_ProductionDataPV_Assessment". The command bar's label is its name, and the prevent popup has its close X. The selection image is decorative, because the gate does not allow an Image name on a span.

**SOURCE DEFECTs fixed** (each with a canvas twin and a test):
1. PV uncertainty allowed 0…3000 ("Please select a value between 0 and 3 000."). It is a percentage, so it is now 0…100 with the WTG text (`validateUncertaintyCanvasParity`, UT-PROD-093).
2. The revenue sync read the yields before an External assessment superseded the Internals. It now syncs against the superseded set (`revenueSyncYieldsCanvasParity`, UT-PROD-103).
3. A re-seeded negative-price curve left the stored years outside it behind, and they came back on the next Edit. They are now removed (`planNegativePriceWritesCanvasParity`, UT-PROD-086).
4. Edit with "Consider Negative Prices" on and no stored rows showed the previous panel's collection. The curve is now seeded (UT-PROD-087).
5. The seasonality total's error label compared the unrounded float sum. It now follows the rounded Save gate (`seasonalityTotalErrorCanvasParity`, UT-PROD-083).
6. Other OPEX periods 3+ chained from the last period of ANY subaccount. They now chain within their own subaccount (`otherOpexChain: "canvasParity"`, UT-PROD-097).
7. The PV Save ignored an invalid Gross Yield in "Input Net Yield p50" (UT-PROD-096).
8. PV "Input Net Yield p50": the losses never recomputed, because the `OnChange` tests a radio value that never occurs. They are now derived as for WTG (UT-PROD-081).
9. After Activate / Deactivate the bar kept the stale selection's status. The selection is now by id (UT-PROD-114).

Also fixed: a land-lease period whose subaccount has no Period-1 contract had a blank required lookup in the canvas; it is skipped (UT-PROD-098).

Reproduced and documented:
- WTG Total Losses shows "Please ensure Gross Yield > Net Yield p50" when the value is out of range (its own message is commented out).
- The Description error label never shows.
- The WTG "Each turbine" allocation is unreachable: the radio is always View, on Whole plant.
- The "Unsaved data" leave dialog never opens: its Dirty flag is never set.

**DIVERGENCEs:**
- `DataSourceInfo` / `RecordInfo` have no SDK equivalent: `CanEditSelectedProject` passes and Dataverse decides (D1).
- Unchanged stored negative-price years are not re-written.
- The typed cell text is not re-formatted to `#0.0` when the user leaves the cell.
- "Recalc" plans are built from fresh reads instead of the canvas collections.
- The O&M family is skipped when no "Operation & Maintenance" subaccount exists. When the project has no COD, the contracts are skipped but the flags are written (the canvas Patches would fail on a blank start date).
- Status writes set both `statecode` and `statuscode`.
- NEW texts: the load-error state, the Fabric notice and the save-error prefix.
- The leave guard (header logo / left navigation) belongs to the shell. It is the same documented gap as D25 / D26; the dialog texts stay in `rules.ts`. **→ D35: the shared guard is wired with the canvas outcome (`shouldConfirmLeave` is always false, twin `shouldConfirmLeaveWhilePanelOpen`).**

**Tests:**
- `rules.test.ts`: 97 tests. Ids were kept where the case survives; 080–115 are new, including the option values pinned to the generated enums (UT-PROD-095).
- `Screen.test.tsx`: 901–910.
- `ScreenRoutes.test.tsx`: Production is checked as connected by its root test id, with `@/data/production` mocked.

**Open questions for the product owner:**
1. **PV uncertainty range:** confirm 0…100 (fixed) rather than the canvas 0…3000.
2. **Fabric standards (D2):** until `Assumptions Revenues SQL` is reachable, users type every seasonality month and negative-price year by hand. Is that acceptable, or should the two toggles stay disabled until Fabric is connected?
3. **Negative-price years outside the curve:** confirm that they are deleted on save (fix 3).
4. **Revenue sync after an External supersede:** confirm fix 2. It can switch a revenue contract's "Consider Negative Prices" off where the canvas left it on.
5. **Other OPEX chaining:** confirm that periods 3+ chain within their own subaccount (fix 6).
6. **No COD:** the generation writes the CAPEX flags but no contracts. Should a save without a COD be refused instead, or should the flags not be written?
7. **Leave guard:** the canvas one never fires. Drop it for this screen, or build the shared shell blocker (D25 / D26)? **→ D35: wired with the canvas outcome (never asks); still open whether to arm the twin.**
- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the screen no longer has a gap-12 stack; the two summary rows are the canvas wrapping rows of 300 × 74 tiles (`Min(Parent.Width, 1200)`, PaddingTop 20, label and input at X 20, Semibold labels, right-aligned values) instead of three stretched thirds. The yield gallery is cards that touch (TemplatePadding 0, `Parent.Width - 10`): a 42-px #fdffff header with a 1-px Grayscale20 rule, the 18-px selection dot at X 10, the Medium (14.67 px) title, the Internal/External chip LEFT of the status chip (72 × 24, 1-px border, 12-px Grayscale00 text; status SuccessLight + Green border when Active, else Grayscale40 + Grayscale10; assessment hoverButton + Green when External, else Grayscale20) and the 40-px chevron; expanded, the details are the canvas four 260-wide columns (Description · Gross · Seasonality / Wind · p50 · Negative / Losses · p75 / Uncertainty · p90) with Semibold 14.67-px labels and right-aligned numbers. The panel is the canvas columns: a 450-wide fields column (280 beside a side column; gap 2, padding 5, inputs `Parent.Width/2 + 20`, the info button 10 right of Irradiation) and 360-wide Seasonality / Negative Prices columns (330-wide rows, 100-px month, 180-px value). Not matched: the panel width is the nearest `FormPanel` preset to the canvas 450 / 640 / 1000 (narrow, period 660, wide `min(960px, 50vw)`), so with both side columns open they shrink below 360. No behaviour, caption, `aria-label` or `data-testid` changed.

- **PO screenshot parity (20 Oct 2026):** the Internal/External and status chips are rounded pills. An expanded record is a raised card (shadow, 4 px radius), and its four detail columns share the card width. The selection radio is the theme blue. A thin rule sits under the command bar.
## D29 · PM Checklist (Project General CheckList Screen) redeveloped and connected (19 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and the writes that start no flow), and docs.
- Code: `src/features/pm/checklist/` and `src/data/checklist.ts`. Additive shared change: `data/keys.ts` (`qk.checklistAll`, `qk.checklist`).
- Gap report: `gap-analysis/pm-checklist.md`. Canvas: `Project General CheckList Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml`, `Components/cmp_Project_States.pa.yaml`, `Components/fn_Common.pa.yaml` (`ChecklisAsHTMLTable`).

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 65 to 68: exactly one was added each time, none dropped (checked by key list after every call). pac changed only `.power/`, the new generated files and `power.config.json`.
- `vsb_projectchecklist` (`vsb_projectchecklists`), `vsb_projectstatetrackingnote` (`vsb_projectstatetrackingnotes`), `vsb_projectchecklisttrackingnote` (`vsb_projectchecklisttrackingnotes`).
- All are Dataverse tables; the screen reads no Fabric SQL source.

Already registered and reused (rule 17): `vsb_project`, `vsb_projectstate` (`listProjectStates`, `data/generalData.ts`), `vsb_projectstatetracking`, `vsb_projectdefaultapprovals` / `vsb_checklistdefaultapprovals` / `vsb_checklistcountryandtechnology` (`listGateApprovals`, `listChecklistApprovals`, `findScopeCountryTechId`, `data/adminGatesApprovals.ts`), `vsb_projectdefaultchecklists`, `aaduser` (`getEntraPeople`, for the Portfolio Manager mails in the tooltips).

**Left out (product decisions):** every control that runs an approval flow (mails / Teams cards) is visible and disabled, with an `EXCLUDED.*` tooltip; no flow is called and `power.config.json` has no connection reference.
- **Request Approval** (panel, both modes, including the Only-Notifications "Move to …" / "Complete" captions) — `PerformCommonRequestofGateApproval` / `PerformCommonRequestofCheckListApproval`. Its pre-flow patch, persona snapshot and notes are not written.
- **Cancel Approval Request** — `PerformRequestofGateApprovalCancellation`. While a gate approval runs, the change stays refused: the flow owns it and the user refreshes (PO, D25-Q1).
- **The row's cancel ✕** — `PerformRequestofCheckListApprovalCancellation` (not in the solution export).
- Their payload rules (`gateApprovalArgs`, `checklistApprovalArgs`, `flowWriteBackPatch`, `approvalPersonaSnapshot`, `planGateCancel`) are kept and tested, corrected to the canvas (persona lists `Concat(PersonaRole, Char(13))` with "None"; the cancel note name ends with the user's display name).
- Not ported, dead in the canvas: the panel's `pcf_…_Buttons_Return` (`Visible: false`), `but_…_ApplyDefaultChecklist` (`Visible: false`, D20), `con_…_Form_Info` (`Visible: false`), the leave confirmation (`locLeaveGeneralDataConfirmationDialog` is never set true), `RefreshButtonVisibility` (developers only).

**Live writes** (each a `WritePlan`, run in order by `usePlanWrite`, built from a fresh read):
1. **Back-fill** (`btn_CheckList_EnsureSkippedClusterStatesCompleted`), once per visit, when the `OnVisible` guard holds (start cluster > 0, still Draft, no real gate progress, a state differs).
2. **Per selected cluster** (`but_Project_States_CheckList_Refresh`): create the missing tracking, then — tracking not Completed and NO checklist row of any status — copy the active templates of the project's country × technology for that cluster.
3. **Row:** Complete (straight to Completed when no ACTIVE approval row exists — it always opened the panel before), In Progress (toggle + Approval Checklist State Not Started), Completion Date, the comment form (`Comments: Trim(…)`).
4. **Panel Save** (ungated cluster, In Progress): current → Completed, next upserted In Progress, the "Change {current} to {next}" note with the cluster's task table as HTML, then the Projects patch (Cluster State, Approval States Approved).
5. **Reset to …** and **Abandon / Inactivate / Activate**.

Every tracking / project write binds `owningbusinessunit@odata.bind` to the project's `'Besitzer (Unternehmenseinheit)'`, as the canvas Patches do. Texts: the canvas progress / success / error texts (`MSG`, verbatim incl. "will be save" and the double space); the error names the table instead of `FirstError.Source` (as D25).

**Server automation fired by the writes** (verified against `04-flow-inventory.md` and the workflow JSON):
- `SynchroniseProjectState` — tracking `vsb_approvalclusterstate`, acting only on In Progress: sets the project's Cluster State. Fired by the Draft create, the move (next row), Reset to … (previous row) and Activate.
- `UpdateTeamsandSPOSite` — project `vsb_clusterstate` (Croatia only). Fired by the move and the terminal changes.
- No plugin step filters on these tables or columns. The app does neither flow's work.

**Corrected (would have failed or shown wrong data):**
- **Sequences:** every visible state, sorted by `Order` (it was by cluster number, and non-cluster states were dropped from the stepper); Draft takes the gate of the cluster before the start cluster (`varGateSourceNo`); the gate is looked up by the entry's gate id.
- **Abandoned / Inactive** looked up over ALL states, Inactive by "contains" (they were searched among the visible states only).
- **Reset to …** is the LIVE `…_Return_1` in the main bar (confirmation popup): current → Not Started, previous → In Progress with both flow ids blanked. The code had ported the dead panel copy (Request canceled) and rendered it in the panel footer.
- **Terminal change:** nothing is written when no In Progress / Abandoned / Inactive row exists (the Projects patch and the reset ran regardless).
- **Materialisation:** no `Approval Checklist State` (the canvas does not write it).
- **Row icon / caption** read the FIRST approval row of any status; visibility needs an ACTIVE one; `LookUp` first-wins.
- **Panel:** comment block, due-date visibility (`HasGate` + comment block), the due-date default (the milestone of the cluster the approval leads into), the actual-task-state table, the stalled-approval clause.
- **Project mapper:** Project ID is `vsb_name`, Project Name `vsb_projectname` (the lock's "• General" read `vsb_internalprojectid`).
- **Task State** label "None" (was "Not started").
- **History:** the author is `modifiedby` (was `createdby`); the HTML note is shown as a text table (parsed, never injected).
- **UI:** Wind / PV only for the title, headers and table (otherwise the tip); stepper shows the real tracking state of skipped clusters ("Canceled" for Request canceled), description lines, the check, the gate marker with the persona tooltip, the pending clock; Complete green fill and persona tooltip; holding text cut at 100 + " ..."; note-present comment colour; NextCluster / title tooltips; Abandon / Inactive pressed styling; the leave dialog removed.
- **Rule 16:** the canvas `AccessibilityLabel`s (control names) on the command bar, Return_1, NextCluster, Abandon, Inactive, Request Approval, panel Save / Cancel, the panel comment box and the completion-date picker; the lock labels carry their canvas test ids. The approval-mode icons stay decorative (no test id: the gate rejects an `Icon` name on a non-button).
- **Option values** pinned to the pac-generated enums (UT-CHKLST-074).

**SOURCE DEFECTs fixed** (each marked in `rules.ts`, with a twin and a test):
1. **Save in "Checklist Completion" mode** runs the CLUSTER transition (completes the cluster, starts the next, writes the "Change …" note). Save is never offered in that mode (`showSaveCanvasParity`, UT-CHKLST-061). In practice the canvas panel only opens for templates with an active approval row, so the canvas button does not show either.
2. **Request Approval's stalled clause** read a stale `locSelectedCheckListEntity.'Flow Approval Id'` in cluster mode; only the tracking's FlowRunId is tested (`showRequestApprovalCanvasParity`, UT-CHKLST-060).

**DIVERGENCEs:**
- `DataSourceInfo` / `RecordInfo` have no SDK equivalent: `CanEditSelectedProject` passes and Dataverse decides (D1). The canvas never read it either.
- The stepper allows clicking a non-operational step and falls back to the default, as the canvas does (the code had disabled those steps).
- The HTML task table escapes `&`, `<`, `>`; the NextCluster "Gate Relevance Tasks" count is over the active rows (the canvas counts inactive rows too).
- Activate with no current tracking: the Projects patch is skipped (the canvas would blank the project's Cluster State).
- "Please wait..." (a canvas text) is shown while the terminal change runs; the canvas shows nothing.
- NEW texts: `EXCLUDED.*` and the load-error state (`SCREEN_TEXT`). `CHECKLIST_CANCEL_FAILED` (an invented text) is removed.
- Gate Relevance shows "Yes" / "No" (GUIDE recording), in the gallery and in the HTML note; the canvas source reads the raw boolean.

**Tests:** `rules.test.ts` 106 (ids kept where the case survives; 019, 026, 062 and the label / mapper / snapshot cases rewritten because they pinned the old behaviour; 053–076 new). `Screen.test.tsx` 901–912. `ScreenRoutes.test.tsx`: Checklist is checked as connected by its root test id, with `@/data/checklist` mocked.

**Open questions for the product owner:**
1. **Abandon / Inactivate while a gate approval runs:** the canvas allows it (it overwrites the tracking while the approval is still live in Outlook / Teams). Kept as the canvas. Refuse it instead, as D25-Q1 does for the start-cluster change?
2. **Approval flows:** when should the four flows be connected (connection references; `PerformRequestofCheckListApprovalCancellation` must be located in the tenant), and as flows or as the custom APIs the old plan assumed?
3. **Save in Checklist Completion mode** (SOURCE DEFECT 1): confirm that it is never offered.
4. **Gate Relevance:** confirm "Yes" / "No" (recording) over the canvas source's boolean text.
5. **Checklist Completion comment:** the canvas pre-fills it with the CLUSTER tracking's Approval Comment (kept). Matters once Request Approval is connected — keep, or start empty?
- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the page is the white right content with no gap stack. The stepper is `cmp_Project_States` (104 high, `Parent.Width - 8`): equal-width cards with a 24-px status bar in the `gblAppColors.ApprovalClusterStates` fills (Success / Success 60 / Grayscale20 90 / Warning 20, 10, solid), 10-px connector lines (#6C6C6C50), the 30-px gate circle and a white tick when Completed; the bold 12-px title and 12-px state below; the selected card Grayscale40 with a Grayscale30 border, radius 2 and a light shadow. The action row is 86 high (PaddingLeft 12, PaddingTop 8, gap 10) with the canvas button widths (250 / 220 / 260 / 120 / 200 or 100). The title is Semibold 16 px at X 12. The checklist grid has the header label widths as columns (120 / 350 / 482 or 70 / 200 / Status / Complete / comment), a 32-px Grayscale40 header in Semibold 13.33 px, 36-px rows in 12 px with a Grayscale30 rule and two-line clipping; the row buttons are the 80 × 26 pills (radius 14, `ColorFade(Grayscale10, .65)` border) with In Progress themeLight when on, Complete `ColorFade(Green, .4)` when done and History `ColorFade(akzent1, .3)`; the approval-mode icon moved left of In Progress, as in the canvas. Not matched: the canvas grid is a fixed 1388 and scrolls sideways at 1366; here the Country Description column gives way (minimum table 1100) so Status and Complete stay visible. No behaviour, caption, `aria-label` or `data-testid` changed.
- **PO screenshot parity (20 Oct 2026).** Layout only, from the product owner's screenshots of the live canvas (taken at 90 % zoom) checked against the YAML. Strings follow the YAML; layout follows the screenshots.
  - **New component:** `checklist/ProjectStates.tsx` holds the stepper (`ProjectStates`) and the action row (`ClusterActions`). Both are props-driven with no data access; `Screen.tsx` derives every value through `rules.ts` and composes them.
  - **Stepper:** the status bars have radius 4. The gate is the canvas pair `circ_State_Card_Gate_Approval` + `but_State_Card_Gate_Approval`: once the card is Completed, a filled Success circle with the icon in `ApprovalClusterStates.NotStarted`; otherwise a white rounded box with the icon in `Label.Color`, or Success 60 while In Progress. A 10-px line follows each gate. The selected card is #FFFFFF (the PM palette's Grayscale40). The stepper grows instead of clipping when a narrow card wraps to three lines.
  - **Refresh icon (top right):** the canvas shows `cmp_Project_States.btn_Refresh` (ArrowSync, 24 × 24) there to developers only (`RefreshButtonVisibility`, still not ported). This app's own visible refresh, `but_Project_States_CheckList_Refresh` (canvas Width 0, same action as before), moved from beside the title to that place, with the ArrowSync icon. It is still shown for Wind / PV only.
  - **Action buttons:** these are the PowerCAT ActionButtons. Outlined (white, 1-px themePrimary border, themePrimary text and icon, hoverButton on hover) for Cancel Approval Request, Reset to …, Abandon and Inactivate; when the project is in that terminal state, the button is themePrimary with white text. Next cluster is filled themePrimary. Its "TriggerApproval" icon is now a lightning bolt (`FlashRegular`; it was an arrow). All are 32 high with radius 2 and the canvas widths.
  - **Table:** the columns are sized to content: Gate Relevance 120, Holding 25.6 % (~390 at most), Country takes the rest (~540 at most), Completion Date 230, Status 240, table width at most 1520 (it was 1440 over seven columns). The two blank canvas header labels (Complete, comment) are folded into the Status column. The header has no visible fill (the PM Grayscale40 is #FFFFFF) and a Grayscale30 rule. Rows are 40 px. The Country toggle icon sits before the caption, as in the canvas (icon X 0). In the Completion Date cell, the pencil comes before the date (`Text(…, "ddd, mmm. dd, yyyy")`). Status holds In Progress / History, the cancel ✕, Complete and the comment icon in one cell. The toggles are 90 × 30 rectangles with radius 2 (canvas 80 × 26, radius 4). Fills and text colours are the canvas ones: themeLight with Grayscale00 text for In Progress, `ColorFade(Green, .4)` for Complete.
  - **Cluster history panel:** it is `wide` (the canvas context is the right half: `(W/4)·3` from X = W/2). The History row has the IconOnly ArrowSync refresh (32 × 24). Each note has a 4-px themePrimary left bar, "Comment:" Semibold, the comment, the date and the right-aligned user name (with ellipsis), then a 1-px themePrimary rule. The note and the actual-task-state tables use the `ChecklisAsHTMLTable` styles (#eceff1 Semibold 12-px header, #dededf borders, 11-px nowrap rows with ellipsis and the text as tooltip, 10 % / 40 % first columns). The footer without Save is the shared outlined Cancel with ✕ (new `PanelCancelButton` in `@/components`, also used inside `PanelButtons`).
  - **Comment panel:** it already matched: shared `TextAreaField` (red `*` before the label, counter on the label row) and `PanelButtons`.
  - **Not matched:**
    - The PO describes In Progress as blue text; the canvas `Color` is Grayscale00, so that is kept.
    - The passed-gate icon is the canvas NotStarted colour (pale on green), not pure white.
    - Below about 1100 CSS px (for example 1366 at 125 %), the table scrolls inside its own box; the page does not scroll sideways.
  - No behaviour, rule, hook, caption, `aria-label` or `data-testid` changed. The approval-flow actions stay disabled with their `EXCLUDED.*` reason (X3).

## D30 · PM Team (Project General Team Screen) redeveloped and connected (20 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and writes), and docs.
- Code: `src/features/pm/team/` and `src/data/team.ts`. Additive shared changes: `data/keys.ts` (`qk.teamAll`, `qk.team`, `qk.teamMemberDescriptions`) and an optional `saveTooltip` on `PanelButtons` (`components/CanvasFields.tsx`).
- Gap report: `gap-analysis/pm-team.md`. Canvas: `Project General Team Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml` (`gblAppResx.InputBlank`, `DefaultMiddleMaxLength`, `DefaultDefMaxLength`).

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 68 to 70: exactly one was added each time, none dropped (checked by key list after every call). pac changed only `.power/`, the new generated files and `power.config.json`.
- `vsb_projectmembers` (`vsb_projectmemberses`, key `vsb_projectmembersid`), `vsb_projectmemberdescriptions` (`vsb_projectmemberdescriptionses`, key `vsb_projectmemberdescriptionsid`).
- Both are Dataverse tables; the screen reads no Fabric SQL source.
- Column names come from the generated models. The description lookup is `_vsb_projectdescription_value` / `vsb_ProjectDescription@odata.bind` (the old checklist guessed `vsb_ProjectMemberDescription`). The gallery's `'Project Member Description'.Description` is `vsb_projectdescription`; the dropdown's Name is `vsb_name`. `Member` is a lookup to `aaduser` (`vsb_projectmembers_Member_aaduser`, customizations.xml).

Already registered and reused (rule 17): `vsb_project`, and `aaduser` through `searchEntraPeople` / `getEntraPeople` (`data/adminGatesApprovals.ts`) for the search and for the member and manager names and mails, under the shared `qk.entraPeopleSearch` key.

**Live writes** (each a `WritePlan` from `rules.ts`, run by `usePlanWrite`):
1. **Save** (`pcf_btn_…_Buttons_Save.OnChange`): one create (Add Member) or one update (Edit) of `vsb_projectmembers`. It writes `vsb_name` = `MBR-{mail}`, the project, description and member binds, `Trim(Comment)`, and `owningbusinessunit@odata.bind` = the project's `'Besitzer (Unternehmenseinheit)'`. Add and edit send the same payload, as the canvas `Patch` does. `Position` is not written (commented out in the canvas).
2. **Delete** (`cmp_PopUp_Member_Delete_Confirmation.OnConfirm`): one delete, through `executePlan`, which checks the SDK result (rule 14).

After either, the panel or dialog closes and the selection clears, as in the canvas.

**Server automation:** none. No workflow JSON and no `SdkMessageProcessingStep` in the extract mentions `vsb_projectmembers`, so adding or removing a member grants no Teams / SharePoint membership and sends no mail. The canvas calls no flow (no `.Run(`). Nothing is left out for that reason.

**Not ported (no behaviour of their own):** the `SVGImages` radio images (now the radio's checked state), the unreachable leave dialog (`locLeaveGeneralDataConfirmationDialog` is never set), the `colProjectsPrincipals*` shape template, and the hidden Reset button (the panel draft is rebuilt from the selected member each time it opens). `NotConnectedNotice` is removed.

**Corrected (would have failed or shown wrong data):**
- **Project read:** Project ID is `vsb_name` (was `vsb_internalprojectid`). The Deputy is `_vsb_deputyprojectmanagerentra_value`. The two mails come from Entra (the `*mail` columns did not exist).
- **People search:** reads `aadusers` (was the unverified `vsb_microsoftentraids` with `vsb_*` columns). Blank text searches nothing.
- **Binds:** member `/aadusers(<id>)`; description `vsb_ProjectDescription`; `bind` now comes from `@/data/odata` (it was imported from another feature).
- **Manager rows:** the "Project Manager" row always shows, blank when the project has none (the canvas `ClearCollect`; the code had hidden it).
- **Selection:** the radio is a toggle, so a second click clears it (a native radio could never be cleared). Add Member, close, Cancel, Save and Delete clear it, as in the canvas.
- **People picker:** uses the shared `PeoplePicker` (one person, removable, searchable again). Before, a picked person could not be changed.
- **Lock banner:** with no project it shows all five lines (every condition is blank). It is hidden while loading. Its lines carry their canvas label names.
- **Messages:** `INPUT_BLANK` (`gblAppResx.InputBlank`) shows under each field, with the canvas label names. The invented gate-reason strings are removed (the canvas shows none).
- **Rule 16:** these controls carry the canvas `AccessibilityLabel`s (their control names): the picker, the comment box, the panel close (`psf_…_CommandBar`), Save / Cancel and the radio. Save has its canvas Tooltip "Add Project Member" and the picker its Tooltip "Search member". The Name cell's tooltip is the member's mail.
- **Option values** are pinned to the pac-generated `Vsb_projectmembersesvsb_position` (UT-TEAM-034).

**SOURCE DEFECTs fixed** (each marked in `rules.ts`, with a test):
1. **An empty picker saved the first Entra row.** `LookUp('Microsoft Entra IDs', Or(IsBlank(First(SelectedPeople)), …))` matches the first row when nothing is picked. The plan now refuses (UT-TEAM-024, 031).
2. **The comment counter showed "n/256"** while `MaxLength` is 100. It now shows "n/100" (`commentCounterCanvasParity`, UT-TEAM-033).
3. **The save result was never visible:** the success / error text is written and blanked in the same handler. Both are shown now (`WriteFeedback`, UT-TEAM-032).
4. **The delete error was never visible:** `locDeleteMemberlDialogText` is bound to nothing. It is shown now (UT-TEAM-027).
5. **The lock height and visibility disagree** (Project Start Date vs End Date). Resolved to End Date, the visibility rule (`pageLockCanvasHeightParity`, UT-TEAM-008c). Carried over from the UI build.

**DIVERGENCEs:**
- Edit pre-selection: the canvas reads `Office365Users.UserProfile(Member.Id)`; here the persona is the member's `aaduser` row (D25-Q6). `aaduserid` equals the Entra object id (measured, `data/comments.ts`), so the Member bind is the same row.
- `DataSourceInfo` / `RecordInfo` pass, and Dataverse decides (D1, `TEAM_PERMISSIONS`).
- People search returns at most 25 rows (`PEOPLE_SEARCH_TOP`, shared with General Data and Gates Approvals). The canvas has no cap.
- Save's error text names the table instead of `FirstError.Source` (as in D25). Delete shows no progress overlay, because the canvas shows none.
- NEW texts: `TEAM_SCREEN_TEXT` (the load-error state, rule 19) and the two plan refusals in `MSG` (not reachable through the UI).
- Kept as the canvas:
  - the Description dropdown lists every `Project Member Descriptions` row, unsorted and unfiltered (the old checklist's `$orderby vsb_order` named a column that does not exist);
  - the same person can be added twice.

**Tests:**
- `rules.test.ts`: 44 tests. Ids are kept. 002, 008b, 009–013, 017, 018, 020, 021, 026 and 027 were rewritten because they pinned the old behaviour; 029–037 are new.
- `Screen.test.tsx`: 901–909 (they replace the not-connected 901–905).
- `ScreenRoutes.test.tsx`: Team is checked as connected by its root test id, with `@/data/team` mocked.

**Open questions for the product owner:**
1. **Teams / SharePoint membership:** nothing in the solution adds a project member to the project's Team or SharePoint site (no flow or plugin on `vsb_projectmembers`). Is that expected, or is a process missing from the export?
2. **Description dropdown:** keep the canvas order (unsorted, inactive rows included), or sort by Name and hide inactive descriptions?
3. **Duplicates:** the canvas lets the same person be added twice. Keep that, or refuse a person who is already a member?
- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the lock message is the dark `con_Milestones_Page_LockMessage_4` box (RGBA(89,89,89), white 20-px icon and text, PaddingLeft 20) instead of a light-grey strip with a blue icon; the members grid sits in the canvas content padding (20 left, 10 right, 20 top) and is the fixed 790-wide grid of the header labels (40-px lead with the 16-px selection dot, then Description · Display Name · Comment at 250 each), with the 32-px Grayscale40 header and 34-px rows in 8 pt (10.67 px), instead of a full-width table with 44-px rows. No behaviour, caption, `aria-label` or `data-testid` changed.

## D31 · PM Planning (Project Planning Screen) redeveloped and connected (20 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and writes), and docs.
- Code: `src/features/pm/planning/` and the new `src/data/planning.ts`. Additive shared change: `data/keys.ts` (`qk.planningAll`, `qk.planning`, `qk.aquisitionTypes`, `qk.planningChoices`). No shared component was changed.
- Gap report: `gap-analysis/pm-planning.md`. Canvas: `Project Planning Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml` (`DefaultMaxLength` 55, `DefaultLongMaxLength` 300, `gblAppResx.NumericTwoDecimals`, `colCustomChoiceValues`).

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 70 to 73: exactly one was added each time, none dropped (checked by key list after every call). pac changed only `.power/`, the new generated files and `power.config.json`.
- `vsb_permit` (`vsb_permits`), `vsb_aquisitionstatus` (`vsb_aquisitionstatuses`), `vsb_aquisitiontype` (`vsb_aquisitiontypes`).
- All three are Dataverse tables; the screen reads no Fabric SQL source.
- Already registered and reused: `vsb_project`, `vsb_projectplanning` (D27) and `vsb_customchoicevalue` (D25). The `loadProjectPlanning` in `data/generators.ts` reads only the height columns, so `data/planning.ts` has the full read.
- Column names come from the generated models. The acquisition type's caption is `'Status Name'` (`vsb_statusname`); `vsb_name` is its Id (the earlier hook doc and the skeleton mapped `vsb_name`). The status's project lookup is `vsb_projectid` (`vsb_ProjectId@odata.bind`).

**Live reads:** the project (`vsb_name` = Project ID, `vsb_projectname` = Project Name); the planning row (`$top=1` by project); the planning row's permits (no sort, as the canvas; the old hook doc added an `$orderby`); the two acquisition kinds' types by `Order`; the project's acquisition statuses, joined to their type and sorted by the type's `Order` on the client (the Web API cannot order by a lookup's column); the Legal Planning Basis and Permit Procedure choices, country-neutral or the project's country, by `Order`. With no project country every row is offered, as in the canvas (the old filter returned only the neutral rows then).

**Live writes** (each a `WritePlan` from `rules.ts`; every create and every canvas update carries `owningbusinessunit@odata.bind`):
1. **On visit** (`OnVisible`), inside the reads, guarded so a second run writes nothing: no planning row → one create (Project, Name, the project's business unit); a type with no acquisition row → one create per type, In personam first, then In rem, each by `Order`. A refused seed is traced and the read continues, as the canvas `Patch` has no `IfError`.
2. **Save** (`pcf_…_ButtonsSave`): one update of `vsb_projectplannings` (a create when the row is missing), with the canvas columns on every save: Project, Name, the form fields, the two `Custom Choice Values` binds, the project's business unit. Secured Access and Repowering Details are blank for Repowering = No; the height is blank while the toggle is off.
3. **Permit Save**: one create or update of `vsb_permits` with the Project Planning bind, the five fields and the PLANNING row's business unit, on create and update alike. **Permit Delete**: one delete through `executePlan`, which checks the SDK result (rule 14).
4. **Acquisition Save** (Save_UnderLaw / Save_InRem): one update with Secured, Required, the fraction and, as the canvas re-writes them, Project, Type and the project's business unit. **Clear & Save**: one update blanking the three values.

Texts: the canvas loading texts ("Loading, Please wait...", "Project Planning will be saved, please wait...", "Saving Aquisition Status..."), the Notify texts ("Project Planning data was successfully saved!", "Permit was successfully added!" (after an edit too, as the canvas), "Permit deleted.") and the `Error: …` texts, which name the table instead of `FirstError.Source` (as D25). The acquisition error is the canvas text verbatim, typo and wrong entity included: "Error: assosiated Shareholder Entity could not be saved." (Q2).

**Server automation:** none. No workflow and no `SdkMessageProcessingStep` in the extract is triggered by `vsb_projectplanning`, `vsb_permit`, `vsb_aquisitionstatus` or `vsb_aquisitiontype`. `CreatingTeamsandSPOSite-ProjectCreation`, `UpdateTeamsandSPOSite`, `ManualTrigger-UpdateTeamsandSPOSite` and the gate / checklist approval flows only READ the planning row. The canvas calls no flow (no `.Run(`); nothing is left out for a flow.

**Not ported (no behaviour of their own):** `colPlanningFormValidation` (dirty and valid are derived), the commented-out bulk save, the `SVGImages` selection dot (now the row's radio state), the `Trace` warning, the report-problem panel (the shell's). **Documented gap:** the leave dialog (`cmp_PopUp_Leave_Planning_Confirmation`) is not rendered, because the shell's `HashRouter` cannot block navigation (same gap as D25 / D26); its texts stay in `rules.ts`. `NotConnectedNotice` is removed.

**Corrected (would have failed or shown wrong data):**
- Cooperation Details `MaxLength` 300 (D15e, resolved): the 55-character slice would have truncated a stored value on Save.
- Acquisition gallery columns in the canvas order: Types · Secured · Required · Aquisition Status [%] (the code had Required before Secured).
- Gallery % cell: the stored fraction × 100, not rounded down, blank fraction 0, "N/A" for Required = 0 (canvas). The panel % is computed as `Secured × 100 / Required`, so 29 of 100 shows 29 (binary floating point gave 28).
- Reset semantics: Repowering = No / Unknown and unchecking the height toggle restore the STORED values (`Reset`); they do not blank them. With Repowering = Unknown the stored Secured Access is kept on Save, as in the canvas. Cooperation no longer clears Partner and Details (the canvas OnChange only marks dirty).
- The height display rounds like `"#0.0#"` (it truncated).
- The permit grid shows `Text(date, "d/mm/yyyy")`, blank for no date (the earlier "19 Oct 2026 (Plan)" came from a GUIDE screenshot without a log entry).
- New Permit, the panel close and Cancel, and the footer Cancel clear the permit selection, as in the canvas.
- Every write's Owning Business Unit and binds follow the canvas `Patch`: Project and OBU on every planning save; the planning bind and the planning row's OBU on every permit save; Project, Type and OBU on the acquisition Save.
- The lock banner shows all five lines with no project, hides while loading, and its lines carry their canvas label names. The invented hint and gate-reason strings and the unused "permit incomplete" text are removed (the canvas shows none).
- Comments corrected: `fn_Numeric_Revenues` lives on Project Revenues Screen and is reachable cross-screen, so the canvas height validation is live; "Clear & Save" is honestly labelled in the canvas (there is no "Cancel that clears" defect).
- **Rule 16:** every control now carries its canvas `AccessibleLabel` (its control name) as `aria-label`: the five dropdowns, the five text inputs, the footer Save / Reset, the permit panel Save / Cancel / close (`pcf_com_…_CommandBar`), the acquisition panel buttons, close, LLA Type and % fields. The earlier captions were wrong against the canvas (C4). The permit row radio uses the selection-dot name with the row id appended. Secured / Required have `MaxLength` 3; the multiline fields are text areas. All ids are literals now, so the canvas-identity gate verifies 33 of them (0 findings).
- **Option values** are pinned to the pac-generated enums (`Vsb_projectplanningsvsb_cooperation` / `_repowering` / `_planningbasiscategory`, `Vsb_permitsvsb_*datetype`, `Vsb_aquisitiontypesvsb_type`) by UT-PLAN-060.

**SOURCE DEFECTs fixed** (each marked in `rules.ts`, with a `…CanvasParity` twin and a test):
1. **Height error label** uses `And` where `Or` is meant, and its range branch is un-negated (`validateHeightLimitCanvasParity`, UT-PLAN-017/018). Carried over.
2. **"Secured must be between 0 and 100."** contradicts its own 0–999 check; the message says 999 (`MSG_CANVAS.securedRange100`). Carried over.
3. **In-rem acquisition Save** divides without `IfError`, so Required = 0 fails the Patch; both kinds now store 0, as In personam does (`aquisitionFractionCanvasParity`).
4. **Acquisition seed** is all-or-nothing per kind, so a type added later never gets a row; the missing types are seeded (`planAquisitionSeedCanvasParity`).
5. **Lock banner** height tests Project Start Date, visibility End Date; End Date is used (`pageLockCanvasHeightParity`). Carried over.
6. **`Text(0, "#")`** showed a stored height of 0 as blank, which blocked Save with the toggle on; 0 shows "0" (`formatOneToTwoPlacesCanvasParity`).
7. **Footer Cancel** reset ten fields but not the height toggle and value, while clearing every dirty flag; it now resets everything (`resetPlanningFormCanvasParity`).
8. **Footer Cancel after a save** stayed disabled for the rest of the visit (`locAllowPlanningReset` is only set back by OnVisible); it now follows the dirty state (`canResetCanvasParity`).

**DIVERGENCEs:**
- `DataSourceInfo` / `RecordInfo` (`CanEditSelectedProject`, permit Edit / Delete) have no SDK equivalent: they pass and Dataverse decides (D1, `PLANNING_CAN_EDIT`).
- Clear & Save does not arm the planning Save (the canvas marks the `AquisitionStatus` row dirty, so an unchanged planning patch could be sent); `canSaveCanvasParity`.
- The panel % shows nothing while Secured or Required is blank (L4; canvas 0), "N/A" for a non-numeric input (canvas 0) and for Required = 0 (canvas).
- Secured Access stops at 100 characters (the column's maximum); the canvas sets no `MaxLength`.
- A whitespace-only permit name does not enable Save (the canvas `IsBlank` accepts it); the name is trimmed on save.
- Dirty is derived from the values, so reverting a value makes the form clean again (as D25).
- NEW texts: `PLANNING_SCREEN_TEXT` (the load-error state, rule 19) and the plan refusals in `REFUSAL` (not reachable through the UI).

**Tests:**
- `rules.test.ts`: 65 tests. Ids are kept where the case survives; 008–010, 014, 020, 023, 026, 030 and 037–039 were rewritten because they pinned the old behaviour; 042–049 and 060 are new.
- `Screen.test.tsx`: 901–908 (they replace the not-connected 901–905).
- `ScreenRoutes.test.tsx`: Planning is checked as connected by its root test id, with `@/data/planning` mocked.

**Open questions for the product owner:**
1. **Hidden values are saved:** as in the canvas, Cooperation Partner / Details stay stored when Cooperation changes to No or Unknown, and Secured Access stays stored for Repowering = Unknown. Keep that, or blank hidden fields on Save?
2. **Acquisition error text:** the canvas says "Error: assosiated Shareholder Entity could not be saved." (a typo, and the wrong entity). Keep it verbatim, or correct it to name the Aquisition Status?
3. ~~**Permit dates**~~ — **answered (L3, 20 Oct 2026): new format, implemented.** See below.
4. ~~**Panel percentage**~~ — **answered (L4, 20 Oct 2026): show nothing, implemented.** See below.
5. **Leave guard:** a router blocker needs a data router in the shell (shared with D25 / D26). Approve that shell change? **→ Built 20 Oct 2026: the shared `UnsavedChangesGuard` (D35).**

**Product-owner answers implemented (20 Oct 2026):**
- **L3 — permit dates.** Grid (`lbl_…_PermitsRowSubmitted` / `…Approved`): `dd/mm/yyyy` with a two-digit day (`permitDateCell`; DIVERGENCE from the canvas `"d/mm/yyyy"`, kept as `permitDateCellCanvasParity`), built from the stored date's own parts. Colour: the canvas `FontColor` (Y:1627, 1638) is `If('… Date Type' = Actual, ColorValue(gblAppTheme.palette.themePrimary))`, so an Actual date is `palette.themePrimary` blue and a Plan (or untyped) date the default black text (`permitDateIsActual`). Panel input: the canvas `DatePicker` has `Format: LongAbbreviated` and `StartOfWeek: Monday`; the date now shows as "Mon, Oct 19, 2026" (`permitInputDate`, local parts) with a "Plan" / "Actual" tag from the date's own type (`permitDateTag`, NEW — the canvas shows the type only in the radio). New shared component `components/TaggedDateField.tsx` (Fluent `DatePicker` + `Badge`, exported from `index.ts`); the picker keeps the canvas name on `aria-label` / `data-testid`; the tags are `planning-permit-submission-date-tag` / `planning-permit-approval-date-tag`. Tests: UT-PLAN-030 (rewritten), 061–063, 901 (updated), 909 (new).
- **L4 — panel %.** `securedPercent` returns "" while Secured or Required is blank (neither "N/A" nor 0); the canvas 0 is `securedPercentCanvasParity`. The stored fraction is unchanged (blank cannot be saved). UT-PLAN-020 rewritten.
- L1, L2 parked (current behaviour kept). Note for the identity gate: the two `dte_…` ids now go through `TaggedDateField`'s `name` prop, which the gate does not parse (Planning reports 31 verified ids instead of 33; both names are unchanged).
- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the screen no longer locks itself to the viewport with an inner scroll box (that box cut off the Height limitation field and the Permits grid); the shell scrolls and the Save / Cancel row is the canvas 50-px row (gap 10, PaddingRight 10, 96 × 32) at the bottom of the white panel. The lock message is the dark `con_Milestones_Page_LockMessage_5` box; the tab strip is 50 px with the TabList half wide. General is the canvas wrapping row of two 380-wide forms (Cooperation · Partner · Details with PaddingTop/Bottom 20; Legal Planning Basis · Category · Procedure · Details with PaddingTop 20), 70 / 94 / 178-px field boxes inset 20 px with Semibold labels, then the Height limitation row (40-px toggle row at X 10, a 380-wide field) and the Permits block (command bar at X 40; a #FAFAFA 36-px header and 34-px rows at X 20, `Min(700)` wide, columns 30 / 240 / 180 / 180). Repowering is one 380 column. Aquisition Status is two `Min(780)` blocks (gap 10) with a #FAFAFA header (Semibold 14.67-px name over the captions), 29-px rows with a hoverButton rule, 14.67-px RGBA(50,49,48) text and right-aligned Semibold counts (Name 300, Secured 100, Required 100, % 160, action 60). Not matched: the `{Len}/N` counters stay under the field (the shared `TextAreaField` places them); the canvas header puts the block name and "Types" in one 44-px cell, here the name is a band above the table's header row. No behaviour, caption, `aria-label` or `data-testid` changed.

## D32 · PM Grid Operator (Grid Operator Screen) redeveloped and connected (20 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and writes), and docs.
- Code: `src/features/pm/grid-operator/` and the new `src/data/gridOperator.ts`. Additive shared change: `data/keys.ts` (`qk.gridOperatorAll`, `qk.gridOperator`). No shared component was changed. The project is read with Planning's `loadPlanningProject` (`data/planning.ts`, reused, not copied).
- Gap report: `gap-analysis/pm-grid-operator.md` (53 requirements: 24 covered, 12 partial, 10 missing, 7 wrong before this change). Canvas: `Grid Operator Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml` (`DefaultMaxLength` 55, `gblAppResx.NumericOneDecimals` / `NumericThreeDecimals`), `Components/fn_Numeric`. The hidden-controls tool reports 0 hidden controls on this screen.

**Table registered** with `pac code add-data-source -a dataverse -t vsb_gridoperator`: the `"primaryKey"` count went from 73 to 74, exactly one added (`vsb_gridoperators`), none dropped (checked by key list). pac changed only `.power/`, the new generated files and `power.config.json`. `vsb_project` was already registered. It is a Dataverse table; the screen reads no Fabric SQL source.
- Column names come from the generated `Vsb_gridoperatorsModel` (the reference JSON has no `vsb_GridOperator` attributes): all ten columns of `GRID_OPERATOR_COL` are confirmed, the project lookup is `vsb_projectid` (`vsb_ProjectId@odata.bind`), and both option sets are 952850000–2 Yes / No / Unknown (pinned by UT-GRIDOP-040). `customizations.xml`: Operator / Expansion Details hold 100 characters, Substation Operator 256; lengths have 4 decimals, diameters and voltage 2.

**Live reads:** the project (`vsb_name` = Project ID, End Date, Project Start Date, Total Capacity, Net Yield p50, Cluster State, business unit), re-read on every visit as `OnVisible`; the project's `Grid Operators` row, `$top=1` by `_vsb_projectid_value` (no row is the normal state; Save then creates).

**Live write** (a `WritePlan` from `rules.ts`, run by `usePlanWrite`): **Save** (`pcf_…_ButtonsSave`) — one update of `vsb_gridoperators`, or one create when the project has no row, with the ten form columns plus the Project bind and the project's business unit (`owningbusinessunit@odata.bind`) on every save, as the canvas `Patch`. The row is then re-read, as the canvas re-`LookUp`s it. Texts: the canvas success Notify "Grid operator data was saved successfully!" and the error Notify "Error: Grid operator data could not be saved. Internal error: originated on vsb_gridoperators. Message: …" (the table stands in for `FirstError.Source`, as D25). The canvas shows no progress text for this save, so none is shown (Save is disabled while it runs). Nothing is written on visit.

**Server automation:** none. No workflow and no `SdkMessageProcessingStep` in the extract is triggered by or reads `vsb_gridoperator`, and no plugin is registered on it. The screen writes no `vsb_projects` column. The canvas calls no flow (no `.Run(`); nothing is left out for a flow. Apply / Apply All do not exist here (D20).

**Not ported (no behaviour of their own):** `colGridOperatorFormValidation` (dirty and valid are derived), the ten `Reset()` calls (Cancel restores the bound values), `locAllowGridOperatorReset` (see defect 6), the header and report-problem panel (the shell's). **Documented gap:** the leave dialog (`cmp_PopUp_Leave_GridOperator_Confirmation`) is not rendered, because the shell's `HashRouter` cannot block navigation (same gap as D25 / D26 / D31); its texts and `shouldPromptOnLeave` stay in `rules.ts`. `NotConnectedNotice` is removed.

**Corrected (would have failed or shown wrong data):**
- Numbers display ROUNDED like `Text(x, "#0.0#")` / `"#0.0##"` (1.2345 km shows 1.235). The code truncated, citing a spec test rather than the canvas (gap U13; resolved as Planning's height, D31).
- Text fields are not cut to 55 characters on save: the input stops typing at 55 (`MaxLength`), but a longer stored value (the columns hold 100 / 100 / 256) is no longer truncated by an unrelated save (as D31).
- Project and Owning Business Unit are written on every save, as the canvas `Patch` (they were sent on create only — gap D6).
- The save error text is the canvas one; the old comment said the canvas had no error Notify (gap B8).
- With no project the lock banner shows all five bullets (it showed only "• General"); the banner, its title, icon and bullets carry their canvas names (`con_Milestones_Page_LockMessage_6`, `icon_milestones_lock_6`, `lbl_…_VisibilityMessage_27`–`_32`). The invented per-bullet hints, the Save-reason strings and the tab error badge are removed (the canvas shows none).
- **Rule 16:** every field's `aria-label` is its canvas `AccessibleLabel` (the control name), and Save / Cancel carry `pcf_GridOperator_DisplayProjectBodyRightContent_ButtonsSave` / `…ButtonsReset` (they had the captions — gap U3, U5). All ids are literals; the canvas-identity gate verifies 16 of them (0 findings).
- Operator, Grid expansion details and Substation operator are multiline (`TextAreaField`) with `maxLength` 55 and the counter; each tab is one column, at most 380 px wide (`Min(380, Parent.Width)`); Save has the CheckMark icon, Cancel the Dismiss icon in outline style.
- Loading and load-error states (rule 19): an `EmptyState` on a failed read; fields and Save disabled while loading.

**SOURCE DEFECTs fixed** (each marked in `rules.ts`, with a `…CanvasParity` twin and a test):
1. **Operator `OnChange`** updates the `GridExpansionRequired` validation row (`dirtyFieldsCanvasParity`). Carried over.
2. ~~**Grid Connection fields**~~ — **REVERTED (R1, 20 Oct 2026).** The canvas has no `DisplayMode` or lock / Draft validation on the six Grid Connection controls, so they stay editable on a locked or Draft project, as the canvas. See below.
3. **Lock banner** height tests Project Start Date, visibility End Date; End Date is used (`pageLockCanvasHeightParity`). Carried over.
4. **Save gate** omits the grid-voltage error label, so an invalid voltage could be saved (`canSaveCanvasParity`, UT-GRIDOP-018). Carried over.
5. **`Text(0, "#")`** shows a stored 0 as blank, and because the canvas Save writes `Value()` of every field, the next save of any field overwrote that 0 with blank. 0 now shows "0" (`formatDecimalCanvasParity`, UT-GRIDOP-033). New.
6. **Cancel after a save** stayed disabled for the rest of the visit (`locAllowGridOperatorReset` is only set back by `OnVisible`); it now follows the dirty state (`canCancelCanvasParity`, UT-GRIDOP-035). New, as D31 defect 8.

**DIVERGENCEs:**
- `CanEditSelectedProject` (`DataSourceInfo` / `RecordInfo`) has no SDK equivalent: it passes and Dataverse decides (D1, `GRID_OPERATOR_CAN_EDIT`). The fields are gated on it as well as Save (gap S5); with the constant `true` this changes nothing today.
- The tab persists through `?tab=` instead of resetting to Grid Operator on every visit (gap B1), as Planning.
- Dirty is derived from the values, so typing a value back makes the form clean again (as D25 / D31).
- Numbers are formatted, validated and parsed in en-US (dot) notation, as the other connected PM screens; the canvas `fn_Numeric` branches on `Language()` (gap S12). The voltage guard itself rejects a comma.
- The lock banner keeps the shared PM style (light grey, as Planning and Team); the canvas is dark grey (RGBA 89, 89, 89) with white text. One shared `PageLockNotice` is the D17 f backlog item.
- The character counter sits under the field (the kit's `TextAreaField`); the canvas puts it right-aligned on the label row.
- NEW texts: `GRID_OPERATOR_SCREEN_TEXT` (the load-error state, rule 19) and `REFUSAL.noProject` (not reachable through the UI).

**Tests:**
- `rules.test.ts`: 55 tests. 002, 005, 006, 016, 018, 020, 023–026 and 028 were rewritten because they pinned the old behaviour (truncation, create-only binds, the 55 cut, `allowReset`, the invented reasons); 033–040 are new.
- `Screen.test.tsx`: 901–908 (they replace the not-connected 901–904): bound values, canvas ids and `AccessibleLabel`s, lock and Draft gating of both tabs, the update and create jobs, an inline error, the load-error state.
- `ScreenRoutes.test.tsx`: Grid Operator is checked as connected by its root test id (`Grid Operator Screen`), with `@/data/gridOperator` mocked.

**Open questions for the product owner:**
1. ~~**Grid Connection gating**~~ — **answered (R1): canvas behaviour, implemented.**
2. ~~**Diameter decimals**~~ — **answered (R2): one decimal (canvas); already implemented, no change.**
3. **Leave guard:** a router blocker needs a data router in the shell (shared with D25 / D26 / D31). Approve that shell change? **→ Built 20 Oct 2026: the shared `UnsavedChangesGuard` (D35).**

**Product-owner answers implemented (20 Oct 2026):**
- **R1 — Grid Connection fields follow the canvas.** Checked `Grid Operator Screen.pa.yaml` Y:935-1507: the six controls (Substation construction required, Substation operator, the two lengths and two diameters) and their containers carry no `DisplayMode` and no lock / Draft validation; only the tab strip and the four Grid Operator controls do. So `canEditField` now returns the canvas gating for them (editable on a locked or Draft project); Save stays disabled there (its own `DisplayMode` tests Draft and the lock). The reverted fix is kept, NOT live, as `canEditFieldAllGated`. `canEdit` (constant `true`, D1) is still folded in. Tests inverted: UT-GRIDOP-022, the Draft case, 903 (fields enabled, Save disabled).
- **R2 — Diameter: one decimal.** `validateDiameter` already uses `isDecimalWithPlaces(…, 1)`, as the canvas `fn_Numeric_GridOperator.IsOneDecimal` (Y:1196, 1409); no code change, comment updated (the stored-12.75 inconsistency stays as the canvas has it).
- Leave guard (Q3) is the separate shared X1 build.
- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the screen no longer locks itself to the viewport (the shell scrolls; the Save / Cancel row stays at the bottom of the white panel); the lock message is the dark `con_Milestones_Page_LockMessage_6` box (RGBA(89,89,89), white text, PaddingLeft 20) instead of a light-grey strip; the tab strip is 50 px with the TabList half the width; each tab is one `Min(380, Parent.Width)` column with PaddingTop 20, 70-px single-line and 102-px multiline field boxes inset 20 px and Semibold labels; the button row is the canvas 50-px row (gap 10, PaddingRight 10, 96 × 32 buttons) without the extra top border. Not matched: the `{Len}/55` counters stay under the field (the shared `TextAreaField` places them; the canvas puts them right-aligned on the label row). No behaviour, caption, `aria-label` or `data-testid` changed.

## D33 · PM Revenues (Project Revenues Screen) redeveloped and connected (20 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and writes), and docs.
- Code: `src/features/pm/revenues/` and the new `src/data/revenues.ts`. Additive shared changes: `data/odata.ts` (`leDate`, `geDate`, as `gtDate`), `data/keys.ts` (`qk.revenuesAll`, `qk.revenues`, `qk.revenuesReference`). The currencies, the country inflation profiles and the cluster states are read through the existing `loadCurrencies` / `loadCountryInflation` (`data/landLease.ts`) and `listProjectStates` (`data/generalData.ts`), not copied. No shared component was changed.
- `data/dataverseNames.ts`: the stale `CHOICE.hedgingType` entry was removed (see "Hedge-type fix").
- Gap report: `gap-analysis/pm-revenues.md` (118 requirements: 45 covered, 27 partial, 23 missing, 23 wrong before this change). Canvas: `Project Revenues Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml` (`gblAppResx`, `colRevenueSubaccounts`). The hidden-controls tool's five live items are ported: `btn_IndividualHedgeVolumeDuration_Recalculate` (`generateVolumeRows`, now run on every start / duration / Reset-to-COD change), `btn_ProjectRevenue_AddEdit_SaveFunctionality` (the save), the inflation-profile text input; `drp_…_AreaInflationProfile_3` and its container are hidden and their payload use is commented out, so they are not rendered.

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 74 to 77: exactly one was added each time, none dropped (checked by key list after every call). `check-power-sources` reports 77 registered and 0 problems.
- `vsb_balancingprice` (`vsb_balancingprices`), `vsb_revenueindividualhedgevolume` (`vsb_revenueindividualhedgevolumes`), `vsb_revenuesubaccount` (`vsb_revenuesubaccounts`).
- Already registered and reused: `vsb_project`, `vsb_projectstate`, `vsb_projectrevenue` (D26), `vsb_energyyield` (D28), `vsb_countryinflationprofile`, `transactioncurrencies` (the canvas `Currencies`, D24).
- Column names come from the generated models (`Vsb_projectrevenuesModel`, `Vsb_balancingpricesModel`, `Vsb_revenueindividualhedgevolumesModel`); `dataverse-attributes.json` has none of the three revenue tables. All 14 `Is … Standard Assumption?` columns exist. Binds: `vsb_Project`, `vsb_Subaccount` (`/vsb_revenuesubaccounts`), `vsb_Currency` (`/transactioncurrencies`), `vsb_RevenueContract`, `owningbusinessunit`.

**Update 29 Oct 2026 (D57):** `Assumptions Revenues SQL` is now connected for this screen and the
notice below is removed. The visual parity pass in D57 also corrects several layout values recorded
here (panel 760, not 860; the dark header rule is themePrimary; the add-button border is 2 px).

**Not connected (product decision D2):** `Assumptions Revenues SQL` is a Fabric SQL source (`[dbo].[AssumptionsRevenue]`, as D26/D28 found), not a Dataverse table. The standard-assumption engine (`applyRevenueEngine`, the old in-Screen `applyAssumptions` moved to `rules.ts`) therefore runs over no rows: nothing is standard, no price, duration, inflation or hedged volume is derived, and the description is the bare "<type> <country>". A NEW notice (`REVENUE_SCREEN_TEXT.assumptionsNotConnected`) shows in the contract panel. Every engine rule stays tested. `Tarrif Price Standard Assumptions` is only in commented-out formulas and is not read. The other sources (Energy Yields, Country Inflation Profiles, Revenue Subaccounts, Currencies) are Dataverse tables and are connected.

**Live reads** (`data/revenues.ts`): the project (with `'Cluster State'.Order` from `vsb_projectstates`; `countryCode` is the country GUID — `Country.Country` is the primary key in Power Fx, the old "code" note was wrong); the project's contracts and balancing prices (`createdon asc`); the edited contract's individual volumes; the negative-price yield check (`$top=1`, active, Consider Negative Prices); `First(Sort('Revenue Subaccounts', Order))`; the EUR / PLN currency; the project country's inflation profiles; at Save time, the contracts overlapping the new term (`le` / `ge` date-only filters, the edited row excluded).

**Live writes** (each a `WritePlan` from `rules.ts`, run in order by `usePlanWrite`):
1. **Contract Save** (`planSaveContract`, after the hedge 100 % check for the % type and the Individual Volumes confirmation): the contract create / update with every canvas column — Name, Project, Subaccount, Label, Description, Currency, the German FiT numbers (0 when hidden), Tariff, Tariff p90, dates and durations, the inflation group, `'Inflation Country Area'` = the project's Area name, the project's Owning Business Unit, the 14 flags, Consider Negative Prices, NegativePriceManualOverride, Hedge Type, Hedged Volume, FixedContractedmwhpa — then the deletion of EVERY stored individual volume of an edited contract (any hedge type, as the canvas `RemoveIf`), then, for Individual Volumes, one create per year `{Year, RevenueContract, StartDate, EndDate, Owning Business Unit, IndividualContractedmwhpa}` (a new contract's rows bind `@created#0`).
2. **Contract Delete** (`planDeleteContract`): the contract only. `vsb_projectrevenue` → `vsb_revenueindividualhedgevolume` is `CascadeDelete: Cascade` (`customizations.xml`), so the canvas' following `RemoveIf(RevenueIndividualHedgeVolumes, …)` has nothing left to do; the app does not redo it. This answers the gap's D18 question.
3. **Balancing Save** (`planSaveBalancing`): Name `"Balancing Price " & n`, Project, Periods, Shift of COD (first / sole period only, else blank), Duration Year / Month, Price — no start / end date (see below). **Balancing Delete**: one delete.

Texts: the canvas spinner texts ("Validating Hedged Volume...", "Please wait, saving...", "Deleting Contract...", "Please wait, deleting..."), the info pop-up "Hedged Volume more than 100%" with the canvas range text, and the save `Notify` "Error: Contract could not be saved correctly. Internal error: originated on <table>. Message: …" (the table stands in for `FirstError.Source`, as D25). Deletes have no canvas error text; the shared write message is shown.

**Server automation** (verified against `04-flow-inventory.md`):
- **Plugin step "Balancing-price period date sync"** on `vsb_balancingprice` Create (`vsb_name, vsb_project`) / Update (`vsb_shiftofcoddatemonths`) computes the period dates. Neither the canvas nor this app writes them; this answers the gap's question 5. The COD-shift plugin on `vsb_projects` re-syncs them when the COD moves (D26).
- **No flow** is called (no `.Run(`) or triggered by these tables; the screen writes no `vsb_projects` column. No approval, project-create or Apply control exists here, so nothing had to be disabled.

**Hedge-type fix (the known bug).** The wrong value was `CHOICE.hedgingType.individualVolumes = 952850001` (`data/dataverseNames.ts:117`), not `CHOICE_FINANCE`: `CHOICE_FINANCE.hedgingType` was already 1 / 2 / 3 and matches the generated `Vsb_projectrevenuesvsb_hedgetype` (`HedgedVolume___` / `FixedVolumep_a__MWh_` / `IndividualVolumes`). Blast radius, by repo-wide grep: `CHOICE.hedgingType` had **no user** left — `milestones/rules.ts:72` (`HEDGE_TYPE_INDIVIDUAL_VOLUMES`) and `data/milestones.ts` already read `CHOICE_FINANCE` (D26), and `revenues/rules.ts` always did. The stale entry was removed rather than duplicated (rule 17), with a comment pointing at `CHOICE_FINANCE`. UT-REV-120 pins the whole `CHOICE_FINANCE.hedgingType` map to the generated enum and asserts `CHOICE` has no copy; UT-REV-121 pins Revenue Labels and Periods. `milestones/` was not changed; its suite passes.

**Corrected (would have failed or shown wrong data):**
- Every hook returned `notConnected()`; Save, Delete and Confirm wrote nothing. `NotConnectedNotice` is removed.
- The 14 standard flags were discarded (`const [, setFlags]`); they are now kept per field in the form (`FormStandard`) and written (`buildStandardFlags`). Edit reads them back (`standardFromStored`).
- Payload: `'Inflation Country Area'` and the Owning Business Unit added; Site Quality p90 / Correction Factor p90 follow their `= Wind` containers (a German Hybrid FiT wrote values where the canvas writes 0); a blank visible number is `Value("")` = null, not 0.
- Save gate (`pcf_…_Save_1.DisplayMode`, term for term): Site Quality p90 may be blank, an invalid Site Quality p50 blocks, `Trim(Description)`, and the inflation profile text is required even with the country toggle on (it then holds the country value).
- Add Contract opens with an EMPTY Type; the engine runs on the first Type selection (it pre-selected "PPA"). Add is gated on the page lock / Draft only; a missing subaccount shows in the panel and blocks Save (S4).
- Field behaviour: any edit makes the contract non-standard and removes "Standard " from the description (B8 — `MSG.standardDescription` is now the canvas text, so the description error can fire); a new start date sets the inflation start year; start / duration / Reset-to-COD regenerate the individual volumes; Tariff p90 = Bidding × CF p90 for Germany FiT, else the p50 tariff (B12); the country-inflation toggle and the start year look the value up (Italy adds the Area on the start year only, as the canvas); the negative-price re-sync icon; switching to % keeps the % value.
- Gates: the tabs, grids and commands are disabled, not hidden, while locked or Draft (S3); the inflation toggle is disabled for Germany & FiT (S14); the country toggle is always shown (S15); Balancing Price needs `'Cluster State'.Order >= 4` and < 10 rows, with the Cluster-4 message, the empty info tag and the grid each on its own canvas `Visible` (S6–S8); Shift of COD shows while editing the sole period (S21). The invented "Only the most recent period can be …" tooltips are removed.
- Texts (rule 7): the numeric errors are the canvas ones ("Numeric value without decimals", "… two decimals", "… three decimals", "… one decimals", "… two decimals."), the balancing ranges "Value must be between -25 and +50." / "-5 and +10."; the fifth lock bullet "• Change the project status from Draft" (D15 f; Finance shares `pageLock` and its canvas has the same text); balancing years 0…30 (D15 g).
- Grid (U7/U9/U11/U18): `dd.mm.yyyy` dates, `#,##0.00` tariff, `# / #0.0#` Site Quality, "x %" / "#,##0 MWh" hedged volume (blank for Individual), the currency NAME, the inflation cell `"#0.00 "` or the country / " Italy - <region>", the per-row Area (`'Inflation Country Area'`, Italy with the country profile).
- Rule 16: every `txt_` / `drp_` / `dte_` input carries its canvas `AccessibleLabel` (its name) as `aria-label` (it carried the caption); the tab list its `AccessibleLabel`; Add Contract / Add Balancing Price their canvas names; Save / Cancel their `pcf_…` names; the contract bar keys are the canvas `ItemKey`s (`editRevenueContract` / `deleteRevenueContract`); the balancing row actions `con_Main_Project_Overview_Header_SuitBar_CommandBar_1-<id>-editProject|deleteProject`. The lock banner uses the canvas fill RGBA(89, 89, 89) with white text and carries its control names. The canvas-identity gate verifies 31 ids (0 findings).
- `ITALY_PRICE_REGION` accepts the canvas "Valle d’Aosta" (U+2019) as well as U+0027.
- The load-error state (rule 19).

**SOURCE DEFECTs fixed** (each marked in `rules.ts`, with a twin and a test where it applies):
1. **`'Is Use Custom Inflation Standard Assumption?'`** tests `locRevenueInflationCountryProfile.StandardAssumptionValue` (what the standard says) instead of `.IsStandardAssumption`; the field's own standardness is written (`buildStandardFlagsCanvasParity`, UT-REV-116).
2. **Balancing create writes no Owning Business Unit**, unlike the contract and its volumes (CONVENTIONS rule 4); the create binds the project's business unit, updates leave the owner alone (`ownerCanvasParity`, UT-REV-109).
3. **Contract Edit / Delete `ItemEnabled`** asks `RecordInfo` of the previously selected contract; the selected row is the one asked about (no twin: `RecordInfo` passes under D1).
4. (Carried over) the price-curve fallback compares prices to years: the nearest-YEAR selection is used (`priceForYearCanvasParity`).
5. (Carried over) Shift of COD bounds: the inclusive visibility rule wins (`shiftOfCodMessageRuleCanvasParity`).
Reproduced and documented: the hard-coded `true` start-date flag (ambiguity 5); the balancing row bar's tooltip "Home screen navigation" (a copy-paste, kept verbatim); the Individual Volume rows' repeated literal ids (D16 c).

**DIVERGENCEs:**
- `CanEditSelectedProject` / `RecordInfo` have no SDK equivalent: they pass and Dataverse decides (D1).
- ~~The card gallery … is one table~~ — **reverted (V6, 20 Oct 2026):** the canvas card gallery is rebuilt (see below).
- The tab persists through `?tab=` (the canvas resets it on every visit), shown on the default tab while the tabs are disabled (B1, as D31/D32).
- The inflation Area term ignores the spaces around the hyphen (`sameInflationArea`; twin `countryInflationValueCanvasParity`, UT-REV-131): the region map follows 1.21.753 ("Centre-North") but the measured profile rows are spelled "Centre - North".
- The form's errors show inline under each field; the canvas collects them in the info button (U22). The subaccount error is inline in the panel.
- Numbers display in en-US notation, as the other connected PM screens (the canvas follows `Language()`).
- The hedge check reads the overlapping contracts in one server query when Save is pressed (the canvas `Sum(Filter(…))` per month).
- After a contract save the panel closes before the write, as the canvas; a failure is shown on the page.
- This canvas screen has no unsaved-data leave dialog; the shell's navigation-blocker gap (D25/D26) does not apply here.
- NEW texts: `REVENUE_SCREEN_TEXT` (the load-error state, the Fabric notice, the plan refusals).

**Tests:**
- `rules.test.ts`: 141 tests. Ids kept where the case survives; UT-REV-072, the inflation-branch case, UT-REV-062/066 (signatures) and the fixtures were rewritten because they pinned the old behaviour; UT-REV-100…136 are new, including the enum pins (120, 121).
- `Screen.test.tsx`: 901–910 (they replace the not-connected 901–907): captions, formats and canvas ids; lock / Draft gating with the grid still shown; the empty-Type Add panel; the edit save job (update + volume deletes); the hedge > 100 % pop-up; the contract and balancing deletes; the Cluster-4 gate; the balancing create with the owner; the load-error state.
- `ScreenRoutes.test.tsx`: Revenues is checked as connected by its heading "Revenue", with `@/data/revenues` mocked.

**Open questions for the product owner:**
1. **Target version:** 1.21.753 (Italy prefix slice, "Centre-North" zone spelling, zone-only price pool — what the rules follow) or the 1.21.709 YAML on disk? It decides the Italian description, prices and inflation Area once Fabric is connected.
2. **Fabric SQL:** until `Assumptions Revenues SQL` is reachable, every contract is typed by hand and nothing is marked standard. Acceptable, or keep Add Contract disabled until then?
3. **Balancing owner:** confirm binding the project's business unit on a new balancing price (fix 2), where the canvas leaves the creating user's.
4. **Custom-inflation flag:** confirm writing the field's own standardness (fix 1).
5. ~~**Price fallback:** nearest year (this app) or the canvas year-vs-price comparison, once prices flow?~~ — **answered 17 Nov 2026: canvas parity.** The live canvas seeded a German wind FiT contract at 52.00 where this app showed 60.00. `applyRevenueEngine` now seeds Bidding Price / Tariff p50 / p90 with `priceForYearCanvasParity` and the 1.21.753 exact-year rule (`priceExactRegion`: the zone in Italy, blank elsewhere), so outside Italy it is the LAST price row. `priceForYear` (nearest year) is kept, unused.
6. **Individual volumes:** they are regenerated — and typed values lost — on every start / duration / Reset-to-COD change, as the canvas. Keep?
7. ~~**Layout**~~ — **answered (V6): rebuild the card gallery, implemented.**

**Product-owner answers implemented (20 Oct 2026):**
- **V6 — the contracts are the canvas card gallery** (`gal_ProjectRevenues_DisplayProjectBodyRightContent_GridContracts_1`, Y:795-2953), replacing the table:
  - one white card per contract (`Sort(…, 'Created On')`), header `Label & " - " & Description` (semibold) with the fold chevrons `ico_…_CardHeader_Up_1` (unfolded) / `ico_…_CardHeader_Up_2` (folded; their canvas AccessibleLabels on `aria-label`). The chevron flips `IsFolded` and selects the card; every card starts unfolded and a saved card is unfolded again (`toggleContractFold`, `unfoldContract`). The header button's `OnSelect` is commented out in the canvas, so clicking the header does nothing;
  - unless folded: the card's own Edit / Delete bar (`pcf_ProjectRevenues_Content_ContractCommandBar_3`, keys `editRevenueContract` / `deleteRevenueContract`) — its `OnSelect` selects that card, then edits it or asks to delete; disabled while locked / Draft (the gallery and bar `DisplayMode`). The page-level Edit / Delete bar is gone (the canvas has none);
  - the field tiles in canvas order, each with its `Visible`, caption, format and `FontColor` / `FontItalic` pair exactly as the canvas (`contractCardFields`): Currency (always blue), Contract Start / End Date (`dd.mm.yyyy`, blue + italic when standard), Contract Duration (two values, "n year(s)" / "n month(s)", blue + italic when both duration flags are standard), Bidding Price, Site Quality (p50), Correction Factor (p50) (German FiT, not PV), the p90 tiles (German wind FiT), Inflation Profile (always shown; "[%]" caption unless the country profile; blue when the custom profile is standard), Inflation Start Year (Germany with inflation), Tariff / Price (`#,##0.00`, blue — the canvas sets no italic there) and p90, Area (Italy with the country profile; blue on the TARIFF P90 flag, a canvas copy-paste kept), Hedged Volume Type (blue on the hedged-volume flag; its value carries the canvas AccessibleLabel `txt_…_HedgedVolume_1`, as the canvas) and Hedged Volume (% or fixed only; blue + italic for a standard %). Per CONVENTIONS rule 20 the screen's local `standard` (themePrimary + italic) and `blue` (themePrimary) styles are used; the coordinator will move them to the shared style. The card Tariff caption keeps its canvas double space ("Tariff / Price  [EUR/MWh]", `cardTariffPriceCaption`);
  - ids: every card element is `${canvasName}-${contract.id}`; the gallery keeps `gal_…_GridContracts_1`; the per-card commands are `pcf_ProjectRevenues_Content_ContractCommandBar_3-<id>-editRevenueContract` / `…-deleteRevenueContract` (they were `command-…`, not a canvas name). Additive shared change: `CommandBar` gained an optional `testIdPrefix` (default `"command"`, so every other screen is unchanged).
  - Tests: `rules.test.ts` UT-REV-137–140 (new); `Screen.test.tsx` 901 (card values), 904–906 (per-card commands), 911 (fold), 912 (locked cards), all passing.
- V1–V5 confirmed or parked with no code change.
- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: the page has the canvas padding (15 / 15 / 20) and gap 3 on white; the lock message comes first and has the canvas box (PaddingLeft 20, gap 10, 20-px lock); the "Revenue" heading is Large (16 px) Semibold, not 20 px; the tab strip is 60 px, half wide; the add buttons are the canvas Transparent buttons with a 2-px themePrimary border (140 / 190 wide). Contract cards: no gap between cards, `Parent.Width - 10`, a 50-px #fdffff header with a 1-px themePrimary rule, Medium (14.67 px) Semibold title, 45 × 30 chevrons, and the field tiles in a wrapping row (gap 20, `(Parent.Width - 60) / 4`, 70 high, 32-px captions). Balancing: the Cluster-4 gate is the dark 50-px RGBA(0,0,0,0.75) bar, the empty-state tag the 40-px RGBA(204,226,241,0.5) strip, and the grid is 1100 wide (scrolls) with the header `FillPortions` as column widths, 30-px header (13.33 px, #595959) and 45-px rows (14.67 px, #2c2c2c). The contract panel uses a 300-px left section beside the right one, labels Lighter. Not matched: the contract panel is 750 wide (nearest `FormPanel` preset to `Min(760, …)`), and the balancing panel stays 450 (`narrow`) against the canvas 360 — no shared preset fits. No behaviour, caption, `aria-label` or `data-testid` changed; the lock message now renders before the heading, as in the canvas.
- **PO screenshot parity + validation audit (20 Oct 2026).** The product owner asked for the live canvas layout ("the cleanness I am looking for") and for every Power Fx validation of the contract panel to be checked again. The full table is in `gap-analysis/REVENUES-CONTRACT-VALIDATION-AUDIT.md`: 93 rows, 59 MATCH, 29 FIXED, 5 DIVERGENCE (documented), 0 MISSING.
  - **Fixed behaviour** (in `rules.ts`, tests UT-REV-141…155 and UT-REV-916):
    - New contract, start date: with no standard (always, while Fabric is unconnected, X2) it is the project COD. Before, it was today.
    - New contract, durations: blank. Before, 0 / 0.
    - The engine end date has no one-day guard.
    - The Custom Inflation Profile shows `Text(…, "0.00")`, so "0.00" without a standard.
    - Picking the years fills blank months with 0. Either picker makes both durations non-standard.
    - A new start date with blank years or months gives a blank end date.
    - Reset to COD keeps the contract standard and derives the end date's standardness (`resetStartToCod`).
    - Edit shows the canvas value formats:
      - CF blank shows "1.000";
      - German FiT tariff = Bidding × CF;
      - Site Quality `#` / `#0.0#`;
      - Hedged % `0` / `#0.0#`;
      - inflation `0.00`;
      - a stored start year 0 shows "0".
    - The country toggle shows "0.00" values. Switching it off on an edited contract brings the stored profile back.
    - The Inflation Start Year re-looks the country value up on every change.
    - Bidding Price, Custom Inflation Profile and Hedged % change their standardness only once the value is valid (`editFieldIfValid`).
    - These only mark the form dirty and do not make the contract non-standard (`touchField`): Site Quality p50 / p90, Fixed Volume, the Individual Volumes, the Consider Negative Prices toggle and its re-sync icon.
    - The negative-price toggle is editable on a new contract until a Type is chosen.
    - **Corrects S15:** the Country Inflation Profile toggle is seen only while the Inflation Profile toggle is on. Its container is 36 px high when the inflation toggle is off, and the country toggle sits at Y 40.
    - The 100 % hedge check reads the % with the locale-aware `Value()`.
  - **New DIVERGENCE (evaluation order).** Reset to COD computes the end date from the reset date. The canvas reads the picker's `SelectedDate` before its `Reset`, i.e. a date the user may have typed.
  - **Layout** (PO screenshot):
    - Page:
      - the "Revenue" title is ~35 px in;
      - the selected tab is Semibold with a themePrimary underline;
      - the add buttons have a 1-px themePrimary outline, radius 2 (the YAML says 2 px).
    - Cards:
      - Semibold 16-px title, a dark 1-px rule (the YAML uses the theme blue);
      - Edit · Delete in themePrimary;
      - the fields in a 4-column grid with 22-px gutters (2 columns on a tablet, 1 on a phone);
      - Regular 16-px captions;
      - values in filled grey 40-px boxes, left-aligned, with the standard blue + italic kept.
    - Contract panel:
      - 860 wide, via the new additive `FormPanel` preset `twoColumn` (the YAML has `Min(760, …)`);
      - two sections that each scroll on their own (`con_…_LeftSection_…` / `con_…_RightSection_…`);
      - one "* Contract Duration" caption over the two pickers;
      - red `*` before the toggle captions;
      - each Individual Volume row: the 180-px period box beside "* Individual Volume [MWh]" and its input (the caption is repeated per row, as the gallery template does).
    - Unchanged: every caption, `aria-label` and `data-testid`. The individual-volume caption keeps `lbl_ProjectRevenue_RightPanel_IndividualVolume_Header`.
  - **Open questions:**
    - the copy-pasted `AccessibleLabel` of `txt_…_FixedVolume` (`…_HedgedVolume_1`) is kept as the existing `aria-label`;
    - the Reset-to-COD order;
    - the screenshot-led values: 860, 1 px, the dark rule.

## D34 · PM Finance (Project Finance Screen) redeveloped and connected (20 Oct 2026)

**Scope:** rules, UI, a live Dataverse connection (reads and writes), and docs. This is the last PM screen; all 16 Admin/PM screens are now done.
- Code: `src/features/pm/finance/` and the new `src/data/finance.ts`. Additive shared changes: `data/keys.ts` (`qk.financeAll`, `qk.finance`, `qk.financeReference`); `data/revenues.ts` exports its project mapper (`toRevenueProject`, `PROJECT_SELECT`, `day`) so Finance reads the project without a copy (`loadRevenueProject` behaves as before). No shared component was changed.
- `data/dataverseNames.ts`: `CHOICE_FINANCE.yesNo` and `CHOICE_FINANCE.isFolded` are now `true` / `false` (see "Boolean fix"). They had no user outside Finance.
- Gap report: `gap-analysis/pm-finance.md` (126 requirements: 50 covered, 33 partial, 12 missing, 31 wrong before this change). Canvas: `Project Finance Screen.pa.yaml` (solution 1.21.709), `App.pa.yaml` (`colFinancingCategories`, `colYearsForDuration`, `colMonthsForDuration`, `colFrequencyInMonths`), `References/DataSources.json`. The hidden-controls tool reports 8 live hidden items: the five `btn_…_Form_Button_Reset*` buttons only `Reset()` a panel's controls (each panel draft is rebuilt from the stored row when it opens), `lbl_ColumnsToShowValue` is the column count (the CSS grid), and the two hidden DSRA reset icons have no `OnSelect` that runs.

**Tables registered** with `pac code add-data-source`, one at a time. The `"primaryKey"` count went from 77 to 81: exactly one was added each time, none dropped (key lists diffed after every call). pac changed only `.power/`, the new generated files and `power.config.json`. `check-power-sources` reports 81 registered and 0 problems.
- `vsb_financingcategory` (`vsb_financingcategories`), `vsb_financinginput` (`vsb_financinginputs`), `vsb_financinginputsrepaymentamount` (`vsb_financinginputsrepaymentamounts`), `vsb_financinginputstepupmargins` (`vsb_financinginputstepupmarginses`).
- Already registered and reused: `vsb_project`, `vsb_projectstate`, `vsb_capexprojectcontract`, `vsb_capexcost`, `vsb_generatortypeinproject`, `vsb_generatorinproject` (through `listGeneratorTypes` / `listProjectTurbines`, `data/generators.ts`).
- Column names come from the generated models (`dataverse-attributes.json` has none of the four tables). Every `INPUT_COL` / `REPAYMENT_COL` / `STEPUP_COL` name exists. Binds: `vsb_Project`, `vsb_FinancingCategory`, `vsb_FinancingInput`, `owningbusinessunit`. The four date columns are Date Only (`Behavior 3`) and are written as `yyyy-mm-dd`.

**Not connected (product decision D2):** `Assumptions Debt SQL`, `Assumptions Banks SQL` and `AssumptionsKfWTrancheSQL` are Fabric SQL (`shared_sql`, `[dbo].[AssumptionsDebt]` / `[AssumptionsBanks]` / `[AssumptionsKfWTranche]` on `Lakehouse_Gold`, `References/DataSources.json`), not Dataverse. Their hooks return no rows, and a NEW notice (`FINANCE_SCREEN_TEXT.assumptionsNotConnected`) shows on the page and in the tranche panel. Consequences, each documented at its rule:
- the senior-debt, DSRA/DSRF and decommissioning standards are empty (every builder stays tested);
- **seeds:** only the Equity (10 / 90) and VAT-Financing (base rate by country, 1.5, Calculated) seeds are created; the Senior Debt, DSRA/DSRF and Decommissioning seeds are built from the SQL standard and are withheld (`seedsAllowed`, DIVERGENCE) rather than storing zeros flagged "standard";
- the bank and KfW pickers offer only the stored value (an existing tranche keeps its bank; a new non-standard tranche cannot pick one); the bank name shows only for the "Other" sentinel;
- the SQL-based reset icons (Financial Close, decommissioning value / guarantee / duration) are disabled; the constant and project-date resets work; the DSRA Type change does not re-standardise.

**Live reads** (`data/finance.ts`): the project with `'Financing Options'`; the six categories by `Order`; the project's financing inputs (`createdon asc`, the tranche sort), repayment amounts and step-up margins; the total DEVEX/CAPEX (the project's CAPEX contracts, then their costs by `_vsb_contract_value`, chunked — the canvas loaded the whole contracts table); the active turbine count through the project's generator types and `vsb_moduletypeinprojectid` (`vsb_generatorinproject` has no project lookup — answers gap D8); at Save time, the tranche duplicate check by `vsb_uniquekeystring` over all projects, as the canvas `LookUp`.

**Live writes** (each a `WritePlan` from `rules.ts`, run by `usePlanWrite`; every status change writes `statecode` with its `statuscode`):
1. **On visit:** `'Financing Options' = Debt Financing` only while the column is blank (SOURCE DEFECT 2, carried over, twin `unconditionalDebtFinancingCanvasParity`); then each missing seed as its own job with its canvas `Notify` text ("Error while creating <X> financing input: …"). Run once per visit.
2. **Financing Options:** the project, then the VAT input (unless deactivated by button), every tranche (from `'Track Status Active?'`), then the DSRA/DSRF input (from `'DSRA/DSRF Original Status Active?'`) — the canvas order; the categories fold, as the canvas VAT branch does. Text "Please wait, Saving...".
3. **Activate / Deactivate:** VAT / Decommissioning — status and `'Is Deactivated By Button'` = Yes, or Blank on activate; tranche — status, `'Track Status Active?'` = the new status and `'Is Deactivated By Button'` = Yes on deactivate (error "<msg> : Error Occured while Tranche Status change"); DSRA/DSRF — status and its memory column only. The canvas spinner texts.
4. **Tranche Delete:** its step-up margins, its repayment amounts, then the tranche, through `executePlan` (rule 14).
5. **Saves:** Equity (Name, Category, mode, value, Shareholder Loan, Project, flags JSON for Percentage / Blank for Fixed Value, no owner); VAT (Name, Category, base rate, margin, mode, amount, Project, flags JSON); Decommissioning (type, value, guarantee, three dates, MMYY, flags JSON); DSRA/DSRF (Name, Category, type, base rate, margin, the DSRF-only fields Blank for DSRA, percentage, end date, MMYY, Project, flags JSON, owner); tranche (about 45 columns incl. the crossed swap columns, `IsFolded = true`, `Coalesce('Track Status Active?', Yes)`, the FC JSON only while the FC is standard, `UniqueKeyString`, owner; then the repayment diff — Individual: delete the years that left, upsert each `{Year} - Value`; otherwise delete all — and the step-ups `{DurationYY} - Value`, each child with Project, Category, the tranche (`@created#0` for a new one) and the owner). The canvas spinner and error texts.

**Server automation** (verified against `04-flow-inventory.md`): no flow and no plugin step is registered on the four finance tables. The only `vsb_projects` column written is `vsb_financingoptions`, which no flow or plugin filters on (the COD-shift repayment rebalancing, the financial-close shift and the decommissioning date sync filter on project DATES and run when other screens move them). The canvas calls no flow (no `.Run(`); there is no approval, project-create or Apply control here.

**Boolean fix (found while connecting).** The generated model types `vsb_isfolded`, `vsb_kfwtranche`, `vsb_trackstatusactive`, `vsb_isdeactivatedbybutton`, `vsb_stepupbankmargin` and `vsb_swapafterfixedperiod` as `boolean`, but `CHOICE_FINANCE.yesNo` / `isFolded` were `1` / `0`: every comparison would have read "No" and every write sent a number. Both are now `true` / `false`, pinned by UT-FIN-200; UT-FIN-201 pins every Finance option set (and `statecode` / `statuscode`, `Financing Options`) to the generated enums.

**Corrected (would have failed or shown wrong data):**
- **Memory columns** (gap W5/W6, high risk): `'Track Status Active?'` and `'DSRA/DSRF Original Status Active?'` were written as the INVERSE of the new status, so switching back to Debt Financing restored the wrong statuses; the DSRA toggle also wrote `'Is Deactivated By Button'`. Now as the canvas (UT-FIN-035, the round-trip test). The category toggle is its own rule (`toggleCategoryStatus`, gap W4).
- **Senior-debt Save gate** (gap S16): the swap fields were checked the wrong way round, so Save stayed disabled for every tranche without Swap After. The DSCR errors now count whatever the gearing; an Individual profile with no rows passes, as the canvas (UT-FIN-092, 095, 095b).
- **Texts (rule 7):** every validation message is the canvas one (the generic "Numeric value expected" / "Please select a value between …" are gone); the DSCR text; the six decommissioning date checks (S21) and the POFDS check (S29) are added; Hedging and Cost of Guarantee error on blank, as the canvas.
- **Save gates:** Decommissioning (dirty, guarantee, duration, the date errors), DSRA/DSRF (margin, base rate, the DSRF fields, POFDS) and VAT (no dirty term) follow their `DisplayMode` term for term.
- **Standard flags** are kept per panel (each edit sets its flag false, each reset true), read from the row's JSON when the panel opens and written on Save (gap B7).
- **Form behaviour:** cards start folded and folding a category folds its tranches; per-tranche fold icons; Add Tranche opens dirty; the Tranche Status change re-applies or resets the form; the whole Status radio is disabled for a stored Credit Agreement (canvas; the earlier "GUIDE q26" per-option disabling had no recorded decision); the base-rate lists offer all six options in Poland (canvas, same note); the VAT base rate opens as Wibor 3M in Poland / Euribor 3M while standard; KfW uncheck clears the value; Gearing resets the fixed-amount option; the step-up toggle and the FIR change seed row 1 only with a valid FIR; the FC reset is disabled while the FC is standard; the Duration-of-Saving reset icon is added.
- **Card formats** (U2–U6): `"##0.0"` / `"#0.0#"` / `"0.0"`, `LongDate` for Financial Close, a blank Commitment Fee Free Period when a part is blank, the unpadded DSRA period ("2 Years 0 Month "), "0 Year" for a zero DSRA duration.
- **Gallery gates** (D15 b resolved): the cards render only for a set, non-Draft cluster state, from the categories in Dataverse (no invented shells), and are disabled while the page is locked. The fifth lock bullet is "• Change the project status from Draft" (D15 f, already shared with Revenues).
- **Rule 16:** every control's `aria-label` is its canvas `AccessibleLabel` (its control name) — radios, dropdowns, dates, text and read-only fields, the five panel closes (`ico_EditEquity_RightPanel_BodyHeaderCancel`, `…_1`, `…_2`, `Icon5`, `ico_EditDSRA_DRSF_RightPanel_BodyHeaderCancel`), Save / Cancel (the VAT Cancel carries the canvas's copy-paste `btn_GeneralData_RightPanel_VATFinancing_Form_Button_Reset`), the command bars (`pcf_FinancingInputs_Content_SeniroDebtTranche_CommandBar`, `pcf_ProjectRevenues_Content_ContractCommandBar_2`), the status chips and the lock labels. The cards carry `con_ProjectFinance_DisplayProject_Body_Form_FinancingInputs_Card-<category id>`. The canvas-identity gate verifies 88 ids (0 findings).
- Required asterisks follow the canvas: the VAT base rate, margin, facility radio and amount show none (their `Visible` is a copy-paste that is never true, U17); the DSRA base rate shows one.
- The invented command tooltips ("The last active tranche cannot be deactivated." and three more) are removed; the canvas shows none.
- The load-error state (rule 19).

**SOURCE DEFECTs fixed** (each marked in `rules.ts`, with a `…CanvasParity` twin and a test):
1. (Carried over) `OnVisible` overwrites All Equity with Debt Financing on every visit (`unconditionalDebtFinancingCanvasParity`).
2. (Carried over) `MarginDSRA` reads "margin dsrf" (`marginDsraCanvasParity`); moot while Fabric is unconnected.
3. **Drawdown "Pro Rate"** never matches "Pro Rata", so a stored Pro Rata reopened as Equity First and was overwritten on Save (`drawdownDefaultCanvasParity`, UT-FIN-211).
4. **DSRA duration months** default `Coalesce(Value(0), …)` is always 0, so every edit reset the stored months (`dsraDurationMonthsCanvasParity`, UT-FIN-212).
5. **Remove Last Period** left the removed step-up row stored, so it came back on the next edit (`stepUpWritesCanvasParity`, UT-FIN-210).
6. **Shareholder Loan** (percentage) is computed only for an INTEGER free equity, so 12.5 % saved a blank loan (`shareholderLoanCanvasParity`, UT-FIN-209).
7. **Date of Expiry = Date of Issue** blocks Save with an empty message (`Visible` tests `<=`, `Text` `<`); the message shows (`dateOfExpiryMessageCanvasParity`, UT-FIN-206).
Reproduced and documented: the VAT panel title "Add Tranche"; the "Trache" dialog title; the DSRA base rate re-standardises to the DSRF base rate whatever the type; the category toggle never changes `CostsofDecommissioning`'s flag; the per-tranche duplicate test ids (D16 c).

**DIVERGENCEs:**
- `CanEditSelectedProject`, `DataSourceInfo` and `RecordInfo` have no SDK equivalent: they pass and Dataverse decides (D1).
- The senior-debt Save checks the stored bank id, not the bank name (the names are Fabric SQL).
- The Fabric-dependent seeds are withheld; the DSRA Type change keeps the values (see "Not connected").
- Edit Tranche uses the loaded row; the canvas re-reads it with `LookUp` first (the query is refreshed after every write).
- Fold state is local to the visit (as the canvas collections); the tranche Save still writes `IsFolded = true`.
- Standard values are not shown in italics / theme colour (the canvas `FontItalic` / `FontColor`); the flags themselves are tracked and written. **→ Fixed 20 Oct 2026 (D35, rule 20): cards via `financeCardStandard` / `trancheFinancialCloseIsStandard`, panels via each form's flags.**
- Numbers are entered and shown in en-US notation, as the other connected PM screens.
- The unsaved-data leave guard is the shared shell gap (D25); not built. **→ D35: the canvas Finance screen has no leave dialog (its logo / rail set Planning's `locLeavePlanningConfirmationDialog`, which no control here shows), so no guard is added.**
- NEW texts: `FINANCE_SCREEN_TEXT` (the load-error state, the Fabric notice, the plan refusals).

**Tests:**
- `rules.test.ts`: 170 tests. Rewritten because they pinned the old behaviour: UT-FIN-074 (the zero singular), 035 and the DSRA toggle (the memory columns), 081 / 082 and the VAT dirty case (the VAT gate), 092 / 093 / 095 (the swap and DSCR terms; the fixture's swap fields), the two "GUIDE q26" status cases and the Poland base rates. New: UT-FIN-095b and 200–233 (enum pins, verbatim texts, the date checks, the panel gates, each SOURCE DEFECT and its twin, every write plan, the panel opens, folding, card formats).
- `Screen.test.tsx`: 901–910 (they replace the not-connected 901–9xx): folded cards and canvas ids, the Draft gate, the financing-option job, the visit seeds, the Equity save, the tranche toggle, the decommissioning date check and resets, the DSRA toggle, the load-error state.
- `ScreenRoutes.test.tsx`: Finance is checked as connected by its root test id (`Project Finance Screen`), with `@/data/finance` mocked.

**Open questions for the product owner:**
1. **Fabric SQL:** until `Assumptions Debt SQL` / `Assumptions Banks SQL` / `AssumptionsKfWTrancheSQL` are reachable, a new project gets no Senior Debt, DSRA/DSRF or Decommissioning input, and a new Term Sheet / Credit Agreement tranche cannot pick a bank. Acceptable for now, or should those seeds be created with blank (non-standard) values?
2. **Debt Financing on visit:** keep writing it only while the column is blank (this app), or overwrite All Equity on every visit as the canvas?
3. **Tranche Status and base rates:** confirm the canvas behaviour now shipped — the whole Status radio disabled for a stored Credit Agreement, and all six base rates in Poland — over the earlier "GUIDE q26" variant.
4. **Empty Individual schedule:** the canvas (and now this app) lets a tranche with the Individual profile and no repayment rows be saved. Keep, or block?
5. **Leave guard:** a router blocker needs a data router in the shell (shared with D25 / D26 / D31 / D32). Approve that shell change? **→ D35: not applicable — the canvas Finance screen has no leave dialog.**
- **UI layout pass (20 Oct 2026).** Layout only, from the canvas containers: page padding 15 / 15 on white; the lock message has the canvas box; Financing Options is the 110-px block (Semibold caption at X 20). The category gallery is inset 20 px with no card borders or gaps; each card header is 42 px with the name at X 10, the status pill (24 px, radius 34, Green / SuccessLight when Active, Grayscale10 / Grayscale40 otherwise, 12-px text) and the fold chevron on the RIGHT (they were left), above a 1-px RGBA(0,120,212) rule. Field rows are wrapping rows of 320 × 70 tiles (300 on Equity / VAT) with Semibold labels and plain View-mode values (no input box), replacing the stretched auto-fill grid; DSRA / DSRF labels are Regular Grayscale10 with PaddingLeft 10, the Type tile is full width, and its buttons are Edit (80) then Activate / Deactivate (110), transparent with a 2-px themePrimary border. Senior-debt tranches sit in a `Parent.Width - 30` list with a 42-px shadowed header (Semibold name, pill, chevron right, 2-px Grayscale20 rule); the General / Conditions tags are a Semibold caption over a 5-px Grayscale20 bar. The tranche panel is the canvas columns (350 / 340 for an Individual schedule / 350) instead of one long column. Not matched: the tranche panel is 750 / 960 wide (nearest presets to 700 / 1040), and the read-only tile values keep the shared `ReadOnlyField` input underneath (only its box is hidden). No behaviour, caption, `aria-label` or `data-testid` changed; the header controls are only reordered.
- **PO screenshot parity + validation audit (21 Oct 2026).** The product owner compared the live canvas Finance screen (screenshots) and asked for every panel validation to be re-checked. Full table: `gap-analysis/FINANCE-VALIDATION-AUDIT.md` (134 rows: 90 MATCH, 27 FIXED, 17 DIVERGENCE (documented), 0 MISSING).
  - **Layout** (no caption, `aria-label` or `data-testid` changed): the page fills the content area and the category list scrolls on its own (`Height: Parent.Height - 130`), so Financing Options stays at the top; card headers 46 px (canvas 42), title Regular 15 px, status pill 28 × ≥90 (canvas 24 × 80), as in the screenshots; the View-mode tiles show their filled grey box again (D34's "no box" look undone), Equity / VAT 320-wide with ~290 boxes, Decommissioning / tranches / DSRA in 320-px columns, at most four; DSRA/DSRF values plain Semibold text with Regular Grayscale10 captions; Shareholder Loan and End Date of Saving have the `DisplayMode.Disabled` look (white, grey border, grey text); the `cmb_…` ComboBoxes keep their underline; a disabled panel Save is a transparent text button with a black ✓ (PowerCAT `ActionButton`, `IconColor` black when disabled) through the new additive `PanelButtons subtleWhenDisabled` prop. The command bars keep D35 §7.
  - **Fixed** (rules in `rules.ts`, UT-FIN-234…241 and UT-FIN-913): the Fixed Value Shareholder Loan is saved as shown (whole units, `shareholderLoanToSave`); the Fixed Amount option is blank on Add and after a Gearing change, and its value field shows only once an option is picked; a blank tranche month reads 0 once its years are set (`trancheMonthDefault`); a status change to / from Standard Assumption blanks the selection as the canvas does (the stored status no longer triggers a second reset, Track Status is saved Yes, the title reads "Add Tranche", `trancheFormTitle`); the repayment schedule is rebuilt only for Individual with all four dropdowns set (`shouldRegenerateRepayments`); Add Step-Up Period is disabled with no row, and Add / Remove need the FIR months too (`stepUpPeriodChangeAllowed`); a new step-up row shows its margin error at once and a stored margin reopens as `"##0.00"`; Drawdown / Energy Yield / Spot Curve / Gearing / Repayment Profile are View (not greyed) for a Standard Assumption tranche; the invented DSCR placeholder is removed; the canvas `MaxLength` (Free Equity 9, VAT margin 6, decommissioning value 15, others 20, `PANEL_MAX_LENGTH`) and placeholders ("Find Bank", "Year", "Month") are added.
  - **Recorded divergences (new, SOURCE DEFECTs not reproduced):** the canvas never resets `locFormIsDirty`, so after the first change of a visit every Edit Tranche opens with Save enabled — Edit opens clean here; `cmb_SeniorDebt_Data_Bank`, `txt_SeniorDebtData_BankName` and the Operational-phase margin have no `OnChange`, so on a fresh visit editing only them leaves the canvas Save disabled — every change marks the form dirty here; after a Gearing change the canvas still saves the hidden old fixed value (rounded) — Blank here; Add does not reset the canvas FC context variables (stale from the last Edit) — Add shows the standard FC here.
  - **Open questions:** see the audit's list (the command-bar edge vs the title, the screenshot sizes, Add Tranche opening with 0 rather than blank values while Fabric is unconnected, the two dirty-flag defects, the Gearing write).
  - **Verified:** before / after screenshots at 1919 × 1018 and 1366 × 768 of every expanded category and every panel (`preview-layoutC/shots/po-before-*`, `po-after-*` in the session scratchpad). Not yet clicked through against VSBCloud_Dev.

## D35 · Cross-screen: standard-assumption styling + unsaved-changes guard (20 Oct 2026)

**Scope:** four cross-screen tasks in one sweep: product-owner rule 20 (standard-assumption styling), X1 (the leave guard), M4 on Generators, and the Planning identity gate. No table was registered, and `.power/` and `src/generated/` were not touched.

### 1. Standard-assumption styling (CONVENTIONS rule 20)

**The shared style.** There is one definition, `src/components/standardValue.ts` (`useStandardValueClass`, `useStandardValueStyles`, `StandardProp` / `StandardVariant`), exported from `@/components`.
- The variants are `"standard"` (themePrimary + italic), `"blue"` and `"italic"`. The rule reaches a nested `input` / `textarea` / `button` / `td`.
- The field primitives gained a `standard` prop: `CostField` (on the input, never on the caption), `CostSelect`, `TextField`, `NumericField`, `TextAreaField`, `ReadOnlyField` and `TaggedDateField`.
- Tests: UT-STDVAL-001…003.

**Audit.** 168 canvas controls carry the pair, on 10 screens; no Admin screen has one. The full table is in `STANDARD-ASSUMPTION-STYLING-AUDIT.md`.
- 80 were already right and now use the shared style: General Data, Milestones, Production, the Revenues cards, CAPEX's cluster checkboxes, Land Lease and OPEX. The local copies (`standard`, `derived`, `standardText`, `rowStandard`, `standardDate`, `blue`) are removed.
- 56 are fixed:
  - Finance, all 40 (D34 "not shown"). The cards use `financeCardStandard` and `trancheFinancialCloseIsStandard` (UT-FIN-911/912). The panels use each form's own flags.
  - The Revenues panel, 11 (`revenuePanelStandard`, UT-REV-913…915).
  - Five Revenues card values: Tariff, Tariff p90, Area, Inflation Profile and Hedged Volume Type. D33 had them blue-only ("the canvas sets no italic"), but their canvas `txt_…` TextInputs DO set `FontItalic` on the same flag. UT-REV-139 is updated.
  - Currency, which is unconditionally blue AND italic in the canvas (`FontItalic: =true`).
- 1 deliberate variant: the Revenues panel Contract End Date is italic only, because its colour is not conditional in the canvas.
- 32 are not applied:
  - 20 N/A or out of scope: Generators' 4 (the formulas are commented out), Milestones' 2 icon-only buttons, and the 14 CAPEX grid labels in the vendored PCF renderer.
  - 12 are open; see the questions below.
- The Cost screens' behaviour is unchanged, apart from the move to the shared style. Two visible effects of that move:
  - OPEX standard rows now show blue as well as italic. The `td` colour had hidden the row colour; the canvas colours every cell.
  - The General Data cluster dates and the Land Lease start date now show blue in the input text. The old class on the Fluent root never reached it.

### 2. The unsaved-changes leave guard (PO X1)

**Router.** `app/Providers.tsx` now uses `createHashRouter` + `RouterProvider` in place of `<HashRouter>`.
- Hash routing is kept, so the URLs are unchanged (`#/costs/capex?projectId=…`). `appTabUrl` / `resolvePlayAppUrl` are unaffected.
- The route table stays in `app/routes.tsx` as `<Routes>` (lazy screens, `Suspense`, the gates). It is mounted under one splat route. This is React Router's documented first migration step, so routing and relative links behave as before.
- The element order is unchanged: ErrorBoundary > SessionProvider > App. The CommandSlot portal lives in `AppShell` and is unaffected.
- The route's `errorElement` re-throws into the same `ErrorBoundary`.
- Risks:
  - (a) React Router's descendant-routes mode is a supported pattern, but it does not enable loaders or actions. None is used.
  - (b) A screen can no longer be rendered under a plain `<MemoryRouter>` once it contains the guard, because `useBlocker` throws. Tests use `src/test/DataMemoryRouter.tsx` (a memory data router), and `ScreenRoutes.test.tsx` and the five guarded screens' tests are switched to it.
  - (c) The running dev server hot-reloads the provider change. A full reload may be needed once.

**Component.** `components/UnsavedChangesGuard.tsx` (`UnsavedChangesGuard`, `isLeaving`, `LeaveDialogText`).
- It takes `useBlocker` plus the shared `ConfirmDialog`, a `when` condition, and the screen's verbatim canvas texts.
- It blocks any change of path or query while dirty. Confirm ("Yes") proceeds and Cancel or ✕ stays. If the screen becomes clean while the dialog is open, the block is reset.
- **DIVERGENCE (new behaviour):** while the screen is dirty, a tab close or reload raises the browser's own `beforeunload` prompt.
- Tests: UT-LEAVE-001…007 (blocks when dirty, proceeds on Confirm, stays on Cancel, nothing when clean, clean after save, `beforeunload`, `isLeaving`).

**Wired on the five canvas screens whose leave dialog has a live trigger** (header `OnLogoClick` and left navigation `OnSelect`). Each uses the condition from its `rules.ts` and the texts `LEAVE_DIALOG` (Title "Unsaved data", Description "You have unsaved data. Do you really want to leave current form without saving?", "Yes", "Cancel"):
- General Data: `shouldConfirmLeave(isDirty)`.
- Milestones: `shouldConfirmLeave(dirtyKeys)`.
- Planning: the new `shouldConfirmLeave(form, baseline)` (UT-PLAN-910).
- Grid Operator: `shouldPromptOnLeave(form, baseline)` (UT-GRIDOP-909).
- Production: **SOURCE DEFECT reproduced.** `colProductionFormValidation` never gets a Dirty row, so the canvas never asks. The live rule is `shouldConfirmLeave`, which is always false, and the twin is `shouldConfirmLeaveWhilePanelOpen` (UT-PROD-911).

**Not wired, because the canvas has no live leave dialog:**
- Team and Checklist: the dialog exists, but `locLeaveGeneralDataConfirmationDialog` is never set true there.
- Finance: there is no dialog. The logo and rail test Planning's `colPlanningFormValidation` and set `locLeavePlanningConfirmationDialog`, which nothing on the Finance screen shows. When Planning's collection is dirty, the canvas navigation is silently dropped. That defect is not reproduced (it depends on another screen's state).
- Revenues, Generators, Project Main, all six Admin screens and all five Cost screens: none has a leave dialog.

### 3. Generators foundation cost (M4)

See D27: one shared rule, `domain/foundationCost.ts`. The live behaviour now always adds the foundation cost, as the canvas does. The boolean reading is the twin. Tests: UT-GEN-914 and UT-FOUND-001/002.

### 4. Planning identity check

`scripts/check-canvas-identities.mjs` treats `TaggedDateField` like `CostField`: its `name` is the canvas identity on both `data-testid` and `aria-label` (`NAME_PRIMITIVES`, `DatePicker` type family, `INTERACTIVE_TAGS`). `scripts/check-control-labels.mjs` lists it as a primitive with `name` → label/testid. Planning verifies 33 of 33 again.

### 5. Shell parity (20 Oct 2026)

UI-only fix of the app shell on the PM (`/project/*`) and admin (`/admin/*`) routes, after the product owner compared screenshots with the live canvas app. Cost (`/costs/*`) and the Project Overview (`/projects`) are unchanged: the Cost app's own `cmp_Header` has no back arrow and its `cmp_Left_Navigation` has the header row on top; the overview has no `cmp_Header`.
- **Back arrow** (`cmp_Header` `Image3`, the canvas SVG verbatim, `data-testid="Image3"`, `aria-label="Back"` because the canvas sets no label or tooltip). `OnSelect: =cmp_Header.OnLogoClick()`, which every PM and admin screen sets to `Navigate('Project Main Screen')` (General Data asks first when dirty). It calls `navigate("/projects")`, so `UnsavedChangesGuard` still blocks it. Admin screens get the arrow too, because they instance the same `cmp_Header`; their titles stay in the screen body.
- **Project name** 24 px Semibold (`con_cmp_Header_HeaderText`, `Size: =20`, matched to the PO's screenshot). "New Project" with no `projectId` (`pmHeaderTitle`). The approval bar is `Container7`: 4 x 35 (`Parent.Height/2`) on PM headers.
- **Status line** (`con_cmp_Header_ProjectStatus`): the project's Cluster State name (`gblProjectHeaderData.Status`). The text is "Active" unless the name is "Abandoned" or contains "Inactive". The icon is Information, Blocked or Lock. The colour is `palette.Success` at alpha 0x60, or `akzent5` for Abandoned / Inactive. The line is hidden in QA and Prod. Rules are in `components/headerRules.ts` (UT-HEADER-005…009). `loadProject` now also selects `vsb_name` on the one `vsb_projectstate` row it already read (`ProjectContext.clusterStateName`).
- **Left rail** (PM app `cmp_Left_Navigation`): no hamburger row at the top. A "Collapse Menu" row at the bottom: the canvas panel SVGs (`Image2`), `lbl_Left_Navigation_Expand` 11 pt, and the tooltip "Decrease / Expand left naviagtion panel" (canvas spelling). It keeps `data-testid="icon_Left_Navigation_Expand"`. Collapsed, the rail is 32 px (`gblAppSizes.LeftNavigation.DecreasedWidth`) with icons only, and the caption does not change (the canvas has one caption). Icons: Cluster Check List is now a numbered list, and Revenue is now a banknote (`MoneyRegular`); the others were already mapped. Tests: UT-RAIL-001/002.
- **Error icon:** the existing red warning button already matches `pcf_HeaderContainerReportError_WarningIcon`, so it is unchanged.
- **Not matched:**
  - The canvas `ItemIconColor` (pale #8FBCE4 until the project has the data) is not applied.
  - The logo click (`img_cmp_Header_Button`, the same `OnLogoClick`) is not wired.
  - Fluent `Text` drops the plain `canvas-brand-title` / `canvas-project-title` classes, so those older stylesheet rules never applied. The PM title uses a plain span. The Cost header is untouched.

### 6. Modern controls sweep (20 Oct 2026)

UI-only pass after the product owner compared the Milestones screen with the canvas app. The PM canvas screens use modern controls (`ModernDatePicker@1.0.1`, `DatePicker@0.0.46`, `TextInput@0.0.54`, `DropDown@0.0.45`). Screens that built their own controls did not get the modern field skin (D25). No rule, hook or data change.
- **Shared date field** (`components/DateField.tsx`: `DateField` and the bare `DateInput`). It is built on Fluent `DatePicker` and has:
  - the filled grey box with the calendar icon at the right, Monday as the first day, and the `*` before the caption;
  - `readOnly` for `DisplayMode.View` and `disabled` for `DisplayMode.Disabled`;
  - `standard` for the blue + italic standard value (rule 20);
  - typing a date where the canvas sets `IsEditable: true`;
  - date-only values through `dateOnly` (rule 18).

  The box text follows each control's canvas `Format`, through `domain/canvasDate.ts` (UT-CDATE-001…006):
  - `"LongDate"`, e.g. "Tuesday, January 20, 2015": a `ModernDatePicker` with no `Format`;
  - `"LongAbbreviated"`, e.g. "Tue, Jan 19, 2016": a `DatePicker@0.0.46` with no `Format`, or with `LongAbbreviated`;
  - `"dd.mm.yyyy"`: that literal `Format`.

  `name` puts the canvas name on both `aria-label` and `data-testid`. `testId` + `ariaLabel` are used where the two differ. Component tests: UT-DATEFIELD-001…004.
- **Shared dropdown** (`components/ChoiceField.tsx`). General Data's own skinned `ChoiceField` was moved here (rule 17), with `standard` and `multiselect` added (UT-CHOICE-001).
- **Gates:** both scripts know the new primitives. `check-control-labels.mjs` lists them in `CONTROLS` / `PRIMITIVE_PROPS`. `check-canvas-identities.mjs` adds `DateField` / `DateInput` to `NAME_PRIMITIVES` and to the date-picker type families, adds `ChoiceField` to the dropdown families, and adds a new `ARIA_PROP_PRIMITIVES` list, so an `ariaLabel` prop is compared with the canvas `AccessibleLabel`. `TaggedDateField` now renders `DateInput`.
- **Milestones** (the reference screen):
  - All eleven dates use `DateField`. Project Start and Cluster 3 (`ModernDatePicker`) show the long date. The others (`DatePicker@0.0.46`) show LongAbbreviated.
  - Captions are Semibold with the `*` before them.
  - The CalendarAdd buttons are the canvas `Button@0.0.45` `Appearance: Secondary`, so an outlined 32 × 32 box (`Width: 32`, default height). Project Start / Cluster 1 keep the button's 32 px free, as the canvas width formula does.
  - Share of Farmdown: a filled input. The ⓘ (`Icon1_2`, 16 px) sits right after the caption. The reset icon (18 px, no box) sits right of the input.
  - Operational Lifetime years / months are `DisplayMode.View`: black text in the grey box, read-only, no longer disabled.
  - Footer: "Created By:" / "Modified By:" with the name, and the date under the name. The canvas "Created:" / "Modified:" captions are `Visible: false`, so they are no longer rendered.
  - `formatShortDateTime24` now gives `Text(…, ShortDateTime24)`, e.g. "4/7/2025 22:08" in en-US (no comma; English short dates keep the language's own padding). UT-MSTONE-077 extended.
  - Save, then Cancel, are transparent (subtle) text buttons with their icons, at the right. This follows the PowerCAT `IconType: ActionButton` and the product owner's screenshot.
- **Other PM screens:**
  - General Data: Acquisition Date and the eight cluster-change panel dates use the long date (`ModernDatePicker`). The local `ChoiceField` is now the shared one.
  - Checklist: Completion Date (LongAbbreviated, no `IsEditable`) and Approval Due Date use `DateField`.
  - Finance: `DateBox` is now `DateField`. The three Decommissioning dates are `dd.mm.yyyy`. Financial Close and End of debt service savings are LongAbbreviated. `SelectBox` has the skin. UT-FIN-908 now types "01.01.2025" and asserts that the box shows it.
  - Revenues: Contract Start Date (editable) and End Date (Disabled), and the balancing panel's Start / End Date (Disabled), use `DateField` in `dd.mm.yyyy`. `TextInputField` / `SelectField` have the skin, and a field with no `onChange` is View.
  - Planning: its own `ChoiceField` is now the shared one. The permit dates come through `TaggedDateField` → `DateInput`.
  - Team (Position), Grid Operator (both dropdowns), Production (seasonality and negative-price cells) and Generators (`SelectField` / `MultiSelectField`) have the skin.

  Every `data-testid` / `aria-label` is unchanged. Tests that typed into a native date input now type the date and leave the box.
- **Screenshots** (preview harnesses, before / after): `shots-sweep/` in the session scratchpad.
- **Not matched:**
  - The product owner asked for 40 × 40 CalendarAdd boxes. The canvas says 32 (`Width: 32`, default height), so the screen uses 32.
  - Canvas Save sets `FillColor: themePrimary` and `FontColor: white`. The screenshot shows a transparent ActionButton, and that look was followed. Confirm.
  - General Data's footer buttons still use the primary / outline look. They are the same PowerCAT ActionButtons, so they can follow if confirmed.
  - The `.canvas-field` native inputs (Generators `InputField`, Planning / Production `CostField`) already render the filled `#f4f4f4` box and were left as they are. On them View and Disabled both show black text.
  - The pickers follow the session language, as the canvas follows `Language()`.
  - Not yet clicked through against VSBCloud_Dev.

### 7. Command bar alignment (21 Oct 2026)

- **Command bar alignment (21 Oct 2026).** UI only, after the product owner compared the live canvas: every command bar's FIRST icon sits on the left edge of the content under it ("+ Add WTG Type" over "Total Capacity", "+ Add Production WTG" over "Gross Yield", the Revenue card's "Edit" over "Currency"). No behaviour, caption, `aria-label` or `data-testid` changed.
  - **Shared fix.** `components/commandRow.ts` (`useCommandRowStyles`, exported from `@/components`): a command has no horizontal padding and no 96 px minimum width, commands sit 16 px apart (label end to next icon box), and the first command is pulled 3 px left so the icon glyph (drawn ~3 px inside its 20 px box) lands on the edge. `CommandBar` uses it and its `Toolbar` has no horizontal padding. Before, Toolbar 8 px + Button 12 px put the icon 20-23 px in, and short labels were centred in 96 px, so gaps varied (28-42 px).
  - **Each screen pads the bar's WRAPPER to its content edge:** Generators main bar 20 px (Total Capacity) and expanded-card "Add Generator" 20 px (Supplier); Production 20 px (was 10; Gross Yield); Team 20 px (the members table edge); Planning permits 53 px (was 40; the Permit column text); Finance category and tranche bars 20 px (Free Equity / Base Rate / Term Sheet / Total Costs of Decommissioning); Revenues cards 0 (Currency; the local Toolbar/Button override was removed, its colour rule kept); Admin CAPEX Accounts card, Default Checklists and Admin Milestones cards 8 px (the table's first column caption, Fluent cell padding); Admin Cost OPEX "Add Contract Type" 8 px (`opexCommandRow`); Contracts main bar 10 px (`.canvas-contract-commandbar`, the cards' radio at X 10) and the payment-target bar on the card body's 20 px edge; OPEX and Land Lease card toolbars keep their 12 px (the table's select column); the CAPEX `.canvas-cost-toolbar` is 15 px on the left (the PCF host's 5 px + the grid's 10 px cell padding) and only its first button loses its left inset, so the spacing to the switches is unchanged.
  - **Header command slot** (Project Overview, Admin CAPEX Accounts): `AppHeader`'s slot pads 23 px, so the first icon stays exactly where it was; only the gaps between commands shrink to the shared 16 px.
  - **General Data "Add"** (`btn_general_data_shareholding_entity_add_new`, a ModernButton, not a command bar): the canvas `Align: =Align.Left` / `PaddingRight: =0` is now honoured (was centred in its 80 px), with 5 px left padding so the `+` sits over the "Description" column caption.
  - **Not aligned:** Add Costs from Table's toolbar (Add Row / Delete Row / Copy Table) is unchanged: the `react-spreadsheet` grid under it starts flush on the panel edge (row-indicator column), so matching it would put the icon on the edge. Confirm the wanted edge. Checklist, Milestones and Grid Operator have no in-body command bar. The vendored PCF grid renderer is out of scope.
  - **Verified:** PM screens and the Project Overview header measured in the preview harnesses (first icon glyph vs content left edge, ±1 px). Admin and Cost screens have no harness; their insets are computed from the styles above, not rendered.

**Open questions for the product owner:**
1. **Production leave guard:** the canvas never asks (its Dirty flag is never set). Keep that, or arm the guard while an Add/Edit yield panel is open (`shouldConfirmLeaveWhilePanelOpen`)?
2. **Finance leave behaviour:** the canvas has no dialog on Finance. Its logo and rail silently refuse to navigate while Planning's form is dirty (a copy-paste defect). This app navigates. Confirm.
3. **Team / Checklist:** both canvas screens carry an unreachable "Unsaved data" dialog. Their edits are panel-based, so leave them without a guard?
4. **`beforeunload` (DIVERGENCE):** keep the browser's tab-close prompt on the guarded screens? Inside the Power Apps player the prompt depends on the host frame.
5. **Cost screens, rule 20 gaps (not changed in this sweep):** CAPEX panel inputs (Description, Distribution by, Total Costs, Cost paid by, Apply VAT, Depreciation), Contracts margins (card and the two panel inputs), and the OPEX start-date picker. Style them?
6. **Revenues balancing panel:** `dte_…_ContractStartDate_2` / `txt_…_BiddingPrice_2` read the MAIN contract's standard state in the canvas. Port that, or wait for the Fabric SQL standards (X2)?
7. **Revenues card italics (corrected from D33):** confirm the canvas look. Tariff, Tariff p90, Area, Inflation Profile and Hedged Volume Type are blue + italic when standard, and Currency is always blue + italic.
8. Not yet clicked through against VSBCloud_Dev (`pac code run`). The router change especially needs a smoke test: deep links, Edit Costs tabs, the rail and the logo, and the browser back button.
9. **Add Costs from Table toolbar (21 Oct 2026):** its spreadsheet starts flush on the panel edge. Align the Add Row icon to that edge, to the header title (20 px), or keep it at 10 px?

## D36 · Application Settings port: the six admin screens replaced from RounakDev1 (22 Oct 2026)

**Decided (owner, 22 Oct 2026): replace, not graft.** Commit `864056b` replaced the six `/admin`
screens (D18, D19, D21–D24) with the versions developed on branch `RounakDev1`. Routes, left
navigation, shell and header are unchanged. Open points: `09-APPLICATION-SETTINGS-PORT-OPEN-POINTS.md`.
Rollback: `git revert 864056b`.

D14, D18, D19 and D21–D24 still describe the screens they built. Where they disagree with the
code, this entry and the code win; each of them now carries a pointer here.

### 1. No bulk Dataverse services

`CreateMultiple`, `UpdateMultiple` and `UpsertMultiple` are deliberately not used. Every bulk path
in the ported code is a per-row write (`src/data/adminRowWrites.ts`). Same reason as
KNOWN-RISKS: there is no changeset, so a bulk call gains speed but not atomicity, and a
per-row write reports which row failed. Revisit only with a Custom API (D6).

*Pointer (27 Oct 2026):* **D51** lifts this rule for **Add Cost from Table only** (native
`UpsertMultiple`, proposed). The admin screens are unchanged.

### 2. Component merge

`FormPanel`, the field components and `PanelButtons` gained optional props for the settings
screens. The defaults reproduce the previous behaviour and are pinned by `UT-FORMPANEL-*`,
`UT-PANELBTN-*` and `UT-SETFIELDS-*`. Kept separate on purpose (CONVENTIONS rule 17, "deliberate
variant"):
- `ReorderPanel` / `ReorderItems`: a different contract from the old `ReorderList`. `ReorderList`
  had no callers after the port and is no longer exported from `@/components` (22 Oct 2026).
- The gates `PeoplePickerField`: it owns the Entra search.
- `useNotify` / `AppToaster`: toasts, where the other screens use inline `WriteFeedback`.

### 3. Write-path exception (CONVENTIONS rule 17)

`executePlan` has an opt-in `guarded` update step: a PATCH to a row deleted meanwhile reports
"record deleted" instead of recreating it (an upsert). 14 single-request admin writes run as
`WritePlan`s through `src/data/runPlan.ts`, each with a wire-equivalence test (`writes.test.ts`
in the CAPEX accounts, default checklists, gates and cost folders). These multi-request flows stay
in the data layer as a documented exception to "write plans live in `data/writePlan.ts`":
- **CAPEX:** create, reorder, delete, deactivate account and subaccount (cascade and forecast clean-up).
- **Checklists:** create-then-set-status, soft delete with renumber, reorder.
- **Milestones:** save.
- **Contracts:** save (ownership re-check, partial-save retry), delete.
- **Costs:** OPEX period save, OPEX contract delete, period delete with last-period flag repair.

The checklist-approval repository methods (`createChecklistApproval`, `updateChecklistApproval`,
`deleteChecklistApproval` in `src/data/adminChecklistTables.ts`) were only called by their own
tests once the Gates writes moved onto WritePlans. They were removed on 22 Oct 2026
(UT-ADCHKTBL-003/012/013 now pin the task table; UT-ADCHKTBL-014 is retired, not renumbered).

### 4. Behaviours that differ from the canvas — product decision needed (keep, or revert)

Each is marked `DIVERGENCE:` at its code site. None has been reverted.

| Screen | Behaviour in the code app |
|---|---|
| Checklists, Gates, Contracts | The panel stays open on a failed save, with the error in it (the canvas closes it first) |
| Gates | Reset Gate asks for confirmation. **Check against D22** ("keep both Reset Gate and Save as the canvas has them") |
| Gates | Inactive and "To Delete" tasks are hidden |
| Gates | People search starts at 2 characters |
| Gates | Status toggles are optimistic |
| CAPEX | Paid costs are skipped on deactivate |
| CAPEX | Activate only when the parent account is active |
| CAPEX | Subaccount reorder needs 2 or more rows |
| Milestones | Only active countries are shown |
| Milestones | Durations have a column maximum; blanks show a "0" placeholder; a duplicate-row warning |
| Checklists | The default tab is the left-most by order, not the first by name |
| Checklists | The whole cluster header toggles, not only the chevron |

What the canvas does for each, verified against the YAML, is in the per-screen results in §6.

Per-screen marker lists from the 22 Oct traceability pass: see §6.

### 5. Apply / Apply to All — contradicts D20

D20 says no Apply or Apply All button, label or function is migrated. The ported screens render
them **disabled**, with their canvas info text: `admin-contract/ApplyBar.tsx` (screen bar and
per-contract bar) and `admin-cost/ApplyStrip.tsx` (screen bar and per-section strip). No data
calls, no writes, no tracking row. **Decide:** remove them (D20 as written), or amend D20 to
"shown disabled, as the canvas ships them".

### 6. Canvas traceability restored (22 Oct 2026)

The port dropped most canvas-named `data-testid`s, verbatim citations and divergence markers on
the admin screens (09 §2). `check-canvas-identities` stayed green only because it exempts
kebab-case ids. Restored screen by screen from `ProjectDocs/_extracted/msapp/projectmanagement/Src/`;
results below.

**Ids changed on purpose.** CONVENTIONS rule 16 says never change an existing test id. Here the
port had already replaced the canvas names that Tosca recorded with kebab-case ids, so the canvas
names were put back. Where a control has no canvas counterpart, its id was kept. Each screen's
tests were updated; no `UT-` id was renumbered and no behaviour assertion changed. **Any Tosca
module or test recorded against the port's kebab ids (22 Oct only) must be re-pointed.**

| Screen | Canvas-named ids verified by the gate (before → after) | Literal AccessibleLabels compared | Divergence / defect markers |
|---|---|---|---|
| CAPEX Accounts | 1 → 18 | 0 (canvas sets none) | about 24 DIVERGENCE, 12 SOURCE DEFECT |
| Default Checklists | 0 → 15 | 0 (canvas sets none) | about 23 / 15 |
| Gates Approvals | 0 → 33 | 1 ("Project Status") | about 35 / 8 |
| Contract | 0 → 39 | 0 (canvas sets none) | about 43 lines |
| Milestones | 2 → 12 | 0 (canvas sets none) | about 32 lines |
| Cost | 0 → 60 | 3 (Year, Month, Month) | about 43 / 16 |

The full per-control lists (old → new ids, changed aria-labels, each marker) are in the code at
each site. `check-canvas-identities.mjs` was tightened the same day: it now also reads
`closeTestId` and `toggleTestId`, resolves a literal `<canvasName>-<ItemKey>` id, and knows
`SettingsTabStrip` (TabList) and `SearchCombo` (ComboBox), so the four `canvas-identity-ignore`
exemptions on the admin screens are gone. Whole app after the change: C1–C5 all 0.

**Aria-labels with record data removed** (rule 16): row Edit / Delete / Apply / Add Task / Add
Period buttons now read the canvas caption ("Edit", "Delete", …) instead of "Edit <name>";
CAPEX row icons add `aria-describedby` to the number and name cells. **Still containing data,
for lack of any canvas caption** (decide): CAPEX "Select account …" and its chevron; Contract
card chevron "Expand / Collapse …" and the DevCo "Select all accounts in …" / "Expand …";
Milestones inputs "<Technology> <Cluster n> duration in months"; the Checklists Completion Date
spinner. Panel ✕ buttons keep "Close panel": the canvas tooltip is "Cancel" (clashes with the
footer Cancel) and the command-bar item's display name is "Home".

**Visible strings restored to the canvas wording** (rule 7; the port had reworded them):
- Gates `DUPLICATE_GATE_MESSAGE`: "Default Approval for the selected Gate allready exists." (canvas typo kept).
- Checklists reorder panel title: "Reoder checklist" (canvas typo kept, as D18 had it).
- Cost Sub-Account placeholder: "Find supplier" (`cmb_…_Subaccount.InputTextPlaceholder`).

**Contradictions with earlier decisions — product owner to decide (not changed):**
1. **Gates Reset Gate** asks "Reset Gate?" first; the canvas writes at once, and D22 said keep it as the canvas.
2. **Gates non-Wind/PV banner**: D22 answer 3 kept it; the port removed it (unreachable from the Wind/PV picker today).
3. **Gates `CHECKLIST_BLANK_MESSAGE`**: "The check list item cannot be blank." vs the canvas "The cluster cannot be blank."; D22 kept the canvas wording, and `rules.test.ts` now pins the reworded text.
4. **CAPEX subaccount reorder** needs 2 or more rows; D19 had kept the canvas "always enabled".
5. **Cost DEVEX description and comment are trimmed**; D24 recorded "untrimmed", as the canvas writes them.
6. **Apply bars** (§5).

**Rule 8 gap: `…CanvasParity` twins dropped by the port, not restored** (marked at each site):
Checklists `sortScopesCanvasParity`, `defaultScopeCanvasParity`, `toggleActiveCanvasParity`;
CAPEX `canReorderAccountsCanvasParity`, `subaccountActivateIconCanvasParity`,
`childStatusOnDeactivateCanvasParity`; Cost `mappedCostPaidByCanvasParity`,
`externalContractDefaultCanvasParity`, `nextPeriodCanvasParity`, `newTailCanvasParity`. Only Cost
`fmtCanvasPercent` remains.

**Canvas controls that still have no id** because a shared component cannot carry one yet. Next
step, additive optional props with today's defaults:
- `ConfirmDialog`: root, Confirm and Cancel ids (fixed `confirm-dialog-*` today); used for the `cmp_*PopUp*` confirmations.
- `LoadingOverlay`: `testId` (`cmp_Admin_Loading`, `cmp_PopUp_Loading_*`).
- `FormPanel`: `titleTestId`.
- `ScopeHeaderBand`: title id.
- `SettingsAccordion`: root and header-button ids.
- `ReorderPanel`: `closeTestId` and `listTestId`.
- `StatusPill`: an `ariaLabel` override (the canvas caption is "Active" / "Inactive").
- `CollapsibleCard`: header and body ids.
- Field validation messages: an id for the `lbl_*_ErrorMessage` labels.

**Hard-coded colours with no theme token** (09 §4), per file: Gates `GateTable.tsx`
(`rgba(0,0,0,0.1)`, `rgba(255,255,255,0.5)`, `#B0B0B0`, `#B3B5B5`) and `ApprovalsPanel.tsx`
(`rgba(180,214,250,0.35)`); Cost `ApplyStrip.tsx` (`rgba(204,226,241,0.5)`, `#323130`),
`OpexContractTable.tsx` (`rgba(0,0,0,0.04)`, `#F5F5F5`, `rgba(0,0,0,0.06)`), `treeStyles.ts`
(`#0078D4`); Contract (`#0078D4`, `#323130`, `rgba(204,226,241,0.5)`, `#EDF4F8`, `#f4f4f4`,
`rgba(238,148,12,0.125)`); Checklists `TaskTable.tsx` (`#F5F5F5`); shared `RowActions`
(`#0078D4`), `ExpandToggle` (`#353D3F`, `#EDEDED`), `SettingsAccordion` (`#323130`, `#fdffff`,
`#E3E3E322`).

**Comments.** The script-reworded comments in the six admin folders were read through, and the
wrong ones fixed: references to the porting branch, to docs not in this repo, to code that no
longer exists (a route guard, `ReorderList`, old paths), and two that stated the canvas behaviour
backwards. Comments outside the admin folders were not part of this pass.

## D37 · DEV push of 22 Oct 2026 (master `6a73ffa`): checklist step 5 waived

`pac code push` to VSBCloud_Dev, app `807a2fba-665c-40f3-b158-ffe822aa7da4` ("Project App"), from
master `6a73ffa`, on the owner's instruction. Profile `ServiceAccount_DEV`
(flow.serviceuser.vsbcloud@vsb.energy); `pac org who` confirmed environment
`be41add6-6f60-ebb0-9c73-2480d6bc615d`.

- Steps 1–4 and 6 ran: `npm ci`; `check:power` 81 / 0; `npm run verify` exit 0 (145 files, 3,859
  tests, build OK); knip shows no new unused files or dependencies (the 8 unused files are pac
  output, declaration files and `read-pcf-port.mjs`); no byte-identical files in `src/`.
- **Step 5 (local smoke test with `pac code run`) was not run by the agent**: it needs an
  interactive, signed-in browser session. The step 7 smoke test on the deployed app is owed by the
  owner, and should cover the six admin screens (D36) and the collapsed admin rail (CA-1).
- 09 §6 still applies: the Dev app is shared by every branch, so this push replaces whatever was
  deployed before it.

## D38 · DEVEX/CAPEX parity remediation (23 Oct 2026) — all items PROPOSED

A read-only parity pass over the Cost app's DEVEX/CAPEX screen against
`ProjectDocs/_extracted/msapp/projectcosts/Src/Capex Costs Screen.pa.yaml` (20,082 lines, 355
controls). The full row-by-row comparison is
`ProjectDocs/app-docs/gap-analysis/cost-capex-costs.md`; this entry records only the decisions it
asks for.

**Nothing in D38 is decided.** Every item below is marked *proposed, awaiting the product owner*.
Two of them are behaviour changes that must be signed off **before** any code lands — **M-3** (the
four verbatim strings, including whether the delete dialog keeps its red styling) and **M-5** (the
1.21.753 arithmetic). The rest are defect fixes whose direction is not in doubt, but which still
need the usual approval before a commit.

Some of this work now exists in the **working tree** — uncommitted, ungated and unapproved; §4
marks which part, and why that part is only half of its item. Being in the tree is not approval,
and nothing here has been committed.

Caveats that apply to the whole entry: the canvas source on disk is solution **1.21.709**, and
none of this has been exercised against live `VSBCloud_Dev` — these are source-level findings, and
H-2 in particular is the class of defect that `MIGRATION-STRATEGY.md` step 9 says only a real
click-through confirms.

### §1 H-1 · Distribution Frequency is missing "2 months" — *proposed*

- **Canvas:** `drp_AddContract_RightPanel_PaymentFrequency_1.Items` (L11838) is
  `colDistributionFrequency`, the five-row `App.Formulas` table (`App.pa.yaml` L161): **1, 2, 3, 6,
  12 months**.
- **Code:** `features/cost/capex-costs/rules.ts` declares `FREQUENCY_OPTIONS = [1, 3, 6, 12]`, with
  a comment asserting the canvas offers four. Consumed at `Screen.tsx:822`.
- **Effect:** a bi-monthly schedule cannot be created in CAPEX, and a contract stored with
  `vsb_distributionfrequency = 2` renders a Dropdown `value` that is absent from its own options.
  It is also a rule 17 violation: the correct list already exists once, at
  `data/dataverseNames.ts:621`, and both OPEX (`UT-OPEX-073`) and Land Lease use it.
- **Proposed:** derive `FREQUENCY_OPTIONS` from `DISTRIBUTION_FREQUENCY`, keeping the export name
  and shape so no caller changes. Add tests.
- **Cost of not doing it:** the gap stays invisible until a user needs a two-month schedule, and
  the duplicate definition keeps drifting.

### §2 H-2 · CAPEX delete paths bypass `deleteRecord` — *proposed*

- **Rule:** `CONVENTIONS.md` rule 14 — a delete must surface an SDK refusal. The generated
  `delete()` discards the `IOperationResult` and the SDK never throws, so a 403 or a cascade
  restriction resolves exactly like success.
- **Code:** `data/capexWrites.ts` calls `Vsb_capexcostsService.delete(...)` and
  `Vsb_capexprojectcontractsService.delete(...)` **directly** — once in `saveCostLine`'s tombstone
  loop and twice in `deleteCostLine`. Every admin module routes through `deleteRecord`
  (`data/client.ts:113`; e.g. `data/adminCapexAccounts.ts:297` with its refusal test
  `UT-ADCAPEX-019`).
- **Effect:** this is the live risk named in `KNOWN-RISKS-AND-DECISIONS.md` ("several delete paths
  discard the SDK's failure result silently"), now located in CAPEX specifically. A user whose
  delete Dataverse refuses sees the row disappear from the grid and reappear on reload.
- **Proposed:** route all three through `deleteRecord`, add refusal tests.
- **Cost of not doing it:** silent data-state divergence between the UI and Dataverse, with no
  telemetry.

### §3 M-3 · Four visible strings diverge from the canvas — *proposed, needs sign-off*

Rule 7 says visible strings are transcribed verbatim, typos included.

| Canvas | Code |
|---|---|
| `lbl_GeneratorData_…_Fields_Label_17` (L11684) = "Start Date Distribution" | `Screen.tsx:810` "Start Date" |
| `lbl_GeneratorData_…_Fields_Label_18` (L11770) = "End Date Distribution" | `Screen.tsx:814` "End Date" |
| Delete dialog (L8088) Title "Delete Contract"; Confirm "Confirm"; Cancel "Cancel"; Description `$"Are you sure you want to delete the costs for ""{description}"" of the selected Subaccount ""{account}""?"` | `Screen.tsx:904` Title "Delete Cost", Confirm "Delete", description "Delete this cost and its monthly values?" |

- **Note on how this escaped the gates.** The two date inputs' `AccessibleLabel` is each control's
  own **name**, so the code's `aria-label` matches and `check:canvas` passes while the visible
  caption is wrong. This is exactly the missing automated **G-LABEL** that
  `TESTING-AND-HARNESS.md` describes; the canvas-identity gate cannot see caption drift.
- **Proposed:** restore all four, in a `MSG` object with `Control.Property` citations. Leave every
  `aria-label` untouched.
- **Also for decision:** the code's delete confirm is styled `destructive` (red). The canvas uses
  the standard confirm button with `WidthConfirmButton: =96`. Keep the red button as a deliberate
  improvement, or revert to canvas parity?
- **Cost of reverting the captions:** none technically; the longer labels are wider, which the
  panel's two-column layout already accommodates.

### §4 M-4 · Categories are only half Dataverse-driven — *proposed, PARTIALLY IMPLEMENTED*

**Amended 23 Oct 2026, after the Phase 2 work.** This item is no longer a single change: half of it
now exists in the working tree (unapproved, uncommitted) and half remains open, and the half that
landed introduces a **new failure mode** a reviewer should weigh before approving.

- **Canvas:** `tab_Costs_ContentAssignableAccountCategories.Items` (L2431) is
  `SortByColumns(Filter(colCapexAccountCategoriesNew, Not(Name="Overleveraging")), "vsb_order")`,
  and `gal_Costs_ContentCostsSummary.Items` (L7786) is the matching
  `Filter(colDevexCapexSummaryView, Not(Name="Overleveraging"))`. In the canvas the same live
  collection drives both the strip **and** the accounts beneath it, so the two cannot disagree.

**Done (in the tree, awaiting approval).** `Screen.tsx` now calls `useCapexCategories()` and feeds
the result to all four consumers: the tab strip (`categoryTabs(categoriesQuery.data)`), the URL
resolution (`resolveCategory(raw, categoryNames.length)`), the Summary table rows, and the comments
breadcrumb. The empty/failed-load fallback to `CATEGORY_LABELS` already lived in `rules.ts` and was
reused rather than re-implemented. `useCapexCategories()` was added to
`features/cost/costing/useCostBook.ts` over `loadCapexCategories` (`data/costBook.ts:742`, tested as
`UT-BOOK-047`).

**Still open.** `loadCostAccounts` (`data/costBook.ts:806-807`) derives the category index from the
same hard-coded list and drops anything it does not recognise:

```
const category = CATEGORIES.indexOf(level1.name as (typeof CATEGORIES)[number]);
if (category === -1) continue;
```

The `continue` skips the whole level-1 subtree, so none of that category's accounts, sub-accounts
or contracts is ever emitted into the cost book.

- **The new failure mode, stated plainly.** Before the Phase 2 change, a category an administrator
  added in Dataverse was **absent**: no tab, no summary row, nothing to click. After it, that
  category **gets a tab and a summary row with no accounts behind them** — the grid renders empty.
  That is arguably the worse of the two, because an empty category reads as "configured but
  unused" rather than as "missing", and a user has no way to tell the difference from the screen.
  Neither state is reachable on VSBCloud_Dev today (the five names still match), so this is latent
  either way — but it is a behaviour change, not purely an improvement, and it is the reason this
  section is being corrected rather than marked done.
- **Closing it fully** means re-basing `CostAccount.category` off the loaded category list instead
  of `CATEGORIES.indexOf(...)`. That is **a separate piece of work with a wider blast radius**: the
  numeric `category` index is consumed by `accountsInCategory`, the per-category fetch scoping in
  `useCostBook`, `CapexCategoryTotal.category` on the Summary totals, and the `?category=` URL
  contract — every one of them would have to move from "index into a literal" to "index into a
  loaded list" at the same time, including the behaviour when the list has not loaded yet.
  `loadCapexCategories`' own doc comment (`data/costBook.ts:718-724`) anticipated exactly this.
  **Flagged as a follow-up; deliberately not folded into this decision.**
- **Also owed by that follow-up:** the doc comment at `data/costBook.ts:718-724` now describes the
  old behaviour ("the new one would simply never get a tab") and will be wrong once the Phase 2
  change is approved. It should be corrected in the same pass.
- **Cost of reverting the Phase 2 half:** low — it is additive wiring plus one hook, and the
  fallback path is the previous behaviour exactly.

### §5 M-5 · The three 1.21.753 arithmetic changes are still unapplied — *proposed, needs sign-off*

From `1.21.753-REQUIRED-CHANGES.md`, re-verified as still outstanding:

- **R2** — `% Values` months should use `RoundDown`, not `Round` (`rules.ts`
  `individualDistribution` currently rounds).
- **R3** — flooring every month leaves a shortfall; 1.21.753 hands it to the **latest month
  carrying a positive amount**, so the contract sums exactly to the typed Total Cost. Not
  implemented.
- **R4** — a `% Values` contract should open in percent mode only when
  `Coalesce('Total Cost', 0) <> 0`; a `% Values` contract with no total opens showing amounts. Not
  implemented.

- **Why this needs the owner:** all three change stored figures, and none can be verified against
  the 1.21.709 YAML in this workspace. `VSBCloud_managed (2).zip` (1.21.753) exists in
  `VSBCloud_CodeApps/` and could be unpacked to confirm before anything is built.
- **Cost of reverting later:** low — each is a localised arithmetic change with a
  `…CanvasParity` twin available.

### §6 L-6 · The equal-distribution save always recomputes — *proposed, comment only*

- **Canvas:** the whole `RemoveIf('CAPEX Costs', contract)` + re-`Patch` block runs only when
  `Or(locChangedByDate, locChangedDistribution, locChangedFrequency, locClusterChanged,
  loctotalCostChanged)` and the contract is not blank. Editing only the description writes no cost
  rows at all.
- **Code:** recomputes the schedule and reconciles on every save.
- **Effect:** because the code reconciles rather than deletes, the end state matches — but it
  issues PATCHes the canvas would not, on rows whose values are unchanged.
- **Proposed:** no behaviour change; add the `DIVERGENCE:` comment so the next reader is not
  misled. Revisit only if write volume becomes a concern (**R-11**).

### §7 L-7 · Delete order diverges from the canvas — *proposed, comment only*

- **Canvas:** `cmp_PopUp_SubaccountCostsDeletion_Confirmation.OnConfirm` (L8088) removes the
  comments and then the contract. **Its `RemoveIf('CAPEX Costs', …)` is commented out** — it
  relies on the Dataverse cascade.
- **Code:** `deleteCostLine` removes comments, then each cost row explicitly, then the contract.
- **Effect:** safer and more requests. Already listed in
  `09-APPLICATION-SETTINGS-PORT-OPEN-POINTS.md` §8 as a deliberate "not ported" candidate
  ("Contract delete relying on the Dataverse cascade"), but not marked at the call site.
- **Proposed:** add the marker; keep the behaviour unless the owner prefers the cascade.

### §8 L-8 · Two canvas defects handled silently — *proposed, comment only*

Both are newly registered in `01-BUGS-FOUND.md` (**C-7** and **D-7**) and are cross-referenced
here rather than restated.

- **C-7** (new-contract `Average Payment` / `Linked Cluster` never written): the code **writes
  both on create**, i.e. it silently fixes the canvas. Rule 8 requires that be marked and recorded;
  whether to keep the fix is question 4 below.
- **D-7** (the two entry paths land on different tabs): the code has one deterministic path driven
  by the URL and does not reproduce the inconsistency.
- **Proposed:** add `SOURCE DEFECT:` markers at both sites. No behaviour change proposed.
- **Follow-up on where the C-7 marker lives (noted 23 Oct 2026, after Phase 2).** The marker was
  written into `features/cost/capex-costs/Screen.tsx`, which is where the defect was *found*, but
  not where it is *answered*: the create that actually writes `vsb_averagepayment` and
  `vsb_LinkedCluster@odata.bind` is in `data/capexWrites.ts` (`saveCostLine`). A reader auditing
  the write path — the likeliest person to need it — would not see it. Moving the marker to the
  create site, leaving at most a pointer in `Screen.tsx`, is a comment-only follow-up. Recorded
  here so it is not lost; **not** done in this pass, because `capexWrites.ts` belonged to another
  agent while Phase 2 ran and a comment is not worth a write conflict.

### §9 What the owner is being asked

1. M-5: apply R2, R3 and R4, or defer until 1.21.753 is unpacked and confirmed?
2. M-3: keep the delete dialog's red `destructive` confirm, or revert to the canvas' plain
   Confirm? (The four strings are proposed for restoration either way.)
3. L-7: keep the explicit cost-row deletes, or adopt the canvas' cascade reliance?
4. C-7: keep writing `Average Payment` and `Linked Cluster` on create, or revert to canvas parity
   and leave a new contract without them?
5. The in-panel error strip `cmp_ShowErrorInContract` (L19760) is not ported — add it, or leave
   Save silently disabled?
6. The Add/Edit panel's year list: canvas `costStartYear … costEndYear + 3`, or the grid's
   navigation window as the code currently uses?
7. Confirm that **D1**'s provisional answer (the server refuses; a 403 becomes a message) still
   stands for this screen's `DataSourceInfo` permission gates.

## D39 · DEVEX/CAPEX UI/UX parity pass — popups and dialog chrome (23 Oct 2026) — all items PROPOSED

A second read-only pass over the same screen, this time comparing what the user **sees**: the popup
components' own geometry, fill, typography and padding, and what each click renders. The row-by-row
comparison is §5 of `ProjectDocs/app-docs/gap-analysis/cost-capex-costs.md`, where the items are
numbered **UX-1 … UX-11**; this entry records only the decisions they ask for.

**Nothing in D39 is decided.** Every item is *proposed, awaiting the product owner*.

> **Amended 23 Oct 2026**, after the agents that implemented these items reported back with
> evidence that corrected two of my own characterisations:
> - **UX-7's blast radius was overstated** and is now **zero visible change** — §7. I had grouped it
>   with the cross-cutting items; enumerating all 42 call sites disproved that.
> - **UX-8 was not an open question but a real defect**, wrong in two ways, and is now **§8** rather
>   than a question in §9.
> - **UX-2 has two per-instance dimensions, not one** — `TextHeight` as well as `BoxHeight`.

**Read this before approving anything below.** Three of the eight findings are not CAPEX fixes at
all — they are corrections to a **shared** component. `ConfirmDialog` has **36 call sites across 22
files** (admin ×7, cost ×11, pm ×15, plus `discardGuard` and `UnsavedChangesGuard`), so **UX-4, UX-5
and UX-6 change how dialogs look on every screen in the app**, not only on DEVEX/CAPEX. They are
still the faithful values — the canvas components they replace are themselves shared, so the canvas
number is right for every caller — but this is a decision about a **cross-cutting visual change**,
not a local fix. A reviewer who approves them is approving a change to the whole app's dialog
chrome.

**UX-7 is not in that group**, despite what the first draft of this entry said. `LoadingOverlay`
has 42 call sites across 27 files, but the branch it corrects is unreachable today — see §7.

Two further things a reviewer should know up front:

- **UX-1 changes user-facing copy**, in what is probably the relink dialog's most common case.
- **UX-3 makes this app reproduce a canvas inconsistency it had previously smoothed over.** The
  paid-toggle dialog will now read "Cluster-linked Costs" in its header and "milestone-linked" in
  its body. That is rule 7 behaviour, but **it will look like a typo to anyone who does not know
  why** — see §3 for the evidence about which half is actually stale.

Caveats for the whole entry, as for D38: the canvas source on disk is solution **1.21.709**, and
none of this has been exercised against live `VSBCloud_Dev`. Geometry findings in particular are
the class that only a rendered comparison settles, which is why the remediation plan ends with a
verification agent that measures the rendered dialogs rather than reading the code again.

Part of this work exists in the **working tree** — uncommitted, ungated and unapproved. §5.5 of the
gap report records which part. Being in the tree is not approval.

### §1 UX-1 · The relink dialog's single-condition copy is missing entirely — *proposed*

- **Canvas:** `cmp_PopUp_Confirmation_For_SetClusterLinkingConfirmationPopup` (L19884) builds its
  `Description` as `If(locCount > 1, <header + one bullet per condition>, <a tailored single
  sentence>)`. The one-condition arm is **three different sentences**, not the bulleted text with
  the bullet stripped. For the payer case the canvas says
  `Are you sure you want to switch the 'Cost Paid by' to {payer}? This will influence the liquidity
  planning and BoP.` — single quotes, lower-case "by", "influence the liquidity planning" — against
  the multi-condition `• Switch the "Cost Paid By" to {payer}. This will impact liquidity planning
  and BoP.` The cluster and the paid-marker cases differ likewise, each ending in its own question
  ("Would you like to proceed?", "Do you want to continue?").
- **Code:** `rules.ts` `clusterLinkageConfirmation` always emits the header plus one bullet per
  condition, so the single-condition dialog shows a header and a lone bullet where the canvas shows
  one plain sentence.
- **Proposed:** branch on the condition count and transcribe all three single-condition sentences
  verbatim, each citing its canvas source.
- **One character that is load-bearing.** `locMsg3` (`:19989`) ends in a **trailing space**. The
  single-condition branch concatenates `locMsg3 & "Do you want to continue?"` with no separator, so
  that space is the only thing parting the two sentences; the multi-condition branch uses `locMsg3`
  as-is, so that bullet genuinely ends in a space. The previous code dropped it. It is restored and
  pinned by `UT-CAPEXR-119` — precisely the kind of detail a later "tidy the whitespace" commit
  destroys silently.
- **Not a canvas defect.** This is deliberate design, not an oversight: the instance's `BoxHeight`
  is `Switch(locCount, 1, 200, 2, 250, 3, 280)`, and the 200 exists precisely because the
  single-condition form has no header. It is therefore recorded here as a **port gap** and
  deliberately **not** added to `01-BUGS-FOUND.md`.
- **Cost of not doing it:** the most common case of this dialog reads as a one-item checklist
  rather than a question, and the box is sized for copy it is not showing (see §2).

### §2 UX-2 · The ⓘ dialog's height is per instance, not fixed — *proposed*

*Amended 23 Oct 2026: this item has **two** live per-instance dimensions, not one. `TextHeight` is
as live as `BoxHeight`, and both must be carried.*

- **Canvas:** the ⓘ component parameterises **both** the card and the description band:
  - `con_PopUpConfirmation_Body_2.Height = cmp_PopUp_Confirmation_New.BoxHeight`
    (`cmp_PopUp_Confirmation_New.pa.yaml:104`; custom-property default `=260`, `:14-19`).
  - `con_PopUpConfirmation_BodyDescription_2.Height` and the label itself
    `= cmp_PopUp_Confirmation_New.TextHeight` (`_New:167`, `:205`; default `=100`, `:62-67`).
  - The paid-toggle instance passes `BoxHeight: =200` / `TextHeight: =75` (L19868, L19878). The
    relink instance **computes both from the bullet count**:
    `BoxHeight = Switch(locCount, 1, 200, 2, 250, 3, 280)` (`:19906-19936`) and
    `TextHeight = Switch(locCount, 1, 60, 2, 120, 3, 150)` (`:20096-20126`). Each has two
    commented-out predecessors above the live formula (rule 10), and **neither `Switch` has a
    default arm**, so `locCount = 0` yields `Blank()` — unreachable, because
    `needsClusterLinkageConfirmation` will not open the dialog with no conditions.
- **Code:** `ConfirmDialog.tsx` hard-codes `surfaceInfo: { height: "320px" }` for every ⓘ dialog and
  has no notion of a description-band height. The 320 is the component's own **authoring canvas
  size** (`_New:81`), not the dialog box.
- **Effect:** a single-condition ⓘ dialog is 120 px taller than the canvas renders it, with the gap
  above the buttons, and the description band does not shrink with the content either.
- **Proposed:** optional `boxHeight` / `textHeight` props whose **defaults keep every existing
  caller pixel-identical**, with the CAPEX screen passing the canvas values and reproducing the
  blank-at-zero case as `undefined`.
- **Blast radius:** nil if the defaults are preserved — only CAPEX passes the new props.

### §3 UX-3 · The paid-toggle dialog's body says "milestone", its title says "Cluster" — *proposed*

- **Canvas**, instance `cmp_PopUp_Confirmation_For_SetasPaidUnpaidCostConfirmation` (L19864):
  - `:19869` — `Description: ="Setting the milestone-linked cost to ‘Paid’ will remove the
    milestone link for all costs in the contract. Do you want to proceed?"` (the quotes around
    Paid are U+2018 / U+2019, not ASCII).
  - `:19879` — `Title: ="Cluster-linked Costs"`.
- **Code, before this pass:** both halves said "cluster-linked" / "cluster link" — the app had
  silently reconciled the canvas' own contradiction, which rule 7 forbids ("not paraphrased, not
  corrected for style") and rule 8 requires to be marked.
- **Which half is stale is answerable, and the evidence points at the body.** The same instance's
  `OnConfirm` (`:19875`) patches `'CAPEX Project Contracts'` with `{'Linked Cluster': Blank()}` —
  it clears the **cluster** link. The column is `'Linked Cluster'`; there is no milestone column in
  play. So the behaviour agrees with the **title**, and the body's "milestone" wording is the
  canvas' own stale text rather than a second concept. (It is the same vocabulary drift visible
  elsewhere on this screen, where the Add/Edit panel's cluster dropdown is captioned "Link to
  Milestone" while writing `'Linked Cluster'`.)
- **Proposed:** the code now reproduces **both halves verbatim**, as rule 7 requires, with a
  `SOURCE DEFECT:` comment in `panelRules.ts` recording the contradiction. The likely **resolution**
  is to correct the canvas body text to "cluster" rather than to keep reproducing it — but that is
  a change to the canvas app, and it is **the product owner's call, not taken here**. Nothing in
  the code anticipates the answer.
- **Cost of not doing it:** the app keeps quietly disagreeing with the canvas on user-facing copy,
  and the next person to notice re-opens the same question with no record of the evidence.

### §4 UX-4 · The plain dialog's description band is wrong on three edges, not one — *proposed*

*Amended 23 Oct 2026: the first draft described this as "inset 10 px instead of 20". The precise
canvas values are below; the code was wrong on **left, right and bottom**.*

- **Canvas:** `cmp_PopUp_Confirmation` splits the padding between the band and the label. The band
  `con_PopUpConfirmation_BodyDescription` sets **only** `PaddingTop: =16` (`:155`); the label
  `lbl_PopUpConfirmation_BodyDescription` sets `PaddingBottom: =0`, `PaddingLeft: =20`,
  `PaddingRight: =20`, `PaddingTop: =0` (`:176-179`). So the faithful effective values are
  **top 16, left/right 20, bottom 0**.
- **Code:** `ConfirmDialog.tsx` padded the container **16 / 10 / 16 / 10** for both variants — too
  narrow on left and right, and 16 px of bottom padding the canvas does not have.
- **The ⓘ variant already matched and was deliberately not touched.** `_New` pads its *band*
  `PaddingTop/Bottom: =16`, `PaddingLeft/Right: =10` (`_New:172-175`), which is exactly what the
  code had. The two components genuinely differ and must not be unified; the fix moves the plain
  values into their own class so it cannot leak into the ⓘ one. A reviewer would otherwise assume
  both were changed.
- **Proposed:** top 16, left/right 20, bottom 0 for the plain variant only.
- **Blast radius:** **every plain dialog in the app** — 36 call sites, 22 files. The canvas value is
  correct for all of them, because they all replace the same shared canvas component.
- **Consequence:** see §5 — removing the bottom padding exposes an element the canvas does not have.

### §5 UX-12 · The faithful bottom padding pushes the Application Settings error bar flush against the buttons — *proposed, product owner's call*

*Added 23 Oct 2026. Not an independent defect: this is a **consequence of UX-4**. If UX-4 is
reverted, this disappears with it.*

- **What happens:** `ConfirmDialog`'s optional `error` MessageBar — an Application Settings addition
  with no canvas counterpart — renders *inside* the description band with `marginTop: 12px` and no
  bottom margin. With the band's bottom padding now faithfully **0** (§4), that bar sits flush
  against the 60 px actions row.
- **Who sees it:** the **7 admin screens** that pass `error`.
- **Why there is no obvious fix.** The canvas has no error bar at all, so **there is no canvas value
  to copy**. Any spacing would be invented, which is exactly what rule 6 ("theme values are
  transcribed, not chosen") exists to prevent. The candidate fix is a `marginBottom` on
  `styles.error`, but the number cannot be sourced.
- **What was done:** nothing — deliberately. Inventing a value silently would be the worse error.
  Where the bar sits today is pinned by `UT-CONFIRM-S-006`, so whichever way this is decided, the
  change is visible in a diff rather than discovered later.
- **Decision needed:** accept the flush bar as the price of canvas fidelity; add an invented
  `marginBottom` (and if so, what value); or revert UX-4 and keep the app's own 16 px bottom padding
  on the plain band. This is a judgement about an element the canvas does not define, so it is the
  product owner's, not a transcription question.

### §6 UX-5 · The ⓘ block has square corners in the canvas — *proposed*

- **Canvas:** `con_PopUpConfirmation_BodyDescription_Inside_2` (`_New:182-193`) sets **no**
  `Radius*` property, so it renders square.
- **Code:** `infoBlock` had `borderRadius: "4px"`.
- **Blast radius:** see §7 — **not CAPEX-only**.

### §7 UX-6 · The ⓘ block has no vertical padding in the canvas — *proposed*

- **Canvas:** the same container sets only `PaddingLeft: =10` and `PaddingRight: =5` (`_New:191-192`)
  — note the right padding is **5**, not 10 — with the outer band carrying `PaddingTop/Bottom: =16`.
- **Code:** `infoBlock` added `paddingTop/Bottom: "10px"` on top of the band's 16, so the ⓘ block is
  inset further than the canvas renders it.

**Blast radius for UX-5 and UX-6 — amended 23 Oct 2026.** The first draft of this entry said "ⓘ
dialogs only" and left "does any screen other than CAPEX use the variant?" as a review check. That
check has now been run exhaustively over `src/`, and **the premise was wrong**. There are exactly
**three** `variant="info"` call sites:

- `features/cost/capex-costs/Screen.tsx` — the relink confirmation
- `features/cost/capex-costs/Screen.tsx` — the paid-toggle confirmation
- **`features/pm/revenues/Screen.tsx:1302` — the hedge-over-100 dialog**

So these two changes square an ⓘ block and shrink it by 20 px of vertical padding on a **Project
Management screen as well as in Cost**. **PM Revenues must be in the smoke test**; a reviewer
approving D39 on the assumption that the ⓘ variant is CAPEX-only would miss it.

### §8 UX-7 · The save spinner is 120 px tall when it has no text — *proposed, latent*

*Amended 23 Oct 2026. The first draft of this entry listed UX-7 with UX-4/5/6 as a cross-cutting
visual change. **That was wrong**, and enumerating every call site disproved it. The corrected
characterisation is below; no reviewer should be asked to weigh a visual change that does not
occur.*

- **Canvas:** `spi_PopUpLoading_Spinner.Height = If(cmp_PopUp_Loading.InformationText = "", 120, 90)`
  (`cmp_PopUp_Loading.pa.yaml:48-53`).
- **Code:** `LoadingOverlay.tsx` hard-coded a 90 px spinner box, so the no-text branch was absent.
- **Blast radius: zero visible change.** All 42 `<LoadingOverlay>` JSX sites across 27 files were
  read. Exactly four pass no `label`, and **all four are `mode="inline"`** —
  `pm/revenues/Screen.tsx:620`, `pm/grid-operator/Screen.tsx:142`, `pm/production/Screen.tsx:666`,
  `pm/generators/Screen.tsx:1649`. `mode="inline"` is this app's own addition with no canvas
  counterpart and is untouched. **No `mode="blocking"` site renders without a label today**: every
  one passes a literal, a `MSG`/`SPINNER` constant, or a value already guarded truthy. So the
  canvas' 120 px branch is currently **unreachable in production**.
- **Why it is still worth having.** The path exists and is one careless caller away from being
  taken: `FormPanel.tsx:132` (`busyLabel`) and `:133` (`coverLabel`) gate on `!== undefined` rather
  than truthiness, so they would pass `""` straight through. No caller does today —
  `ContractPanel.tsx:126-127`, `DevexCostDrawer.tsx:82` and `ContractPeriodDrawer.tsx:127` all pass
  a string or `undefined` — but if one ever did, the pre-fix code rendered a 90 px box with no label
  beneath it, which is neither the canvas' layout nor a sensible one. `UT-LOADOVL-007` now pins the
  `label=""` case to the 120 px branch.
- **How to read this item:** a latent-parity fix, correct against the canvas, changing nothing a
  user sees today. It needs approval as a code change, not as a design decision.

### §9 UX-8 · The relink dialog's title was wrong in two ways — *proposed (a defect, now fixed in the tree)*

*Amended 23 Oct 2026. The first draft of this entry listed UX-8 as an open question pending a read
of the canvas formula. That read has been done and it settles the matter: this was **a defect, not
a question**, and the code was wrong in two independent ways.*

- **Canvas** (`Capex Costs Screen.pa.yaml:20127-20170`, the relink instance's `Title`):

  ```
  With({locCountOfMessages: C1 + C2filtered + C3},
    If(locCountOfMessages >= 2,                                "Confirm Changes",
       locCostPaidByChanged,                                   "Change Cost Paid By",
       And(locClusterLinkageChanged, CountRows(Filter(…)) > 0), "Change Cluster Link",
       locMilestoneRelinkResetNeeded,                          "Cluster-linked Costs"))
  ```

  `C2filtered` excludes the cluster being linked to, the same filtered count the bullets use.
- **Defect 1 — wrong predicate.** The code keyed on `showC1 && showC2`, not on the **count**. So the
  two-message combinations **C1+C3** and **C2+C3** were mis-titled: each has
  `locCountOfMessages = 2` and must read **"Confirm Changes"**, but the code's test was false and it
  fell through to a single-condition title.
- **Defect 2 — a missing fourth arm.** A milestone-relink reset **on its own** titles the dialog
  **"Cluster-linked Costs"**; the code said "Change Cluster Link". The code had only three arms.
  Note that this is the **same title as the set-as-Paid dialog** (L19879) — which fits the canvas'
  broader cluster/milestone wording confusion already recorded under **UX-3**, and is a further
  reason to treat that vocabulary as one decision rather than several.
- **Proposed:** key the title on the filtered count with all four arms, exactly as above.
- **Worth recording:** four existing tests — `UT-CAPEXR-109`, `-110`, `-111` and `-113` — were
  **pinning the defective behaviour** and had to be corrected rather than added to. A suite
  asserting the wrong thing is precisely why this survived the earlier parity pass, which read the
  tests as evidence of correctness.
- **Blast radius:** CAPEX only.

### §10 Open questions and unexamined area — no proposal yet

- **UX-9 — the in-panel error strip.** `cmp_ShowErrorInContract` (L19760) is not ported; Save is
  simply disabled with no explanation. Same item as the gap report's `S15` and D38's question 5.
- **UX-10 — the Report a problem panel.** `cmp_ReportErrorRightPanel_CapexCosts` (L8081) exists on
  this screen; `features/shared/report-problem` exists in the code. Their **appearance was not
  compared**.
- **UX-11 — the screen's own container geometry: NOT YET ANALYSED.** The toolbar, tab strip, grid
  host and right-panel layout have not been measured against `src/styles/canvas.css`, `PcfGrid.tsx`
  and the 1,270-line vendored PCF stylesheet. **This pass covered popups and interactions only. The
  UI of this screen is not fully audited**, and closing UX-11 is a comparable amount of work again.

### §11 What the product owner is being asked

1. **UX-1.** Approve transcribing the three single-condition sentences, changing what the relink
   dialog says in its most common case?
2. **UX-2.** Approve the per-instance `BoxHeight` **and** `TextHeight` (200/250/280 and 60/120/150)
   in place of the fixed 320 and an unconstrained band?
3. **UX-3.** The paid-toggle dialog now says "Cluster-linked Costs" over a body that says
   "milestone-linked". Keep reproducing the canvas verbatim, or correct the canvas body text to
   "cluster" — which the `OnConfirm` evidence in §3 supports? Note **UX-8** turns up a third place
   the same vocabulary appears, so this is one decision, not three.
4. **UX-4, UX-5, UX-6.** Approve three **cross-cutting** visual corrections that change dialog
   chrome on every screen, not just CAPEX?
5. **UX-7, UX-8.** Approve as ordinary code changes — neither needs a design decision. UX-7 is a
   latent fix with **no visible change today**; UX-8 is a defect fix with the canvas formula quoted.
6. **UX-9.** Add the in-panel error strip, or leave Save silently disabled? (Duplicate of D38 Q5 —
   answer once.)
7. **UX-10 / UX-11.** Commission the two unexamined areas — the Report a problem panel's appearance,
   and the screen's container geometry — or accept them as known-unaudited?

---

## D40 · DEV push of 23 Oct 2026 (master `690e508`): checklist step 5 waived again

Recorded because `CONVENTIONS.md` ("Before pushing to DEV") requires any waived step to be
written down with its reason. Same shape as **D37**, which waived the same step on 22 Oct.

### What was deployed

| | |
|---|---|
| Commit | `690e508` on `master` (fast-forward from `e172fa4`; `RounakDev1` identical) |
| App | `807a2fba-665c-40f3-b158-ffe822aa7da4` ("Project App") |
| Environment | VSBCloud_Dev, `be41add6-6f60-ebb0-9c73-2480d6bc615d` |
| pac profile | `[2] ServiceAccount_DEV`, `flow.serviceuser.vsbcloud@vsb.energy` |
| Command | `pac code push` — accepted, "App pushed successfully" |
| Contents | The two DEVEX/CAPEX parity passes: `ce81088` (code) and `690e508` (docs) |

### Checklist results

| # | Step | Result |
|---|---|---|
| 1 | `npm ci` | Pass, on the **second** attempt — see the note below |
| 2 | `check:power` | Pass — 81 registered, 0 problems |
| 3 | `npm run verify` | Pass — 146 files, 3,891 tests, build OK |
| 4 | knip + duplicate hygiene | Pass — no NEW unused files or dependencies; no byte-identical files in `src/` |
| 5 | **Local smoke test against VSBCloud_Dev** | **WAIVED** |
| 6 | Environment confirmed | Pass — `pac auth list` and `pac org who` both VSBCloud_Dev |
| 7 | `pac code push` | Pass |

Step 3 first aborted on **12 worker-start flakes** (134 files passed + 12 never started = 146,
the full count; zero test failures). Re-run with `--maxWorkers=2`: 146 / 146 and 3,891 / 3,891,
then `vite build` succeeded. Note that an aborted `verify` **skips every step after the tests**,
including the build — so a partial run is not a weaker green, it is a different artifact. Check
the file count and the `built in` line, not just the exit code.

**Step 1 failed first time and left the tree unbuildable.** `npm ci` hit `EPERM` unlinking a
rolldown native binding held open by the dev server still running from 22 Oct, after having
already removed `node_modules/.bin` and `.package-lock.json` — exactly the state
`10-SESSION-HANDOFF-2026-10-22.md` describes. Both stale processes (:3000 and :8080, started
22 Oct 22:34) were stopped and the install re-run clean. **The warning in handoff 10 is not
optional: stop every dev process before `npm ci` on this checkout.**

### Why step 5 was waived, and what that costs

Waived because the session performing the push cannot drive a browser against live Dataverse.
This is the **second consecutive** DEV deployment without live verification.

What is therefore unverified in the deployed build:

- **Write paths.** All three CAPEX deletes now route through `deleteRecord`. The behaviour change
  is only observable when Dataverse *refuses* — a successful delete looks identical either way —
  so no test and no click-through here has exercised the path that changed.
- **Every dialog dimension.** D39's heights (relink 200/250/280 and 60/120/150, paid 200/75) are
  verified only as the right number reaching the right prop. jsdom cannot measure them, because
  Fluent's own `height: fit-content` wins in its flat cascade. **The DEV app is the first place
  these render.**
- **Two screens outside CAPEX**, changed as collateral by the shared-component fixes: PM Revenues'
  ⓘ dialog (`Screen.tsx:1302`), and the Application Settings error MessageBar, which now sits
  flush against the actions row on seven admin screens.

### What this means for anyone opening the DEV app

**Nothing in D38 or D39 is product-approved.** Both are proposals. The deployed build therefore
shows unapproved wording and layout, including:

- the set-as-Paid dialog reading **"milestone-linked"** in its body under a **"Cluster-linked
  Costs"** title — faithful to the canvas, and it will look like a typo to anyone who has not
  read D39 §3;
- the delete confirmation retitled **"Delete Contract"** with a plain blue Confirm instead of a
  red Delete;
- the admin error bar with no gap above the buttons.

The Dev app is shared by every branch (`09-APPLICATION-SETTINGS-PORT-OPEN-POINTS.md` §6); this
push replaced whatever was deployed before it.

### Owed

The step-5 click-through, and the five browser measurements in
`11-CAPEX-PARITY-CHANGE-RECORD-2026-10-23.md` §8. Both local dev processes were stopped during
this push, so a restart is needed before either.

---

## D41 · Project Overview pagination — the skip-token walk (26 Oct 2026) — all items PROPOSED

A read-only pass over the Main Project Overview's pagination, comparing
`ProjectDocs/_extracted/msapp/projectmanagement/Src/Project Main Screen.pa.yaml` against
`features/pm/project-main/` and the data layer it rests on — `data/projects.ts`'s
`loadProjectPage` and `data/client.ts`'s `countedPage`.

**Nothing in D41 is decided.** Every item is *proposed, awaiting the product owner*. Some of the
items below have **already landed in the working tree as code** while this entry was being
written — see §12 for exactly which, and what was verified present. As D38's preamble says and
this repeats: **being in the tree is not approval.**

Two of the findings — **P-9** and **P-10** — were discovered by the agents implementing the
others, not by the original read-only pass. P-10 is a **regression introduced by P-4's own fix**,
caught and guarded inside the same wave. Both are recorded in full because the second is the
clearest evidence in this entry that a parallel wave needs agents reading **across** file
boundaries, not just staying inside them.

**Read this before approving anything below.** The canvas and this app do not page the same way,
and almost every finding follows from that one structural fact:

> The canvas **never paged on the server**. Its Apply handler `ClearCollect`s a filtered set into
> `colFilteredProjects`, counts it client-side with `CountRows`, and pages that in-memory
> collection (`Project Main Screen.pa.yaml:1605`). This app cannot do that — truncating the list
> is not an option — so it pages Dataverse directly. **Dataverse rejects `$skip`** outright
> (`0x80060888 "Skip Clause is not supported in CRM"`), so paging is forward-only through
> `@odata.nextLink`, surfaced by the SDK as `skipToken`. To serve page N, `countedPage` **walks**
> pages 1…N and caches each returned token.

That walk, and the token cache behind it, is where the defects are. It has **no canvas
counterpart at all**, so most of these are not parity failures — they are defects in machinery
this app had to invent. Two items (**P-2**, **P-3**) *are* parity questions and need a product
answer; the rest are engineering defects whose fixes need review, not a product decision.

One more structural note that shapes §1 and §6. `loadProjectPage` serves the list as **two
ordered segments** — rows with a value in the sorted column, then rows without — because
Dataverse has no `NULLS LAST` and `$orderby` would otherwise put every nameless project first
and fill page 1 with blank rows. The canvas never had this problem because it sorted a
client-side collection. The segments do not share a page, which is why `totalPages` is computed
rather than divided out of `totalRows`.

Caveat for the whole entry: **none of this has been exercised against live `VSBCloud_Dev`.** It
is source analysis. §1 in particular rests on a prediction about Dataverse paging-cookie
semantics that is explicitly flagged as unobserved.

### 1. P-1 · The page-token cache is never invalidated after a mutation — **High**

**What this app does.** `data/client.ts` caches skip tokens in a module-level `Map`, keyed by a
caller-supplied `signature`. `resetPageTokens` exists, is exported, and is documented
*"Discards the walk when the filter or sort changes; a stale token returns the wrong rows."* Its
**only caller in the entire `src/` tree** was `features/pm/project-main/Screen.test.tsx`'s
`beforeEach` — zero production callers.

Its documented purpose is already covered by something else: a changed filter or sort produces a
different `signature`, so a fresh walk starts naturally. **The case nothing covered is a
delete.** `deleteProject` leaves the signature identical while shifting every row across the page
boundaries, and `useDeleteProject` then invalidates `["projectPage"]`, forcing a refetch that
reuses tokens computed against the **pre-delete** row set.

**Predicted symptom, NOT observed.** A Dataverse paging cookie encodes the last row's sort key
and primary key. Delete a row on page 1 and page 1 refetches, pulling up what was row 201; page
2's cached token still means *"after old row 200"*, so old row 201 would appear as **both** the
last row of page 1 and the first row of page 2. A duplicated row at the seam, or a skipped one
depending on direction.

**This is a prediction from how the cookies work, not something anyone has seen.** Confirming it
needs live `VSBCloud_Dev` with more than 200 projects: open page 1, delete a row, go to page 2,
and look for a repeat at the boundary. A unit test can prove the tokens are discarded; it cannot
prove the duplicate row ever existed, because a mock returns whatever tokens the test hands it.

Secondary: the `Map` was never evicted, so every distinct filter/sort combination leaked a token
array for the life of the tab.

**Proposed.** Expose `invalidatePageTokens(tableName)` on the data layer and call it from
`deleteProject` on success. Placing it beside the write rather than in the calling hook is
deliberate — the data layer owns its own cache, so every caller is covered rather than just the
one hook.

### 2. P-2 · The Next button implements the canvas's *commented-out* formula — **Medium**

This is `CONVENTIONS.md` rule 10 in reverse: rule 10 warns against porting a commented-out
formula instead of the live one. Here the port implements the dead one deliberately.

`ico_Main_Project_Overview_Context_Pagination_PageRight.DisplayMode`
(`Project Main Screen.pa.yaml:2192`) reads:

```
=//If(psf_MainScreen_DetailList_Container_FluentDetailsList.HasNextPage,DisplayMode.Edit,DisplayMode.Disabled)
  With(
      {varRecPage: First(colFiltersOverview)},
      If(varRecPage.Page < varRecPage.TotalPages, DisplayMode.Edit, DisplayMode.Disabled)
  )
```

The **live** formula is `Page < TotalPages`. The **commented-out** one is the `HasNextPage`
approach — and `Screen.tsx:1102` is `disabled={!(page?.hasNext ?? false) || pageQuery.isFetching}`,
i.e. exactly the abandoned one.

**The choice is defensible**: `@odata.count` is capped at 5000 by the platform, so a
count-derived gate under-reports past that, whereas the server's token is always the truth. But
it was **unmarked**, and it lets the two halves of the pager disagree on screen: `totalPages` is
count-derived while `hasNext` is token-derived, so above the cap the label can read
**"Page: 25 from 26"** with **Next disabled**.

**Proposed.** Keep the token-based gate, mark it `DIVERGENCE:` with both canvas formulas quoted
and the 5000-cap reasoning, and accept that the label and the button can disagree above 5000
rows — or make `totalPages` token-derived too, which costs a full walk.

> **Amended 26 Oct 2026 by D44.** The disagreement occurred live well below 5000 rows, because of
> rows lost at page seams. Once the walk reaches the end of the data, `totalPages` now comes from the
> walk, which costs nothing extra. The label and Next can therefore no longer disagree on the last
> page. They still can before it, in the middle of the walk.

### 3. P-3 · `clampPage` does not do what its own doc claims — **Medium, and the one real product question**

**Canvas.** Inside the `OnSelect` of `but_Main_Project_Overview_Context_Filter_Apply`
(`Project Main Screen.pa.yaml`, control block opens at **:1601**, the handler at **:1605**),
verbatim:

```
adjustedPage: If(
    currentPage > Value(RoundUp(totalRows / pageSize, 0) + If(totalRows = 0, 1, 0)),
    1,
    currentPage
)
```

followed by
`UpdateIf(colFiltersOverview, true, {TotalRows: totalRows, TotalPages: calculatedTotalPages, Page: adjustedPage})`.
The canvas **writes the clamped value back**, so an out-of-range page genuinely **navigates** to
page 1 rather than merely displaying "1" over the wrong rows.

**This app.** `clampPage` in `rules.ts` carries the comment *"A page beyond the end snaps back to
1, which is what the canvas `adjustedPage` does."* It does not, and the branch never fires:
`clampPage` is called only from `pagerLabels`, which produces a display string, and the page it
receives is the **served** page from `loadProjectPage` — already clamped to the last existing
page because the walk stops early when the data runs out.

**The behaviour difference needing a decision:** `?p=999` on a 6-page list — the canvas sends you
to **page 1**; this app shows **page 6**.

**And the consequence is worse than "the caption is cosmetic".** This app **never rewrites the
out-of-range page number in the URL** after the server clamps it. `p=999` stays in the address
bar, so every reopen of that link starts a **cold forward walk of the token chain to the end of
the list again**. The cost is not paid once and cached — it repeats on every open, for as long as
the link exists. A bookmarked or shared link carrying a stale page number is permanently more
expensive than the same link with a valid one.

**P-3, P-4 and P-6 compound on exactly this path.** The URL keeps an out-of-range page (P-3), the
walk to reach it was unbounded (P-4), and each step of that walk costs an extra query because of
the blank-segment probe (P-6). Three separate defects that multiply on one URL rather than adding
up — which is why P-3 is worth deciding even though its visible symptom is only a caption.

**Proposed.** Correct the comment to describe what the function actually does and mark the
divergence (comment-only; no behaviour change pending this decision). Then decide: reproduce the
canvas and snap to page 1, or keep showing the last page and additionally rewrite the URL so the
link stops re-walking.

### 4. P-4 · The forward walk was uncapped — **Medium**

`countedPage` destructured and **discarded** `maxPages` (`const { maxPages: _ignored, … }`).
Nothing bounded the walk except running out of data, so a hand-edited `?p=5000` on a large table
would issue up to 5,000 sequential round trips. Harmless at 1,129 projects — six pages — but
`countedPage` is a generic helper and the URL is user-editable.

**Proposed.** Honour `maxPages`, default it, and report when the walk stopped at the cap rather
than at the end of the data so a caller can tell "no more rows" from "we gave up".

### 5. P-5 · The token cache key omitted the table — **Medium, latent**

`countedPage` receives `tableName` but never folded it into the cache key, which was the
caller-supplied `signature` alone. Two tables whose callers happened to build the same signature
string would share tokens and serve each other's rows.

Nothing collided in practice: `loadProjectPage` is the **only** production caller (two call
sites) and prefixes its signatures `"named"` / `"blank"`. But that is caller discipline keeping a
shared helper correct, which is backwards.

**Proposed.** Make the key `` `${tableName}|${signature}` `` inside the helper.

### 6. P-6 · Every page view costs at least two queries — **Medium, performance**

The blank-segment probe runs on **every** request, including when no blank rows exist:
`top: wantsTail ? pageSize : 1` (`data/projects.ts:127`). It is deliberate — the pager needs the
tail's size to know the total page count — but with `staleTime: 30s` it is a recurring extra
round trip, and a cold link to page 10 costs **eleven** requests (ten for the named walk, one for
the probe).

**Proposed.** Accept it as the cost of correct `totalPages`, or cache the tail count per
signature so the probe runs once per filter rather than once per page view. **No fix attempted** —
it needs a decision first, and the measurement to justify it.

### 7. P-7 · `@odata.count` caps at 5000 — **Low, already on the risk register**

`totalRows` and `totalPages` under-report beyond 5000 rows. Already recorded as **R-10** in
`KNOWN-RISKS-AND-DECISIONS.md`.

Worth stating plainly that **the canvas is worse**: its `TotalRows` is
`CountRows(colFilteredProjects)` over a `ClearCollect` subject to the delegation limit
(`:1605`), so it under-reports from roughly 2,000 rows — and silently, with no ceiling anyone
documented. This app's ceiling is higher and known. No change proposed.

### 8. P-8 · The canvas pager tooltips are absent — **Low**

The canvas sets `Tooltip: ="Navigate to first page"` (`:2139`),
`="Navigate to previous page"` (`:2173`) and `="Navigate to next page"` (`:2226`). This app's
buttons carry `aria-label="First page"` / `"Previous page"` / `"Next page"` and no hover text.

The canvas-identity gate passes, which indicates these icons carry no `AccessibleLabel` — so the
`aria-label`s are derived, not canvas-sourced, and are not themselves a defect. What is missing is
the **visible hover text** (rule 7). **Proposed:** restore the three tooltips verbatim, leaving
the `aria-label`s untouched so the gate stays green.

### 9. P-9 · The token cache never saved the first request — **Medium, found and fixed in this wave**

`countedPage`'s own doc claimed *"Tokens are cached per query signature so Previous is free and a
re-render does not re-walk."* **That was false.** The old code called `fetchAt(0)`
**unconditionally** and consulted the cache only for pages 2…N, so every request for page 2 cost
**two** round trips — page 1 re-fetched and thrown away, then page 2. The cache saved the *walk*
but never the *first step of it*.

Fixed by starting the walk at the furthest page a token is already held for, rather than always
from page 1.

**The interaction is the part a reviewer needs, and it cuts against P-1.** Before this fix, every
request re-fetched page 1 and so *incidentally re-derived* the tokens each time — which masked
staleness. Now a warm cache is trusted outright, so **if `invalidatePageTokens` is ever missed,
or called with the wrong table name, the staleness window is wider than it was before the fix.**

**P-1's and P-9's fixes are only safe together. Neither should be reverted alone** — reverting
P-1 while keeping P-9 reintroduces the stale-token bug with the accidental mitigation removed.

P-9 also means **§6's numbers were understated**: if every page view already cost one more request
than the cache implied, "at least two queries per page view" was really **three** on any page past
the first.

### 10. P-10 · The new walk cap broke the segment-boundary inference — **Medium, regression introduced and fixed inside this wave**

`loadProjectPage` decides where the named segment ends with:

```ts
const wantsTail = named.page < wanted;
```

That was sound only because of the invariant the comment above it asserts — `countedPage`
*"stops early **only** when the data runs out"*. **P-4's fix made that invariant false.** With
`DEFAULT_MAX_PAGE_WALK = 100`, a walk that stops **at the cap** also returns `named.page < wanted`,
which the old line reads as "the named rows are exhausted, serve the tail".

The consequence: a request for page 150 of a long named segment would **silently serve rows from
the blank tail**, under a plausible page number, with no error. Same class as P-1 — **wrong rows
presented as correct**.

Guard: `const wantsTail = named.page < wanted && !named.limited;`

Latent today — roughly 1,129 projects at 200 per page is about six pages, far short of the
hundred-page cap — but the defect was real from the moment the cap landed.

**Worth recording how it was caught**, because it is the thing that makes a parallel wave safe:
the agent owning `data/projects.ts` read the consequences of a change in `data/client.ts`, **a
file it did not own**, recognised that a documented invariant it depended on had been invalidated,
and guarded against it rather than assuming the other agent's change was harmless. A file-ownership
model prevents two agents writing the same line; it does nothing about a shared *invariant*. Only
reading across the boundary catches that.

### 11. Confirmed parity — what this pass found **correct**

So the entry is not read as a list of failures. All verified at source:

| Behaviour | Canvas | This app |
|---|---|---|
| Page size | `PageSize: 200` (`App.pa.yaml:1075`) | `PAGE_SIZE = 200` |
| Pager hidden unless more than one page | `Visible: =If(TotalPages > 1, true, false)` (`:2109`) | `isPagerVisible` |
| Row-count caption | `="Total Rows: " & TotalRows` (`:2254`) | `"Total Rows: N"`, verbatim |
| Page caption | `$"Page: {Page} from {TotalPages}"` (`:2186`) | `"Page: X from Y"`, verbatim |
| First / Previous gate | `If(Page > 1, Edit, Disabled)` (`:2127`, `:2161`) | `disabled={currentPage <= 1}` |
| Button set | First, Previous, Next — **no Last page** | identical three |
| Empty list | `RoundUp(0/size,0) + If(total=0,1,0)` = 1 | `totalPages(0) === 1` |

The port also **adds** a guard the canvas lacks: every pager button is disabled while a fetch is
in flight, so a double-click cannot queue two page changes.

### 12. Remediation state at the time of writing — **uncommitted and unapproved**

Four agents were editing code in parallel while this entry was written. What was **verified
present in the working tree**, not merely planned:

- **P-4 and P-5: fixed** in `data/client.ts`. `maxPages` is honoured with a default cap, the
  cache key is `` `${tableName}|${signature}` ``, and `CountedPage` gained a `limited` flag that
  is true only when the walk stopped at the cap rather than at the end of the data.
- **P-1: both halves present.** `invalidatePageTokens(tableName)` is exported from
  `data/client.ts`, and `data/projects.ts:219` calls it from `deleteProject`.
- **P-2: unchanged behaviour** — `Screen.tsx:1102` still gates on `hasNext`; the proposed change
  is a marker and a decision, not a code change.
- **P-3: comment only** — the behaviour is deliberately left alone pending §3's decision.
- **P-6: no fix attempted**, by design.
- **P-9: fixed** in `data/client.ts` — the walk now starts at the furthest cached index instead of
  always re-fetching page 1.
- **P-10: fixed** in `data/projects.ts:118` — `wantsTail` now also requires `!named.limited`.

None of this is committed. None of it is approved. A reviewer approving D41 is approving both the
decisions **and** the code already sitting in the tree against them.

**One sequencing constraint binds two of these items.** P-1 and P-9 must be accepted or rejected
**together** (§9). P-9 removes an accidental mitigation that was masking P-1; keeping P-9 while
reverting P-1 is strictly worse than the state before this wave.

### 13. What the product owner is being asked

1. **P-3.** Out-of-range page: reproduce the canvas and snap to **page 1**, or keep showing the
   **last** page and rewrite the URL so a shared link stops re-walking?
2. **P-2.** Accept that the page label and the Next button can disagree above 5,000 rows, or pay
   a full walk to make `totalPages` token-derived as well?
3. **P-6.** Accept two queries per page view, or cache the tail count per signature?
4. **P-8.** Restore the three canvas tooltips?
5. **P-1, P-4, P-5, P-9, P-10.** Engineering fixes needing review rather than a product decision
   — but **P-1's symptom is unconfirmed**, and the live check described in §1 is owed before it is
   written up as fact anywhere. Note the constraint in §12: **P-1 and P-9 must be decided
   together.**

### 14. Two items outside pagination, surfaced here because nothing else records them

Neither belongs to this analysis; both are recorded because they would otherwise stay invisible.

**14a · The 26 Oct DEV push has no decision entry.** `D37` covers the 22 Oct push and `D40` the
23 Oct one. A third push went to VSBCloud_Dev on **26 Oct from commit `310c229`**, with checklist
**step 5 (the live smoke test) waived for the third consecutive time** and **step 1 (`npm ci`)
skipped with a recorded reason**. `CONVENTIONS.md` ("Before pushing to DEV") requires a waived
step to be written down with its reason; no entry exists. That push also carried a 614-line
rewrite of the OPEX screen that no one has clicked through against live data. **An entry is owed**
— deliberately not written here, since it is not a pagination decision.

**14b · Duplicate `UT-` test ids in the Project Overview suites — Low.** `CONVENTIONS.md` rule 13
requires one id per `it()`, kept stable, so a failure points at a specific documented case.
**Eleven ids are duplicated** across the two Project Overview test files, as read on 26 Oct:

| Id | Occurrences |
|---|---|
| `UT-OV-057` | **4×** — `rules.test.ts:415`, `:536`; `Screen.test.tsx:420`, `:517` |
| `UT-OVUI-003` | **3×** — `Screen.test.tsx:332`, `:344`, `:351` |
| `UT-OV-049` | 2× **across files** — `rules.test.ts:468`; `Screen.test.tsx:89` |
| `UT-OV-054` / `055` / `056` / `058` | 2× each, within `rules.test.ts` |
| `UT-OVUI-011` / `033` / `034` / `035` | 2× each, within `Screen.test.tsx` |

**No gate catches this.** `check-control-labels` enforces unique `data-testid`s, not unique `UT-`
ids, and `check-canvas-identities` checks canvas names. So the trace from "a documented rule" to
"the test that pins it" — the entire point of rule 13 — is broken in eleven places with nothing
reporting it.

Line numbers are as-read on 26 Oct while `Screen.test.tsx` was being edited concurrently, so
re-derive them before acting. **Proposed:** renumber the duplicates, and consider extending the
label gate to assert `UT-` id uniqueness per file so this cannot silently recur.

### 15. Amendment, 26 Oct 2026 (later) — paging never worked past page 1

*Added after the product owner reported, running locally, that page 2 is blank and Next is then
disabled. §1–§14 above are left as written; this section corrects what they assumed.*

1. **P-11 supersedes D41's framing of the risk.** Every section above treats pages 2 and beyond as
   *at risk* — of a stale token after a mutation (P-1), of an uncapped walk (P-4), of extra round
   trips (P-6). In fact **the walk never advanced past page 1 at all**: `countedPage` sent `$top`
   as its page size, so no paging cookie ever came back. Root cause, evidence and fix: **D42**.
2. **P-6's cost figures assumed a working walk.** "At least two queries per page view" and "a cold
   link to page 10 costs eleven requests" describe the walk as designed, not as it behaved. In the
   field the walk stopped after the first request, so those figures were never incurred — they are
   what the corrected walk will cost once D42's fix lands, and should be re-read in that light.
3. **P-1 is being completed, not merely confirmed.** §12 recorded `deleteProject` as the only caller
   of `invalidatePageTokens`. The evaluator (G6) then found **nine** `vsb_projects` write paths
   that invalidate nothing — `features/pm/general-data/rules.ts:1713`, `:1910`, `:1936` (a
   **create**), `:1962`, `:1973`; `features/pm/milestones/rules.ts:1407`, `:1426`;
   `features/pm/checklist/rules.ts:1424`, `:1626` — all `entitySet: ES.projects`
   (`"vsb_projects"`, `data/dataverseNames.ts:30`), all writing columns in `SORTABLE`. The fix is
   being made centrally in `data/executePlan.ts` so every plan write to a table invalidates that
   table's walk. See D42 §6.
4. **The §12 constraint still holds and now binds three items.** P-1, P-9 and P-11 must be accepted
   together: P-11 makes the walk real, P-9 makes it trust its cache, and P-1 is what keeps that
   cache honest.

---

## D42 · Project Overview — page 2 blank, Next then disabled: root cause (26 Oct 2026) — PROPOSED

The root-cause record for a defect the product owner reported against a **local** run. Bug register:
`01-BUGS-FOUND.md` **CA-2**. It follows D41, which analysed the same pagination machinery without
having seen this symptom.

**Nothing in D42 is decided.** Every item is *proposed, awaiting the product owner*. Code
implementing the fix was being written by other agents while this entry was drafted; §8 records
only what was observed in progress, not what was verified. **Being in the tree is not approval.**

### 1. The report

Running locally against `VSBCloud_Dev`, on the Main Project Overview:

| # | Observation |
|---|---|
| 1 | On **page 1**, the Next button is **enabled** |
| 2 | On **page 2**, the project list is **blank** |
| 3 | On **page 2**, Next (to page 3) is **disabled** |

### 2. Root cause — P-11 · `countedPage` sent the page size as `$top` — **High**

`countedPage` (`data/client.ts`) passes the caller's page size to the SDK as `top`. In the deployed
build the request is `compact({ ...query, count: true, skipToken: tokens[index] })`
(`310c229:ProjectCosts-CodeApp/src/data/client.ts:190`), where `query` carries `top`, and
`loadProjectPage` supplies `top: pageSize` (`data/projects.ts:94`) — 200, from `PAGE_SIZE`.

The SDK (`@microsoft/power-apps` **1.3.1**) then does two separate things with one request:

- `convertOptionsToQueryString` writes `top` as **`$top=200`** in the URL
  (`node_modules/@microsoft/power-apps/dist/internal/data/core/data/executors/shared/stringQueryOptions.js:28`);
- `retrieveMultipleRecordsAsync` destructures `const { maxPageSize = 500, ...rest } = options` and
  **always** sends **`Prefer: odata.maxpagesize=500`**
  (`…/executors/dataverseDataOperationExecutor.js:231`, `:234`) — `countedPage` never passed
  `maxPageSize`, so the SDK's default applied.

In the Dataverse Web API those mean different things. **`odata.maxpagesize` is the page size**;
**`$top` caps the entire result set**. With the result set capped at 200 there is nothing further to
page, so the response carries no `@odata.nextLink`, and the SDK's `extractSkipToken` returns
`undefined` (`dataverseDataOperationExecutor.js:245`). `countedPage`'s walk loop —
`while (index + 1 < wanted && current.next)` — therefore **never runs**. Every request reports
`page: 1` and `hasNext: false` for the named segment, whatever page was asked for.

### 3. How that produced each observation

`loadProjectPage` serves the list as two segments — projects with a value in the sorted column
(the **named** segment), then projects without one (the **blank** segment) — and infers where the
first ends from the walk. Line numbers are the working tree's:

1. **Page 1 — Next enabled.** The named segment returns its first 200 rows and no token, so
   `named.hasNext` is `false`. The blank segment is probed with `top: 1` (`projects.ts:136`).
   `hasNext = servesTail ? blank.hasNext : named.hasNext || blank.totalRows > 0` (`:158`) — so Next
   is enabled **only because at least one project has no value in the sorted column**, not because
   a second named page was ever reachable.
2. **Page 2 — blank.** The walk cannot advance, so `named.page` is 1 against `wanted = 2`.
   `wantsTail = named.page < wanted && !named.limited` (`:118`) is `true`; the blank segment is
   fetched as its own page 1 (`page: wanted - named.page`); and `servesTail = wantsTail &&
   blank.totalRows > 0` (`:148`) serves **it** as page 2 — the projects with an empty value in the
   sorted column. The second named page, rows 201–400, is never requested.
3. **Page 2 — Next disabled.** On the served tail `hasNext` is `blank.hasNext`, and that request
   also carried `$top`, so it too came back without a cookie.

**One open discriminator — record it for the live check.** "Blank" in the report fits two server
behaviours, and the user's wording does not separate them:

| Variant | What Dataverse does | Page 2 shows | Consistent with the report when… |
|---|---|---|---|
| **A — cookie suppressed** | `$top` returns ≤200 rows and no `@odata.nextLink` | the **blank segment**: rows whose Project Name (the default sort column) is empty | the blank segment is **non-empty** (that is what lit Next on page 1) |
| **B — empty on cookie** | page 1 returns a cookie, but a request carrying both `$top` and the cookie returns **zero rows** | **zero rows** | the blank segment is **empty** (otherwise `named.hasNext \|\| blank.totalRows > 0` would re-enable Next on page 2) |

The two are told apart by **whether page 2 shows rows with an empty Project Name, or no rows at all**.
§7's fix removes `$top` from the request and so covers both; the discriminator matters only for the
record.

A third reading — that Dataverse **ignores** `$top` when the page-size header is present, which is
how `09-APPLICATION-SETTINGS-PORT-OPEN-POINTS.md:101` (§8) phrased a related problem — would have
returned pages of 500 with a cookie and paged correctly. **Taken literally it does not produce this
symptom**, so it is not the mechanism here; it is cited below as precedent for the class of bug, not
as the explanation.

### 4. Pre-existing — not introduced by the 26 Oct wave

The deployed build, `310c229`, issues the identical request (`310c229:…/client.ts:190`, no
`maxPageSize` in `countedPage`) and supplies the same `top: pageSize` (`310c229:…/projects.ts:94`).
**The DEV app has this bug too.** The 26 Oct pagination wave (D41) did not cause it — though P-9
changed how the cache is trusted, which is why D41 §15 binds P-9 and P-11 together.

### 5. Why roughly 3,935 green tests never saw it

**This is the most important lesson in this entry.** Every test on this path drives a fake SDK, and
every fake returns whatever `skipToken` the test hands it. None modelled what Dataverse does with
`$top`. The defect therefore lived entirely in the gap between the **SDK's contract** (pass `top`,
get rows and maybe a token) and the **server's semantics** (`$top` and paging cookies do not
coexist) — the one place a mocked suite cannot see, however large it is.

Per the hand-off from agent G1, its original `UT-PAGE-011` asserted that `top` was **forwarded** to
the SDK — i.e. it pinned the defective wire behaviour as correct. That version was uncommitted and
has since been rewritten, so it cannot be cited from disk. It is the third test in this project
found asserting the defect it should have caught (after `UT-CAPEXR-109/110/111/113` and two cases
in `capex-costs/Screen.test.tsx`; D39).

A regression test that would have caught it has to make the fake **behave like Dataverse** — return
no cookie, or no rows, whenever `$top` accompanies a paged read — rather than echo the test's input.

### 6. A second, related defect — page tokens survive project edits

D41 §1 (P-1) found that page tokens are invalidated only by `deleteProject`. The evaluator (G6) has
since found **nine** `vsb_projects` writes that invalidate nothing — Add Project and every update
that touches a column in `SORTABLE` (listed in D41 §15). A token minted against an older row set can
point past the end of the current one, and Dataverse answers that with an **empty page** — the same
symptom as §1, but only after an edit between page views. It is **not** what the product owner hit
on a fresh load; it would hit them next, once §2 is fixed and the walk starts using its tokens.

The fix is being made **centrally**: `data/executePlan.ts` invalidates a table's page tokens after
any successful plan write to it, so every current and future writer is covered rather than nine
call sites patched by hand.

### 7. The fix — P-11

`countedPage` stops sending `$top` and passes the page size as `maxPageSize` instead, so the SDK's
`Prefer: odata.maxpagesize` header carries it and Dataverse returns `@odata.nextLink` whenever more
rows exist. This is the pattern already used by `fetchAll` in the same file — `maxPageSize:
DEFAULT_PAGE_SIZE` with no `$top` (`310c229:…/client.ts:62`, `:92`) — which
`09-APPLICATION-SETTINGS-PORT-OPEN-POINTS.md:101` counts at about 40 call sites. That same §8 line
records the central `$top` fix as **deliberately not ported** from `RounakDev1`, which is the closest
the repository came to recording this risk before it surfaced.

The `CountedPageRequest.top` field already documents itself as "Rows per page"; only its mapping to
the wire was wrong.

### 8. Remediation state at the time of writing — **in progress, unverified, uncommitted**

- **P-11:** being applied in `data/client.ts` by agent F1. Observed in progress: `UT-PAGE-011` in
  `data/client.countedPage.test.ts` has been rewritten to assert that the page size travels as
  `maxPageSize`, not `top`.
- **§6:** being applied in `data/executePlan.ts` by agent F3.
- **Verification:** owed to the evaluator, against a fake server that models Dataverse's `$top`
  behaviour (§5), not one that echoes the test's tokens.

None of this is committed or approved.

### 9. What remains unverified

- **No live run.** Nothing here has been exercised against `VSBCloud_Dev`. The fix is derived from
  the SDK source and documented Dataverse semantics.
- **Which variant (§3, A or B)** Dataverse exhibits is unsettled. The fix covers both.
- **The live check**: on a fresh load, page 1 should show 200 rows with Next enabled, page 2 should
  show the **next 200 named projects** (not empty-name rows, not nothing), and Next should stay
  enabled until the last page. Then edit a project's name and page again, to confirm §6.

### 10. What the product owner is being asked

1. Approve **P-11**'s fix — an engineering correction with no canvas counterpart and no product
   choice in it.
2. Approve **§6**'s central invalidation, completing D41's P-1.
3. Note that **P-1, P-9 and P-11 stand or fall together** (D41 §15).
4. Commission the **live check** in §9 before either is called fixed — this is the defect class
   (`MIGRATION-STRATEGY.md` step 9) that only a real environment confirms.

---

## D43 · Project Overview — next-page performance (26 Oct 2026) — all items PROPOSED

The product owner reported that the next page of the Main Project Overview **took a long time to
load**. This entry records why, and four changes made to shorten it. It builds on D41 (the walk) and
D42 (P-11, the walk made real); with P-11 fixed, the walk's costs that D41 §6 and §9 predicted are
now actually incurred, and this is the answer to them.

**Nothing in D43 is decided.** Every item is *proposed, awaiting the product owner*. All four
changes are **in the working tree and covered by tests**, uncommitted. **Being in the tree is not
approval.**

### 1. What each Next click waited for

| # | Cost | Where |
|---|---|---|
| 1 | **Two sequential round trips**: the named-segment read, then the blank-segment probe | `data/projects.ts` `loadProjectPage` |
| 2 | A fresh **`$count`** on every request, not just the first | `data/client.ts` `countedPage` |
| 3 | **No prefetch** — page N+1 was not requested until Next was clicked | `features/pm/project-main/hooks.ts` |
| 4 | A **re-render of all 200 rows** on every `isFetching` change and on every row selection | `features/pm/project-main/Screen.tsx` |

None of these has a canvas counterpart: the canvas pages a local collection
(`Project Main Screen.pa.yaml:1605`), so its Next is a client-side slice. These are costs of the
server-side paging this app had to invent (D41 preamble).

### 2. Change 1 · `countedPage` requests `@odata.count` only once per walk

`@odata.count` is requested only while the total for the key `` `${table}|${signature}` `` is
**unknown** — in practice, the first request of a walk. The total is cached beside the skip tokens
under the same key, and cleared with them by `invalidatePageTokens` / `resetPageTokens`. The
`rows.length` fallback (used when the server returns no count) is **never** cached, so a missing
count is asked for again rather than frozen.

**Trade-off.** A row added by **another user** is not reflected in the total until the key changes
(filter, sort or page size) or a write in this tab invalidates it (D42 §6). That is the same
staleness rule the skip tokens already follow, so the total and the tokens go stale and refresh
together rather than disagreeing with each other.

The evaluator found two more forms of the same staleness:
- **Edit Project** opens a new tab, so a save there does not clear the Overview tab's cache.
- A **window-focus refetch** reuses the cached total, where before D43 it re-counted.

D44 (b) corrects an overstated total once the user reaches the real last page. An understated tail
count of 0 from the probe can still leave Next off on the last named page until the cache is
cleared. A reload clears every case.

Tests: **UT-PAGE-015..018**. **UT-PAGE-011**'s title was corrected to describe what it asserts.

### 3. Change 2 · `loadProjectPage` runs the blank probe concurrently

The blank-segment probe now runs **concurrently** with the named read (`Promise.all`), saving one
round trip of waiting on every page view. The real tail read — the one that serves blank rows —
stays **sequential**, because it depends on where the named segment ended; only the last pages need
it.

**Side effect.** A tail page now makes **three** reads instead of two: the probe runs before it is
known whether the tail is wanted. That is the price of not waiting for the named read on every other
page.

Tests: **UT-PROJPAGE-026..031** — the two reads overlap, the results are unchanged, and an error in
either read propagates with no unhandled rejection.

### 4. Change 3 · `hooks.ts` prefetches page N+1

- Once page N has **its own** data (not a placeholder) and `hasNext` is true, page N+1 is
  prefetched. The prefetch and the visible query share **one key builder** (`projectPageKey` /
  `projectPageOptions`) and the **debounced** filter, so a prefetched page is exactly the page Next
  will ask for.
- It reaches **one page ahead only**, respects `staleTime` 30 s, and uses `qc.query` —
  `prefetchQuery` is deprecated in TanStack Query v5.102.
- A Next click while that prefetch is still in flight **joins** the in-flight request rather than
  sending a second one.
- Previous was already instant from the cache (`gcTime` is the 5 min default); nothing changed there.

Tests: **UT-OVUI-042..045**. **UT-OVUI-003** now reads the **first** request (a prefetch follows
it), and **UT-OVUI-040** was reworked to gate page 4's prefetch.

### 5. Change 4 · `Screen.tsx` memoises the grid rows

`ProjectGridRow` is wrapped in `React.memo` and receives a **stable** `onSelect` (`setSelectedId`).
Selecting a row now re-renders one or two rows — the old selection and the new — not all 200
(**UT-OVUI-046**). No `aria-label` or `data-testid` changed, so the label and canvas-identity gates
are unaffected.

### 6. Unchanged — `PAGE_SIZE` stays at 200

A smaller page would load faster, but `PageSize: 200` is the canvas's (`App.pa.yaml:1075`; D41
§11). It is kept for parity.

### 7. Rejected — load the whole table client-side

Loading every project into the client, as the canvas does, would make Next instant as well. It is
**rejected**: it breaks `CONVENTIONS.md` rule 2 ("Never materialise a table to filter it"), which
exists precisely because the canvas's `ClearCollect` capped the old app at 2,000 rows with no
warning.

### 8. What remains unverified

- **End-to-end timing in `VSBCloud_Dev` has not been measured.** The tests prove the **request
  counts and their overlap**, not the wall-clock gain. Whether the next page now *feels* fast is
  owed to a live run.

### 9. What the product owner is being asked

1. Approve the four changes, all engineering changes with no canvas counterpart.
2. Accept **change 1's** trade-off: another user's new project is not counted until the filter,
   sort or page size changes, or this tab writes.
3. Accept **change 2's** side effect: a tail page costs three reads instead of two.
4. Confirm `PAGE_SIZE` stays at 200, and that loading the whole table stays rejected.
5. Commission the live timing check in §8.

---

## D44 · Project Overview — "page 6 of 7", Next disabled (26 Oct 2026) — PROPOSED

Seen by the user **live in `VSBCloud_Dev`**: the pager reads **page 6 of 7** and Next is
**disabled**, so page 7 cannot be reached. Bug register: `01-BUGS-FOUND.md` **CA-3**.

**Nothing in D44 is decided.** The item is *proposed, awaiting the product owner*. The fix is in
`data/projects.ts` (uncommitted); §3 was checked against that code on 26 Oct. **Being in the tree
is not approval.**

### 1. Mechanism — the two halves of the pager read different sources

- **`totalPages`** comes from `@odata.count`: `max(named.page, ceil(count / pageSize))`.
- **Next** comes from the skip-token walk: `named.hasNext || blank.totalRows > 0`.

"Page 6 of 7" with Next disabled therefore means **the walk returned fewer rows than the count
said exist**. This is the disagreement D41 §2 (P-2) predicted only above the 5,000-row cap; here it
appears well below it.

### 2. Likely root cause — a non-unique `$orderby`

`$orderby` was the sort column alone — by default `vsb_projectname`, which is **not unique**. The
Dataverse paging cookie continues from the last row's sort value, and Microsoft documents that
ordering on a non-unique column can **skip or repeat rows across pages**. Rows skipped at the page
boundaries shorten the walk, so it ends before the count says it should.

### 3. Fix

- **(a)** Add **`vsb_projectid asc`** as a unique tie-breaker to `$orderby` on **both** segments
  (named and blank). The visible order is unchanged: the tie-breaker only orders rows that share a
  sort value.
- **(b)** Once the walk has reached the **end of the data**, `totalPages` uses the walk's page count
  rather than the count, so the pager can never promise a page it cannot reach. This applies to the
  named segment (`!named.hasNext && !named.limited`) and to the tail's real last page
  (`servesTail && !blank.hasNext && !blank.limited`). In the middle of either walk the count still
  decides, so a stale count can still overstate pages not yet reached. `totalPages` is also never
  below the page being served.

**Supersedes part of D41.** D41 recorded as a DIVERGENCE that the label kept the count-derived total
(e.g. "Page: 25 from 26") while Next was already disabled. Fix (b) removes that state on purpose;
`UT-OVUI-038` now pins the new rule.

**SOURCE DEFECT, code-app only.** The canvas pages a local collection
(`Project Main Screen.pa.yaml:1605`), so there is no canvas parity to keep and no `…CanvasParity`
twin to write.

Tests (`data/projects.page.test.ts`), using a fake that mimics the paging cookie by resuming
strictly after the last row's order values:
- **UT-PROJPAGE-032**: reproduces "page 6 of 7, no Next" with duplicate names at the seams. With the
  fix it reaches page 7 and every row appears exactly once.
- **033**: the same for the blank tail, with duplicate `vsb_name`s.
- **034**: the tie-breaker is in both `$orderby`s, in both sort directions.
- **035–038**: the page count agrees with the walk, the count is still used mid-walk, and `totalPages`
  never falls below the page served.
- **039**: the same rule on the tail.

Existing tests changed:
- for the tie-breaker: `UT-PROJPAGE-011` and `UT-OVUI-003/006/017`;
- for fix (b): `UT-OVUI-005/011b/019/038/044`. Their fake now hands back a skip token wherever its
  count promises more pages (`tokenPages`). `UT-OVUI-038` now pins the new rule.

Each part was reverted in turn to confirm its tests go red: the tie-breaker (011, 032–034), the
walk-derived count (035, 036, 039) and the page floor (038). The evaluator found that 038 did not
protect the floor at first, because its fake tail had already ended. It was corrected on 26 Oct
and now fails with the floor removed.

### 3a. Related edge cases found, not fixed

1. If the probe's count says a tail exists but the tail read comes back empty, Next stays lit on
   the last named page and a click serves that same page again.
2. If a cached token leads to an empty page (another user deleted rows), the grid shows
   "N+1 of N+1" with no rows.
3. If the sort column is blank on every row, page 1 is empty with Next lit, and the projects start
   on page 2.

### 4. Not yet confirmed

- Whether the live data really has **duplicate names at page boundaries**. The root cause in §2 is
  the documented behaviour that fits the symptom, not an observation of the data.
- **The live check:** after restarting the local servers (`npm run dev` and `pac code run`), page 7
  should appear and be reachable with Next. The user should confirm this.
  > **Superseded 26 Oct 2026 by D45.** The user then compared the published canvas, which shows
  > **6** pages for the same list. The "7" was itself wrong: each segment was rounded up
  > separately. The live check is now: the code app shows the same page count as the canvas, and
  > the last page is reachable with Next.

### 5. Unaffected

The earlier fixes — D41 (P-1, P-4, P-5, P-9, P-10) and D42 (P-11, and the central invalidation in
§6) — are unaffected. D44 changes only the ordering and the `totalPages` source once the walk has
ended.

### 6. What the product owner is being asked

1. Approve fix (a), the unique tie-breaker, and fix (b), the walk-derived `totalPages` at the end of
   the data.
2. Confirm on a live run that page 7 now appears. *(Superseded by D45: confirm the page count
   matches the canvas.)*

## D45 · Project Overview — page count differs from the canvas (6 vs 7) (26 Oct 2026) — PROPOSED

The user reported it: the published canvas shows **6** pages for the project list, while the local
code app showed **7**. **Nothing in D45 is decided.** The item is *proposed, awaiting the product
owner*. The fix is uncommitted. **Being in the tree is not approval.**

### 1. The canvas, the ground truth

`Project Main Screen.pa.yaml` L1605 (Apply `OnSelect`), mirrored by `App.pa.yaml` L1082-1114:
- `ClearCollect(colFilteredProjects, <filtered Projects>)` puts every row into one collection;
- `TotalRows = CountRows(colFilteredProjects)`;
- `TotalPages = RoundUp(TotalRows / PageSize, 0) + If(TotalRows = 0, 1, 0)`, with `PageSize = 200`.

Every page holds 200 rows from that one continuous collection.

### 2. Functional gaps found

| # | Gap | Effect | Status |
|---|---|---|---|
| G1 | The code app served named rows and blank (no sort value) rows as two segments and rounded each up separately: `ceil(N/200) + ceil(B/200)`. The tail always started on a fresh page. | Up to **one extra page** whenever both segments are non-empty and N is not a multiple of 200. For example 1,100 + 50 gives 7, where the canvas gives 6. Every row after the boundary sat on a different page from the canvas. | **Fixed** (§3) |
| G2 | The code app always filters `statecode eq 0` (`data/projects.ts`, `ACTIVE`). The canvas `Filter(Projects, …)` has no state condition, so it lists **inactive projects too**. | The code app's Total Rows and page count are **lower** than the canvas by the number of inactive projects that match. This was not marked and had no decision. | **Decided, canvas parity (23 Nov 2026):** the Overview page read and the session `loadProject` read drop the status clause, so inactive projects are listed and can be opened, as in the canvas. In the same decision the CAPEX reads of project contracts and cost rows (`costBook.ts` grid, Summary and standard-contract check; `addCostSheet.ts` load and refresh) read every state too: the canvas `colCapexCosts` / `Filter('CAPEX Project Contracts', …)` have no status clause, and the active-only reads made the code app's totals lower and let Add Cost from Table re-create a contract the canvas would have matched. Found by the status-filter audit of 23 Nov 2026 (66 reads, 6 matching the canvas); the remaining reads stay as they are pending the product owner's rule. |
| G3 | The canvas collection is capped at 2,000 rows (`Properties.json` `DefaultConnectedDataSourceMaxGetRowsCount: 2000`). | Above 2,000 matching projects the canvas shows at most 10 pages and Total Rows of 2,000. The code app shows the true figure. | **Deliberate** (CONVENTIONS rule 2) |
| G4 | The canvas matches Country, Area and Cluster State by **name** (`Country.Country = …`, `'Area/State/Province'.Name = …`, `'Cluster State'.'Project State' = …`). The code app matches by **id**. | The results differ only if two records share a name, in which case the canvas matches both. | Recorded; no change proposed |
| G5 | A page past the end goes to page 1 in the canvas and to the last page in the code app (D41 P-3). | — | Still open in D41 |

G1 is the only gap that makes the code app count **more** pages than the canvas, so it is the cause of
the 6 against 7 the user saw. G2 pulls the other way. If that list includes inactive projects, the
two apps can still disagree after the fix.

### 3. Fix for G1 (`data/projects.ts`)

`loadProjectPage` now pages **one continuous sequence**, `named ++ blank`. Page k holds rows
`[(k−1)·200, k·200)`, and `totalPages = RoundUp(totalRows / 200)`, which reuses the existing
`totalPages` from `features/pm/project-main/rules.ts` rather than copying it.

- **The named/blank order is unchanged.** The visible order of rows is unchanged; only the page
  boundaries move.
- **The boundary.** The page where the named rows end carries the last named rows, followed by
  the first blank rows. N is read exactly from the walk, never from `@odata.count` alone, because
  that count is capped at 5,000 and is cached under D43.
- **Tail pages.** These are sliced from the 0-aligned blank pages: at most two blank reads, with
  repeat reads served from the token cache.
- **D44 rules are kept.** These are the tie-breaker, the end-of-walk page count and the page floor.
  A walk stopped at the cap (`limited`) never serves tail rows.
- **Read costs.** A named-only page costs 2 reads (unchanged). The boundary page costs 3. A tail
  page costs 3, or 4 when it spans two aligned blank pages. The page *after* the current one is
  still prefetched (D43), so a Next click does not wait on these reads.
- **Side effect.** Once the walk has reached the end, Total Rows is the walk's exact figure. On
  the last pages the label can therefore drop from a stale count to the true number.

Marked `SOURCE DEFECT:` in `projects.ts`, citing the canvas lines.

**Tests.**
- `UT-PROJPAGE-040..054` are new:
  - the pure helpers `pageWindow` and `rowsBeforeEnd`;
  - the user's case (1,100 + 50 at 200 gives 6 pages; page 6 is 100 named + 50 blank);
  - every row seen exactly once in order across Next;
  - 20/0, 20/5, 0/12 and 0/0;
  - a tail spanning two aligned pages;
  - `hasNext` on every boundary;
  - request counts, clamping and `limited`.
- Existing tests were updated to the canvas arithmetic: 001, 003–006, 009, 010, 014, 019, 025, 027,
  028, 033, 036, 038, 039, and `UT-OVUI-019/020`.
- With the old `namedPages + blankPages` arithmetic restored, 19 tests in `projects.page.test.ts`
  and `UT-OVUI-019` go red.

This supersedes D44 §4's expectation of a page 7, and D43's note that a probe count of 0 could hide
the tail: the probe's row, not only its count, now proves a tail exists.

### 3b. Evaluator follow-ups, fixed 26 Oct

An independent evaluator ran a property check of the real `loadProjectPage` against a fake that
behaves like Dataverse. It covered P = 3, 5 and 10, with N and B each from 0 to 25: 2,704 cases and
35,724 page views, every one walked with Next and every page also opened by deep link. It found
**0 failures** against the canvas arithmetic. It then raised two edge cases, now fixed:

- **C1, the pager could get stuck.**
  - A stale cached tail count above 0, after the last blank project was named or deleted elsewhere,
    lit Next on an exact-fit last named page.
  - The next page then clamped back, with Next still lit.
  - Only the probe's **row**, which is fetched fresh, now proves a tail exists. Test:
    `UT-PROJPAGE-055`.
- **C2, the pager could hide a Next that existed.**
  - With a stale or capped count, page 1 could read "1 from 1" while Next existed, and the pager
    (`TotalPages > 1`) was then hidden.
  - While Next is lit, `totalPages` is now at least `page + 1`. Test: `UT-PROJPAGE-056`.
  - `UT-PROJPAGE-038` now expects 6, not 5.

Each fix was reverted to confirm its test goes red. Two smaller fixes went in with them:
- the paging loops in the tests are now bounded by passes, so a regression fails the test instead
  of hanging the worker;
- the `hooks.ts` prefetch comment now gives the real cost per page view.

Still open, existing staleness: an empty page behind a stale token (another user deleted rows)
shows an empty grid with an overstated Total Rows, until a reload.

### 4. Not yet confirmed

The live comparison: with the same filter, the code app should show the same page count and Total
Rows as the canvas. If it still differs, G2 (inactive projects) is the first thing to check.

### 5. What the product owner is being asked

1. Approve the G1 fix: continuous pages, and the canvas page count.
2. **Decide G2**: should the Project Overview list inactive projects, as the canvas does? If yes,
   drop `ACTIVE` from the overview query, and mark it with a test. If no, mark the current filter
   `DIVERGENCE:` and keep it.

## D46 · DEV push of master `fceb336`; the local smoke test was not run by the agent (26 Oct 2026)

This entry records a waived step. CONVENTIONS ("Before pushing to DEV") requires one. It has the
same shape as D37 and D40.

**What was deployed:** master `fceb336` (the pagination work D41–D45, plus Land Lease UI parity
and the cost book data layer from `origin/master`). Target: app
`807a2fba-665c-40f3-b158-ffe822aa7da4` in VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`),
pushed with `pac code push` under the ServiceAccount_DEV profile.

**Checklist:**
1. **`npm ci` — passed.** The two `pac code run` / `npm run dev` processes were stopped first, the
   lesson of D40.
2. **`check:power` — passed:** 81 registered, 0 problems.
3. **`npm run verify` — 3,997 of 3,998 tests passed.** The one failure was UT-ADGATE-910, a
   known timing flake in the Application Settings gates screen, unrelated to this change. Its file
   then passed 33/33 when run alone, and `npm run build` passed separately, because the aborted
   verify had skipped it.
4. **Hygiene — passed.** knip shows no new unused files. The 8 it lists predate this push, and
   the only files added since `310c229` are two test files. No file in `src/` is byte-identical
   to another.
5. **Local smoke test — waived for the agent**, because the session cannot drive a browser.
   **Mitigation:** before this push, the user tested the pagination changes locally against
   VSBCloud_Dev and confirmed they work ("working perfectly", 26 Oct). The Land Lease and cost
   book changes from `origin/master` were **not** smoke-tested in this session.
6. **Environment — passed.** `pac auth list` and `pac org who` both showed VSBCloud_Dev.
7. **Push — accepted.** `pac code push` from master `fceb336` returned "App pushed successfully".
   The step-5 smoke test, repeated on the deployed app, is left to the user.

Nothing in D38–D45 is product-approved. The deployed build shows unapproved behaviour, including
the D45 page count and the open G2 question.

**Two gaps in this record:**
- **An earlier push with no D-entry.** Earlier on 26 Oct, before this push, `RounakDev1`
  `310c229` was also pushed to DEV, and that push has no D-entry of its own. It was superseded by
  this one.
- **Later commits not deployed.** Four commits reached master after this push: `717ced9`,
  `1b019ad`, `1ae9a14` and `a94ec68` (the Land Lease warning text, the Land Lease sizing, and
  `ConfirmDialog`). They are **not** deployed.

## D47 · OPEX "last period": O-5 corrected on 23 Oct, reproduced again for the gates on 26 Oct (2026)

Recorded 26 Oct 2026 from the code, after the fact. Neither commit wrote a D-entry. Commits:
- `33c1a9d` (Sourabh Kumar, 23 Oct);
- `4fc8cff` (Sourabh Kumar, 26 Oct);
- the `01-BUGS-FOUND.md` O-5 row edit `45a279a` (26 Oct).

### 1. What the canvas does

`locLastPeriod` is
`Last(Sort(Filter(costs, Or('Parent Cost' = locFirstPeriod, And(IsBlank('Parent Cost'), id = selected))), Name, Ascending))`
(`OpexCostScreenCode.txt:557-566`, `:2806-2821`, `:2905-2914`). The sort is on `Name` as text, so
`… - 10` sorts before `… - 2`. Migrated rows store a bare description while rows the app wrote
store `<account>-<sub-account>-<device>-<description>`, so a middle period can come last.
- **Where the canvas uses it.** Add Period and Delete use this order. So does the Other-OPEX row
  warning icon, `inf_OpexCost_AlignWithDuration` (`:2219-2259`).
- **What the defect is.** Source defect **O-5**.

### 2. What the code app did, in order

| When | Commit | Add Period / Delete gates | Chain display, Other-OPEX warning icon |
|---|---|---|---|
| Before 23 Oct | — | Canvas `Name` sort (O-5 reproduced) | `Name` sort |
| 23 Oct | `33c1a9d` | **Corrected** to period order: `byPeriodOrder`, start date then Name | Period order |
| 26 Oct | `4fc8cff` | **Reproduced again**: `lastPeriodByName`, the canvas formula, on the **stored** `vsb_name` | Period order, **unchanged** |

`4fc8cff` also makes the book carry the stored `vsb_name` (`CostPeriod.name`, `mapOpexRow`), in
place of the name the screen rebuilt with `costName`. A rebuilt name gave every row the same
prefix, so it could not reproduce the canvas on migrated chains. `costName` is now only the
fallback for a row that has not been read back.

### 3. The product owner's instruction

`opexRules.ts` (`lastPeriodByName`) and the O-5 row of `01-BUGS-FOUND.md` (`45a279a`) both
record this:

> "code app must behave like canvas"

This is the product owner's instruction for the two command gates. The instruction is recorded
in those two places only. No separate sign-off record exists.

### 4. What is still not canvas (open)

The code no longer marks these as divergences, but they are:
- **Chain display order.** `groupChains` uses `byPeriodOrder`.
- **The Other-OPEX row warning icon.** `otherAlignWarningVisible` uses `byPeriodOrder`. The canvas
  takes its last period by `Name`.

The O-5 row and the code comment say these "keep period order". Neither carries a `DIVERGENCE:`
marker or a `…CanvasParity` twin (CONVENTIONS rule 8). **Open question for the product owner:**
does "behave like canvas" also cover the warning icon? If it does, `otherAlignWarningVisible`
should use `lastPeriodByName`. If it does not, mark it `DIVERGENCE:` with a twin.

### 5. Tests

These tests pin the current behaviour:
- `UT-OPEX-016`: `lastPeriod` takes the latest start date. Its title still says "O-5 corrected",
  which is true only of `lastPeriod`.
- `UT-OPEX-016b`: the live "Initialized O&M Contract" chain.
- `UT-OPEX-016c`: `- 9` is the canvas' last period, ahead of `- 10`.
- `UT-OPEX-016d`: a selected root competes by Name with its children; a selected child does not
  see the root.
- `UT-BOOK-019b`: the stored `vsb_name` is carried as is.

**Status:** the gates follow the canvas, on the product owner's recorded instruction. The display
order and the warning icon are **open** (§4).

## D48 · OPEX Add/Edit panel: blank fields silent again, O-12 no longer shown, O-11 re-read (23 Oct 2026)

Recorded 26 Oct 2026 from the code. Commit `33c1a9d` (Sourabh Kumar, 23 Oct) had no D-entry.

### 1. Blank required fields show nothing again (reverses OPEX's D4-style divergence)

- **Canvas.** Every `*_ErrorMessage.Visible` requires `Not(IsBlank(value))`. A blank required
  field shows no message, and Save stays disabled (D-4).
- **Before `33c1a9d`.** `opexFormErrors` reported a blank Description ("Value cannot be blank")
  and a blank Start Date, the D4 approach that Contracts takes.
- **Now.** Neither is reported. A blank box stays plain, with no red outline. The code comment
  gives the reason: "the product owner wants the empty boxes exactly as the canvas draws them".
  That comment is the only record of the instruction; it carries no date or quote source.
- **Tests:** `UT-OPEX-092` and `UT-OPEXUI-016`.
- **Status:** canvas parity, on the instruction recorded in the code comment. D4 itself, for
  Contracts, is unchanged.

### 2. The corrected O-12 start-date message is no longer rendered

- **What is unchanged.** `startDateError` (the O-12 correction) and
  `startDateErrorVisibleCanvasParity` are still in `opexRules.ts`.
- **What changed.** `opexFormErrors` no longer calls `startDateError`, and nothing else in
  `OpexScreen.tsx` does. So the panel now behaves as the canvas does: the message is never
  visible.
- **The stale record.** The O-12 row of `01-BUGS-FOUND.md` still says "corrected + parity twin".
  It is amended to match (26 Oct 2026).
- **Status:** canvas parity in effect. The correction is dead code until someone decides.

### 3. The duplicate-description message is a divergence that is not marked

- **What the code shows.** Once a description is typed, `opexFormErrors` still shows
  "A period with the same description already exists."
- **Where the text comes from.** `OPEX_DESCRIPTION_MSG.duplicate` transcribes the
  **commented-out** branch of `lbl_…_Description_ErrorMessage.Text` (`:5561-5577`). The live
  canvas shows nothing and only keeps Save disabled.
- **Why it breaks the rules.** It ports a commented-out formula, which CONVENTIONS rule 10 warns
  against. It also has no `DIVERGENCE:` marker.
- **Open question for the product owner:** keep it (and mark it), or remove it for full parity?

### 4. O-11 was described wrongly: the canvas years list is correct

- **Canvas.** `drp_OpexCosts_RightPanel_NewEditCost_BodyContent_DurationYears.Items`
  (`Opex Costs Screen.pa.yaml` L6085-6091) tests `ThisRecord.Value-1 = 1`, so the list reads
  "0 years", "1 year", "2 years"…. Only `DefaultSelectedItems` (L6066-6084) tests
  `ThisRecord.Value = 1`. That record's Name is "0 year" / "1 years".
- **Code before `33c1a9d`.** `DURATION_YEAR_OPTIONS` rendered "0 year", "1 years" in the list
  itself, which the canvas never does.
- **Code now.** The list is correct. The edit-mode preselected label is also the correct one,
  so the `DefaultSelectedItems` quirk is **not** reproduced.
- **The Land Lease twin.** Land Lease reproduces the same quirk as LL-D2
  (`landLeaseRules.ts`).
- **Open (cannot be settled from the source):** does the canvas `DropDown@0.0.45` show the
  `DefaultSelectedItems` record's Name ("1 years") on an edit, or the matching `Items` record's?
  If it shows the former, OPEX diverges from the canvas and from LL-D2. If the latter, LL-D2 is
  reproducing something that never renders.
- **Tests:** `UT-OPEX-072` and `UT-OPEXUI-018`.
- **Records.** The O-11 row in `01-BUGS-FOUND.md` is amended (26 Oct 2026). Its canvas
  description is kept as written.

### 5. Other visible changes in `33c1a9d` (canvas transcription, no decision needed)

- one `Duration` header over the years and months lanes;
- the canvas column widths and alignment (`opexColumns`);
- the Start Date shown as `DatePicker` `LongAbbreviated` (UT-OPEXUI-022);
- Months set to "0 months" once Years is picked (`DefaultSelectedItems` falls to
  `First(varColMonths)`, UT-OPEXUI-022b);
- the canvas dropdown lists and panel geometry (`canvas.css`).

None of these is verified against live data.

## D49 · Land Lease UI parity pass, and the opt-in `ConfirmDialog` `canvasFooter` (26 Oct 2026)

Recorded 26 Oct 2026 from the code. Commits, none with a D-entry:
- `5c64900` (Tanya Amera);
- `717ced9` (Sourabh Kumar);
- `1ae9a14` (Tanya Amera).

`5c64900` is deployed (in `fceb336`, D46). `717ced9` and `1ae9a14` are not.

### 1. Shared-component change: `ConfirmDialog` `canvasFooter` (CONVENTIONS rule 17)

- **What it adds.** `components/ConfirmDialog.tsx` gains `canvasFooter?: boolean`, **default
  `false`**. When it is on:
  - a 1 px `#edebe9` divider above the buttons row;
  - a flat surface, with no shadow and 4 px corners;
  - a 15.6 px title and a 15.4 px description on 20 px lines (**changed 4 Nov 2026, D80 §3:** both are the
    component's own 11 pt = 14.6667 px again, which is what the parity harness measured on the live canvas; the
    20 px lines stay);
  - 14 px regular-weight captions and 20 px icons;
  - a **filled** bin when `confirmIcon="delete"`.
- **Why the sizes.** The sizes match a canvas "Delete Period?" screenshot (26 Oct 2026). The canvas
  draws in Open Sans, which this app does not load, so the Segoe UI sizes are larger to fill the
  same width.
- **Who uses it (verified 26 Oct 2026, by searching `src/`).** One caller: the single
  `ConfirmDialog` in `LandLeaseScreen.tsx`, which serves both Land Lease delete popups
  (`cmp_LandLease_PopUpConfirmation_DeletePeriod` and `…_DeleteLandLeaseCost`). Every other
  caller keeps the default look.
- **What is open.**
  - **Other screens.** If the canvas `cmp_PopUp_Confirmation` really draws this footer
    everywhere, the other callers diverge, and D39's dialog-chrome work should say whether
    `canvasFooter` becomes the default.
  - **Tests.** No test covers `canvasFooter`.
  - **Docs.** The prop comment still says "16 px icons", but the style sets 20 px.

### 2. Behaviour changes in the Land Lease screen (`5c64900`)

| Change | Canvas source cited in code | Test |
|---|---|---|
| Rows sort by Name **case-insensitively**, then by start date | `gal_…_CardBody_Costs_1.Items` LL:919, `Sort(Sort(…, 'Start Date'), Name)` | none |
| Start Date stays **editable** on a later period | `dte_…_StartDate_1` sets no `DisplayMode` (LL:2336) | UT-LLUI-009 |
| Start Date shows as `Mon, Aug 30, 2027` | `Format: LongAbbreviated` | UT-LLUI-008 |
| EUR/MWh, EUR/MW and EUR/WTG load as `54`, not `54.00` | `If(Int(v) = v, Text(v, "#"), Text(v, "#0.0#"))` (LL:3245, :3376, :3507) | none |
| The Allocation list puts generators with no `_n` order **last** | `Sort(colGeneratorsInProject, Order, Ascending)` (LL:3944); a blank sorts last | none |
| Turning "Allocate to all WTGs" off refills from **this contract's** allocations only | `colAllocatedWtgsInSelectedLandLeaseCost` | none (CA-7) |
| The second One-Time Payment button shows, disabled, while the toggle is off | `Visible: =!locShowThirdPayment` (LL:5136) has no toggle term | none |

The rest is canvas geometry: the joined cards, the 42 px headers, the fixed widths, the scrollbars
with arrows, the 650 px panel, the 11 pt captions with left asterisks, and the dropdown lists.

### 3. The footer hint on one line (`717ced9`) — a layout divergence on a PO instruction

`lbl_…_BodyButtons_Hint_1` reads "Please fill in at least one commercial figure"
(`landLeaseRules.ts`, `LEASE_MSG.atLeastOneFigure`). Its canvas width
(`Parent.Width - Self.X*2 - Save.X`) wraps it onto two lines, and `5c64900` copied that wrap (a
135 px cap).
- **What `717ced9` does.** It puts the hint on one line (`white-space: nowrap`), to match the
  O&M / Other OPEX and admin period panels.
- **Who asked.** The code comment records "PO, 26 Oct 2026".
- **What is missing.** It has no `DIVERGENCE:` marker and no test.
- **Status:** follows a recorded PO instruction. It still needs marking.

### 4. Not verified

None of these has been clicked through against VSBCloud_Dev.

## D50 · CAPEX opens on the `App.OnStart` year, not the cost-allowed start year (26 Oct 2026)

Recorded 26 Oct 2026 from the code. Commit `4fc8cff` (Sourabh Kumar) had no D-entry.

- **What the canvas does.** `App.OnStart` (`App.pa.yaml` L205) seeds `gblSelectedProjectYear`:
  - past Greenfield: `Year('Acquisition date')` if it is later than this year, else this year;
  - otherwise: `Year('Project Start Date')` if it is later than this year, else this year.

  So the screen's `Coalesce(gblSelectedProjectYear, locCostAllowedStartYear, …)` never reaches
  the cost-allowed start year on first open.
- **What the code app did before.** It had no seed, so it opened on the cost-allowed start year.
  A test pinned that, "opens on the cost-allowed start year rather than today's". A 2015 project
  therefore opened on 2015 and showed different costs from the canvas.
- **What it does now.** `panelRules.ts` `onStartSelectedYear` seeds the year, and
  `defaultSelectedYear` clamps it into the window, so a finished 2015–2019 project opens on 2019.
- **This reverses earlier behaviour.** The gap report (`cost-capex-costs.md` B1) had called the
  old default a defect fix. It is amended.
- **Tests.**
  - The `onStartSelectedYear` block in `panelRules.test.ts` has five cases, with no `UT-` ids
    (rule 13).
  - `Screen.test.tsx` "opens on today's year, as App.OnStart seeds gblSelectedProjectYear".
- **Status:** canvas parity fix, **proposed**. No product decision is recorded; none should be
  needed. Not verified live. Bug **CA-6**.

## D51 · Add Cost from Table: bulk Save through native `UpsertMultiple` (27 Oct 2026)

**Status: PROPOSED, not product-approved.** Recorded 27 Oct 2026 from the code.

**Current state (27 Oct 2026, end of day).** This status supersedes every "uncommitted" or "not
measured live" line in §11–§11.16 below; those lines describe the state when each section was
written.
- **Committed** in `5d50e2b` on `RounakDev1`. `2c7e6aa` then took the analysis folder back out of
  the branch.
- **Fast-forwarded** into `master`.
- **Deployed** to VSBCloud_Dev in `2c7e6aa` (D52).
- **Measured live:** the latest saves took 1.9 s and 1.6 s (§11.16). The transport is
  `CreateMultiple`/`UpdateMultiple`, not `UpsertMultiple`, despite this entry's title.
- **First wave.** The full `npm run verify` ran after it: 152 files, 4,079 tests, all green, build OK.
- **Second fix wave (27 Oct 2026, §3a–§3c, §8).** The full `npm run verify` ran after it: 152
  files, 4,129 tests. 4,128 passed; UT-ADGATE-910, the known flake, passed 33/33 when its file was
  run alone. `npm run build` passed separately. An adversarial review followed.
- **Review follow-up N1 (fixed).** A refetch on window focus or reconnect after a failed save
  re-hydrated the grid, which dropped the unsaved edits and cleared the retry-id cache. A "Save
  again" could then become a silent partial save. `useAddCostSheet` now sets
  `refetchOnWindowFocus: false` (`NO_FOCUS_REFETCH`) and `refetchOnReconnect: false`
  (UT-ACSHEET-QUERY-001). Test plan BS-15.
- **Live finding, 27 Oct 2026: `UpsertMultiple` answers HTTP 501 Not Implemented.**
  - **What happened.** The user ran the app locally (`pac code run`) against VSBCloud_Dev. Phase 1
    was refused: "HTTP 501: The server returned an HTTP error with code 501", request
    `df79b7a3-8fde-451e-be69-57bd42611576`. Nothing was written.
  - **Not yet proven.** Whether the 501 comes from Dataverse (the table not supporting the bulk
    messages) or from the Power Apps host route for collection-bound actions.
  - **Fix.** A 501 on the first chunk now falls back to one `PATCH <set>(<id>)` per planned
    target. The SDK sends no `If-Match`, so each PATCH is a per-row upsert, and the stable retry
    ids and phase-0 check stay valid. A session flag then skips `UpsertMultiple`. Any other
    refusal still fails (UT-ACSHEET-BULK-024…026).
  - **Diagnostics.** The screen's technical line now carries Dataverse's own reason, status and
    request id (`rootCauseDetail`, UT-ERR-ROOT-001/002), and the full error chain goes to the
    console.
  - **Open.** The sdkmessagefilter check in the test plan tells which side refuses. If only the
    host refuses, re-test a deployed build.
  - **Probable root cause (later on 27 Oct, §11.2).** The `environment_<id>` entry in
    `power.config.json` that §5 had removed by hand. It is now kept. Not yet confirmed live.
- **Performance wave (27 Oct 2026, §11).** The bulk path now sends `CreateMultiple` (new rows) and
  `UpdateMultiple` (existing rows) instead of `UpsertMultiple`, and the four operations no longer
  run strictly one after another. This **supersedes** the transport of §2 and §5 and the strict
  phase order of §2 and §3; those sections keep their original text, marked where it no longer
  holds. Uncommitted; no new `verify` result is recorded here (a review was running).
- **Round-trip and prepare pass (27 Oct 2026, §11.12).** Deletes start at t = 0, a first attempt
  skips the upsert verify, the Save's client prepare lost its quadratic scans, `diffRows` pairs
  rows by identity (bug **CA-11**), and unchanged contracts get no write. It found a validation gap
  that needs a product decision (bug **CA-12**). Uncommitted; no `verify` result is recorded here.
- **Live DEV test.** Not run (the user is to run it). Plan:
  `ProjectDocs/app-docs/13-ADDCOST-BULK-SAVE-TEST-PLAN.md`.

### 1. What changed

- **The planner.** `features/cost/add-costs-from-table/savePlan.ts` `buildSavePlan` is pure. It
  reduces a Save to one in-memory `SaveBuildPlan` (`data/bulkTypes.ts`).
- **The orchestrator.** `data/addCostSheetBulk.ts` `executeSavePlan` runs the plan.
- **The executor.** `data/bulkWrites.ts` sends the requests.
- **Ids.** New contracts and costs get client-generated GUIDs (`crypto.randomUUID`), so a cost
  binds to a new contract in the same plan. Since the second wave the same id is reused on a
  retry (§3a).
- **Binds.** The owning-BU bind is sent on new rows only (CONVENTIONS rule 4).
- **No-ops.** Unchanged cells are skipped.
- **The cascade does the contract deletes' children.** A deleted contract's cost rows and comments
  are **not** deleted explicitly. Contract → cost and contract → comment are both Cascade
  (`customizations.xml`; `ProjectDocs/Capex Cost Screen/11-DATAVERSE-TABLES.md` §3). The legacy
  path loaded and deleted the comments, then the cost rows, then the contract.
- **`rules.ts`.** `contractUpserts` and `costWrites` use Map indexes instead of `find`, with
  identical behaviour (UT-ACSAVE-018).
- **A rule-14 fix in the legacy path.** `saveAddCostSheet` deleted cost and contract rows through
  the raw generated `delete()` (`addCostSheet.ts`, formerly lines 255, 327 and 329), so a refused
  delete looked like success. It now uses `deleteRecord`. Bug **CA-10**. In the second wave its
  per-contract `vsb_totalcost` update was also put through `unwrap` (rule 3); before that a refused
  total update resolved like success.

### 2. The four phases

> **Superseded in part (performance wave, §11.3–§11.4).** The phase numbers still name the four
> operations in messages and in `SavePlanError.phase`, but the operations no longer run one after
> another: phase 0's two reads run in parallel, then contract deletes, contracts, the costs of
> existing contracts and cost deletes run concurrently (stage A), and the costs of new contracts
> follow as soon as the contract step succeeds (stage B). The upserts go out as `CreateMultiple` /
> `UpdateMultiple`, not `UpsertMultiple`. The list below is the first-wave design.

0. **Verify (no write).** One existence read per table before anything is sent (§3b).
1. `UpsertMultiple` on `vsb_capexprojectcontracts`: new contracts, field changes, and each touched
   contract's final `vsb_totalcost`.
2. `UpsertMultiple` on `vsb_capexcosts`.
3. Per-record deletes of cost rows whose contract survives, bounded in parallel, through
   `deleteRecord`.
4. Per-record deletes of contracts, through `deleteRecord`.

**Batching.**
- Chunks of 500 rows (Microsoft guidance is 100–1,000), sent sequentially.
- Each chunk is all-or-nothing on a standard table. **The four phases together are not
  transactional** (KNOWN-RISKS, "No Dataverse changeset").
- Duplicate keys are rejected before anything is sent.
- Deletes attempt every id and report the failed ids. A refusal never resolves as success (rule 14).

**Request counts.**
- **Now:** a typical save is (verify reads) + 1 + 1 + (cost-only deletes) + (contract deletes). The
  request count `executeSavePlan` returns carries a `verify` entry: one per chunk of 40 ids per table.
- **Legacy:** one request per changed contract, one per changed month cell and one per total, plus a
  comment load, the comment deletes, and one delete per cost row of every deleted contract.

### 3. Totals and reconciliation

> **Superseded in part (performance wave, §11.4).** Reconciliation now starts only after EVERY
> operation has settled, and it runs whenever something of operations 1–3 landed (or may have)
> while something of them failed or was skipped. An existing contract whose own row did not land
> is always rewritten with its actual sum. The trigger list below is the first-wave rule.

- **Final state.** Totals are computed from the final state (existing rows, then upserts, minus
  deletes), so they agree with the deletions.
- **On failure.** Reconciliation runs if phase 2 or 3 fails, or if phase 1 fails after committing
  at least one chunk. `executeSavePlan` re-reads the touched contracts' costs and rewrites only the
  totals that differ. It then throws `SavePlanError` with `reconciled: true/false` and
  `committedBefore` (did anything reach Dataverse before the failure).
- **Phase 1 with no commit counts.** It also runs when a phase-1 error reports neither
  `rowsCommitted` nor `chunksCommitted`, treated as "may have committed". Only the EXISTING
  contracts are reconciled then: an upsert of a new contract's id that never landed would create
  a bare contract. The new ones are listed in `unverifiedContractIds`, and the error reports
  `reconciled: false` whenever that list is not empty.
- **`BulkValidationError`** (the executor's own check, before any send) adds no inconsistency of
  its own, so it never leads to a false "totals may be stale". In phase 1 it skips reconciliation;
  in phase 2 or 3 it still reconciles when phase 1 committed.
- **Phase 4.** A phase-4 failure needs no reconciliation.

### 3a. Stable ids on a retry (second wave)

- **The key.** The planner calls `newId(identityKey)`, never bare:
  `contractIdentityKey(subaccountId, name)` for a contract, and
  `costIdentityKey(contractRef, year, month)` for a cost. `contractRef` is the new contract's
  identity key, not its issued id.
- **The cache.** `Screen.tsx` keeps an `idCache` (a `useRef` Map) and passes it into the save.
  It is cleared after a successful save, and by an effect on `sheetQuery.data` (a fresh sheet
  load). It is **not** cleared on failure.
- **The effect.** A retry re-sends the same ids, so `UpsertMultiple` updates what the failed
  attempt created instead of creating a duplicate. *Since §11:* phase 0 also checks the NEW ids,
  and a "new" target that already exists is sent as an update (without the owning-BU bind), so
  `CreateMultiple` never receives an id that exists.
- **`pendingIds`.** The cache also goes to the planner as `pendingIds`. A cost id a failed attempt
  may have created, whose cell is now blank (or whose row was reverted), goes to
  `plan.costDeletesIfExist`. It is deleted only if phase 0 finds it.
- **Caveat.** A NEW contract created by a failed attempt and then removed from the sheet before
  the retry is not cleaned up. The retry's sheet no longer names it, so nothing plans its delete,
  and it stays as an orphan contract.

### 3b. Phase 0, the pre-write existence check (second wave)

- **The read.** Before any write, one id read per table (`existingIds` in `addCostSheet.ts`):
  `$select` is the primary key only, ids are filtered on the server through `idIn` in chunks of
  40, and there is no `statecode` filter. It checks the existing (`isNew: false`) contract and
  cost targets and the delete ids.
- **An upsert target is gone.** The save throws `RowsGoneError` and writes nothing. The user is
  told how many contracts and cost rows were deleted by someone else, and to reload.
- **A delete id is gone.** It is dropped: the goal is already reached. `costDeletesIfExist` keeps
  only the ids that exist and joins phase 3.
- **A failed verify read** propagates as it is; nothing was sent.
- **Residual risks:**
  - a row deleted between the verify and the write can still be re-created; only `If-Match`
    would close that;
  - inactive rows count as existing.

### 3c. Failure messages (second wave)

- **Where the words live.** `rules.ts`: `ADDCOST_SAVE_MSG` and `saveFailureText`. The text is NEW,
  with no canvas equivalent. Every message starts with the canvas `ADDCOST_MSG.saveFailed`,
  verbatim.
- **Classification.** `toSaveFailure` in `addCostSheet.ts` maps:
  - `SheetConflictError` to `conflict`;
  - `RowsGoneError` to `gone`;
  - `SavePlanError` to `phase`, carrying `reconciled` and `committedBefore`;
  - anything else to `other`.
- **A phase failure** says "The save stopped at step N of 4 (…)". "Press Save again" follows only
  when something committed AND the totals were reconciled. With unreconciled totals the reload
  hint replaces it.
- **Sheet conflicts.** `SheetConflictError.detail` is a readable sentence built from row data, for
  example `"My Cost" under account "Turbine" has more than one row for 2026.` Its `message` keeps
  the technical reason with ids, for the log.
- **Leftover (open UX question).** `Screen.tsx` still shows the raw technical `save.error.message`
  in a second alert under the mapped text.

### 4. The rollback flag

`BULK_SAVE = true` in `data/addCostSheet.ts`. Setting it to `false` restores the legacy per-row path
at once. Treat it as a live product decision, like `CANVAS_PARITY_DELETION` (CONVENTIONS rule 15),
which is unchanged.

### 5. How the action is reached (`pa` CLI)

> **Superseded in part (performance wave, §11.2–§11.3).** The Save no longer calls
> `UpsertMultiple`; it calls `CreateMultiple` and `UpdateMultiple`, added the same way. The
> `environment_39a902ba` entry this section says was removed is now **kept** (the probable cause of
> the 501), and `check:power` accepts it: **84 registered, 0 problems**. The text below is the
> first-wave record.

- **The call.** `UpsertMultiple` is the native Dataverse bound action
  `POST /api/data/v9.2/{entityset}/Microsoft.Dynamics.CRM.UpsertMultiple`, called through
  `src/generated/services/UpsertMultipleService.ts`. There is no plugin and no custom API; the
  product owner chose this explicitly.
- **How it was generated.** With the **npm Power Apps CLI** (`npx @microsoft/power-apps-cli`
  1.2.0): `pa app add dataverse-api --api-name UpsertMultiple`. `pac` 2.13.1 cannot add Dataverse
  actions. Microsoft docs:
  https://learn.microsoft.com/en-us/power-apps/developer/code-apps/how-to/add-dataverse-action-function
- **What the command wrote.**
  - It regenerated `.power/schemas/appschemas/dataSourcesInfo.ts`. All 81 tables were kept,
    re-sorted alphabetically, and `upsertmultiple` was added.
  - It added `.power/schemas/dataverse/UpsertMultiple.Schema.json`.
  - It added `src/generated/models/UpsertMultipleModel.ts` and `services/UpsertMultipleService.ts`,
    and updated `src/generated/index.ts`.
- **Footgun.** It also added a bogus binding-table entry to `power.config.json`
  (`"environment_39a902ba": { "entitySetName": "Environment", ... }`), because `UpsertMultiple`
  is bound to the abstract `crmbaseentity`. That entry failed `check:power` and was removed by
  hand. `check:power` now reports **82 registered, 0 problems** (was 81). Recorded in CONVENTIONS
  rule 9. **Superseded (§11.2):** removing the entry was wrong. It is kept, the gate accepts it,
  and CONVENTIONS / APP-README rule 9 now say so.
- **SDK.** `@microsoft/power-apps` 1.3.1 (installed) runs it through
  `executeAsync({ dataverseRequest: { action: 'customapi', ... } })`, resolving
  `dataSourcesInfo.upsertmultiple.apis.UpsertMultiple`. 1.4.0 and 1.5.0 exist and use the same
  mechanism.

### 6. The D36 §1 exception

D36 §1 ("No bulk Dataverse services … Revisit only with a Custom API (D6)") is lifted for **this one
screen**. The admin screens are unchanged, and so is CONVENTIONS rule 17's admin write-path
exception.

### 7. Divergences (marked in code)

- **Write order and request count differ** from the canvas and from the legacy path. The final rows
  and columns are the same, verified by a 400-seed equivalence property test (UT-ACSAVE-019).
- **Stale totals fixed.** Legacy recomputed totals only for contracts named by `contractUpserts`.
  Where a group's rows pointed at different contracts, one contract's total went stale. The plan
  recomputes every touched surviving contract (UT-ACSAVE-006, 019). A code-app defect in the legacy
  path: bug **CA-9**.
- **Ambiguous sheets now throw before writing.** That is a duplicate (contract, year, month) write,
  or two groups resolving to the same sub-account and name. Legacy sent racing writes or created
  duplicate cost rows.
- **Total-only targets.** A contract whose columns are unchanged gets a total-only upsert target.

### 8. Open risks

- **Upsert resurrection (mitigated in the second wave).** If another user deleted a contract or a
  cost row after the sheet loaded, upserting its id re-created it, without the owning BU and
  without its parent binds (a cost row with no contract, a contract with no project). The R-12
  class (KNOWN-RISKS). Phase 0 (§3b) now refuses the save before any write. Residual: a delete
  between the verify and the write, and inactive rows counting as existing.
- **Retry duplication (fixed in the second wave).** Each attempt used to issue fresh GUIDs, so
  pressing Save again after a failure that had already created rows created them a second time.
  Fixed by the stable ids of §3a. Residual: the orphan-contract caveat in §3a.
- **Raw error under the message.** `Screen.tsx` still shows `save.error.message` below the mapped
  text (§3c). An open UX question.
- **The `identify()` form is not confirmed.** `identify()` in `bulkWrites.ts` sends the primary key
  in the body. Whether Dataverse matches an existing row by that, or needs
  `"@odata.id": "<set>(<id>)"`, must be confirmed in the live DEV test. Since §11 this applies to
  `UpdateMultiple` (match) and `CreateMultiple` (the client id becomes the new row's id).
- **Performance-wave risks (§11.8):** lock contention, throttling and timing-dependent failure
  details from the concurrent operations.
- **The cascade is confirmed only from the solution export.** It must be confirmed live.
- **The `pa` CLI is in preview.**
- **`pac` and `pa` coexist.** `pac code add-data-source` skips `dataverseOperation` schemas, per
  Microsoft docs.
- **Unchanged:** `deleteComment` in `data/comments.ts` still uses the raw `delete()` (consolidated
  gap CG-051, `ProjectDocs/Capex Cost Screen/15-GAP-ANALYSIS.md`).

### 9. Tests

Four new test files, plus additions to two existing ones.
- `savePlan.test.ts` (new), UT-ACSAVE-001…031. Includes a benchmark (10,000 stored costs, 800
  changed rows, built in about 18 ms) and the 400-seed equivalence test. Second wave: 020…031
  (identity keys, stable ids, `pendingIds`, readable conflict details, no BU bind on a total-only
  target).
- `bulkWrites.test.ts` (new), UT-BULK-001…047, with gaps. Second wave: 040…047
  (`BulkValidationError` before any send).
- `addCostSheetBulk.test.ts` (new), UT-ACBULK-001…030. Second wave: 018…030 (phase 0, and
  `committedBefore` / reconcile after a `BulkValidationError`).
- `addCostSheet.bulk.test.ts` (new), UT-ACSHEET-BULK-001…023, end to end with a mocked SDK. Second
  wave: 015…023 (retry with the same ids, the phase-0 query shape, `toSaveFailure`, the
  conflict detail, the legacy total update through `unwrap`).
- `rules.test.ts`, UT-ADDCOST-SAVEMSG-001…008 (every failure message).
- `addCostSheet.test.ts`, UT-ACSHEET-LEGACY-001…003 (the legacy path's refused deletes, CA-10).
- Later on 27 Oct: UT-ACSHEET-BULK-024…026 (the 501 fallback), UT-ERR-ROOT-001/002
  (`rootCauseDetail`), UT-ACSHEET-QUERY-001 (no focus/reconnect refetch). Performance wave: see
  §11.7. Round-trip and prepare pass: see §11.12.

Manual and automated test plan: `ProjectDocs/app-docs/13-ADDCOST-BULK-SAVE-TEST-PLAN.md`.

### 10. What the product owner is being asked

1. Approve bulk save for Add Cost from Table (`BULK_SAVE = true`).
2. Keep the stale-totals fix (CA-9), or restore the legacy totals.
3. Keep "ambiguous sheets throw before writing".
4. Accept the residual upsert-resurrection risk now that phase 0 checks the ids before any write
   (§3b), or ask for `If-Match` concurrency.
5. Accept the orphan-contract caveat of the retry ids (§3a).
6. Decide whether the raw technical error should still be shown under the failure message (§3c).
7. Approve the new failure-message wording (§3c); it has no canvas equivalent.
8. Approve the concurrent operation order and the `CreateMultiple` / `UpdateMultiple` transport
   of §11, and its new risks (§11.8).
9. Decide whether to remove the now-unused `UpsertMultiple` artifacts (§11.3). The user's call.
10. Approve the round-trip changes of §11.12: deletes at t = 0 with a 404 counted as already gone,
    and no upsert verify on a first attempt.
11. Decide CA-12: restore the canvas duplicate-contract check, which refuses two same-named rows
    under one sub-account in one year, or keep the current check as a recorded divergence (§11.12).

### 11. Performance wave (27 Oct 2026)

Uncommitted. Recorded from the code (`data/addCostSheet.ts`, `addCostSheetBulk.ts`,
`bulkWrites.ts`, `scripts/check-power-sources.mjs`, `features/cost/costing/useCostBook.ts`,
`features/cost/add-costs-from-table/Screen.tsx`). **Nothing here has been measured live after the
change yet.**

#### 11.1 Measured before the change

Console timings from the user's local run against VSBCloud_Dev:

| Save | Total | Requests | Steps |
|---|---|---|---|
| 1 | 9,522 ms | 70 | plan 2 ms; verify 256 + 267 ms, one after the other; upsert contracts 998 ms (including the refused 501); upsert costs 4,282 ms; deletes 3,970 ms |
| 2 | 4,102 ms | 40 | — |

What the numbers show:
- the phases ran strictly one after another;
- the per-row writes are throughput-bound: the host runs far fewer than 16 requests at once;
- Save also waited for a full reload of the sheet before navigating away.

#### 11.2 Probable root cause of the 501

- `pa app add dataverse-api` adds an `environment_<id>` entry (entity set `"Environment"`) to
  `power.config.json` for bound operations. §5 records that it was removed by hand on 27 Oct
  because `check:power` flagged it. `UpsertMultiple` then answered 501.
- The entry (`environment_39a902ba`) is now **kept**. `scripts/check-power-sources.mjs` skips a
  data source whose key starts with `environment_` and whose entity set is `"Environment"`: it is
  not a table and has no schema, but the host routes the operation through it.
- `check:power` reports **84 registered, 0 problems**: the 81 tables plus `upsertmultiple`,
  `createmultiple` and `updatemultiple` in `dataSourcesInfo.ts`.
- CONVENTIONS and APP-README rule 9 corrected (they said to remove the entry).
- **Not yet confirmed live.**

#### 11.3 Transport: `CreateMultiple` + `UpdateMultiple`, no `UpsertMultiple`

- **Why.** Microsoft's bulk guidance: Upsert carries a performance penalty, so use Create or
  Update when you know whether the row exists. The planner knows, per row (`UpsertTarget.isNew`).
- **How.** `upsertRowsByAction` in `addCostSheet.ts` (the orchestrator's `upsert`) validates ALL
  the rows first (`toUpsertTargets`: duplicate id, empty id, reserved key), then splits them in
  input order into creates (`isNew`) and updates, and sends the two groups **in parallel**: one
  `CreateMultiple` / `UpdateMultiple` request per 500 rows each, through the generated
  `CreateMultipleService` / `UpdateMultipleService`. Both were added with
  `pa app add dataverse-api`. The reconcile write uses the same adapter (all updates).
- **501 fallback, per action.** A 501 on the FIRST chunk of an action (nothing written, each chunk
  is all-or-nothing) makes that action's rows go out as one `PATCH <set>(<id>)` each. The SDK sends
  no `If-Match`, so each PATCH is an upsert. The refused request counts as a request. The fallback
  is remembered per action in `sessionStorage` (`vsb.addCostSheet.createMultiple501`,
  `vsb.addCostSheet.updateMultiple501`) and in memory; one action's 501 leaves the other on its bulk
  path. The retired `vsb.addCostSheet.upsertMultiple501` key is only ever removed (by the test
  reset).
- **Errors.** Any other refusal, or a 501 after a chunk landed, propagates. Both groups are awaited
  to the end before anything is thrown. When only one group had rows, its own error is rethrown
  unchanged (so `BulkWriteError.rowsCommitted` keeps its prefix meaning). When both had rows, a
  plain `DataError` with **no** commit counts is thrown, its cause the first failure (create before
  update) and its status that failure's innermost Dataverse status.
- **Concurrency.** The per-row fallback and the deletes both run 16 at once
  (`ROW_WRITE_CONCURRENCY = DELETE_CONCURRENCY = 16`; Dataverse allows 52 per user).
- **Unused now; removing them is the user's call:** `src/generated/services/UpsertMultipleService.ts`,
  `src/generated/models/UpsertMultipleModel.ts`, the `upsertmultiple` entry in
  `.power/schemas/appschemas/dataSourcesInfo.ts` (and its `UpsertMultiple.Schema.json`). Note that
  `power.config.json` has **no** per-action entry: the one `environment_39a902ba` entry serves all
  three actions and must stay.

#### 11.4 The orchestrator (`addCostSheetBulk.ts` `executeSavePlan`)

> **Superseded in part (§11.12).** The deletes now start at t = 0 beside phase 0, and a first
> attempt skips the upsert verify, so (1) and (2a) start at t = 0 too.

- **Phase 0.** The contract and cost existence reads run in parallel. They now check the NEW ids as
  well. A missing stored target still throws `RowsGoneError` before any write. A "new" target that
  already exists (left by an earlier failed attempt, §3a) is sent as `isNew: false` without the
  owning-BU bind; its other fields, parent binds included, are re-sent unchanged.
- **Stage A, concurrently:** (4) contract deletes (started first: the cascade makes them the
  slowest), (1) contracts, (2a) costs of contracts that already exist, (3) cost deletes. They may
  overlap because (2a) binds only to existing contracts, (3) holds only cost rows of surviving
  contracts, the planner never writes a doomed contract's cells, and (2) and (3) never name the same
  cost id.
- **Stage B:** (2b) costs of the plan's new contracts, started as soon as (1) succeeds, provided no
  stage-A operation has failed by then; otherwise it is `skipped`. It overlaps the rest of stage A.
- **On failure:** wait for every operation to settle (no reconcile while a write is in flight),
  then reconcile if needed, then throw `SavePlanError`.
  - `phase` / the message name the **lowest** failed phase; `failures` lists every failed
    operation, lowest phase first.
  - `committedBefore` means "may have landed": an operation succeeded, or a failing one reports
    committed rows, or reports no counts at all.
  - Reconcile runs when something of (1)–(3) landed or may have, and something of them failed or
    was skipped. Contracts whose (1) row landed are rewritten only when the actual sum differs.
    **Changed:** an EXISTING contract whose own row did not land (or may not have) is always
    rewritten with its actual sum (`force`). A NEW contract with unknown outcome is never written
    (`unverifiedContractIds`).
- **Result.** `executeSavePlan` returns `timings` (ms per step: verify, each operation, reconcile,
  total) beside `requests` and `stats`.

#### 11.5 The post-save reload

`useSaveAddCostSheet`'s `onSuccess` calls the invalidation without returning its promise, so Save
no longer waits for refetches (UT-ACSHEET-QUERY-002). The `add-cost-sheet` query is invalidated
with `refetchType: "none"`; the other keys (cost book, CAPEX totals, DevCo contracts and costs) are
invalidated as before. The screen refetches the sheet itself only when it stays open (the
past-cost notice).

#### 11.6 Logging and screen

> **Log format superseded by D59 (29 Oct 2026, proposed).** Every line quoted in §11 keeps its
> prefix and field order, but now shows exact ms with thousands separators (brackets too), "1
> request" in the singular, steps in start order, and the two cost stages named "upsert costs
> (existing contracts)" / "(new contracts)". Collapsed groups follow each line. The gate peak
> and request stats now cover this save only.

- **One `console.info` per save:** total ms, request count, and per-step timings with request
  counts and the path of each upsert group (`bulk`, `per-row after 501`, `per-row since an earlier
  501`). A failed save logs its elapsed time and steps too.
- **Screen.** The technical line joins the error message and `rootCauseDetail(save.error)` (the
  Dataverse reason) with " Dataverse: "; `save.reset()` runs at the start of a save so an earlier
  attempt's technical line never sits under a newer outcome; a `Set` replaced an `includes` inside a
  filter.

#### 11.7 Tests

- `addCostSheetBulk.test.ts`: UT-ACBULK-031…038 (parallel verify reads, stage-A start order,
  stage B timing, settle-then-reconcile, lowest phase and `committedBefore`, the retried "new"
  target as an update, a contract-delete failure skipping stage B, timings).
- `addCostSheet.bulk.test.ts`: UT-ACSHEET-BULK-024…034 (024–026 rewritten for the per-action
  fallback; 027–034 new: action split, parallel groups, per-action 501 flags, one-group and
  mixed failures, the save log). 003 and 008 updated for the parallel order.
- `useAddCostSheet.test.ts`: UT-ACSHEET-QUERY-001/002.
- `errors.rootCause.test.ts`: UT-ERR-ROOT-001/002.

#### 11.8 New risks

- **Lock contention.** Contract updates (1) and cost writes (2a) on the same contracts now run at
  the same time. No plugin or flow exists on these tables today, so nothing server-side rolls a
  cost write up into the contract; a future one could deadlock or serialise.
- **Throttling.** Contract deletes cascade server-side while the other operations run, so a large
  delete set adds load in parallel; service-protection limits could answer 429.
- **Failure details vary with timing.** Whether stage B runs, and so which operations appear in
  `failures`, depends on whether a stage-A failure arrived before (1) succeeded.

#### 11.9 Expected timings (inferred, not measured)

> **Superseded (§11.12).** The round-trip pass changed the expected timings; this is the
> performance-wave estimate.

- **If the bulk actions work:** about 4–5 round trips at any size, roughly 1.5–2.5 s.
- **If they still answer 501:** about 2.5 s for 40 requests and about 5 s for 70.

#### 11.10 Local testing

Restart the local host so it reads `power.config.json`, with
`npx @microsoft/power-apps-cli app run` (Microsoft's pointer for Dataverse operations) instead of
`pac code run`. Clear the tab's 501 flags first: a new tab, or remove
`vsb.addCostSheet.createMultiple501` and `vsb.addCostSheet.updateMultiple501` from
`sessionStorage`. Test plan BS-30 records the console line.

#### 11.11 Review follow-ups (27 Oct 2026)

An adversarial review followed the performance wave.

**What it ran.**
- `npm run verify`: 154 files, 4,152 tests. 4,151 passed. The one failure, UT-ADGATE-915, is a
  timing failure in the same file as the known UT-ADGATE-910 flake; it passed 33/33 alone.
- `npm run build`, run separately: OK.
- Mutation checks: 8 of 8 killed.

**What was fixed afterwards.**
- **F1, duplicate rows on a stale snapshot.** Because Save no longer waits for the reload, a second
  Save could be planned against the pre-save snapshot. That happens after a save that stays on the
  screen, or on re-entry while stale cached data is showing. Fresh ids would then create cells and
  contracts a second time. Save is now disabled while `sheetQuery.isFetching` (`Screen.tsx`).
- **F2, a wasted read.** Phase 0 read back every new id, including ids minted for this save, which
  cannot exist. The new optional `SavePlanDeps.mayExist` checks only ids that were in the retry
  cache before planning (UT-ACBULK-039).
- **F3, too many requests in flight.** Up to five concurrent operations, each with a pool of 16,
  could put about 100 requests in flight, past Dataverse's 52-per-user limit, and writes are not
  retried on 429. Every write of a save (bulk calls, per-row upserts, deletes) now passes one shared
  gate of 16 (`createGate` in `data/concurrency.ts`, UT-CONC-011/012).

**Still open.**
- **F4, refused attempts.** Up to 4 refused 501 requests on a first save, because two operations
  start both actions before either flag is set. A stale 501 flag also keeps a tab on the per-row
  path, so the timing test must use a fresh tab.
- **F5, imprecise messages.** When nothing landed, the messages can still say "may not match" or
  "were saved". This is safe, but imprecise.
- **F6, an SDK assumption.** The per-row create fallback relies on the SDK sending no `If-Match`.
  Re-check this when upgrading `@microsoft/power-apps`.
- **F7, a test gap.** No wiring test proves the retry flip against a `CreateMultiple` fake that
  refuses existing ids.

**Waiver: byte-identical generated files.** `src/generated/models/CreateMultipleModel.ts`,
`UpdateMultipleModel.ts` and `UpsertMultipleModel.ts` are identical 7-line `pa` stubs
(`export {}`). They are generated, so they cannot be made different by hand. The "no
byte-identical file in `src/`" push check (CONVENTIONS, "Before pushing to DEV" step 4) is waived
for `src/generated/` models of Dataverse operations. knip lists the three model files and
`UpsertMultipleService.ts` as unused.

#### 11.12 Round-trip and prepare pass (27 Oct 2026)

Uncommitted. Recorded from the code (`data/addCostSheetBulk.ts`, `data/addCostSheet.ts`,
`data/concurrency.ts`, and `savePlan.ts`, `rules.ts`, `spreadsheet/adapter.ts`,
`spreadsheet/SpreadSheet.tsx` and `Screen.tsx` under `features/cost/add-costs-from-table/`). No
`verify` result is recorded here (a review was running). **Nothing here has been measured live.**
This pass **supersedes** the stage order of §11.4 and the expected timings of §11.9.

**G1 · The orchestrator graph (`executeSavePlan`).**
- **At t = 0, never waiting for anything:** (4) contract deletes (started first, because the
  cascade makes them the slowest), (3) cost deletes, and phase 0, the verify. Deletes no longer
  wait for the verify: the deleter treats a 404 as "already gone" (G2), so an id someone else
  deleted first is harmless.
- **The upsert verify is skipped on a first attempt.** `verifyUpserts` (a new optional
  `SavePlanDeps` field, default `true`) is `false` only when `skipUpsertVerify` in
  `addCostSheet.ts` holds: the retry id cache was empty before planning, **and** neither per-row
  501 flag (`vsb.addCostSheet.createMultiple501`, `vsb.addCostSheet.updateMultiple501`) is set.
  Then there is no read of the upsert targets, and (1) contracts and (2a) the costs of existing
  contracts start at t = 0 as well (UT-ACBULK-040, 041, 046).
  - **Why it is safe.** `UpdateMultiple` refuses a row that does not exist instead of re-creating
    it, and every id of a first attempt was minted for this save, so none can already exist for
    `CreateMultiple` to collide with.
  - **A gone update target** is then an ordinary failure of its phase, followed by the reconcile,
    not a `RowsGoneError` (UT-ACBULK-042).
  - On a retry, or with either 501 flag set, the verify runs and (1) and (2a) wait for it, as
    before (UT-ACBULK-043; UT-ACSHEET-BULK-037, 038).
- **`costDeletesIfExist` stays gated on the verify.** Its ids are always read, and (3') deletes the
  ones that exist once the read answers (UT-ACBULK-044, 045). They come from the retry cache, so a
  first attempt has none and makes no read at all.
- **(2b), the costs of the plan's new contracts,** still starts as soon as (1) succeeds, provided
  no operation has failed by then.
- **`RowsGoneError` now waits for in-flight work and reconciles.** The deletes started alongside
  the verify are awaited to the end. When cost deletes landed, the totals they feed are reconciled
  (the gone contracts are never written). The error carries `committedBefore`, `reconciled`,
  `reconcileError` and `failures` (UT-ACBULK-049).
- **A failed verify read after deletes landed becomes a `SavePlanError`.** It is reported on the
  phases it stopped (1 and/or 2, or 3 for `costDeletesIfExist`), with the read's error as `cause`,
  after the reconcile (UT-ACBULK-047, 048). A failed read with nothing landed still propagates as
  it is.
- **Critical path.** On a first attempt with both bulk actions working, about **2 round trips**:
  (1) contracts (with (2a) beside it), then (2b) the costs of new contracts. Without new contracts,
  about 1. The per-row delete waves overlap from t = 0: every write shares the gate of 16, so N
  deletes take about N / 16 waves beside the upserts. A retry adds the verify read in front of the
  upserts.

**G2 · Wiring (`data/addCostSheet.ts` `saveAddCostSheetBulk`).**
- **A delete answering 404 counts as already gone** (`deleteOrAlreadyGone`), and is counted for the
  log. Any other refusal still rejects (rule 14) (UT-ACSHEET-BULK-035, 036).
- **The mid-save `UpdateMultiple` 501 guard.** When the verify was skipped and `UpdateMultiple`
  answers 501 on its first chunk, the per-row fallback (`upsertEachRow`) reads the update ids back
  first, one read per 40 ids, counted as requests. If any is missing, none of the group is sent: a
  `BulkWriteError` with 0 committed, its cause a `RecordGoneError`, reported through `SavePlanError`
  (UT-ACSHEET-BULK-039). A per-row PATCH is an upsert, so without the check it would re-create a
  row deleted since the sheet loaded. Create rows are not checked: their ids were minted for this
  save.
- **Metrics in the log line.** Both the success and the failure line end with, for example,
  `gate peak 9/16, req avg 380 ms max 1200 ms, verify skipped, 2 already gone`: the gate's peak
  in-flight count, the average and maximum time a request held a gate slot (queueing excluded),
  whether the upsert verify ran, and how many deletes found their row already gone
  (UT-ACSHEET-BULK-040). Since D59 the numbers carry separators (`req avg 380 ms max 1,200 ms`)
  and count this save's writes only; `, shared gate peak N/16` follows when other work wrote at
  the same time.
- **`createGate` `peak()` / `reset()`** (`data/concurrency.ts`). Measurement only; scheduling is
  unchanged. `saveGate.reset()` runs at the start of every save (UT-CONC-013, 014).

**G3 · Client prepare.**
- **`prepareSheetSave`** (`spreadsheet/adapter.ts`) holds the steps that used to be inline in
  `Screen.tsx` `doSave`, in the same order: the identity round-trip check, the alignment of the
  originals, `diffRows`, the contract-deletion plan (canvas parity or the past-cost guard), and the
  orphan clean-up. It is pure; the clock is injected (UT-ADDCOST-065, 066).
- **Quadratic scans removed.** `find` / `filter` per row became indexes built once in
  `buildInitialSheet`, `sheetRowsToGrid`, `outputRowsToSheetRows`, `alignOriginalRowIds`,
  `planContractDeletions`, three of the validations, and the identity lookups (`IdentityIndex`,
  which builds no identity string for a row with a contract). `gridToJson` copies only the three
  cells it rewrites. Each is checked against the replaced implementation, kept verbatim as an
  oracle, over seeded hostile sheets (UT-ADDCOST-062…064, 067…069, 072, 073), and by read counts
  (UT-ADDPERF-002, 003).
- **Timings on the 15,000-row bench, as measured by the pass:**

  | Step | Before | After |
  |---|---|---|
  | Save prepare | 15–60 ms | about 4 ms |
  | `planContractDeletions`, all contracts removed | 94–420 ms | 0.8 ms |
  | `outputRowsToSheetRows` | 38–190 ms | 4–5 ms |
  | `buildInitialSheet` | 117 ms | 8 ms |

  Two reruns of `prepare.bench.test.ts` by the docs pass on 27 Oct, on a busy machine, gave
  `prepareSheetSave` 12–20 ms, `outputRowsToSheetRows` 7–15 ms, `buildInitialSheet` 8–11 ms and
  `planContractDeletions` 1.4–3.5 ms (the bench's own edit, not "all contracts removed"; that case
  is not in the file). Wall-clock numbers vary; the read counts are the guard.
- **The mount re-decoration is gone.** `SpreadSheetComp` used to decorate the seeded grid a second
  time on mount. That handed react-spreadsheet a new `data` reference (a full table rebuild) and
  fired `onDataChange` again, and the screen answers each one with a full read-back
  (`gridToJson` + `outputRowsToSheetRows`). Now `onDataChange` fires once on mount, and a genuinely
  new grid still re-hydrates (UT-ADDCOST-070, 071).
- **The prepare log line.** One `console.info` per Save click:
  `Add Cost from Table prepare: <ms> ms (round-trip check …, align …, diff …, deletions …, orphans …; last edit's grid read-back …, validation …; <n> rows)`.
  Since D59 each timing carries its unit (`4.2 ms`), and a collapsed "Prepare (client side)" group follows.
- **Two edge-case behaviour notes** (from the code and UT-ADDCOST-072; output unchanged for every
  sheet the app produces):
  - **Undefined cells.** `gridToJson` no longer copies the cells after the first three, but reads
    them through `value || ""`, as the copy did. An undefined value or a missing cell (a ragged row)
    still reads as `""`, and the grid is no longer mutated.
  - **Non-string descriptions.** `sheetRowsToGrid` now calls `description.trim()` on every row
    while grouping; the old filter called it only on rows of a sub-account in the list. A row whose
    description is not a string would now throw instead of being skipped. `SheetRow.description`
    is typed `string`, and every producer gives one.

**H1 · `diffRows` paired rows by `rowId` (bug CA-11, fixed, uncommitted).** Contract rows share one
`Row_ID` per sub-account, so almost every row counted as changed: 14,416 of 14,650 on the bench,
against 3,487 truly changed. It now pairs by identity, with an ambiguity fallback (an identity two
rows share reports every row carrying it). Final data was never wrong, because the planner
compares with the stored costs; the defect inflated the contract writes.

**A validation gap found by H1 (bug CA-12, open, needs a product decision).**
`validateDuplicateContracts` flags only groups with more than one distinct `rowId`, so two NEW
same-named rows under one sub-account in the same year pass validation (UT-ADDCOST-077). The
canvas refuses them: its `CostCountRows > 1` check counts rows sharing the name, year, `row_ID`,
number and description (`tmr__CheckChanges_Add_Costs_To_Dataverse.OnTimerEnd`,
`Add Costs from Table.pa.yaml` line 30). The planner's `SheetConflictError` still stops the save
when the two rows write the same month. Rows whose months do not overlap are merged into one new
contract (from reading the code; untested).

**H2 · Skipping unchanged contracts.**
- **`vsb_totalcost` is now read** with the sheet's contracts (`ExistingContract.totalCost`, `null`
  when unknown).
- **No target when nothing changes.** An existing contract whose columns are unchanged
  (`fields: null`) and whose stored total equals the planned total (`recomputeContractTotal`,
  rounded) gets no contract target, but stays in `plan.totals`. The stored value is compared
  exactly, so a stored 100.4 against a planned 100 is written. An unknown stored total is always
  written. A new contract is always created (UT-ACSAVE-032…039).
- **The reconcile compares, it does not force.** A contract in `plan.totals` with no target is
  compared and rewritten only when the actual sum differs; it is no longer force-written after a
  partial failure (UT-ACBULK-050).
- **With H1,** an unedited Save sends no contract write at all (test plan BS-31).
- **Side effect.** A skipped contract that someone else deletes mid-save, under which the save only
  creates cost rows, ends as a reconcile error rather than "gone". It has no upsert target, so the
  verify never reads it; the cost creates fail on the missing parent, and the reconcile's
  `UpdateMultiple` is refused.

**Tests** (ranges checked against the test files):
- `data/addCostSheetBulk.test.ts`: UT-ACBULK-040…050.
- `data/addCostSheet.bulk.test.ts`: UT-ACSHEET-BULK-035…040.
- `data/concurrency.test.ts`: UT-CONC-013, 014.
- `features/cost/add-costs-from-table/`: UT-ADDCOST-062…083 (`spreadsheet/adapter.test.ts` 062–066,
  072, 073, 079–083; `rules.test.ts` 067–069, 074–078; `spreadsheet/SpreadSheet.test.tsx`, new,
  070, 071), UT-ADDPERF-001…003 (`prepare.bench.test.ts`, new), UT-ACSAVE-032…039
  (`savePlan.test.ts`).

**Expected timings (inferred, not measured live).**
- With both bulk actions working: about 1.0–1.3 s for a 40-request save, and about 2–2.5 s for 70.
- Deletes stay one request per row: the only bulk delete, `DeleteMultiple`, is for elastic tables
  only. They now bound the critical path.
- The live numbers come from the two console lines, `Add Cost from Table prepare: …` and
  `Add Cost from Table save: … gate peak …` (test plan BS-30).

**New risks.**
- **Lock and 429 pressure.** Deletes start at t = 0 and overlap the upserts, including the contract
  deletes' cascades. The gate of 16 caps the requests in flight.
- **404 as success** relies on the entity set being right. A delete sent to a wrong entity set would
  answer 404 for every id and be counted as "already gone". The two sets are the constants
  `CAPEX_CONTRACTS` and `CAPEX_COSTS`, both resolved through `dataverseNames.ts`.
- **Error classes vary with timing.** Whether a save that finds a row gone ends as `RowsGoneError`
  or as `SavePlanError` depends on whether the verify ran; and which operations appear in
  `failures` depends on what had settled when a failure arrived (§11.8).

#### 11.13 Review fixes after the round-trip pass (27 Oct 2026)

Two adversarial reviews, E3 and then E4, found defects that this round-trip pass introduced or
exposed. The fixes are uncommitted.

- **F-A, high: a retry after a partly-landed save could lose an edit.** The screen keeps its
  pre-save snapshot, so a value set back to its snapshot value diffed as unchanged and was never
  written.
  - **Fix.** The screen keeps the row identities each failed attempt sent (`sentInFailedAttempts`,
    the same lifecycle as `idCache`). The next save re-sends exactly those rows plus the new diff,
    with `refreshBeforePlan: true`. `saveAddCostSheetBulk` then re-reads those contracts (through
    the shared `loadContracts`) and their costs, in parallel, before planning. This costs one read
    round trip, on retries only.
  - **First version replaced.** It re-sent every row on the sheet (E4 finding **M1**). That made
    `contractUpserts` rewrite contracts the user never touched to Individual / Absolute Values /
    "edited from PCF".
  - **Tests:** UT-ADDCOST-100…108 and UT-ACSHEET-BULK-041…043.
- **F-B, medium: "Nothing was saved" after deletes had landed.** The gone message now carries
  `committedBefore`. When it is set, the text is: "…deleted by someone else after this sheet was
  loaded. Some of your changes were already saved: reload the screen before saving again." That
  sentence is new text with no canvas equivalent. A `SavePlanError` caused by a `RecordGoneError`
  also maps to gone (UT-ACSHEET-BULK-044/045, UT-ADDCOST-SAVEMSG-009…011).
- **F-C: a 404 delete is now read back once** (one request per 40 ids). A row that still exists
  fails the phase (UT-ACSHEET-BULK-046/047). A normal save is unchanged.
- **F1: the `isFetching` Save guard now has tests** (`saveButtonDisabled`, UT-ADDCOST-102/103).
- **CA-12: fixed, at canvas parity** (`01-BUGS-FOUND.md`).
- **Hygiene:** unused exports and stale `UpsertMultiple` comments removed. The stray 0-byte
  `ProjectCosts-CodeApp/addCostSheet.bulk.test.ts` was deleted.

**E4's run.** 157 files and 4,229 tests, all green once 8 worker-start failures and the
UT-ADGATE-910 flake were re-run alone. Build OK. 9 of 9 mutations killed. The M1 fix itself was
then mutation-checked: UT-ADDCOST-107 goes red when it is undone.

**Accepted or open, low severity.**
- **L1.** The refresh fires all of its contract and cost chunks at once. That only matters above
  about 1,000 contracts in a category.
- **L2.** "Some of your changes were already saved" can overstate the case when every delete
  answered 404 and was confirmed gone.
- **F4–F7 from §11.11.**
- **Duplicate test ids.** UT-ADDCOST-033/034/036/037 are duplicated between `addCostSheet.test.ts`
  and `adapter.test.ts`; that predates this work.

#### 11.14 Parallel bulk chunks and background contract deletes (27 Oct 2026)

**Status: PROPOSED, not product-approved, uncommitted.** Option A was chosen in conversation
("proceed") on the agent's recommendation. Not measured live yet.

**Why.** A live DEV save on 27 Oct showed:

```
save 5,202 ms, 3 requests
  CreateMultiple contracts   1,016 ms
  CreateMultiple costs       3,283 ms   (after the contracts)
  contract DELETE            5,198 ms   (from t = 0)
gate peak 2/16
```

- **Bulk works.** `CreateMultiple` was accepted, which confirms the root cause of the 501 (§11.2):
  the `environment_*` entry had been removed.
- **Where the time goes.** All of it is server time. One request's rows are processed one after
  another, and deleting one contract cascades its costs and comments, which took 5.2 s.

**What changed.**

1. **Parallel chunks** (`bulkWrites.ts` `parallel`; `BULK_PARALLEL_CHUNKS = 4` in
   `addCostSheet.ts`).
   - **Splitting.** A phase of 50 rows or more is split into up to 4 chunks, sent at once. Each
     chunk holds 25–500 rows; under 50 rows it stays one request.
   - **This is Microsoft's guidance:** send bulk messages in parallel. Every chunk passes the shared
     gate of 16.
   - **Failures.**
     - **Every chunk fails:** `BulkWriteError` with 0 committed, so the 501 fallback still works.
     - **Some chunks fail:** `BulkPartialWriteError`, which carries no prefix counts. Totals are
       reconciled cautiously.
   - **Tests:** UT-BULK-050…067 and UT-ACSHEET-BULK-048 and 051.
2. **Background contract deletes, option A** (`deferContractDeletes` in `executeSavePlan`;
   `DEFER_CONTRACT_DELETES = true` in `addCostSheet.ts`).
   - **When Save returns early.** When every write succeeds, the verify found nothing gone and no
     reconcile is needed, the save returns without waiting for contract deletes. They finish in the
     background.
   - **Every other path waits and behaves exactly as before.** That covers any failure, a
     `RowsGoneError`, a failed verify and a skipped stage B.
   - **Why a background delete is safe.** It affects no total: a deleted contract is never in
     `plan.totals`.
   - **After the background deletes finish,** the hook (`useSaveAddCostSheet`) invalidates the
     CAPEX queries again. On a failure it raises a toast through `useNotify`; `AppToaster` lives in
     `Providers.tsx`, so the toast shows after navigation too. The text is new, with no canvas
     equivalent (rule 7): "Removing <n> contract(s) did not finish. Open Add Costs from Table again
     and remove them once more."
   - **Tests:** UT-ACBULK-051…058, UT-ACSHEET-BULK-049, 050 and 052, and UT-ACSHEET-QUERY-003…005.
3. **Contract deletes get their own gate** (`CONTRACT_DELETE_LIMIT = 4`, outside the write gate),
   which fixes E5 finding 4.
   - **The problem.** Inside the shared gate of 16, sixteen slow cascades would hold every slot. That
     stalls the upserts, cancels the deferral, and leaks into the next save's statistics.
   - **Peak in flight** is now 16 + 4, under the limit of 52 per user.
   - **Test:** UT-ACSHEET-BULK-052. With the change undone, the test fails and two others time out.

**DIVERGENCE (rule 8).** The canvas, and the code app until now, did not finish the Save until every
delete had finished. With `DEFER_CONTRACT_DELETES`, a removed contract can still appear for about
5 seconds:
- on the CAPEX screen, until the second invalidation;
- in Add Costs from Table, if it is reopened within that window.

`DEFER_CONTRACT_DELETES = false` restores the waiting behaviour.

**Open, from the E5 review.**
- **Resurrection window, low–medium (finding 5).** In the delete window, saving that contract from
  the CAPEX Edit Cost panel is a PATCH without `If-Match`, so it would re-create the contract as a
  bare row once the delete commits. That needs the user to edit, within seconds, a contract they just
  removed.
  - Option: delay the CAPEX invalidation until the background settles.
  - Option: filter out the ids still pending deletion.
  - This is a product decision.
- **Misleading "deleted by someone else" (finding 6).** A sheet reopened during the window can show
  the contract. Editing it fails as "deleted by someone else", which is safe but confusing.
- **Mixed 501 answers (finding 9).** A mix of 501 and success, which is not expected per route,
  gives a partial error, not the fallback.
- **The E5 review run.** 157 files and 4,262 tests: 4,261 passed, and the known UT-ADGATE-910 flake
  passed 33/33 alone. Build OK. Survivors c2 and c3 are now killed (UT-ACBULK-057 and 058).

**Expected (inferred, not yet measured).** The measured save takes about 2.0–2.8 s. That is about
2× the 5.2 s run and about 3.5–4.5× the original 9.5 s. A cost-only save on existing contracts takes
about 0.5–1.5 s. The floor is about 1 s per bulk request through the Power Apps host, so a 10× gain
on completion time is not possible. Only a fully background save would reach it, and that is not
built.

#### 11.15 Cost deletes: their own gate, and run in the background (27 Oct 2026)

**Status: PROPOSED, not product-approved, uncommitted.**

**Why.** A live DEV save on 27 Oct took 7,303 ms for 23 requests:

```
delete costs              16 req    4,180 ms
upsert contracts                    4,729 ms
upsert costs  (stage A)             5,871 ms
upsert costs  (stage B, 4 req)      2,553 ms
gate peak 16/16, req avg 2,971 ms
```

The 16 per-row deletes of cleared cells shared the write gate and took every slot at t = 0. Every
upsert queued about 4 s behind them, and the combined load slowed each request to about 3 s.

**What changed.**

1. **Cost deletes get their own gate** (`COST_DELETE_LIMIT = 4`, `costDeleteGate`), as contract
   deletes already do (§11.14). Writes keep the 16-slot `saveGate`, so peak in flight is
   16 + 4 + 4, under Dataverse's 52. The gate peak and the request statistics now measure writes
   only. Tests: UT-ACSHEET-BULK-053.
2. **Cost-only deletes run in the background, option A extended** (`deferCostDeletes` in
   `executeSavePlan`; `DEFER_COST_DELETES = true` in `addCostSheet.ts`). This covers both
   `costDeletes` and the retry-only `costDeletesIfExist`.
   - **When Save returns early.** All of these must hold:
     - every write succeeded;
     - the verify found nothing gone;
     - no reconcile is needed;
     - no cost delete had failed by then (`costDeleteFailureSeen`).
   - **Every other path waits, exactly as before.**
   - **Totals are affected.** Unlike a contract delete, a cost delete changes a total: phase 1 has
     already written totals that assume the deletes landed. If a background cost delete fails, a
     background reconcile runs over every surviving contract in `plan.totals`. It compares the
     totals and writes back only those that differ.
   - **One merged background promise** for cost and contract deletes. Its outcome type is
     `BackgroundOutcome`, which carries `costDeleteError`, `contractDeleteError`, `reconciled` and
     `reconcileError`.
   - **Tests:** UT-ACBULK-059…068, UT-ACSHEET-BULK-054…058 and UT-ACSHEET-QUERY-006…008.
3. **Toasts** (new text, no canvas equivalent; rule 7). Both failing gives two toasts, the cost one
   first.
   - A cost-delete failure that was reconciled: "Some cleared cells could not be removed. Totals
     were corrected; open Add Costs from Table again and clear them once more."
   - Not reconciled: "Some cleared cells could not be removed. Open Add Costs from Table again and
     clear them once more. Contract totals may not match: reload the CAPEX screen."
   - A contract-delete failure keeps the §11.14 text.
4. **Log.** The save line shows `delete costs deferred`. The background line is `Add Cost from Table
   background deletes: costs N req, contracts M req, T ms[, failed][, totals reconciled|totals NOT
   reconciled]`. Since D59, `; error: <message>` follows a failure, and a collapsed group lists each
   batch (timing, requests, 404 read-backs) and the background reconcile's read and write.

**DIVERGENCE (rule 8).** For a few seconds after Save, a cleared cell can still exist on the CAPEX
screen while its contract's stored total already excludes it. If a background delete fails, the
cell stays until the user clears it again; the totals are reconciled in the background, and the
user is told. `DEFER_COST_DELETES = false` restores the waiting behaviour.

**Checks.** The affected suites (40 files, 887 tests) are green; `SpreadSheet.test.tsx` was re-run
alone after a worker-start failure. Typecheck and lint are clean. All 7 mutations were killed (Q1 4,
Q2 3). Neither a full `verify` nor an adversarial review has run since this change; both are owed
before any commit.

**Expected (inferred).** The measured 7.3 s save should return in about 2–3 s. The background
should settle at about 5–6 s, mostly the contract cascades.

**Further reduction, needs product sign-off.** Write a cleared cell as `vsb_cost = null` inside the
cost `UpdateMultiple`, instead of a per-row delete. That removes every cost-delete request; in this
save, 16 of the 23. It is a DIVERGENCE: the canvas deletes the row, and empty cost rows would then
remain in Dataverse, Fabric and reports.

#### 11.16 Deferred deletes start after the writes (27 Oct 2026)

**Status: PROPOSED, uncommitted.**

**Why.** A live DEV save on 27 Oct showed the writes slowing down while the deletes ran:

```
save 13,421 ms, 8 requests
  upsert contracts                       10,751 ms
  upsert costs (stage A)                 11,319 ms
  upsert costs (stage B, 4 req)           2,652 ms
gate peak 5/16, req avg 6,080 ms, max 11,319 ms
background deletes: costs 1 req, contracts 2 req, 16,542 ms
```

Nothing was queued (peak 5 of 16), yet each bulk request took 6–11 s, against 1–3 s in the run
before. The deferred deletes still started at t = 0, so the two contract cascades ran alongside the
writes on the same tables. The likely cause is server-side lock contention. That is inferred and
is confirmed or refuted by the per-request durations below.

**What changed.**
- **Late start for deferred delete groups.** A deferred group (`deferContractDeletes` /
  `deferCostDeletes`) is now sent only after verify, (1), (2a) and (2b) have all settled, contract
  deletes first. With the flags off, deletes still start at t = 0.
- **Every path keeps its semantics.** On a success, the deletes run in the background. On a failure
  or a reconcile path, the save waits for them, then reconciles. There is never a reconcile while a
  write or delete is in flight.
- **Side effect.** A deferred delete can no longer fail fast and skip stage B (E5-1). A refused
  cleared-cell delete under the default flag is now always a background failure.
- **Per-request server durations in the save line.** For example:
  `upsert contracts (create 1 req bulk [980 ms], update 1 req bulk [10.7 s])`. Time spent queueing
  is excluded, so one slow request among fast ones points at contention.
- **Tests:** UT-ACBULK-069…073 and UT-ACSHEET-BULK-059…062. The tests that pinned deletes at t = 0
  under the flags were updated (ACBULK-051, 057, 059 and 065; ACSHEET-BULK-008, 011, 013 and 035).
  Mutations M1–M4 were all killed.

**Expected (inferred).** About 3–5 s for that save, down from 13.4 s, if the requests return to
1–3 s each. The background then settles about 5–8 s after the click.

**Measured live after this change (27 Oct 2026).** Both saves had the deferred deletes.

| Save | Total | Requests | Contracts | Costs, existing contracts | Costs, new contracts | Gate peak |
|---|---|---|---|---|---|---|
| 96 rows | 1,916 ms | 5 | create 1.4 s, update 1.2 s | create 1.9 s, update 1.2 s | 556 ms | 4/16 |
| 60 rows | 1,607 ms | 3 | update 865 ms | create 1.6 s, update 1.3 s | none | 3/16 |

With the cascades no longer alongside the writes, each bulk request is back to 0.6–1.9 s, against
6–11 s before. That confirms the lock-contention diagnosis. Against the 9.5 s baseline this is
about 5–6×. Neither paste included the `background deletes …` line; see §11.17.

#### 11.17 Review leftovers closed (27 Oct 2026, after the DEV push)

- **The missing background-deletes log line: no code bug found.** `saveAddCostSheetBulk` attaches
  the log itself, before it returns, so the line does not depend on the screen or the hook.
  Navigation stays inside the app, and nothing clears the console. The line arrives 5–20 s after
  the save line, under the CAPEX screen's logs. It goes missing only if a delete request never
  answers, or if the tab is closed first (UT-ACSHEET-BULK-066/067).
  - **Defensive addition.** When the deferred deletes begin, a new line is written:
    `Add Cost from Table background deletes started: <costs|contracts> N row(s) at T ms, delete gate
    B/4 busy`. The next live log shows whether they started, and whether they queued behind a
    request that never answered. The text is for logs only and has no canvas equivalent. Since
    D59 it reads `… costs 3 rows at 1,903 ms, …` (`1 row` in the singular).
- **L2 / F5: `committedBefore` is now exact.**
  - **Delete side.** The deleter reports `removed` (rows it deleted itself, excluding confirmed
    404s), and `BulkDeleteError.removedCount` was added. `committedBefore` uses the new
    `committedSomething`, so a batch where every row was already gone no longer says "Some of your
    changes were already saved". The reconcile still uses the conservative `mayHaveLanded`.
  - **Upsert side.** When both upsert groups fail with 0 committed, the adapter throws
    `BulkWriteError(0, 0, 0)` around the `DataError`; before, it threw the bare `DataError`.
  - **Tests:** UT-ACBULK-074…076 and UT-ACSHEET-BULK-063…065.
- **F7: the retry wiring test now exists.** A `CreateMultiple` fake refuses ids that already exist,
  with a 412 duplicate key. On the retry, the landed contract id goes only to `UpdateMultiple`,
  without the owning-BU bind (UT-ACSHEET-BULK-068).
- **Comments.**
  - "Saves never overlap" is corrected: an earlier save's background work can still run.
  - The parallel chunk count is stated accurately: up to 4 chunks at 2,000 rows or fewer, and
    `ceil(n/500)` chunks above that.
- **Mutation checks:** 9 of 9 killed.

**Why 20× is not possible here.** No bulk request through the Power Apps host has measured under
about 1 s, so a save that waits for the server cannot finish in about 0.5 s. Only a fully
background save would reach that: the screen returns at once and the result arrives as a
notification. That is not built; it is a product decision.

#### 11.18 Review E6 of §11.17, and its three findings fixed (27 Oct 2026)

**Status: uncommitted.** Review E6 found nothing that blocks a commit. It reported three
low-severity findings, all now fixed:

1. **A "nothing saved" failure could still write totals.** A delete that removed 0 rows is
   "committed nothing" for `committedBefore`, but it still counted as "may have landed" for the
   reconcile. The reconcile could therefore force a contract total, often a no-op write of the same
   value, while the message said nothing was saved.
   - **Fix:** `reconcileTotals` returns at once when no operation committed anything
     (`committedSomething`). This save changed no stored total in that case, so there is nothing to
     repair, and `committedBefore: false` stays true to Dataverse.
   - **Tests:** UT-ACBULK-077 and 078 are new. UT-ACBULK-075 and 076 were updated, because they had
     pinned the reconcile read and write that no longer happen.
   - **Mutation check:** removing the guard fails 3 tests.
2. **`backgroundDeleteStartLine` was exported but unused outside its module.** The `export` is
   dropped, and knip no longer lists it.
3. **Docstring.** The "busy" count in the start line can include this save's own cost-delete slots
   on a retry. The docstring now says so.

**Also fixed: UT-ADGATE-915, a test race on the Application Settings gates screen.** The test failed
on the committed `2c7e6aa` as well. The people picker's inline listbox stays mounted while
collapsed, so `findByRole("listbox")` resolved before the debounced search answered, and ArrowDown
+ Enter ran on an empty list. The test now waits for `aria-expanded="true"`. This is a test-only
change.

**Checks.**
- The full `npm run verify` ran all 157 files and 4,304 tests.
- 13 jsdom files had worker-start timeouts and were re-run on their own.
- The admin-gates file now passes 33/33.
- Typecheck and build are clean. Lint shows only its existing warning.

#### 11.19 The saved state shows at once on DEVEX/CAPEX (27 Oct 2026)

**Status: PROPOSED, not product-approved, uncommitted.** Bug **CA-13**.

**RCA.** After a successful Save the screen navigates to `/costs/capex?category=N` at once.
- `useSaveAddCostSheet` invalidated the CAPEX keys with the default `refetchType: "active"`. The
  CAPEX screen was unmounted, so its queries were inactive: they were marked stale and nothing was
  fetched. On mount the screen rendered the cached pre-save book and refetched it in the
  background (1–3 s).
- The deferred deletes (§11.14–§11.16) were still running when that mount refetch read, so removed
  contracts and cleared cells reappeared until the second invalidation after `background` settled
  (5–20 s live).

**What changed.**
1. **Pending-delete registry** (`src/data/pendingDeletes.ts`). When the Save resolves, the hook
   registers the deferred ids, which `saveAddCostSheetBulk` now returns as `deferredContractIds`
   and `deferredCostIds` beside the counts. They are released when `background` settles, success
   or failure, and released BEFORE the second invalidation, so a row whose delete failed shows
   again (the failure toast says why). The registry is reference-counted and lower-cases ids.
   Reads that leave pending rows out, through the pure filters `excludePendingFromBook` and
   `excludePendingFromSheet`:
   - the DEVEX/CAPEX book (`useCostBook`): a pending contract's line, and a pending cost id in a
     line's `payments`;
   - the Summary totals (`loadCapexTotals(projectId, pending)`): pending contracts are not summed
     or fetched; while a cost id is pending, the cost read also selects `vsb_capexcostid` and skips
     it;
   - the Add Cost from Table sheet (`useAddCostSheet`): a pending contract, its cost rows, and
     pending cost rows. This covers the `blockedByPastCosts` branch, which stays on the screen and
     refetches the sheet, and a sheet reopened inside the window.
   Each read takes the snapshot when it starts. That is enough because every registry change is
   followed by an invalidation, which cancels and restarts a read in flight.
2. **Optimistic patch.** `buildSavePlan` now also returns `applied` (`SavedSheetChanges` in
   `data/bulkTypes.ts`): saved contracts (id, `isNew`, final `totalCost`, the written columns in
   book terms or `null`), saved cells (id, contract, year, month, amount, `isNew`; no-op cells
   included), deleted contract ids and deleted cost ids (`costDeletes` and `costDeletesIfExist`).
   No Dataverse field bag reaches the UI. In `onSuccess`, which runs before `mutateAsync`
   resolves, the hook patches `["cost-book", projectId, category]` with
   `applySavedSheetToBook` (`features/cost/costing/savedSheetPatch.ts`):
   - deleted contracts and deleted cost rows go, deferred or not;
   - updated cells take the new amount and keep their `paid` flag;
   - new cells are added with `paid: false` (a create writes no `vsb_costpaid`), sorted by year
     and month; a stale cached payment on the same cell is replaced;
   - `totalCost` and the written columns (payer, VAT, depreciation, distribution, scheme) are
     updated;
   - a contract this Save created is added as `loadCostLines` maps the stored row: the trimmed
     name as the description, `standard: false`, the Equal/By-Cluster defaults of blank JSON
     columns, `frequency: 1`, no comments, no link.
   No cached book, nothing is written. A patch that throws is logged and does not fail the Save.
3. **Refetch now.** The CAPEX book and the totals are invalidated with `refetchType: "all"`, so
   the confirming read starts at save time. `add-cost-sheet` stays `"none"`; the period book and
   the Contracts screen's DevCo keys keep the default. The network part stays fire-and-forget
   (§11: the Save does not wait for refetches). The second invalidation after `background` stays.
4. **Legacy path.** `saveAddCostSheetLegacy` still resolves `{}`: no patch, no registry entry,
   just the refetch.

**Not patched optimistically, left to the refetch.**
- An existing contract's description and account: the book shows `vsb_description ?? vsb_name`,
  the sheet writes only `vsb_name`, and it binds the account only on a create.
- A cost update whose row is not in the cached book: its `paid` flag is unknown.
- A contract the cached book does not hold, unless this Save created it under a sub-account of
  that book.
- The Summary totals: no optimistic patch; the refetch, filtered by the registry, brings them.
- `standard: false` and `frequency: 1` on a created contract are the column defaults, not values
  the Save wrote. The refetch confirms them.

**DIVERGENCE (rule 8).** The canvas reloads its collections when it returns to the CAPEX screen
and shows what the reload returns. This app shows an optimistic saved state at once, confirmed by
a refetch that started at save time. While the deferred deletes run, the rows being deleted are
hidden from every read listed above.

**The resurrection window (§11.14, finding 5), narrowed.** Within the tab that saved, the
contracts and cleared cells being deleted are no longer on the CAPEX grid, in the Summary or in a
reopened sheet. So the user cannot open their Edit Cost panel and PATCH them back from that tab
during the window. Finding 6 (a reopened sheet showing the contract, then "deleted by someone
else") is closed the same way. Still open:
- another tab or another user whose book was loaded before the save;
- the Contracts screen's DevCo reads, which do not consult the registry (not checked whether it
  writes CAPEX contracts or cost rows);
- a PATCH without `If-Match` from any of these still re-creates the row (R-12).

**Tests.** UT-PENDDEL-001…005, 010…012, 020…022 (`src/data/pendingDeletes.test.ts`);
UT-SHEETPATCH-001…015 (`savedSheetPatch.test.ts`); UT-ACSAVE-040…044 (`savePlan.test.ts`);
UT-ACSHEET-BULK-069…072; UT-ACSHEET-QUERY-009…016; UT-BOOK-075, 076. Updated:
UT-ACSHEET-QUERY-003…008 (the CAPEX keys now carry `refetchType: "all"`), and
UT-ACSHEET-BULK-049, 058 and 068 (a result without a background is now `{ applied }`, not `{}`).
Mutation checks: 10 of 10 killed (see the checks below).

**Checks.**
- `npm run verify`: `check:power` 84 registered, 0 problems; typecheck, lint, the label and
  canvas gates passed; tests ran 159 files and 4,349 tests. 4,348 passed; only UT-ADGATE-910, the
  known flake, failed, and it passed 33/33 when its file ran alone. `npm run build` then passed
  separately, because the aborted verify skipped it.
- After that run, two exports were made module-private (`savedContractColumns`,
  `PendingDeletesRegistry`, for knip); typecheck and the affected files were re-run green.
- Lint adds no warning in the changed files. knip: 12 unused files, as before.
- Mutation checks, each killed: release after the invalidation (QUERY-013); no release on a
  failed outcome (QUERY-014, 016); the book read ignoring the registry (QUERY-013, 014, 016);
  the book's default `refetchType` (QUERY-003, 010…012, 016); no patch (QUERY-009, 012…014, 016);
  an unseen update appended (SHEETPATCH-007); a created contract outside the category added
  (SHEETPATCH-012); the totals ignoring a pending contract (BOOK-075); no deferred ids returned
  (ACSHEET-BULK-069); the sheet reload ignoring the registry (QUERY-015, 016).
- Not run: the live DEV test (`pac code run`). Owed before this is called done.

**Review of §11.19 (27 Oct 2026), four findings, all fixed (uncommitted).**
1. **MEDIUM: the retry re-read and the reconcile read bypassed the registry.** Scenario: Save 1
   clears cell C and its delete is still running; the user reopens the sheet (C hidden), types a
   value into C; Save 2 fails part-way; "Save again" (`refreshBeforePlan`) re-read C and planned an
   UPDATE of it; Save 1's delete then removed C, losing the value while the total still counted it.
   A reconcile could also sum rows about to be deleted.
   - **Fix** (`data/addCostSheet.ts`): the `refreshSnapshot` result goes through
     `excludePendingFromSheet(…, pendingDeletes.snapshot())`, so the typed value plans a CREATE.
     The reconcile read (`SavePlanDeps.loadCosts`) goes through the new pure
     `excludePendingCosts(…, pendingExcept(snapshot, own))`: it leaves out an earlier Save's pending
     rows but keeps this Save's OWN deletes. Those are still registered while its background
     reconcile runs, and a row whose own delete failed still exists and must be summed.
   - **Tests:** UT-ACSHEET-BULK-073, 074; UT-PENDDEL-030, 031.
2. **LOW: a first book load in flight was joined, not restarted.** TanStack 5's refetch cancels a
   read in flight only when the query already holds data, so a FIRST load started before the save
   landed its pre-save answer. **Fix:** `invalidate` calls `cancelQueries` on the book and the
   totals keys, synchronously, before invalidating them (on save and on release). With no data and
   no observer, the cancelled query is not refetched by the invalidation; the DEVEX/CAPEX screen's
   mount reads it fresh. **Tests:** UT-ACSHEET-CACHE-001 (`useAddCostSheet.cache.test.ts`, a real
   `QueryClient`), UT-ACSHEET-QUERY-017.
3. **LOW, test gap: `costDeletesIfExist` in `deferredCostIds` was unpinned.** **Test:**
   UT-ACSHEET-BULK-075.
4. **LOW: the patch's category check checked "a known account".** `book.accounts` is the whole
   chart. **Fix:** `applySavedSheetToBook(book, changes, category)` now admits a created contract
   only under a sub-account whose `category` is the book's (the hook passes its key's category).
   **Test:** UT-SHEETPATCH-016.

Mutation checks of the fixes, each killed: refresh ignoring the registry (BULK-073); reconcile
ignoring it (BULK-074); reconcile dropping this Save's own ids too (BULK-074); no cancel of the
book read (CACHE-001, QUERY-017; QUERY-016 also failed, as a knock-on of 017's unreleased ids);
`deferredCostIds` without `costDeletesIfExist` (BULK-075); no category check (SHEETPATCH-016).

Checks after the fixes:
- `npm run verify`: `check:power` 84 registered, 0 problems. Typecheck, lint and the label and
  canvas gates passed. The tests ran 147 files (3,944 tests), all passed. 13 jsdom files had
  worker-start timeouts and were re-run one at a time; all passed (330 tests). The exception was
  `admin-gates-approvals/Screen.test.tsx`: its first lone run had 1 failure, not captured, in the
  known-flaky file; its second lone run passed 33/33. That makes 160 files.
- `npm run build` passed separately, because the aborted verify skipped it.
- Lint adds no warning in the changed files.

## D52 · DEV push of master `2c7e6aa`; the agent's local smoke test was waived (27 Oct 2026)

This entry records a waived step, as CONVENTIONS ("Before pushing to DEV") requires. It has the
same shape as D37, D40 and D46.

**What was deployed.** Master `2c7e6aa`: the Add Cost from Table bulk Save (D51 §11–§11.16)
fast-forwarded from `RounakDev1`. The target was app `807a2fba-665c-40f3-b158-ffe822aa7da4` in
VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`), pushed with `pac code push` under the
ServiceAccount_DEV profile. This supersedes the `fceb336` build of D46.

**Checklist.**
1. **`npm ci`: passed.** The two dev servers on ports 3000 and 8080 were stopped first.
2. **`check:power`: passed,** 84 registered and 0 problems.
3. **`npm run verify`: passed** on the first run: 157 files, 4,293 tests, and the build.
4. **Hygiene: passed.** knip lists the expected 12 unused files: the 8 pre-existing ones plus the
   generated `UpsertMultipleService` and the three `*MultipleModel` stubs. The only byte-identical
   files are those three stubs, waived in D51 §11.11.
5. **Local smoke test: waived for the agent,** which cannot drive a browser.
   - **Mitigation.** Earlier the same day, the user ran the bulk Save locally against VSBCloud_Dev
     several times. The console logs showed bulk `CreateMultiple`/`UpdateMultiple` accepted, and
     saves of 1.9 s and 1.6 s.
   - **Not covered.** The other Cost, PM and Admin screens were not clicked through in this session.
6. **Environment: passed.** `pac auth list` and `pac org who` both showed VSBCloud_Dev.
7. **Push: accepted.**
   - `pac code push` returned "App pushed successfully".
   - The push rewrote `power.config.json` with line-ending changes only. The `environment_*`
     entry was intact, and the file was restored with `git checkout`.
   - The step-5 smoke test on the deployed app is left to the user.

**Open, not product-approved:** everything in D51, including the deferral switches
(`DEFER_CONTRACT_DELETES`, `DEFER_COST_DELETES`) and the CA-12 rule.

## D53 · DEV push of `RounakDev1` `94eb07d`; the agent's local smoke test was waived (27 Oct 2026)

This entry records a waived step, as CONVENTIONS ("Before pushing to DEV") requires. It has the
same shape as D52.

**What was deployed.** `RounakDev1` at `94eb07d`. That commit is **not on `master`**: the user asked
for a DEV push of the branch, not a merge, so `master` stays at `2c7e6aa`. It contains:
- the CAPEX instant refresh after an Add Cost from Table Save (CA-13, D51 §11.19);
- the review fixes (§11.17–§11.18);
- the UT-ADGATE-915 test fix.

The target was app `807a2fba-665c-40f3-b158-ffe822aa7da4` in VSBCloud_Dev
(`be41add6-6f60-ebb0-9c73-2480d6bc615d`), pushed with `pac code push` under the ServiceAccount_DEV
profile. This supersedes the `2c7e6aa` build of D52.

**Checklist.**
1. **`npm ci`: passed.** The two dev servers on ports 3000 and 8080 were stopped first.
2. **`check:power`: passed,** 84 registered and 0 problems.
3. **`npm run verify`: passed after re-runs.**
   - **Steps before the tests:** typecheck, lint (warnings only, none new), the label gate and the
     canvas gate all passed.
   - **The suite:** 149 files and 3,955 tests passed.
   - **Worker-start failures:** 11 jsdom files hit "Failed to start threads worker", which aborted
     the run. Re-run on their own from `ProjectCosts-CodeApp/`, they passed: 11 files, 402 tests.
     The total is 160 files and 4,357 tests.
   - **Build:** the aborted verify skipped it, so `npm run build` ran separately and passed.
4. **Hygiene: passed.** knip lists the expected 12 unused files and no unused dependencies.
5. **Local smoke test: waived for the agent,** which cannot drive a browser. The CAPEX refresh
   (CA-13) has unit and mutation tests but **has not been tried live**.
6. **Environment: passed.** `pac auth list` and `pac org who` both showed VSBCloud_Dev.
7. **Push: accepted.**
   - `pac code push` returned "App pushed successfully".
   - The push rewrote `power.config.json` with line-ending changes only. The `environment_*` entry
     was intact, and the file was restored with `git checkout`.
   - The step-5 smoke test on the deployed app is left to the user.

**Owed by the user: the step-5 smoke test on DEV.** Save on Add Cost from Table with an edited
cell, a cleared cell and a removed contract. Then confirm:
- the DEVEX/CAPEX screen shows all three at once;
- the removed rows do not reappear before or after the `background deletes: …` log line.

**Open, not product-approved:** everything in D51, including §11.19's optimistic display.

## D54 · The Fabric SQL assumption tables registered as code-app data sources (28 Oct 2026)

**Status: PROPOSED, uncommitted. The tables are registered; no screen reads them yet.** The user
asked for these five tables to be configured as data sources. The configuration consumes the
solution's existing environment variables and connection reference. No environment variable or
connection reference was created, changed or duplicated.

**What exists in VSBCloud_Dev**, all of it in the unmanaged solution **VSBCloud**
(`44aa38f9-6c1f-45e1-a963-5c51941fbe73`). Everything below was read with `pac org fetch`.
- **Table variables.** Each is a Data Source variable on `shared_sql`, with parameter key `table`,
  and is a child of `vsb_FabricSQLDatabase`.

  | Variable | DEV value | Data source name |
  |---|---|---|
  | `vsb_AssumptionsBanksSQL` | `[dbo].[AssumptionsBanks]` | `assumptionsbanks` |
  | `vsb_AssumptionsRevenuesSQL` | `[dbo].[AssumptionsRevenue]` | `assumptionsrevenue` |
  | `vsb_AssumptionsKfWTrancheSQL` | `[dbo].[AssumptionsKfWTranche]` | `assumptionskfwtranche` |
  | `vsb_AssumptionsDebtSQL` | `[dbo].[AssumptionsDebt]` | `assumptionsdebt` |
  | `vsb_AssumptionsBoPContracts` | `[dbo].[AssumptionsBoPContracts]` | `assumptionsbopcontracts` |

- **The chain.** `vsb_FabricSQLDatabase` (parameter key `database`, value `Lakehouse_Gold`) is a
  child of `vsb_FabricSQLServer` (parameter key `server`, the Fabric warehouse endpoint
  `boz3vyychhteznlv6ac7stdyye-tvqgjsfypsjuvljjwc7mcivubu.datawarehouse.fabric.microsoft.com`).
- **The connection reference.** `vsb_VSBCloudFabricSQL` ("VSBCloud - Fabric SQL", `shared_sql`) is
  bound to connection `9b9170f3ee4640d0af705334d497fb0e` ("SQL Server Fabric", Connected). Both
  canvas apps use this reference.
- **KfW.** The KfW definition is absent from the extracted solution on disk, which is an older
  export. In DEV it is a VSBCloud component.
- **Left alone.** A parallel `vsbdev_envVar_Fabric_SQL_*` set and the `vsb_FabricSync*SQL`
  variables were not used. The server and database variables are also listed in a
  `VSBobsoleteComponents` solution.

**What changed.**
- **Registration.** Each table was added with the npm Power Apps CLI 1.3.0 (pac 2.13.1 has no
  environment-variable support):
  `npx @microsoft/power-apps-cli@1.3.0 app add data-source --non-interactive --connector shared_sql --connection-ref vsb_VSBCloudFabricSQL --solution-id 44aa38f9-6c1f-45e1-a963-5c51941fbe73 --dataset "<server>,Lakehouse_Gold" --table "@envvar:<table variable>"`.
- **What the CLI wrote to `power.config.json`** (`connectionReferences`):
  - one entry with `xrmConnectionReferenceLogicalName: "vsb_VSBCloudFabricSQL"`;
  - `authenticationType: "oauthSP"`, as in the canvas apps;
  - the shared connection id;
  - each table's `tableNameOverride` pointing at its variable.
- **Credentials.** No credentials are stored anywhere.
- **Generated files.** The CLI wrote `src/generated/models|services/Assumptions*` and the
  `.power/` schemas. The columns match the canvas `DataSources.json` exactly. `dataSourcesInfo.ts`
  kept every Dataverse entry; `check:power` reports 89 registered, 0 problems.
- **The dataset override, added by hand.** The CLI records only the dataset resolved at add time,
  so in another environment it would still point at DEV's server. The documented code-app form
  is one String variable that holds `server,database`, but this solution has two Data Source
  variables instead. `datasetOverride.environmentVariableName` was therefore set to
  `"vsb_FabricSQLServer,vsb_FabricSQLDatabase"`, the exact value both canvas apps carry in their
  `LocalConnectionReferences`.
- **First attempt.** `--dataset "@envvar:vsb_FabricSQLDatabase"` failed: it resolves to the
  database alone, and the metadata call fails without the server. Microsoft's issue #445
  reports the same failure.

**Open.**
1. **The dataset override is not proven at runtime.** No code-app doc or sample shows the
   comma-pair, canvas-style override. Microsoft's code-apps repo (issue #445) documents a single
   combined String variable. If the player does not resolve the pair, the options are:
   - a new combined `server,database` variable, which the user ruled out for this change;
   - no dataset override, which keeps DEV's server in every environment.

   This needs a live read in DEV, then in a second environment.
2. **Resolved 28 Oct 2026 (D55): the app is now a VSBCloud component.** Before that, the code
   app was not in the VSBCloud solution. `vsb_projectapp_2f794` was not a component;
   only the three canvas apps are. A connection reference and environment-variable binding only
   travel with a solution. So until the app is pushed into VSBCloud
   (`pa app push --solution-id 44aa38f9-…`, which changes the solution), the bindings do not
   reach another environment. In each target environment, the variables' current values and the
   reference's connection must be set as well (deployment settings).
3. **No screen consumes the tables yet.** *(Update 29 Oct 2026: Milestones and Production read
   `assumptionsrevenue` (`listRevenueAssumptions`), and so does Revenues (D57). Finance still does
   not.)*
   - Finance (Debt, Banks, KfW), Revenues, Production and Milestones (Revenue) still return
     `notConnected()`.
   - Contracts still reads the Dataverse BoP copy, under provisional decision D2.
   - Wiring them is a separate change. It needs D2 confirmed and the canvas formulas ported per
     screen.
4. **Read only.** The generated services also expose `create`/`update`/`delete`, but the canvas
   execution policy allows only `get` on these tables. Consumers must only read.
5. **Access.** The connection uses `oauthSP`. Users need the connection shared with them, or the
   policy the canvas apps already rely on.
6. **Hygiene.** knip lists 22 unused files: the 12 known before, plus the 10 new generated SQL
   models and services. They stay listed until a screen reads them.

**Checks (28 Oct 2026).**
- `check:power`: 89 registered, 0 problems. Typecheck, lint, the label gate and the canvas gate
  all passed.
- **Tests:** the full run passed 147 files and 3,946 tests. 13 jsdom files hit worker-start
  failures; run on their own they passed 411 tests, so 160 files in all.
- **Build:** `npm run build` passed.
- **Variables:** `pa app list-environment-variables` lists all seven variables of the chain.

## D55 · DEV push of `RounakDev1` `644b486`, and the code app added to the VSBCloud solution (28 Oct 2026)

**What was done.**
- **Deployed.** `RounakDev1` at `644b486` (the D54 SQL sources) went to app
  `807a2fba-665c-40f3-b158-ffe822aa7da4` in VSBCloud_Dev. This supersedes the `30061f1` build.
- **Pushed with the npm CLI.** The push used `npx @microsoft/power-apps-cli@1.3.0 app push
  --non-interactive`, not `pac code push`. The build now has connector sources with connection
  references, and Microsoft advises pushing those with the npm CLI. This CLI takes the
  environment from `power.config.json`, and it did not rewrite that file.
- **Added to the solution.** At the user's request the app was added to the unmanaged solution
  **VSBCloud** (`44aa38f9-6c1f-45e1-a963-5c51941fbe73`) with `pac solution add-solution-component
  --solutionUniqueName VSBCloud --component 807a2fba-665c-40f3-b158-ffe822aa7da4
  --componentType 300`.
  - It was not done with `pa app push --solution-id`, because that path does not guarantee that
    the existing app record is kept.
  - The user required the name and the app id to stay unchanged.
- **Read back.** Afterwards `canvasapp` still shows `vsb_projectapp_2f794`, "Project App",
  `807a2fba-…`, and VSBCloud lists it as a Canvas App component next to the three canvas apps.

**Checklist.**
1. **`npm ci`:** passed.
2. **`check:power`:** passed, 89 registered, 0 problems.
3. **`npm run verify`:** passed on the first run, 160 files and 4,357 tests, build OK.
4. **knip:** 22 unused files, as expected: 12 known plus the 10 SQL ones (D54).
5. **Local smoke test:** waived for the agent, which cannot drive a browser.
6. **Environment:** `pac org who` showed VSBCloud_Dev.
7. **Push:** accepted. The step-5 test and the D54 runtime check are owed by the user.

**Effect.** The connection reference and the environment-variable bindings now travel with
VSBCloud. In a target environment, the variables' current values and the connection for
`vsb_VSBCloudFabricSQL` must still be set when the solution is imported.

## D56 · CAPEX Add/Edit Cost panel: bulk Save and parallel Delete (29 Oct 2026)

**Status: PROPOSED, uncommitted, on the local branch `feature/OptimizeEditCostSave` only.** Not
deployed. Not product-approved. The live timings are owed (§6).

### 1. What changed

The DEVEX/CAPEX panel's Save (`saveCostLine`, `data/capexWrites.ts`) and Delete
(`deleteCostLine`) used one awaited request per row. They now use the Add Cost from Table approach
(D51): Dataverse `CreateMultiple` / `UpdateMultiple` for the month rows, and concurrent requests
where the rows do not depend on each other.
- **Planner** (pure): `features/cost/capex-costs/savePlan.ts` `planPanelCostWrites`. It wraps
  `capexWriteSet`, which stays the one home of the canvas zero rule.
- **Sender:** the shared `data/bulkSend.ts`, moved out of `data/addCostSheet.ts` unchanged. Both
  saves therefore share the per-action 501 fallback, its `sessionStorage` flags, the 16-request
  write gate and the 4-slot cost-delete gate.
- **Switches** (`data/capexWrites.ts`): `PANEL_BULK_SAVE` (`false` restores the per-row path,
  `saveCostLineLegacy` / `deleteCostLineLegacy`, unchanged) and `SKIP_UNCHANGED_COSTS` (§3).
  Treat both like `BULK_SAVE`: live product decisions.
- **DEV-only override for measuring:** `sessionStorage.setItem("vsb.capexPanel.legacySave", "1")`
  in the console of a `pac code run` session sends the next saves per row. It is not read in a
  deployed build.
- **No UI change.** The Screen passes one more argument, `storedPayments`.
- **No change to what is stored:** the same columns, binds, owning business unit on every create
  (rule 4), the Linked Cluster `null` clear on update, and the average payment as text. The contract
  payload is now one function (`contractPayload`) that both paths call.

### 2. The request order — `DIVERGENCE`

| Case | Per-row path (canvas order) | Bulk path |
|---|---|---|
| New contract, n months | create contract, then n creates | create contract, then 1 `CreateMultiple` |
| Edit, n months | update contract, then n updates | contract update ∥ 1 `UpdateMultiple` (∥ 1 `CreateMultiple` for new months) |
| Shrink by k months | … then k deletes, one at a time | after all writes have settled: k deletes, 4 at a time |
| Relink reset, N paid, C payment-date comments | update contract, N paid updates, 1 read, C deletes, then the months | update contract **first**; then the month `UpdateMultiple`, which carries the paid resets, ∥ 1 read, then C deletes, 4 at a time |
| Delete contract | comments, then cost rows, then contract, one at a time | the same three phases, each phase's deletes 4 at a time |

The canvas order (contract `Patch` `CapexScreenCode.txt:953`, month `Patch` `:1120`, `Remove`
`:1166`; relink `OnConfirm` `:19906-19925`) is kept where a row depends on another:
- a new contract's months wait for the contract, because each binds `vsb_Contract`;
- the deletes run last and only after every write succeeded, so a failed save leaves extra rows
  rather than missing money. They are awaited, not deferred as in D51 §11.15, so the schedule never
  shows a delete Dataverse did not apply;
- the payment-date comments go before any month delete;
- in a Delete, each phase must fully succeed before the next starts.

**Failure.** Every concurrent step is awaited to the end, then the error of the first failed step
in canvas order (contract, months, comments) is thrown. It reaches the existing error banner
unchanged. After a failure the hook now refetches the book too (it did so only on success), so the
grid and the next panel's stored months show what Dataverse holds.

**One new partial state.**
- **Plain edit.** A refused contract update can leave the months written under the contract's old
  `vsb_totalcost` and `vsb_averagepayment` (UT-CAPEXBULK-015). The per-row path stops before any
  month.
- **Relink save.** The contract goes first, so a refused contract update resets no paid flag and
  deletes no comment (UT-CAPEXBULK-013). That is the review's finding 1.
- **The reverse case** (contract written, months refused) was already possible on the per-row
  path.

### 3. Unchanged months are not written — `DIVERGENCE`

With `SKIP_UNCHANGED_COSTS`, an existing month whose stored amount (the book row the panel opened
with) already equals the new amount gets no write. A month that the relink reset must clear is
always written.
- **Canvas:** the individual branch patches every non-blank month. The equal branch rewrites no
  month at all unless the schedule changed (D38 §6 L-6).
- **Same rows stored, while the cached book matches Dataverse.** UT-CAPEXBULK-009 checks 300
  seeded saves, but its fake always agrees with the cache, so it cannot see the risk below.
- **A 0 is never skipped.** The book reads a stored null `vsb_cost` as 0 (`costBook.ts`), and the
  canvas zero rule must still update such a row to 0 (UT-CAPEXSAVE-014, UT-CAPEXBULK-019).
- **Risk.** If another user changed a month after the panel opened, a skipped month keeps their
  value, where the per-row path overwrote it with ours. On an equal-distribution contract the
  contract total is still written from our numbers, so the total can then disagree with the
  months. That is narrower than R-12's last-writer-wins, but not the same. `SKIP_UNCHANGED_COSTS =
  false` removes it.

### 4. A month deleted by someone else — `DIVERGENCE`

`UpdateMultiple` refuses its whole request when a target row no longer exists: that request
writes nothing, and the save fails with "Does Not Exist" in the banner. The per-row PATCH, which
has no `If-Match`, silently re-created the row (R-12 resurrection). The refusal is the safer
behaviour, but it is new. After the 501 fallback the per-row PATCH, and with it the resurrection,
comes back for that action. UT-CAPEXBULK-011 pins both halves.

### 5. The refetch after Save — unchanged

`useCapexWrites().saveLine` still awaits the five invalidations before the spinner goes. The
canvas also lowers its spinner only after
`Select(btn_Capex_Cost_Reload_PCF_After_Mutation_Code)`. Making it fire-and-forget would need a
book patch like D51 §11.19, or the pre-save grid would flash. The second console line measures
the wait, so the decision can rest on a number.

### 6. Measuring (owed by the user, on DEV through `pac code run`)

Each save prints two lines:

```
CAPEX panel save (bulk): 1,234 ms, 3 requests; contract update 1 req 410 ms; costs 1 req 980 ms (update 1 req bulk [980 ms]); cost deletes 0 req 0 ms
CAPEX panel save busy: 2,034 ms (writes 1,234 ms, refetch 800 ms)
```

Since D59 (proposed), the save line lists its steps in start order, shows exact ms with
separators throughout, and ends with this save's `gate peak … req avg … max …`. A failed step's
requests are counted, and `; error: …` follows a failure. Collapsed groups follow the line, and a
Delete also prints `CAPEX panel delete busy: …`. The example above shows the earlier format,
which also counted a plain 12-month edit as 3 requests where the code sends 2 (see D59).

A Delete prints `CAPEX panel delete (…)`. Run each case twice, per row (override set) and bulk
(override removed): a new contract with 12 months; an edit of 12 months; a shrink that removes 6;
a relink reset with paid months and payment-date comments. Results: _not yet measured_.

### 7. Open risks

- **Lock contention** between the contract update and its month writes, which now run together.
  D51 §11.16 measured parallel contract and cost bulk writes at 0.6–1.9 s each without contention;
  the cascades were the problem there, and here deletes still start only after the writes.
- **Small saves.** One bulk request measured 0.6–1.9 s through the host (D51 §11.16). A save of one
  or two months may not get faster. The measurements in §6 decide whether a per-row threshold is
  worth adding.
- **Shared 501 flags.** A 501 seen by either screen moves both to per-row for that action, for the
  rest of the session. That is intended: the 501 belongs to the host route, not to the screen.
- **Gates.** The panel writes pass the shared 16-request `saveGate`. Its deletes have their own
  4-slot gate, so they never queue behind Add Cost from Table's background deletes. Peak in flight
  is 28 of 52. Panel writes also counted in the request stats of the Add Cost save line (log
  only); since D59 each save counts only its own writes.
- **Not fixed here:** `deleteComment` still uses the raw generated `delete()` (CA-10, "Not fixed").
  Both paths call it, so a refused comment delete is invisible and does not stop the next phase.

### 8. Tests and review

- `features/cost/capex-costs/savePlan.test.ts`: UT-CAPEXSAVE-001…014, 020, 021. UT-CAPEXSAVE-012 is a
  400-seed equivalence with `capexWriteSet`.
- `data/capexWrites.bulk.test.ts`: UT-CAPEXBULK-001…019, 020, 030, 031, 040…043, 050, 051.
  - The fake Dataverse has upsert PATCH, an `UpdateMultiple` / `CreateMultiple` that can refuse,
    deletes that can be refused, and holds to prove concurrency and settling.
- The existing `costBook.test.ts` round-trip tests (UT-BOOK-025…059) run unchanged, through the
  bulk path. `addCostSheet.bulk.test.ts` only takes the moved names from `./bulkSend`.
- **Independent review (29 Oct).** Five findings: four fixed (relink contract first, refetch after
  a failure, never skip a 0, own delete gate), and the overclaiming comment-delete comments
  corrected. The bulkSend move was confirmed line for line.
- **Mutation check, all killed:**

  | Mutation | Killed by (UT-CAPEXBULK- unless shown) |
  |---|---|
  | M1 relink contract no longer first | 013, 014 |
  | M2 `allSettled` → `all` | 016 |
  | M3 no throw on failure | 004, 005 and others |
  | M4 reset on a new contract | 017 |
  | M5 skip a 0 | 019, UT-CAPEXSAVE-014 |
  | M6 skip a paid reset | 006, 009, UT-CAPEXSAVE-010 |
  | M7 reset a deleted row | 006, UT-CAPEXSAVE-011 |
  | M8 no owning BU on a new month | 002 |
  | M9 contract deleted after a refused cost delete | 042 |

### 9. What the product owner is being asked

1. Approve the bulk path (§2), or keep `PANEL_BULK_SAVE = false`.
2. Approve skipping unchanged months (§3).
3. Accept the refusal of a row someone else deleted (§4).
4. After the §6 numbers: keep the awaited refetch (§5), or build a book patch and stop waiting.

## D57 · PM Revenues: Fabric standard assumptions connected, and a live-canvas visual parity pass (29 Oct 2026)

**Status:** committed on branch `pm-revenue` as `0e33fe9` and `b3a3728` ("Functional Changes on
Revenue Screen"), and merged into `master` as `f8d5f47` (29 Oct 2026; no conflicts with the
Application Insights merge `2e5d706`). On the merged `master`, typecheck, lint and the 272 affected
tests passed. The user confirmed in DEV that the Fabric assumptions now fill the contract panel. Supersedes the "not connected" parts of D33 and closes
D54 open item 3 for Revenues.

### 1. Fabric SQL connected (`Assumptions Revenues SQL`)
- **Hook.** `useRevenueAssumptions(countryName)` (`features/pm/revenues/hooks.ts`) now reads
  `[dbo].[AssumptionsRevenue]`. It is read only and cached for 30 minutes under
  `qk.revenuesReference("assumptions", country)`. It returned `notConnected([])` before.
- **Loader.** `data/revenues.ts` `listRevenueAssumptionRows` calls the Milestones loader
  (`data/milestones.ts` `listRevenueAssumptions`); nothing is copied (rule 17).
  - Italy reads every `Italy*` row (`startswith(country,'Italy')`, 1.21.753). Every other country
    reads `country eq '<name>'`. The loader re-checks the slice in case the connector ignores the
    filter.
  - A blank `category` becomes `""`, as the canvas `category = …` comparisons see it.
- **Engine.** `applyRevenueEngine` and the other rules in `rules.ts` are unchanged; they now run over
  real rows. Picking a Type fills the description, currency, start date, durations, end date, price,
  p90, inflation and hedged %, and marks them standard.
- **Removed.** The panel notice and `REVENUE_SCREEN_TEXT.assumptionsNotConnected`.
- **Open.** A failed Fabric read is silent: the panel stays empty and no message shows. The user
  still has to decide whether to add an error line.

### 2. Visual parity pass
**Method.** The real `Screen.tsx` was rendered in headless Edge with fixture hooks: a scratchpad
Vite harness, not part of the repo. Each scenario was compared pixel by pixel with the live-canvas
screenshots the user supplied. Where no screenshot existed, it was checked against the YAML
(`Project Revenues Screen.pa.yaml`, `Components/cmp_PopUp_*.pa.yaml`). The live canvas wins over
the 1.21.709 YAML where they differ.

| Area | Change (canvas value) |
|---|---|
| Contract cards | Tiles `(Parent.Width-60)/4` (400 at 1717): caption 32 + box 32 in a 70 tile, gaps 20 / 20, boxes #F5F5F5. The body reserves 3 / 4 / 5 tile rows (`contractCardBodyHeight`, `CardBody_Fields_Main_6.Height`). No card left padding (ManualLayout). The cards end 16 px from the page edge (page PaddingRight 6 + card margin 10). Header rule themePrimary #006EB9 (YAML `Icon.HoverColor`; the dark rule read off the 20 Oct screenshot was wrong). Chevron glyph 20 x 10 (Classic Icon 45 x 30, padding 5/10/5/5). Title Medium 14.67 Semibold. Header hover `#E3E3E322`. Edit / Delete inset 7 px in #0078D4 (PowerCAT CommandBar). |
| Page | The heading, tabs and Add Contract stay fixed and the gallery scrolls on its own (`Height: =Parent.Height-Self.Y`). Add Contract / Add Balancing Price: a 2-px border (`BorderThickness: =2`; the 1 px was wrong), 32 high, unchanged on hover, press and focus. Selected tab #242424, no focus box. |
| Contract panel (`twoColumn`) | 760 wide (`Min(760, …)`; the 860 was wrong). Header 42. Fields 30 from each edge, 260 + 40 + 400; each section has a 10-px gutter for the hanging `*`. Field pitch 76. Boxes #F5F5F5, 32 high. Disabled Currency (now a disabled Dropdown) and End Date are white with a 1-px grey outline. Start date placeholder "Select a date...". Duration pickers 100 / 140, 20 apart. `*` is `palette.Error` #B22727, Bold, Medium, raised and hanging 10 px left, before the toggles too. "Provide Hedge Volume in" is Regular. Unselected radio #616161. Sync icons are PowerCAT `Refresh` (`ArrowClockwise`) in themePrimary / #0078D4. Footer: no divider; a disabled Save is a plain ✓ Save in #595959. |
| Balancing panel | 360 wide (was 450). Header 46. Captions RGBA(89,89,89), `*` after the caption. Pickers and price white with a 1-px RGBA(170,170,170) outline. Computed dates RGBA(237,235,233), Semibold. ONE Contract Duration caption over two pickers 20 apart (there were two captions). |
| Balancing grid | Full page width (min 1100, scrolls narrower); the header stays on one line. No line under the rows and no hover tint. Row Edit / Delete in themePrimary, ~24 px apart. |
| Dropdown lists (both panels) | Square, a 1-px grey outline, no shadow, 27-px rows, no check mark, the selected row solid themePrimary. 20 rows show (0 … 19 Years), then the list scrolls (`!important` over Fluent's inline max-height; `rowGap: 0`). |
| Field errors | `lbl_…_ErrorMessage_1`: #B22727, Semibold, `ExtraExtraSmall` 8 pt, PaddingTop 3 (was Fluent #D20532, 12 px). |
| Pop-ups | Delete contract / delete balancing / Individual Volumes: `cmp_PopUp_Confirmation`, 490 wide, header 40, title 12 pt, dark scrim, no ring on ✕. Delete is the themePrimary confirm with ✓: the live canvas ignores `IconRightButton: ="Trash"`. "Hedged Volume more than 100%": `cmp_PopUp_Information`, 450 wide, 12-pt text, ONE themePrimary OK, 90 wide. |
| Panels close | Only through ✕, Cancel or Escape. A click outside a Revenues panel no longer closes it. |

### 3. Shared components (additive, opt-in; every other screen is unchanged)
- **`ConfirmDialog`.**
  - `classicPopUp`: the PM `cmp_PopUp_Confirmation` look (490 wide, 40-high header, 12-pt title,
    ring-less ✕).
  - `variant="information"`: `cmp_PopUp_Information`, one OK button and no Cancel.
- **`FormPanel`.** `keepOpenOnOutsideClick` ignores Fluent's `backdropClick` close; Escape and ✕
  still close the panel.
- **`formPanelContext`.** `twoColumn` 860 → 760. Only the Revenues contract panel uses it.

### 4. DIVERGENCEs and decisions for the user
1. **Font.** The canvas draws Open Sans; the code app falls back to Segoe UI, so text is 4–8 %
   narrower. An app-wide Open Sans (`@fontsource/open-sans`) was tried and **reverted on request**.
   A Revenues-only version was not built. The package is still in `package.json`, unused.
2. **Card captions.** 14.67 px (the canvas Medium) was set during the font attempt. With Segoe UI,
   16 px matches the canvas width better. Decision owed.
3. **Keyboard focus.** The add buttons, tabs and panel / dialog ✕ show no focus ring (the canvas
   has none), so a keyboard user loses the focus cue. Option: a ring for keyboard focus only.
4. **Fabric read failure.** Silent (§1).
5. The D33 open questions stand: 1.21.753 vs 1.21.709 (it now affects real Italian data), the
   balancing owner, the custom-inflation flag, the price fallback, and the regeneration of
   individual volumes.

### 5. Not yet compared with the canvas
- The saving / deleting overlay (`cmp_PopUp_Loading`).
- The "Hedged Volume more than 100%" and Individual Volumes pop-ups as rendered (built from the
  component YAML). Whether the information pop-up's OK carries an icon: the YAML sets an
  `IconColor` but no icon name.
- The values the engine derives against the canvas, for an Italian, a German wind FiT and a Polish
  project.

### 6. Tests and checks
- **New.**
  - UT-REV-156: the reserved card body height.
  - UT-REV-DATA-001 / 002 (`data/revenues.assumptions.test.ts`): the Fabric `$select` / `$filter`,
    the Italy slice and the blank category.
  - UT-SETPANEL-023: `keepOpenOnOutsideClick`.
- **Updated.**
  - UT-REV-903: the notice is gone.
  - The Screen test for the Currency dropdown.
  - UT-FORMPANEL-001: `twoColumn` = 760.
- **Last run.** Typecheck, lint and the canvas-identity gate (0 findings) passed. The affected files
  passed: 258 tests (Revenues, FormPanel, ConfirmDialog, the two assumption loaders, routes). The
  full `npm run verify` (with the build) has **not** been run since these changes.

### 7. Incident (repaired)
A PowerShell rewrite of `features/pm/revenues/Screen.tsx` read the file as ANSI and wrote it back as
UTF-8, which garbled 67 non-ASCII characters (`…`, `—`, `✓`, …). The conversion was reversed
exactly: the same 535 non-ASCII characters as `0e33fe9`, no U+FFFD, and no other change.

## D58 · Cost module: no loading or saving spinners (29 Oct 2026)

> **SUPERSEDED IN PART by D60 (29 Oct 2026).** In use, removing the spinners left the screens idle
> or blank while they were busy, so every spinner in the table below is back (the write guard,
> the status wording and the other D58 changes stay). Read D60 first.

**Status: PROPOSED, uncommitted, on the local branch `feature/RemoveCostSpinners` only.** Not
deployed. Not product-approved. Brief: `feature-briefs/FEATURE-RemoveCostSpinners.md`.
(D59 is reserved by the parallel `feature/ReadableBulkSaveLogs` branch.)

### 1. What changed — `DIVERGENCE`

Every canvas Cost screen raises a `cmp_PopUp_Loading` pop-up (10 % scrim, white card, spinner
`AccessibleLabel "Waiting"`, `InformationText`) while it writes, and CAPEX also shows the inline
`spn_LoadingSpinnerCost` while it loads. The code app showed these through `LoadingOverlay`. The
Cost module now shows **no spinner and no scrim**:
- **Writes** (panel saves and the no-panel actions) show the same verbatim `InformationText` as a
  plain, non-animated `role="status"` line, the new shared `components/WriteStatus.tsx`. The panel
  or dialog still closes first (the client's "Panel closes and spinner is shown" order).
- **A second write cannot start.** The scrim used to block the grid and command bar. Each screen
  now disables only its write-starting commands while a write is pending, through a pure rule with
  tests. Read-only actions (filters, year, tabs, selection, folding) stay enabled.
- **First loads** render the screen chrome (where it exists without data) over an empty
  `aria-busy="true"` body, with the write commands disabled. The loading check comes before the
  `Cost data is unavailable` EmptyState, so a load never looks like an error, and a real error
  still shows it (rule 19).
- `LoadingOverlay` is unchanged; the PM and Admin screens still use it.

### 2. Sites removed, and the canvas control each one stood for

| # | Code site | Canvas control | Now |
|---|---|---|---|
| A1 | `App.tsx` blocking "Please wait..." | none (code-app shell) | skipped on `/costs/*` only; `/`, `/projects`, `/project/*`, `/admin/*` unchanged |
| A3 | `routes.tsx` `CostProjectGate` "Loading project…" | none | empty `cost-project-loading` placeholder; no Cost screen mounts before the session and project exist |
| A5 | `routes.tsx` Suspense "Loading screen…" | none | the Cost subtree has its own empty `cost-screen-loading` fallback; the shared one is unchanged |
| B1 | CAPEX book load, `LOADING_COST` | `spn_LoadingSpinnerCost` (`Visible: =locIsVisibleLoadingCostSpinner`) | tab strip and toolbar over empty `capex-loading` |
| B2 | CAPEX Summary totals, `LOADING_DATA` | `cmp_Costs_PopUpLoading` ("Please wait, loading data...") | empty `capex-summary-loading` |
| B3 | CAPEX save / Paid / Delete / Add Standard Contract | `cmp_Costs_PopUpLoading` (`Visible: =locIsVisiblePopUpSpinner`) | `capex-write-status`; guard `writeCommandsDisabled`, `gridActionAllowed` (`panelRules.ts`) |
| B4 | Comments load "Loading comments..." | none (code-app text) | empty `capex-comments-list`, Add Comment disabled |
| B5 | Comments save "Saving comments..." | `cmp_Costs_PopUpLoading` (`Capex Costs Screen.pa.yaml:10141`) | `capex-comments-write-status`; guard `commentWritesDisabled` (`comments.ts`) |
| B6 | PCF `renderLoading` | vendor PCF (dead: `dataset.loading` is always false) | deleted |
| B7 | PCF `renderEmptyState` spinner + "Loading data…" | vendor PCF | static "No costs to display." (**NEW text**, the canvas has none), `capex-grid-empty-state` |
| B8 | OPEX load "Loading O&M/Other OPEX…" | `LoadingSpinner: =LoadingSpinner.Data` | device / sub-account cards with no rows, commands disabled |
| B9 | OPEX save / delete / Add Standard | `cmp_OpexCosts_PopUpLoading` (`Opex Costs Screen.pa.yaml:5380`) | `opex-write-status`; guard `opexWriteCommandsDisabled` (`opexRules.ts`) |
| B10 | Land Lease load "Loading Land Lease…" | `LoadingSpinner: =LoadingSpinner.Data` | empty `aria-busy` page (its cards come from the book) |
| B11 | Land Lease save / delete / standard import | `cmp_LandLease_PopUpLoading` (`Land Lease Costs Screen.pa.yaml:6285`) | `land-lease-write-status`; guard `leaseWriteCommandsDisabled` (`landLeaseRules.ts`) |
| B12 | Contracts load "Loading contracts…" | `LoadingSpinner: =LoadingSpinner.Data` (`Contracts Screen.pa.yaml:14`) | command bar (disabled) over empty `contracts-loading` |
| B13 | Contracts save / delete | `cmp_Contracts_PopUpLoading` (`Visible: =locIsContractVisiblePopUpSpinner`, `:7733-7739`) | `contracts-write-status`; guard `writeCommandsDisabled` (`contracts/rules.ts`) |
| B14 | Add Costs from Table load "Loading the cost table…" | none | empty `add-costs-loading` |
| B15 | Add Costs from Table save "Please wait, saving costs..." | `cmp_Costs_PopUpLoading_CostDescriptionAddCostFromTable` (`Add Costs from Table.pa.yaml:388-394`) | `add-costs-write-status` in the footer; Save already guarded by `saveButtonDisabled` |

Constants `LOADING_COST` and `LOADING_DATA` (`panelRules.ts`) had no other user and are deleted.
Every other spinner text stays, because the status line shows it.

### 3. Known gaps, for the product owner

1. **Add Costs from Table locks the sheet during a save** (`sheetLocked`, `saveRetry.ts`): Add Row,
   Delete Row, Copy Table, Cancel and ✕ are disabled and the grid wrapper is `inert`, because the
   overlay used to cover them and an edit typed mid-save was silently lost when the screen closed.
   `SpreadSheetComp` has no cheap read-only mode.
2. **Navigation stays live during a write.** The scrim also covered the rail and header. Leaving a
   screen mid-write lets the write finish, but its error has no screen left to show it on, and a
   screen re-opened while that write still runs has a fresh mutation observer, so its guard reads
   open. Closing this needs a per-project "write in flight" flag and a global error toast (not built).
   *Fixed 29 Oct 2026 (uncommitted), see CA-15:* `useCostWriteInFlight` + `costWriteKey`, the NEW
   "another screen" status line, and the NEW error toast via `useWriteFailureReport`.
3. **The PCF grid's write actions are ignored, not greyed**, while a write runs (the menus still
   look enabled; the guard sits in the React callback). *Fixed 29 Oct 2026 (uncommitted), see
   CA-16.*
4. **A selection made during a write is cleared when the write ends** (Land Lease, Contracts
   delete), as the success paths always did. *Fixed 29 Oct 2026 (uncommitted), see CA-17:* only
   the selection the write started with, or one pointing at a deleted row, is cleared.
5. **CAPEX refreshes the tab the write was made on** (`useCapexWrites` records the category in
   `onMutate`), so switching tab mid-save no longer leaves the first tab stale. The status line and
   error banners also render during a tab's first load, and "Saving comments..." survives the
   Comments panel unmounting (the panel's own line is turned off on CAPEX via `writeStatus={false}`).
6. **`.pcf-spinner` CSS is left in place, unused.** `pcfCascade.test.ts` requires the vendored
   stylesheet to stay byte-identical to the vendor control's.
7. **CAPEX counts Comment and Add Cost from Table as write-starting** (they open editors), so both
   are disabled while a CAPEX write or a comments save runs.
8. **A failure still shows as the existing banner.** There is no success message, as before.

### 4. What the product owner is being asked

Approve removing the spinners (§2), the status line in place of the pop-up, and the gaps in §3.

## D59 · Readable console logs for both bulk saves (29 Oct 2026)

**Status: PROPOSED, uncommitted, on the local branch `feature/ReadableBulkSaveLogs` only.** Not
deployed. Logging only: no change to what a save writes, its order, its gates, its errors or the
UI. (D58 is taken by `feature/RemoveCostSpinners`.)

### 1. Why

The two Dataverse bulk saves (Add Cost from Table, D51; the DEVEX/CAPEX Add/Edit Cost panel, D56)
each printed one dense line per event. The lines mixed units, said "1 requests", listed steps in
completion order and named both cost stages "upsert costs". Some detail never reached the console
at all:
- the background reconcile's read and write timings;
- the deferred deletes' per-batch timings and 404 read-backs;
- the error messages on the failure lines.

A refused plan (`SheetConflictError`) logged nothing. The request statistics were module-wide, so
they could include another save's writes (D56 §7).

### 2. Decisions (accepted by the user on 29 Oct 2026)

| # | Question | Accepted |
|---|---|---|
| D1 | Format | One summary line per event (`console.info`), then collapsed groups (`console.groupCollapsed`) with `console.table`; indented plain lines when the console has neither. |
| D2 | The one-line text | Keep every prefix and the field order; fix the quirks: "1 request", thousands separators on every ms, steps in start order, the stages `upsert costs (existing contracts)` / `upsert costs (new contracts)` (log only: `PHASE_LABEL` and every error text are unchanged), a request count on the failure line, the panel's failed step counted, the panel line ending in the same gate tail. |
| D3 | Ids and names | Counts only. No ids and no contract, account or project names in readable text; GUIDs are replaced with `<id>` (`messageOf`). The raw error object is kept, but only inside a collapsed "Raw error (for support)" group. |
| D4 | Gate statistics | Per save: a `RequestMeter` passed through `upsertRowsByAction` and `gatedWrite` to `gated` (measurement only). `, shared gate peak N/16` is added when the shared gate held more. |
| D5 | Units | The one-liners use exact ms with separators (`formatMs`), brackets included. The groups use `formatRequestDuration` (`980 ms` / `1.4 s`). The prepare timings keep one decimal. One `formatMs`, next to `formatRequestDuration` in `data/bulkSend.ts`, replaces the inline copies (rule 17). |
| D6 | New events | Only the gaps:<br>- a plan-refusal line;<br>- background reconcile timings;<br>- per-batch delete timings and 404 read-backs;<br>- error text on the A3, A5 and panel failure lines;<br>- a readable book-patch failure;<br>- `CAPEX panel delete busy:`. |
| D7 | Level | `console.info` for every summary. |

### 3. Where it lives

- `data/saveLog.ts` holds the pure builders and `emitSaveLog`. The emitter never throws and also
  accepts a builder function, which it runs inside its guard. Tests: UT-SAVELOG-001…023.
- `data/bulkSend.ts` holds:
  - `formatMs`;
  - `RequestMeter` / `createRequestMeter`;
  - `gatedWrite`;
  - `UpsertGroupReport` (structured group reports through `upsertRowsByAction`'s `report`);
  - `bulk501WarningLine`.

  The module-wide `requestStats` is removed, and `saveGate` is no longer exported.
- `data/concurrency.ts`: the gate's `inFlight()`, measurement only.
- Add Cost from Table: `data/addCostSheet.ts` builds its reports. In `data/addCostSheetBulk.ts`,
  `deps.upsert` takes an optional log-only `step` name. Tests: UT-ACSHEET-LOG-001… in
  `addCostSheet.bulk.test.ts`.
- Panel: `data/capexWrites.ts` (`SaveLog`, `panelSaveLogLine`, `panelBusyLogLine`). Tests:
  UT-CAPEXLOG-001…012 in `capexWrites.bulk.test.ts`.
- **Gate tail on the panel's bulk Save only.** The per-row path and every Delete send nothing
  through the shared write gate, so a tail there would read a misleading `0/16`. Their Requests
  group says "none pass the shared write gate" instead.

### 4. Panel request counts (checked against the code, pinned by UT-CAPEXLOG-010, 011, 006)

| Case | Requests in the line |
|---|---|
| New contract, 12 months | 2 (contract create + 1 `CreateMultiple`) |
| Edit of 12 months | 2 (contract update ∥ 1 `UpdateMultiple`) |
| Shrink 12 → 6 | 8 (2 + 6 deletes) |
| Relink reset, 2 paid months, 1 payment-date comment | 4 (contract, 1 `UpdateMultiple` carrying the resets, 1 read, 1 comment delete) |
| Delete, C comments and M cost rows | 2 + C + M |
| `UpdateMultiple` 501 on 3 months | 5 (contract, the refused request, 3 PATCHes) |

The D56 §6 example ("3 requests" for a plain edit) predates this check. A refused `UpdateMultiple`
used to print `1 requests`; it now counts the refused request too.

### 5. Before and after

Real output from the test suites, which run against a fake host, so the times are near 0 ms. `##`
marks a collapsed group and `|` a `console.table` row.

**Add Cost from Table, before (8dc4553):**
```
Add Cost from Table save: 10 ms, 4 requests (plan 3 ms, upsert contracts (create 1 req bulk [0 ms], update 1 req bulk [0 ms]) 1 ms, upsert costs (create 1 req bulk [0 ms]) 0 ms, upsert costs (update 1 req bulk [0 ms]) 1 ms, delete costs deferred, delete contracts deferred); gate peak 3/16, req avg 0 ms max 0 ms, verify skipped, 0 already gone
Add Cost from Table background deletes started: costs 1 row(s) at 9 ms, delete gate 0/4 busy
Add Cost from Table save failed after 4 ms (plan 0 ms, delete contracts 1 req 1 ms, …); gate peak 3/16, req avg 0 ms max 0 ms, verify skipped, 0 already gone
```

**Add Cost from Table, after: a successful save with deferred deletes:**
```
Add Cost from Table background deletes started: contracts 1 row at 8 ms, delete gate 0/4 busy
Add Cost from Table background deletes started: costs 1 row at 9 ms, delete gate 0/4 busy
Add Cost from Table save: 9 ms, 4 requests (plan 3 ms, upsert contracts (create 1 req bulk [0 ms], update 1 req bulk [0 ms]) 1 ms, upsert costs (existing contracts) (update 1 req bulk [0 ms]) 1 ms, upsert costs (new contracts) (create 1 req bulk [0 ms]) 0 ms, delete costs deferred, delete contracts deferred); gate peak 3/16, req avg 0 ms max 0 ms, verify skipped, 0 already gone
## Plan
Contracts: 1 created, 1 updated, 1 deleted
Cost rows: 1 created, 1 updated, 1 deleted
Changed cells equal to the stored value (nothing written): 0
Cost deletes planned: 1; only if they still exist (left by a failed attempt): 0
Contract deletes planned: 1 (their cost rows and comments go by the Dataverse cascade)
Contract totals planned: 2
## Steps (start order)
| plan | 0 ms | 3 ms | – | – | ok
| upsert contracts | 7 ms | 1 ms | 2 | create 1 row: 1 request, bulk [0 ms]; update 1 row: 1 request, bulk [0 ms] | ok
| upsert costs (existing contracts) | 7 ms | 1 ms | 1 | update 1 row: 1 request, bulk [0 ms] | ok
| upsert costs (new contracts) | 8 ms | 0 ms | 1 | create 1 row: 1 request, bulk [0 ms] | ok
| delete costs | – | – | – | 1 row, deleted after Save returned | in the background
| delete contracts | – | – | – | 1 contract, deleted after Save returned | in the background
## Deferred deletes …
## Requests
Write requests of this save: 4; at most 3 of 16 in flight at once
Time per write request (inside the gate, queueing excluded): average 0 ms, slowest 0 ms
Requests in all, reads and deletes included: 4
Existence check before writing: skipped (first attempt)
Deletes whose row was already gone (confirmed by a read-back): 0
Not counted as requests: the reconcile's cost reads and the per-row fallback's existence check
Add Cost from Table background deletes: costs 1 req, contracts 1 req, 10 ms
## Background deletes
Settled 10 ms after the Save started, 1 ms after it returned
| delete contracts | 8 ms | 1 ms | 1 | 0 | 0 | ok
| delete costs | 9 ms | 1 ms | 1 | 0 | 0 | ok
```
The batches table's columns are Batch, Started, Took, Requests, 404 read-backs, Already gone and
Result.

**After: a failed save (`UpdateMultiple` refused).** It now counts every request sent, refused
ones included, and names the root error:
```
Add Cost from Table save failed after 2 ms, 6 requests (plan 0 ms, delete contracts 1 req 1 ms, delete costs 1 req 1 ms, upsert contracts (create 1 req bulk [0 ms], update failed bulk [0 ms]) 0 ms, upsert costs (existing contracts) (update failed bulk [0 ms]) 0 ms, reconcile read 0 ms, reconcile totals (update failed bulk [0 ms]) 0 ms); gate peak 3/16, req avg 0 ms max 0 ms, verify skipped, 0 already gone; error: Dataverse error (HTTP 400): update bulk write refused
## Failure
Steps completed: plan; delete contracts; delete costs; reconcile read
Steps failed: upsert contracts; upsert costs (existing contracts); reconcile totals
Phase: 1
Something reached Dataverse before the failure: yes (or may have)
Contract totals: could NOT be reconciled
Error: SavePlanError: Save failed in phase 1 (upsert contracts); contract totals could NOT be reconciled.
  caused by … caused by Dataverse error (HTTP 400): update bulk write refused
## Plan … ## Steps (start order) … ## Requests …
```

**After: a refused plan (two sheet rows in conflict).** The names stay out of the readable text:
```
Add Cost from Table save failed after 0 ms, 0 requests (plan failed 0 ms); gate peak 0/16, req avg 0 ms max 0 ms, verify skipped, 0 already gone; nothing was written; error: SheetConflictError: refused while planning (conflict between sheet rows); the rows' detail is in the raw error group
## Failure … ## Steps … ## Requests … ## Raw error (for support)
```

**After: a background cost delete refused, then reconciled:**
```
Add Cost from Table background deletes: costs 1 req, contracts 1 req, 3 ms, failed, totals reconciled; error: BulkDeleteError: delete costs: 1 delete(s) on vsb_capexcosts failed, 0 succeeded. First failure: delete costs: 403 refused
## Background deletes
| delete contracts | 2 ms | 1 ms | 1 | 0 | 0 | ok
| delete costs | 2 ms | 0 ms | 1 | 0 | 0 | FAILED
## Background reconcile
Contract totals: reconciled (they match what landed)
Write requests of the background reconcile: 1; at most 1 of 16 in flight at once
| reconcile read | 3 ms | 0 ms | – | – | ok
| reconcile totals | 3 ms | 0 ms | 1 | update 2 rows: 1 request, bulk [0 ms] | ok
## Errors
Cost delete: BulkDeleteError: delete costs: 1 delete(s) on vsb_capexcosts failed, 0 succeeded. …
```

**CAPEX panel, before (8dc4553):**
```
CAPEX panel save (bulk): 15 ms, 3 requests; contract update 1 req 2 ms; costs 1 req 14 ms (update 1 req bulk [0 ms]); cost deletes 1 req 1 ms
CAPEX panel save (bulk) FAILED after 1 ms, 1 requests; contract update 1 req 0 ms; costs FAILED 1 ms (update failed bulk [0 ms])
```

**CAPEX panel, after:**
```
CAPEX panel save (bulk): 3 ms, 3 requests; contract update 1 req 1 ms; costs 1 req 0 ms (update 1 req bulk [0 ms]); cost deletes 1 req 0 ms; gate peak 2/16, req avg 0 ms max 1 ms
## Steps (start order) … ## Requests
CAPEX panel save (bulk) FAILED after 1 ms, 2 requests; contract update 1 req 0 ms; costs FAILED 0 ms (update failed bulk [0 ms]); gate peak 2/16, req avg 0 ms max 0 ms; error: Dataverse error (HTTP 404): UpdateMultiple refused: vsb_capexcost With Id = <id> Does Not Exist
## Failure … ## Steps (start order) … ## Requests … ## Raw error (for support)
CAPEX panel delete (bulk): 1 ms, 6 requests; comments read 1 req 0 ms; comment deletes 1 req 0 ms; cost deletes 3 req 0 ms; contract delete 1 req 0 ms
CAPEX panel save busy: 2,118 ms (writes 1,312 ms, refetch 806 ms)
CAPEX panel delete busy: 1,540 ms (deletes 1,120 ms, refetch 420 ms)
```
The two busy lines come from the line builders' tests (UT-CAPEXBULK-051, UT-CAPEXLOG-007).

**501 fallback (both saves):** `UpdateMultiple answered 501 Not Implemented; upsert costs (update)
continues row by row. Nothing of it was written by the refused request; 3 rows go out as one PATCH
each, and this tab keeps sending UpdateMultiple rows one by one while its session flag is set
(until the tab closes).`

**Review (29 Oct, independent).** No change to save behaviour. Seven findings, all fixed:
1. Contract and account names reached readable text through `SheetConflictError` and the
   screen's conflict message. Both are now fixed wording; the detail stays in the raw group
   (UT-ACSHEET-LOG-013).
2. Overlapping cost-delete batches inflated each other's counts. They are now counted per call,
   and the retry batch is logged as `delete costs (left by a failed attempt)`
   (UT-ACSHEET-LOG-014, 015).
3. A failed refresh showed 0 requests. It now says `refresh read failed`, and the requests that are
   not counted are named (UT-ACSHEET-BULK-043, UT-ACSHEET-LOG-016).
4. New unused exports were removed (knip).
5. One shared `groupsText`, `reconcileStateOf` and `verifyLines` (rule 17; UT-SAVELOG-030).
6. Report builders run inside `emitSaveLog`'s guard (UT-SAVELOG-023).
7. Wording: "Write requests of the background reconcile" (UT-SAVELOG-031); the 501 line's session
   wording.

**Mutation checks.** All killed:
- 8 in the first Add Cost round and 8 in the panel round;
- 9 after the review fixes (N1–N7, M3b, M8b);
- the shared `groupsText` durations (UT-SAVELOG-030, UT-CAPEXLOG-009).

**Tests.**
- UT-SAVELOG-001…014, 020…023, 030, 031.
- UT-ACSHEET-LOG-001…016.
- UT-CAPEXLOG-001…012.
- Updated, with the same ids: UT-ACSHEET-BULK-043, 050, 055, 056, 057, 062, 066, 067;
  UT-CAPEXBULK-012, 050; UT-ACSHEET-QUERY-016.

**Checks (29 Oct).**
- `npm run verify`: `check:power` 89 registered, 0 problems; typecheck, lint, the label gate and
  the canvas gate clean; 168 files, 4,478 tests, 4,477 passed.
- The one failure, UT-ADGATE-910, is the known flake; its file passed 33/33 alone.
- `npm run build` ran separately and is OK.
- knip: 20 unused files (baseline), and no new unused exports in the changed files.

### 6. What to look for on the next live Save

- `Add Cost from Table prepare: … ms (…; N rows)`.
- `Add Cost from Table save: 1,916 ms, 5 requests (… upsert costs (existing contracts) (…) …,
  upsert costs (new contracts) (…) …); gate peak …, req avg … max …, verify …, N already gone`,
  then the collapsed groups Plan, Steps (start order), Deferred deletes and Requests.
- `Add Cost from Table background deletes: costs N req, contracts M req, T ms`, with its batches
  table.
- `CAPEX panel save (bulk): …; gate peak …`, then `CAPEX panel save busy: …`. After a Delete:
  `CAPEX panel delete busy: …`.

### 7. What the product owner is being asked

Nothing functional. Confirm the console format, and that names stay out of readable logs.

## D60 · Cost module: busy indicators restored, after D58 removed them (29 Oct 2026)

**Status: PROPOSED, uncommitted, on the local branch `feature/RestoreBusyIndicators`.** Not
deployed. This partly reverses D58 at the user's request.

### 1. What the user reported

After D58 the Cost screens looked idle while they were busy:
- **Saves.** After a Save the screen showed only a quiet line of text, with no spinner. The grid and
  every command stayed clickable, so a user could click again or click anywhere.
- **CAPEX tabs.** A category change showed the tab strip over an empty body: nothing loaded, nothing
  moving, and controls that could be used.
- **Add Cost from Table.** The click opened a blank screen, with no sign that it was loading.

### 2. Root causes (all D58)

| # | Cause | Where |
|---|---|---|
| 1 | `WriteStatus` drew a text span: no spinner, no scrim, and it was easy to miss. The write guard disables only the commands that start a write, not the grid or navigation. | `components/WriteStatus.tsx` |
| 2 | The first-load placeholders were empty `<div>`s: `capex-loading`, `capex-summary-loading`, `contracts-loading`, `add-costs-loading`. | the Cost screens |
| 3 | The Cost route's `Suspense` fallback and `CostProjectGate` were empty `<div>`s, so the lazy chunk download and the project load showed nothing. Opening Add Cost from Table crosses all three: chunk, then sheet fetch, then grid build. | `app/routes.tsx` |
| 4 | OPEX and Land Lease rendered empty card lists while loading; the Comments panel an empty thread list. | `OpexScreen`, `LandLeaseScreen`, `CommentsPanel` |

### 3. What changed

- **Writes.** `WriteStatus` shows the shared blocking `LoadingOverlay` (spinner, scrim and the same
  verbatim canvas `InformationText`) for as long as its label is set. The label stays set until the
  mutation has settled and the screen's refresh is done, so the spinner persists to the end of the
  operation, on success and on failure. When idle it is an empty `role="status"` span. Every
  Cost screen uses `WriteStatus`, so Save, Delete, Paid, Add Standard Contract, Import and the
  Comments Save are all covered.
- **Loads.** An inline `LoadingOverlay` shows in the body, with the screen chrome around it (tab
  strip and toolbar, command bar):

  | Screen | Test id | Text |
  |---|---|---|
  | CAPEX, first load or a tab change | `capex-loading` | "Please wait, loading cost ..." (`locSpinnerInformationText`, `:2434`) |
  | CAPEX Summary | `capex-summary-loading` | "Please wait, loading data..." (`:18052`) |
  | OPEX | `opex-loading` | "Loading Operation & Maintenance…" / "Loading Other OPEX Costs…" |
  | Land Lease | `land-lease-loading` | "Loading Land Lease…" |
  | Contracts | `contracts-loading` | "Loading contracts…" |
  | Add Costs from Table | `add-costs-loading` | "Loading the cost table…" |
  | Comments panel | `capex-comments-loading` | "Loading comments..." |
  | Cost project gate | `cost-project-loading` | "Loading project…" |
  | Cost chunk fallback | `cost-screen-loading` | "Loading screen…" |

  The texts are the originals from before D58 (the canvas ones, or the code app's earlier text).
  `LOADING_COST` and `LOADING_DATA` are restored in `capex-costs/panelRules.ts`.
- **Kept from D58.** The shared write guard (`writeCommandsDisabled`) and the "write in flight"
  state that outlives a screen (CA-15); the load check before the "Cost data is unavailable" error
  state (rule 19); the shell skipping its blocking overlay on `/costs/*` (the gate's spinner now
  fills that gap, so the rail and header stay visible); the sheet lock on Add Costs from Table; and
  the PCF grid's disabled write items and "No costs to display." message.
- **`LoadingOverlay`.** It gained an optional `testId`, and the inline mode carries
  `aria-busy="true"`. Existing callers (PM, Admin) render as before.

### 4. DIVERGENCE

D58's divergence from the canvas is withdrawn for every spinner above: the Cost module again shows
the canvas pop-up spinner during writes and the canvas loading text during loads. What still differs
from the canvas is that the screens additionally disable their write commands, and the CAPEX tab
change shows an inline spinner (the canvas used `spn_LoadingSpinnerCost`).

### 5. What the product owner is being asked

Confirm that the blocking spinner during writes, and the inline spinner during loads, are what is
wanted on every Cost screen. D58 is no longer the intended behaviour for these.

## D61 · Contract panel: errors only for fields the user has touched (29 Oct 2026)

**Status: PROPOSED, uncommitted, on the local branch `fix/contract-devco-checkbox-validation`.** Not
deployed. Not product-approved. Records bugs CA-22 (checkbox sizes) and CA-23 (error display).

### 1. What the user asked for

In the Cost module's Contracts screen, the Add/Edit Contract pop-up:
- the DevCo Costs checkboxes should be one size in the main and the nested gallery;
- validation messages should show only for fields the user has touched, tracking a dirty state, so
  nothing shows for a field nobody has used, including a required field that is still empty.

### 2. The canvas, and the divergence

The canvas computes each `*_ErrorMessage` from its own control's value, with no per-field memory,
and for a blank required field it shows nothing at all (`Visible: =Not(IsBlank(…))`). D-4 already
diverged from that: a blank required field reports "Input must not be blank". The code app then
gated every error behind one flag for the whole panel, so the first edit anywhere showed every
error at once.

**DIVERGENCE (rule 8).** Each field now has its own touched state. This is a deliberate UX change
beyond the canvas, at the user's request. It is marked in `rules.ts` (`visibleFieldError`), and the
previous behaviour is kept as `visibleFieldErrorPanelWide`, so the decision is reversible and both
halves are tested.

### 3. What changed

- **Touched fields.** A field is touched when the user edits it, or visits it and leaves it
  (`onBlur`, a new optional prop of the shared `CostField`). Not touched by the app's own actions: a
  recalculation, a radio choice (Plan/Actual, Calculated/Overwrite, Margin Yes/No and its type), the
  Reset-to-standard icon, or the margin seed from the standard assumption.
- **DevCo accounts.** Ticking or unticking an account touches the account field, so unticking the
  last one shows "Input must not be blank" under DevCo Costs; a fresh panel shows nothing.
- **Reset.** Opening any panel (new contract, edit, add period, edit period) starts with nothing touched.
- **Scope.** The Development/Construction panel, the Project Rights panel, and the Add/Edit Period
  panel, which shared the flag.
- **Unchanged.** `contractErrors`, `paymentTargetErrors` and the Save gates. Save is disabled
  exactly when it was. The Rights panel's Save now reads "is the field invalid", not "is its error
  shown", so what is displayed never decides whether Save is allowed.
- **Checkboxes (CA-22).** One variable, `--devco-check` (18 px), sizes both levels; the column
  centres stay 56 px from the row's right edge. The glyphs are unchanged.

### 3a. Follow-up on master (21 Nov 2026, after the merge)

Four more user requests, all Application Settings only (file 13, "CAPEX form spacing, CAPEX row icons, Costs DEVEX grid"): the CAPEX account panels use the canvas 70 px field blocks; the CAPEX subaccount Edit / status icons are the MDL2 glyphs in **black with no hover feedback** (the user: "chng color of edit and deactivate icon to black", "extra hover effect on buttons not needed"; the canvas draws them in themePrimary, so this is the user's choice, not parity); the Costs DEVEX comment icon is the canvas SVG asset and the Action column follows the canvas 23 / 32 / 32 layout. A shared `EditIcon` (MDL2 Edit) was added to `components/CommandBar.tsx` as an additive export; the `CommandBar` map's own `Edit` entry is unchanged, so no other screen renders differently. A Project Gates table change (blue connector, people wrap) was tried and reverted at the user's request.

### 4. Open for the product owner

A consequence of showing less: Save can be disabled while the field that blocks it shows no message,
for example a new contract with a description and accounts but an untouched closing date. Options:
1. Leave it (the request as stated). A user finds the field by its required marker.
2. A tooltip on the disabled Save naming what is missing (new text, no canvas equivalent).
3. Clicking a disabled Save reveals every error at once and focuses the first invalid field.

The first is implemented. Say if 2 or 3 is wanted.

### 5. Tests

UT-CONTOUCH-001…007 (rules, with the old behaviour as a twin), UT-CONPANEL-001…010 (the screen),
UT-CONCHECK-001…005 (the stylesheet sizes). Every mutation of the behaviour above fails a test; see
CA-22 and CA-23.

---

## D62 · Add Cost from Table opens as a right panel, not a modal (27 Oct 2026) — PROPOSED

Requested by the user. **Nothing in D62 is product-approved.** The change is uncommitted. **Being in
the tree is not approval.**

### 1. The canvas

`Add Costs from Table.pa.yaml` shows the spreadsheet as a centred pop-up over a scrim: 90 % x 90 % of
the screen, a blue 42 px title bar with the project and category name and a close ✕, the Add Row /
Delete Row / Copy Table toolbar, the grid, and Save / Cancel at the bottom right
(`Cost App - Add Cost from table screen - After clicking on Add cost from table button.png`).

### 2. DIVERGENCE

The code app opens the same content in the shared right-docked `FormPanel` (`width="grid"`, 95vw), over
the DEVEX/CAPEX screen, so it behaves like every other feature's panel.

- **Marked** `DIVERGENCE:` in `features/cost/add-costs-from-table/Screen.tsx`.
- **Unchanged:** title text, the close ✕ and Save / Cancel identities (`aria-label`, `data-testid`),
  toolbar, grid, validation and save messages, the busy text "Please wait, saving costs...", and all of
  the save, delete and guard logic (`CANVAS_PARITY_DELETION`, `identityRoundTripFailures`).
- **Route kept:** `/costs/add-from-table?category=` still works as a deep link; the route now renders
  the CAPEX screen with the panel on top (`app/routes.tsx`).
- **Cancel** still closes without a "Discard changes?" prompt (`dirty` is left false on purpose, to
  keep today's behaviour).
- **Shared code added:** the `grid` width preset in `components/formPanelContext.ts` (test in
  `FormPanel.test.tsx`, UT-FORMPANEL-001) and the `.add-cost-table-*` rules in `styles/canvas.css`.

### 3. Verified

`npm run verify` was green after the change (data sources, typecheck, lint, label and canvas-identity
gates, 3,998 tests, build). The user checked the panel in the browser against VSBCloud_Dev data and
reported that it looks good. A full add / edit / delete / reload walk was not recorded.

### 4. What the product owner is being asked

1. Approve the right panel in place of the canvas pop-up, and its width (about 95 % of the screen).
2. Should Cancel ask "Discard changes?" when the table has unsaved edits, as other panels do? (Today it
   does not, as in the canvas.)

## D63 · The footer version strip is removed from every screen (27 Oct 2026) — PROPOSED

Requested by the user (from a screenshot of the General Data screen). **Not product-approved.** The change is
uncommitted.

- **Canvas:** the cost screens end in a footer strip, `con_Costs_FooterVersion` / `lbl_Costs_FooterVersion` and
  `con_Contracts_FooterVersion` / `lbl_Contracts_FooterVersion`, showing `"Version " & gblAppVersion`.
- **DIVERGENCE:** `components/AppShell.tsx` no longer renders the `<footer>` (the one shared place, so every
  screen with the left rail loses it, Admin, PM and Cost). The Project Overview never had it. The content area
  now runs to the bottom of the window.
- **Version still visible:** in the header (`con_cmp_Header_Version`, "Version 1.0.0.1 (Dev)") and in the user
  menu (`header-user-version`). `vsb_AppVersion` is still read and passed to the header and to Report a problem.
- **No tests or ids affected:** nothing asserted the footer, and it carried no `data-testid`. The now unused
  `layout.footerHeight` token is left in `theme/tokens.ts`.
- **Merge with `origin/master` (28 Oct 2026):** a colleague's commit added an `AppShell` `showFooter` prop (and an `App.tsx` call) that hid the
  strip on the PM project screens only. With the strip gone everywhere the prop has nothing to switch, so it was dropped in the merge.
- **Asked of the product owner:** approve dropping the strip, since the canvas shows the version twice (header
  and footer) and the footer takes 32 px of height on every screen.

## D64 · Check List Settings UI parity pass, and the admin page title moved to the header (27 Oct 2026) — PROPOSED

Requested by the user from a screenshot of the live canvas Check List Settings
(`Admin Project Default Checklists Screen.pa.yaml`). **Not product-approved**; uncommitted.

### 1. What the screenshot and the YAML showed, and what changed

| # | Canvas | Code app before | Now |
|---|---|---|---|
| 1 | Page title "Checklist settings" sits in the shell header beside the back arrow (`cmp_Header.Project.Name`, L90), as on the PM screens | Drawn as an in-page heading at the top of the content | **All six admin screens**: the header shows the canvas `Project.Name` (`app/adminTitles.ts`, UT-ADMINTITLE-001/002). The in-page heading is kept visually hidden for screen readers and tests |
| 2 | Row values are modern `Text@0.0.51` with `Size: gblAppSizes.Font.Large` (12); header captions have no `Size` (modern default 14), Semibold. The measured screenshot agrees: values about 0.85 x the header | Values 16 px (12 read as pt), header 12 px: the row text was larger than the header | Values **12 px**, header **14 px** Semibold. A modern Text `Size` is px in this app (`pmLayout.ts`, `canvas.css`); a classic `Label` size is pt |
| 3 | Completion Date button `IconName` `CalendarReply` / `Calendar`; Active button `DeactivateOrders` / `ActivateOrders` (the action) | Calendar with a tick / without; check circle / cross circle (the state) | **Canvas icons** (`CalendarReply` / `Calendar`; document with a cross / a tick). This removes an earlier DIVERGENCE |
| 4 | The country / technology `TabList` folds tabs that do not fit into a "…" menu (14+ tabs) | A horizontal scrollbar | **"…" overflow menu** in the shared `SettingsTabStrip` (so CAPEX Accounts gets it too). The selected tab folds last. Folding needs a measured width; without one (jsdom) the tabs stay in the old scrollable list |
| 5 | `ico_Edit_…` sits at Active.X + 90 (Width 34) and `ico_Delete_…` right after it (Width 34), so both follow the Active button directly | Edit and Delete had their own 80 px column, far to the right of Active (user screenshot, 27 Oct) | **In the Active cell**: Active button 90 px, then Edit and Delete beside it. The extra column and its hidden "Actions" header are gone |
| 6 | Every fold chevron is `Icon.ChevronUp` / `ChevronDown` in `themePrimary` (Land Lease and OPEX cards, 20 x 18, the glyph filling its box) | Check List Settings, the other admin accordions and cards drew Fluent's small grey chevron; the Cost cards drew it blue and large | **One shared `ExpandChevron`** (blue, 1.4x) on every accordion and card header: `SettingsAccordion` (light and grey), `CollapsibleCard` (CAPEX accounts, Contracts), CAPEX year rows, Cost Contracts cards, PM Finance, Revenues, Production and Generators. Land Lease and OPEX keep their own 28 px box (the reference). A new check (UT-EXPAND) fails on any other plain chevron: CONVENTIONS rule 21 |
| 7 | The Edit / Delete icons set `HoverFillColor` to transparent (L502, L536); the canvas itself gives no fill on hover | No hover or press effect at all on Edit, Delete, Completion Date or Active (a transparent Fluent button shows no fill, and the icons carry their own colour) | **DIVERGENCE (added feedback):** a mid grey fill on hover (#D0D0D0, darkened from #F1F1F1 which was lost against a white row), a darker one while pressed (#C8C6C4) and the pointer cursor, from one shared style (`useRowActionStyles`). Applied in the shared `RowActions`, so every screen's row icons get it, and to the two flag buttons. Not shown on a busy or locked control. UT-ROWACT-011 |

### 2. Checked and found already matching

Font family (`'Open Sans', 'Segoe UI'`: Open Sans is not shipped, so a machine without it shows Segoe UI, as the
canvas screenshot does), VSB blue `#006eb9`, header band `#FAFAFA` / radius 2, accordion header 42 px `#fdffff` with a
14.7 px caption (Font.Medium, a classic label), the Add Task / Reorder command bar and its icons, the green
`akzent3` flag buttons and Edit / Delete icons, 34 px rows, the 20 px indent and the 1210 px table width.

### 3. Not verified

Compared against the canvas screenshot by code and measurement, **not** against a screenshot of the code app. The
header title position, left rail and spacing need the user's check in the browser.

### 4. Asked of the product owner

Approve the header title on all six admin screens, the "…" tab menu, and the smaller row text.

## D65 · Hover hints on the panel ✕, the dialog ✕ and the Save buttons (27 Oct 2026) — PROPOSED

Requested by the user after a scan of every canvas `Tooltip` property (163 real hints on 299 button / icon controls).
**Not product-approved**; uncommitted.

| # | Canvas | Code app before | Now |
|---|---|---|---|
| 1 | Every panel ✕ has `Tooltip: ="Cancel"` (33 `ico_…_BodyHeaderCancel` / `…_Header_Cancel` / `…HeaderCancel` icons); `ico_ClusterChange_RightPanel_Header_Close` says "Close" | The shared panel's ✕ had an `aria-label` only: no hover text on any panel | **`FormPanel` ✕ says "Cancel"** on hover (one place, so every panel at once); `closeTooltip` overrides it (General Data's cluster-change panel: "Close") |
| 2 | `ico_PopUpConfirmation_BodyHeader*` and `ico_PopUpInformation_BodyHeader`: `="Cancel"` | None | **`ConfirmDialog` ✕ says "Cancel"**; the Production "prevent last yield" popup's ✕ too |
| 3 | 12 Save buttons carry `Tooltip: ="Filter projects details list view."`, pasted from the Project Overview filter icon: Admin Milestones, Checklist, Reorder and Gates panels; PM Checklist panel; three Generators panels; Grid Operator | Grid Operator reproduced it verbatim (sic); the others had no hint | **SOURCE DEFECT, fixed:** these Saves say **"Save"** (`HINTS.save`). A Save with its own canvas hint keeps it ("Save Permit", "Save Milestone data.", "Add Project Member" …). `UT-HINTS-001` fails if a string literal carries the filter text outside the Overview |

The texts live in `components/hints.ts` (`HINTS.cancel` / `close` / `save`), so they read the same everywhere. Hints use the native
`title` attribute, the mechanism of the panel footer buttons and the pagination icons. Moving every icon-only button to the styled Fluent
tooltip (it does not show on a disabled control, and the existing tests read `title`) is a separate step, not done here.

Not changed: the footer Cancel buttons (their canvas `Tooltip` is empty), the lock reason on the Check List icons (already there), and the
other missing texts from the scan (year arrows, "Mark as Resolved.", "Left navigation", "Save general data.", "Reset Distribution [%] …").

**Asked of the product owner:** approve "Save" in place of the pasted text, and the "Cancel" hover on every panel ✕.

## D66 · Cluster Check List: parity pass against a canvas screenshot (27 Oct 2026) — PROPOSED

Requested by the user from two screenshots (canvas and code app) of the PM Cluster Check List. **Not product-approved**; uncommitted.
Sources: `Project General CheckList Screen.pa.yaml` and `Components/cmp_Project_States.pa.yaml`.

| # | Canvas | Code app before | Now |
|---|---|---|---|
| 1 | Mail / People gate icon: modern IconOnly button, 20 px glyph, in a 30 px circle (Completed) or a 32 px white box | 16 px glyph, faint and small | **20 px**; the pending box is 32 px |
| 2 | State text (`lbl_State_Card_Data_SubTitle`) sits at a fixed Y under a 2/3-of-60 px title block | Directly under the name, so "Completed" rode up on one-line names (Draft) | **Title block holds two lines**, so the state text lines up across the cards |
| 3 | Clock alarm (`btn_clockAlarm_Icon`): 32 wide at the gate's X, Y 40, grey outline | Inline beside the state text | **Under the gate**, top right of the card |
| 4 | Refresh: `but_Project_States_CheckList_Refresh`, `Icon: ="ArrowReset"`, plain | A boxed `ArrowSync` (the developers-only `btn_Refresh` icon) | `ArrowReset`, no box, blue |
| 5 | Cancel Approval Request, Return and Next Cluster: `FontSize: =16`; Cancel icon `Cancel` (a plain ✕); Abandoned and Inactive set no size | Default size; a circled ✕ | **16 px** text on those three; plain ✕ |
| 6 | Buttons container `Height: =86` | 56 | **86** (the canvas gap above "Cluster N Checklist") |
| 7 | Table: Gate 120 · Holding ~390 · Country ~540 · Completion Date 230 · Status 240 = 1520 | The table filled the window: `max-width` is undefined for a table and was ignored, so every column after Holding sat 44 – 88 px too far right | `width: min(100%, 1520px)` |
| 8 | Rows: `Self.AllItemsCount*36.5`; In Progress / Complete `Width` 80 (the header label), `Height: =26`, radius 4 | 40 px rows; 90 x 30 buttons, radius 2 (about 9 % larger) | **37 px** rows; **80 x 26**, radius 4 |
| 9 | Approval icon: 24 high, `RGBA(53, 61, 63)`, 4 px before In Progress. Cancel approval: `Icon.Cancel` 12 x 12. Comments: `Icon.Note` 20 x 24, themePrimary with a note, `Grayscale20` without | A 12 px mail icon; a circled ✕; a dark speech bubble | **20 px** mail / people icon in that colour, in a **24 px slot reserved in every row** so a row without the icon keeps its In Progress / Complete buttons under the others' (the canvas places the icon relative to In Progress, never the reverse); plain 12 px ✕; **Note** icon in those colours |

### Finding, not changed: the canvas text is set in Open Sans
Header and row text in the canvas screenshot is about 5 – 7 % wider than the same text in the code app at the same size. The canvas player loads
Open Sans; the code app names `'Open Sans'` first but ships no font file, so a machine without it falls back to Segoe UI. This affects **every
screen**. Bundling Open Sans (SIL OFL, for example the `@fontsource/open-sans` package) would match the canvas widths, but it changes text
metrics app-wide, so it needs a decision before anyone does it.

### Divergences kept
The Cancel Approval Request, Gate approval and row ✕ buttons stay visible but disabled (approval flows, D29). The history, comment and approval
panels are unchanged.

## D67 · The Apply and Apply to All bars are removed from the Admin screens (28 Oct 2026) — PROPOSED

Requested by the user. **Not product-approved**; uncommitted. Supersedes the "drawn disabled" part of D20 and D36 §5.

| # | Canvas | Code app before | Now |
|---|---|---|---|
| 1 | Admin Contract: "Apply to All" bar (`btn_AdminContract_ApplyAll`) and a per-contract "Apply" bar (`btn_Apply_Individual_AdminContracts`), both `DisplayMode.Disabled`, sync call commented out | Both drawn disabled with a tooltip the canvas lacks (`ApplyBar`) | **Removed**: `ApplyBar.tsx`, its call sites, styles and strings |
| 2 | Admin Cost: "Apply to All" bar and a per-section "Apply" strip (`btn_Admin_Cost_Landlease_ApplyToLandlease(_1)`), both disabled | Both drawn disabled (`ApplyStrip`) | **Removed**: `ApplyStrip.tsx`, its call sites, styles and the `MSG.apply*` strings |
| 3 | Admin Milestones: Apply All bar item and per-country Apply item, disabled | Not rendered (D20) | Unchanged |
| 4 | `Apply and Apply All Trackings` table and its action option set | Constants only, never used | **Removed** from `data/dataverseNames.ts`; the table was never registered |

Canvas parity note: the canvas shows these disabled bars. They did nothing, so removing them loses no behaviour, but the screens no
longer look the same as the canvas there. Tests UT-ADCONTR-936 and UT-ADCOST-910 now assert the bars are absent. To bring them back,
restore the two files from git history.

## D68 · Admin Milestones: matrix text sizes and column width follow the canvas (28 Oct 2026) — PROPOSED

Requested by the user from a screenshot of the live canvas Milestones screen. **Not product-approved**; uncommitted.
Sources: `Admin Milestones Screen.pa.yaml` (AMS) and `App.pa.yaml` 1148-1156 (`gblAppSizes.Font`: Small 10, Medium 11, Large 12, ExtraLarge 14).
The Apply / Apply All controls in the screenshot are NOT taken over (D67).

| # | Canvas | Code app before | Now |
|---|---|---|---|
| 1 | Technology name (`lbl_TechnologyValue_…`): modern `Text@0.0.51`, `Size = ExtraLarge`. A modern Text `Size` is px, so 14 px | 20 px (the ExtraLarge value read as 14 pt) | **14 px** |
| 2 | "Duration [months] / Success Rate [-]" and every value cell: modern Text, `Size = Large` = 12 px | 16 px | **12 px** |
| 3 | Header labels: modern Text, default size (14 px), Semibold, in a 32 px #FAFAFA strip | Inherited from the table | **14 px** set explicitly |
| 4 | `lbl_BlankSubLabels_…` width 110 (Technology 100, Cluster 1-4 80, FID 60, Cluster 5 80, Operational Lifetime 160, Sales Start 80, Sales End 100) | 130, so every column after it sat 20 px too far right | **110**; table minimum width 1010 |

| 11 | Columns keep their fixed widths; the grey strip runs to the right edge (the strip is stretched, the labels are not) | The table filled the window, so every fixed column was stretched about 1.6 times (found by E2E-MILESTONES-003) | A trailing empty column takes the remaining width; the 11 real columns keep 100, 110, 80 ... |
| 12 | Header strip 32 px, no rule under it | 39 px (taller header button and a row border) | Header button pinned to 32 px, no row border |
| 13 | Data rows 55 px, no rule between rows, labels padded 4 px (measured in the Canvas run, 29 Oct) | Rows 61 px: "Duration [months]" wrapped to three lines in the 110 px column | 4 px cell padding, no row border |
| 14 | Country name 14.6667 px (Label, Medium 11 pt) | 14 px | 14.6667 px |
| 15 | Header labels stay on one line; `lbl_SalesStartDate_…` has `Wrap: false` (AMS:431-439) and the label boxes carry no padding | "Sales Start" wrapped onto two lines (seen by the user): Fluent's header cell pads both sides, leaving too little room in the 80 px column | No horizontal padding on the header cells of the value columns, and no wrapping; the comparison test now fails on any header label that is not one line |

Finding: in the screenshot every column is 12.5 % wider than the YAML (Cluster 90, FID 66, Operational Lifetime 180, Sales End 112) and the text
is larger by the same factor. That is the canvas player scaling the page to the window, not a design size, so the code app keeps the YAML sizes.

### Edit panel (same decision, second screenshot, 28 Oct 2026)

Source: `con_Admin_MilestoneAssumtion_Form` (AMS:999-2670), measured against the second canvas screenshot (again scaled 12.5 %).

| # | Canvas | Code app before | Now |
|---|---|---|---|
| 5 | Section headings: modern Text, ExtraLarge = 14 px, Bold, 30 px high | 20 px | **14 px** |
| 6 | Row labels and technology headers (Wind, PV): ExtraLarge = 14 px, Semibold, 40 px rows | 20 px, rows 40 px by gap | **14 px**, rows exactly 40 px |
| 7 | Validation messages: modern Text, `Small` = 10 px, 14 px slot | 14 px | **10 px**, 14 px slot (small, but it is the canvas size; say if it should stay 14) |
| 8 | Labels and headings start 16 px from the panel edge (`PaddingLeft: 16`, no side padding); label column 160 with the text 144 wide, so "Final Investment Decision" wraps | Labels 20 px in, 160 px wide text | Content starts at **16 px**; label text **144 px** wide |
| 9 | One 80 px gallery column per technology (`TemplateSize: 80`), input 60 px at X = 10, so centred under the label | 64 px columns, 8 px gaps | **80 px** columns, 60 px inputs centred |
| 10 | Input text is clipped in narrow cells ("3…", "0…") because the canvas input has 8 px padding in a 60 px box | n/a | Not reproduced: the values show in full (SOURCE DEFECT, visible-only) |

Not changed: the title bar, Save and Cancel are the shared `FormPanel` footer used by every panel, and already match the canvas look.

## D69 · The admin left menu opens with both groups expanded (29 Oct 2026) — PROPOSED

Found by the first Canvas-first parity run (`E2E-PARITY-REPORT-2026-10-29.md`). **Not product-approved**; uncommitted.

- **Canvas:** opening Application Settings shows `Project Gate` and `Standard Assumptions` both expanded, so Check List Settings, Project Gates, CAPEX Accounts, Milestones, Costs and Contracts are all visible.
- **Code app before:** only the group that holds the current screen opened (Project Gate on Check List Settings), so Milestones, Costs and Contracts needed an extra click.
- **Now:** `LeftNav` opens both groups on every admin screen (`components/LeftNav.tsx`). A group can still be folded by the user.
- **Not changed:** the Cost and Project rails keep their own rule (the OPEX group opens when the current screen is inside it).

## D70 · Numbers follow the user's language on every PM screen and the Cost messages (29 Oct 2026) — PROPOSED

Requested by the user after the Canvas-first run showed that the Canvas reads and shows numbers with `Language()` (a German user types and sees "1,5", an English user "1.5").
**Not product-approved**; uncommitted. Audit: a read of ~135 `Language()` sites in the Canvas YAML against the code (`E2E-PARITY-REPORT-2026-10-29.md`, "Numbers and language").
Verified in the code before changing: Generators, Planning and Grid Operator never read the session language, so their validators always used en-US, while
Finance, Production, Revenues and General Data did. Several boxes also OPENED in US text ("1.50") while the validator for a comma language expected "1,50".

| # | Canvas | Code app before | Now |
|---|---|---|---|
| 1 | `Text(n, fmt, Language())` and the implicit-locale `Text(n, fmt)` | `textFormat` (Generators) was en-US only | `textFormat(value, pattern, lang)` and `forLanguage`: en-US text with "." and "," swapped for a comma-decimal language; the default stays en-US |
| 2 | Generators validators and card text follow the language | The screen never passed a language (about 30 call sites) | Screen reads `locale` and passes it: validators, panel opening values, card and grid text, range messages (`generators/rules.ts`, `Screen.tsx`) |
| 3 | Planning height limit and acquisition boxes | en-US only | `toPlanningForm`, `aquisitionDraftFrom`, validators and save jobs take the language |
| 4 | Grid Operator lengths and diameters; **voltage bans the comma** ("dot should be used instead") | en-US only | Lengths and diameters follow the language; **voltage stays dot-only in every language**, as the canvas does |
| 5 | Finance DSCR `Text(x, "#.00")`, margins, step-ups, decommissioning and DSRA boxes, cards | The DSCR box opened "1.80x", which `validateDscr` rejects for a comma language | `formatDscr`, `fmtField`, `fmtCard`, `stepUpFromStorage`, `formatUpfrontFee`, `repaymentRowsOf` take the language |
| 6 | Revenues card cells `Text(x, "#,##0.00", Language())` and the contract panel's boxes | en-US / en-GB hard-coded | Cells take the language; `localizeContractForm` writes the opening values in it (plain numbers only, idempotent) |
| 7 | Contracts range messages `Text(max, "#,##0")` | Always German grouping ("1.000.000"), for every user | The message follows the language; with none given the old default is kept |
| 8 | Capex total-cost message (`If(lang = "en", "2,250,000,000", "2.250.000.000")`) | The screen passed no language, so always the English form | The screen passes the session language |

Not changed, on purpose or for lack of evidence (open points, none approved):

- **Three number engines** (`powerFxNumeric`: language rule; `numeric`: Intl rule; `numberInput`: language / intl / both). They agree for en, de, fr, pl, es and it and differ for locales such as de-CH, es-MX, en-ZA, ja. Merging them is a design decision.
- **Milestones accepts "." and ","** (D21, marked): the Canvas Language rule rejects the comma in en-US. Kept as decided; the E2E comparison keeps it as a known difference.
- **Capex month boxes** parse with `Number()` and validate under the locale rule, and `initialCostValue` writes an invariant ".": reported by the audit from reading the code, not run, and not changed.
- Hard-coded display formats still left: Production `fmtPercentTotal` (en-US), OPEX / Land Lease en-GB / en-US helpers, Admin Cost `GRID_LOCALE`, project overview capacity (en-GB), `locale.ts` fallback "de-DE" when the browser reports no language.
- Month names in the Canvas are fixed English (`[$-en-US]mmmm`); the code app does the same.
- **Not checked in a German browser.** The proof is the unit tests (UT-LOCALE-001 to 043: every box's opening text passes its own validator in en-US, en-GB, de-DE, pl-PL and fr-FR) and the unchanged default. A real run with the browser set to German is still to do.

## D71 · Application Settings parity pass, Check List / Gates / CAPEX / Costs (29 Oct 2026) — PROPOSED

Found by the Playwright parity run (see `E2E-PARITY-REPORT-APPSETTINGS-2026-10-29.md`). Changed to match the Canvas: Project Gates text sizes and colours, Status column width and Add Task inset; CAPEX account caption size; Costs page inset and breadcrumb size (also Contracts); Check List command bar height. **Needs a decision:** the default collapsed state of the country rail (Canvas collapsed, code app expanded) and the grey vs blue section chevrons on Costs/Contracts.

## D72 · Request log in the browser console, every build (29 Oct 2026) — PROPOSED

Product owner: trace every call and action; on in every build (no environment switch); Console only (no download button); the Add Cost from Table lines move to the same format.
Canvas has no equivalent (its Monitor tool is a separate session). Lines are `[VSB] HTTP …` (every SDK request: method, path, status, ms, size), `[VSB] DATA …` (data-layer calls of one kind and table, summed into ONE line: rows, calls, total, average and slowest ms), `[VSB] ACTION …` (one page load or save: ms, requests, rows, operations). Counts and names only, never row values. Overlapping actions each count the requests made meanwhile. Code: `platform/requestLog.ts`, `app/queryLog.ts`, hooks in `platform/powerClient.ts`, `data/client.ts`, `data/executePlan.ts`; tests UT-REQLOG-001…022. Open: raw generated-service calls outside those helpers show only as HTTP lines (no row count).

## D73 · Add Cost from Table: "Show all years" switch (29 Oct 2026) — SUPERSEDED by D139 (19 Nov 2026)

**Superseded:** the switch was removed on 19 Nov 2026 and the sheet always shows every year, as the canvas does. The typing lag it worked around is now fixed in the grid itself (D139). The original record follows.

Product owner request, to cut the click / Tab lag of the sheet (`react-spreadsheet` draws and re-evaluates every cell: about 28,000 for 225 rows x 10 years). NEW, no canvas equivalent: a switch "Show all years" in the toolbar beside Copy Table. Off (default) shows the 6 fixed columns plus the current year's 12 months (the nearest year when the current one is outside the sheet); on shows every year as before. **DIVERGENCE:** the canvas always shows every year; the default is now one year. Display only: the grid keeps every column, edits in the one-year view are written back into the full grid (`spreadsheet/viewColumns.ts`), hidden years are never touched, and `onDataChange`, validation, Copy Table and Save always use all years. A paste wider than the visible year is clipped to the visible columns. Tests UT-ADDCOST-VIEW-001…022. Open: whether the default should stay "current year" or be "all years"; a virtualized grid is still the fix for the all-years view.

## D74 · Troubleshooting aids in the console log (29 Oct 2026) — PROPOSED

Extends D72; console only, every build, no row values. (1) **Action ids:** each ACTION has an id (`a7`); HTTP, DATA and ACTION lines made while it was open end with `[a7]` (overlapping actions list every open id). (2) **ERROR lines:** every `trace("error" | "critical", …)` (so `userErrorText`, the error boundary, truncation guards) prints `[VSB] ERROR <what> — <root cause: HTTP status, server text, request id> @ <route>`; a critical one adds `· last actions: …` (the last five). A failed request's own trace stays in the buffer but prints no second line (its HTTP line is the record). (3) **SLOW:** a request over 3 s, an action over 5 s, or a DATA batch whose slowest call is over 3 s prints as a warning ending `· SLOW`. (4) **Unhandled errors:** `window` `error` and `unhandledrejection` are traced as critical (`platform/globalErrors.ts`, installed in `main.tsx`). Tests UT-REQLOG-030…043. Not built (not requested): a "Report a problem" copy button and a `?debug=1` facts line. The thresholds are constants in `platform/requestLog.ts`.

## D75 · Add Cost from Table Save performance wave: client timeline, chunk tuning, changed columns only (2 Nov 2026) — PROPOSED

**Status: PROPOSED, local-only branch `feature/AddCostSavePerf`** (worktree
`Project-Management-Energy-perf\feature`, cut from `RounakDev1` at `615719d`). Not pushed, not
deployed, not product-approved. **Nothing here has been measured live.** Every timing below is
either the D51 §11.16 baseline or inferred from a model. The plan, the bottleneck table and the
benchmark the user must run are in `17-ADDCOST-SAVE-PERF-PLAN.md`. D76 (deep insert) and D77
(background Save) are the two flag-off parts of the same wave.

Numbering: `master` tops at D61 and the unmerged `origin/Feature2810` uses D62–D74, so this wave
starts at D75.

### 1. The baseline and the target

Live on DEV (D51 §11.16):
| Save | Total | Critical path |
|---|---|---|
| S: 60 rows on existing contracts | 1,607 ms, 3 requests | cost `CreateMultiple` 1.6 s ‖ cost `UpdateMultiple` 1.3 s ‖ contract update 865 ms |
| M: 96 rows with new contracts | 1,916 ms | contract `CreateMultiple` 1.4 s, THEN the new contracts' costs 556 ms |

About 90% is server time per bulk request; the rows of one request are processed one after
another; the smallest request ever measured took 556 ms. Target: 2.5× faster, **S ≤ 643 ms and
M ≤ 766 ms** (median of 5).

### 2. What changed (all on by default unless stated)

#### 2.1 Client timeline (P0.1, measurement only)

- New `features/cost/costing/saveTimeline.ts`: one timeline per Save (two never overlap, CA-15).
  Points: click, prepared, first write request (the first `upsert` of `saveAddCostSheetBulk`, first
  mark wins), resolved (`useSaveAddCostSheet.onSuccess`, with the patch and onSuccess durations),
  returned, navigated, painted (DEVEX/CAPEX's first commit of a book, one frame plus one task
  later), and when the deferred prepare line ran.
- New console line, D59 style, after the paint:
  `Add Cost from Table client: click→first request 9 ms (prepare 4.2 ms, then 5.0 ms), first request→resolved 1,607 ms, resolve→CAPEX painted 180 ms (onSuccess 8.1 ms, patch 6.0 ms, navigate→paint 178 ms); prepare log 12.0 ms, after the first request`,
  followed by a collapsed group "Client timeline (from the click)".
- It prints after the paint; after `PAINT_TIMEOUT_MS` = 10,000 ms without one ("not within …");
  at once when the Save stays on the sheet or fails; never for a Save the round-trip check
  refused; a timeline still waiting when a new click arrives prints as `superseded`. A missing
  point drops its part rather than print a wrong number. Every entry point is wrapped, so a
  throwing console, clock or timer never reaches the Save.

#### 2.2 Prepare log after the first request (WS-E)

`data/saveLog.ts` gains `deferSaveLog` (prints one task later); `emitSaveLog` first flushes any
deferred report, so line order is kept. The screen calls `deferSaveLog(prepareLog)` after starting
`mutateAsync`; the path from `mutateAsync` to the first SDK call is microtasks only (TanStack
5.102.8), so the console work now runs after the request is dispatched. The round-trip-refused
branch still prints at once. Line order: success = prepare, the data layer's lines, the client
line after the paint; failure = prepare, `save failed`, the screen's `save failed: <kind>`, the
client line. Expected gain: well under 1% (about 12 ms with DevTools open, under 1 ms closed).

#### 2.3 Chunk tuning (WS-A, PROVISIONAL)

All chunk and gate numbers come from one set in `data/bulkSend.ts` (`BulkTuning`), so the split,
the 501-refused request count and the write gate cannot disagree.

| | minChunk | parallel | maxChunk | write gate (`SAVE_REQUEST_LIMIT`) |
|---|---|---|---|---|
| `LEGACY_BULK_TUNING` (before) | 25 (a group under 50 rows is one request) | 4 | 500 | 16 |
| `TUNED_BULK_TUNING` (in force) | 10 (a group under 20 rows is one request) | 8 | 500 | 24 |

Model (inferred, not measured): one bulk request takes `a + b × rows`, `a` ≈ 0.5 s, `b` ≈ 22–32 ms
per row (from the two §11.16 saves). Chunks sent together overlap. minChunk 10 keeps a chunk's row
time at about `a/2`; parallel 8 covers the measured 25–50-row groups; the gate of 24 binds only on
large saves. Peak gated in flight: 24 + 4 + 4 = 32 (36 with the CAPEX panel's delete gate), under
Dataverse's 52 per user. **Reads are not gated** (review finding; CA-26): a large `existingIds`
read beside full write slots can pass 52.

The save log's gate tail now reads `/24`. `upsertMultiple`'s own defaults are unchanged, so a
caller that passes nothing behaves as before.

#### 2.4 Contract updates send only the columns that change (WS-D, B5)

`CHANGED_COLUMNS_ONLY` in `features/cost/add-costs-from-table/savePlan.ts`. An existing contract's
UPDATE carries only the columns whose planned value differs from the snapshot, plus
`vsb_totalcost` only when the total changes or the stored total is unknown. Unchanged: no write
when nothing differs; `{vsb_totalcost}` alone when only the total changed; creates carry the full
bag, the Project and Account binds, the owning-BU bind (rule 4) and the total; an existing id not
in the snapshot gets the full bag.

- `BLANK_READS_AS`: `vsb_name` and `vsb_iseditedfrompcf` are lossy on read (`?? ""`, `=== true`),
  so a planned `""` / `false` is sent whenever another column of the same row is sent and never on
  its own. That keeps the final row identical to the full-bag path, stored nulls included.
- `applied` (D51 §11.19) is unchanged: the book is still patched with every column.
- **DIVERGENCE, concurrent edits only (review finding, marked in `savePlan.ts`).** The final row
  equals the full-bag path only while the snapshot equals the stored row. If another tab or user
  changed a column after the sheet loaded (or after the `refreshBeforePlan` re-read), the canvas
  Patch and the full bag overwrote it with the sheet's value; now a column the sheet did not change
  keeps the other writer's value (column-level instead of row-level last-writer-wins). Meanwhile the
  book is patched with the sheet's value for that column until the post-save refetch replaces it.
  Product owner to confirm (see §7).
- Expected gain: small, tens of ms at most on the 865 ms contract update, unless audit costs per
  changed column (WS-C finding 4: the contract table audits 20+ columns).

#### 2.5 Review fixes (2 Nov 2026)

An independent review of the merged branch raised one medium and three low findings:
- **Medium, fixed (CA-24).** With minChunk 10, a creates-only contract group of 20–49 new contracts
  became parallel chunks. A partial failure threw `BulkPartialWriteError` without counts, so the
  reconcile marked every new contract `unverified` and never repaired the totals of the ones that
  landed. `BulkPartialWriteError` now carries `landedIds` (every row of each fulfilled,
  all-or-nothing chunk). `upsertRowsByAction`'s two-group error (`GroupsWriteError`, still a
  `DataError` with no counts) carries the create group's `landedIds` when they are exact.
  `reconcileScope` compares the landed new contracts and leaves the others out. This also closes the
  same gap for groups of 50+ rows that existed before the tuning. Tests UT-ACREV-001…007.
- **Low, documented.** `CHANGED_COLUMNS_ONLY` was described as row-neutral; it is not under
  concurrent edits (§2.4).
- **Low, documented, open (CA-26).** The write-gate rationale claimed 16 slots were left for reads;
  reads are not gated. The comment now states the worst case.
- **Low, fixed.** UT-BULKCHUNK-023 now asserts on the chunk sizes actually sent, not their average.

### 3. Flags

| Flag | Where | Default | `false` / off restores |
|---|---|---|---|
| `TUNED_CHUNKING` | `data/bulkSend.ts` | `true` | `LEGACY_BULK_TUNING` exactly: 25 / 4 / 500, gate 16, the legacy 501 refused-request count |
| `CHANGED_COLUMNS_ONLY` | `add-costs-from-table/savePlan.ts` (per plan: `deps.changedColumnsOnly`) | `true` | the full contract column bag plus the total on every changed existing contract |
| `PAINT_TIMEOUT_MS` | `costing/saveTimeline.ts` | 10,000 ms | measurement only, nothing to restore |
| `DEEP_INSERT_NEW_CONTRACTS` | `data/addCostSheet.ts` | `false` | D76 |
| `BACKGROUND_SAVE` | `costing/backgroundSave.ts` | `false` | D77 |

The prepare-log deferral has no flag (it changes only when a console line prints): to restore the
old timing, replace `deferSaveLog(prepareLog, …)` in `add-costs-from-table/Screen.tsx` with
`emitSaveLog(prepareLog)` before `save.reset()`. None of these is a canvas DIVERGENCE except the
concurrent-edit case in §2.4 and the two flag-off parts D76 and D77.

### 4. Expected against the target (inferred, not measured)

| Save | Baseline | WS-A tuning | + WS-D, WS-E | Target | Reached? |
|---|---|---|---|---|---|
| S (60 rows, existing contracts) | 1,607 ms | about 820–870 ms (≈ 1.9×; the 865 ms contract update becomes the floor) | a few ms to tens of ms less | ≤ 643 ms | **No, modelled.** minChunk ≈ 5 models 635–660 ms at 15–16 requests; a one-constant change once P0.3 confirms `a` and `b` |
| M (96 rows, new contracts) | 1,916 ms | about 1.9 s (neither the contract create nor stage B splits) | about the same | ≤ 766 ms | **No.** D76 removes at most the 556 ms hop; the 1.4 s contract create stays the floor |
| 1,000 rows | about 3.9 s | about 2.4 s | — | — | — |
| 3,500 rows | about 12.3 s | about 6.4 s | — | — | — |

The 2.5× target is **not** reachable by client changes alone on the measured shapes. What is left
is the server's own work per row (WS-C, `17-ADDCOST-SAVE-PERF-PLAN.md` §6): the inherited sharing
row on every create (finding 6, inferred 10–30% of create time) and auditing (finding 4, inferred
5–15%). Only the perceived time can reach the target, through D77.

### 5. Tests

- UT-ACPERF-001…006, 010…015, 020…023 (`saveTimeline.test.ts`), 030…033
  (`add-costs-from-table/Screen.perf.test.tsx`, jsdom), 040, 041 (`addCostSheet.timeline.test.ts`).
- UT-BULKCHUNK-001…004, 010…023, 030…033 (`data/bulkTuning.test.ts`). Pins that depended on the old
  numbers now derive from the exported constants (UT-ACSHEET-BULK-017, 040, 048, 051, 054, 062;
  UT-ACSHEET-LOG-005, 007…009; UT-SAVELOG-009, 010, 031; two `capexWrites.bulk.test.ts` regexes).
- UT-ACSAVE-PAYLOAD-001…012 (`savePlan.test.ts`); UT-ACSAVE-004 (new shape plus the flag-off bag)
  and UT-ACSAVE-035 (renamed "a target") were edited, ids kept.
- UT-ACREV-001…007 (review fix): `bulkWrites.test.ts` 001, `addCostSheetBulk.test.ts` 002…004,
  `bulkTuning.test.ts` 005…007.
- Every new constant and branch has a mutation check that a test kills (8 for P0.1/WS-E, 10 for
  WS-A, 6 for WS-D, 7 for the review fix).
- **Last `npm run verify`** (2 Nov 2026, on `43a6a73`, the branch's code after the review fixes):
  exit 0; `check:power` 89 registered, 0 problems; labels 0 missing; canvas C1–C5 0; 193 files,
  4,797 tests, all passed (no worker-start timeouts); build OK. knip: 20 unused files, the known
  baseline.

### 6. Risks

- The tuned numbers are a model. 8+ parallel requests on one table may not keep `a` and `b`
  (locks on a shared parent contract, the browser's connections per host, the org's degree of
  parallelism), and 24 in flight may raise 429s. Writes are not retried on 429.
- More, smaller requests mean more partial-failure shapes. CA-24's fix covers the contract groups;
  a partial cost group is reconciled cautiously, as before.
- The client timeline's "first request" is the first `upsert` call, not the SDK send itself; on a
  retry it follows the refresh/verify read.

### 7. What the product owner is being asked

1. Keep `TUNED_CHUNKING` on after the P0.2 benchmark, and approve the P0.3 chunk-size probe, which
   writes test rows to DEV (`17-ADDCOST-SAVE-PERF-PLAN.md` §4 and §5a).
2. Accept the concurrent-edit DIVERGENCE of `CHANGED_COLUMNS_ONLY` (§2.4), or switch it off.
3. Whether a Dataverse admin may act on WS-C findings 6 and 4 (`17-…` §6).

## D76 · Add Cost from Table: new contracts created with their costs in one deep insert (2 Nov 2026) — PROPOSED, flag off

**Status: PROPOSED, built behind `DEEP_INSERT_NEW_CONTRACTS = false`** (`data/addCostSheet.ts`) on
the local-only branch `feature/AddCostSavePerf`. Off by default: the Save sends exactly today's
requests. Not measured live. Needs a live DEV run and product sign-off before it is switched on.

### 1. Why

On the M save (D75 §1), the new contracts' costs (stage 2b) wait for the contract `CreateMultiple`
(1.4 s), then take 556 ms. Removing that serial hop is the only client lever on M's critical path.

### 2. Evidence (feasibility)

- **Deep insert is documented for a single create only.** Microsoft Learn, "Create a table row using
  the Web API", section "Create related table rows in one operation": creating related rows as
  navigation-property values "is known as deep insert", one "atomic operation [that] succeeds or
  fails entirely"; "The URIs for the related entities created aren't returned."
- **`CreateMultiple` with nested Targets is not documented** (the CreateMultiple reference, the
  bulk-operations and optimize-performance pages, and the plug-in and troubleshooting pages say
  nothing about related rows). It was not used.
- **The SDK forwards the body unchanged** (`@microsoft/power-apps` 1.3.1: `createRecordAsync` →
  `createDataAsync` → `JSON.stringify` into a Blob, sent through the host's `sendHttp` with a
  BatchInfo header and `Prefer: return=representation`). What the host does with nested arrays is
  unknown until a live run.
- **The navigation property** is `vsb_capexcost_Contract_vsb_capexprojectcontract` (one-to-many,
  referencing attribute `vsb_Contract`, Cascade delete), from
  `ProjectDocs/_extracted/VSBCloud/customizations.xml`.

### 3. What was built

- Pure `deepInsertPlan` (`data/addCostSheetBulk.ts`), run on the targets as sent (after phase 0's
  retry flip). Each new contract with stage-B rows becomes a group; nested rows keep their id and
  every field, including the owning-BU bind (rule 4), and lose `vsb_Contract@odata.bind` (the
  parent links them). Today's path is kept when there are more than `DEEP_INSERT_MAX_CONTRACTS` (8)
  groups, a group has more than `DEEP_INSERT_MAX_COSTS` (24) rows, or a stage-B row is not new.
- A new operation (1') `contractsDeep` starts with (1) (now only the flat contract rows) and (2a);
  (2b) becomes empty.
- Sender `deepInsertContracts` (`data/bulkSend.ts`): one POST per new contract, all at once, each
  through the save gate and meter. It validates first (`BulkValidationError`, nothing sent). On a
  tab's first deep insert it reads the nested cost ids back; a missing row, or a failed read, throws
  `DeepInsertError` with `childrenMissing`, so a host that drops the nested array cannot leave a
  contract with a total and no costs.
- Reconcile: each POST is atomic, so `DeepInsertError.landedIds` is exact; a landed contract is
  compared, a failed one left out; no `landedIds` leaves them `unverified`.
- Session flags: `vsb.addCostSheet.deepInsertUnavailable` (any failure; the rest of the tab takes
  the `CreateMultiple` path with the same ids) and `vsb.addCostSheet.deepInsertConfirmed` (a fully
  read-back success; later saves skip the read).
- Log: step `upsert new contracts with their costs (deep insert)`, entry
  `(create N req deep insert [ms, …])`. The count includes the read-back on success.

**DIVERGENCE (flag on only; request shape and write order).** The canvas creates the contract, then
each cost row. Here a new contract and its new cost rows are one POST. Rows, columns, ids and owning
BU are the same.

### 4. Expected (inferred, not measured)

M's critical path becomes the slowest deep POST: about 1.4 s + `b_deep × k` (k nested rows of the
largest new contract). Net gain about 0–0.5 s for small new contracts, about zero or negative near
24 rows (hence the cap). `b_deep` is unknown: deep-insert children run as separate Create
operations and may be slower per row than `CreateMultiple`. The first deep insert per tab adds one
read (likely 0.2–0.5 s). **D76 alone does not reach the 766 ms target**; the 1.4 s contract create
remains the floor.

### 5. Tests

UT-ACDEEP-001…016 (`addCostSheetBulk.deep.test.ts`) and 020…027 (`addCostSheet.deep.test.ts`),
13 mutations killed. UT-ACDEEP-014 and 021 pin that the flag off sends exactly today's requests.

### 6. To confirm on DEV before switching it on (flag on, a test project)

- the host forwards the nested array; Dataverse accepts client-minted ids and
  `owningbusinessunit@odata.bind` on nested rows; a nested row without its contract bind is linked;
- the log shows the deep-insert step and no `upsert costs (new contracts)` step; a second save in the
  same tab makes no `check existing vsb_capexcosts` read;
- a forced failure makes the tab fall back to `CreateMultiple` with the same ids;
- `b_deep`, then tune the two thresholds (both PROVISIONAL).

### 7. Alternative if the host refuses nested payloads

A Dataverse Custom API (a plug-in that creates the contracts and their costs in one transaction).
It would also give the all-or-nothing save KNOWN-RISKS asks for. Cost: a C# plug-in assembly, a
Custom API definition in the VSBCloud solution, a new data source (`pa` CLI), admin deployment and
ALM; several days, outside this repo's client-only scope.

### 8. What the product owner is being asked

Approve the live DEV test of §6, then decide whether to switch the flag on. Treat the flag like
`BULK_SAVE`: a live product decision.

## D77 · Add Cost from Table: optional background Save (2 Nov 2026) — PROPOSED, flag off

**Status: PROPOSED, built behind `BACKGROUND_SAVE = false`** (`features/cost/costing/backgroundSave.ts`)
on the local-only branch `feature/AddCostSavePerf`. Off by default. Not run live. Product decision.

### 1. The divergence

The canvas keeps `cmp_Costs_PopUpLoading_CostDescriptionAddCostFromTable`
(`locIsVisiblePopUpSpinner`, "Please wait, saving costs...") up until the Save has finished, then
navigates. **DIVERGENCE (rule 8), flag on only:** the code app navigates back to DEVEX/CAPEX as soon
as `prepareSheetSave` accepts the sheet and finishes the Save in the background. The flag restores
the canvas order; tests pin both halves.

### 2. What the user sees with the flag on

- DEVEX/CAPEX at once, with the cached pre-save book and a NEW status toast "Saving the cost table
  in the background..." (`data-testid` `add-costs-background-save-status`, aria-label = the text).
  No optimistic patch: `applied` exists only once the Save resolves, so the book is patched then
  (success) or refetched (failure).
- Every Cost write on that project stays greyed (the CA-15 lock: the mutation stays pending under
  `costWriteKey(projectId, 'add-cost-sheet')`). CAPEX's existing line "Please wait, a change started
  on another screen is still being saved..." shows too.
- Closing the tab asks first (the shared `beforeunload` hold, `holdBeforeUnload`).
- A sheet opened meanwhile is locked (grid inert; Add, Delete, Copy, Cancel disabled) and re-read
  when the Save settles.
- Success: the unchanged `onSuccess` patch, then a NEW toast "The cost table has been saved.".
- Failure: the book and totals are refetched (the cache rolls back to what landed), an open sheet is
  re-read, and the existing CA-15 error toast shows with the mapped failure text. The sheet's edits
  that did not land are lost: the user reopens Add Cost from Table (a fresh read; landed rows are
  updated, not duplicated) and re-enters the rest.

### 3. Flag off

`mutateAsync` gets the same arguments (no `background` key); no hook branch runs; navigation, the
banner and the same-sheet retry behave as before (UT-ACBG-020…022, 040…043).

### 4. Components

`Notify.progress(message, {testId}) => done()` (a spinner toast with no Dismiss) and
`components/beforeUnload.ts` `holdBeforeUnload()`, which `useBeforeUnload` now delegates to. Neither
is re-exported from `components/index.ts` (no new knip findings).

### 5. Expected (inferred)

Perceived time, click to DEVEX/CAPEX visible: prepare + navigate + paint, tens of ms with a cached
book; it would meet the target **for perceived time only**. Server time, the request count and 429
exposure are unchanged; the saved values appear at the same moment as today. The D75 client
timeline ends at the paint, so with the flag on its line has no "first request→resolved" part.

### 6. Tests

UT-ACBG-001…007 (`backgroundSave.test.ts`), 010…015 and 020…022
(`useSaveAddCostSheet.background.test.tsx`, jsdom, real QueryClient), 030…033 and 040…043
(`add-costs-from-table/Screen.background.test.tsx`); 12 mutations killed.

### 7. What the product owner is being asked

1. Enable `BACKGROUND_SAVE`? The trade: DEVEX/CAPEX shows before Dataverse has the rows, and a
   failure loses the edits that did not land.
2. Wording of the two NEW texts (rule 7): "Saving the cost table in the background..." and "The cost
   table has been saved.".
3. The double status on DEVEX/CAPEX (the toast and CAPEX's own `writeRunningElsewhere` line): keep
   both, or suppress one?
4. Should the lock and status also cover the deferred background deletes (D51 §11.14–§11.16), which
   finish after the mutation resolves (as they do with the flag off)?
5. Other tabs do not see the lock (unchanged, but more likely to matter when the user leaves sooner).
   Related, existing and not caused by D77: CA-25 (a sheet opened during another Cost write keeps a
   snapshot read mid-write).

## D78 · Feature2810 merged into RounakDev1; the Add Cost from Table logs follow the request-log format (2 Nov 2026) — PROPOSED

**Status: PROPOSED, local branch `merge/Feature2810`, not product-approved.** Requested by the user: merge
`origin/Feature2810` (Shakti Singh Rajput, `b2ad018` + `782076a`) into `RounakDev1`, keep every RounakDev1
behaviour of the Add Cost from Table Save, and make its console lines follow Feature2810's request log
(D72, D74; CONVENTIONS rule 23).

### 1. What the merge brings
Everything in `b2ad018` (131 files): the Playwright parity suite (`e2e/`, `@playwright/test`, not part of
`verify`), the Application Settings parity fixes (D64, D68, D69, D71), numbers by browser language (D70), the
request log (D72, D74), the "Show all years" switch (D73), and, confirmed with the user before the merge,
D62 (Add Cost from Table as a right panel), D63 (no footer strip), D65 (hover hints), D66 (Cluster Check
List parity), D67 (no Apply bars), plus the shared `ExpandChevron`, the admin page title in the header, the
test-file moves, CONVENTIONS rule 23 and AGENT-GUIDE item 7.

**Decision numbers.** The Feature2810 commit message cites "D56–D68"; in the file they are **D62–D74**
(renumbered in its own merge of master). This file uses the file's numbers. The only text conflict was here:
both sides had appended after D61; the resolution keeps D62–D74, then D75–D77, with no text dropped.

**Removed after the merge:** `src/resolve.mjs`, a merge-conflict helper script committed into `src/` by
mistake (not app code; nothing imported or ran it), on the user's instruction.

### 2. Overlaps checked by hand (files both branches changed)
| # | Overlap | Finding | Done |
|---|---|---|---|
| 1 | D62 right panel vs the Save's client timeline (D75 P0.1) | The CAPEX paint mark fired only when its grid became visible. It works today only because the two routes' elements differ (`<CapexCostsScreen/>` vs a fragment), so `back()` remounts the CAPEX screen. Keeping that screen mounted under the panel, the obvious later optimisation, would have turned every timeline into a 10 s "not painted" line. | `useSavePaintMark` (new) also re-runs on the location key; UT-ACPERF-050…052; mutation caught |
| 2 | D62 vs the background Save (D77, off) and the saved-state-at-once patch (D51 §11.19) | No change needed: the Add Cost screen already unmounted on `back()` before D62, and the hook-level `onSuccess` (patch, refetch, background follow-up) does not depend on the screen staying mounted. | Pinned by the existing UT-ACBG-*, UT-ACSHEET-QUERY-* |
| 3 | D73 one-year view vs the Save's prepare and timeline | No change needed: `SpreadSheet` writes a one-year edit back into the full grid (`fromView`); `onDataChange`, Copy Table, the read-back and `prepareSheetSave` always get every year. | Pinned by UT-ADDCOST-VIEW-* |

### 3. The log alignment (no behaviour change)
- `emitSaveLog` prints every summary as `[VSB] ACTION …`: the save, failure, prepare, background-deletes,
  book-patch failure, client timeline and CAPEX panel lines. The builders stay prefix-free
  (`SAVE_LOG_PREFIX` is added in `printReport`); the collapsed groups are unchanged.
- The 501 fallback warning (`bulkSend.ts`) and the CAPEX panel busy lines (`useCostBook.ts`) go through
  `logAction`, which gains an optional `warn` level.
- **Bulk requests are DATA lines** (D72 had listed them as HTTP-only): each `CreateMultiple` /
  `UpdateMultiple` request and each deep-insert POST is one `[VSB] DATA` entry with its rows, timed inside
  the gate like its HTTP line. A bulk action answers `{ success: false }` rather than throwing, so the entry
  takes ok / FAILED from the result and counts rows only when it landed.
- **Readable action names** (`app/queryLog.ts` `actionName`): "Add Cost from Table save" (was
  `Write ["cost-write","<project guid>","add-cost-sheet"]`), "Cost write (<family>)" for the other Cost
  writes, "Add Cost from Table load (category N)". No project GUID in these names.
- **The deferred deletes are their own ACTION**, "Add Cost from Table deferred deletes", opened with the
  first deferred batch and closed when the last one settles (FAILED, as a warning, if a batch failed). The
  name is deliberately not "background deletes", which is the D59 outcome line's wording: a first version
  used it, and a console filter (and five tests) then matched two different lines.
- Tests: the shared `src/test/logLines.ts` (`logText`) replaces per-file prefix stripping (rule 17);
  UT-SAVELOG-020…023 now pin the prefix; new UT-REQLOG-ACS-001…003 and 010…014, UT-ACDEEP-030. Mutation
  checks: 8 of 8 caught, every file restored byte for byte.

### 3a. Independent review, and its fixes
A fresh reviewer read the follow-up commits and the four auto-merged files: no high or medium defect;
the logging changes no write, order, result or error, and the deferred-deletes counter balances on every
path. Fixed from its low findings:
- **Record ids in DATA failure text** (rule 23): Dataverse fault text can name a row; `logData` now replaces
  every GUID with `<id>` (`redactIds`), which also covers the older `loggedCall` path. A bulk action's
  plain `{ message }` error now gives its message instead of "request failed". UT-REQLOG-ACS-020, 011.
- **The sheet closed on a click beside it** (from D62): the panel is not `dirty`-guarded, so a backdrop
  click dropped every unsaved edit; the canvas scrim never closed the pop-up. The panel now passes the
  shared `keepOpenOnOutsideClick` (✕, Cancel and Escape still close it). UT-ADDCOST-PANEL-001, 002.
- Test gaps closed: the counter on the path where the Save waits for its deferred deletes
  (UT-REQLOG-ACS-015) and the remount path `routes.tsx` uses today (UT-ACPERF-053).
- Mutation checks for these: 3 of 3 caught.

### 4. Open
- **Escape inside a sheet cell** (live check): Escape still closes the panel, as on every other panel. Whether
  an Escape pressed while editing a cell also reaches the panel (and so drops unsaved edits) needs a browser.
- **Per-row fallback writes** after a 501 (`upsertEachRow`) still show as HTTP lines only, with no DATA entry.
- **Not seen live yet** (CONVENTIONS rule 23): the new DATA, ACTION and deferred-deletes lines must be
  checked in a real Save on DEV through `pac code run` before this counts as done.
- Overlapping actions still both count the requests made meanwhile (D72: "a trace, not an invoice"); the
  deferred deletes can still carry a reload's id beside their own.
- The failure summaries of the save log stay at info level, as before; only the request log's own lines
  (DATA FAILED, ACTION FAILED, ERROR) are warnings or errors.
- Everything from Feature2810 keeps its own PROPOSED status (D62–D74).

## D79 · Land Lease parity fixes from the 3 Nov 2026 Playwright run (3 Nov 2026) — PROPOSED

**Status: PROPOSED, branch `feature/LandLeaseParity2`, uncommitted, not product-approved.** The user asked to
fix the Land Lease parity findings (`E2E-PARITY-REPORT-LANDLEASE-2026-11-03.md`) in the code app, and chose for
each group below. Everything is in `features/cost/periods/` unless named.

### 1. Text sizes, weights and colours: the canvas values (report section 1)
The code app drew every Land Lease size about half a point larger, to make up for the canvas's wider Open
Sans (recorded only in comments, no decision). The canvas values are now used:
- the column headers are `gblAppSizes.Font.Small`, 10 pt (was 10.5);
- the row values are `ExtraExtraSmall`, 8 pt (was 8.5), in `Label.Color` `palette.black` #0b0b0b (was the inherited #000);
- the panel captions are `Medium`, 11 pt (was 11.6).

Weights and colours, from the canvas YAML and the measured run:
- Start Date and OTP cells are Semibold (`leaseCellWeight`, LL:990 and LL:1592).
- The Duration, Distribution Frequency and Allocation asterisks are Bold (LL:2697, 3736, 4011); the others stay Semibold.
- The footer hint is `FontWeight.Lighter` (100), as is the Area caption (LL:4460).
- The toggle captions are rgb(36, 36, 36), the modern `Toggle@1.1.5` label colour.
- The disabled Save caption is #595959 (was #605e5c).
- The toggles and the One-Time payment buttons are 10 px further left.

Spacing, from the re-run:
- The panel columns' gap is 12 px (was 13) and the toggle rows 30 px (was 29). The run measured exactly 76 px between canvas
  captions; 13 px drifted 1 px a field. Toggles stay 42 px apart.
- The footer hint is 7 px higher, 6 px above the Save caption as on the canvas.

Not changed:
- the panel title, still 12.7 pt, and the error text, still 8.5 pt (the run flagged neither);
- the delete pop-up's 15.6 / 15.4 px text: it comes from the shared `ConfirmDialog` `canvasFooter`, which six screens use, and
  needs its own decision.

### 2. Validation V1–V3: canvas behaviour, the earlier behaviour kept as a twin
`LEASE_INPUT_MODE = "canvas"` (`landLeaseRules.ts`); `"trimmed"` is the code app's earlier behaviour, one flag
away. In canvas mode:
- **V1:** a lone space is not blank (Power Fx `IsBlank(" ")` is false), so it shows the field's format
  message and Save stays off.
- **V2:** `"1."` is a number (`Value("1.")` = 1). It is accepted and written as 1; the write plans read
  numbers the same way.
- **V3:** a leading space fails the Year and Due Date formats (`IsMatch` reads the raw text).
- **Clause A, the same V1 rule:** a description of `" "` is not blank, so it does not block Save, as on the canvas
  (UT-LEASE-052). The validation re-run found this last difference.

The shared `domain/numeric.ts` helpers are unchanged, so other screens keep their behaviour. This is a
`DIVERGENCE` from the earlier build, not from the canvas. Tests: UT-LEASE-041…048, 052. Validation re-run: 0 differences
on 130 inputs.

### 3. V4: a Year change clears the custom inflation % (canvas defect, reproduced)
A read-only canvas probe confirmed the cause. `txt_…_InflationProfile_1.Value` (LL:4616) references the
Inflation Start Year, so the modern TextInput re-evaluates on every Year change. The typed % is dropped and
the box goes back to the stored profile, or blank. The Save gate needs the % (clause E), so Save goes off.

The code app now does the same: `inflationProfileResetsOnYearChange`, UT-LEASE-051, reproduced as a `SOURCE
DEFECT`. Product question: keep the reproduction, or keep the typed % (a one-line change in `LandLeaseScreen.tsx`).

### 4. Accessible names and hover text (X1, X2)
- **X1:** the Duration years, Duration months and Distribution Frequency dropdowns now carry the canvas
  `AccessibleLabel`s "Year", "Month" and "Month" (`LEASE_ACCESSIBLE`, UT-LEASE-049).

  This changes three existing aria-labels. The user approved it; rule 16 says the canvas `AccessibleLabel`
  wins. The two "Month" labels are the same on the canvas too.
- **X2:** a period row shows its description on hover (`title`), as the canvas row does.

### 5. Not changed, recorded
- **Test ids built from names (CA-29):** left as they are, on the user's decision. Changing them would break
  the tests and the parity suite that key on them.
- **CA-27 deletes:** fixed, see `01-BUGS-FOUND.md` CA-27.
- **CA-28:** explained (late host metrics), and the test fixed. It also led to the query-key GUID fix in
  `app/queryLog.ts`, which affects every screen's load lines.
- **Still open from the report:** X3 (allocation order), X4 (a PV module in "all WTGs"), X5 (later periods not
  shifted), X6 (frequency not carried over).


## D80 · One-hour parity harness for any screen, Canvas vs code app (3–4 Nov 2026) — PROPOSED

**Status: PROPOSED, branch `feature/ParityHarness`, uncommitted, not product-approved.** The user asked for every parity check
(functional, UX, UI, data) of one screen to run within an hour, and for the harness to work for any screen, not only Land Lease.
Plan and design: `ProjectDocs/app-docs/e2e/PARITY-ONE-HOUR-PLAN.md`. Code: `ProjectCosts-CodeApp/e2e/harness/` and
`e2e/screens/<slug>/` (Land Lease and a first OPEX manifest).

### 1. What it is
- A screen is a manifest (`e2e/screens/<slug>/manifest.ts`, checked by `validateManifest`). The six generic lanes (visual, UX,
  validation, gates, flows, platform) read it, so a new screen needs a manifest, not new specs.
- Lanes run side by side: three on the Canvas, two on the code app, then the two write lanes. Facts are recorded per app and
  compared offline; a full run keeps the Canvas facts as the reference for a later compare-only run.
- The test project is asked for at the start of each run and lives only in environment variables (never in a file). The
  write lanes run only with `PARITY_WRITE=1` and delete every `PW-` row they create.
- `npm run parity:sweep` removes the `PW-` rows of a run whose own cleanup failed (`PARITY_SWEEP_DRY=1` only lists them).
- The code app exposes an idle hook (`window.__vsbIdle`) only when the harness sets `localStorage __vsbE2E`, so waits ask the
  app instead of polling the page.

### 2. Live runs on DEV (Land Lease, 3–4 Nov 2026)
| Run | Time | Result |
|---|---|---|
| 1 | 45 min | harness defects: serial lanes, budget as a failure, wrong frame for the write cleanup (left 14 `PW-` rows, swept 4 Nov) |
| 2 | 60 min 17 s | over the hour: Canvas validation read every message with its own lookup (23 s per input) |
| 3–8 | 31–48 min | each fixed one more harness defect (panels read too early, clipped command chosen, row selection timing) |
| 9 | 30 min 1 s | clean: no harness failure, no flaky test, no data or flow difference beyond the two known ones |
| 10–11 | 33 min / 3 min | a flaky row click (rows not drawn yet); the Canvas player stuck on "Fetching your app" (preflight now reloads once) |
| 12, 13 | 29 min 52 s, 32 min 30 s | clean |
| mutation proof | 13–19 min (compare mode) | 6 of 6 caught after two fixes: a gate mutation that hid two others, and a text window that cut the panel's top fields |
| 16 | 37 min 10 s | after the §3 fixes: **new 0** (was 64), known 2, artefacts 58 (icon-font glyphs and the Share-of-Revenues font width only), no lane over budget (canvas-B 21 min of 20, inside the 20 % margin: the player was slower today), Canvas reference promoted. 3 flaky (passed on the re-run): the smoke pair (an aborted player script counted as a failed call, classified since, §3) and one Dataverse read (`country-inflation`) that hung 90 s at the host |

The fixes are listed in file 13 (D80 entry). After run 15 the only failing check left was a real gap, CA-30, plus the 64
visual differences of section 3.

### 3. Findings, and what was done with them (4 Nov 2026, on the user's "Proceed for fixes in the Code Apps for the LandLeaseScreen")

The 64 "new" visual differences of runs 9–15 came from six causes. Four were code-app differences and are fixed; two were
the harness measuring the two apps differently and are fixed in the reader. Each is in file 13 (section H and the D80 entry).
**Run 16 (4 Nov 2026, 37 min 10 s) confirmed all of them live: 0 new differences**, the command captions at the Canvas's
exact x (263 / 418 / 527 / 708 / 771), the dropdown values rgb(36, 36, 36), the pop-up title 14.6667 px, the Description
asterisk captured at weight 600, and no unlabelled control in any state (CA-30).

| Cause | Rows | Where it came from | Done |
|---|---|---|---|
| Command bar captions 9–17 px further right (4 px more per command) | 30 | Fluent v9 draws a command's icon in a 20 px box; the PowerCAT bar (Fluent v8) in a 16 px one. The 3 px pull of the first command (PO, 21 Oct 2026) compensated for the 20 px glyph inset | **Fixed, shared:** `components/commandRow.ts` sets the icon box to 16 px and drops the 3 px pull, so the caption pitch is the canvas's (`textWidth + 40`) and the first icon box and caption land on the canvas's x (239 / 263). Every PowerCAT-replacement bar changes with it (CommandBar, OPEX, Land Lease, Contracts, Admin Cost); re-measure the other screens in their next parity run |
| Panel dropdown values `rgb(0,0,0)` against `rgb(36,36,36)` | 10 | This app's theme maps `colorNeutralForeground1` to `palette.neutralPrimary` (#000); the canvas `DropDown@0.0.45` is a modern control and draws its value in Fluent's stock #242424, as the toggles D79 already corrected | **Fixed (Land Lease panel):** `.fui-Dropdown__button` in the panel skin uses `MODERN_TEXT` (#242424), the one constant the toggle captions use. A disabled dropdown keeps #bdbdbd |
| Panel dropdown values about 13 px further right | 12 | A harness artefact: the Canvas value is a native `<select>`, which the reader placed at its BOX; the code app's value is read by its text range | **Fixed (harness):** `selectValuePageTexts` places the value where its text starts (after the border and padding, centred), UT-PHREAD-DOM-006 |
| Delete pop-up title / description 15.6 / 15.4 px against 14.6667 px | 2 | D49 §1 had enlarged `canvasFooter`'s sizes so Segoe UI filled the width of the canvas's Open Sans; the live canvas renders `Size: =11` | **Fixed, shared (one caller):** the `canvasFooter` title and description keep the component's own 11 pt (rule 6); the 20 px line height stays. Only Land Lease uses `canvasFooter` |
| Description asterisk weight 700 against 600 | 4 (plus 56 "artefact" rows) | A harness artefact: the code app draws the Description `*` with CSS `::before`, which no text node carries, so the n-th `*` of one app paired with the next `*` of the other | **Fixed (harness):** `collectPageTexts` reads a `::before` / `::after` whose `content` is a quoted string as a text, placed from its own computed style (UT-PHREAD-DOM-004, 005). The `common-asterisk` artefact rule stays for screens not yet measured |
| `new-period-panel`: Add Contract Type grey and Add Period / Edit / Delete black, the canvas the other way round | 4 | A **behaviour** difference, visible as colours: the canvas "Add Period" arm (LL:396) blanks `locSelectedLandLeasePeriod` and keeps the cost and the sub-account, so while that panel is open (and after its Cancel) no row is selected. The code app kept the row | **Fixed (reproduced):** `leaseSelectionOnAddPeriod` (UT-LEASE-SEL-006, UT-LLUI-017). Edit blanks and re-sets the period, so it keeps the row, as before |

Also done: **CA-30** (the `DateInput` calendar button's identity, `01-BUGS-FOUND.md`), the last failing check.

Not changed:
- **Possible canvas defect, unconfirmed:** a Canvas row click stores the gallery's Selected card (LL:1762), and Edit / Delete
  need it to be the row's own card (LL:347, LL:367). A user who opens card A, then card B, then selects a row of A may get
  Edit / Delete disabled. The harness met this state; it is not yet confirmed as a user path.

Two harness fixes after run 16, from its three flaky tests (not yet run live):
- `lib/ui.ts` `benignFailure`: a `net::ERR_ABORTED` on a `content.powerapps.com` resource is the player cancelling its own
  request when it navigates on to the app, reported under `hostOnly`, not a failed call (UT-PHPROB-001, 002). It had failed
  the smoke test once, and its fresh worker then sat on the player's splash screen for the 6-minute fixture timeout, which
  failed the `[VSB]` log test too.
- The Land Lease `tidy` waits for the app to be idle before it clicks (after a save the code app's write status is a modal
  overlay for a while: four 10-second click timeouts and reloads in the write lanes), and closes a pop-up only through a
  Cancel a user can see (one reload after the Escape had already closed it).

### 4. Open
- Acceptance: three clean full runs in a row (runs 12 and 13 so far; run 16 had no failure after its re-run pass but 3
  flaky tests) and the mutation proof (done: 6 of 6, 4 Nov 2026). Whether a run with flaky-then-passed tests counts as
  clean is the user's call. **Decided 4 Nov 2026 (user):** run 16 accepted; no further screen before the commit;
  committed as `c9b791d` + `5af7c05`, fast-forwarded into `RounakDev1` and pushed.
- The OPEX manifest is a draft and has not run live.

## D81 · The Project Management app's cloud flows in the code app (4 Nov 2026, in progress)

**Instruction (user, 4 Nov 2026):** add the VSBCloud solution's Power Automate cloud flows that the Project Management
app needs to the code app, with best practice and the connection references handled first. This supersedes the
"left out" lists of D25 (the Draft-reset cancellation), D27 (the module-permission flows) and D29 (the approval flows).

**Design and inventory:** `ProjectDocs/app-docs/16-PM-FLOWS-IN-THE-CODE-APP.md`. In short:
- Six flows are called live by the PM canvas app, all solution-aware instant flows with the Power Apps V2 trigger, all
  present in VSBCloud_Dev (one, `Perform Request of Check List Approval Cancellation`, is not in the 1.21.709 export).
  They are added with `pa app add flow --flow-id` (Power Apps CLI 1.2.0), which generates a typed `<Flow>Service.Run`
  and a `shared_logicflows` entry per flow in `power.config.json`; the flow starts under the signed-in user, as in canvas.
- The server-triggered flows need nothing; the Button-trigger child flows cannot be called from an app.
- **Connection references** are solution components bound per environment; all 12 are Active in DEV and, except the
  unused Power Automate Management one, bound to healthy connections of the service account. The flows' actions run
  through them (`runtimeSource: embedded`).

**State (4 Nov 2026, evening):** branch `feature/PMFlows` off `RounakDev1`, uncommitted. Four flows added (check list
approval, gate approval, gate approval cancellation, check list approval cancellation); `check:power` 93 registered,
0 problems (it now checks the flows too). **Wired, unit-tested, not yet run live:**
- `data/flows.ts`: the four typed wrappers (the one positional mapping), logged as `[VSB] DATA execute flow <name>`,
  a failed call thrown (UT-FLOWS-001…005).
- `data/usePlanWrite.ts` `PlanJob.then`: a cloud flow between the canvas's writes, one job, one progress, one refresh
  (UT-PLANWRITE-006…008).
- Check List: Request Approval (both modes: pre-flow patch → flow → `runid`-gated write-back / note), Cancel Approval
  Request (patch → flow with the 13-field record → note) and the row ✕ (flow → refresh); the D29 `EXCLUDED` states are
  gone (UT-CHKLST-077…081, UT-CHKLST-904/907/907b/913).
- General Data: the save is head (Patch #1, #2) → the Draft gate-approval cancellation flow when the start cluster
  changes while that approval runs (`IfError(…, false)`: a failure is logged and the save goes on) → tail; D25's refusal
  and its text are gone (UT-GDATA-045, 083, 903). DIVERGENCE: the gate record comes from the project's own country
  and technology, not the canvas's cross-country `LookUp`.
- `typecheck`, lint (baseline) and the affected suites pass; the full `verify` runs before the commit.

**Two flows blocked:** `Request Module Permission` (Approvals, Mail and Office 365 Groups) and `Request permission
cancellation` (Mail) have those connections set to *Provided by run-only user* (`invoker`) in DEV, which neither the
CLI nor a code app can supply. Both flows are owned by the *Azure VSB Cloud Flow Service User* (the `pac` profile's
account). **Needed:** switch them to the solution connection references (`16-PM-FLOWS-IN-THE-CODE-APP.md` §3b), then
the two adds run and the Generators wiring follows (§5). A live test sends real mails / approvals and needs an agreed
test plan (§7).

**Open:**
1. The `invoker` → `embedded` change on the two Generators flows (owner action in DEV; the mails and approvals of those
   flows then go through the service account's connections, as the other four flows' already do).
2. The live test plan: which project, which approvers, who receives the mails and Teams cards.
3. ~~Whether the General Data Draft-reset cancellation (D25) is wanted now that the flow is callable~~ — built in D81 on
   the user's "proceed" (4 Nov 2026); the first live test confirms it.

## D82 · master merged into RounakDev1, then master fast-forwarded (4 Nov 2026)

**Why a merge commit:** `master` had moved by six commits since RounakDev1 branched at `47011d8` (all 3 Nov 2026):
`23f4f78` Finance Screen is Completed with Fabric Dependency (Sourabh Kumar), `f000dbd` Cluster Checklist has been
Completed still Cloud flows Pending (Tanya Amera), `5271005` fix(pm-checklist): canvas parity for the cluster checklist
rows, stepper and panels (Tanya Amera), `260fb5b` Cluster Checklist Screen and UX fixes in project management screens
(Sourabh Kumar), `e723743` a merge commit (pm-cluster-list into pm-finance), `73e4cc6` Small fixes. A fast-forward of
master to RounakDev1 (D79–D81, five commits) was therefore impossible, and master's history already held a merge commit.
On the user's instruction ("commit, push and merge these changes into master with the required changes") origin/master
was merged into RounakDev1 on a scratch branch, verified, and both branches were fast-forwarded to the merge commit.

**Overlap:** 9 files changed on both sides (the checklist screen's rules / hooks / Screen / ProjectStates / Screen.test,
the General Data rules / hooks / Screen, `data/generalData.ts`). Seven auto-merged; two conflicted, both in the Request
Approval button of the checklist panel and its test:
- master: the canvas arrow icon, the selected cluster's name as hover text (PO, 3 Nov 2026), the button still disabled
  ("Cloud flows pending");
- RounakDev1 (D81): the button enabled by the comment gate and wired to the flow.
- **Resolution:** both — arrow, hover text, the D81 gate and click. UT-CHKLST-904 pins the "Draft" hover text too.

Checked after the auto-merge: `ClusterActions` keeps the D81 `cancelApproval` prop (master's ProjectStates restyle
touched other lines), no `EXCLUDED` reference remains, master's `patchRow` optional success text and the dropped
"Cluster data … will be saved." bar (PO, 3 Nov) coexist with the three new flow jobs. The 3 Nov decisions recorded in
master's code comments (municipality search from the first letter with a 5,000-row page and no `DelayOutput`; the four
page-lock sections with no project) are now in RounakDev1 and listed in file 13 (section B).

**Result:** merge commit `4f91c41` (parents `6c11447` RounakDev1 and `73e4cc6` origin/master), then `b517659` with this
record and the file 13 rows. `npm run verify` on the merged tree before the commit: `check:power` 93 registered, 0 problems;
typecheck, lint and both gates clean; 220 test files, 5,158 tests passed (3 todo); build OK. `RounakDev1` and `master`
were fast-forwarded to `b517659` and pushed (4 Nov 2026); the scratch branch was deleted. Deployed to DEV the same
afternoon (D83).

## D83 · DEV push of `master` `b517659` (4 Nov 2026)

**What was done.**
- **Deployed.** `master` = `RounakDev1` at `b517659` (the D82 merge tip) went to app `807a2fba-665c-40f3-b158-ffe822aa7da4`
  ("Project App", `vsb_projectapp_2f794`) in VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`) at 13:43 on 4 Nov 2026,
  on the user's instruction "Now Build this Application & push this to DEV Environment." It supersedes the `644b486` build
  (D55, 28 Oct): 81 commits, D56–D82 — the CAPEX panel bulk Save and parallel Delete (D56), Revenues and Finance on the
  Fabric SQL sources (D57, `23f4f78`), the Cost busy indicators and readable logs (D58–D60), the contract panel (D61),
  the D62–D69 UI passes, the Add Cost from Table Save performance wave (D75–D77) and the Feature2810 merge (D78), the Land
  Lease parity fixes (D79), the shared command-row and dialog fixes and CA-30 (D80 §3), the four PM cloud flows (D81),
  the 3 Nov cluster checklist and General Data parity commits (D82), plus the PM screens and the Application Insights
  client that came through master (`47b1d39`; it starts only when `vsb_ApplicationInsightsConnectionString` has a value).
  The parity harness itself (D80) lives in `e2e/` and is not in the build.
- **Pushed with the npm CLI**, as D55: `npx -y @microsoft/power-apps-cli@1.3.0 app push --non-interactive` (connector
  sources with connection references; the app record, name and id were kept; "App pushed successfully" after 60 s;
  `pac canvas list` shows "Project App" modified 4 Nov 2026). It is the first DEV build that carries the four
  `shared_logicflows` connection references of D81 in `power.config.json`.
- The CLI rewrote `power.config.json` with LF line endings and nothing else (`git diff --ignore-cr-at-eol` empty);
  the file was restored with `git checkout`, so the tree holds no code change.

**Checklist (CONVENTIONS "Before pushing to DEV").**
1. **`npm ci`:** passed. The user stopped `pa app run` first (Vite holds `esbuild.exe` and the rollup binary, which
   would have broken the install; the agent must not end the user's processes). `npm audit` reports 5 findings in the
   committed lockfile (3 moderate, 2 high); the lockfile was not touched for a push.
2. **`check:power`:** 93 registered, 0 problems.
3. **`npm run verify`:** exit 0 on `b517659` — typecheck; lint with pre-existing warnings only; labels 0 missing; canvas
   C1–C5 all 0; **220 files, 5,158 tests passed, 3 todo** (516 s); build OK (`dist/` 166 files, 24.6 MB).
4. **Hygiene:** no byte-identical files in `src/` except the three generated `*MultipleModel.ts` stubs, waived in D51.
   knip lists **36 unused files against the baseline of 20** (2 Nov, `43a6a73`): the 16 extra are D80's parity-harness
   files, which the runner loads by file name and knip cannot reach from its entry points (`e2e/harness/lanes/*.lane.ts`,
   `common.ts`, `session.ts`, `waits.ts`, `preflight.setup.ts`, `report.run.ts`, `sweep.run.ts`, `runPlan.d.mts`, the
   `e2e/screens/*` manifests and lanes) and the `.d.mts` stubs of the two new scripts. No unused dependency, and
   nothing under `src/` is newly unused. knip needs `PARITY_SCREEN` set (`land-lease`), or it stops when it loads
   `playwright.config.ts`. **Proposed, not done:** a `knip.json` listing the harness entry files, so the baseline is
   honest again.
5. **Local smoke test:** waived for the agent (it cannot drive the browser; a Playwright smoke run was offered and not
   requested). **Owed by the user on DEV:** Project Overview, the five Cost screens, the admin and PM screens, with the
   console open for errors and the `[VSB]` lines.
6. **Environment:** `pac auth list` active profile `ServiceAccount_DEV`; `pac org who` VSBCloud_Dev `be41add6-…`,
   re-checked immediately before the push.
7. **Push:** accepted.

**To check first on DEV.**
- **The flows (D81).** The first open may ask each user to consent to the Power Automate connection. No flow has run
  live yet: the first Request Approval or Cancel is the test plan of `16-PM-FLOWS-IN-THE-CODE-APP.md` §7 (real mails,
  Teams cards and approvals); agree the project and the approvers before it. The two Generators flows are still not
  in the app (D81 §3b, the run-only connection change).
- **The Fabric reads** (Revenues D57, Finance `23f4f78`) against the DEV binding of `vsb_VSBCloudFabricSQL`.
- **The bulk Saves** (Add Cost from Table D75–D77, the CAPEX panel D56): their `[VSB]` save lines (CONVENTIONS rule 23).
- **Application Insights** (`47b1d39`): off unless the DEV environment variable has a connection string.

**Azure DevOps mirror (same day, 14:44).** On the user's "merge these changes to the Azure DevOps develop branch",
`develop` of `https://dev.azure.com/vsbazure/vsbcloud/_git/VSB Cloud Code App` (remote `azure`) received snapshot commit
`a3699fb` (parent `3674054`, the D78 snapshot of 2 Nov). That branch shares no history with GitHub: each sync is one
commit whose tree is `master:ProjectCosts-CodeApp` placed at the repository root (tracked files only, so `.power/schemas`
and `e2e/` are in and nothing git-ignored is) plus Azure's own `README.md`; `ProjectDocs/` is not mirrored. It was built
with plumbing and no working tree (a temporary `GIT_INDEX_FILE`, `read-tree master:ProjectCosts-CodeApp`,
`update-index --cacheinfo` with Azure's README blob, `write-tree`, `commit-tree -p azure/develop`), pushed as
`azure-develop:develop` after three checks: the tree differs from the subtree in `README.md` only, that blob is Azure's,
the parent is `azure/develop`. Result: 217 files changed, +33,524 / −798 against the D78 snapshot, 956 files, the
fast-forward confirmed by a fetch. Credentials came from Git Credential Manager; no PAT was typed or stored. The
procedure is now in CONVENTIONS, "The Azure DevOps mirror".


## D84 · DEV push of `master` `988e175` (4 Nov 2026)

**What was done.** The build of `988e175` (`RounakDev1` = `master` = GitHub) was pushed to VSBCloud_Dev, app
`807a2fba-665c-40f3-b158-ffe822aa7da4`, with `npx -y @microsoft/power-apps-cli@1.3.0 app push --non-interactive`. Against
D83 (`b517659`) it adds the four Project Management parity commits from the team (Team, Planning, Grid Operator and the
shared `FormPanel`, merged by Sourabh Kumar) and the Cost-module functional test-case workbooks (docs only).

**Checklist** (CONVENTIONS, "Before pushing to DEV"):
1. `npm ci`: passed, with the dev servers stopped.
2. `check:power`: 93 registered, 0 problems.
3. `npm run verify`: exit 0, 220 files, 5,159 tests (3 todo), build OK.
4. Hygiene: knip lists 36 unused files, the D83 baseline. The only byte-identical files are the three generated
   `*MultipleModel.ts` stubs (waived, D51).
5. Local smoke test: waived for the agent, as in D83. Owed by the user on the deployed app.
6. Environment: `pac auth list` and `pac org who` show VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`), the
   profile `ServiceAccount_DEV`.
7. Push accepted. The CLI rewrote only the line endings of `power.config.json`; restored with `git checkout`.

**E2E parity:** not run for this push. The user chose to skip it for the docs-only commit. The four PM commits were
covered by `npm run verify` only; no parity run of Team, Planning or Grid Operator was made here.

**After the push (5 Nov 2026):** two more PM commits reached GitHub `master` (`148500d` project list and app header parity,
`29972fa` Team directory entry; merged as `bf472ea`). They are **not in the DEV build** of `988e175`. `RounakDev1` was
fast-forwarded onto `bf472ea` and `npm run verify` passed on it (220 files, 5,159 tests, `check:power` 93/0, build OK). DEV
still runs `988e175` until the next push.

## D85 — Application Settings panel UX fixes: full-screen spinner, cluster list, Save / Cancel hover (5 Nov 2026)

**Status:** built on `RounakDev1`, not committed, not pushed to DEV, not product-approved.

**Root causes**
1. **Spinner sized to the panel.** `FormPanel` rendered its blocking `LoadingOverlay` (`position: fixed`) inside the Fluent
   `Drawer`. The drawer's slide-in motion ends on `translate3d(0, 0, 0)` (`drawerMotions.js`), and any transform makes the element
   the containing block of fixed descendants. The scrim therefore took the panel's width and height. Fix: `portal` on both overlays
   in `FormPanel` (`busyLabel`, `coverLabel`) and on the delete spinners of Admin Contract and Admin Cost. Every Application
   Settings panel uses `FormPanel`, so all of them are covered; the Costs and PM panels share it and get the same behaviour.
2. **Clusters not a list.** The `Select Cluster` group in `DevexCostDrawer` was a plain `div`; Fluent's Checkbox is inline-flex, so the
   short labels ran on. Fix: a flex column (`checkList` in `admin-cost/drawerStyles.ts`).
3. **Hover lost.** The canvas Save and Cancel of every panel set `HoverFillColor` = `hoverButton` and `HoverFontColor` = `themePrimary`.
   `PanelButtons look="brand"` (the Application Settings footer) left hover to Fluent on purpose (`buttonStyles.ts` said so). Fix:
   `usePanelFooterHoverStyles` on both buttons, enabled state only. `brandOutline` itself is unchanged, because the Contracts card buttons share it.

**Interpretation to confirm:** "the hover effect of the popup" was read as the footer Save / Cancel hover. If the owner meant another
hover (a row, an option list, the ✕), say which and it is a follow-up.

**Tests:** UT-SETPANEL-007 and 018 (rewritten: the spinner is outside the drawer), UT-PANELFTR-011, UT-ADCOST-937.
**Improvements log:** `13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md`, Part 2 A.

## D86 — Request Module Permission and Request permission cancellation registered (5 Nov 2026)

**Status:** built on `RounakDev1`, not pushed to DEV, not called from any screen.

After the flow owner switched both DEV flows from "Provided by run-only user" to the solution connection references (D81 §3b), `app add flow` succeeded as the `ServiceAccount_DEV` profile (VSBCloud_Dev):
`483a3074-9166-b822-9e47-a891cafbe68e` (Request Module Permission) and `1a8b4be8-902b-b90c-dcef-1875f75ba7f3` (Request permission cancellation).
`dataSourcesInfo.ts` lost no entry, each flow has its `shared_logicflows` reference in `power.config.json`, and `check:power` reports 95 registered, 0 problems.
**Still open:** the Generators screen does not call them (no wrapper in `data/flows.ts`); no live run, because the flows send mail and approvals.
**E2E parity:** not run for D85 or D86; the user chose to skip it (5 Nov 2026).

## D87 — DEV push of a3056b1 (5 Nov 2026)

**What went to VSBCloud_Dev** (app `807a2fba-665c-40f3-b158-ffe822aa7da4`): `master` = `RounakDev1` = `a3056b1`, with the 4 PM commits of the colleagues
(`148500d`, `29972fa`, merged `bf472ea`), the D85 panel fixes and the D86 flow registration, on top of the D84 build (`988e175`).

**Checklist**
1. `npm ci`: passed (nothing was running on ports 3000 or 8080).
2. `check:power`: 95 registered, 0 problems.
3. `npm run verify`: exit 0, 220 files, 5,161 tests, build OK.
4. Hygiene: knip lists 40 unused files, baseline 36. The four extra are the generated models and services of the two D86 flows, which no screen calls yet.
   The only byte-identical files are the three generated `*MultipleModel.ts` stubs (waived, D51).
5. Local smoke test: waived for the agent. **Owed by the user** on the deployed app, including the D85 checks: a side-panel save spinner covers the whole screen, the
   five clusters of the DEVEX/CAPEX panel list one per line, and Save / Cancel turn light blue on hover.
6. Environment: `pac auth list` and `pac org who` show VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`), profile `ServiceAccount_DEV`.
7. Push accepted (`app push --non-interactive`, CLI 1.3.0). It rewrote only the line endings of `power.config.json`; restored with `git checkout`.

**E2E parity:** not run (skipped by the user). **Flows:** the two new flows are registered and not called; no flow was run.

## D88 — Cost module side panels: full-screen spinner, centred ✕, shared ✕ hover (5 Nov 2026)

**Status:** built on `RounakDev1`, not committed, not pushed to DEV, not product-approved. Follows D85 (Application Settings).

1. **Spinner.** `D85` portalled the spinner `FormPanel` draws itself (`busyLabel`, `coverLabel`). The Cost screens use `WriteStatus`, which rendered
   `LoadingOverlay` in the tree; inside Add Costs from Table's panel and the Capex comments panel that was again panel-sized (the drawer's `translate3d` is the
   containing block of `position: fixed`). `WriteStatus` now passes `portal`, so every Cost save, delete and load spinner is a full-screen scrim in the body.
2. **✕ position.** Fluent's drawer header is a column flex box that puts the title row at the top. The ✕ therefore sat ~2 px below the bar's centre, and ~7 px above it on
   Land Lease (its skin sets the header padding to 0). The canvas icon is centred (`Y: =Parent.Height/2-Self.Height/2`, all Cost panels: Contracts
   `ico_Contracts_RightPanel_NewEdit_HeaderCancel`, Capex `ico_GeneratorData_RightPanel_Form_PvModuleType_Header_Cancel_2`, Add Costs `ico_PopUpConfirmation_BodyHeader_2`).
   New opt-in `FormPanel centerClose` (class `canvas-panel-close-centered`, canvas.css) on all eight Cost panels. Application Settings and PM panels are unchanged on purpose:
   several PM skins are tuned against the current position (Team shifts its header by 4 px).
3. **✕ hover.** One global rule (`.canvas-panel-header button:hover`, translucent white, icon stays white) already applies to every `FormPanel`. No Cost screen overrides it, and
   UT-COSTCLOSE-004 keeps it that way. **Not changed:** the canvas ✕ itself has no hover change (`HoverColor: =Self.Color`); the highlight is the product owner's 20 Oct 2026 addition.
4. **Size.** Unchanged: Fluent's 32 px button with a 20 px icon, as in Application Settings. The canvas icon is 20 px (Capex 24 px); it was not resized.

**Not verified visually:** jsdom has no layout. Please check one Cost panel of each screen in the browser: the ✕ centred in the blue bar, the highlight on hover, and a save spinner dimming the whole page.
**Tests:** UT-WSTATUS-005, UT-SETPANEL-024, UT-COSTCLOSE-001…004. **Improvements log:** file 13, Part 2 A.

**E2E parity:** not run for D88; the user chose to skip it (5 Nov 2026). `npm run verify`: 221 files, 5,167 tests, `check:power` 95/0, build OK.

## D93 — Capex panel: Total Costs and month boxes no longer swallow letters (5 Nov 2026)

**Status:** built on `RounakDev1`, not committed, not pushed to DEV, not product-approved.

**Report (product owner, screenshot):** in the DEVEX/CAPEX Add Costs panel the Total Costs box showed a typed `e` with no message.
**Canvas behaviour (from source, not observed live):** `txt_AddContract_RightPanel_TotalCost_1` is a `TextInput@0.0.54` with no numeric format and `MaxLength: 512`, so letters can be typed. Its error label `lbl_AddContract_RightPanel_TotalCost_ErrorMessage_1` is visible when the value is not blank and `fn_Numeric_CC.IsInteger` or `InRange(1, 500m / 2.25bn Poland)` fails, so the user sees "Value must be between 0 and 500,000,000" (red). The Canvas app was not run to confirm.
**Root cause:** `CostField type="number"`. A browser number field reports `""` for `e`, `abc` or a lone `-`, so the code's "non-blank and invalid" check never fired.
**Fix:** `type="text" inputMode="numeric" maxLength={512}` on both Total Costs boxes (Equal, and Individual with % Values), plus an optional `inputMode` prop on `CostField` (a keyboard hint, it restricts nothing). The existing `validateTotalCost` and the Save gate do the rest. Tests: UT-CAPEXTOTAL-001..003 (`e`, `abc`, `1e5`, `12.5`, `-5` show the message and keep Save disabled).
**Not changed, same defect class:** the twelve month boxes of an Individual contract are also `type="number"` (`Screen.tsx`), so a letter there is swallowed and "Value must be a numeric" cannot show. They store a parsed number per month, so a fix needs the raw text kept per box; it is a larger change and waits for a go-ahead.
**Run report:** this defect was not in the 188 Capex cases; a case should be added (validation of letters in Total Costs and in the month boxes).

## D90 — DEVEX/CAPEX: the open decisions settled "follow the Canvas" (5 Nov 2026)

**Status:** built on `RounakDev1`, not committed, not pushed to DEV. **Decision rule given by the product owner:** where the test run 1 (its report and the product-owner decision paper were later deleted; their findings are in this entry and in the Run 2 workbook,
`FT-CAPEX-Capex-Costs-Run2-2026-11-05.xlsx`) left a choice between the Canvas and the code app, take the Canvas. Each answer below was cross-checked against the live YAML
(`Capex Costs Screen.pa.yaml`, solution 1.21.709) before the code changed. Nothing is approved by a product owner beyond that instruction.

| Case | Canvas (verified) | Change |
|---|---|---|
| A-01 CAPEX-033 payer tag | grid `CostPaidBy` / `[…]` from `Cost Type` only (`:1220-1235`); the mapping fallback is the panel default only | grid shows a blank tag for a blank Cost Type (`CostLine.costTypePayer`, `gridPayer`); the panel default is unchanged |
| A-02 CAPEX-045 menu | lists when a ticked cluster N (1..5) has start cluster <= N, no date test (`:3091-3123`); refuses at creation with an Information notice (`:18609-18634`) | `isOfferedByStartCluster`; start cluster 6 offers none (was floored at 5); an assumption with no usable dates is offered and refused on click (`standardContractRefusal`, toast) |
| A-03 CAPEX-105 month range | no Save/Recalculate reads the month error labels (`:17509-17570`) | Save no longer blocked by `hasMonthRangeError` (it stays in `rules.ts`) |
| A-04 CAPEX-134, 132 relink | reset trigger = paid months only (`:11466-11479`); `RemoveIf('Capex Comments')` is in a block comment (`:20061-20065`) | trigger paid-only; both save paths stop deleting payment-date comments |
| A-05 CAPEX-154 payment-date comment | `tgl_Root_IsInvalid` = open card with blank text only (`:10058-10065`) | Save no longer needs a month; "Required" still shows |
| A-06 CAPEX-156 resolve | the YAML resolves the chosen thread and its replies only (`:9849-9854`) | **no code**: the code already matches. Bug N-5 was written from an older export; its case is to be reworded |
| A-07 CAPEX-071 year list | `Year(start)` to `Year(end)+3`, end = `Coalesce(COD, End Date, 5-Construction, Today())` (`:19600-19640`) | `panelYears`; extension: a year that already carries a payment is never hidden |
| A-08 CAPEX-086 spaces | `Not(IsBlank(Description.Value))`, no `Trim` (`:17513`) | spaces-only counts as filled |
| A-09 CAPEX-112 JSON | a Power Fx record serialises alphabetically: `EndDate` first | `startEndJson` emits `EndDate` then `StartDate` |
| A-10 CAPEX-136, 135 notices | `Notify(…, Warning)` | the browser `alert` became the app toast (`notify.warning` / `notify.info`) |
| A-11 CAPEX-173 tab labels | `AccessibleLabel: " "` (blank) | **no code**: a blank label is "none" under CONVENTIONS rule 16, so the caption stays; ids to be written down (Summary -1, categories 0..4) |
| FT-ACC-096..100 | no Cost screen or command reads `gblCurrentUser` roles | **no code**: roles do not change the Cost screens; the five cases become one role-independent case with a refused write |
| CAPEX-159 | Edit and Delete only for the author, Reset for the author or the resolver (`:9761`, `:9818`, `:10023`) | gate added (`canEditOrDeleteComment`, `canResetComment`); an unknown viewer gates nothing |
| CAPEX-182 | `OnLogoClick` = `Launch(gblPMAppURL)` (`:2333-2335`) | the Cost header logo opens the project list in a new tab (`AppHeader onLogoClick`, `resolvePlayAppUrl`) |
| CAPEX-073 | blue + italic on Description, DistributionBy, Total Costs, clusters, Cost Paid By, VAT, Depreciation (`:10475`-`:12394`) | applied to all (`Choices standard`, Switch label class) |
| CAPEX-070 | warning strip when `Is Edited from PCF? = Yes` and source = Powerapps (`:12444-12492`) | strip added on Edit; placed at the top of the form column (position not verified against a screenshot) |

**Known downsides of following the Canvas (decide whether to keep any):**
1. A-03: a month above 100 % (or out of range) can be saved again, as in the Canvas (a SOURCE DEFECT reproduced).
2. A-05: a payment-date comment with no month can be saved again. That Canvas path produced the live row of UT-CMT-044 (a comment with no red dot).
3. A-08: a Description of three spaces can be saved.
4. A-02: a project at start cluster 6 is offered no standard contract.

**Tests changed or added:** UT-CAPEXR-025, 104, 067b, 190..193; UT-STD-008, 025..027; UT-CAPEXBULK-006, 014, 018; UT-CMTDEL-003, 004; UT-CAPEXLOG-010; UT-BOOK-026, 058;
UT-CMT-045, 056, 070, 074, 120..123; UT-CLUSTER-090..092; the year-gallery test in `Screen.test.tsx`; UT-CAPEXSTD-001, 002; UT-CAPEXWARN-001; UT-HEADER-010, 011.
**Still open:** rewriting the 11 ambiguous cases and the wrong ids in the case workbook; the failures that were not decisions (CAPEX-055, 064, 109, 121, 141, 140, 102, 052, 038 ...);
the month boxes of an Individual contract (D93); no browser check of any of this.

## D91 — DEVEX/CAPEX: the failures of the run that were not decisions, the month boxes, and the case workbook (5 Nov 2026)

**Status:** built on `RounakDev1`, not committed, not pushed to DEV. Same rule as D90: follow the Canvas, each point cross-checked against the live YAML (`Capex Costs Screen.pa.yaml`).

| Run id | Canvas | Change |
|---|---|---|
| CAPEX-055 (High) | paid-confirm `OnConfirm` patches `'Linked Cluster': Blank()` then marks paid (`:19875`) | confirm clears the contract's Linked Cluster first (`clearLinkedCluster`, `setCostPaid ... clearLinkedCluster`) |
| CAPEX-052 | "No monthly cost row found for selected contract/month/year." (`:7741`) | the extra "the" removed |
| CAPEX-102 | the month range message prints the raw number (`:13364-13368`) | no thousands separator |
| CAPEX-067 | `Not(IsBlank(StartDate & EndDate))` (`:10860`) | either stored date opens on dates |
| CAPEX-093, 100 | Individual + % Values: Save needs a non-blank Total (`:17517-17522`) | gate added; Absolute stays exempt |
| CAPEX-101 | `locEditSaveButtonEnabled` set by every control's `OnChange`, cleared on open (`:17548`) | Save disabled on an opened contract until a control changes |
| CAPEX-083 | `Text(total / n, "########0.0#")` (`:12084-12139`) | the box shows 83.33; the stored value stays the rounded-down base |
| CAPEX-171 | `AccessibleLabel: "chk_AddContract_RightPanel_SelectClusterN_1"` (`:11100`) | `aria-label` is that name |
| CAPEX-144, 168 | `Tooltip` on the five comment icons and `"Comments : " & name` on the header (`:9752-10014`, `:8224`) | `title` added (`FormPanel titleTooltip`) |
| CAPEX-109, 121, 141 | `'Initial Contract Source': Coalesce(existing, Powerapps)`, `'Total Cost': Coalesce(typed, Round(Sum(months), 1))`, a standard assumption on every cost row (`:17574`, `:18849`) | written on create; the Total Cost stored for an Individual contract; the assumption bound on each cost row |
| CAPEX-135 | `LookUp('CAPEX Project Contracts', …)` at the click (`:7378-7393`) | a live lookup before creating (`standardContractExists`); a second click meanwhile is ignored |
| CAPEX-064 | new-contract Cost Paid By = `Coalesce(Cost Type, mapping)` (`:12234-12254`) | the sub-account's mapping default (`CostAccount.defaultPayer`) |
| CAPEX-038 | `ClusterNDate = Date(Coalesce(StartYear, navMinYear, year), Coalesce(StartMonth, 1), 1)` (`:7238-7243`) | six dates always sent (`clusterBandDates`) |
| CAPEX-140 | refusal "no applicable cost period" | done in D90 (A-02) |
| D93 month boxes | text inputs | the typed text is kept per month and validated as typed ("Value must be a numeric" shows); Recalculate clears it |

**Case workbook:** `_source/CAPEX.json` corrected for the 11 ambiguous cases and the wrong texts (CAPEX-083, 067, 182, 093/100 pins, 012 and 145 rule names), rebuilt as
a v2 catalogue, since replaced by `FT-CAPEX-Capex-Costs-Run2-2026-11-05.xlsx` (run 2, below, D95). The run-1 files were deleted.
**Not done:** the live Canvas-versus-Code run; the 9 live-run cases; the FT-ACC accounts; a data-layer test for `clearLinkedCluster` (the Screen test pins the call, the write itself is typechecked only);
an updated-contract's blank `Initial Contract Source` (the Canvas writes Powerapps on any save; the code writes it on create only).

## D92 — The panel ✕ sat above the middle of the bar; root cause fixed (5 Nov 2026)

**Status:** built on `RounakDev1`, not committed, not pushed to DEV. Reported by the product owner with three screenshots (Add Costs, Comments, Revenues): the ✕ is about 8-10 px above the middle of the blue bar.

**Root cause.** Fluent's `DialogTitle__action` (used by `DrawerHeaderTitle`) is `align-self: start`, so the ✕ is pinned to the TOP of its row. D88 (`centerClose`) made the
row fill the bar and removed the padding, which moved the ✕ to the very top of the bar instead of centring it, so the fix did not take. **Fix** (`canvas.css`): the action is
`align-self: center` with no margin, the row is `align-items: center`, the padding rule is raised to beat per-screen skins (`.canvas-panel-close-centered` doubled), and the
Fluent focus ring (`::after`) drawn around the auto-focused ✕ is hidden (the canvas icon draws none; a keyboard focus still gets the white outline of the shared rule).
**Scope:** every Cost panel (Contracts x3, Capex, Capex comments, OPEX, Land Lease, Add Costs from Table) plus the two PM Revenues panels of the third screenshot. The Application
Settings and the other PM panels keep the top-aligned ✕ their skins were tuned against (Team shifts its header by 4 px); say if they should follow.
The confirmation dialogs already centre theirs (flex, `align-items: center`).
**Not verified in a browser:** jsdom has no layout. Test: UT-COSTCLOSE-002 reads the stylesheet for the three rules.

## D89 · Generators: say why the WTG type Save is disabled (4 Nov 2026) — PROPOSED

*Recorded as D84 on branch `pm-complete-screens`; renumbered to D89 when it was merged into `master` (5 Nov 2026), whose D84
is the DEV push of `988e175`.*

**Trigger:** functional testing (Sourabh Kumar, 4 Nov 2026). Add Generator Type with Supplier *Dummy Enercon*, Turbine Type
*Dummy-Enercon 3-5*, Hub Height 123, Number of Generators 4: every visible field valid, Save disabled, no message. The canvas
app behaves the same with the same data (confirmed by the tester), so this is not a parity defect.

**Cause (canvas and code alike):** `pcf_btn_GeneratorData_RightPanel_Form_Buttons_Save.DisplayMode` (Y:15169) also needs two
rows the user cannot see:
- `Cost`: `Valid: locGeneratorCostsPerWtg > 0` (Y:15072). The cost per WTG is (the count's `'1 WTG price'` … `'5 WTG price'`
  + `'Additional foundation cost'`) × the FID price-inflation index. It is 0 when the generator has no price for the count, or
  when Estimation Price Inflations has no index for the FID year (and the year before). The Cost field is hidden
  (`con_GeneratorData_RightPanel_Form_Fields_Cost.Visible: false`, Y:14300).
- `RevisedHubheight` for a non-Dummy model whose hub height is 0 m (`cmb_Supplier_2.OnChange`, Y:14693): the box that would
  explain it shows only for a Dummy supplier.

**Change (DIVERGENCE, UI only):** the panel shows a warning bar under Number of Generators that names the reason: the missing
`'N WTG price'` on the generator, the missing index for the FID year, an index read that failed, or the 0 m hub height. It
appears only when no visible field message or the height-limit message already explains the block, and not while the index
is loading. The Save gate (`canSaveType`) is unchanged.

- Code: `TYPE_SAVE_BLOCKED_TEXT` and `typeSaveBlockedReason()` in `features/pm/generators/rules.ts`; the bar
  (`data-testid="msg_GeneratorData_RightPanel_Form_SaveBlocked"`) in `Screen.tsx`. Texts are NEW, not canvas copy.
- Tests: UT-GEN-142 … UT-GEN-146.
- Not covered: the Replace Generator panel uses the same cost rule and still shows no reason.

**Open for the product owner:** approve the warning and its wording; decide whether Replace Generator gets the same.

## D94 — DEV push of 56c9e55 (5 Nov 2026)

**What went to VSBCloud_Dev** (app `807a2fba-665c-40f3-b158-ffe822aa7da4`): `master` = `RounakDev1` = `56c9e55`. On top of the D87 build (`a3056b1`) it adds the Cost side-panel work
(D88: full-screen write spinner, ✕ opt-in), the Capex decisions and failure fixes (D90, D91, D93), the ✕ root-cause fix (D92), and Sourabh's PM navigation shell and
Project Management screens (merged from `master`, with his D89 Generators Save warning).

**Checklist**
1. `npm ci`: passed (nothing was running on ports 3000 or 8080).
2. `check:power`: 95 registered, 0 problems.
3. `npm run verify`: exit 0, 222 files, 5,227 tests, build OK. The FIRST full run failed on UT-ADGATE-915 (`admin-gates-approvals`, a file not touched here; jsdom timing
   under full-suite load, 9.8 s), which passes alone (33/33); the re-run was clean. This is the second time in four full runs that this test failed, so it is worth stabilising.
4. Hygiene: knip lists 40 unused files, the D87 count (36 baseline plus the four generated files of the two flows no screen calls yet). The only byte-identical files are the
   three generated `*MultipleModel.ts` stubs (waived, D51).
5. Local smoke test: waived for the agent. **Owed by the user** on the deployed app.
6. Environment: `pac auth list` and `pac org who` show VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`), profile `ServiceAccount_DEV`.
7. Push accepted (`app push --non-interactive`, CLI 1.3.0). It rewrote only the line endings of `power.config.json`; restored with `git checkout`.

**To check on the deployed app:** the ✕ centred in the blue bar on every Cost panel and the two Revenues panels; Save and Cancel hover; a save dims the whole page; Capex: a letter in
Total Costs and in a month box shows its message; Save disabled on an opened contract until something changes; the cluster-linked paid dialog clears the link; the new PM navigation.
**E2E parity:** not run (skipped by the user). **Flows:** the two registered flows are not called; no flow was run.

## D95 — DEVEX/CAPEX test run 2 (5 Nov 2026)

**Build:** `RounakDev1` = `master` = `56c9e55` (on DEV since D94). **Workbook:** `ProjectDocs/test-cases/Cost/FT-CAPEX-Capex-Costs-Run2-2026-11-05.xlsx` (fresh from the template, all 188 cases recorded, sheet "Run 2 Report" holds the detail).
The run-1 workbooks, the run-1 report and the product-owner decision paper for this screen were deleted at the product owner's request (recoverable from git history).

**Result:** 164 Pass, 6 Fail, 7 Blocked (2 ambiguous + 5 access cases needing one account per role), 11 Not Run (live run). Unit suite on this build: 5,227 passed, 0 failed; all 130 cases that cite a unit test have every cited test passing.
**Method and limit:** NOT a live Canvas-versus-Code run (no sessions, URLs, test project or role accounts). 76 cases were independently re-reviewed against the live YAML and the current code by four reviewers (every run-1 failure and ambiguity, plus every
run-1 pass with no unit test); 98 pinned run-1 passes were carried with their pins re-run.
**Open failures:** CAPEX-105 (the code's "months sum to 100 %" gate still blocks Save for a % month above 100, so D90 A-03 was half done), CAPEX-085 (a letter in a month box becomes 0 after Recalculate: a D93 regression), CAPEX-171 (two dropdowns' `aria-label`),
CAPEX-135, 140 (stale option not removed from the menu; no empty-payments guard), CAPEX-055 (status text wording). Nothing is fixed yet; this entry only records the run.

## D96 — The six failures of test run 2 fixed and retested (5 Nov 2026)

**Status:** built on `RounakDev1`, not committed, not pushed to DEV. Same rule as D90: follow the Canvas; each point checked against the live YAML.

| Case | Canvas | Change |
|---|---|---|
| CAPEX-105 (Medium) | `locValidCostInContract` (the % sum of 100, or "No cost is allocated.") is evaluated in the Save `OnSelect` (`:17574`), not in its `DisplayMode`; the strip texts are `cmp_ShowErrorInContract.ErrorTitle` (`:19760-19790`) | Save is enabled for an Individual contract (a total is still needed for % Values); a click that does not add up shows "Total percentage is over/below 100%" or "No cost is allocated." and saves nothing (`individualSaveError`). A negative month and a contract with no month no longer disable Save either |
| CAPEX-085 (Medium) | `Value()` of unreadable text is blank | after Recalculate a box with unreadable or emptied text stays blank, not "0" |
| CAPEX-171 (Medium) | `AccessibleLabel` of `drp_Add_Edit_Cost_Data_RightPanel_Form_Link_to_Cluster` and `drp_AddContract_RightPanel_PaymentFrequency_1` | `CostSelect ariaLabel`; the identity gate now checks `CostSelect` |
| CAPEX-135 (Low) | a duplicate is an Information notice AND `RemoveIf` takes the option out of the menu (`:7383-7393`) | Information notice; the option leaves the menu until the book reloads |
| CAPEX-140 (Low) | second guard: the payments come out empty, nothing stays created, same notice (`:18758-18795`) | refused before creating, same notice |
| CAPEX-055 (Low) | paid toggle "Please wait, saving..." (`:7656`); cluster-linked confirm "Please wait..." (`:19875`) | the paid write shows those texts |

**Case file:** CAPEX-132 (Expected said the code deletes comments), 134 (steps now name where the costs sit; still judged ambiguous before that last wording change, not re-judged) and 182 (pinned_by) corrected in `_source/CAPEX.json` and the workbook.
**Verification:** `npm run verify` exit 0, 222 files, 5,237 tests; two independent retests: 105, 085, 171, 135, 140, 055, 132 PASS; 134 stays Blocked. Workbook `FT-CAPEX-Capex-Costs-Run2-2026-11-05.xlsx`: 171 Pass, 0 Fail, 6 Blocked (134 and the 5 access cases), 11 Not Run (live).
**Residuals found by the reviewers, not fixed:** a cleared or unreadable month still stores 0 (Save overwrites that month's stored cost with 0; the Canvas writes no row; the cleared-box part existed before run 2); a negative Absolute total passes the click check and the code sums raw months where the Canvas sums rounded ones; the paid spinner keeps "Please wait..." for the whole write.
**Not done:** a live Canvas-versus-Code run; the 11 live cases; the 5 access cases need one account per role.

## D97 · Generators: the module-permission flows wired (5 Nov 2026)

*Recorded as D90 on branch `pm-flows`; renumbered to D97 when it was merged into `master` (6 Nov 2026), whose D90 is the
DEVEX/CAPEX "follow the Canvas" decisions. The code comments that cited D90 for this work now read D97.*

**Instruction (user, 5 Nov 2026):** "all the flows has been added i want them in working position". The four Check List /
General Data flows were already wired (D81); this wires the two Generators flows registered in D86, `Request Module
Permission` and `Request permission cancellation`, and removes D27's `EXCLUDED` disabled states.

**What the flows do themselves** (VSBCloud export, read 5 Nov 2026): Request Module Permission responds with `runid` /
`approvalid`, then sets the type row's 'Request Permission State' Pending, `FlowRunId` and `FlowApprovalId`
(`Scope_update_RunId_and_Approval_Id_info`); after the approval it sets Approved and rolls the plant cost / capacity up, or
deletes the row when declined. Request permission cancellation completes the approval as Canceled and sets the row Canceled
with both ids blank. **So the code app writes none of those fields** (the canvas only mirrors them into its collections): a
late Pending patch could overwrite the flow's Approved or hit a row a decline deleted.

**Wired (Screen → `useModulePermissionFlows` in `hooks.ts` → `data/flows.ts`), each inside the same `usePlanWrite` job:**
- WTG type save and Replace Generator Type **out of country**: the same type / turbine writes without the roll-up, then
  `RequestModulePermission(User().Email, vsb_PrimarilyApprovalGroupID, vsb_ProjectManagementAppID, JSON(varProject))` for
  the new type (canvas Y:15214 / 16514). Progress text `Request Permission for "…" has been sent, please wait...`.
- Inverter / substructure save **with an Other Supplier** (Y:10243 / 8979, which doc 16 had missed): the row, no PV-cost
  roll-up, then the request for the row. The PV request stays off, as in the canvas (commented out there).
- The cards' **Cancel** (WTG / PV / inverter / substructure): the cancellation flow, then the canvas success text.
- **Delete** and **Replace** of a type whose `FlowRunId` is set: the cancellation flow first, then the existing plan.

**DIVERGENCES:** (1) the cancellation runs before any delete write (the WTG canvas runs it after the O&M deletes, so a
failed cancellation left the type without its costs); (2) the card Cancel does not `Patch` the row — the flow already wrote
Canceled, and the WTG canvas patched `locSelectedGeneratorEntity`, the selected type rather than the card's (SOURCE DEFECT);
(3) a blank app id, approval group or user e-mail refuses the call with `PERMISSION_MSG.setupMissing` instead of sending a
blank; (4) the substructure cancellation sends `ModuleType.Substructure`, not the canvas's `Inverter` (D27 SOURCE DEFECT).

- Tests: UT-FLOWS-006…008; UT-GEN-147…150; UT-GEN-904 rewritten, UT-GEN-914, 915 new, 909 / 912 extended; the refusal
  assertions of UT-GEN-118, 122, 126, 127, 133, 137 and 139 now assert the plans instead.
- `typecheck`, lint, `check:power` (95 registered, 0 problems) and both label gates clean; `flows.test.ts`, the Generators
  `rules.test.ts` and `Screen.test.tsx` pass (3 files, 178 tests). The full suite was not run.
- **Not run live.** Every call sends real approvals and mails to the `vsb_PrimarilyApprovalGroupID` group; the test plan of
  doc 16 §7 (which project, which approvers) is still open.

## D98 · Team: a person cannot be added twice with the same description (6 Nov 2026) — NEW

*Recorded as D91 on branch `pm-flows`; renumbered to D98 when it was merged into `master` (6 Nov 2026), whose D91 is the
DEVEX/CAPEX run-1 failures. The code comments that cited D91 for this work now read D98.*

**Trigger:** testing on DEV (6 Nov 2026). Adding Shakti Singh as Project Manager on project `5747f327-…` failed with the raw
Dataverse error `DuplicateRecordEntityKey` (HTTP 412): `Project Members` has the alternate key `ProjectMembers_V2` (Member +
Project + Project Member Description), and Shakti already held that description in the team (rows created on DEV on
5 Nov 2026). The canvas sends the same `Patch(…, Defaults(…))` with no check, so it fails the same way; the merge of
5 Nov 2026 did not change this path (`executePlan` has no retry).

**Change (DIVERGENCE, NEW text):** the member panel checks the team it already shows. When the chosen person already holds
the chosen description (the edited row excluded), the Name error label (`lbl_Team_RightPanel_Member_Form_Principal_ErrorMessage`)
reads "`<name>` is already in the team as `<description>`. Choose another name or description." and Save stays disabled;
`planSaveMember` refuses the pair as well. The same person with another description is still allowed.

- Code: `duplicateMember`, `memberPanelErrors`, `canSaveMember`, `planSaveMember`, `MSG.duplicate` in `features/pm/team/rules.ts`.
- Tests: UT-TEAM-038, 039.

## D99 · Generators: save performance — parallel independent writes, one job, background reload (6 Nov 2026)

**Instruction (user, 6 Nov 2026):** a generator save took too long; target under 3 s. Not yet timed live.

**Shared code (affects every screen that uses it):**
- `data/executePlan.ts`: a run of `concurrent` writes now holds at most `WRITE_CONCURRENCY` (8) requests in flight
  (`createGate`, `data/concurrency.ts`), under Dataverse's 52-request limit. `PlanResult` gained `createdRows` — each created
  row as returned, by id (the SDK sends creates with `Prefer: return=representation`, so autonumbers come back). UT-PLAN-036, 037.
- `data/usePlanWrite.ts`: opt-in `refresh: "background"` — a job ends once its writes land and the reload runs behind it,
  with `refreshing` true until it ends. The default (`"await"`) is unchanged for every other screen. UT-PLANWRITE-009, 010.

**Generators (`features/pm/generators`):** only rows of ONE canvas step are marked `concurrent` (turbines; apply-to-all
patches; land-lease clean-up, allocation creates / moves / removals; O&M deletes, detaches and re-links; substructure
costs); between the steps the canvas order holds, so the roll-up (`LoadDevexCapexCostTotalCapacityTrigger`) fires after the
rows, a failure stops before it, and a Replace deletes the old device-type row only after the O&M detach has finished. The
WTG / PV type save and both Replaces run as ONE job (`then`) and take a new type's autonumber name from `createdRows`
instead of reading it back. The screen uses the background reload and holds its actions (command bar, Add Generator,
turbine edit / delete, permission Cancel) while `refreshing`. Same rows and values as before; only timing changes.

## D100 — Contracts, OPEX and Land Lease test run 3, and the failures fixed (6 Nov 2026)

**Status:** built on the local sub-branch `sub/cost-screens-test-run` (from `origin/RounakDev1` at `5dfe3eb`), not committed, not pushed, not on DEV. Same rule as D90 and D96: follow the Canvas; each point was checked against the live YAML.
**The run:** the 308 FT-BR cases of the three screens (Contracts 103, OPEX 100, Land Lease 105) were judged by twelve independent reviewers reading the canvas YAML and the code (OPEX against the committed export copy, see below), with the unit run as the baseline (5,240 tests, 0 failed). Result: 98 FAIL, 3 AMBIGUOUS, 29 NEEDS-LIVE-RUN, 178 PASS (Contracts 46 / 1 / 11 / 45, OPEX 31 / 0 / 12 / 57, Land Lease 21 / 2 / 6 / 76). No live Canvas-versus-Code run was possible (no sessions, URLs, test project or role accounts), so every verdict is by reading plus unit pins.
**What the failures had in common:** (1) display formats and rounding (card figures `###,##0`, `RoundUp`, margin shown only with Margin = Yes, one-decimal %); (2) the standard blue/italic missing or not cleared (Contracts margin, Land Lease Start Date); (3) selection and expansion after an action (card expanded and selection cleared after Save, target cleared on header click, Cancel and the ✕, no card open at load on OPEX); (4) gates and validation (Add Period needs a selected card and a sum under 100, Edit and Delete need the selected card, a lone space is not blank, Description limits, Save needs a generator); (5) live write paths that did not write what the Canvas writes (OPEX create and standard import, Land Lease currency, `AllWTGAllocated`, allocation name on rename, the Rights contract name `BoP RC-` and its 7-column payload, a failed DevCo link create that was silent); (6) tooltips and accessible names.
**Fixed:** every FAIL except the items in D101. Contracts 44 cases (`rules.ts`, `Screen.tsx`, `hooks.ts`, `data/contracts.ts`), OPEX 31 minus the D101 ones and OPEX-068 (`OpexScreen.tsx`, `opexRules.ts`, `data/periodWrites.ts`), Land Lease 15 (`LandLeaseScreen.tsx`, `landLeaseRules.ts`, `data/landLease.ts`). Shared, additive: `CostField` `labelTitle` / `errorTitle`, `Choices` `labelTitle`, `CostPeriod.rawDescription`, `applyLeaseWrites` option `independentSteps`. New tests: UT-CONTR-* (rules, screen, hooks, data), UT-OPEX-110…119, UT-OPEXUI-032…046, UT-PWRITE-040…043, UT-LAND-130…144, UT-LLDATA-015…018.
**Divergences kept on purpose (marked in the code, each with a twin or a reason):**
- **OPEX lone space / padded input is not blank** (Canvas), with the earlier trimming kept as `OPEX_INPUT_MODE = "trimmed"` and a `mode` argument on `validateOpexNumber`.
- **OPEX standard import** now follows the Canvas (Name, COD year + 1 on every row, area, profile, threshold, one contract per Period-1 assumption, refold and clear selection). It still throws for an existing contract, where the Canvas is a silent no-op (the button is gated to empty cards).
- **OPEX Other OPEX Edit / Add Period panel title** has no sub-account name (the Canvas shows a stale `locSelectedDevice`).
- **OPEX Area dropdown on Italian projects stays hidden (O-2 reproduced)**, with the form seeded with the project zone so that Save works.
- **OPEX `vsb_name` takes the raw description, `Description` is trimmed**, and `timezoneruleversionnumber` 4 is written on hand-saves.
- **OPEX Other OPEX Description is bold on a chain root only.**
- **Contracts Rights contract name** reproduces `BoP RC-<Project ID>-` and its source defect (the canvas reads the other panel's Description box); the rights description stays trimmed.
- **Contracts Rights total** is blocked only when not an integer; the 0..10,000,000 text is never visible in the Canvas and is kept as `rightsTotalOutOfRange()`.
- **Contracts margin seed:** each box takes its own `marginvalue` column and falls back to the other; the Dataverse-versus-Fabric source stays D2/D54.
- **Contracts, edit:** the standard flag comes from 'Is Standard Contract', so re-saving an untouched margin writes `vsb_ismarginstandardassumption = false` for contracts this app saved.
- **Contracts totals:** the margin is applied to the unrounded total (`totalCostsCalculatedRaw`), then `RoundUp`; `roundUpClean` rounds to 6 decimals first so that 1000 × 1.1 shows 1,100.
- **Contracts Rights save** no longer calls `replaceDevCoLinks` (the Canvas writes none for that type).
- **Land Lease Area default (LEASE-057):** a header save overwrites a stored Italian Area with the project region, as the Canvas does. **Product to confirm.**
- **Land Lease failure text (LEASE-089):** `Source` stays "Patch" (the value the existing test pins); the Canvas `FirstError.Source` could not be verified. Live check.
**Kept minor difference (CONTR-053):** the margin Reset icon is disabled while no standard assumption has loaded; the Canvas has no such gate and its result with no assumption cannot be derived from the YAML (live check). **Retest side notes:** a failed DevCo link create reaches the banner, but the list may show stale links until the next refetch (no onError invalidation in useSaveContract).
**Open, for a live run:** CONTR-050, 051, 086, 098, 002, 008, 013, 102, 025, 036, 088; OPEX-004, 005, 011, 052, 081, 083, 084, 090, 095, 096, 097, 099; LEASE-014, 017, 019, 044, 104, 105 (and OPEX-068, the trailing full stop of the threshold range message).
**The edited OPEX canvas file (settled 6 Nov 2026):** `ProjectDocs/_extracted/msapp/projectcosts/Src/Opex Costs Screen.pa.yaml` had an uncommitted edit when the run started. The product owner confirmed it as verified and the reference. It is a newer canvas version, and the code was ported to it after the first pass of the fixes: (1) the Start Date flag `IsStartDateStandardAssumption`: Add Contract Type starts at Yes; Add Period and a follow-on take it from the parent as `Coalesce(parent flag, parent Start Date = project COD)`; the picker's OnChange compares the picked date with the default (root: project COD; follow-on while adding: end of the previous period; follow-on on Edit: none, so No); a stored Blank flag stays Blank (`null`), so the date test decides; the child cascade now copies eleven fields including the flag; (2) the Start Date picker is Edit only on a root period, Disabled on a follow-on; (3) the Start Date reset icon ('Reset to current project COD date.') is visible and acts only on a root period with a project COD; (4) Save re-chains the periods that follow an edited period whose Start Date or duration changed (`planFollowingPeriodStarts`, one PATCH per period, spinner "Updating start dates of the following periods...", the child and re-chain errors shown as the canvas Notify texts without stopping the save). **Kept differences:** O&M Edit of a follow-on still gives No (the canvas formula at `:3449` was not changed by the edit; Other OPEX gives the parent-derived value); `next` is still the chain's last period (the 27 Oct divergence, D101), so the picker default and the re-chain use it; the canvas shows three spinner texts one after another and the code shows the last relevant one; the re-chain stops when the saved period's Start Date is blank (the canvas would write blanks). The reviewers' first-pass verdicts on OPEX-027, 048, 051, 076 and 077 were given on the old export and were re-judged against the edited file.
**Final OPEX pass against the edited canvas (6 Nov 2026):** all 100 cases were re-judged by two reviewers: 83 PASS, 3 FAIL, 14 NEEDS-LIVE-RUN. The three failures were then fixed (unit-pinned, not re-reviewed): OPEX-011 and 095 (the 'no generators' sentence and the loading state now cover the cost book, the catalogue and the device-type queries, and the sentence follows the canvas Visible formula `gal_…_GeneratorsInProject.AllItemsCount = 0`; with no devices it replaces the whole screen, as the canvas does), OPEX-039 (Cancel and the panel ✕ clear the selected device scope on O&M, as the canvas clears `locSelectedDeviceTypeInProject`; Edit, Add Period and Delete go disabled until the row is clicked again). Also closed to parity: a stored Blank Start Date flag stays Blank when saved and cascaded; the panel currency is the country currency only (the canvas dropdown is permanently disabled), so a row saved in another currency is rewritten to the country currency on its next edit; the description-cell hover is O&M only. **Kept divergence:** orphan O&M cards still render when the project lists at least one device (the canvas gallery would not show them). **Verification:** `npm run verify` exit 0, 226 files, 5,382 tests passed, 3 todo, build OK.
**Not done:** a live Canvas-versus-Code run; the E2E parity suite (declined by default, ask before any commit).

## D101 — Run 3 differences kept as product decisions, not fixed (6 Nov 2026)

**Status:** open, needs product sign-off. The code keeps today's behaviour and each place carries a comment naming the Canvas behaviour.
| Item | Canvas | Code app today |
|---|---|---|
| Inactive rows (CONTR-005, 057; LEASE-005, 006, 010, 026; OPEX-010) | no state condition on the reads, so inactive rows are listed | `statecode eq 0` on contracts, accounts, sub-accounts, costs, assumptions (same question as D45 G2) |
| Add Period on any period (LEASE-024, OPEX-028, 029) and Delete last-period gate (OPEX-034, 035) | only the last period (by Name sort) | any period; the last by period number (the 27 Oct 2026 divergence, which had no D-number until now) |
| OPEX `canEditCost` / `canDeleteCost` (OPEX-033, 035) | O-1 parity: no selection check | the corrected gate, although O-1 is recorded as reproduced |
| O&M card header chevron | classic | plain, allowed as a reference exception in `expandChevrons.test.ts` |
| Land Lease F5 (LEASE-003) | the start-screen formula returns to Capex | the route is kept (an improvement; recorded in file 13) |

## D102 — Finance, Senior Debt tranche: the Individual repayment schedule looked missing (6 Nov 2026)

**Status:** built on the local sub-branch `sub/finance-repayment-individual` (from `RounakDev1` at `df95171`), not committed, not pushed, not on DEV. Follow the Canvas: each point checked against `Project Finance Screen.pa.yaml`.
**Report:** Edit Project > Finance > Senior Debt > Status (Term Sheet / Credit Agreement) > Repayment Profile = Individual, with the repayment durations: "the functionality, including the complete UI, is missing".
**Finding:** the feature is built and wired (the Individual column `InpForm_2`, the per-year "<Year> - Repayment Amount [PLN|EUR]" inputs, regeneration from Tenor and Start Repayment, the tranche save plan, the delete cascade, the stored-row load). Two real gaps made it look absent or empty:
| Id | Canvas | Code before | Fix |
|---|---|---|---|
| D1 (High) | the Status OnChange (`:9239`) selects the hidden Reset button (`:14046`, which clears `colRepaymentProfileAmount` and `colStepUpBankMargins`) only when moving TO or FROM Standard Assumption; Term Sheet <-> Credit Agreement only blanks `locSelectedStandardAssumption`, so the schedule stays | every status change cleared the repayment and step-up rows. The Individual column stayed visible but empty, and on Edit the next Save deleted every stored repayment row of the tranche (`repaymentDiff` removes the years not in the list): data loss, not only a display gap | `trancheStatusChangeClearsSchedules`: the rows are cleared only in the Reset branches |
| D2 (High) | the month dropdowns default to 0 once the years are chosen (`:9935`, `:11273`: `If(Not(IsBlank(<YY>.Selected.Value)), 0)`) | the month stayed blank, and the schedule (it needs all four dropdowns) and the tranche Save stayed off until the user also opened each month list, with no hint | `monthsOnYearsPicked` on the Tenor and Start Repayment dropdowns |
**Tests:** UT-FIN-916, 917, 918, 919 (`Screen.test.tsx`; 916-918 failed before the fix), UT-FIN-242, 243 (`rules.test.ts`). `npm run verify` exit 0: 226 files, 5,417 tests, build OK.
**Expected behaviour, as in the Canvas:** pick Status, then Repayment Profile = Individual, then Tenor years and Start Repayment years; until all four dropdowns hold a value the Individual column is empty in both apps.
**Same class, fixed too:** the blank-month default of Commitment Fee Free Period and Fixed Interest Rate in the same panel (canvas :12245, :12863; their Save gate needs the month too), UT-FIN-919. **Not fixed:** the same pattern on the Decommissioning and DSRA/DRSF combos (a different panel, not in the report); the Individual amount inputs share one `data-testid` (the canvas control name; rule 16 asks for a row suffix, and an existing id is not changed).
**For a live check:** whether the Canvas Tenor YY OnChange already sees the month default of 0 in the same event (if not, the Canvas builds the schedule only after the month is touched; the code now builds it right after the years are picked, which covers both); a Standard Assumption tranche whose profile is Individual (read-only) shows its rows; a blank project COD gives no rows (the Canvas would compute from a blank date).

## D103 — Project Overview: the Project search would not accept a space (6 Nov 2026)

**Status:** fixed on `RounakDev1` (working tree, from `6db18bb`, the latest on GitHub), not committed, not pushed to GitHub. Follow the Canvas.
**Report:** Project Overview > the Project search box (placeholder "Search for Project Name, Short Name and ID"): a space cannot be typed.
**RCA:** the criteria live only in the URL (`useCriteria`): a keystroke calls `setFilter`, which writes the criteria to the query string, and the box shows `parseCriteria(location.search).filter.keyword`. `serialiseCriteria` wrote the keyword trimmed (`put(PARAM.keyword, c.filter.keyword.trim())`), so typing "Wind " wrote `q=Wind`, the URL was read back, and the box re-rendered as "Wind": every trailing space was erased by the keystroke that typed it. "Wind Park" could only be typed as "WindPark" (or by pasting). Canvas: `txt_Main_Project_Overview_Context_Filter_Project.OnChange` stores `ProjectKeyword: Self.Value` raw (Y:889-903) and never trims; the search itself already trims (`keywordClause` does `keyword.trim()`), so a space never reaches the `$filter`.
**Fix:** `serialiseCriteria` writes the keyword exactly as typed. The query trim stays in `keywordClause`. The capacity box still trims on write (numeric; a space there is invalid).
**Tests:** UT-OV-097 (the keyword round-trips with leading, trailing and inner spaces), UT-OV-098 (the query stays trimmed), UT-OVUI-047 (typing "Wind Park" keeps it in the box and writes `q=Wind+Park`). UT-OV-097 and UT-OVUI-047 fail on the previous code and pass now.
**No other screen is affected:** no other serialiser trims a typed search value.

## D104 — Finance, Add Tranche panel: the Individual repayment column overlapped the next column (6 Nov 2026)

**Status:** fixed on `RounakDev1` (working tree), not pushed to DEV. A divergence from the Canvas, marked `DIVERGENCE:` in `Screen.tsx` (`trancheColumn`).
**Report (PO screenshot, Add Tranche, Term Sheet, Individual):** the yearly "Repayment Amount" boxes ran under the right-hand column (the Upfront Fee / Commitment Fee / Base Rate radio buttons were covered), and each red message touched the caption of the next row.
**RCA:** `canvas.css` gives every PM-panel message `white-space: nowrap` (`.pm-canvas-panel .fui-Field__validationMessage`, the canvas `Wrap: false` labels) and pins every `Field` to `height: 70px`. In the 340-px middle column the long text "value must be numeric in range 0 to 100,000,000 without decimal place." (about 390 px) widened the Field's grid track (`1fr` is `minmax(auto, 1fr)`), so the input stretched to about 387 px and ended 32 px under the right column (measured in Chromium: boxes to x=758, right column's box from x=726), and the 70-px row left the 16-px message 3 px short of its row, so it sat on the next caption. The canvas has the same long text but its label is clipped at the label width and the input is a fixed 280 px, so it never overlaps.
**Fix (the three tranche columns):** the Field track stays the column's width (`minmax(0, 1fr)`), the message wraps inside the column (two lines here, so the whole text stays readable instead of being clipped as in the Canvas) with a 6-px gap, and the Field may grow with its message (70 px stays the minimum, so a row without an error is unchanged). Measured in Chromium with the real `TextField` and `canvas.css`: overlap 32 px -> 0 px; message-to-next-caption gap -3 px -> 0 px (the 6-px padding is inside it).
**Not changed:** the errors still show on every row when the schedule opens (the Canvas does too: `Valid` is false until a value is typed); the shared `.pm-canvas-panel` rules (other PM panels with short messages are not affected).
**Verification:** a real-browser measurement (the layout is not testable in jsdom); `npm run verify`.

## D105 — Cluster Checklist, "Move to <next cluster>": the save spinner sat under the open panel (6 Nov 2026)

**Status:** fixed on `RounakDev1` (working tree, from `e2aad29`), not committed, not pushed, not on DEV. Follow the Canvas; each point checked against `Project General CheckList Screen.pa.yaml`.
**Report:** Edit Project > Cluster Checklist > Move to Cluster: the transition and its loading are not aligned with the Canvas, and the pop-up layers overlap.
**Canvas sequence** (`pcf_Checklist_DisplayProject_Body_Content_Buttons_NextCluster`, panel `con_CheckList_RightPanel_ChangeCluster_Form`, Save `…_Buttons_Save` Y:5235-5411): "Move to X" opens the panel at once (its spinner flag is set and cleared in one step); Save sets the spinner "Cluster data 'X' will be save, please wait...", patches the current and next tracking and the project, then closes the panel on success AND on failure (`Select(…_Buttons_Reset)` runs after the `IfError`, Y:5410), navigates to the screen again and refreshes. The spinner pop-up `cmp_PopUp_GateProcess_Saving_LoadingDialog_1` (Y:6316) is the LAST control of the screen, full screen, so it covers the open panel; its error text is never shown.
**RCA (measured in Chromium at 1366 x 768 with the real components):** (D1, High) `WriteFeedback` drew the blocking spinner in the page (`z-index: 1000000` only for the Fluent drawer's portal; the page spinner is at 1000), so it sat UNDER the open panel: the topmost element at the screen centre was the panel body, and Save and ✕ stayed clickable during the write; the 500 x 240 card was cut by the panel. (D2, High) the panel's ✕ and Escape were not locked while the write ran (Escape closed the panel mid-save). (D3, Medium) the panel closed only on success, so after a failure the error bar rendered in the page BEHIND the open panel and its scrim.
**Fix:** `WriteFeedback` gained the opt-in `portal` prop (off by default, every other caller is unchanged) and the Checklist uses it, so the spinner covers the panel (spinner mount z-index 1000000, DOM order after the drawer; the topmost element at the centre, Save and ✕ is the scrim). Both Checklist `FormPanel`s get `busy`, which locks ✕ and Escape during a write. The cluster move and Request Approval close the panel whatever the outcome; only a success moves the selection to the next cluster. Tests UT-CHKLST-914 to 918 (914, 915, 916, 918 fail on the previous code).
**Kept as they were / divergences:** the error bar is kept (an improvement: the Canvas never shows the error text); the panel now closes on failure, as the Canvas does, which discards the comment typed (before, it stayed open for a retry; **product to confirm**); the panel scrim is the shared Fluent backdrop (about 0.4) against the Canvas 0.3, and the error bar still shifts the page layout when it appears (cosmetic, not changed); the second "Loading, please wait..." after the move is the Canvas's own (Navigate and OnVisible), not changed.
**Needs a live check:** whether there is a one-frame empty table between the Save spinner closing and the new cluster's "Loading, please wait..." spinner (the Canvas has the same two steps); whether the Canvas `Navigate` to the same screen re-runs OnVisible and its spinner, and for how long; the Request Approval flows (D81) were not exercised.

## D106 — Cluster Checklist, "Move to <next cluster>": the panel closes when the writes end, not after the reload (6 Nov 2026)

**Status:** fixed on `RounakDev1`, on top of D105. Follow the Canvas.
**Report:** clicking Move to Cluster: the popup does not close and the loading spinner does not show correctly (the "bring to front" problem).
**Two builds, two causes.** DEV runs `e2aad29`, which does NOT have D105: there the spinner sat under the open panel (the page spinner at `z-index: 1000` under the drawer portal at `1000000`) and the panel stayed open after a failed move with its error bar behind it. D105 (commit `136a952`) fixes both, but it is not on DEV until the next push. On a build WITH D105 one difference from the Canvas remained: the panel stayed open under the spinner for the whole write PLUS the awaited reload of five queries (`usePlanWrite` resolves after `invalidateQueries`), so on a slow environment the user watched the panel for several seconds, its X, Escape and footer buttons locked (`busy`). The Canvas closes the panel as soon as the writes are done (`Select(…_Buttons_Reset)` Y:5410) and shows the next "Loading, please wait..." behind it. `busy` itself cannot stay set: `progress` is cleared in the `finally` of `run` on success and on error.
**Fix:** `PlanJob` (`usePlanWrite.ts`) gets two optional fields: `onWritten(ok)`, called as soon as the writes end (before the reload), and `reloadProgress`, the spinner text shown during the awaited reload. The Checklist cluster move and Request Approval pass them: the panel is closed and, on success, the selection reset when the writes end, and the spinner reads `Loading, please wait...` (`MSG.loading`, the Canvas OnVisible text) while the lists reload. A caller that sets neither field behaves exactly as before. The code after the `await` stays as an idempotent safety net.
**Tests:** UT-CHKLST-919 to 922 and UT-PLANWRITE-011 and 012; all six fail on the previous source and pass now. `npm run verify`: see below.
**Divergence:** the reload spinner (`MSG.loading`) is shown by the code during the awaited reload; the Canvas shows it through `Navigate` and OnVisible. The same text, the same moment for the user.
**Kept as is / needs a live check:** closing on failure discards the typed comment (as the Canvas does; product to confirm, D105); the `prepareCluster` for the new cluster can start while the first reload is still running, so the first job's `finally setProgress(null)` could hide the second spinner early (not a stuck state; live check); a possible one-frame gap before the next cluster's spinner; the Request Approval flows (D81) were not exercised live.

## D107 — Production: the "can't be deleted/deactivated" pop-up and the disabled Save look like the Canvas (6 Nov 2026)

**Status:** committed on `pm-validation` (`4b832e0`, from `d1ae59b`), not pushed, not on DEV. Follow the Canvas.
**Report:** (1) the Delete / Deactivate of the last active production study must show the same pop-up as the Canvas; (2) the Add/Edit Production panel's Save button does not look like the Canvas one.
**Behaviour was already right:** `blocksLastYieldRemoval` (Y:1040-1076) routes BOTH `deleteProductionItem` and `deactivateProdItem` to `con_Main_PopUp_Common_Generators_PreventTotalCapacity_Information_1` instead of the confirmation, with the canvas texts (`PREVENT_LAST_YIELD_DIALOG`). Only the look differed: a stock Fluent dialog.
**Fix (1):** a shared `InformationPopUp` (`src/components/InformationPopUp.tsx`) transcribes the canvas pop-up once: 50 % black scrim; white square card; 64-high RGBA(0,110,185) header with the 15-px white title and a 20-px white ✕; the light-blue ⓘ tag (RGBA(204,226,241,.5), 18-px Grayscale10 icon, `Font.Small` RGBA(44,44,44) text); a 2-px RGBA(213,213,213) rule edge to edge; the outlined blue "Close" at the end. The per-copy size is a prop: Production passes `Width: =550`, `Height: =220`, gutter 30 and the tag `Height: =55` (Y:9314-9407); Generators keeps its defaults (520 measured, gutter 32, tag ≥ 50). The Generators pop-up, which had the same chrome inline, now uses the component (no visual change; same test ids). The canvas control names keep their per-screen suffix (`canvasSuffix`: `""` / `"_1"`).
**Fix (2):** both Production Saves (`pcf_btn_GeneratorData_RightPanel_Form_PvModuleType_Buttons_Save_1`, `…_PVModuleType_Buttons_Save`) are PowerCAT `IconType: ActionButton` with `IconColor: If(Disabled, black, white)` (Y:5267-5281, Y:7947-7961), so the panel passes `subtleWhenDisabled`, as Team, Planning, Revenues and Finance do: disabled, a transparent "✓ Save"; enabled, the primary button unchanged.
**Tests:** UT-INFOPOP-001…004, UT-PROD-912 (Deactivate shows the pop-up at 550 × 220; Close only closes), UT-PROD-913 (the disabled Save is the subtle one on WTG and PV).
**Not changed / noticed:** in the same panel the canvas lists "Each turbine" before "Whole plant" and shows the field captions bold; the code app has the reverse order and regular captions (screenshot, 6 Nov 2026). Not part of this report; to be checked against the YAML before changing.

## D108 — Production: faster Save, Delete and Activate / Deactivate (6 Nov 2026)

**Status:** committed on `pm-validation` (`4b832e0`), not pushed, not on DEV.
**Report:** saving on the Production screen is slow — create, edit and delete.
**RCA (from the code; not timed live):** every write path ran (a) the action's writes ONE ROUND TRIP EACH — a yield with negative prices sends one write per curve year (about 25–30 from the COD), plus the seasonality row and the revenue syncs; (b) an awaited reload of the four views (Production, the project header, Milestones' and General Data's copy); (c) a SECOND job for the roll-up (Recalc part 1), with its own fresh read, one write and (d) a second awaited reload. The spinner also closed and reopened between the two jobs.
**Fix:** the same writes, in the same order where it matters, with fewer waits —
- `planSaveYield`: the yield write goes first and alone (its children bind to the created row, and a refused yield sends nothing else); every write after it — seasonality, negative prices, revenue sync, superseded internals — is sent together (`together`, 8 in flight, `executePlan`). `planDeleteYield` / `planStatusChange`: the yield write first, the revenue syncs together. No plugin or flow fires on these tables (`hooks.ts` header, `04-flow-inventory.md`), so their relative order is free.
- the roll-up is the `then` step of the action's own job: still from a fresh read of the yields and the project AFTER the writes (the canvas `Refresh`), but with no reload in between — one job, one spinner, one reload.
- `refresh: "background"` (as Generators, 6 Nov 2026): the spinner closes once the writes land and the screen reloads behind it; the Screen keeps the command bar off while `refreshing`, so nothing acts on the old rows.
- the one-shot standard-contract generation (Recalc part 2, once per project) stays its own job with its own progress text, unchanged.
`together` moved from `generators/rules.ts` to `data/writePlan.ts`, shared by both screens.
**Expected effect (estimate, to be measured live):** a new WTG with a 28-year curve goes from about 30 sequential writes + 2 reloads + 2 extra reads to 1 write + 4 parallel batches + 1 read for the roll-up, with the reload behind the closed spinner. Delete / status change lose one awaited reload and one job.
**Divergences:** (1) the writes after the yield land in parallel, so a failure among them lets the others finish (the canvas `ForAll` / `Patch` chain also had no transaction); (2) a roll-up failure is now reported with the Save's error text ("…: “the project's yield totals” failed: …") because it is part of the Save's job; (3) for about one reload after the spinner closes, the list shows the previous rows with the command bar off.
**Tests:** UT-PROD-130 (plan shape), UT-PRODHOOK-001…004 (one job and one reload; roll-up from the post-write read; generation only when due; `refreshing`; a failed action sends nothing more).
**Needs a live check:** time a Save with seasonality and negative prices on DEV before / after (the `[VSB] DATA` lines give per-write ms); confirm no Dataverse throttling at 8 concurrent writes on `vsb_pvnegativepriceses`.

## D109 — Finance: the page and the panels compared with the Canvas, 12 differences fixed (12 Nov 2026)

**Status:** committed on `finance-fixes` (`947ca34`), not on DEV.
**Report:** "Check finance app its data is coming correct like canvas or not and compare code app with canvas finance screen." A read of the Canvas YAML against the code: the data reads, about 95 page items, about 64 panel opening values and the five Save payloads. Everything not listed below matched, including the 27 Senior Debt, the DSRA/DSRF and the Decommissioning standards read from Fabric.

| # | Where | Canvas | Code app before | Now |
|---|---|---|---|---|
| 1 | Tranche panel: the four month pickers and Frequency of Repayment | `DefaultSelectedItems` looks the Coalesce up in `colMonthsForDuration` (0…11) / `colFrequencyInMonths`; a value outside it (e.g. an SQL "fixed interest rate time" of 120) selects nothing and Save stays off (Y:12863, Y:11439, Save Y:13592) | The picker looked blank, but the form kept 120 and Save wrote it | `trancheMonthDefault` / `frequencyDefault` keep only listed values |
| 2 | Duration of Saving (panel, reset icon, card) and the MMYY labels | `Value(Left(v, 2))` months and `Value(Right(v, 2))` years, any length; the seed writes `"00" & duration_saving` ("005" for "5") | Only 4-character values were read: "005" opened as 0 / 0, with the zero-duration error and Save off | `mmyyParts` / `unpackMMYY` read any length |
| 3 | Financing Options radio | `Coalesce('Financing Options', 'Debt Financing')` (Y:2381) | No option selected while the column was blank | `financingOptionShown` |
| 4 | VAT card, Bank Margin [%] | `Text()` in the user's language (Y:3339) | Always "1.5" | `vatBankMarginText`: "1,5" in German or French |
| 5 | The six project-scoped reads | Re-read on every visit (`OnVisible`, Y:69-166) | Kept 30 s (app-wide `staleTime`): a change made elsewhere within 30 s showed the old values | `refetchOnMount: "always"` |
| 6 | Decommissioning Total Costs, value blank | `Text(Blank())` = "" for Total; Per Turbine is 0 (Y:5247) | "0" | `totalDecommissioningCost` returns null for a blank Total |
| 7 | Start Repayment / Tenor / Fixed Interest card text, one part blank | `Text(Blank(), "0#")` = "" | "0" | `yearMonthLabel` |
| 8 | DSRA card Type and Duration; Decommissioning Duration, blank or no row | "DSRA"; " Year  Month"; " Years  Months" | ""; "0 Year 0 Month"; "0 Years 0 Months" or "" | as the Canvas |
| 9 | Equity card, Free Equity choice blank | Caption and Shareholder Loan test `= Percentage` (Y:2986, Y:3039): "[EUR]" / "[PLN]", no loan line | "[%]" and the loan line | `equityCardMode` |
| 10 | Tranche card Upfront Fee, option blank | Not Percentage of Debt: currency caption and `"###,###,##0"` (Y:4305, Y:4327) | "[%]" and `"##0.0"` | the default is gone |
| 11 | Fabric country re-check (`listDebtAssumptions`) | The delegated SQL compare ignores case and trailing spaces | Exact match: a differently spelt country dropped every standard | trimmed, case-insensitive |
| 12 | Card amounts for French / Polish users | One `Text()` engine | The Decommissioning total and the fixed Upfront Fee used Intl ("1 234 567"), the other cards `textFormat` ("1.234.567") | Both use `textFormat` (D70's rule). Which grouping the Canvas shows for French is still not checked live (D70 open point) |

**Corrected comment, not reproduced (Canvas state leak):** the Canvas Edit branch (Y:2663-2689) never blanks `locSelectedStandardAssumption`, so after an Add or a status change in the same visit a blank stored DSCR or Commitment Fee Free Period reopens with the standard and the next Save writes it. `openTrancheForm` keeps using only the stored values on Edit; its comment said the Canvas blanks it, which was wrong.
**Not changed:** the eight documented D34 divergences; the category "Edit …" and DSRA Activate/Deactivate buttons need the row to exist (the Canvas keeps them always enabled; safer, recorded here); status pills are hidden, not drawn empty, for a blank status (cosmetic); an unconfirmed reading that the first Standard Assumption → Term Sheet change of a visit keeps the standard fees in the Canvas (`locPreviousSelectedTranche` uninitialised).
**Tests:** UT-FIN-810…815, UT-FIN-DATA-005; UT-FIN-074 updated (a blank MMYY label).
**Needs a live check:** the real `fixed interest rate time`, `repayment start (after cod)` and `duration_saving` values in `Assumptions Debt SQL`. If the FIR time is stored in months above 11, a new tranche now opens with a blank FIR month and Save off until one is picked, as in the Canvas.

## D110 — Finance: the Equity, VAT, Decommissioning and DSRA/DSRF panels laid out as the Canvas (12 Nov 2026)

**Status:** committed on `finance-fixes` (`947ca34`), not on DEV.
**Report:** "form is not same check all the forms" (Edit Equity, code app beside Canvas): the code app's boxes ran across the whole panel, the rows were further apart and the Reload icon sat at the right edge in a 32-px button.
**Canvas** (`con_GeneralData_RightPanel_*_InpForm`, Y:7480, 8118, 14147, 15518): a vertical AutoLayout with no LayoutGap and PaddingTop 10 (VAT 16, DSRA also PaddingLeft 5); every row a ManualLayout container of a fixed height (70; Decommissioning's Start Date of Saving and Date of Expiry 76; DSRA's text rows 75 with PaddingTop 5; the radios 110 / 100 / 80); the caption across the panel and the box `Parent.Width/2 + Self.X` = 245 of the 450 (DSRA 285, its date 280); a year / month pair two boxes 10 apart; the Reload icon 10 right of the box (`Classic/Icon` 18 wide in Equity and VAT, `cat_PowerCAT.Icon` 30 x 30 in Decommissioning); DSRA Type a horizontal radio with a 1.5-px rule; DSRA's CalendarAdd button 32 wide at X 313.
**Now:** `canvas.css` "D110" scopes those metrics to the four panels (`finance-form-equity` / `-vat` / `-decom` / `-dsra`); the rows, Reload icons, year / month pairs and the End Date of Saving message carry static hooks (`finance-row`, `finance-reset`, `finance-ym-pair`, `finance-row-error`). The tranche panel's year / month pairs are also 10 apart now (135 + 10 + 135, as `X: YY.X + YY.Width + 10`); the rest of the tranche panel was matched earlier (3 Nov 2026, D102, D104) and is unchanged.
**Not changed:** the VAT Base Rate combobox sits 5 px lower than the Canvas one (`Y: label.Y + label.Height`, no `+ 5`); the horizontal radio's option spacing is an estimate (20 px).
**Tests:** UT-FIN-920 (the layout hooks). jsdom has no layout, so the sizes themselves need a look in the browser.
**Needs a live check:** open each of the four panels beside the Canvas (Equity in both modes, VAT with Individual, Decommissioning with an error, DSRA as DSRA and DSRF).

## D111 — Finance: Edit panels keep Save off until something changed; the DSRA buttons keep their border (12 Nov 2026)

**Status:** committed on `finance-fixes` (`947ca34`), not on DEV.
**Report:** "on selecting blue border removal is not their in canvas fix this and for edit forms dont enable save if nothing is modified".
**1. Save (DIVERGENCE, the user's request).** The Equity, VAT-Financing and DSRA/DSRF Saves were on as soon as the panel opened, as in the Canvas (their `DisplayMode` has no dirty term: Y:7893, Y:8632, Y:16821). Now `formChanged(opened, current)` keeps them off until the form differs from what it opened with, comparing values (dates and standard flags included). A value typed back to what it was turns Save off again; retyping a standard value clears its flag, which the Save writes, so it counts as a change. The tranche Edit (`locFormIsDirty`) and Decommissioning (`locIsDirtyDecommissiongForm`) Saves already had a dirty term and are unchanged; Add Tranche still opens with Save on, as the Canvas.
**2. DSRA/DSRF Edit and Activate / Deactivate.** The Canvas `Button@0.0.45` (Transparent, `BorderColor` themePrimary, 2 px, Y:5779, Y:5832) keeps the border when hovered, pressed or focused. Fluent's transparent button cleared it on hover / press; `dsraButton` now keeps it (disabled buttons still show no box).
**Tests:** UT-FIN-816 (`formChanged`), UT-FIN-921 (the Equity Save off on open, on after a change).

## D112 — Locked pages: the disabled Financing Options radio shows its choice; Production's New Project bar shows all five commands (12 Nov 2026)

**Status:** committed on `finance-fixes` (`947ca34`), not on DEV.
**1. Finance, Financing Options (parity fix).** Report: "debt financing is selected in this page" (locked Finance page in New Project mode, code app beside Canvas), then "finance is not same as canvas" (code app screenshot, still no choice). Two causes:
- *No choice in New Project mode.* `DefaultSelectedItems` is `Coalesce(gblRecordSelectedProject.'Financing Options', 'Debt Financing')` (Y:2381); with no project saved, `gblRecordSelectedProject` is blank, so the Canvas shows Debt Financing. The code app only applied the default once the project row was in (`project ? … : null`), so a new project showed nothing chosen. Now New Project mode (no `projectId`) shows Debt Financing; a saved project still waits for its row, so the stored choice never flashes the default first. Nothing is written: the visit patch still needs a saved project.
- *The disabled look.* The Canvas `Radio@0.0.25` disabled is a #e0e0e0 ring, a #bdbdbd dot and #bdbdbd captions; the browser's own disabled radio has a grey filled ring and kept the captions #242424. `canvas.css` now draws the Canvas look for every disabled `.canvas-radio-group` radio; the legend keeps its colour. Panels that already greyed their captions (`.pm-canvas-panel`, `.opex-canvas-panel`, `Choices` `choicesDisabled`) change only in the ring and dot.
**2. Production, New Project mode (DIVERGENCE, the user's choice).** Report: "only 2 things are there in code apps add remaining things also" (Canvas locked Production bar: Add Production WTG, Add Production PV, Edit, Delete, Deactivate Production, all disabled). In New Project mode `gblRecordSelectedProject` is blank, so `ClearCollect(colEnergyYieldsInProject, Filter('Energy Yields', Project.Project = …))` (Y:42) collects the yields that have no project, and `OnVisible` selects the first one. The Edit / Delete / Deactivate items (`ItemVisible` on `locSelectedEnergyYield`, Y:480-512) then show for a row of no project. The code app loads no such rows; `commandBarState({ newProject })` shows Edit (WTG), Delete and Deactivate Production, all disabled, with no selection. A saved project that is locked and has no yields keeps the Canvas's two Add commands.
**Tests:** UT-FIN-922 (New Project mode: Debt Financing chosen, disabled, no write), UT-FIN-923 (a saved project shows no choice before its row), UT-PROD-131 (`commandBarState`), UT-PROD-914 (the New Project bar). jsdom has no paint, so the radio look needs a look in the browser.
**Needs a live check:** a locked Finance page beside the Canvas (Debt Financing and All Equity); a disabled radio in a Production / Finance / Cost panel, to confirm the dot.

## D113 — Revenues: Save on the Edit forms stays off until something changed (12 Nov 2026)

**Status:** committed on `finance-fixes` (`947ca34`), not on DEV.
**Report:** "check for revenue also same behaviour … check for forms save button enabled after modification" (after D111, Finance).
**Checked:** the contract panel already behaves so, as the Canvas (`locRevenueContractFormDirty`): Edit opens with `formDirty: false` and `canSaveRevenueContract` requires it; every change path sets it (`editField`, `touchField`, `editFieldIfValid`, `withTerm`, `resetStartToCod`, `resyncNegativePrice`, `toggleCountryInflation`, `changeInflationStartYear`, the Type picker's engine result, the hedge type and the individual volumes). Add Contract opens with Save off until a Type is chosen, as before.
**Changed (DIVERGENCE, the user's request):** the balancing-price Save (`pcf_…_Save_2.DisplayMode`, Y:4498) has no dirty term in the Canvas, so Edit opened with Save on. Editing a period, Save now stays off until the form differs from what it opened with (`formChanged`, moved from Finance to `@/domain/formChanged`; Finance re-exports it). A value typed back turns Save off again. Add Balancing Price is unchanged (Save on once a valid price is typed).
**Buttons:** Add Contract and Add Balancing Price already keep the Canvas 2-px themePrimary outline when hovered, pressed or focused (`addButton`, 29 Oct 2026); nothing to change.
**Tests:** UT-REV-917.

## D114 — Project overview grid: the selected project can be deselected, as the Canvas (12 Nov 2026)

**Status:** committed on `finance-fixes` (`947ca34`), not on DEV.
**Report:** "on main grid deselect thing is not there like canvas".
**Canvas:** `psf_MainScreen_DetailList_Container_FluentDetailsList` (Project Main Screen Y:1759) is the PowerCAT Fluent DetailsList in single selection with `SelectionAlwaysVisible`: its check circle toggles the row, so clicking the selected row's circle deselects it (Space on it and Ctrl+click on the row too); a plain row click selects. With nothing selected, Edit Project, Edit Costs and Delete Project are disabled again.
**Code app before:** a native radio, which cannot be unchecked: the selection could move but never clear.
**Now:** the circle toggles (its click stops there, so the row does not reselect); Ctrl / Cmd + click on the selected row deselects; a plain row click selects and never toggles. Arrow keys still move the selection.
**Tests:** UT-OVUI-048.

## D115 — Generators bulk programme: parallel status toggle, tiered deletes, create rollback and bulk Dataverse writes behind flags (16 Nov 2026)

**Status:** implemented and merged on `integration/generators-bulk` (engine, transport, plan builders, screen rollback), **NOT product-approved, NOT run against DEV, every flag off**. *(Corrected 17 Nov 2026, D121 §8: merged into `RounakDev1` and `master` in `dc9187d` on 16 Nov 2026 and deployed to DEV with later builds (the latest on 17 Nov 2026); the flags are still off and no D115 test plan has been run on DEV.)*
**Documents:** `GENERATORS-BULK-DATAVERSE-ANALYSIS-AND-PLAN.md` (findings, request counts, risk register), `GENERATORS-BULK-IMPLEMENTATION-PLAN.md` (phases, §9 the decisions of 16 Nov 2026), `GENERATORS-SCREEN-FUNCTIONAL-ANALYSIS.md` (the screen), `GENERATORS-BULK-DEV-TEST-PLAN.md` (the manual DEV test, GB-01 onward).
**Report:** speed up the Generators screen's saves (Add type, Activate / Deactivate, apply to all, Delete, Replace) with Dataverse bulk actions; every number in the analysis is computed from the code, none was timed live.

### 1. Scope

| Phase | Content | Flag in `GENERATORS_BULK` | Built (merged on `integration/generators-bulk`) |
|---|---|---|---|
| 1 | Activate / Deactivate: the turbine `statecode` updates run as one `together()` group instead of one after another | none (payloads unchanged) | yes: `planToggleStatus` |
| 1B | Tiered parallel deletes: leaf rows 16 at once, cascading deletes 4, children before parents | none | yes: leaf group of 16 for allocation, O&M, unit, bridge and turbine deletes; cascade group of 4 for land-lease cost and type deletes; a single bridge, unit or type delete stays a plain step (a group only when there are 2 or more) |
| 1C | Roll back a failed create save, with Retry cleanup | `createRollback` | yes: pure builders and the screen wiring (see below) |
| 2 | Bulk allocation creates (`vsb_landleaseallocationwtgs`) | `allocations` | yes: the plan builders |
| 3 | Bulk status toggle and apply-to-all updates | `status`, `applyAll` | yes: the plan builders |
| 4 | One `CreateMultiple` for the N new turbines | `turbines` | yes: the plan builders |
| 5 | Replace Generator / PV composed from the above | `replace` | yes: the plan builders |

Everything above is merged on the integration branch and **none of it is product-approved, run against DEV or switched on**: every flag is `false`.

What exists (all in `ProjectCosts-CodeApp/src/`):
- **Engine** (`data/writePlan.ts`, `data/executePlan.ts`, `data/concurrency.ts`, `data/usePlanWrite.ts`): `createMany` and `updateMany` plan steps (one step, counted per row, never part of a `together()` group); each `together()` call is its own group with its own in-flight limit (default 8), and adjacent groups never merge; `PlanResult.landed` / `PlanError.landed` list every row a create wrote, in landing order; `usePlanWrite` returns `lastLanded()` and a "rows gone" message.
- **Transport** (`data/generatorsBulk.ts`, `data/bulkBackend.ts`): native `CreateMultiple` / `UpdateMultiple` for five tables (allocations and turbines may be created; O&M costs, generator types and PV types are update-only). It refuses before sending anything when a row has no id, a repeated id (case-insensitive), a reserved key (`@odata.type`, `@odata.id`, the primary key) or, for a create, no `owningbusinessunit@odata.bind`. `updateMany` first reads which ids still exist (one read per 40) and sends nothing if one is gone. A 501 on the first chunk of an action continues row by row (create: one POST per row with the same id; update: one PATCH per row) and is remembered in `sessionStorage` (`vsb.generators.createMultiple501`, `vsb.generators.updateMultiple501`). A 429, or a 503 with `Retry-After`, is retried up to three tries in all, waiting the header (at most 30 s); every other failure is never retried. A failure carries exact row counts. HTTP chunking: under 20 rows one request, from 20 rows chunks of 10 to 500 rows, at most 8 in parallel.
- **Plan builders** (`features/pm/generators/rules.ts`, `data/newRowId.ts`): `planGeneratorTypeFollowUp`, `planSaveTurbine`, `planPvFollowUp`, `planToggleStatus`, `planCreateGeneratorType`, `planReplaceGeneratorType` (and its follow-up) and `planReplacePvType` (and its follow-up) take an optional last parameter `opts?: PlanBulkOptions { bulk?, newId? }`. A bulk path is used only when its flag is on (`opts.bulk.X ?? GENERATORS_BULK.X`); with the flags off a plan is exactly today's plan. Row ids of bulk creates come from `opts.newId`, else `newRowId()` (`crypto.randomUUID`, the one sanctioned impure default).
- **Screen rollback** (`features/pm/generators/Screen.tsx`, behind `createRollback`): after a create job fails, if `rollbackApplies` is true (Add WTG type; an out-of-country type whose approval flow fails) and `lastLanded()` is not empty, a rollback job runs `planRollbackCreate` with the progress text "Undoing the failed save, please wait..." (new, `ROLLBACK_PROGRESS_TEXT`). In country the roll-up is recomputed from the remaining types (harmless if it never ran); out of country it is not. Success: the original reason plus `ROLLBACK_MSG.undone` in the error bar. Failure: `ROLLBACK_MSG.leftover(describeLeftovers(...))` plus a **Retry cleanup** button (`data-testid` `generators-retry-cleanup`, `aria-label` "Retry cleanup"), disabled while refreshing or writing; it re-runs the rollback over only the recorded rows, with no automatic retries. The leftover state is cleared by `clearWrites`, any new run and a project change. `rollbackApplies` is consulted after every create job (add turbine, PV type, simple type, inverter, substructure) and is false for them.
- **Flags** (`data/generatorsBulkFlags.ts`): `allocations`, `status`, `applyAll`, `turbines`, `replace`, `createRollback`, all `false`.
- **Tests:** UT-PLAN-* (`data/executePlan.bulk.test.ts`, `data/executePlan.test.ts`), UT-GENBULK-001...047, UT-CONC-001...016, UT-PLANWRITE-006...018, UT-GEN-123 (toggle), UT-GEN-170...186 (`rollback.test.ts`), UT-GEN-186...209 (`bulkPlans.test.ts`: tiers), 210...220 (`bulkAllocations`), 230...239 (`bulkUpdates`), 240...247 (`bulkTurbines`, including the `createdIds` contract), 250...263 (`bulkReplace`), UT-GEN-930...941 (`Screen.rollback.test.tsx`). Two existing rules tests changed shape with the tiers: UT-GEN-127 (PV delete order) and UT-GEN-138 (Replace follow-up).

**Request model with the flags on (asserted in tests).** A plan **step** is one plan entry; a bulk step is one entry carrying many rows, and the transport decides the HTTP chunking. The engine counts the same rows flag off and flag on.

| Save | Steps / writes today | Steps with the flag on |
|---|---|---|
| Add type, N turbines, L all-WTG costs: allocations (`allocations`) | N*L single creates | one `createMany` of N*L rows |
| Add type: turbines (`turbines`) | N + 2 writes | 3 steps (type create, one `createMany` of N rows, roll-up) |
| Status toggle (`status`) | N + 2 writes | 3 steps (type update, one `updateMany` of N rows, roll-up) |
| Apply to all, S siblings (`applyAll`) | S + 3 writes | 4 steps (turbine, one `updateMany` of S siblings, type totals, roll-up); the turbine edit itself is not in the bulk |
| Replace job 1, O O&M costs, 4 units, N turbines (`replace`, `turbines`) | O + 4 + 1 + 1 + 1 + N + 1 writes | (O>0?1:0) + 4 + 1 + 1 + 1 + 1 + 1 steps |
| Replace job 2 (`replace`) | 1 + N*L + moves + 3 + removals writes | 1 + (creates>0?1:0) + 1 + 1 + removals steps; the old-row deletes stay single requests, as their own leaf group after the creates |

### 2. Decisions of 16 Nov 2026 (product owner; `GENERATORS-BULK-IMPLEMENTATION-PLAN.md` §9.1)

1. **Sizes and scope.** Real sizes are small today (up to 20 turbines, 0–3 all-WTG land-lease costs, so a save is about 4–43 requests); the full plan (phases 1, 1B, 1C and 2–5) is wanted for future scale.
2. **Rollback of a failed create.** Roll back scenario **A** (Add WTG type: the type, its turbines, whatever landed of the device-type row and the allocations) and **B** (an out-of-country type whose Request Module Permission flow fails to start). **Not** apply-to-all (the old values would have to be captured, and a second failure leaves a mix) and **not possible for Replace** (its old rows are already deleted, so it reports what saved). If the cleanup fails, the error says exactly what is left and offers **Retry cleanup**, which deletes only the recorded ids. The project roll-up already ran in the first job (§9.2), so a rollback recomputes it after the deletes (one more project update and one more Fabric sync-job row).
3. **Tiered parallel deletes.** Leaf rows 16 at once, cascading deletes (land-lease costs, types) 4; children before parents; the roll-up last. The numbers 16 and 4 are starting values; the timed DEV test (delete 100 and 1,000 allocation rows and a type with 200 turbines at 4, 8 and 16) sets the final ones.
4. **Guarded bulk updates.** Before an `UpdateMultiple` chunk, read which ids still exist; if one is missing, send nothing and tell the user to reload (also for the per-row fallback).
5. **Replace keeps delete and recreate** (canvas parity); no repointing. Its old-allocation deletes run as their own wave after the creates settle. Decision 3 of the analysis is closed.
6. **Success criterion:** at least 50% faster than today, per phase, averaged over three runs, against a baseline timed first on the DEV test project. Single-row saves that cannot improve by 50% are out of the criterion. A phase that misses it is reported and the product owner decides.
7. **No custom plug-ins exist** for these functionalities, so risk R9 and probes 9 and 10 are withdrawn. Flows stay in scope. The notification mail flow is not functional in PROD and is not a concern.
8. **Flags** exist only so the old path stays switchable (CONVENTIONS rule 15), with both halves tested. All are `false` in code until the phase's DEV check has passed; flipping one is its own change, with the DEV result recorded here. No runtime switch and no rollout policy.

### 3. DIVERGENCES from the canvas

| # | Canvas | Code app (flag) |
|---|---|---|
| 1 | A save that fails part-way leaves what landed (a type without allocations, turbines without a device-type row) | **DIVERGENCE:** scenarios A and B delete what landed and recompute the roll-up (`createRollback`); a failed cleanup is reported with **Retry cleanup**. The texts are new (`ROLLBACK_MSG`) |
| 2 | Every write is one request; "N of M changes saved" counts requests | **DIVERGENCE:** with a bulk flag on, rows land per chunk. A chunk lands whole or not at all, parallel chunks can land partly, and a failure is per request with the exact count of rows that landed. The sentence shape is kept; it counts rows |
| 3 | Deletes one after another | **DIVERGENCE:** deletes run in parallel tiers (leaf 16, cascade 4). A failure among them lets the others of the group finish |
| 4 | Replace deletes old allocations and creates new ones in one pass | **DIVERGENCE:** the deletes run as a wave after the creates settle (no overlap on the same parents) |
| 5 | Turbine status updates one after another | **DIVERGENCE:** one parallel group (8 in flight); a failure lets the others of the group finish |
| 6 | (not a canvas behaviour) `planSaveTurbine` and the PV follow-up put the allocations after the roll-up | **Kept on purpose, "do not reorder":** in those two plans the roll-up is not the last write. With the `turbines` flag on, Add type no longer wraps the device-type row in a group. Apply-to-all rows keep today's payload, including the owning-business-unit bind on sibling updates |

### 4. New risks and mitigations (analysis §6; R9 stays withdrawn)

| # | Risk | Score | Mitigation / verification |
|---|---|---|---|
| R1 | Orphans after a partial bulk delete or a failed replace: allocations with no turbine, O&M costs whose bridge is gone (they flip to "other" in totals). Deletes are not transactional | 16 | Children first, parent last; idempotent retries; a post-run orphan query; inject a failure in a later group and check |
| R2 | Roll-up fan-out: each project update with a capacity column makes one flow run and one Fabric sync-job row | 15 | Exactly one roll-up per bulk operation, always last (a rollback adds one, §2.2); count sync-job rows after one save |
| R3 | A bulk target without `owningbusinessunit@odata.bind` succeeds silently and the rows are hidden from other roles | 12 | The transport fails closed; read the first created row back during rollout |
| R4 | DEV differs from the 1.21.709 export (newer solution, extra steps, flows outside the solution) | 12 | Check the DEV solution version, cascade configuration and flow state before building on it (analysis §9 item 13) |
| R5 | Atomic chunk failure with no failing-row detail: one bad row rolls back a whole chunk | 12 | Client validation before sending; row-level counts; keep chunk size configurable |
| R6 | Cascade amplification on a type with hundreds of turbines (audited RemoveLink updates, locks, timeout) | 9 | Delete turbines and allocations before the type; cascade-capable deletes at 4 in flight; measure a 200-turbine type |
| R7 | Parent and child in one request is undocumented | 9 | Two requests: parents first, then children; ids pre-generated |
| R8 | Polymorphic bind wrong, wrongly cased or unsupported in bulk | 8 | Keep the `PLANT_BIND` constants the only source; probe 3 rows and read back each lookup with its target table (GB-52) |
| R9 | Withdrawn 16 Nov 2026: no custom plug-ins exist | — | — |
| R10 | Autonumber and response shape: `CreateMultiple` may return ids only | 6 | The type create stays single; ids are pre-generated |
| R11 | Throttling (52 concurrent per user, 20 minutes of execution per 5 minutes) | 6 | The transport retries a 429 after `Retry-After`; write concurrency stays capped; load-test 200+ rows (GB-34) |
| R12 | Lock contention or deadlock: two users, or the approval flow and the app, on the same project row; overlapping deletes on one land-lease cost | 6 | One bulk operation per project at a time; no retry except for a 429 |
| R13 | Stale overwrite or resurrection | 6 | Guarded `updateMany` (decision 4) |
| R14 | Duplicate ids in one `UpdateMultiple` are silently ignored | 6 | The transport refuses a repeated id before sending |
| R15 | Audit and change-tracking overhead on every row | 6 | Include in the timing tests |
| R16 | The "first bridge only" gap and O&M chains | 6 | DEV query for O&M rows with a parent set and a null bridge |
| R17 | Duplicate turbine names between concurrent users (existing, not new) | 4 | Out of scope; noted only |

### 5. Verification still owed

`GENERATORS-BULK-DEV-TEST-PLAN.md`: the baseline timing (three runs of five cases), the cases GB-01 onward per phase and flag, the cascade and orphan test, the polymorphic-bind read-back, the Fabric sync-job count, the timed delete test at 4, 8 and 16, and the 50%-faster acceptance table. Until it has been run: no flag is flipped, nothing is pushed to DEV, and no phase is called done.
**Known limits of the rollback:** after a failed rollback the message lists every recorded row as left over even if some deletes landed (conservative; Retry is safe because a 404 counts as gone); a failed rollback's own error text is hidden behind the leftover message; there is no render test for a failed Add PV type. Not verifiable without DEV: the real delete order, the 404 handling, the cascade, the `[VSB]` lines and the browser UX.
**Needs a live check:** everything above. In particular the bulk request time through the host (never measured under about 1 s in D51), whether the polymorphic, owning-business-unit, `null` and `statecode` binds work inside a bulk target, the response shape, and 429 behaviour.
**Not changed:** the type create, the roll-ups, the device-type bridge create, the flow calls and every single-row save stay single requests.

### 8. Independent review and its fixes (16 Nov 2026)

An independent read-only review of the merged work found no blocker. These findings were fixed before merging into `RounakDev1`; each has a test:

- **Out-of-country rollback after the approval request started** (UT-GEN-945 to 947). `DIVERGENCE (plan §9.3, review finding 1)`: when the Request Module Permission call has already succeeded and a later step fails, nothing is rolled back and the type stays saved with its pending approval, because deleting it would leave an open approval for a deleted type. The error bar keeps the original text. A failure of the flow call itself, and every in-country failure, still roll back. Product choice still open: cancel the approval and then roll back.
- **Roll-up recompute** (UT-GEN-948, 949): it runs only when the first job of the save completed. A failure inside the first job produces a rollback with no project update.
- **Retry cleanup edge cases** (UT-GEN-950 to 952): one rollback at a time; a result that arrives after a project change is dropped; a missing project shows a notice.
- **"Row no longer exists" in the middle of a plan** keeps the "N of M changes had already been saved" sentence when something was saved. A refusal in the second job of a save reports the first job's saved count (UT-PLAN-150 upward, UT-PLANWRITE-020 upward).
- **Records for rollback and messages**: `PlanError.maybeLanded` (ids of a failed bulk create that may have landed), `PlanResult/PlanError.deleted` (rows whose delete succeeded), and `lastMaybeLanded()` and `lastDeleted()` on `usePlanWrite`. **The screen does not use them yet**: after a failed rollback its leftover message still lists every recorded row (conservative; Retry is safe because a delete answering 404 counts as gone), and a rollback does not yet delete the maybe-landed ids. Wiring them is an open item.
- **The Generators transport is no longer loaded by every screen**: `bulkBackend.ts` has `registerDefaultBulkBackend`, and `data/generators.ts` registers the Generators backend at load.
- **The 501 per-row create fallback** checks that the id the service returns is the id sent. Row data that is missing is a validation error, not a TypeError.

Known and still open, not fixed here:
- The transport has **no bisection** of a failed chunk (plan §2.4 describes it): a bad row fails its whole chunk and the error is counted by rows only.
- The per-save id cache of plan §2.5 is **not implemented**: a retry builds new ids.
- A job that finishes after the user changes project can still put its error on the new project (an engine-wide gap in `usePlanWrite`, as before).
- The two texts `ROLLBACK_PROGRESS_TEXT` and `ROLLBACK_NO_PROJECT_TEXT` live in `Screen.tsx` and belong in `rules.ts` `ROLLBACK_MSG`; `LandedRowRef` (rules) duplicates `LandedRow` (engine).
- `knip` reports 37 unused files against the recorded baseline of 36; the extra file was not attributed.
- **Nothing has run against DEV and every bulk flag is false.** The E2E parity suite was not run (the question was asked and not answered, so it is treated as declined).
- **The delete work that followed is D116** (hardened deletes, all-bridge clean-up, partial-delete and rollback messages, orphan script; `GENERATORS-DELETE-DEV-TEST-PLAN.md`).

## D116 — Generators delete hardening: hardened deletes, all-bridge O&M clean-up, truthful partial-delete and rollback messages, behind flags (16 Nov 2026)

**Status:** implemented and merged on `integration/generators-delete` (cut from the D115 integration work), **NOT product-approved, NOT run against DEV**. *(Corrected 17 Nov 2026, D121 §8: merged into `RounakDev1` and `master` in `dc9187d` on 16 Nov 2026 and deployed to DEV with later builds (the latest on 17 Nov 2026); the D116 test plan has not been run on DEV.)* Of the four `GENERATORS_DELETE` flags only `tieredDeletes` is `true`; the other three are `false`. The hardened delete path itself has no flag and is live for every Generators delete (section 3, item 1).
**Documents:** `GENERATORS-DELETE-HARDENING-PLAN.md` (the claims, scenarios S1 to S11, work packages DEL-0 to DEL-9, the eight product questions), `GENERATORS-DELETE-DEV-TEST-PLAN.md` (the manual DEV test, DEL-0 and DT-01 onward). Companion: D115 (`GENERATORS-BULK-*`).
**Report:** a Generators delete or rollback can leave rows behind (S1 to S9 of the plan), says nothing about what it removed, and counted a delete answering 404 as done without looking. This work makes deletes retry on transient failures, reads "gone" rows back, cleans up the O&M costs of every bridge row, and tells the user what a failed delete or rollback really removed. Every statement below is read from the code; nothing was timed or run live.

### 1. Scope and what is built

| Package | Content | Switch | Built (merged on `integration/generators-delete`) |
|---|---|---|---|
| DEL-1 | `GENERATORS_DELETE` flag file `data/generatorsDeleteFlags.ts`: `tieredDeletes: true`, `verifyDeletes: false`, `parentOrder: false`, `guardedUpdates: false`. `rules.ts` reads it through `PlanBulkOptions.delete`; `verifyDeletes` is read by the engine (`ExecutePlanOptions.deleteFlags`) | the flags | yes. `tieredDeletes` off means one `together()` group at the default limit 8, the shape before the tiers |
| DEL-2 | Hardened deletes: `hardenedDelete` (`data/writePlan.ts`) sets `hardened` (and optionally `confirm`, `serialKey`). The engine sends a hardened delete through `withDeleteRetry` (`data/retry.ts`: 3 tries on 429, 503 with `Retry-After`, 500, 504 and an error with no HTTP status; never 400, 401, 403, 404, 409; wait = `Retry-After`, else 1 s then 2 s, at most 30 s; one `[VSB] ACTION ... warn` line per retry) and `unwrapDeleteStrict` (`platform/errors.ts`: only HTTP 404 or code `0x80040217` is "gone"; free text such as "does not exist" is a failure). After its step every row that answered "gone" is read back (`verifyGone`, `data/verifyGone.ts`: one read per 40 ids, `$select` of the key only, at most 4 reads in flight, a failed read is unconfirmed, never "gone"). A row with `confirm: true` that was deleted is read back only when `verifyDeletes` is on. A row still present stops the plan with `DeleteNotConfirmedError` (entity set and count, never ids) inside `PlanError` | `verifyDeletes` for `confirm` rows only; the rest has no flag | yes. **Live for every Generators delete with the default flags** (section 3) |
| DEL-3 | `listOpexCostIdsForBridges` (`data/generators.ts`): every bridge row of the type, chain members one level deep (rows whose parent cost is a head), any `statecode`. The type delete, the PV delete and the Replace loaders use it, so Replace re-links all ids. `loadOpexDependency` checks every active bridge row, not only the first | none | yes |
| DEL-4 (allocations only) | With `parentOrder` on, an allocation delete carries `serialKey` = its land-lease cost id. The engine (`createSerialRunner`, `data/concurrency.ts`) runs writes with the same key one after another inside a `together()` group and other keys in parallel, waiting outside the group's gate | `parentOrder` (off) | yes, for allocations. The O&M head-before-period order is **not** built. `stopOnFailure` exists in the engine (`together(..., { stopOnFailure: true })`); no plan uses it |
| DEL-5 | The rollback also undoes `maybeLanded` rows (a 404 on a row that never existed is harmless) and reports only the rows really left: `remainingRows(landed, lastDeleted())` (`rules.ts`, `Screen.tsx` `runRollback`). A failed delete job shows `Removed: ... Not removed: ... Press Delete again to finish.` (`plannedDeleteRows`, `deletePartialMessage`, `DELETE_PARTIAL_MSG`, `Screen.tsx` `runDelete`). A rollback whose rows are all gone but whose roll-up failed gets its own text | none (the rollback itself still needs `createRollback`, D115) | yes |
| DEL-7(a) | Generators updates that must not re-create a row another user deleted are marked `guarded` (`guardedIf`): the type totals in the turbine save and the turbine delete, the type update of the status toggle, the sibling updates of apply-to-all (single-request path), and the O&M re-link updates of the two Replace follow-ups | `guardedUpdates` (off) | yes |
| DEL-8 | `scripts/generators-orphans.mjs`, `npm run orphans:generators`. Read-only by default; offline with `--input <snapshot.json>`; live with the shell variables `DATAVERSE_URL` and `DATAVERSE_TOKEN`. `--apply` needs `--class`, `--manifest` and `--yes-delete` (or `--dry-run`); it reads the manifest ids back, refuses the whole run if one is not in the class, writes a JSON backup before the first delete, deletes 4 at a time, reads every id back. B4 and B8 are report-only. `--project <guid>` skips B4, B5, B6 and scopes B1, B2, B8 through the project's costs | none | yes |
| Gate | `check:power` fails when the bulk actions are registered but `power.config.json` has no `environment_<id>` entry (UT-POWERSRC-001..006, commit `c2ba9c2`, recorded as fixed in file 13) | none | yes, earlier on the branch |

`confirm: true` is set on the deletes of: a generator type, a PV module type, a land-lease cost, a unit (PV type's units and Replace's units), an inverter type, a substructure type, and BESS, hydrogen and substation rows. It is **not** set on allocation, O&M cost, bridge-row or single-turbine deletes. Those are read back only when they answer 404.

Tests: UT-RETRY-002..015 (`data/retry.test.ts`), UT-PLAN-911..914 (`platform/errors.unwrapDeleteStrict.test.ts`), UT-PLAN-916..921 (`data/verifyGone.test.ts`), UT-PLAN-922..947 (`data/executePlan.hardened.test.ts`), UT-CONC-020..024 (`data/concurrency.serial.test.ts`), UT-DELFLAG-001..003, UT-GEN-953..998 (`deleteHardening.test.ts`, `deleteHardeningRows.test.ts`), UT-GENDATA-OPEX-001..023 (`data/generators.opex.test.ts`, `hooks.deleteLoaders.test.ts`), UT-GEN-1100..1109 (`Screen.rollback.test.tsx`), UT-GEN-1110..1153 (`Screen.delete.test.tsx`), UT-ORPH-001..043 (`test/generatorsOrphans.test.ts`), UT-POWERSRC-001..006.

### 2. Decisions of 16 Nov 2026

1. **Tiered limits stay live.** Leaf deletes 16, cascade deletes 4 (D115 section 2 item 3), with `tieredDeletes: true`. The final numbers still come from the timed DEV test (D115 GB-13). Every other `GENERATORS_DELETE` flag is `false` until its own DEV check passes; flipping one is its own change with the DEV result recorded here (the rule of D115 section 2 item 8).
2. **Replace stays delete-and-recreate for now.** The create-first saga (DEL-6) is not built; it waits for the answers to product questions 1 and 6.
3. **DEV-dependent items wait for the DEV session:** DEL-0 (the facts), the DEL-4 timing, the `verifyDeletes` and `guardedUpdates` checks.
4. **The eight product questions of the plan (section 6) are open:**
   1. Should the old out-of-country type stay until the approval of its replacement?
   2. Is it intended that an inactive type with O&M contracts is deleted with its contracts, while an active one is blocked?
   3. Should deleting the last turbine of a project with all-WTG land-lease contracts delete those contracts?
   4. What happens to allocations with no turbine (delete, re-link, keep), and who signs off the orphan report?
   5. Is "press Delete again to finish" acceptable after a half-finished type delete?
   6. Is a new Replace type that is invisible (inactive) for a few seconds acceptable, with the old type kept on failure?
   7. Is "your change was not saved, reload" (one extra read per update) acceptable, or must the second user's save win?
   8. May the managed solution change (decline flow, relationship cascade)?

### 3. DIVERGENCES from the canvas

| # | Canvas | Code app (flag) |
|---|---|---|
| 1 | A delete is one request; an error is final; 404 or "does not exist" counts as done and nothing is read back | **DIVERGENCE (live, no flag, every Generators delete):** every delete goes through the hardened path with the default flags: up to 3 tries on 429, 503 with `Retry-After`, 500, 504 and network errors; only 404 or `0x80040217` counts as gone; every row that answered "gone" is read back (one read per 40 ids) and a row still present fails the plan. Extra requests exist only where a delete answered 404 (and, with `verifyDeletes` on, for `confirm` rows) |
| 2 | A delete that fails part-way shows one error and says nothing about what was removed | **DIVERGENCE:** the delete jobs add `Removed: ... Not removed: ... Press Delete again to finish.` after the job's own error. The text is new (`DELETE_PARTIAL_MSG`); nothing is added when every attempted row went, the plan was refused or never ran |
| 3 | A failed save leaves what landed and says nothing more | **DIVERGENCE (with D115 `createRollback`):** the rollback also undoes rows that may have landed, and when it fails it names only the rows really left (after its own deletes), shows its own error (cut at 240 characters), and keeps **Retry cleanup** on the reduced list. D115 listed this as an open limit; it is now wired |
| 4 | Type delete and Replace clean the O&M costs of the first bridge row only (S7) | **DIVERGENCE:** all bridge rows and their chain members, any status. The canvas reads the first bridge row only (plan claim 2); the Replace loader re-links all of them |
| 5 | Allocation deletes of one land-lease cost run one after another | **DIVERGENCE (`parentOrder`, off):** with it on, deletes of allocations that share a cost run one after another and other costs in parallel |
| 6 | Updates patch without a version check (a PATCH without `If-Match` re-creates a deleted row) | **DIVERGENCE (`guardedUpdates`, off):** the listed updates read the row first and refuse when it is gone, with the existing "record gone" text |

### 4. Risks and mitigations

| # | Risk | Mitigation / verification |
|---|---|---|
| R1 | A hardened delete is live for every user with nothing run on DEV: the retry, the strict gone-check and the read-back have only been tested against mocks | DEL-0 and DT-01..DT-05 of the DEV test plan; the change is a code revert (no flag), so run those cases before the next DEV push |
| R2 | A retry of a delete that already worked answers 404 and is read back as gone: correct, but a wrong entity set would answer 404 for every id | The read-back reads the same entity set; `verifyGone` throws for an unregistered set; DT-04 reads the 404 lines |
| R3 | `Retry-After` may not reach the code on an SDK error (location unknown); a 429 then waits 1 s, 2 s | DEL-0 captures a real 429 or marks it Not observed |
| R4 | The text of a lock timeout or deadlock is not captured, so it is not a retry class unless it arrives as 500, 504 or without a status | DEL-0 step 3 records it; add it to `retry.ts` only then |
| R5 | `confirm: true` does nothing while `verifyDeletes` is off, so types and costs are read back only after a 404 | Decide the flag after DT-06 |
| R6 | The orphan script's filters never ran: `eq null` on lookup columns, `or` chains of 40 ids, `vsb_allwtgallocated ne true` (B8) | DEL-0 step 1 runs it read-only first; `--apply` stays behind the guards of section 1 |
| R7 | Whether deleting a type nulls the required allocation lookup is unknown (it decides whether S1 allocations can exist at all) | DEL-0 step 2 |
| R8 | `parentOrder` may make shared-cost deletes slower | DT-07 times it before the flag changes |
| R9 | Two users: the version check of DEL-7(b) is not built, so a stale save without the guard flag can still re-create a row | `guardedUpdates` after DT-16; the rest waits for question 7 |
| R10 | The rollback of an out-of-country type after the approval request started is still not covered (D115 section 8) | unchanged |

### 5. Verification still owed

`GENERATORS-DELETE-DEV-TEST-PLAN.md`: DEL-0 (read-only queries B1 to B8, the HTTP result of deleting a type that has an allocation, the duplicate-bridge query, a captured 429 or lock text, `statecode` on create), then DT-01 onward (hardened retry, the gone read-back and `DeleteNotConfirmedError`, `serialKey` timing with 20 turbines and 3 shared costs, the tier limits 4, 8 and 16, all-bridge clean-up, the partial-delete message, rollback leftovers, guarded updates with two browsers, the orphan report and a guarded `--apply`). Until it has run: no flag is flipped, nothing goes to DEV, and no package is called done. The E2E parity suite was not run (not asked for this change).

### 6. Not built and known limits

- **Not built:** DEL-0 (needs the DEV session); DEL-6 (Replace create-first saga, needs the answers to questions 1 and 6); DEL-7(b) (the `versionnumber` check); DEL-9 (server-side options, needs the answer to question 8); O&M head and period ordering; ordering the rollback's allocation deletes by parent (a `LandedRow` has no parent id); any plan use of `stopOnFailure`; a roll-up-only retry.
- **Texts moved (review fixes, 16 Nov 2026):** `ROLLBACK_MSG` in `rules.ts` now holds `progress`, `noProject`, `totalsFailed` and the new `maybeLeft` ("Some rows of the failed save may not have been removed. Press Retry cleanup to check and remove them.", NEW, no canvas equivalent), and `rules.ts` exports `ROLLBACK_DETAIL_MAX`. The leftover text follows the real counts of certain and maybe-landed rows.
- **Wording (fixed):** `deletePartialMessage` and `describeLeftovers` name inverter, substructure, BESS, hydrogen and substation rows ("inverter type", "substructure type", "BESS row", "hydrogen row", "substation row"); only an unknown entity set stays "other row".
- **Review fixes (independent review of 16 Nov 2026, no blocker):**
  - A delete that fails with no HTTP status is retried once (2 tries in all). 429, 500, 504 and 503 with `Retry-After` keep 3 tries (`MAX_NO_STATUS_TRIES`).
  - The "Removed ... Not removed ... Press Delete again to finish." text is added only when at least one row was really deleted; when nothing was deleted the original error stands (a 403 cannot be fixed by pressing again).
  - `listOpexCostIdsForBridges` reads through a pool of 4. The loaders carry `DIVERGENCE:` comments for the all-bridge reads.
  - The orphan script is fail-closed: a lookup column missing from a row is not an orphan (counted as unreadable); every request refuses redirects; the DELETE sends `If-Match` with the etag of the read-back when the row has one (a 412 is counted as "changed since check" and the row is not deleted, exit code 1); a phantom type (B7) that still has turbines or bridge rows is skipped.
  - Still open from that review, accepted for now: a read-back that fails after a 404 reports the row as not deleted although it was removed (fail-closed); a row the user cannot read looks gone; a wrong but registered entity set would pass the gone check; `stopOnFailure` and `listOpexCostIds` have no production caller; `knip` reports 39 unused files against the recorded baseline of 36.
- **Open from D115 section 8, still true:** the transport has no bisection of a failed chunk, and a job that finishes after a project change can still put its error on the new project.
- **Nothing has run against DEV.** The tiered limits (live since D115) and the hardened path are therefore both unmeasured live.

## D117 — The numeric items left after the 5 Nov audit: fixed, or kept and recorded (13 Nov 2026)

**Status:** uncommitted (working tree), not on DEV.
**Report:** the German-number audit's leftovers, re-checked against the code of 13 Nov 2026 ("can u list numeric validations left"; "yes" to fixing them).

| # | Screen | Canvas | Code app before | Now |
|---|---|---|---|---|
| 1 | CAPEX, a cleared month box | `JanUIv: If(IsBlank(box) || !IsNumeric(box), Blank(), Value(box))` (CX:12785); a blank month with a stored row is DELETED | Saved as a 0-cost row (the D96 leftover) | The Save leaves cleared or unreadable months out (`clearedMonthKeys` / `withoutClearedMonths`), so `reconcilePayments` deletes the stored row; the panel's sums still count them as 0 |
| 2 | CAPEX Summary | `Text()` in the user's language | en-GB | `formatSummaryAmount(v, locale)` |
| 3 | CAPEX month boxes, reopened | the stored value in the user's language | `String(amount)` ("12.5") | `monthAmountText` ("12,5") |
| 4 | OPEX grid money and % cells | `Text(n, "###,###,###,###")` etc. in the user's language | en-GB | the browser's language, as the screen reads its boxes |
| 5 | Land Lease grid and range messages | `$"… between 0 and {Text(max, "#,###.0#")}."` (LL:2963 …) | en-GB grid; messages written out in English | the browser's language; `rangeMessageFor` (`@/domain/locale`) |
| 6 | Production seasonality "Total Sum [%]" | `Default: =Sum(…)` (PR:4791) | en-US | `fmtPercentTotal(v, lang)`, still rounded to one decimal (D28 SOURCE DEFECT 5) |
| 7 | Revenues balancing grid price; card inflation and correction factors | `ThisItem.'Balancing Price'` (RV:3424), `Text(…, "#0.00 ")`, `Text(…, "#0.000")` | English | the user's language |
| 8 | General Data Tax Factor | `Default: =locTaxFactorPercentage` (GD:3826) | English decimal | the user's language |
| 9 | Settings · Costs grids and three range messages | `Text()` and `$"… {Text(max, "#,###.0#")}."` (Admin Cost Screen:5777 …) | fixed en-US / English | the browser's language |
| 10 | Planning gallery Secured / Required / % | the raw numbers (PL:2151-2163) | English decimals | the user's language |
| 11 | Finance decommissioning range message | `$"Value must be in range 0 to {…10000000}"` (FI:14313), no separators | "10,000,000" | "10000000" |
| 12 | General Data Terrain Size, opening | `Text(size, If(IsInteger, "#", "#0.0"))` (GD:4040-4048) | unrounded: a stored 12.55 opened "12,55" with the one-decimal error | `terrainSizeText`: "12,6"; a stored 0 still shows "0" (as D31/D32) |
| 13 | General Data Acquisition Price | `fn_Numeric_With_Separtors.IsInteger`: digit groups joined by ONE separator (`\d+(\.\d+)*`) | every separator stripped first, so "1..000" saved 1000 | `groupedIntegerShape`: one separator between digit groups |
| 14 | Revenues, Germany + FiT + PV, price p90 | `Text(Bidding × CF p90)`; the hidden boxes keep the standard price and 1.000 | 0 × 0 = 0 saved | the p50 price |
| 15 | Generators turbine name "00" / "000" | the label's `Visible` fires on `Value(name) = 0` (GN:10645); its Text is the literal "true" | accepted | refused with "Value cannot be blank or '0'." (the canvas's own message, not its "true") |

**Grouping (rows 2, 4, 5, 9):** the canvas `Text(n, "#,###")` groups by THREE in every language; only the separator characters follow the language. `canvasNumberText` (`@/domain/locale`) draws the en-US layout with the language's characters; `Intl` with the full locale would group en-IN in lakhs ("12,34,567").
**Kept and recorded (#16, Planning):** an acquisition with Required = 0 saves 0 for the percentage; the canvas "in rem" save fails on `Value("N/A")/100` (PL:3868). The code app's behaviour is kept: it is a canvas failure, not a rule.
**Kept on purpose, unchanged** (documented earlier): Production PV Uncertainty 0–100, the PV Save check in both modes and the seasonality rounding (D28); the General Data Ownership % message; Grid Operator / Planning stored 0 shown as "0" (D31, D32); Generators apply-to-all heights (D27); the grid voltage in English.
**Not changed, open:** 179 PM number helpers still fall back to en-US when a screen leaves the language out (Finance 60, Production 35, Revenues 31, Planning 22, Grid Operator 13, General Data 11, Milestones 7); Generators already requires it. French grouping in the Cost app (Intl, a narrow no-break space) against the PM screens (`forLanguage`, ".") is the D70 open point.
**Tests:** UT-FIN-817, UT-PROD-132, UT-REV-163, UT-GDATA-089, UT-PLAN-064, UT-GEN-157, UT-CAPEXR-204, UT-OPEX-134, UT-LAND-146, UT-ADCOST-938; UT-FIN-204 now expects the canvas "10000000".


## D118 — Land Lease and OPEX: a period after Period 1 starts the day after the previous one ends (17 Nov 2026)

**Status:** implemented and pushed to `RounakDev1`, **NOT product-approved, not run against DEV**. Type: BUG (product owner's report, 17 Nov 2026).
**Report:** on Land Lease, Other OPEX and Operation & Maintenance, the Start Date of a non-standard contract's later periods did not equal the previous period's End Date + 1 day. A screenshot of a code-app chain created in QA showed "OPTIMIZED - 2" starting 30.04.34, the end of "OPTIMIZED" (01.05.29 + 5 years), where the canvas shows 01.05.34.

### 1. What was found (read from the code; nothing reproduced live)

| Screen | Add Period default | Picker after Period 1 | Save re-chains followers |
|---|---|---|---|
| Other OPEX and O&M (one `OpexScreen`, `mode` prop) | previous end + 1 day (`nextStartDate`), unchanged since 21 Oct | disabled (`panelFieldModes.startDate`, since D98, 6 Nov 2026) | yes, when the start or the total months changed (`planFollowingPeriodStarts`, since D98) |
| Land Lease | previous end + 1 day (`resolveStartDate`, "New" arm) | **editable** (the canvas sets no `DisplayMode`) | **no** |

No OPEX write path was found that stores end instead of end + 1, and no `toISOString` or UTC conversion exists in the period modules. The QA chain is therefore most likely stored data from before D98 (a manually picked date, or an older build); the cause is **not determined**. The QA read (`VSBCloud_QA`, read-only, 17 Nov 2026) shows the chain WTG-2613, created 27 Oct 2026 by a build whose picker was editable on every period, with period 2-4 starts of 30 Apr 2034 / 2039 / 2044 and the standard-assumption flag `No` (typed by hand); the chain WTG-2642, created 6 Nov with the D98 build, is aligned. OPEX Add Period and the picker gate are pinned by UT-PCHAIN-020..022.

### 2. What changed (Land Lease only)

| # | Canvas | This app |
|---|---|---|
| 1 | `dte_LandLease_RightPanel_NewEditCost_BodyContent_StartDate_1` has no `DisplayMode` (LL:2336): editable on every period | **DIVERGENCE:** disabled unless the row is Period 1 or the contract is new (`startDateEditable`). Twin: `startDateEditableCanvasParity` (always `true`) |
| 2 | Saving a period never touches the others | **DIVERGENCE:** an Edit save appends one `vsb_startdate` update per following period whose stored start differs from `previous start + previous duration` (`planFollowingLeaseStarts`, ordered by Period number). Saving an aligned contract writes nothing; saving any period heals following periods that drifted |
| 3 | OPEX Save re-chains only when the saved period's start or total months changed (D98), so a hand-typed chain is never repaired | **DIVERGENCE:** an unchanged save also repairs the following periods whose stored start is not `previous start + previous duration` (only those; an aligned chain writes nothing; a changed save is as D98). `planFollowingPeriodStarts`, UT-PCHAIN-023..025 |

Tests: `periodChain.test.ts` UT-PCHAIN-001..011 and 020..025; `LandLeaseScreen.test.tsx` UT-PCHAIN-030, 031. One existing assertion was changed on purpose: UT-LLUI-009 expected the picker enabled on Period 2 (the canvas); it now expects it disabled.

### 3. Not built, product questions

- **Deleting a middle Land Lease period** leaves the next period's start unchanged (a gap). The canvas has no rule for it; OPEX does not re-chain on delete either.
- **Existing misaligned rows** are repaired in the code app by the next save of an earlier period of the chain (Land Lease and OPEX). Editing a later period only repairs the periods after it; the saved period keeps its own stored start. Editing Period 1 repairs the whole chain.
- **No data was repaired.** The QA rows (WTG-2613) were only read; nothing was written to DEV or QA.

## D119 — Start-up of the Project Overview and Project General Data (17 Nov 2026)

**Status:** implemented on branch `sub/startup-optimize`, **NOT product-approved, not run against DEV, no wall-clock measurement on DEV yet**. Type: OPTIMIZE (the product owner: "reduce the load time as far as possible", scope Project Overview and Project General Data start-up, pagination, role lookups).
**Source:** a browser HAR of a first load of the deployed app (`apps.powerapps.com.har`, 17 Nov 2026, 85 entries). Its script hashes (`index-BnlhdaZv`, `components-BE8n0o2T`, `fluent-B4phQReT`, `Screen-Dc6nhaK_`) equal those of a build of `fa9281c`, so the HAR describes this source. The HAR is a 124 MB file with request headers in it: it is git-ignored now (`*.har`) and must never be committed.

### 1. What the HAR and the code showed

| # | Finding | Evidence |
|---|---|---|
| F1 | The shell showed "Please wait..." until BOTH environment-variable reads (two dependent round trips) had finished, though only header labels and click-time launch links read them | `SessionContext` `loading` included `envQuery.isLoading`; `App.tsx` blocks on `loading`. CONFIRMED (code) |
| F2 | The screen's chunk and its first reads started only after F1, and on a Project Management route after the session project's 2 round trips as well: each step waited for the one before | `routes.tsx`, `SessionContext`. CONFIRMED (code) |
| F3 | The signed-in user's lookups were a chain of five dependent round trips (user, directory entry, teams and direct roles, team roles, countries) and read every role the user holds (106 rows, 46 kB in DEV) though the badge reads five role names | `data/currentUser.ts`; HAR entry 25. CONFIRMED |
| F4 | The next project page (about 540 kB decoded) was fetched the moment page 1 landed, with its own blank-tail probe, beside the other start-up reads | `useProjectPage`; HAR entries 32 to 34. CONFIRMED |
| F5 | The Application Insights SDK (about 1 MB of source) sat in the entry bundle's `components` chunk though it starts only after the environment variable arrives | source map of `components-BE8n0o2T`. CONFIRMED |
| F6 | Every Dataverse read carries `odata.include-annotations=*`, and the SDK query string has no `$expand` | `@microsoft/power-apps` 1.3.1 `dataverseDataOperationExecutor.js`, `stringQueryOptions.js`. CONFIRMED. **Not changeable here** (a library under `node_modules`) |

### 2. What changed (each behind a switch in `src/app/startupFlags.ts`, the old value restores the old behaviour)

| # | Change | Switch | Old value |
|---|---|---|---|
| S1 | The environment variables no longer hold the first paint | `envVarsBlockFirstPaint` | `true` |
| S2 | `app/bootPrefetch.ts` (called from `main.tsx` before the first render) reads the URL (`app/bootPlan.ts`, pure) and starts the screen's chunk and first reads at once: the project list's page 1 and two filter lists; or, for General Data, the session project, the project row, the two lists, shareholders, state trackings and, when the row is in, its country's areas and utilizations. The screens read the same keys through shared query options (`project-main/queries.ts`, `general-data/queries.ts`, `SessionContext`) | `bootPrefetch` | `false` |
| S3 | The directory entry and the country map start with the user row; the roles are asked for by the five names the badge reads, server side. Chain: five round trips down to three, six reads before and after (the duplicate country list was left in place on purpose) | `parallelUserLookups` | `false` |
| S4 | The next-page prefetch waits 1,500 ms after the page is on screen. Next before then simply fetches the page, as it did without a prefetch | `nextPagePrefetchDelayMs` | `0` |
| S5 | The Application Insights SDK is fetched on demand (a dynamic import in `startAppInsights`); what arrives while it downloads queues as it did before the connection string was known. `SeverityLevel` became its four numeric values. **No switch**: a static import cannot be switched off; roll back with `git revert` | none | static import |

Business rules, filters, sorts, the page arithmetic (`named ++ blank`, `RoundUp(Total/200)`, `maxPageSize`, skip-token Next, the fresh blank probe per page view) and every write path are untouched.

### 3. Measured, and not measured

- **Measured (CONFIRMED, `npm run build`):** eager JS before (`index` + `tokens` + `fluent` + `components`): 1,532.8 kB decoded, 457.0 kB gzip. After (`index` + `fluent`): 1,261.1 kB decoded, 361.8 kB gzip (-17.7% and -20.8%). The Application Insights chunk (198.9 kB decoded, 77.2 kB gzip) is fetched after the environment variable arrives, off the first paint.
- **Pinned by tests (CONFIRMED):** the round-trip depth of the user's lookups and the filters they send (UT-CU-100..106); the plan and prefetch behaviour and that a prefetched page is found by the screen with no second request (UT-BOOT-001..028, UT-OVUI-062); the delayed next-page prefetch and a Next click before it (UT-OVUI-060, 061); the loading state (UT-BOOT-040, 041); the SDK start while it downloads (UT-AI-019).
- **NOT measured:** wall-clock load time on DEV, before or after. The HAR cannot be replayed. The expected effect is a shorter chain (F1, F2, F3), not a number: the product owner evaluates it with a new HAR of the same first load.

### 4. Open points

- **HAR order.** In the HAR, requests that depend on an earlier answer (the role reads need the user id, the page-2 request carries page 1's skip token) start within milliseconds of the first ones, which the source cannot do. The cause is not known (host-side timestamps, or a host that queues). The changes above follow the source's dependency chain and so are right either way; the measured gain should be judged on a new HAR.
- **Env vars read at click time.** Generators' approval flows read `vsb_ProjectManagementAppID` and `vsb_PrimarilyApprovalGroupID` when clicked and refuse when missing. With S1 a click in the first second after the shell appears, before the environment variables land, would meet an empty value. Switch `envVarsBlockFirstPaint` back to `true` if that matters.
- **Role names by name.** S3 compares the five names server side without regard to case, and the client still compares them exactly (UT-CU-105 pins that a role differing only in case never counts, as before). A sixth role the badge starts to read must be added to `BADGE_ROLE_NAMES`.
- **Not done, proposed:** (a) the user's `vsb_countries` read and the Project Overview's country list are two reads of one small table; (b) the cost screens' start-up was not looked at; (c) `odata.include-annotations=*` (F6) is the largest remaining payload and needs an SDK change or a different transport; (d) a persisted cache of the user's roles would save the three round trips on a repeat visit, but it would show a stale permission, so it is not proposed without a product decision.

## D120 — Contracts screen: failed and partial saves, loading and read errors, deleted rows, panels, and 15 smaller fixes (17 Nov 2026)

**Status:** implemented in the working tree of `RounakDev1`, **uncommitted, NOT product-approved, not run against DEV**. Type: ANALYSIS then BUG/OPTIMIZE (product owner: "in depth analysis and testing of the Contracts screen", then "proceed for fixing these issues"). Tests UT-CONTR-160..265.
**How the issues were found:** four read-only reviews (canvas load and display, canvas write paths, a test and coverage audit, a robustness and rules review), then a fix-planning pass that re-checked every item against the code (38 items: 23 confirmed, 13 partly, 2 refuted). Nothing was reproduced live; the Contracts screen was not exercised on DEV. The earlier "Run 3" results (D100) were a static review plus unit tests ("Local (mock)"), not a live run.

### 1. Failed or partial save (the main fix)

| # | Before | Now |
|---|---|---|
| 1 | The caches were refreshed only after a fully successful save. When the contract was created and the DevCo links then failed, the list stayed stale, the contract was invisible, and a retry created a duplicate | Refreshed on every outcome (`onSettled`). A failure after the contract was written keeps its id, so the retry updates the same row. The link step reports `ContractLinksError` |
| 2 | The panel closed before the save (D58/D60), so a failure lost everything typed | **DIVERGENCE:** the panel reopens with the typed values after a failed save. The canvas closes and resets it. Reverts by removing the reopen in `saveContractNow` |

### 2. DevCo links: only the difference is written (§2)

Before: read the old links, delete all of them, create all the selected ones (1 + D + C requests, unbounded in parallel; one failed delete stopped the creates and left the contract with no links). Now `planDevCoLinks` deletes the removed links and creates the added ones (an unchanged selection is 1 read; a +2/-1 edit is 4 requests), through the concurrency gate, and a 404 on a link delete counts as already gone. **A link whose account the picker cannot show (an inactive account) is left alone** (N1): the earlier code deleted it on any save. The canvas `RemoveIf` removes every row of the contract; this is a **DIVERGENCE** (safer). Deletes stay one request each: Dataverse has no `DeleteMultiple` for standard tables (`GENERATORS-BULK-DATAVERSE-ANALYSIS-AND-PLAN.md`). `CreateMultiple` for the added links was not built (needs a DEV probe).

### 3. Editing a row somebody else deleted (§3)

The SDK sends an update as a PATCH without `If-Match`, which Dataverse treats as an upsert, so Save on an Edit panel re-created a contract or payment target that another user had deleted, without the owning business unit (rule 4 shape). `saveContract` and `savePaymentTarget` now use `updateRecordIfExists` and report `RecordGoneError` ("record gone" text). If the contract left the list while its Edit panel was open, the save no longer turns into a create. **NEEDS-LIVE-CHECK:** the upsert behaviour on a deleted row was read from the SDK source and `client.ts`, not tested on DEV.

### 4. The screen waits for its data; errors are shown (§4, rule 19)

The contract Add and Edit commands stay off until the contracts, accounts, cost rows, DevCo contracts, DevCo links and payment targets have all answered (the payment-target commands wait only for the targets), and the form recalculates when the rows arrive (before, a form opened early saved zero totals, and an Edit opened early deleted the old links). The links and targets queries no longer lose their data when the contract count changes. A failed secondary read shows a banner (`contracts-data-unavailable`, **NEW TEXT**) and keeps Add and Edit off. The full-screen error appears only when the contracts failed with no data, so a failed background refresh no longer unmounts an open panel.

### 5. Panels (§5), project switch (§6), margin seed (§7), delete text (§8)

- The three panels ignore an outside click, as the canvas overlays do (`keepOpenOnOutsideClick`). Escape and ✕ still close.
- The screen is keyed by the project, so going back to an already loaded project no longer carries over the other project's open panel or form.
- The standard-assumption margin seed: both assumptions are read on mount (the canvas preloads them), the margin is seeded once per panel and never over a margin the user touched or when a refetch brings equal data.
- A failed delete says "could not be deleted correctly" (**NEW TEXT**, modelled on the Admin Cost screens); it said "saved" before. The canvas delete has no error text at all.

### 6. Smaller fixes

| Item | Change |
|---|---|
| LD-1 | The "Total cost of contract" box is hidden for a Fixed Value margin and for an Edit of a stored Margin = No contract with a stored margin type, as the canvas clips it (height 0). The total is still computed and saved |
| LD-6 | The Payment Date column is right-aligned, as the canvas |
| LD-8 | Four-digit numbers keep their separator in es, it, pl and pt-PT (`canvasNumberText`, as D117) |
| RB-12(b) | The cost sum no longer spreads an array (it threw above about 120,000 rows) |
| TS-13 | The standard-assumption read takes the oldest match, so two matching rows give one seed |
| RB-7 | The inline canvas strings of `Screen.tsx` are in `MSG` (bytes unchanged); the card captions, empty-state and loading texts are marked NEW TEXT where the canvas has none |
| RB-14 | A create with no owning business unit prints a `[VSB]` warning; stale demo-build comments rewritten |
| LD-11, 12, 14, 15, 16 (§9) | Comment-only `DIVERGENCE` tags: the read-only Calculated box, Recalculate without a closing date, the blank-Description and no-account messages (D-4), the picker start (`vsb_projectstartdate`), a stored closing type "None" shown as Plan. WR-7 and TS-12 comments describe the canvas behaviour; the code is unchanged |
| Tests | 106 new test ids. The four save and delete hooks, the contract reads and the save gate (`canSaveContract` equals "no errors" over 3,000 seeded forms) run as real functions; before, the screen tests mocked `./hooks` and `data/contracts.ts` was at 24% coverage |

### 7. Not built (decision or live check needed)

- **WR-3, the standard-assumption lookup.** The canvas writes `'BoP Standard Assumption Contract': Blank()` on every save (`Contracts Screen.pa.yaml:7342`); this app does not, so an edited seeded contract stays linked to its assumption. A null bind patch was written and checked but **not applied**: nobody has tested that Dataverse accepts it on this table, and a refusal would fail every contract edit. Product question: clear it as the canvas does? Test on DEV first.
- LD-7 (card date locale, needs a live look), RB-10 (a Payment Description that cannot be fixed, needs a decision), RB-8 (aria-labels with record names and the generic panel test ids: renaming risks Tosca modules), RB-6 (raw error text is canvas parity), RB-12(a) (`fetchAll` cap, shared code), the weak tests TS-6..TS-8.
- **D101 extension (LD-9):** payment targets, DevCo links, DevCo CAPEX contracts and CAPEX cost rows also keep `statecode eq 0` where the canvas has no state filter. Only contracts and accounts were recorded; the same product question applies to these four.
- A lookup join filter and `$apply` aggregates for the load chain were not tried (live check). Request counts above are derived from the code, not measured.

### 8. Verification

`npm run verify` on the working tree (17 Nov 2026, on top of `1706b7e`): exit 0, `check:power` 96 registered / 0 problems, typecheck clean, lint with no new warning (the one `set-state-in-effect` warning in `contracts/Screen.tsx` is the seed effect, present in the committed file too), the control-label and canvas-identity gates clean, **277 test files, 6,133 tests passed, 3 todo**, build OK. **Not run:** knip, the E2E parity suite, any check on DEV or against live Dataverse; the null-bind, the upsert-of-a-deleted-row and the lookup-join questions of §3 and §7 are open until a DEV test.
## D121 — Generators screen: the O&M guard, failed second saves, data loading, double saves, text length, business unit and 12 smaller fixes (17 Nov 2026)

**Status:** implemented in the working tree of `RounakDev1`, **uncommitted, NOT product-approved, not run against DEV**. Type: ANALYSIS then BUG (product owner: "run the detailed in depth testing and identify and flag the issues on the Generator Screen", then "proceed for these fixes"). Tests: UT-GEN-1211..1271, UT-GENDATA-READ-001..012, UT-GENHOOK-001..013, UT-PLANWRITE-027..031 (six new test files; the suite grew by 78 tests, from 6,133 to 6,211; the implementing agent counted 84 new cases, the difference is not explained; existing tests changed on purpose are listed in §9).
**How the issues were found:** five read-only reviews (canvas load and display, canvas writes for WTG types and turbines, canvas writes for PV / BESS / Hydrogen / Substation / Replace / flows, a test and coverage audit, a robustness and rules review). Nothing was reproduced live; the screen was not exercised on DEV. Items already recorded in D27, D89, D97, D99, D115 and D116 were not re-reported.

### 1. A failure of the second save step says the type was saved (§1)

A WTG type save is two jobs: the type, its turbines and the roll-up, then the O&M device-type row and the allocations. A failure of the second job was reported with that job's counts only, so the user read "nothing saved" and pressed Add again (a duplicate type). Now any failure of the second plan or of the flow call between them raises `PartlySavedJobError`: whole-job counts ("N of M changes had already been saved") and a sentence that the rows stay (**NEW TEXT**). The landed / maybe-landed / deleted accounting the rollback uses is unchanged. A plain `Error` from a flow call is wrapped the same way.

### 2. The O&M delete guard waits for its answer (§2)

**Before:** Delete Generator Type, Deactivate and Delete PV Module read the O&M dependency from a query that returned "no dependency" while pending or failed, so a click in the first seconds, or after a 403, opened the confirm dialog and the delete removed the O&M costs. **Now:** the three commands are disabled until the read has answered, with a tooltip (`GUARD_READ_MSG.opexChecking`, **NEW TEXT**); a failed read keeps them disabled, shows the banner `generators-opex-unavailable` (`opexFailed`, **NEW TEXT**), and `onCommand` refuses as well.

### 3. Loading and refresh (§3)

- The turbine and model data are kept while a new set loads (`keepPreviousData`; for turbines only within the same project), and every Save and Replace button, and the commands, wait while the data settles (`dataSettling`; the tooltip `GUARD_READ_MSG.settling` is **NEW TEXT**). Before, a Save pressed right after another save worked on an empty turbine list and could repeat turbine names, and a turbine, PV or type save before the price index or the device costs had loaded wrote cost 0.
- A failed background refresh (window focus, wake from sleep) keeps the screen and an open panel and shows the banner `generators-data-unavailable` (**NEW TEXT**); the full-screen empty state remains for a failed read with no data. The canvas ignored such failures.

### 4. Name and supplier length (§4)

The PV label and Other Supplier allowed 512 characters (the canvas value) where Dataverse allows 100, and **Replace PV deleted the old type before the create that then failed with HTTP 400**. The cap is now 100 for the PV label and Other Supplier and for the BESS, Hydrogen and Substation name and supplier (read from the schema JSONs and pinned by a test), with a message (**NEW TEXT**). **DIVERGENCE:** the canvas allowed more; the canvas value is kept as `PV_MODULE_LABEL_MAX_LENGTH_CANVAS`.

### 5. A project with no owning business unit (§5)

The 12 plan builders that create rows are refused (NEW TEXT) when the project's business unit is blank, as the bulk path already did; before, the single create omitted the bind and the rows were invisible to colleagues in other business units (CONVENTIONS rule 4). Edit and delete plans are unchanged; `planReplacePvType` propagates the refusal, so the old type is not deleted when the new one cannot be created. The shared `OWNING_BU_BIND` and `bind` are used; `owningBusinessUnitBind` was not, because it validates GUIDs and about 25 existing tests use ids like "bu-1".

### 6. Smaller fixes (§6, §7, §8 and untagged)

| Item | Change |
|---|---|
| §6 PV Degradation 1st Year | **DIVERGENCE:** opens with the raw stored value (three decimals); it rounded to two, so an unchanged edit saved 0.13 for 0.125. The canvas formats it with `0.0#` |
| §7 Failed Add PV | The AllWTG allocation back-fill also runs when an edit creates the missing unit (before, only on a new type) |
| §8 Pager | The pager and "Generators: N" use the loaded turbine rows, not the stored count |
| Double save | A Save, Replace or delete confirm refuses a second job while one runs (a ref guard in `run`; every save handler returns early); the progress spinner is portalled above the drawer. A same-tick double click cannot be simulated in jsdom; the test covers a delete confirmed during a save |
| Project switch | The screen is keyed by the project (as Contracts, D120 §6) |
| Total Height box | Shows `130.4`, not `130.39999999999998` |
| Tests | Real loaders against a mocked SDK (`data/generators.ts` had 24% statement coverage before; not re-measured), the write hooks, the real `usePlanWrite` for a refused delete; the permission chip labels, the delete confirmation texts and the flow set-up error are pinned; `UT-GEN-914` (used twice) is `UT-GEN-1211` on the newer one; the dead exports `PLANT_LOOKUP` and `TYPE_VALIDATION_ROWS` are removed |

### 7. Not built (decision or live check needed)

- **A type left without its O&M device-type row** when the first job fails (the row is created only in the second job; the canvas created it right after the type).
- **Refusing a save when the price index or the model is missing** (cost 0 is also the canvas's behaviour).
- **Out-of-country Replace Generator:** no rollback when the permission request fails, and no roll-up (a declined Replace leaves the old type in Plant WTG totals).
- **The approval cancellation also runs for an Approved type** (the canvas gate is the same).
- Counts and AllWTG costs read from the 30-second cache at write time instead of live; the flags-on guard gaps (`guardedUpdates`, `status`); the strict "already gone" delete check (needs DEL-0 on DEV); no retry for single writes; no `stopOnFailure`; panels closing on an outside click; the trailing-separator number ("5."); the card header click, tooltips, per-card test ids and turbine grid sort.
- **`loadTurbineAllocations` drops an allocation that has no cost** (`if (costId)`); a delete never removes it. Pinned by UT-GENDATA-READ-007, not changed: product question.

### 8. Corrections to this log

D115 and D116 said "Nothing is on `RounakDev1`, `master` or DEV". Both are on `master` and `RounakDev1` since `dc9187d` (16 Nov 2026) and the code has been deployed to DEV with later builds (the latest on 17 Nov 2026); **the hardened delete path has no flag, was not exercised on DEV with the test plans, and is live** (D116 R1). The two Status lines are corrected.

### 9. Verification

`npm run verify` on the working tree (17 Nov 2026, on top of `255aaa8`): exit 0, `check:power` 96 registered / 0 problems, typecheck clean, lint with no warning in a file this change touched, the control-label and canvas-identity gates clean, **283 test files, 6,211 tests passed, 3 todo**, build OK. **Not run:** knip, the E2E parity suite, any check on DEV or against live Dataverse, the double-click case in a real browser (jsdom cannot send a same-tick double click), and the O&M guard against a slow or failing read. Existing tests changed on purpose: UT-PLANWRITE-008, 012 and 025 (the error text now carries the saved-rows note), UT-GEN-215 (a project with no unit now refuses instead of sending rows without the unit key), UT-GEN-914 renamed.

## D122 — Application Insights sends nothing from QA: console diagnostics and a start-up that can recover (17 Nov 2026)

**Status:** code on a branch, not approved, not run on QA. The root cause is NOT confirmed; the console lines below are how it gets confirmed.

### 1. Symptom

DEV shows sessions and users in Azure Application Insights. In QA (10 testers) nothing arrives. The QA environment variable `vsb_ApplicationInsightsConnectionString` was confirmed by the product owner to hold the correct QA connection string (DEV and QA use different resources, which is why the variable exists).

### 2. Evidence

| Claim | Basis |
|---|---|
| The connection string is not in the build; it is read at run time from the Dataverse environment variable, then `startAppInsights` runs (`SessionContext.tsx:77-81`, `data/project.ts:46`) | **CONFIRMED** (code) |
| Before this change telemetry went off silently, with no console line, when the value was empty, when the read failed, or when the SDK could not send; the first answer won for the life of the page | **CONFIRMED** (code) |
| The SDK reports a refused batch to a notification listener with the HTTP status (`eventsDiscarded(items, 1, statusCode)`); a batch the server accepts calls `eventsSent`, and so does a beacon the browser merely queued (see §7) | **CONFIRMED** (SDK 3.4.5 source, `applicationinsights-channel-js.js` `_onError` / `_onSuccess`) |
| Code apps get a per-environment Content Security Policy, set in the Power Platform admin center (Environments > Settings > Product > Privacy + Security > Content security policy > App). Its default `connect-src` is `'none'`; Microsoft says an enforced CSP "might block" App Insights telemetry and to allow the endpoints | **CONFIRMED** (official docs: learn.microsoft.com/en-us/power-apps/developer/code-apps/how-to/content-security-policy and .../how-to/set-up-azure-app-insights) |
| `VSBCloud_Dev` did not enforce a CSP on 6 Nov 2026 (`iscontentsecuritypolicyenabled = false`, `18-AZURE-MAPS-IN-THE-CODE-APP.md` §4). That column is the model-driven setting; the code-app setting is `PowerApps_CSPEnabledCodeApps` | **CONFIRMED** for the column, **PLAUSIBLE** that it also describes code apps |
| QA enforces a CSP, so the ingestion host is blocked | **PLAUSIBLE** (fits "works in DEV, nothing in QA"; QA's setting was not read) |
| The browser SDK cannot send to a resource with Local Authentication disabled (Microsoft lists it as unsupported for Entra-authenticated ingestion) | official docs for the SDK limitation; that QA's resource is configured so is **PLAUSIBLE** |

### 3. Ranked causes (QA, given a correct variable value)

1. **CSP blocks the ingestion host** (browser console: `Connecting to 'https://…in.applicationinsights.azure.com…' violates … connect-src`). Fix is configuration: allow the host in QA's CSP. Not fixable in code.
2. **The QA resource has Local Authentication disabled** (the SDK's batches come back 401/403). Fix is on the Azure resource.
3. **QA users cannot read Environment Variable Definition / Value**, so the read fails and telemetry stays off (and, before this change, stayed off after a later successful refetch).
4. **"Users" stay low although events arrive** because the code deliberately attaches no user identity (`sanitize.ts`); not changed (product owner: no decision, recommended approach kept).

### 4. What changed (`src/appInsights/`, `src/app/SessionContext.tsx`)

- Every start prints, to the browser console only, `[VSB] ACTION Application Insights …` lines: the **complete connection string** (product owner's request), the host it sends to, the app id, the exact CSP entry to add and where; or `OFF` with the reason (empty value, read failure with its root cause, SDK not starting, SDK chunk not downloading); a malformed value (quotes, missing or non-GUID key, non-https endpoint) is named.
- After start: `SENT (not confirmed)` for the first batch handed to the browser (not proof of delivery, see §7); `FAILED … (status N)` with the meaning of N for a refused batch (0 = no reply reached the browser: CSP, firewall, ad blocker; 401/403 = local authentication; 400 = key), capped at three lines plus one note; `BLOCKED by the Content Security Policy` once, from the browser's `securitypolicyviolation` event for the ingestion host.
- `loggingLevelConsole: 2` shows the SDK's own warnings and errors.
- **Recovery:** if the environment-variable read fails, a later successful read now starts telemetry (before, the first answer won for the life of the page). An empty value is still a real answer, so `UT-AI-010` is unchanged.
- The lines do not go through `trace()`: its sink would send the connection string out as telemetry (`UT-AIDIAG-019`). Cost: O(1) per event (two counters, one flag); no extra request.
- Tests: `UT-AIDIAG-001…009` (`diagnostics.test.ts`, pure), `UT-AIDIAG-010…019` (`appInsights.diagnostics.test.ts`, with a fake SDK). No existing test was edited.

### 5. How to confirm on QA (manual, not done)

Open the QA code app, DevTools > Console, filter `Application Insights`. Read the lines: `OFF …` names the cause directly; `BLOCKED …` or `FAILED … (status 0)` is cause 1; `FAILED … (status 401/403)` is cause 2; `SENT (not confirmed)` alone, with no FAILED or BLOCKED line, does not prove delivery (see §7); then the resource or filter in the Azure portal is the next place to look. Compare the printed connection string with the QA resource's.

### 6. Not done / open

- QA's CSP setting, the QA resource's Local Authentication and the testers' security role were not read (no QA access from here).
- The new delivery lines were tested against a fake SDK only, not against a real ingestion endpoint.
- No user identity is attached (`setAuthenticatedUserContext`); revisit only on the product owner's decision.

### 7. Addendum (17 Nov 2026): what the DEV console showed, and the follow-up change

The product owner supplied the browser console of the **deployed DEV app** (environment `be41add6-…`). It settles the root cause and corrects three statements above.

**Evidence (all CONFIRMED from that log and the SDK 3.4.5 source):**

| Finding | Basis |
|---|---|
| The environment variable was read, parsed and the SDK started; the full connection string printed, sending to `https://westeurope-5.in.applicationinsights.azure.com` | console lines |
| The enforced Content Security Policy is `connect-src https://*.atlas.microsoft.com https://atlas.microsoft.com` (the Azure Maps allow-list of `18-AZURE-MAPS-IN-THE-CODE-APP.md` §4). Application Insights is not in it | violation text in the log |
| The browser refused `…/v2/track` (`BLOCKED by the Content Security Policy`), and the SDK reported `Failed to send telemetry … Status:0` and `FAILED … (status 0)` for 2, 17 and 1 items | console lines |
| A second host was refused: `https://js.monitor.azure.com/scripts/b/ai.config.1.cfg.json`, which SDK 3.4.5 requests by default (`AppInsightsCfgSyncPlugin`, `cfgUrl`) | log + `applicationinsights-web.js` |
| `[Violation] Permissions policy violation: unload is not allowed` about ten times: the player forbids `unload`, which the SDK registers | log |
| The `OK … accepted the first 2 item(s)` line was followed by `FAILED` for the same items. The SDK calls `eventsSent` when a beacon is only queued (`_onBeaconRetry`), so that line was wrong | log + SDK source |

**Root cause: the policy blocks the ingestion host, so nothing reaches Azure and no sessions or users can appear.** The deployed DEV app is blocked as well, so this is not specific to QA.

**Corrections to §2 to §5:**
- "`VSBCloud_Dev` did not enforce a CSP" (from the Azure Maps doc) described the model-driven setting (`iscontentsecuritypolicyenabled`). The code-app policy is on in DEV, with the Maps hosts only.
- Cause 1 (CSP) is now CONFIRMED for DEV and still PLAUSIBLE for QA (QA's policy was not captured). Cause 3 (no read access to the environment variables) is ruled out for the DEV user.
- "DEV works" most likely means DEV was seen working from `pa app run` / `pac code run`, where the page is served from localhost with no policy (PLAUSIBLE, not confirmed). Check: in the DEV Application Insights logs, `pageViews | where timestamp > ago(30d) | summarize count(), max(timestamp) by host=tostring(parse_url(url).Host)` (not run). A host of `localhost` means it only came from local runs.

**Required configuration (no code can bypass a policy; not part of the solution or `config_*.json`):** in the Power Platform admin center, for each environment (DEV, QA, Prod): Settings > Product > Privacy + Security > Content security policy > App, add that environment's own ingestion host to `connect-src` (DEV: `https://westeurope-5.in.applicationinsights.azure.com`; QA: the host in its `Application Insights sends to …` console line), and keep the Azure Maps entries. With the change below the policy needs **only** that one host. Add it to the QA and Prod release checklist.

**Code change (`src/appInsights/appInsights.ts`, `SDK_CSP_FRIENDLY`):**
- `extensionConfig.AppInsightsCfgSyncPlugin.blkCdnCfg: true`: the SDK no longer fetches `js.monitor.azure.com` (a second host to allow, and a call to a remote config this app does not use). Nothing else uses that config.
- `disablePageUnloadEvents: ["unload"]`: no more Permissions-Policy violations. The SDK still flushes on `beforeunload`, `pagehide` and `visibilitychange`.
- The first-batch line now reads `SENT (not confirmed)`: handed to the browser, not delivered. Delivery is shown by the absence of `FAILED` / `BLOCKED` and by the Azure portal.
- Tests: `UT-AISDK-001…003` (the real SDK in jsdom with the network stubbed; 001 is the control: default settings DO request the CDN config and register `unload`), `UT-AIDIAG-020`; `UT-AIDIAG-016` now expects the new wording.

**Noticed, not changed (outside this decision):**
- `platform/powerClient.ts` treats every metric except `sessionLoadSummary` as a `networkRequest`. The host also sends `dataRequestsSummary`, which prints `[VSB] HTTP undefined undefined → undefined · NaN ms` and adds NaN to the open action's timings.
- The DEV host's request metrics reach the log with `statusCode` undefined (`→ undefined`), so the `statusCode >= 400` error trace never fires there. Cause not determined.

**Not done:** the CSP change itself (an administrator action in each environment); a console check on QA; a check against a real, unblocked ingestion endpoint.

## D123 — OPEX (Operation & Maintenance, Other OPEX): 11 functional differences fixed to match the Canvas (17 Nov 2026)

**Status:** uncommitted (working tree, branch `fixes`), not on DEV. (D118 is taken on `master` / `RounakDev1`.)
**Report:** the OPEX comparison of 13 Nov 2026, re-checked against the code of 17 Nov ("check for all the bugs if something is fixed then give me new list"); "fix 11 changes" (the "fix now" group of the recommendations).

| # (list of 17 Nov) | Canvas | Code app before | Now |
|---|---|---|---|
| 1 | The panel closes only through ✕ and Cancel: the backdrop has no OnSelect and there is no keyboard dismissal | Escape and a click on the backdrop closed it and dropped the form, with no warning | `FormPanel keepOpenOnOutsideClick keepOpenOnEscape` (the second is new, opt-in): both do nothing. ✕ and Cancel unchanged |
| 13 | Add Contract Type / Add Period set `locSelectedOpexCost: Blank()` (`:593`, `:625`, O&M `:3031`) and make the card the selection's owner; Cancel / ✕ restore nothing | The row stayed selected; after Cancel every command was off and the row needed two clicks | `selectionOnAdd(card)`: no row selected, the card owns the selection. Edit → Cancel still keeps the row (as the Canvas) |
| 3 | `txt_…_InflationStartYear.Value` (`:7583-7594`) reads the Start Date; a modern TextInput re-takes its Value when the result changes | Computed once on open; a new cost type moved to another year kept the old year (and the country % looked up with it) | `inflationStartYearOnDateChange` on a picked date and on the reset-to-COD icon: the box moves to `Year(date) + 1` only while its default depends on the date (not while adding a period, not on a row with its own year) |
| 6 | The hidden Area dropdown defaults to the project's zone; the row's stored area is commented out of `DefaultSelectedItems` (`:7684-7719`) | The row's (or parent's) stored area won | Always `Substitute(gblAreaWithRegion, "Italy_", "")`, for the country % lookup and the Save. Non-Italian projects: blank, as before |
| 5 | `rdg_….OnChange: Reset(txt_…_Threshold_Individual)` resets to its Default, the edited row's figure (`:8317-8321`) | The box was emptied | The edited row's stored figure (empty on Add) |
| 9 | `Text(stored, "0.0")` (`:7811-7822`): a stored 0.0 % opens as "0.0" | Opened empty (the book read a blank and 0 alike), so Save stayed off until retyped | Opens "0.0". The grid cell still shows a stored 0 as empty (O-9, reproduced) |
| 19 | A blank duration / frequency is an empty cell (`:1992-2040`, `:1540`) | "0 years", "0 months", "1" | Empty cells. `CostPeriod.years / months / frequency / inflationPercent` are now nullable; the OPEX loader keeps a blank as null, Land Lease still reads `?? 0` / `?? 1`; the date arithmetic counts a blank as 0, as `DateAdd(…, Blank())` |
| 21 | `Text(individual, "###,###.0")` in the user's language | en-GB (the D117 leftover) | `canvasNumberText`, as the other grid cells |
| 23 | `OnVisible` re-reads the costs on every visit (`:118-124`) | The app-wide 30 s cache showed the previous visit's rows | `useCostBook(undefined, { everyVisit: true })` on the OPEX screen only: re-read on every visit. The cached rows show at once and the re-read runs behind them (no loader on a second visit); other Cost screens unchanged |
| 24 | The device cards are rebuilt on every visit (`:76-117`) and after Add Standard Contract (`Refresh(DeviceTypesInProjects)`, `:3327-3407`) | 5-minute cache, not refreshed by the import | `useOpexDeviceTypes` re-reads on every visit; Add Standard Contract invalidates it |
| 7 | `'Owning Business Unit': gblSelectedProject.'Besitzer (Unternehmenseinheit)'` in the unconditional Patch (`:8794`) | Written on create only | Bound on every save |

**No new divergence:** every row now follows the Canvas. For #1, keyboard users close the panel by tabbing to ✕ or Cancel, as on the Canvas.
**Not changed:** the other open items of the 17 Nov list (#2, #4, #8, #10-#12, #14-#18, #20, #22, #25, #26 and the UI items) — see the recommendations; #12 (D118) is not on this branch.
**Tests:** UT-SETPANEL-025, UT-OPEX-135…138, UT-BOOK-077, UT-PWRITE-049, UT-OPEXLOAD-001…004, UT-OPEXUI-055…061; UT-BOOK-021 and UT-PWRITE-022 now expect a blank to read back as null.
**Needs a live check:** Esc / backdrop on the OPEX panel; Add Period → Cancel; a new cost type whose Start Date moves to another year; an Italian project Edit; a second visit to O&M / Other OPEX (no loader, fresh rows); a generator added on the Generators screen showing on O&M.


## D124 — Contracts, Add / Edit Development Contract: the opened DevCo account rows laid out as the Canvas (17 Nov 2026)

**Status:** uncommitted (working tree, branch `fixes`), not on DEV.
**Report:** "want same as canvas opening area checkbox alignment" (Edit Development Contract, an opened `10001 Development Expenses`, code app beside Canvas).
**Canvas** (`gal_Contracts_RightPanel_NewEdit_Costs`, Contracts Screen Y:6294-6528): the leaf gallery is inset `X: =10` on both sides; each 30-high row has the name at `X: =40` (`lbl_Contracts_List_Card_Body_PaymentTargetsHeader_Name.X`), `Width: =Parent.Width/2`, 8 pt (`ExtraExtraSmall`), padding 6, no wrap; the 120-wide right-aligned 8 pt total right after it; the 32-wide checkbox at `Parent.Width-Self.Width-30`, its box under the header's checkbox; and, on a leaf another contract uses, `rec_…_CostssRow_Used`: a 20 x 20 square, 1 px `gblAppColors.Warning` border and a 12 % Warning fill, over the checked read-only box, with the "Used in contract" tooltip. The used leaf's caption is not greyed.
**Code app before:** 14 px names from X 28 that ran to the total and were cut off with "…"; the total 22 px left of a checkbox column 15 px left of the header's (the browser scrollbar took the rest); a used leaf drawn as a native grey checkbox (its orange `accent-color` does not show on a disabled box) with a grey caption; no cost row showed "0".
**Now:** `canvas.css` (D124 comments) places the name, total and checkbox as above, the list keeps a reserved 10 px canvas scrollbar (`canvasScrollbar`, shared with Land Lease / OPEX) so the column does not move when a group scrolls, and draws the orange square (`rec_Contracts_RightPanel_NewEdit_CostssRow_Used-<id>`, with the tooltip). The total is `devCoLeafTotalText`: **"-" when the account has no DevCo cost row**, as the canvas `Coalesce(Text(Sum(…)), "-")` shows it (the canvas `Sum` of an empty table is Blank — CONTR-058's reading that the dash is never reached was wrong); "0" when the rows add up to 0.
**Not changed (recorded product decision CONTR-057):** inactive CAPEX accounts stay hidden from the picker (`listCapexAccounts` keeps `statecode eq 0`); the canvas lists all states. That is most likely why "81005_0 Land Survey / Land Measurement" (used by another contract, "-") shows on the Canvas and not in the code app — not checked against the data.
*Lifted for the DevCo picker (user request, 23 Nov 2026):* the project Contracts screen now reads the chart of accounts in every state (`listCapexAccounts({ includeInactive: true })`, key `qk.capexAccountsAll`), as the canvas does, so an inactive subaccount is listed there too. The Contracts settings screen keeps the active-only list.
**Tests:** UT-CONCHECK-004 (now with the inset and the gutter), UT-CONCHECK-006, UT-CONTR-009 (the dash), UT-CONPANEL-011, UT-CONPANEL-012. jsdom has no layout, so the positions need a look beside the Canvas.

## D125 — Finance: the `drp_` dropdowns open the canvas list (17 Nov 2026)

**Status:** uncommitted (working tree), not on DEV.
**Report:** "dropdown hover color is not same for Start Repayments month and year, KfW Tranche, Tenor, Commitment Fee period month and year".
**Canvas:** every `drp_` / `Drp_` dropdown of the Finance panels is a `DropDown@0.0.45` with no list styling (it has no Selection / Hover properties): it opens the canvas list, no check-mark and one square row white on #1967d2 (the selected one, until the pointer or the keys move to another). The `cmb_` controls are `ComboBox@0.0.51` and open Fluent's list.
**Code app before:** Finance draws its own dropdown (`SelectChoice`), which had Fluent's list on every control: a grey hover, a check-mark and a rounded black ring. The other PM screens' `ChoiceField` already drew the canvas list.
**Now:** `ChoiceField` exports its list style (`useCanvasListStyles`) and `SelectChoice` puts it on every non-combo dropdown: Senior Debt KfW-Tranche (Y:9562), Tenor YY / MM, Start Repayment YY / MM, Frequency of Repayment, Commitment Fee Free Period YY / MM, Fixed Interest Rate YY / MM, the Step-Up year, and DSRA / DSRF Base Rate (Y:16062). The five `cmb_` combos (VAT Base Rate, Bank, Duration of Saving, the two DSRA durations) keep Fluent's list, and their standard-value list colour.
**Tests:** UT-FIN-924.

## D126 — Contracts: the Payment Targets bar icons are blue (17 Nov 2026)

**Status:** uncommitted (working tree), not on DEV.
**Report:** "icon color should be blue, it is part of contract screen" (Payment Targets: Add Period, Edit, Delete).
**Canvas:** `pcf_Contracts_List_Card_Body_PaymentTargets_CommandBar` (Contracts Screen Y:1398) is a `cat_PowerCAT.CommandBar` with `Theme: =gblAppThemeJson`, the same control as the screen bar `cmd_Contracts_CommandBar` (Y:436): an enabled command's icon is the theme blue, a disabled one's #c8c6c4.
**Code app before:** the bar is built by hand and had only the shared row geometry (`useCommandRowStyles`), so its icons took Fluent's neutral colour; the screen bar (`CommandBar`) was already blue.
**Now:** `CommandBar` exports its button skin (`useCommandBarStyles`) and the three period commands wear it: the blue icon, #c8c6c4 disabled, and the PowerCAT hover / pressed fills. The captions keep the colours sampled on 12 Nov 2026 (#242424, #a19f9d disabled; `canvas.css`), which outrank the skin's.
**Tests:** UT-CONTR-152.

## D127 — Cluster Checklist screen: approvals and gates must be known before actions, failed refreshes, quiet cluster visits, stale clicks and 12 smaller fixes (17 Nov 2026)

**Status:** implemented on the local sub-branch `sub/cluster-checklist-analysis` (from `master` at `c1a292d`), **NOT product-approved, not run against DEV**. Type: ANALYSIS then BUG/OPTIMIZE/ACCESSIBILITY (product owner: "in depth testing on the functional and non functional aspect ... on the Cluster Checklist screen", then "proceed for fixing these issues"). The screen need not translate the canvas YAML literally; its utility, function, non-functional quality and UI must be the same or better. Tests: UT-CHKLST-083..107 and 923..944, UT-CHKHOOK-001..017, UT-CHKDATA-001..016.
**How the issues were found:** five read-only reviews (load and display, writes and workflows, non-functional, UI and accessibility, test audit); the report is `CLUSTER-CHECKLIST-ANALYSIS-2026-11-17.md`. Nothing was reproduced live and no browser was used; the screen was not exercised on DEV. The two checklist approval flows (D81) have still never run live.

### 1. Approvals, gates and the first load must be known before an action (§1)

**Before:** the approval settings (a second query) and the gates (a third, after an Entra lookup) loaded after the rows and the project. Until then no approval icon existed, so **Complete patched a task that needs approval straight to Completed, with no approval, mail or message**, and a gated cluster looked ungated (Move and Save looked like a direct move). A failed settings read looked like "no approval rows". The first paint also showed "Tip: For selected technology cluster checklist is not available." and a Draft view that then jumped. **Now:** Complete and In Progress on a row stay disabled, with a tooltip (**NEW TEXT**), until the approval settings are known; a failed read shows the banner `checklist-approvals-unavailable` (**NEW TEXT**) and keeps both off, and `onRowAction` refuses as well. While the first load is pending the stepper is empty, "Move to", Reset and Cancel Approval are not drawn and Abandon / Inactivate are off; a loader (`checklist-loading`) replaces the tip and the table; the tip shows only once the project has loaded. **DIVERGENCE:** the canvas read the approval row live per row; the code app loads it in one query and waits. In Progress is gated too, because it resets the approval state (beyond the first scope text).

### 2. A failed Entra lookup no longer drops the approval mode or the gates (§2)

The mail lookup is one `aadusers` read per person, and one failure rejected the whole approval-settings and gates queries. It is now per person (`Promise.allSettled`): the persona tooltip loses the mail, the approval mode and the gates stay.

### 3. A failed refresh keeps the screen (§3)

The whole screen was replaced by the error page on any query error, even a failed background refresh with data (window focus, wake from sleep), taking an open panel with it; the page said "Use Refresh to try again" and had no Refresh. **Now:** the full-page error only for a failed read with no data; otherwise the banner `checklist-data-unavailable` (**NEW TEXT**) and the screen stays; the error page has a Refresh action; a failed history read shows `checklist-history-unavailable` (**NEW TEXT**) instead of an empty list. Same pattern as D120 §4 and D121 §3.

### 4. Template creates run in parallel (§4)

Opening a cluster created its N tasks one request at a time (the comment said "one `$batch`", which was wrong). They are now one concurrent group (8 at a time) with stop-on-failure. **Not done:** `createMany`, because the PM bulk backend registration is unverified.

### 5. Guarded updates (§5)

Row and tracking updates were plain PATCHes, which Dataverse treats as upserts: a row an admin deleted (`SynchroniseProjectTaskList`, `vsb_todelete`) was re-created with only the edited columns and no business unit. The row patch, the transition's two trackings, Reset, the terminal change, the cancel patch, both approval patches and the flow write-back are now guarded (an extra read per write) and report `RECORD_GONE_TEXT`. The project patches, the back-fill and ensure-tracking stay unguarded (low risk).

### 6. Stale clicks are refused (§6)

Save and Reset re-read the tracking and refuse when it no longer matches the button (Reset allows In Progress, Rejected or Request canceled, as the button does). Request Approval refuses on a Completed cluster, an In Progress cluster that already has a flow run id, or a task already In Progress or Completed (**NEW TEXT**). Two tabs can no longer both send an approval mail. The window between the read and the write remains (no `If-Match`).

### 7. Cancel flow with a blank app id (§7)

The cancel flow was called with `appId ?? ""` after the tracking had already been patched. It is now refused, with a message (**NEW TEXT**), before anything is read or patched.

### 8. A quiet cluster visit (§8)

`prepareCluster` always ran through the blocking write job, then every active query was refetched, states, gates and Entra lookups included (about 26 to 30 requests for a visit that wrote nothing, derived, not measured). Now it reads first without an overlay and **skips the job when the plan is empty**; a write refreshes only the project, trackings, rows, approvals, history and the other screens' project keys (`checklistWriteKeys`; `PlanJob` gained an optional per-job `invalidate` in `usePlanWrite.ts`, additive). The command bar Refresh still refreshes everything.

### 9. Smaller fixes (§9 to §12)

| Item | Change |
|---|---|
| §9 back-fill | Prepare runs only after a successful back-fill, so its error is no longer cleared by the next write |
| §10 panel ✕ hint | **SOURCE DEFECT:** the canvas hint reads "Home" (the command bar item's name); it now says "Cancel" through `HINTS` (rule 22) |
| §11 note length | Notes were cut at 300 characters; now at the real column lengths (state note 256, checklist note 850, comment 4,000, read from the schema); the input box keeps its 300 |
| §12 accessibility | Focus moves to the completion-date picker when it opens and back to the pencil when it closes; focus rings restored on the panel ✕ and the stepper cards; each stepper card and each row button has an `aria-describedby` (state and gate line; the task title), no existing `aria-label` or `data-testid` changed; the blocking overlay has an accessible name (new optional `accessibleName` on `LoadingOverlay` and `overlayLabel` on `WriteFeedback`; no other screen passes them); stepper cards are off while a write runs; the Complete tooltip sits on a wrapper so it shows on a disabled button |
| Progress text | The spinner said "Task state was successfully changed." while the write ran; it now says "…will be changed, please wait..." |
| Others | The screen resets on a project change; the date cell uses the user's language (English output unchanged); `projectQ.isFetching` joins `sequenceReady`; six unused exports un-exported and stale comments fixed; ten tests got UT ids |
| Tests | The data loaders, the orchestration in `hooks.ts` and the screen with the real hooks now run as real functions against a mocked SDK (`hooks.ts` had 0% and `data/checklist.ts` 26% coverage) |

### 10. Not built (decision or live check needed)

- **Re-creating missing tasks** after a half-copied checklist (the count guard `rows == 0` is canvas parity); a top-up by template id could duplicate rows the server flow `SynchroniseProjectTaskList` also adds.
- **A resume step** after a failed "Move to" (3 to 4 non-transactional writes; if the second fails the cluster is Completed and nothing is In Progress).
- **The order of the cancel patch and the cancel flow** (a failed flow leaves the cancel button gone and the approval live).
- Contrast and colour-only signals (transcribed canvas colours), target sizes, three horizontal scrollers, page heading, repeating-row test ids (rule 16: never change an existing value), the cross-screen cache refresh from General Data, Milestones, Generators and Production, shared tracing in `usePlanWrite`, the flow timeout, focus restore after a write.
- **Live checks owed:** the approval flows (real mails, Teams cards, approvals: `16-PM-FLOWS-IN-THE-CODE-APP.md` §7), the approval gate under a throttled network or a failing Entra read, two tabs, a keyboard and screen-reader pass.

### 11. Verification

`npm run verify` on the sub-branch worktree (17 Nov 2026, on top of `c1a292d`, run alone with no other test run active): exit 0, `check:power` 96 registered / 0 problems, typecheck clean, lint with no new warning in a touched file, the control-label and canvas-identity gates clean, **290 test files, 6,304 tests passed, 3 todo**, build OK. After `master` gained decisions D123 to D126 (OPEX, Contracts, Finance, Production and Generators UI fixes from the `fixes` and `tanyadev` branches), this decision was renumbered from D123 to D127 and `master` (`55d51e5`) was merged into `RounakDev1`; the full gate on the merged tree: exit 0, **291 test files, 6,338 tests passed, 3 todo**, build OK, `check:power` 96/0. **Not run:** the E2E parity suite, any check on DEV or in a browser (focus rings and the localised date were not seen), and the two checklist approval flows (D81) against live Dataverse. The merged tree is not deployed to DEV (DEV holds `2e18043`).

## D128 — Milestones: every date box shows the same short date style (18 Nov 2026)

**Status:** implemented in the working tree of `RounakDev1`, **uncommitted, NOT product-approved, not run against DEV, not seen in a browser**. Type: BUG (product owner, with a screenshot of the Milestones date section, 18 Nov 2026: "Project Start Date is in long format which does not match with other date fields in the same screen").
**What the screenshot showed:** Project Start read "Thursday, May 10, 2018" and Cluster 3: Permitting "Tuesday, May 10, 2022", while the other nine boxes read "Fri, May 10, 2019".

### 1. Cause (CHECKED in the canvas YAML and the code)

A **SOURCE DEFECT of the canvas, reproduced faithfully** by the "modern controls sweep" of 20 Oct 2026: in `Project General Milestones Screen.pa.yaml`, Project Start (`dtp_…_StartDate`, line 1576) and Cluster 3 (`dtp_…_Cluster3`, line 2024) are `ModernDatePicker@1.0.1`, the other nine are `DatePicker@0.0.46`, and none sets a `Format`. The modern control then shows the LONG date, the classic one LongAbbreviated, so the canvas itself mixes two styles on one page. The code app copied that on purpose (`Screen.tsx` comment, `domain/canvasDate.ts`).

### 2. What changed

| # | Canvas | This app |
|---|---|---|
| 1 | Project Start and Cluster 3: "Thursday, May 10, 2018" (`DateTimeFormat.LongDate`); the other nine: "Thu, May 10, 2018" | **DIVERGENCE (SOURCE DEFECT fixed):** all eleven boxes show LongAbbreviated, "Thu, May 10, 2018". The pure rule is `milestoneDateFormat` (`rules.ts`); the canvas behaviour is kept as the twin `milestoneDateFormatCanvasParity`, so the decision is reversible by switching one function |
| 2 | The control type also decides the box styling when the page is locked (the modern boxes stay the filled grey box, the classic ones become white with a grey outline) | Unchanged: `isModernPicker` / `MODERN_PICKER_KEYS` (Project Start and Cluster 3) still decide the styling; only the text format moved |

Tests: UT-MSTONE-081 (all eleven keys LongAbbreviated), 082 (the canvas twin: LongDate for the two modern pickers), 083 (the reported dates: "Thu, May 10, 2018" and "Tue, May 10, 2022", twin "Thursday, May 10, 2018"), 084 (only Project Start and Cluster 3 are modern pickers), and the screen test UT-MSTONE-911 (all eleven rendered boxes match the short pattern). One existing assertion changed on purpose: UT-MSTONE-901 expected "Thursday, January 1, 2026" and "Tuesday, June 1, 2027" for the two boxes; it now expects "Thu, Jan 1, 2026" and "Tue, Jun 1, 2027".

### 3. Not changed

- **General Data** also shows long dates (the Acquisition Date box and the date field in the cluster-change panel, `ModernDatePicker@1.0.1` in the canvas). They are not mixed with short dates in one view there, so they were left as the canvas has them. Say if the long style should go there too.
- Typing a date still accepts both the long and the short text (`parseCanvasDate`).

### 4. Verification

`npm run verify` on the working tree (18 Nov 2026, on top of `a66d8cf`): exit 0, `check:power` 96 registered / 0 problems, typecheck clean, lint clean in the Milestones folder, the control-label and canvas-identity gates clean, **291 test files, 6,343 tests passed, 3 todo**, build OK. **Not run:** `knip`, the E2E parity suite, a browser or DEV check of the Milestones screen (the date text was checked by the rendered-screen test UT-MSTONE-901 / 911, not by eye), and DEV still runs the build from before this change.

## D129 — Add Costs from Table: Add Row leaves Cost Paid By blank (18 Nov 2026)

**Status:** uncommitted (working tree), not on DEV.
**Report:** "SPV should not be selected by default when adding a new row" (screenshots: the canvas's new rows show Cost Paid By empty, Depreciation and Apply VAT "Yes"; the code app's showed "SPV").
**Canvas:** the `vsb_Dev.SpreadSheet` bundle (`Resources/Controls/Dev.SpreadSheet.bundle.js`) and its source (`vsbcloud-pcf-spreadsheet`) do look the nearest account header up in `SubaccountDataIN` (`colSubaccountMappedCostPaid`, from `'SPVDevCo Mapping Capex Devexes'`, Capex Costs Screen Y:2578) and compare `vsb_devcospv` with "952850002" / "952850001". The user's canvas screenshot shows new rows with the cell empty (they sat under 85002, an account row, which the mapping, keyed by sub-account number, does not list); the product call (user, 18 Nov 2026) is that a new row starts with no payer.
**Code app before:** the screen handed the grid a mapping keyed exactly as that lookup reads it, so every new row under a mapped sub-account came in as SPV (or DevCo).
**Now:** a new row's Cost Paid By starts blank; Depreciation and Apply VAT stay "Yes". The mapping input (`subaccountDataIn`), its builder in `Screen.tsx` and `util_dataset.ts` (`findNearestAccountHeaderRow`, used only there) are gone. A row saved without a payer is refused by Validation 4, "Please fill out the missing cost information." (`validateMissingMetadata`; canvas `locMissingValues`), as in the canvas.
**Not changed:** `buildInitialSheet` still seeds the empty row of a sub-account with no contract from the mapping; that row is never drawn (`sheetRowsToGrid` drops rows with no description; the canvas has no such row).
**Tests:** UT-ADDCOST-109.

## D130 — Add Costs from Table: opening the sheet lost its last row and showed a blank "Yes / Yes" row (18 Nov 2026)

**Status:** uncommitted (working tree), not on DEV.
**Report:** "canvas showing more rows where as cost app not" (Substation / Grid Connection: the canvas lists 84001_0 Grid Connection Costs under 84001; the code app showed a blank row with Depreciation and Apply VAT "Yes" instead). The earlier Other CAPEX screenshots (D129) show the same pattern: 85002 Other Construction Costs, the sheet's last row, missing and a blank "Yes / Yes" row in its place.
**Cause:** not the data (accounts and sub-accounts are read active-only in both apps: canvas `App.OnStart` builds `colCapexAccountsNew` / `colCapexSubaccountsNew` with `Status = Active`). The grid's Add Row, Delete Row and Copy Table effects skipped their first run with "has mounted" flags ported from the PCF (`hasMountedRef`). The app runs under `<StrictMode>` (`main.tsx`), which in development runs every effect twice on mount; the second run found the flags set and fired all three: Add Row appended a blank row, Delete Row (nothing selected) removed the original last row, Copy Table put the sheet on the clipboard. A production build runs effects once, so the deployed app is not expected to show it.
**Now:** each effect acts only when its token changes (`handledTokensRef`), so mounting (once or twice) does nothing and each button press acts exactly once.
**Tests:** UT-ADDCOST-110 (renders under `StrictMode`).

## D131 — Generators: blue card rules, the WTG / inverter card shadow, Height Limitation before Active (18 Nov 2026)

**Status:** uncommitted (working tree), not on DEV.
**Report:** "color of horizontal is not blue in code apps and alignment also" (canvas / code app screenshot pair of the type list).
**Canvas:** every type's `rec_…_Separator` is `Fill: RGBA(0, 120, 212, 1)`, 1 px at `Y: =41` (Y:2435, 3607, 4346, 5005, 5633, 6210, 6786). `con_…_GeneratorType_Card` (Y:1344) and `con_…_Invertors_Card` (Y:3963) leave `DropShadow` at the `GroupContainer@1.5.0` default, `DropShadow.Light` (proved on the component containers: `DropShadow.Light` in their JSON, no `DropShadow` in their YAML), so those cards' rules look dark grey; the others are plainly blue. The tags, from the right: `con_Generator_GeneratorStatus` 80 wide at `Parent.Width - 10 - Self.Width - 40`, the request-state container left of it, `con_Generator_GeneratorHeightLimitationTag` 120 wide at `Status.X - Self.Width - 10` (label `ColorFade(Warning, -60%)`, fill `ColorFade(Warning, 60%)`, border Green while Active).
**Code app before:** every rule #e0e0e0 (D90 had sampled it from a WTG card, shadow included); Active before Height Limitation; both tags at least 100 wide; the Height Limitation label and border the plain chip's.
**Now:** the rules are rgb(0, 120, 212); WTG and inverter cards carry `tokens.shadow4` (the `DropShadow.Light` the other screens use); Height Limitation, then the permission chip / Cancel, then Active (rightmost, ending 50 px from the edge); 80 / 120 px tags 10 px apart; the Height Limitation label and border as the canvas. Supersedes D90's grey rule.
**Tests:** UT-GEN-916 (the order). The colours and the shadow are not pixel-tested; not seen in a browser.
## D132 — Project Overview: parity pass, bucket A (18 Nov 2026)

**Status:** implemented in the worktree `parity-pm-main-gendata`, uncommitted until approved; NOT product-approved; not run against DEV; not seen in a browser. Source: the Project Overview parity report and fix plan (PO-001 ... PO-031). Canvas reference = the LIVE `Project Main Screen.pa.yaml` (app "Project Management", published 2026-10-15), which differs from `_extracted` (1.21.709) in the command bar `Items`/`OnSelect` (the Simulate gate) and two trace lines.

**1. What changed:** the table in file 13, section "Project Overview: parity pass, bucket A". Files: `features/pm/project-main/{Screen.tsx, hooks.ts, queries.ts, rules.ts, Screen.test.tsx, rules.test.ts}`, `data/projects.ts` (`loadHasBaseCase`, `loadProjectStateOrder`, new `loadProjectManagerLabel`), new `src/test/testIdUniqueness.test.ts`.

**2. Divergences and decisions to confirm**
- PO-022 (a Country change clears the Area filter at once): this behaviour was already in the code; it is now marked `DIVERGENCE:`. Proposed, not approved; revert = drop one line in `applyFilterPatch`.
- PO-007 (a blank Capacity clears the filter after the 300 ms debounce): the canvas leaves a blank box alone until the funnel is pressed. Kept as before; the debounce is new (PO-025).
- PO-014: the command-bar text "Home screen navigation" is a canvas copy-paste (the same text is on the Revenues grid): deliberately NOT reproduced (SOURCE DEFECT).
- PO-013 (method): the funnel and caption ids are passed as `clearTestId` / `labelTestId` so the canvas-identity gate does not report C3 on wrapper tags; UT-OVFIX-018 checks every canvas name the screen writes against the extracted YAML. project-main canvas-named ids verified: 8 (was 4).
- New wording (no canvas equivalent, rule 7): "Selected project manager"; the four list-load messages; "Could not check this project for simulation."

**3. Not done (waiting for decisions or a rendered check):** the bucket B and C items (PO-002, PO-005, PO-010, PO-012 (the derived ids), PO-020, PO-021, PO-024, PO-007b, PO-004, PO-008, PO-009, PO-011, PO-016, PO-018, PO-023), A7 (dead code), and X-1 (a non-GUID `?pm=` / `?c=` / `?a=` / `?st=` makes the whole list fail; the manager chip now shows a fallback name while the list still fails, as before). Section 14b (duplicate ids in the Project Overview suites) is resolved for the five remaining ids: the second occurrences became UT-OV-099, UT-OV-100, UT-OVUI-063..065, and UT-OVFIX-100 fails on any repeated id in those two files.

**4. Tests:** UT-OVFIX-001..006, 010..021, 030..036, 040..046, 050..056, 059..063, 070..075, 080..083, 100, 101.

**5. Verification:** npm run verify on the combined Project Overview + General Data worktree (18 Nov 2026): exit 0; check:power 96 registered, 0 problems; control labels 0 missing, 0 duplicate; canvas identities C1..C5 all 0; 299 test files, 6,435 tests passed (3 todo); build OK. NOT run: the E2E parity suite, any DEV run, any browser check.

## D133 — Project General Data: parity pass, bucket A (18 Nov 2026)

**Status:** implemented in the worktree `parity-pm-main-gendata`, uncommitted until approved; NOT product-approved; not run against DEV; not seen in a browser. Source: the General Data parity report and fix plan (GD-001 ... GD-031). Canvas reference = the LIVE `Project General Data Screen.pa.yaml` (published 2026-10-15). Compared with `_extracted` it has 25 Modern control version bumps and two `DisplayMode` formulas; the code already follows the live formulas (Project and Short Name editability).

**1. What changed (file 13, section "Project General Data and the canvas-identity gate")**
- GD-010: the Custom Shareholder Entity counter counts `Len(Trim(text))`.
- GD-012 / 014 / 015 (visual): the Manager and Terrain Size error labels are 12 px; the Start-Cluster change panel is 400 px wide; its explanation sits in the canvas info box (`ClusterChangeInfo.tsx`). Not yet compared in a render (checks R-06, R-07).
- GD-016 / 017: the delete, location and leave pop-ups carry the PM component's control names; the shareholding panel's close button carries the canvas CommandBar id. Shared additions are optional props with unchanged defaults (`ConfirmDialog.testIds`, `UnsavedChangesGuard.testIds`, `PM_POPUP_IDS`, `PeoplePicker.errorClassName`). One gate side effect: `src/components` now counts 7 canvas-named ids (was 8) because `ico_PopUpConfirmation_BodyHeader_3` is written `testIds?.close ?? "..."`, an expression the gate does not read; UT-CONFIRMIDS-001 pins the default.
- GD-025: the map area is a named region. GD-022: validation runs once per render. GD-024: the Manager and Deputy search waits 250 ms (the Gates admin search uses 300 ms; either is acceptable).
- GD-008: **DIVERGENCE (proposed, not approved):** the map-click confirmation compares the click with the typed Latitude / Longitude; the canvas compares with the last confirmed or saved position. Reversible: pass a `confirmedPin` reference to `shouldConfirmMapLocation` (not built).
- GD-026 / 027: direct tests for 27 `rules.ts` exports; the second `UT-GDATA-083` became `UT-GDATA-090`. GD-028: `gap-analysis/pm-general-data.md` marked superseded.

**2. Not done:** GD-005 (the CalendarAdd buttons; needs a live canvas check), GD-003, 009, 011, 018 (optional ids on error labels), 019, 023, 030, 031, and the D items. Optional step 6c was skipped.

**3. Tests:** UT-GDATA-091..113 (090 renumbered), UT-CONFIRMIDS-001..003, UT-UNSAVED-008, UT-PPICK-001.

**4. Verification:** npm run verify on the combined Project Overview + General Data worktree (18 Nov 2026): exit 0; check:power 96 registered, 0 problems; control labels 0 missing, 0 duplicate; canvas identities C1..C5 all 0; 299 test files, 6,435 tests passed (3 todo); build OK. NOT run: the E2E parity suite, any DEV run, any browser check.

## D134 — the canvas-identity gate can compare against the live canvas (18 Nov 2026)

**Status:** new tooling (GD-004), NOT product-approved. `ProjectDocs/_extracted` was NOT refreshed (it is documented read-only). It is the solution 1.21.709 copy; the live "Project Management" canvas (published 2026-10-15) differs from it (25 control version bumps on General Data, 2 `DisplayMode` formulas, the Project Overview command bar), so `check:canvas` and `canvasIdentities.test.ts` validate against stale source. **Decision needed:** refresh `_extracted` from the live app in a separate commit (`pac canvas download`), with a `SOURCE.json` stamp?

**Procedure** (also in `TESTING-AND-HARNESS.md`): download and unpack the live app, then `npm run check:canvas:drift -- <dir>` from `ProjectCosts-CodeApp/`; `node scripts/check-canvas-identities.mjs --msapp <dir>` runs the identity gate itself against that tree. Tests UT-CANVASDRIFT-001..005 (fixtures in `src/test/fixtures/canvas-drift`). The tool needs a directory argument and reads no private path; a missing folder prints SKIPPED and exits 0.

## D135 — Production: the first save's standard-contract generation sends its creates together (19 Nov 2026)

**Status:** new, NOT product-approved, not on DEV. Increment 1 of a three-part plan; nothing was timed live.
**Request:** "Production Screen – End-to-End Performance Optimization" (analysis, plan, approval, implementation). Five read-only analyses ran first (functional, Dataverse network, bulk architecture, rendering, QA); every number below was taken offline with a stubbed SDK, so they are counts of requests and awaited round trips, not milliseconds.

**Baseline (before, CONFIRMED by `UT-PRODBASE-*`):**
- A save is 2 jobs: 4 reads (6 for an edit), the yield write alone, then one group of up to 8 at a time (a new WTG with the 15-year curve: 19 requests, 2 steps), then 2 reads and the project roll-up. Four views were invalidated per job.
- The one-shot generation (Recalc part 2, once per project) sent EVERY create as its own request: 151 requests for 4 land leases over 30 turbines, 13 Other OPEX, O&M on 3 device types (4 costs, 120 allocations, 4 periods, 22 OPEX rows, 1 flags update); 831 for 200 turbines. A save that also generated reloaded all views twice.

**Changed:**
1. `groupIntoWaves` (`rules.ts`) marks the independent creates of `planStandardContracts` as `together()` runs, WITHOUT changing the plan: same writes, same order, same `createdRowRef` indexes. A create joins the current run when every row it points at was created before the run began; the four project flags (the only non-create) are a barrier, sent last and alone. `stopOnFailure` is on. Result: 151 requests in 8 steps and 22 awaited round trips; 831 requests in 109. Switch `PRODUCTION_GENERATION_WAVES` (default on); `planStandardContracts(input, { waves: false })` is the old plan exactly (CONVENTIONS rule 15).
2. `useProductionWrites` no longer invalidates `qk.project(id)` (the session project query). `loadProject`'s `$select` holds no yield column and Production writes only yield columns and the four flags, so it cannot change. About six requests and one round trip fewer while `refreshing`. Milestones and General Data are still marked stale.

**Divergences (proposed, not approved):** (a) the canvas created these rows one by one (inside its own `Concurrent` families), so creation order on the server within a run can differ. CHECKED by grep (19 Nov 2026): no reader of the four generated tables (Land Lease costs, periods, allocations, OPEX costs) sorts by `createdon`; the Land Lease and OPEX rules order by description or period, and `costBook.ts` / `costRepository.ts` give no `$orderby`, so they rely on Dataverse's default order, which this change cannot be shown to keep (live check below); (b) a refused create lets the writes already in flight finish, then stops the plan and writes no flags (the sequential plan stopped at the refused write); the partial-family hazard of today (a family with some rows is never completed on a retry, because the existing-contracts check skips it) is unchanged in kind.

**Tests:** `UT-PRODPLAN-001…009` (rows identical to the sequential plan for 400 seeded random assumption sets and six special cases; no run holds a parent and its child; the flags are last and alone; the real `executePlan` sends the same bodies and returns the same created ids; a refused create stops the plan), `UT-PRODHOOK-005` (the three views), `UT-PRODBASE-*` (the baseline and the golden master of the unchanged plans, `__snapshots__/`). EXISTING TEST CHANGED: `UT-PRODHOOK-001` expected four invalidations and now expects three, because of change 2.

**Considered and NOT done (with the reason):**
- Bulk (`createMany` / `updateMany`) for Save, Delete and Status: no gain. A new yield's curve is 15 rows, one bulk request costs more than two 8-wide waves, `updateMany` adds a guard read, and a bulk step cannot sit inside a `together()` group. PLAUSIBLE (estimates from `bulkSend.ts` constants, never measured live).
- Bulk for the generation's allocations: a second increment. It needs Finance's `registerBulkTables` to land first, a `creates: true` change for the OPEX table, an owning-business-unit pre-check (bulk refuses create rows without one, the single create silently accepts them) and a DEV probe of `CreateMultiple` on these tables. Every Generators bulk flag is still `false` and D115 has not run on DEV.
- The roll-up from in-memory yields (saves one round trip of about seven): it drops the canvas `Refresh` and feeds the roll-up unrounded values.
- Double reload on a save that generates: needs a new option in the shared `usePlanWrite.ts`, which another session is changing; it happens once per project.
- Reordering the `loadGenerationInputs` reads: after reading the dependencies there is no round trip to save without changing the shared readers or the signature the hook test mocks.
- Narrowing selects and `top:1` existence checks: the counts are compared only with 0 but the OPEX count is split by subaccount, and an OData `ne` on a lookup may drop null rows, so the result could change; the payload gain is small.

**Needs a live check (DEV):** a generation on a project with several land leases and a few dozen turbines: time it before and after with `[VSB] ACTION`, check there is no HTTP 429 at 8 requests in flight on `vsb_landleaseallocationwtgs`, that the three CAPEX plugins still fire once from the flags write, that every generated row carries the owning business unit, and the order in which the generated rows appear in the OPEX and Land Lease lists (the readers without `$orderby`).
**Next increments (not started):** bulk allocations behind a flag (after Finance lands and the DEV probe); the Edit-panel loading flicker and, only if a Profiler run shows it matters, the panel's state isolation.

## D136 — Revenues: faster contract Save, a lighter reload and cheaper loads (19 Nov 2026)

**Status:** implemented in the worktree `optimize-revenue-perf` (branch `sub/optimize-revenue-perf`), uncommitted until approved; NOT product-approved; not run against DEV; not seen in a browser; no live timing. Request and round-trip counts below come from a mock SDK with a fixed 10 ms per request, not from DEV. Analysis: four read-only reviews (canvas workflow, bulk patterns, client state and rendering, QA baseline) plus a network trace; the Canvas reference is `Project Revenues Screen.pa.yaml`.

**1. What changed (file 13, section "Revenues: faster contract Save, a lighter reload and cheaper loads")**
- P1, `planSaveContract` (`rules.ts`): the stored-volume deletes are one `together()` group (`LEAF_DELETE_CONCURRENCY`, 16) and the new volumes another (`WRITE_CONCURRENCY`, 8). Contract write first; every delete before the first create; volumes bind the contract as before. Counts: Edit 12 + 12 volumes 25 → 4 round trips, 36 + 36 73 → 9 (same request counts).
- P2, `reload.ts` + the four `writes.run` calls: a job names the keys it reloads (`PlanJob.invalidate`). Contract: contracts + volumes. Balancing: balancing prices (the date-sync plugin writes the dates on the server, so it must reload).
- P3, `findCurrency(code, { onlyThisCode })` and `useRevenueCurrency(country, enabled)`: one filtered read, after the project is known.
- P4, `loadRevenueProject(id, readStates)` and `useRevenueProject`: the states come from `qk.generalDataProjectStates` (30 minutes), the entry General Data uses.
- P5, `ContractCardFields` (`Screen.tsx`): memoized card grid on a memoized context.

**2. DIVERGENCE (proposed, not approved), `REVENUE_PERF.parallelVolumeWrites` in `data/revenuesFlags.ts`** — the Canvas, and the code until now, send the volume deletes and creates one request at a time and stop at the first failure. With the switch on, a failure inside a group lets the other rows of that group run, then the Save stops, so after a failed delete the contract may be updated, more old volumes gone and no new volume created (before: fewer old volumes gone). Nothing is ever created after a failed delete, and the contract write is never reordered. The Save stays non-transactional, as before; the message still counts "N of M changes saved". The switch is **on** because the same trade is already live on Production (`together()`, D108); **decision needed:** keep it on, or ship it off until a DEV check. Off = the exact old plan, no other change (UT-REVPERF-001).

**3. Smaller changes and their risk**
- P2 narrows what reloads. Another user's change to the project is still picked up by the window-focus refetch after 30 s. The volumes key stays in the contract list on purpose (a reopened contract must not show the rows a Save replaced).
- P4: the project states are cached for 30 minutes, so an admin who changes a state's `Order` is seen on the Revenue screen after the cache expires or a reload (General Data already behaves this way).
- P3: `findCurrency` without the new option is unchanged (the Milestones screen). The filtered read takes the first row whose code equals the argument, as the whole-table read did (UT-REVPERF-041).

**4. Not done, with the reason**
- `createMany` for the new volumes: a bulk request has a floor of about 0.6–1.9 s through the host (D51 / the Generators analysis), so at 12–37 rows parallel single requests are probably as fast (an inference). It needs the `registerBulkTables` change the Finance session is making in `generatorsBulk.ts`, the Generators bulk path has never run on DEV, and it needs an owner-business-unit guard (the bulk backend refuses a row without it). Left as a later step behind a default-off switch, after a live timing.
- Moving the post-save reload to the background: stale rows would show; for balancing the plugin dates would be stale.
- Skipping the volume-id read on Saves of non-Individual contracts: the stored contract may have been Individual, and its old volumes would be orphaned.
- Parallel or batched balancing creates: period N probably depends on N-1's dates (plugin); inference.
- Prefetching the Revenue screen's chunk: needs `bootPlan.ts` / `bootPrefetch.ts`, shared by every screen; not in scope without approval.
- Mounting the assumptions and inflation reads from the session project (removes a second load stage): medium risk, needs a test that the session project's country values equal the Revenue project's.

**5. Noticed, not changed (CONVENTIONS rule 8)**
- The type dropdown runs the engine on an empty assumptions list when the Fabric read has not returned yet.
- Reopening a contract within about 5 minutes of a failed volume read can show cached volumes (the volumes key is invalidated, not refetched, while disabled).
- The Save error text names `vsb_projectrevenues` even when a volume write failed.
- The overlap check's `catch {}` swallows a failed read and the Save goes on.
- The code reads country inflation profiles at load; the Canvas screen does not (grep finds no match in the YAML).
- `PlanJob.invalidate` is honoured on a failed job too (`onSettled`), as before.

**6. Tests**
- `src/features/pm/revenues/writePerf.test.ts`: UT-REVPERF-001…003 (the oracle, with the measured baseline), 010…018 (counts, a 24-case equivalence matrix, order, binds, owner, refusals, totals), 020…023 (failure part-way), 030…034 (what a write reloads).
- `src/data/revenues.perf.test.ts`: UT-REVPERF-040…044, 050…053.
- `src/features/pm/revenues/hooks.perf.test.tsx`: UT-REVPERF-060…064, 070…072.
- `src/features/pm/revenues/Screen.perf.test.tsx`: UT-REVPERF-080…086.
- Each speed, order, cache and memo test was shown to fail when the code it pins is broken (five mutations, restored). No existing test was edited.

**7. Verification** (19 Nov 2026, worktree `optimize-revenue-perf`): `npm run verify` stopped at exit 1 in its test step, with no test failing. It had passed check:power (96 registered, 0 problems), typecheck, lint (no warning in the changed files), control labels (0 missing, 0 duplicate) and canvas identities (C1..C5 all 0); 280 test files and 5,680 tests passed (3 todo); 23 jsdom files failed to start a worker ("Timeout waiting for worker to respond", the known flake, on a machine with several other runs going). Those 23 files were re-run alone: 21 files / 726 tests passed, the other two (admin-capex-accounts, admin-default-checklists Screen tests) passed in a separate run, 79 tests. `npm run build`: passed. Together: 303 files, 6,485 tests passed, none failed. NOT run: the E2E parity suite, knip, any DEV run, any browser check, any live timing. One re-run was disturbed while another session reinstalled the shared `node_modules` (not by this work); it was repeated after the install finished.

## D137 — Finance screen: fewer requests per visit, reload and save (19 Nov 2026)

**Status:** implemented in the worktree `optimize-finance-perf` on `sub/optimize-finance-perf`, uncommitted until approved; NOT product-approved; not run against DEV; not seen in a browser. Ask: reduce the Dataverse round trips of the Finance screen (Edit Project) with a mix of logic changes and the bulk actions of Add Cost from Table and Generators, without changing a business rule. Canvas reference: `Project Finance Screen.pa.yaml` (the canvas runs the same writes with `Concurrent`: Y:100, Y:8981-9000, Y:13850). File 13 has the entries.

**1. What changed** (switches in `data/financeFlags.ts`; each is its own rollback, `FINANCE_PERF_ALL_OFF` gives today's requests exactly)
- `parallelReads`: inputs read beside the categories (`Order` attached by `select`), CAPEX cost chunks read together, project states cached 30 minutes.
- `lazyReads`: the CAPEX total (Equity panel) and the turbine count (Decommissioning card) are read when that panel or card opens.
- `targetedReload`: each write reloads only the reads it can change (`reloadKeys`, `perf.ts`).
- `concurrentWrites`: tranche Delete, tranche Save and the option cascade as concurrent groups (the tranche always first and alone, parents after children); the visit option patch and the five seeds as one job with one reload (`seedGroupJob`).
- `bulkSchedules` (OFF): `CreateMultiple` / `UpdateMultiple` for the repayment and step-up rows of a tranche Save from 5 rows per table (`BULK_MIN_ROWS`), through the existing bulk backend with two tables registered (`data/financeBulk.ts`, `registerBulkTables`). The bulk update is guarded: a row another user deleted fails the step instead of being re-created.
- Additive shared changes: `registerBulkTables` / `defineBulkTable` in `data/generatorsBulk.ts` (the frozen Generators list is untouched), an optional `PlanJob.failureText` in `data/usePlanWrite.ts`.
- `rules.ts` is unchanged: `perf.ts` only re-shapes the plans it builds.

**2. Decisions needed**
1. **`bulkSchedules` is off.** This work could not write to any environment, so `CreateMultiple` / `UpdateMultiple` on the two schedule tables was never run. Flip it in `data/financeFlags.ts` only after the DEV probe: a tranche Save with at least 5 repayments (new and edit) must land the same rows as the per-row path, children bound to the tranche, with the Owning Business Unit; record the result here. Model: 34 → 11 requests for a 25-year tranche. Before the probe the concurrent path already takes the serial depth from 46 to 9.
2. **`lazyReads` (timing only).** The CAPEX total and turbine count are no longer read at start. If the product owner wants them live from the first paint, set `lazyReads` to `false` (costs 6 requests per visit).
3. **Seed failure messages.** All failed seeds are named; the Canvas, one `IfError` each, shows each one too, but the earlier code app kept only the last (D137, file 13).

**3. Not done / kept:** the duplicate-tranche check stays one read before the save (a business rule). The Fabric reference reads (30-minute cache) are unchanged. The turbine count still reads generator types, then turbines (shared `data/generators.ts`; only read when wanted now). A project with more than 40 CAPEX contracts reads its cost chunks (40 contracts each) at most 8 at a time, in chunk order. The Equity card is not gated on the CAPEX total because it never shows it.

**4. Tests:** UT-FINPERF-001..008, 099 (before / after benchmark, modelled round trips), UT-FINPERF-101..104, 110, 111, 120..128, 130..132, 140..144, 150..152, 160 (equivalence and safety, the bulk-row mutation caught by UT-FINPERF-121), UT-FINPERF-201..203 (the seeds on the Screen). UT-FIN-905, 914 and 915 now set `concurrentWrites` off (they pin the one-job-per-seed structure of the legacy path, which remains); their twins are UT-FINPERF-201..203.

**5. Verification:** `npm run verify` in the worktree (19 Nov 2026, base `60132ea`): check:power 96 registered, 0 problems; typecheck clean; lint warnings only, none from the changed files; control labels 0 missing, 0 duplicate; canvas identities C1..C5 all 0; 301 test files, 6,479 tests passed (3 todo). The full run lost 5 jsdom files to the known "Failed to start threads worker" flake (296 files, 6,454 tests passed); those 5 files passed alone (25 tests) and `npm run build` passed separately. NOT run: the E2E parity suite, any DEV run, any browser check, the live probe of `CreateMultiple` / `UpdateMultiple` on the two schedule tables. All request and step counts are modelled (`financePerf.bench.test.ts`), not timed.

## D138 — Cluster Check List: fewer lookups, no re-computation per keystroke, optional bulk copy of the templates (19 Nov 2026)

**Status:** new, NOT product-approved, NOT run on DEV. Behaviour, texts, write order and payloads are unchanged; the three cloud-flow calls (`data/flows.ts`) and every flow are untouched. Measured with request-counting stubs and a render counter, never on DEV (request counts and recomputation only; no timings).

**What changed (each item has a test, `UT-CHKPERF-*`):**
- **A1, rendering.** The two cluster sequences, the stepper cards, the panel's task table and its history notes are derived once per input change instead of on every render, and the row approval lookup builds its two maps once per settings array instead of once per row (`rowApprovalIn`, `approvalIndexes`). Before: typing ten characters into the panel's comment box rebuilt the sequences ten times (measured on `dbc412d`, UT-CHKPERF-030); after: zero. `rowApprovalIn` is pinned equal to the old per-row code (UT-CHKPERF-040).
- **A2, people lookups.** The gate rows and the approval settings both resolve the Portfolio Manager's mail; each asked Entra on its own (2 lookups for one manager, measured). A successful answer is now shared for 30 s (the screen's query `staleTime`), the screen's Refresh clears it, a failed lookup is never remembered and still loses only that person's mail (D127 §2). `data/checklistPeople.ts`. One existing test file (`checklist.reads.test.ts`) gained one `resetChecklistPeopleCache()` line in its `beforeEach` because the module-level answers would otherwise leak between its tests.
- **A3, effects.** `useChecklistOrchestration` read a `writes` object that is new on every render, so both effects re-ran after every render (idle only because of their guards). The latest `writes` is now read through a ref, and `restart()` bumps an epoch so Refresh still runs the visit again by design (UT-CHKPERF-050, 051).
- **B1, bulk copy of the templates, OFF by default** (`CHECKLIST_BULK.materialise = false`, `data/checklistBulkFlags.ts`, CONVENTIONS rule 15). On: the first visit to a cluster sends the tracking create and then ONE `CreateMultiple` for the templates (`createMany`, ids pre-generated, row data identical to the single creates) instead of N single creates in waves of 8. Only for a project that has an Owning Business Unit (the bulk backend refuses a create without the bind; other projects keep the single creates). Needs `vsb_projectchecklists` registered with the Generators bulk backend: `data/checklistBulk.ts`, loaded by a dynamic import only when the switch is on, through `registerBulkTables` / `defineBulkTable` in `generatorsBulk.ts`, the hook Finance added (D137); this change only uses it and does not edit `generatorsBulk.ts`.

**Measured baseline (unchanged code, `dbc412d`):** first visit with N templates = 1 + N creates, at most 8 in flight (N = 10 and 40); a usual visit sends nothing; a row action = 1 existence read + 1 PATCH; Move to Cluster = read+update, read+update, note create, project update, strictly in that order (UT-CHKPERF-001..004).

**Deliberately NOT done (and why):** the guarded existence reads of Move to Cluster stay (D127 §5 protection); the back-fill and the move writes stay sequential (the `SynchroniseProjectState` flow fires on tracking writes, so their order matters); the "count of rows" read of a first visit stays a fresh read; the row/panel component extraction (typing re-renders the rows) and a one-request-for-all-people lookup are proposed, not built.

**Risks of B1 when switched on:** a bulk request of 20 or more rows is split into parallel chunks (each chunk all-or-nothing, the whole create can land partly, as the single creates could); a failed step reports its rows as `maybeLanded`; whether `vsb_projectchecklists` has a plug-in or flow that slows `CreateMultiple` is not known from the inventory (nothing is listed on it). **Decision needed:** run the DEV test (first visit to an empty cluster with the switch on, count of rows, owner bind on every row, console `[VSB]` lines) before the switch is turned on.

## D139 — Add Costs from Table: every year always shown, and typing no longer lags (19 Nov 2026)

**Status:** uncommitted (working tree, branch `cost-app-optimization`), not on DEV.
**Request:** remove the "Show all years" switch and always show every year; with every year shown, clicking a cell and typing took a long time before the figures appeared.
**1. The switch (supersedes D73):** gone from the toolbar. The screen hands the grid no `visibleYearIndex`, so every year is drawn, as in the canvas (`FiscelYear = lcltglShowCostEnabled = true`). D73's divergence is closed. `SpreadSheetComp` keeps its optional `visibleYearIndex` prop and `spreadsheet/viewColumns.ts` (unused by the screen; still tested) in case a one-year view is wanted again.
**2. The cause of the lag**, measured in a jsdom benchmark (225 rows x 10 years, about 28,000 cells): every keystroke cost three full redraws of the table. (a) `handleChange` rebuilt and re-dressed all 28,000 cell objects (`decorateGrid` on the whole grid), so every cell re-rendered; (b) the rebuilt grid was handed back to react-spreadsheet, which reloaded its whole model; (c) every render of react-spreadsheet re-renders all of its cells anyway: its per-cell selectors (`use-context-selector` 1.4.4, the same design in 2.0.0) cannot skip a cell under React 19, and its context value is a new array on every render. On top of that, the screen read the whole sheet back and re-validated it on every keystroke.
**3. Now:**
- `handleChange` rebuilds only the rows the edit touched; every other row keeps its arrays and cell objects. The cell rules (Cost Paid By / Yes-No snapping, whole-number months) still run on every row at the first edit, exactly as before, so a stored decimal elsewhere is still rounded then; rows already through the rules are skipped afterwards. A row Add Row inserted is still dressed by the next edit.
- When react-spreadsheet already shows exactly what the rules produce (the normal case while typing a figure), the grid is NOT handed back, and the `<Spreadsheet>` element is not re-rendered (stable handlers, memoized element). When the rules change what is shown (a decimal rounded, a dropdown value snapped, a locked row reverted, a whole-sheet paste, the one-year view), it is handed back as before.
- `SpreadSheetComp` is `React.memo` and the screen's `onDataChange` is stable, so a screen re-render (validation banner, footer) no longer re-renders the grid.
- The screen reads the grid back and validates once it has been still for `READ_BACK_DELAY_MS` (200 ms) instead of on every keystroke. The first report after a load is still read back at once. **Save reads back any pending edit first** (`flushReadBack`) and validates it, so a Save clicked straight after typing saves (or refuses) exactly what the grid shows. **Deviation from the plan:** Save is NOT disabled during the 200 ms; flushing on click makes that unnecessary, and disabling it would drop a click made straight after typing.
**4. Measured** (jsdom, React development build, same machine; a browser production build is much faster in absolute terms, the ratio is what counts): one keystroke about 3.5–6.1 s before, 1.1–1.8 s after; 5 commits per keystroke before, 3 after; the grid's own share of a keystroke is now about 25 ms. What remains is one full pass of react-spreadsheet's selectors per state change (a click or a keystroke), which needs a library patch or a virtualized grid to remove. A click is unchanged at about 1.0–1.5 s in jsdom for the same reason. **Correction (19 Nov 2026, D140):** in a real browser this was far worse than jsdom suggested: a production build in Edge still took 1.3–1.9 s per keystroke (median, up to 10 s) after D139. D140 is the actual fix.
**Unchanged:** the save path (`prepareSheetSave`, the identity round-trip guards, the deletion planner), the read-back functions, validation rules, Copy Table, Add Row, Delete Row and every other screen.
**Tests:** UT-ADDCOST-120…124 (typing in the real grid: only the edited row rebuilt, two edits in a row, a typed decimal rounded on screen, the first edit still rounds a stored decimal elsewhere, an Add Row row dressed by the next edit); UT-ADDCOST-YEARS-001 (no switch, every year); UT-ADDCOST-READBACK-001…004 (stable `onDataChange`, deferred read-back, Save straight after an edit validates and sends it). Test cases FT-BR-ADDCOST-013/014/015/018/026/027/080 and FT-ACC-111…115 updated in `test-cases/Cost/_source/ADDCOST.json` (the `.xlsx` workbooks were not rebuilt).
**Verification:** typecheck, oxlint (no new warnings), `check-control-labels` (0 missing, 0 duplicate) and `check-canvas-identities` (C1–C5 all 0) clean; `vitest run`: 299 files, 6,452 tests passed (3 todo); `npm run build` OK. NOT run: the E2E parity suite, any browser or DEV check.

## D140 — Add Costs from Table: typing as fast as a spreadsheet, with every year shown (19 Nov 2026)

**Status:** uncommitted (working tree, branch `cost-app-optimization`), not on DEV.
**Report:** after D139, typing in a cell with every year shown still lagged; it must keep up like Excel.
**Measured first, in a real browser** (Microsoft Edge, production build, driven by Playwright; the real screen with its panel, styles, read-back, validation and Save, only the session and Dataverse hooks faked; a sheet of 210 rows x 10 years, about 26,600 cells): **630 ms per keystroke (median), up to 2.4 s; a click 0.5–1 s.** The component on its own (225 rows) was worse: 1.3–1.9 s median, up to 10 s. jsdom had understated this (D139).
**Causes (CPU profile and trace):**
1. **react-spreadsheet re-rendered all ~28,000 cells on every state change** (each keystroke, each click). Its cells read the sheet state through `use-context-selector` (1.4.4; 2.0.0 is the same design), which tells every one of the ~227,000 per-cell subscriptions about every change with a `useReducer` dispatch; React 19 renders each dispatched component before it learns nothing changed.
2. **The browser laid out and painted a 28,000-cell table** on every change, and each selector still ran on every change once (1) was fixed (80–100 ms per keystroke for 227,515 subscriptions).
**Now:**
- **`src/platform/useContextSelector.ts`**: the two exports react-spreadsheet uses (`createContext`, `useContextSelector`) on React's `useSyncExternalStore`: a subscriber renders only when what it selected changed; a Provider value equal item by item (react-spreadsheet's new-every-render tuple) notifies nobody. `vite.config.ts` aliases `use-context-selector` to it (only react-spreadsheet imports that package; checked in `node_modules`). Applies to `npm run build`, the dev server (`pac code run`; checked in its pre-bundled `react-spreadsheet`) and Vitest (UT-UCS-001 pins the alias).
- **Only the cells in view are drawn** (`spreadsheet/rowWindow.ts`, `WindowedRow` and `SizedTable` in `SpreadSheet.tsx`, through react-spreadsheet's own `Row` and `Table` props): the rows in view plus 15 above and below, and in those rows the columns in view plus 4 each side. A row not drawn is an empty row of the exact measured height (30.39 px); a run of columns not drawn is one empty cell spanning them. The active cell is always drawn. **The grid's data is untouched**: react-spreadsheet still holds every row and column, so selection, the arrow keys, Tab, copy, paste, Add / Delete Row, Copy Table, the read-back, validation and Save see the whole sheet with the same coordinates as before. "In view" is worked out against every clipping box above the grid, so it holds whichever element scrolls (in the screen it is the grid's own box, 741 px tall). Cells scrolled in are drawn as a React transition.
- **Column widths are pinned** (`spreadsheet/columnWidths.ts`): computed from EVERY row as the automatic layout did (widest text at the cell's own font, never under `6em`; header row bold), so they do not change as rows scroll in and out, and the table uses fixed layout. Recomputed 250 ms after an edit settles (a longer description widens its column, as before, a moment later).
- `SpreadSheetComp` gains an optional `drawAllRows` prop (off): the fallback, and the reference the window was measured against.
**Measured after, same setup** (back to back with the "before" run, same machine):
| | Keystroke median | Worst keystroke | Click | Scrolling (worst frame) |
|---|---|---|---|---|
| Before (D139 only) | 630 ms | 2,401 ms | 498–1,023 ms | 33 ms |
| Store fix only | 125 ms | 295 ms | 156–379 ms | — |
| **D140** | **21–28 ms** | 141–155 ms (the first key after opening; the first edit applies the cell rules to every row, unchanged) | 16–33 ms | 17–67 ms |
Cells in the page: 26,586 before, 748 after. Dev server: 27 ms median.
**Checked in the browser, identical with and without the window (`drawAllRows`):** 82 arrow-downs past the drawn rows then typing (value lands in row 87); wheel-scrolling far away from the selected cell then typing (value lands in that cell); a 2 x 2 paste at row 150; 50 Tabs to the right past the drawn columns then typing (column 56), and 50 arrow-lefts back, the active cell visible throughout; scroll height, row positions at top, middle and bottom, and column widths (one column 0.9 px wider: canvas and DOM text measure differently by a fraction of a pixel); screenshots. On the real screen, Save sent the typed values for the right contracts, years and months, and the panel closed as after any save.
**Unchanged:** the save path, the read-back functions, validation, the cell rules, Copy Table, Add Row, Delete Row, the one-year view (`visibleYearIndex`) and every other screen.
**Behaviour to know:** during a very fast scroll (dragging the scrollbar), rows can show empty for a moment before their figures appear; the browser's find-in-page (Ctrl+F) finds only drawn cells.
**Tests:** UT-UCS-001…005 (the store: alias, selective rendering, equal-value no-op, latest selector, default value); UT-ADDCOST-WIN-001…004, 010…012 (row and column window maths), 020…022 (rows past the window are empty rows while the data keeps every row; the active row is drawn on an arrow key; `drawAllRows`); UT-ADDCOST-COLW-001…004 (widths from every row).
**Verification:** typecheck, oxlint (no new warnings), `check-control-labels` (0 missing, 0 duplicate), `check-canvas-identities` (C1–C5 all 0), `npm run build` OK (the original `use-context-selector` is not in the built bundle); `vitest run`: 302 files, 6,471 tests passed (3 todo). The Playwright harness used for the browser measurements was a temporary local tool and is not in the repository. NOT run: the E2E parity suite, any DEV check with real data.

## D141 — Generators screen: targeted reloads, a split load gate and a prefetch (19 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** phase A of the Generators performance work, implemented in the worktree `generators-perf` on `perf/generators-screen` (base `f9bc55c`), uncommitted until approved; NOT product-approved; not run on DEV; not seen in a browser. The number D141 is provisional: another session also adds decisions, so the merge may renumber it. Ask: fewer and cheaper Dataverse round trips on the Generators screen without changing a business rule, a write or its order. This entry covers items 1, 2 and 5 of the programme (phase A); items 3 and 4 and 6 to 8 are phases B and C and will add their own entries or sections. The write flags `GENERATORS_BULK` and `GENERATORS_DELETE` (D115, D116) are not touched. Canvas reference: `Project Generators Screen.pa.yaml` (the canvas reloads its collections with `ClearCollect` after a save and loads them all in `OnVisible`); file 13 has the entries.

**1. What changed** (all switches in `data/generatorsPerfFlags.ts`, `GENERATORS_PERF`; each is its own rollback; `GENERATORS_PERF_ALL_OFF` gives today's behaviour exactly)
- **`targetedReload` (ON).** Before, every save refreshed `qk.generatorsAll(projectId)` (the project row, planning, the types, ALL the turbines, the six other families, the AllWTG costs and the O&M reads) and the three project copies. Now each kind of save names the tables it can change (`KIND_TABLES` in `features/pm/generators/reload.ts`: both jobs of a two-step save, plus what the server does on its own, such as the cascade of a type delete) and refreshes only the queries that read those tables. A BESS save: the project row, the session header's copy and the BESS list (modelled 3 requests, from the code: about 12 to 14 before, plus one turbine read per 40 types). Kinds: add WTG type, save / delete turbine, delete WTG type, status toggle, save / delete / replace PV, save / delete inverter and substructure, replace WTG, BESS / Hydrogen / Substation save and delete, a card's Cancel (flow). The rollback jobs and Retry cleanup keep the FULL reload (their landed rows can be any table), as does any job with no kind. `usePlanWrite` is unchanged: it already took a per-job `invalidate` (the Checklist), the 'rows gone', partial-save and `refresh: "background"` behaviour is the same code. The reload is traced: one `[VSB] ACTION Generators reload after <kind>: n of 11 query groups (...)` line when the writes are over, then the reloads' own `Load` lines.
- **`gateByList` (ON).** Before, `loading` was "any of the 16 reads is loading". Now the first view waits for what the list shows (project, planning, types, models, turbines, the PV catalogue, the families). Four reads are lazy: the orderable catalogue (Add and Replace Generator Type panels), the price index (type and turbine panels, Replace, the height pop-ups, the Delete Turbine confirmation), the device costs (PV, inverter, substructure and Replace PV panels, the Delete PV confirmation) and the AllWTG land-lease costs (type, turbine and PV panels). `features/pm/generators/loadGate.ts` decides what each panel or dialog needs (pure). **F3 is unchanged:** a needed lazy read without an answer counts as settling (`gate.lazyWaiting` joins `dataSettling`), so every Save and command stays off until it has landed; the Delete Turbine and Delete PV confirmations stay open (no plan is built) until their read has landed, because they have no Save to disable. A lazy read that never started is neither loading nor failed (no overlay, no blank screen); one that started and failed is a load error as before. The hooks take an optional `enabled` (default true), so the other callers are unchanged.
- **`prefetch` (ON).** The D119 pattern. The ten reads that need only the project id (the project, planning, types, PV catalogue, PV, inverter, substructure, BESS, Hydrogen and Substation lists) are shared between the hooks and the prefetch as query options (`features/pm/generators/queries.ts`: same key, same function). They start (a) at start-up for a `#/project/generators?projectId=` deep link, together with the screen's chunk (`bootPlan` kind `generators`, `bootPrefetch`), and (b) 1.5 s after any Project Management screen of a valid project is open, once per project and page load (`app/generatorsWarmup.ts`, called from `ProjectScreenGate`), together with the chunk. Not prefetched, because each needs another read first: the turbines (the key embeds the type ids), the models, the catalogue, the device costs, the price index. A failed prefetch is retried by the screen. Nothing is written.
- Shared, additive: `loadGate.ts`, `reload.ts`, `queries.ts`, `data/generatorsPerfFlags.ts` (all seven switches, the three of phases B and C are declared and unused), `loadGeneratorsScreen` in `app/screenLoaders.ts`. `rules.ts` is unchanged; the hooks' query options moved to `queries.ts` unchanged.

**2. DIVERGENCES** (none changes a stored value, a text or a write)
1. **Timing of data, not behaviour:** the catalogue, price index, device costs and AllWTG costs load when a panel opens instead of before the first paint, so a panel that needs one shows its Save disabled for the length of one read (the existing "settling" state). The Canvas loaded everything in `OnVisible`. Proposed (not approved); switch `gateByList`.
2. **Less is reloaded after a save:** what no plan writes (planning, the other families, unrelated turbines) is no longer refetched after a save, so another user's change to those shows at the next visit or window focus (refetch on focus is on) rather than after your save. Proposed (not approved); switch `targetedReload`.
3. **Speculative reads:** ten small reads start about 1.5 s after a Project Management screen opens, whether or not the person goes to Generators. Proposed (not approved); switch `prefetch`.

**3. Decisions needed**
1. Approve or reject the three divergences above (each is one switch in `data/generatorsPerfFlags.ts`).
2. Confirm on DEV that the first view is faster. Expected, not measured: the catalogue is a paged read that started only after the project row, the longest chain of the old first view.
3. `KIND_TABLES` encodes what the server does on its own (a WTG type delete cascades its turbines and device-type rows, a flow rewrites the request fields of the row it handles). If a plugin or flow is added later that changes another table on these writes, add it there (UT-GENPERF-015 / 027 / 028 fail on an unmapped table, not on a server effect).

**4. Not done / kept:** the two dependent chains (turbines and models wait for the types, PV types for the PV catalogue) and the serial id-chunk loops are phase B. Phase B is D142 (provisional number): the parallel chunk loops, the by-project turbine read (switch, OFF) and the catalogue kept across sessions; D142 also records which of these chains could not be removed and why. The write plans, their order and the bulk and delete flags are untouched. The planning row is not refreshed after a save (no plan writes it).

**5. Tests:** UT-GENPERF-001..003 (the switches), 004..014 (the reload map: both halves of `targetedReload`, the exact families per kind, the keys against the real cache keys, `withReload` and its trace), 015..028 (the safety net: the real plan builders of every kind, both jobs of the two-step saves, are run and every table they write must be in the kind's `KIND_TABLES`; `rules.ts` is scanned and every entity set it names must be mapped or a read-only catalogue; the PV unit binds the PV type, never the WTG type), 029..031 (the real `usePlanWrite`: a landed write, a failed one and a part-way job refresh the kind's keys; switch off: the four keys of before), 032..039, 049, 050 (`loadGate`: what each panel needs, both halves of `gateByList`, lazy errors), 040..048 (the Screen: lazy reads off at first view, each panel switching its own on, Save waits for the read, the overlay and the commands both ways, a started and failed lazy read, the held confirmations, the save carrying its kind), 051..056 (the prefetch: the ten reads, the keys the hooks read so a mounted hook asks nothing again, the trace, a failed read, the lazy hooks), 057..060 (the boot plan and boot prefetch for the Generators route, switch off), 061..064 (the warm-up: delay, once per project, never on Generators, cancelled on leaving). One existing test changed on purpose: UT-GEN-1270 (`Screen.realwrites.test.tsx`) used to expect the four keys after a failed BESS delete; it now expects the keys of a BESS delete (the project's four and the BESS list). With `targetedReload` off the four keys are back (UT-GENPERF-031).

**6. Verification:** see the report of the phase (worktree `generators-perf`, 19 Nov 2026): typecheck clean, lint warnings only (none from the changed files), control labels 0 missing, canvas identities C1..C5 all 0, the generators, app and data/generators test folders green. NOT run: the full suite (the lead runs it), `npm run build`, the E2E parity suite, any DEV run, any browser check.

**Needs a live check on DEV before approval:** (a) the first view of a project with many types (time to the list, `[VSB]` lines: the catalogue read must not start until a panel opens); (b) a save of each kind: the console shows `Generators reload after <kind>` and only the named `Load` lines, and the screen shows the saved row; (c) open Add WTG Type straight after the first view: Save stays off until the catalogue, index and AllWTG reads have landed; (d) a deep link to Generators: the prefetch lines appear before the screen's own, and the screen shows no second request for the same reads.

## D142 — Generators screen: reads without load chains, and a catalogue kept across sessions (19 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** phase B of the Generators performance work (items 3 and 6 of the programme), implemented in the worktree `generators-perf` on `perf/generators-screen` (base `f9bc55c`), uncommitted until approved; builds on D141 (phase A); NOT product-approved; not run on DEV; not seen in a browser. The number D142 is provisional: another session also adds decisions, so the merge may renumber it. Ask: fewer dependent round trips on the Generators first view, and a faster second visit to the orderable catalogue, without changing a business rule, a write or its order. Switches in `data/generatorsPerfFlags.ts`: `parallelChunks` (ON), `readsByProject` (OFF), `persistCatalogue` (OFF). The write flags `GENERATORS_BULK` and `GENERATORS_DELETE` are not touched. Procedure for DEV: `GENERATORS-READ-PERF-DEV-PROBE.md`. File 13 has the entries.

**1. What changed**
- **`parallelChunks` (ON).** The id-chunked reads (40 ids per request) ran as a `for` loop with an `await` inside. They now go through one helper (`readChunks` in `data/generators.ts`) that uses the shared pool `mapLimit` (`data/concurrency.ts`, at most `GENERATORS_READ_CONCURRENCY` = 4 at once, the width `OPEX_READ_CONCURRENCY` already uses). The result is the serial loop's: same rows, rows in chunk order, the first failed chunk fails the read, and no chunk is started after a failure (chunks already in flight finish and are discarded). Reads changed: `listProjectTurbines`, `listGeneratorsByIds` (the first view), `catalogueSuppliers` (inverter and substructure types) and, in the write path, `loadTurbineAllocations` (two reads; the plans built from them and their order are unchanged, only the reads inside run together). **Not changed, on purpose:** `hasActiveOpexCostOn` (it stops at the first hit, so a serial early exit is part of what it does) and `listOpexCostIdsForBridges` (already a pool). Switch off: the old serial loop, exactly.
- **`readsByProject` (OFF).** New `listProjectTurbinesByProject(projectId)`: ONE request on `vsb_generatorinprojects` with the same `$select`, filtered `vsb_ModuleTypeInProjectId_vsb_generatortypeinproject/_vsb_project_value eq <project>`, so the turbines no longer wait for the types read. The hook `useProjectTurbines` keeps its old read and key and takes the new path only while the switch is on (key `qk.generators(project, "turbines", "byProject")`, under the `turbines` family prefix so every reload of D141 reaches it; it embeds no type id and the query is enabled by the project alone). With the switch on, `prefetchGenerators` also starts it (the log line counts 11 reads instead of 10). The old key, function and tests are untouched.
- **`persistCatalogue` (OFF).** New module `data/persistedReference.ts` (reusable): an IndexedDB store behind a three-method interface, a version key, a maximum age, the storage half of stale-while-revalidate, and a fallback that treats any missing, blocked, throwing or never-answering storage as an empty cache (a 3 s timeout, every read and write in try/catch; nothing throws to the caller). Its first user is `data/generatorCatalogueCache.ts` + `useGeneratorCatalog` (queryKey `qk.generatorCatalog(fid)`, unchanged): with the switch on, a stored copy is put into the query cache at once with `updatedAt: 0` while the normal read runs and REPLACES it; every successful read refreshes the stored copy. **The seeded rows are shown but counted as "not known yet"** (`hasData: false`, `isLoading` while the read runs), so D141's gate keeps every Save and command off until the server has answered: a price from a stale catalogue is shown for the length of one read, never saved. A failed re-read leaves `hasData` false plus the error, i.e. the existing load-error state. No new npm dependency (a thin wrapper over the browser's `indexedDB`).
  - **Version key:** `shape1` (bump when `CatalogModel` changes) + the build id (`__APP_BUILD__`, a `define` added to `vite.config.ts`: the time the config loaded, so every build and every dev-server start differs) + a fingerprint of `GENERATOR_COL` (the source of the read's `$select`). Any change drops the entry.
  - **Maximum age: 12 hours.** The models and prices change when an administrator maintains the catalogue (rare); a session is a working day at most; and because every use re-reads straight away, the age only bounds how old the rows may be when the re-read fails or is slow. 12 h means yesterday evening's copy is not shown to someone starting work the next morning. Constant `GENERATOR_CATALOGUE_MAX_AGE_MS`; raise it only with the product owner.
  - **What is stored:** the `CatalogModel` rows of `listOrderableGenerators`: id, name, display name, supplier, turbine type, hub height, rotor diameter, specific capacity, total height, earliest phase-out, country availability (option-set numbers), foundation-cost-included flag, additional foundation cost, five WTG prices. Reference data of the `vsb_generator` table, the same for every project. No project row, person, user id or token. The store key is the FID date. **Caveat:** the key carries no user, so on a shared browser profile the next person sees the previous person's copy for the length of one read. The read has no per-user filter, so the rows are what that person's own read returns too, unless a security role narrows the table for them; in that case they would see a superset for one read. Judged acceptable for a model list, but it is part of the ask.
  - **Trace (rule 23):** one `[VSB] ACTION Reference cache generatorCatalogue: ...` line per outcome (miss, hit with rows and age, dropped with the reason, saved with rows, unavailable, not saved). Counts and ages only, never rows.

**2. What could NOT be done, and why**
- **Models by project: not possible without a new unverified server feature.** `vsb_generator` has no project column; its only link to a project is the other way round (`vsb_generatortypeinproject.vsb_generator`). A by-project read would need either a filter through the reverse collection navigation (`any()` over a relationship whose schema name is not in `ProjectDocs/reference/` or the generated models, so it cannot be spelled from the repo) or `$expand` on the types read, which the SDK's `IGetAllOptions` does not offer (`generated/models/CommonModels.ts` declares no `expand`; `costBook.ts` documents the same ceiling). The models therefore still wait for the types (one dependent request, now with its chunks in parallel).
- **PV types: there is no chain to remove.** `listPvTypes` is already read by the project, and the PV catalogue join is done in the hook (`usePvModuleTypes`) after both have loaded; neither waits for the other. (The programme brief assumed they chain; the code shows they do not.)
- **The inverter and substructure supplier join** (types, then the catalogue rows by id) is a dependent read that a by-project read cannot remove without reading a whole catalogue table (CONVENTIONS rule 2). Only its chunk loop is parallel now.

**3. DIVERGENCES** (none changes a stored value, a text or a write)
1. **`readsByProject` (proposed, not approved; OFF until the probe):** the turbine list is whatever the server returns for the project's WTG types at the time of the read, instead of the rows of the type ids the types read returned earlier. The two can differ only if a type is created or removed between the two reads; the by-project read is then the more current one. The server's row order is used (neither read has an `$orderby`; the screen sorts by the turbine's index). The F3 "placeholder" guard that depended on the type-id key is not needed here (the key no longer changes when a save changes the type set); after a save the Save buttons stay off through the existing `refreshing` hold while the types and the turbines reload together.
2. **`persistCatalogue` (proposed, not approved):** the catalogue panel can show a copy up to 12 h old for the length of one read at the start of a session, where the Canvas always read it fresh. Saving is blocked until the fresh read has landed.
3. **`parallelChunks`:** no behavioural divergence; up to 4 requests of one read are in flight together (the pool width of the O&M reads), where the loop sent one. A project with very many types sends more simultaneous requests than before; the 52-request service-protection limit is far away.

**4. Decisions needed**
1. Run the DEV probe (`GENERATORS-READ-PERF-DEV-PROBE.md`, P2 to P5) before `readsByProject` is turned on. **Nobody has verified that Dataverse answers a `$filter` through a polymorphic lookup's navigation property**, nor the exact navigation property spelling (`TURBINES_BY_PROJECT_NAVIGATION`; the repo only filters through single-valued, non-polymorphic navigation properties such as `vsb_BoPContractStandardAssumption/_vsb_country_value`). If the server rejects it, the screen would show a load error with the switch on; so the switch stays OFF, and there is no automatic fallback to the by-type read (the rollback is one line).
2. Approve or reject the two divergences above, and the 12 h maximum age.
3. The build id means the stored catalogue is dropped at every deploy; that is intended (a new build may change the row shape), and costs one fresh read per user per deploy.

**5. Tests** (ids 200 to 286, chosen to leave room for the other phases; a merge may renumber): UT-GENPERF-200..210 (`parallelChunks`, both halves: order with out-of-order answers, de-duplication, chunk size, the in-flight peak, peak 1 when off, failures with and without a started chunk, no ids, the inverter suppliers join and the allocations reads), 220..223 (the by-project read: one request, filter text, same `$select`, same rows as the by-type read, a non-GUID refused, a refused request, the switch off by default and the old read untouched), 240..265 (`persistedReference`: round trip and trace, miss, replace, remove, expiry at the boundary and in the future, version mismatch, malformed entries, a throwing validator or counter, no storage, a throwing read, a throwing write, a failing remove, the default store without IndexedDB, and the IndexedDB wrapper against a fake database: round trip, no factory, a throwing global, open failing, blocked or throwing, never answering, end to end), 270..275 (`readsByProject` hook and prefetch, both halves), 280..286 (`persistCatalogue` hook, both halves: stored rows shown but not known, replaced and saved, a fresher answer not overwritten, failing storage, a failed re-read, disabled reads nothing). No existing test changed.

**6. Verification:** see the report of the phase (worktree `generators-perf`, 19 Nov 2026): typecheck clean, lint warnings only (none from the changed files), control labels 0 missing, canvas identities C1..C5 all 0, the `src/data`, `src/features/pm/generators` and `src/app` test folders green. NOT run: the full suite (the lead runs it), `npm run build`, the E2E parity suite, any DEV run, any browser check, the IndexedDB code in a real browser (it is exercised against a fake `IDBFactory` only).

**Needs a live check on DEV before approval:** the probe plan, in this order: P2 (the filter answers 200 with the right count), P3 (same ids as the by-type read, the PV unit excluded), P4 (the turbines start together with the types), P5 (reloads after saves); then P6 to P11 for the catalogue (first visit, second visit, stale copy replaced, version and age, private window, a failed re-read).

## D143 — Generators screen: optimistic status toggle, a split screen component, long lists and lazy panels (19 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** phase C of the Generators performance work, implemented in the worktree `generators-perf` on `perf/generators-screen` (base `f9bc55c`), uncommitted until approved; NOT product-approved; not run on DEV; not seen in a browser. The optimistic status toggle is a DIVERGENCE and is **proposed (not approved)**: its switch ships OFF. Items 7 and 8 change no visible behaviour, text, test id, aria-label or write order. This entry covers items 4, 7 and 8 of the programme; items 1 to 3, 5 and 6 are D141 and D142. The write flags `GENERATORS_BULK` and `GENERATORS_DELETE` (D115, D116) and the write plans are untouched.

**1. What changed**
- **Item 4, `optimisticToggle` (OFF; `data/generatorsPerfFlags.ts`).** With the switch on, Activate / Deactivate shows the new status at once in the cached rows (the type's status, which drives its chip, the command bar's Activate / Deactivate caption and the enabled state of its turbines' Edit and Delete buttons, and its turbines' statuses) and puts the EXACT previous rows back if the save does not succeed: a refusal, a failure, a part-way stop ("N of M changes had already been saved") and a "rows gone" refusal all take the same path. The error text and the partial-save text are the existing ones. The targeted reload of D141 (`toggleStatus`: the types, the turbines, the project roll-up) runs after a success AND after a failure, so the server's rows are always the last word. The plan is built from the REAL rows when the confirmation is pressed, before anything is shown, and the plant totals are not touched early (the save rolls them up; they arrive with the reload). **F3:** while the optimistic rows are in the cache the screen counts them as "not settled" (`dataSettling`, a new term in `Screen.tsx`), so every command and every Save stays off until the reload has replaced them. Files: `features/pm/generators/optimisticToggle.ts` (pure row functions, their `…CanvasParity` twins, the cache apply / rollback, in-flight reads of the two query groups are cancelled first), an optional `optimistic` field on `PlanJob` and its rollback in `data/usePlanWrite.ts` (a job without it behaves exactly as before; no other screen sets it). Console: one `[VSB] ACTION` line each for "shown in N cached queries" and "rolled back in N cached queries" (counts only).
- **Item 7, the screen is split (pure refactor, no switch).** `Screen.tsx` went from 3,159 to 1,570 lines. New under `features/pm/generators/sections/`: `styles.ts` (the one `makeStyles`, moved verbatim), `state.ts` (panel / dialog unions, empty forms, control-name tables), `Gallery.tsx` (the gallery, `CardTitle`, `FoldButton`: the former inline `titleOf` / `foldButton`), `WtgSection.tsx`, `FamilySections.tsx` (PV, inverter, substructure, BESS, hydrogen, substation), `panelModels.ts` (each panel's derived values, the former inline blocks, now pure functions with `useMemo` hooks), `useStableCallback.ts`, `useExpandedIds.ts`, `options.ts`, `controls.tsx`, and the eight panels under `sections/panels/`. The seven family sections are `React.memo` components that take only their own rows, their selected id, the set of their own expanded cards and a handful of flags; the handlers handed to them keep one identity (`useStableCallback`: the identity never changes, a call reads the newest closure). So an update of one family's query, a card selection or a fold re-renders that family's section only (UT-GENPERF-331..335) and typing in a panel re-renders none (336). Inline-recomputed arrays are memoized: the type and generator id lists the hooks take (`typeIds`, `generatorIds`), the sorted key lists inside `useGeneratorModels` / `useProjectTurbines`, and the PV rows joined to the catalogue in `usePvModuleTypes` (it built a new array on every render, so the PV section could never have skipped). The turbine rows, the texts, every `data-testid` and `aria-label`, the write order and the `[VSB]` lines are unchanged; the 112 existing Screen tests and the rest of the generators folder pass WITHOUT any edit.
- **Item 8a, long turbine lists.** An expanded WTG card with 10 or more turbines on its page carries `content-visibility: auto` with `contain-intrinsic-size: auto 640px` (class `cardLongList` in `sections/styles.ts`; the rule is the pure `isLongTurbineList`, `sections/longList.ts`), so it paints only near the viewport. It is on the CARD, not on the table row: size containment does not apply to table rows, so the property would do nothing there. No JS windowing and no new dependency; the rows, buttons and test ids stay in the DOM and in the accessibility tree and take focus as before (UT-GENPERF-352).
- **Item 8b, lazy panels.** The eight form panels are separate chunks (`React.lazy`: `sections/panelLoader.ts`, mounted by `PanelHost` in `sections/lazyPanels.tsx`). A panel mounts from the first time it opens and stays mounted afterwards, so its closing animation and state are what the inline panel's were. While its chunk loads the shared `LoadingOverlay` shows (blocking, `data-testid` and `aria-label` `generators-panel-loading`). The chunks are fetched when the browser is idle after the screen mounts (`requestIdleCallback`, else the next task), and a loaded chunk is handed to React as a synchronous thenable, so a panel opened after that does not suspend at all. **Bundle (from `npm run build`, not deployed):** the Generators `Screen` chunk goes from 86,028 bytes (22,594 gzip) to 75,132 (22,133 gzip) with eight panel chunks of 1.5 to 4.4 kB (24.9 kB together, about 9 kB gzip) and a 2.9 kB shared controls chunk. So the first view needs 10.9 kB (12.7 %) less script to parse, but only 0.5 kB less over the wire (gzip); the larger effect of this phase is the render work, not the bytes. The new files add some plumbing (props, models), so the sum of all chunks is larger than before.

**2. DIVERGENCES**
1. **Optimistic status toggle (item 4):** the Canvas, and this app until now, show the new status only after the writes landed and the screen reloaded; with `optimisticToggle` on the chip, the command caption and the turbines' buttons change before the save has landed, and go back if it fails. Proposed (not approved); switch `GENERATORS_PERF.optimisticToggle`; canvas-parity twin `optimisticTypesCanvasParity` / `optimisticTurbinesCanvasParity`, and with the switch off the job carries no hook at all.
2. **First open of a panel (item 8b), timing only:** if the person opens a panel before its chunk has arrived (the preload normally has), a loading overlay shows for the length of one small download. No text, rule or write changes. There is no switch (CONVENTIONS rule 15: `PanelHost` is one component to inline back); reverting means importing the eight panels statically.
3. **Pager state and `bodyVisible`:** the card pages stay in the screen (as before), so nothing resets when the body hides. No divergence; listed because the section split could have moved it.

**3. Decisions needed**
1. Approve or reject divergence 1. The risk it takes: for the length of one save the user sees a status the server may refuse (a permission 403, a "rows gone" refusal); the rollback and the existing error text then say so. It never shows a status that a later write was built from.
2. Confirm on DEV (see below) that the cards, panels and lists look and behave as before, and that a long list does not make the scrollbar jump in the browsers in use (`content-visibility` is supported by current Edge and Chrome; elsewhere it is ignored).

**4. Not done / kept (what is split and what is not):** split: the seven family galleries and the WTG turbine tables, the eight form panels, the styles, the controls, the panels' derived values. NOT split: the screen body still owns every form, the selection, the folding, the writes (`saveType`, `savePv`, `replaceGeneratorType`, the confirm handlers, the rollback), the command bar, the lock message, the three confirmation dialogs and the data hooks; the write functions read the forms, so moving them out would have meant moving write order, which this phase must not touch. The load gate, the prefetch and the targeted reload of D141 are unchanged. The chunk count of the screen rose from 1 to 10 (one request each after the idle preload, none for a panel never opened in a session that has no idle moment).

**5. Tests:** UT-GENPERF-300..307 (`optimisticToggle.test.ts`: the pure rows, the twins, "the status shown is the status the plan writes", apply and rollback against a real `QueryClient`, cancel of in-flight reads); 310..316 (`optimisticToggle.hook.test.tsx`: the REAL `usePlanWrite` and `withReload`; shown while the writes run and kept after a success; rolled back after a failure, a part-way failure and a "rows gone" refusal with the existing texts, the targeted reload still asked for; rollback before `onWritten(false)`; a throwing hook is ignored; switch off: the cache is never touched); 320..323 (`Screen.optimistic.test.tsx`: both halves of the switch on the screen, the plan built from the real rows, every command off while the optimistic rows are in the cache and back after the reload, a refused job holds nothing); 330..336 (`Screen.renders.test.tsx`: the render counts, with a mutation check done by hand: removing `memo` from one section fails six of seven); 340..349 (`lazyPanels.test.tsx`: `PanelHost`, the fallback and its names, the preload, `useStableCallback`, `useExpandedIds`); 350..352 (`Screen.longlist.test.tsx`: the rule, the class only on an expanded long list, nothing removed from the DOM); 360, 361 (`hooks.stable.test.tsx`). No existing test was changed.

**6. Verification:** see the report of the phase (worktree `generators-perf`, 19 Nov 2026). NOT run: the full suite (the lead runs it), the E2E parity suite, any DEV run, any browser check, a visual comparison of the cards and panels against the previous build.

**Needs a live check on DEV before approval:** (a) open every panel once on a project with a slow network (throttle the chunk): the overlay shows and the panel then opens as before; (b) a project with 20 or more turbines on one type: scroll the list, tab through the Edit / Delete buttons, use the pager (no jump of the scrollbar, focus visible); (c) with `optimisticToggle` set to `true` in a local build: Deactivate and Activate a type (the chip and the command caption change at once, the reload confirms them), and make the save fail (a user without the right, or a type deleted by another user) to see the rollback and the unchanged error text; (d) the cards, the Replace panels and the three confirmations look as before.

## D144 — Generators screen: fewer sequential waves in the saves, a trimmed reload and wider groups (20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** implemented in the worktree `generators-latency` on `perf/generators-save-latency` (base `5a31acf`), uncommitted until approved; NOT product-approved as a whole; not run on DEV; not seen in a browser. The four switches ship ON (`data/generatorsPerfFlags.ts`); setting one OFF gives back exactly today's plans or reads (the old builders stay reachable, CONVENTIONS rule 15). The D115 / D116 bulk and delete flags and their plans, the roll-up payload, the owning-business-unit handling, the error texts, the Request-permission / approval flow calls and the D141 to D143 switches are untouched.

**THE INVARIANT.** Every change here alters only the GROUPING and ORDER of the writes of a save (and what a save reloads), never WHAT is written. Each changed plan builder has a golden-master test that builds the old plan (switch off) and the new plan (switch on) from the same inputs and the same injected row ids and requires the same multiset of writes: operation, entity set, target row id, payload with every bind and the owning business unit, the delete flags, the bulk rows.

**1. Report (measured on DEV before this change, project with 4 WTG types / 24 turbines / 1 all-WTG land-lease cost; each save = warm-up + 3 runs; Playwright diagnostic, not part of the repository)**
- Click to dialog closed; 77 to 92 % of every save is server wait, 0 % client JS. A trivial call costs about 0.18 s, a normal write 0.25 to 0.5 s, the project roll-up update (`vsb_projects` PATCH) 0.45 to 0.85 s, and it always ran ALONE. The time is the number of sequential waves.

| Save | Measured | Waves measured (each = one sequential step) |
|---|---|---|
| Add PV Module | 2.1 to 2.3 s | 5: PV type create; unit create; allocations create; project roll-up; device-type row create |
| Add Individual Generator | 1.5 to 1.65 s | 4: turbine create; type update; roll-up; allocations create. Apply-to-all: wave 2 is 11 requests (the siblings) |
| Add WTG Type, N = 5 / N = 20 | 1.6 to 1.9 s / 3.3 to 3.7 s | 5: pre-read; type create; turbine creates (8 in flight); roll-up; device-type row + allocations |
| Toggle status | 1.4 to 1.7 s | 3: type update; turbine updates; roll-up |
| Replace Generator Type | 5.6 to 6.3 s | 11: three read waves (3, 2, 1 requests); turbine deletes; device-type row delete; type delete; type create; turbines create; roll-up; device-type row create; allocations create + delete |
| Replace PV Module | 4.5 to 4.9 s | 12: three read waves; unit delete; device-type row delete; PV type delete; PV type create; device-type row create; unit create; allocations create; old allocations delete; roll-up |

After the dialog closes a background reload runs (9 to 13 requests, 0.7 to 2.6 s) and the screen holds the next action back until it settles; it re-read the project, countries, areas and states reference data that no Generators save changes.

**Expected (from the plan-shape tests, NOT measured):** plan steps of each save, old to new, from `steps()` (a group of k with a limit counts as ONE step; rounds inside a group are not counted):

| Save | Plan steps old -> new |
|---|---|
| Add PV Module (follow-up included, the PV type create is step 1) | L = 0: 4 -> 3; L > 0: 5 -> 3 |
| Add Individual Generator (a new turbine) | no apply-all: L = 0: 3 -> 2; L > 0: 4 -> 2; with apply-all: 4 / 5 -> 2 (the siblings update in the same wave as the type update) |
| Add WTG Type (in country, both jobs) | 4 -> 3; out of country 3 -> 3; with the `turbines` + `allocations` bulk flags 5 -> 4 |
| Toggle status | 3 -> 2 (with no turbines 2 -> 2) |
| Replace Generator Type, write steps (no manual allocations, one device-type row to create) | O = 0: L = 0: 8 -> 6, L > 0: 9 -> 7 (O > 0 adds the detach step to both); reads 3 waves -> 2 (3 when O&M cost chains exist) |
| Replace PV Module, write steps (same assumptions) | O = 0: L = 0: 7 -> 5, L > 0: 9 -> 6 (O > 0 adds the detach and the re-link step to the old plan, the detach to the new one) |

Each merged step removes one request round trip from the critical path. The roll-up (0.45 to 0.85 s, the slowest single write) now overlaps writes of about 0.25 to 0.5 s instead of adding to them, so the expectation for Add PV is about 3 waves at the slowest write of each instead of 5, and for the toggle and Add Individual Generator about one wave less. The time saved is expected, not measured; it needs the same Playwright diagnostic on DEV after the deploy.

**2. The four switches**
1. **`relaneWrites` (ON).** Writes that depend on nothing created beside them go into ONE `together()` wave. The forced edges were derived from the code and are kept: parent before child (type before its turbines, device-type row and allocations; PV type before its unit, device-type row and allocations; a created row before any write that binds it through `@created#N`), the project roll-up after the type / turbine / unit rows it summarises and written exactly once, a failed create still stops everything after it.
   - **Add PV Module:** PV type create, unit create, then ONE wave {the G7 allocations, the project's PV capacity / cost, the device-type row}. The unit is named after the PV type's autonumber (from the create's response), so it cannot join the first wave (not reachable).
   - **Add Individual Generator (a new turbine):** turbine create, then ONE wave {the sibling updates (apply-to-all), the type totals, the roll-up, the allocations}. An EDIT keeps today's order (not asked, not changed).
   - **Add WTG Type:** type create, turbine creates, then ONE wave {device-type row, roll-up, allocations}. The first plan hands the in-country roll-up to the follow-up (`deferredRollup`, `planGeneratorTypeFollowUp({ rollup })`; `Screen.tsx` passes it). NOT reachable: the allocations bind the turbine ids, which exist only after the turbine creates (pre-generated ids exist only for `createMany` rows), and the device-type row is named after the type's autonumber, known only to the follow-up plan, so neither can share the turbines' wave. The turbines would have to move into the follow-up, after the out-of-country permission flow; not done. Out of country there is no roll-up and the plan is as before apart from the group limit.
   - **Toggle status:** the type update and the turbine updates in ONE wave, then the roll-up. The `status` bulk path (type, `updateMany`, roll-up) is unchanged.
   - With the D115 bulk flags on, a bulk step keeps its place (never inside a group) and the group-able writes share a wave around it.
2. **`replaceLanes` (ON).** Replace Generator Type and Replace PV Module:
   - Reads (`loadReplaceInputs`): the allocation-count read (`loadTurbineAllocations`, its second read) is dropped because Replace never read its result (`countByCost`; Grep: only `loadTypeDeleteInputs` and `loadPvDeleteInputs` use it, and they keep it); the other reads form a dependency graph (the O&M read starts when the device-type rows are in, the allocation read when the units are in) instead of stages. Three read waves become two (three when O&M cost chains exist). The result is identical (UT-GENLAT-092).
   - Deletes: the units and the device-type rows are siblings, ONE leaf wave (16 in flight) after the detach, then the type delete. The detach still precedes every device-type-row delete, children go before the type, every delete keeps its own flags (`confirm`, hardened, 404 = gone).
   - Creates: the in-country roll-up of Replace Generator Type moves to the follow-up's first wave, beside the device-type row (NOT beside the allocations: it then still lands right after the units it sums, as it did in job 1, so a failure further on never leaves the old type's capacity in the project totals). Replace PV Module: the device-type row and the unit in one wave, then ONE wave {allocation creates, moves, PV roll-up, O&M re-links}, the old allocations removed LAST. NOT reachable for Replace Generator Type: the turbines and the device-type row in one wave (same reason as Add WTG Type).
   - The delete lane and the create lane never overlap (D115 decision 5): a test fails on any step that mixes deletes with creates or updates, and requires the old allocations' removal to be the last step. A switch `replaceParallelLanes` was NOT added: running the create lane beside the delete lane has no data-loss proof from the code alone.
3. **`trimReload` (ON).** After a save that carries a reload kind, the session, Milestones and General Data copies of the project are marked stale WITHOUT being fetched (`refetchType: "none"` through the job's new optional `staleOnly`; `usePlanWrite`); the screen's own project read and the other families of the kind reload as before. The `[VSB] ACTION Generators reload after ...` line names what was only marked stale. Consumers read (`reload.ts`, `staleOnlyKeys`): `qk.milestoneProject` and `qk.generalDataProject` have an observer only on the Milestones and General Data screens, so on the Generators screen an invalidation never refetched them anyway; `qk.project` is the session's own query (always mounted) and was the real cost: its project row plus the country, cluster state and area reads (the "reference data" re-reads) behind it, two sequential waves, about four requests. The header shows the name, cluster state and approval state, which no Generators save changes; the Cost screens read `totalCapacity` (a formula column that follows the plant roll-ups) and the milestone dates from it, and are not mounted during the save. A later visit fetches the stale copies (a stale query refetches on mount); because the session observer stays mounted, `useRefreshSessionProjectOnLeave` (in `useGeneratorWrites`) refetches the session project once when the Generators screen unmounts, only when a save marked it stale, and `refetchOnWindowFocus` covers a focus. Residual: for about one session-project read after leaving, a Cost screen can show the previous `totalCapacity`.
4. **`wideGroups` (ON).** The default in-flight limit of a Generators `together()` group goes from 8 to 16 (`WIDE_GROUP_CONCURRENCY`, `data/concurrency.ts`; used only by `rules.ts`, so no other screen changes). The leaf (16) and cascade (4) delete limits are NOT changed. Worst case in flight: groups run one after the other, so a save has at most 16 writes in flight, plus the background reads of the screen (the reload fan-out and the shared read gate, about a dozen at most); the bulk gate (24) is used by separate bulk steps that never run beside a group. The Dataverse ceiling is 52 concurrent requests per user and web server, reads included.

**3. DIVERGENCES**
1. **Failure inside a wave (relaneWrites, replaceLanes):** the canvas waits for each write in turn and stops at the first failure. In a `together()` wave the group finishes, the first error is reported with the saved count ("N of M changes had already been saved"), and nothing after the wave is sent. So after a failed turbine create nothing changes as before, but a failed type update no longer prevents the roll-up or the allocations of the same wave, and a failed allocation no longer prevents the roll-up. The roll-up values come from the form and the rows read before the save, never from a row the same wave writes. The Fabric / roll-up flow's trigger-time reads are UNVERIFIED (D115 R2): if the flow (`LoadDevexCapexCostTotalCapacityTrigger`) reads types, turbines or allocations when it fires, the roll-up now fires beside the allocations rather than before them.
2. **Supersedes D115 section 3, row 6** ("`planSaveTurbine` and the PV follow-up put the allocations after the roll-up: do not reorder"). The product owner approved changing it on 20 Nov 2026 ("Proceed with the recommendations"); the allocations, the type update and the roll-up now share one wave. Row 6's other clauses (apply-to-all payloads with the owning-business-unit bind, Add type without a group around the device-type row under the `turbines` flag) hold.
3. **Replace PV Module:** the old allocations are removed after the roll-up and the O&M re-links (they were before them); a failed removal now leaves the roll-up and the re-links written.
4. **trimReload:** the session project stays stale until the screen is left or the window is focused (see 2.3).
5. **Add WTG Type / Replace Generator Type:** the roll-up is written by the second plan of the job, so `firstPlanDone` (which the optional rollback reads) no longer means "the roll-up ran". The rollback recomputes the totals from the remaining rows either way (harmless when the roll-up had not landed), and it is OFF by default (`createRollback`).

**4. Not verified / needs a DEV check**
- Whether the roll-up request and the type update / allocation creates in one wave contend for locks on the project or type rows (D51 saw 6 to 11 s per request when cascade deletes overlapped writes; no plug-in exists on these tables, D115 section 2 item 7).
- Service protection (HTTP 429) with 16 writes in flight; the delete tiers were not raised.
- The time actually saved; the numbers above are expectations from wave counts.
- The Fabric / roll-up flow: whether it reads child rows at trigger time (D115 R2) and how many `vsb_fabricsyncjobs` rows a save creates (GB-70: expected one per roll-up, unchanged).
- The session project refetch on leaving, in a browser, and a Cost screen opened straight after a Generators save.

**5. Tests**
- `saveLatency.test.ts` UT-GENLAT-001..004 (the switches and the constants), 010..016 (Add WTG Type), 020..026 (Add Individual Generator), 030..034 (Add PV Module), 040..043 (toggle), 050..058 (Replace Generator Type), 060..064 (Replace PV Module), 070..074 (the group limit: peak in flight 8 off / 16 on through the real `executePlan`, a group of N never above the limit). Golden-master grids: Add type N = 1, 5, 20, 41 x L = 0, 1, 3 x in / out of country x device-type row present / absent x bulk off / `turbines` + `allocations` (96 cases); new turbine N = 1..41 x L x apply-all x three bulk settings (72); PV follow-up L x new / edit x unit x device-type row x bulk (48); toggle N = 0..41 x activate / deactivate x `status` (20); Replace type N x L x O = 0, 5 x country x 1 / 2 device-type rows x existing bridge x bulk off / all on (384); Replace PV L x O x rows x bridge x bulk (48). Wave counts and happens-before edges are asserted per save. A hand mutation (dropping the handed-over roll-up) fails UT-GENLAT-010..012.
- `saveLatency.reload.test.tsx` UT-GENLAT-080..086 (the REAL `useGeneratorWrites` and a real `QueryClient`: the recorded refetched keys with the switch on and off, the reference-data reads not firing, stale-on-invalidate and a later mount fetching, the leave-the-screen refetch, a failed save). `saveLatency.reads.test.ts` UT-GENLAT-090..095 (the Identify reads in fake time: 3 waves -> 2, no count read, identical result, the O&M read starting as soon as the device-type rows are in, a failed read, the delete loaders unchanged).
- Existing tests whose plan SHAPE intentionally changes: `Screen.test.tsx` UT-GEN-903, 909, 913 (the first plan no longer ends with the roll-up; the follow-up carries it in its wave; the concurrency flags follow), updated in place with a note. `reload.test.ts` UT-GENPERF-001 (the four new switches), 013 (the trace line names the copies marked stale), 017 (the follow-up is handed the roll-up); `hooks.deleteLoaders.test.ts` (the mock gains `loadTurbineAllocationRows`). The D115 / D116 shape tests `bulkAllocations`, `bulkPlans`, `bulkReplace`, `bulkTurbines`, `bulkUpdates`, `deleteHardening`, `rules.test.ts` now hold the three plan switches OFF (a `beforeEach` pin) because they pin the shapes of before this work; the same builders with the switches ON are covered by `saveLatency.test.ts`.
- Run: `typecheck`, `lint` (no new warning), the label and canvas-identity gates; `vitest` on `src/features/pm/generators` (34 files, 613 tests), `src/data` + `src/app` (90 files, 1,467 tests), and on `src/features/pm`, `src/features/admin`, `src/test` without the generators folder (79 files, 2,359 tests), all green. Not run: the full suite, the E2E parity suite, any DEV run, any browser check.

**Measured result (DEV, 20 Nov 2026; recorded here because the diagnostic suite that produced it is not kept).** A Playwright run on the deployed DEV app, signed in with the saved session, on one test project (4 WTG types, 24 turbines, 1 all-WTG land-lease cost; no O&M costs), measured click to dialog closed with a warm-up and 3 measured runs per save, before (master 5a31acf) and after (this branch, same build otherwise). Every run created only rows tagged PW-DIAG-... and deleted them again; every scenario reported nothing left behind. The browser ran with the CPU profiler and Chrome trace on (an unburdened re-run of two saves was 8-20% faster, so the figures are slightly conservative). The machine is far from the DEV region: a trivial call costs about 0.18 s and a normal write 0.25-0.5 s, so users near the region are likely to see shorter times; the RATIOS should hold.
| Save | Before (mean of runs) | After (mean of runs) | Sequential steps before -> after | Requests before -> after |
|---|---|---|---|---|
| Add Individual Generator | 1.58 s | 0.97 s (-39%) | 4 -> 2 | 4 -> 4 |
| Add Individual Generator, apply to all | 2.57 s (1 run) | 1.37 s (1 run) | 5 -> 2 | 15 -> 14 |
| Add PV Module | 2.16 s | 1.39 s (-36%) | 5 -> 3 | 5 -> 5 |
| Toggle status (deactivate and activate) | 1.51 s | 1.26 s (-16%) | 3 -> 2 | 7 -> 7 |
| Add WTG Type, 5 turbines | 1.71 s | 1.70 s (about 0%) | 4-5 -> 3 | 13-14 -> 13-15 |
| Add WTG Type, 20 turbines | 3.48 s | 3.01 s (-13%) | 4 -> 3 (longest chain 6-9 -> 5) | 45 -> 44-45 |
| Replace Generator Type | 5.89 s | 4.30 s (-27%) | 12 -> 8-9 | 31 -> 30 (the unused read) |
| Replace PV | 4.67 s | 3.78 s (-19%, noisy: 3.0-4.5 s) | 12 -> 6-8 | 15 -> 14 (the unused read) |
After a save the background reload dropped from 12 requests / 2.6 s to 7 requests / 1.3 s (Add PV), because the reference-data reads no longer fire. The request counts match the plans: the same writes in fewer sequential steps; the data-integrity evidence is the golden-master tests (UT-GENLAT-*), not these runs. The 5x target was NOT reached and cannot be with grouping alone: a save of 4-5 requests is bounded by its forced chain. What is left: Add WTG Type is dominated by its 45 requests (20 turbine creates 8 at a time, then a final group of 23), and Replace still has 8-9 steps (two read waves, the leaf deletes, the type delete, the create chain, the allocation delete). The remaining levers are bulk writes for turbines and allocations (needs the DEV probe of D115) and a Replace create lane beside the delete lane (not built: data-loss risk), or a single server-side call per save.

## D145 — Production: the Save's write group goes out 16 wide (20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** implemented in the worktree `production-screen-performance-optimization` (branch `sub/production-screen-performance-optimization`, base `f76dd6e`); NOT product-approved; not run on DEV; not seen in a browser; **nothing was timed against Dataverse**. Switch `PRODUCTION_WIDE_GROUPS` in `rules.ts` (ON). `planSaveYield(args, { wide: false })` is the 8-wide plan exactly (CONVENTIONS rule 15).

**Request:** "Edit Project → Production: advanced performance optimization, minimum 5x target" (autonomous, six read-only analyses: frontend, Dataverse network, business logic, benchmarking, testing, architecture).

**Finding 1 — the premise was partly wrong.** Production does not use bulk Dataverse actions. Its tables (`vsb_energyyields`, `vsb_pvnegativepriceses`, `vsb_pvseasonalityvalueses`, `vsb_projectrevenues`) are not registered for `createMany` / `updateMany`, and a bulk step cannot sit inside a `together()` group. D135 already weighed bulk for this screen and left it out; the cost model of `bulkSend.ts` (about 0.5 s plus 27 ms per row) agrees: a 15 to 30 row curve is a tie at best against 8 to 16 parallel single writes.

**Finding 2 — where the time goes (CONFIRMED from source and from `UT-PRODBASE-*`; counts of awaited round trips, not milliseconds).** Frontend compute is negligible (plan building is a few hundred operations, microseconds). The save is a chain of awaited server round trips. New WTG, 15-year curve, seasonality, two revenue syncs: pre-read 1, the yield write alone 1, the group of 18 writes at 8 in flight 3, the roll-up read 1, the roll-up write 1 = **7**, then a background reload. Edit with a description change only, delete, status change, seasonality-only: **5**. A 28-year curve: **8**.

**Finding 3 — a 5x gain over this code is not available safely.** 5x of 7 round trips is about 1.4; the floor is 2 (the pre-read and the yield write alone). Both protect a standing property: a refused yield sends nothing else (D108), and the plan is built from fresh rows (R-12). Ideas considered and cut, with the reason:
- Roll-up computed from memory in the children's wave: `savedRow` carries stale numerics, the roll-up column precision is unknown, and D135 rejected it. It would need a `…CanvasParity` twin and a rounding test first.
- Deep insert of a new yield with its children in one POST (D76): never run live; the host may drop nested arrays.
- Skipping the fresh reads, or reusing cached stored rows: reintroduces duplicate negative-price creates and upsert resurrection of a deleted seasonality row.
- Background roll-up, optimistic UI: the last-yield delete guard reads the STORED p50, and the roll-up result decides whether the one-shot generation is due.
- Client-generated yield id so the children join the yield's wave: breaks "a refused yield sends nothing else".
- Widening the one-shot generation's groups to 16: once per project, and a throttled create there leaves a family half-built that the existing-contracts check then never completes. Not worth the gain.
- Skipping job 1's reload when a generation follows: it would leave `refreshing` false for the gap between the two jobs.

**Changed (the one safe lever):** `planSaveYield` sends its group (seasonality, negative prices, revenue syncs, superseded Internals) with `together(rest, { limit: WIDE_GROUP_CONCURRENCY })` (16, as the Generators saves since D144) instead of 8. The yield still goes first and alone. Same writes, same order, same binds, same owning business unit, zero / null / negative values untouched.

**Modelled result (`UT-PRODSAVE-010`, the REAL `executePlan` against a fake-timer client with a fixed latency per request; MODELLED, not Dataverse time):**

| Save (requests) | Write rounds before → after | Whole critical path before → after (write rounds modelled; pre-read and roll-up rounds counted from `hooks.ts`) | Ratio |
|---|---|---|---|
| New WTG, 15-year curve + seasonality + 2 syncs (19) | 4 → 3 | 7 → 6 | 1.17x |
| New WTG, 28-year curve + seasonality + 2 syncs (32) | 5 → 3 | 8 → 6 | 1.33x |
| Edit (description only), delete, status change, seasonality-only | unchanged | 5 → 5 (4 → 4 for a delete or status change with no revenue sync) | 1.00x |

Peak in flight 8 → 16 (the user-wide cap is 52). **The 5x target is NOT ACHIEVED, and the real-world gain is NOT VERIFIABLE from here:** no DEV access, no timing, and if the host serialises parallel calls the change gains nothing.

**Divergence (proposed, not approved):** the canvas wrote these rows one by one (inside `Concurrent`); 16 are now in flight at once. A throttled request (HTTP 429; there is no write retry on this path) can end a Save part-way, as a failure inside an 8-wide group already could. The Save stays non-transactional.

**Tests:** `UT-PRODSAVE-001…005, 010, 011` in `saveWidth.test.ts` (switch on; group 16 wide, yield first and alone; same rows and binds as the 8-wide plan for eleven scenarios covering add, edit, delete of seasonality, negative prices off, zero / null / negative reductions and an External superseding two Internals; the round counts; the real engine sends the same bodies with every ref resolved, at most 16 in flight; a refused child lets the rest of the group finish and reports true counts). EXISTING TEST CHANGED: the `saveNew` helper of `productionPlans.baseline.test.ts` now passes `{ wide: false }` so its golden snapshot stays the 8-wide plan it was taken from (the snapshot file itself is unchanged).

**Needs a live check (DEV):** time the same Save before and after with `[VSB] ACTION` / `DATA` lines; confirm no HTTP 429 at 16 in flight on `vsb_pvnegativepriceses`; confirm the host really runs the 16 in parallel.
**Remaining levers, each needing a decision:** the roll-up from memory with a `…CanvasParity` twin and a column-precision test (about 1 round trip); the roll-up's yield read started beside the group when no Internal is superseded (about 1, needs a shared `usePlanWrite` change); the yield update of an EDIT inside the group (about 1, reverses D108's "yield first, alone").

## D146 — Revenues: the volume create group goes out 16 wide, the Save's two reads run side by side, and a keystroke no longer re-renders every volume row (20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** implemented in the worktree `revenue-screen-performance-optimization` (branch `sub/revenue-screen-performance-optimization`, base `7a332b8`); NOT product-approved; not run on DEV; not seen in a real browser; **nothing was timed against Dataverse**. Every figure below is labelled MOCK-MODEL (a fixed virtual 10 ms per request, through the real plan engine) or LOCAL-MOCK (jsdom, a 60 ms mock read, real timers; relative only). Switch `REVENUE_PERF.wideCreateGroup` (`data/revenuesFlags.ts`, ON); off = the D136 plan exactly (CONVENTIONS rule 15).

**Request:** "Revenue screen performance optimization, minimum 5x end-to-end target, autonomous" (six specialist analyses: frontend, Dataverse and network, functional parity, benchmarking, testing, architecture).

**Finding 1 — the screen was already optimized and a 5x gain over it is not available with the same semantics.** D136 (19 Nov 2026) had already taken the contract Save from 25 to 4 write round trips (Edit 12/12) and 73 to 9 (36/36), narrowed the reload, shared the project-states cache and filtered the currency read. What remains is a short chain of awaited round trips, each protecting a standing property: the contract write first and alone (a refused contract sends nothing else), a FRESH server read of the stored volume ids before the deletes (the orphan protection, D136 §4), every delete before the first create, and an awaited reload (balancing needs it for the plugin's dates). Counting the id read and the reload, an Edit Individual 12/12 is 6 serial steps, and about 5 after this change; the same-semantics ceiling is about 2x, reached only with a prefetch of the id read and a background reload, neither of which was done. 5x appears only with semantic changes (writing only the changed volumes, a client-side overlap check, an optimistic cache): product decisions under rule 8, not made here. Bulk `createMany` for the volumes was weighed again and left out: a bulk request costs about 0.6–1.4 s through the host (D51), which does not beat one 16-wide wave of single creates at 12 rows; `DeleteMultiple` exists only for elastic tables. The frontend was not a bottleneck for open, type change, save or delete (network-bound); its one real cost was the per-keystroke fan-out of the Individual-volume gallery.

**Changed (three edits, each a smallest-change lever):**
- **C1 `wideCreateGroup`:** `planSaveContract` sends the NEW volumes as one group 16 at a time (`WIDE_GROUP_CONCURRENCY`, as the Production Save since D145 and the Generators groups since D144) instead of 8. Same rows, ids, payloads, owner bind and order; the delete group was already 16.
- **C2:** for an Edit whose hedge type is a percentage (the type that runs the overlap check), `saveContract` starts the stored-volume-id read beside the overlap read instead of after it. The plan still awaits that read inside the job (a failure is reported as before) and it is still read from the server, never from the cache. Individual, fixed and New contracts are unchanged (an Individual Edit has no overlap read; a New contract has no ids).
- **C3:** the Individual-volume gallery rows are a memoized `VolumeRow` with a stable `setVolume` (a functional update applying the same `touchField`). Markup, repeated literal test ids and `aria-label`s are those of the inline version (D16 c, rule 16).

**DIVERGENCE (proposed, not approved), marked per rule 8:**
1. **C1 — 16 in flight instead of 8** on the volume create group. The attempted rows and the "N of M changes saved" result are those of D136 (a group runs every row, then the Save stops; no create after a failed delete). Lock contention on the parent contract row and throttling (HTTP 429) pressure are higher; neither is measured (D136 §2 trade, D145).
2. **C2 — the id read happens one overlap-read earlier** (about one round trip). A volume another user adds to the same contract during that read would be missed by the delete list. Volumes are only written by a contract Save, so this needs two people saving the same contract at the same moment; the Save was already non-transactional and the stale window already existed (R-12). A Save blocked by the over-100 % dialog now sends one id read whose answer is dropped (read only, nothing written).
3. C3 changes no behaviour.

**Measured (MOCK-MODEL / LOCAL-MOCK; three baseline runs on `7a332b8` before any edit, then the changed tree):**

| Measure | Before | After | Label |
|---|---|---|---|
| Write round trips, New contract, 12 volumes (13 requests) | 3 | 2 | MOCK-MODEL |
| Write round trips, Edit Individual 12 stored / 12 new (25 requests) | 4 | 3 | MOCK-MODEL |
| Write round trips, Edit Individual 36 / 36 (73 requests) | 9 | 7 | MOCK-MODEL |
| Edit Individual to percentage, 12 stored (13 requests); Edit percentage, nothing stored (1) | 2; 1 | 2; 1 | MOCK-MODEL |
| Volume-row renders per keystroke, 30-row contract (`volumeRowLabel` calls) | 30 | 1 | LOCAL-MOCK (a spy count, deterministic) |
| Commit time of one keystroke in a volume box, median of 10 | 52.8 / 56.6 / 61.7 ms (3 runs) | 30.5 ms (1 run) | LOCAL-MOCK, jsdom + React dev build, relative only |
| Edit percentage: click to plan ready, two 60 ms reads | 176 / 149 / 134 ms | 77 ms | LOCAL-MOCK |

Whole-Save effect (counting the id read and the awaited reload, as 0.3 s per step, an ASSUMPTION): Edit Individual 12/12 6 to 5 steps, 36/36 11 to 9, percentage Edit 4 to 3: about 1.2x. **The 5x target was NOT reached and no result here supports a 5x claim.** The deterministic ratios are depth counts under one assumed latency per request, not speed-ups.

**Not done, with the reason:** prefetch of the volume ids at Save click, a background reload (stale cards and stale balancing dates, D136 §4), boot prefetch of the Revenue chunk (`bootPlan.ts`, shared by every screen), deriving the country reads from the session project (medium risk), `createMany` for the volumes (no gain at 12–36 rows; owner-bind guard needed), writing only changed volumes or a client-side overlap check (product decisions), memoizing the contract cards' headers and the panel's other fields (not measured as needed; only a production-browser trace can say).

**Noticed, not changed (rule 8):** the hedge check's `catch {}` lets a Save go on after a failed overlap read; the Save error text names `vsb_projectrevenues` even when a volume write failed; the contract update is an upsert with no `If-Match` (a contract deleted by someone else is re-created); the repeated contracts refetch builds new `Date` objects, so every card re-renders once per reload.

**Tests (all new, none of the D136 assertions edited; `planFor` in `writePerf.test.ts` gained an optional `wide` argument that keeps the D136 tests on the 8-wide plan):** `writePerf.test.ts` UT-REVPERF-100 (benchmark table), 101 (the counts), 102 (a 48-case equivalence against the D136 plan), 103 (plan shape and limit markers), 104 (order and binds on the wire), 105 (failure semantics), 106 (rollback), 107 (no business unit), 108 (the default plan with no override at all); `Screen.volumes.perf.test.tsx` UT-REVPERF-120 (renders per keystroke), 121 (the two reads side by side), 122–124 (the typed value lands in its row only, two edits batched in one ct(), the Save carries the typed values), 125 (a failed id read that fails while the overlap read is still pending: no write, no unhandled rejection), 126 (a blocked hedge check writes nothing). Mutation-checked: the create group back to 8 wide fails 101 and 103; the row un-memoized fails 120; the id read put back after the overlap read fails 121, 125 and 126; the early read's .catch removed is reported by vitest as an unhandled rejection that fails the run (files restored byte-identical). NOT mutation-checked: the batched-edit pin of 123 (the stale-closure variant of the setter could not be mutated mechanically).

## D147 — Finance: Financial Close without the weekday (bug 15290, 20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `responsive`, **uncommitted, NOT product-approved, not run on DEV, not seen in a browser**. Type: BUG 15290 (QA, Severity 3): "Formatting issue on Financing -> Senior Debt -> Standard Assumptions -> General -> Financial close. I think day of the week doesn't matter at all here." The user asked for the weekday to be removed (20 Nov 2026).

### 1. Canvas (CHECKED in `Project Finance Screen.pa.yaml`)

- Card `txt_SeniorDebt_Data_Display_Card_FinancialClose` (Y:3816): `Value: =Text(ThisItem.'Financial Close', DateTimeFormat.LongDate)` — "Thursday, September 1, 2033".
- Add / Edit Tranche `dte_SeniorDebt_Data_Financial_Close` (Y:9654): `DatePicker@0.0.46` with no `Format`, so LongAbbreviated — "Thu, Sep 1, 2033".

The code app reproduced both (`fmtLongDate` on the card, `DATE_PICKER_FORMAT` in the box).

### 2. What changed (DIVERGENCE)

| # | Canvas | This app |
|---|---|---|
| 1 | Card: "Thursday, September 1, 2033" | "September 1, 2033" (en-US), "1 September 2033" (en-GB): `financialCloseCardText` (`features/pm/finance/rules.ts`). Twin `financialCloseCardTextCanvasParity` (= `fmtLongDate`) |
| 2 | Panel box: "Thu, Sep 1, 2033" | "Sep 1, 2033" (en-US): `financialCloseBoxText`, handed to the shared `DateField` through the new `formatDate` prop of the screen's `DateBox` (a module-level function, so the picker's text is not re-formatted while typing). Twin `financialCloseBoxTextCanvasParity`. Typing a date is unchanged (`parseCanvasDate`) |

Both texts follow the user's language through the cached `dateFormat` (`domain/locale.ts`).

### 3. Not changed

- End of debt service savings and every other LongAbbreviated date box keep the weekday, as the canvas; the three Decommissioning dates stay `dd.mm.yyyy`. Say if the weekday should go there too.
- `fmtLongDate` stays: the card twin uses it.

**Tests:** UT-FIN-925 (card text, en-US / en-GB, blank and invalid dates, and the twin "Thursday, September 1, 2033"), UT-FIN-926 (box text and the twin "Thu, Sep 1, 2033"), UT-FIN-927 (screen, session language en-GB: the tranche card reads "1 September 2033" and the Edit Tranche box shows no weekday). One existing assertion was kept unchanged: UT-FIN-233 still pins `fmtLongDate` (the twin).

## D148 — Header: the (i) environment icon removed (bug 15341, 20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `responsive`, **uncommitted, NOT product-approved, not run on DEV, not seen in a browser**. Type: follow-up to BUG 15341. Commit 33ca317 (19 Nov 2026) placed and coloured the icon as the canvas does. The user (20 Nov 2026): "completely remove info icon from header as it has no function there".

### 1. Canvas

- Cost `cmp_Header`, `ico_cmp_Header_Info` (projectcosts `cmp_Header.pa.yaml:210-219`): under "Cloud"; `Color: Switch(gblEnvironmentName, "Dev", Error, "Nightly", Warning, "QA", Success, Transparent)`.
- PM `cmp_Header`, `ico_cmp_Header_Info_4` (projectmanagement `cmp_Header.pa.yaml:639`): before Help; the same switch plus "Hotfix".
- Neither has an `OnSelect` or a `Tooltip`: clicking does nothing.

### 2. What changed (DIVERGENCE)

`AppHeader` draws neither icon on any header (Cost screens, PM project and admin screens, the project list) in any environment. Removed: the two render blocks and the styles `brandIcon` / `envIcon`. The canvas colour switches stay in `components/headerRules.ts` as the twins `brandInfoColorCanvasParity` and `environmentInfoColorCanvasParity` (were `brandInfoColor` / `environmentInfoColor`); restoring the icon means rendering them again as in 33ca317.

The environment still shows through the band colour (`environmentHeaderFill`), the environment name and version before Help, and the " (Dev)" suffix of the version.

### 3. Not changed

- The project-status glyph (`ico_cmp_Header_ProjectStatus`), the Help menu's "VSB Cloud InfoCenter" item and the user menu's Version row keep their icons: they carry a status or an action.
- The Cost version line keeps its canvas position (the canvas places it at the icon's X / Y; it does not move now the icon is gone).

**Tests:** UT-HEADER-003 (the twins, the canvas colours unchanged), UT-HEADER-004 (no icon on the three kinds of header in seven environments, and no SVG under "Cloud" or in the environment block), UT-HEADER-004d (the version and the environment name still show). The placement tests of 33ca317 (old UT-HEADER-004, 004d, 004e) were replaced; UT-HEADER-004b only had its comment updated.

**Numbering:** written as D144 / D145 (commit 13a5282); renumbered D147 / D148 when merging `origin/master` (ef032fc), whose D144 (Generators save latency), D145 (Production write group) and D146 (Revenues volumes) came first. Code comments and tests were renumbered with it.

**Verification (D147 and D148):** `npm run verify` on 13a5282 (20 Nov 2026): `check:power`, typecheck, lint and the control-label and canvas-identity gates passed; tests 6,766 passed, 2 failed, 3 todo (334 files). The two failures, UT-GEN-930 and UT-GENPERF-041 (Generators, not touched here), failed only under full-suite load and pass when run alone (41 of 41). The build passed separately. **Not run:** the E2E parity suite (skipped by the user), knip, a DEV or browser check.


## D149 — Finance: the tranche Save's write group goes out 16 wide (20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** implemented in the worktree `finance-screen-performance-optimization` (branch `sub/finance-screen-performance-optimization`, base `edf38c9`); NOT product-approved; not run on DEV; not seen in a browser; **nothing was timed against Dataverse**. Switch `wideGroups` in `data/financeFlags.ts` (ON; `FINANCE_PERF_ALL_OFF` and `{ wideGroups: false }` give the 8-wide group exactly, CONVENTIONS rule 15).

**Request:** the same "end-to-end performance optimization, minimum 5x" exercise as Production (D145), for the Finance (Financing) screen.

**Finding 1 — the 5x was already taken by D137.** The D137 bench (`financePerf.bench.test.ts`, modelled rounds, three runs on this machine) takes a tranche Save from about 47 awaited rounds (every D137 switch off) to 9 (switches on): about 5x to 6x. The Financing Options cascade (5 writes), the visit seeds (6 writes in one job), the one-write panel saves and the tranche Delete (already 16 wide, `LEAF_DELETE_CONCURRENCY`) are at or near their floor. The reads, the reload and the duplicate-tranche check are D137's and are business rules or already parallel. A further 5x over the current code is not available: the floor is the duplicate read, the tranche write alone (a refused tranche sends nothing else) and the reload.

**Finding 2 — the one lever left is the tranche Save's group width.** After the tranche write, up to 29 schedule writes (25 repayments, 4 step-ups) go out as ONE group at the default 8 in flight: 4 awaited rounds. No flow or plugin fires on `vsb_financinginput`, its repayment or its step-up table (`hooks.ts` header, `04-flow-inventory.md`), so their order is free. At 16 (`WIDE_GROUP_CONCURRENCY`, as the Generators saves since D144 and the Production Save since D145) the same group is 2 rounds.

**Changed:** `optimizeTrancheSavePlan` sends its group with `limit: 16` when `wideGroups` is on. The tranche write is still first and alone; `stopOnFailure` is kept. Same writes, same order, same binds. Nothing else changed: not the Delete (already 16), not the option cascade (5 writes) or the seeds (6), not `bulkSchedules`.

**Modelled result (`UT-FINPERF-002` / `003`, the real hooks, reads, rules, `perf.ts` and `executePlan` against fake services with a fixed latency; MODELLED, not Dataverse time; three runs):**

| Flow | Requests | Rounds, all switches off | Rounds, D137 (8 wide) | Rounds, now (16 wide) | Now vs D137 |
|---|---:|---:|---:|---:|---:|
| Tranche save, EDIT (1 tranche + 25 repayments + 4 step-ups, duplicate read and reload included) | 34 | 47 | 9 | 7 | 1.29x |
| Tranche save, NEW (same rows) | 34 | 45-47 | 9 | 7 | 1.29x |
| Tranche delete, option switch, seeds, one-write panel saves, visit reads | unchanged | | | unchanged | 1.00x |

**The 5x target is NOT ACHIEVED** over the current code (1.29x on the one flow that changes), and the real-world gain is **NOT VERIFIABLE** from here: no DEV access, no timing, and if the host serialises parallel calls the change gains nothing.

**Side finding:** with the per-row group at 16 the per-row path (7 rounds) is now as fast as or faster than the bulk path (`bulkSchedules`, 8 rounds, 11 requests), which stays OFF. Its case now rests on fewer requests, not fewer rounds; the DEV probe of D137 §2.1 is the place to decide.

**Divergence (proposed, not approved):** the canvas ran these writes with `Concurrent` (D137); 16 are in flight at once instead of 8. A throttled request (HTTP 429; no write retry on this path) can end a Save part-way, as a failure inside an 8-wide group already could. `stopOnFailure` stops every NEW write after the first failure; up to 16 already in flight finish and are counted (UT-FINPERF-129).

**Tests:** `UT-FINPERF-170…173` in `perf.test.ts` (same rows as the 8-wide plan for edit, new, an edit that drops stored years and a small schedule; tranche first and alone, 16 wide on / 8 wide off; 29 group writes are 2 rounds instead of 4; every switch off sends no group), `UT-FINPERF-129` (a failed child with the group 16 wide). EXISTING TESTS CHANGED, each for a stated reason: **UT-FINPERF-101** lists the default switches, so it gains `wideGroups: true`; **UT-FINPERF-128** pins "no new child after a failure, window 8", so it now runs with `wideGroups: false` (its twin is 129); **UT-FINPERF-002** compared the bulk path with the per-row path, which is now faster, so it compares bulk with the 8-wide per-row path (`afterNarrow`) and also asserts the new fact (same requests, fewer rounds).

**Needs a live check (DEV):** time a tranche Save with about 25 repayments before and after with `[VSB] ACTION` / `DATA`; confirm no HTTP 429 at 16 in flight on the repayment and step-up tables; confirm the host really runs the 16 in parallel.

## D150 — Cluster Check List: rows read in parallel with the gates, a rows-only reload for row patches, a copy that reads ahead and writes 16 wide (20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** implemented in the worktree `cluster-checklist-performance-optimization` (branch `sub/cluster-checklist-performance-optimization`, base `7a332b8`); NOT product-approved; not run on DEV; not seen in a browser; **nothing was timed against Dataverse**. Every switch is in `data/checklistPerfFlags.ts` (`CHECKLIST_PERF`; `CHECKLIST_PERF_ALL_OFF` is today's behaviour, CONVENTIONS rule 15). No flow, no `data/flows.ts`, no write, no write order, no payload, no text and no guarded read was changed.

**Request:** "Cluster Checklist screen: end-to-end performance optimization, minimum 5x" (autonomous; six read-only analyses: frontend, Dataverse and network, functional parity, benchmarking, testing, architecture; Power Automate out of scope).

**Finding 1 — D138 had already taken the frontend.** Typing costs one commit and about 8 ms of render per keystroke with 40 tasks (jsdom, development build, `UT-CHKPERF-066`); the sequences, the stepper, the task table and the approval maps are memoised; algorithmic cost is O(states x gates) and O(rows). The time is awaited server round trips, not CPU.

**Finding 2 — where the round trips go (MODELLED by a logical critical-path counter on the REAL screen, hooks, `usePlanWrite`, plan builders and `executePlan`; only the SDK edge is stubbed; see "Method").**
- *Usual visit:* project, then the gates (their rows, then Entra), then the rows, then the approval settings (their rows, then Entra). The rows waited for the gates although the selected cluster does not depend on them (`toSequenceEntry` uses the gates only for `hasGate` / `gateId`).
- *Row action:* guard read, PATCH, then a reload of nine keys behind the overlay: the project, trackings, rows, approvals and the session project (two chained hops, four requests). A row PATCH writes only `vsb_projectchecklists`, on which no flow or plug-in fires (`04-flow-inventory.md`).
- *First visit / Move to the next cluster:* the template and settings reads sat after the count, one after the other, and the 8-wide group needed a second wave from ten templates.

**Result (MODELLED: logical round trips at one fixed hop; no server time, throttling, Entra latency or flow time; React in jsdom). HEAD = `7a332b8`; with the switches off the changed tree is identical to HEAD on all six scenarios; ON = shipped.**

| Scenario | HEAD rounds / requests | ON rounds / requests | Rounds | Requests |
|---|---|---|---|---|
| Usual visit, mount to a usable screen (40 tasks) | 6 / 10 | 4 / 10 | 1.50x | 1.00x |
| First visit, 10 templates, to a quiet screen | 11 / 29 | 6 / 23 | 1.83x | 1.26x |
| First visit, 40 templates | 14 / 59 | 8 / 53 | 1.75x | 1.11x |
| Complete one task, click to overlay gone | 4 / 11 | 3 / 3 | 1.33x | 3.67x |
| Move to next cluster (next cluster empty, 10 templates), Save to quiet | 16 / 43 | 11 / 38 | 1.45x | 1.13x |
| Refresh icon, click to quiet | 10 requests | 10 requests | not claimed | 1.00x |
| Typing, commits and render time per keystroke (jsdom) | 1 commit, about 8 ms | 1 commit, about 8 ms | 1.0x | n/a |

Every row but Refresh is identical across three runs (the harness fails if repeats differ). The depth of a Refresh flips between 2 and 3 under CPU load even with every switch off, so no gain is claimed for it (its request count is stable); the runs were taken on a quiet machine and the last ones, on a loaded one, are not used. **The 5x target is NOT ACHIEVED on any end-to-end duration; the best is 1.83x (first visit) and 3.67x on the requests of a row action.** The real-world gain is NOT VERIFIABLE from here: no DEV access, no timing, and if the host serialises calls the parallel parts gain less.

**Changed (four switches):**
1. `targetedReload`: a job whose plan writes ONLY `vsb_projectchecklists` rows (the four row patches; the template copy when the tracking already exists, also as a bulk create) reloads the cluster's rows and nothing else (`reload.ts`, pure). Anything that writes a tracking, a note or the project, and every flow job, keeps the full list.
2. `earlyRows` and `earlyVisit`: once the project, states and trackings have answered, the cluster's rows are read and the visit's own work (back-fill, copy) starts while the gates and their Entra lookups are still on their way. The loader stays until the gates answer (D127 §1 unchanged, UT-CHKPERF-080).
3. `prefetchCopy`: the cluster's templates go through the query cache (30 s); the approval settings of the templates being copied are read while the copy writes; a Move warms the next cluster's templates during its own sequential writes (one count read and, for an empty cluster, its templates; the settings are read by the copy itself, because the Move's own reload invalidates them). The cached templates are keyed by the project's country and technology, and their reads do not retry (the plain read never did). The count that decides whether to copy stays a fresh read (D138).
4. `wideCopy`: the template creates are one group 16 wide instead of 8 (`WIDE_GROUP_CONCURRENCY`, as D144 and D145). Same rows and payloads (UT-CHKPERF-075).

**Deliberately NOT done (and why):**
- Parallel or reordered tracking writes, the note beside the project update, dropping or pre-flighting the guarded existence reads: the tracking order drives `SynchroniseProjectState` and the guards are the D127 §5 protection. Pre-flighting the two tracking guards of a Move would save 1 to 2 rounds but changes the pinned order (`UT-CHKPERF-004`) and needs a decision.
- Making the Entra lookups non-blocking (two of the four rounds of a usual visit): the mail is written onto the tracking by Request Approval and feeds the flow payloads, so the approval paths would have to wait for it. Needs a decision.
- A boot prefetch of the checklist's reads (D119 pattern): about one round, through the shared `bootPlan` / `routes` files.
- Optimistic Complete with a background reload (4 to 2 rounds): a DIVERGENCE from the canvas spinner.
- Turning on `CHECKLIST_BULK.materialise` (D138): still needs the DEV test.
- Component extraction so typing re-renders no rows: typing is already one commit and about 8 ms with 40 tasks; not worth the churn here.

**Divergences (timing only; proposed, not approved):** the canvas `OnVisible` loads the gates before it runs the back-fill, and `earlyVisit` starts the back-fill and the copy first (neither reads a gate); the rows and the visit's writes can start while the loader still shows (`earlyRows`, `earlyVisit`); with `earlyVisit` the visit needs the states and the trackings to have an answer, so when either read fails it no longer runs on empty lists (the blocking error shows either way); a cached template list can be up to 30 s old (an admin edit inside that window is read at the next visit; Refresh clears it); a Move may send up to three extra read-only requests (`prefetchCopy`); a row action no longer refreshes the project, trackings or the other screens' project copies (they cannot change on a checklist-row write); 16 creates in flight instead of 8 (a throttled request ends a copy part-way, as a failure inside an 8-wide group already could; after a failure up to 15 creates can land instead of 7, and a partly copied cluster is never copied again because the count is then above zero, the D138 limitation, now with a wider window).

**Existing test changed:** `UT-CHKHOOK-001` (`hooks.writes.test.tsx`) pins the OLD full reload after a row patch; it now runs with the switches off (two lines) and `UT-CHKHOOK-018` pins the new behaviour. No other existing test was changed.

**Method (and two harness defects found and fixed before the numbers were recorded):** `checklistVisit.bench.test.tsx` (opt-in, `CHKBENCH=1`, about a minute). A request's depth is one more than the deepest request completed when it started, so it is logical and deterministic; a hop is 120 ms of wall time (a 20 ms hop gave a depth that varied by one between repeats because a React commit sits between "simultaneous" requests). Defect 1: the settle loop ran inside `act()`, which holds back renders and effects, so dependent requests started after the measurement had ended (the baseline of Refresh read 2 instead of 3). Defect 2: the bench client had no `staleTime` and its store did not keep created rows, so the screen refetched what the app would reuse and never read the settings of copied rows. The recorded baseline was re-taken on pristine `7a332b8` (production files stashed) after both fixes.

**Tests:** `UT-CHKPERF-070…077` (`checklistPerf.test.ts`: switches; which plans are narrowed, over the real builders of every job; the 16-wide copy; the early cluster equals the full sequence's in 400 generated cases), `UT-CHKHOOK-018…027` (`hooks.perf.test.tsx`: what each job reloads, what is read ahead, the cache key, a failed warm-up changes nothing), `UT-CHKPERF-080…086` (`Screen.early.test.tsx`: the screen with the gates held back by a promise, a first visit and a back-fill that run once; no timing), `UT-CHKPERF-060…066, 099` (the opt-in bench).

**Review:** two independent read-only reviews of the diff (architecture and functional parity) found no serious defect; four small points were fixed (the template cache key now carries country and technology; the template reads no longer retry; the Move no longer warms settings its own reload would invalidate; the visit-runs-once assertions).

**Verification (20 Nov 2026):** `npm run verify` on the tree before the rebase (base `7a332b8`): exit 0, 341 files / 6,867 tests passed, build OK, labels 0 missing, canvas identities C1 to C5 all 0, `.power` 96 registered, 0 problems. After the rebase onto `c216294` (the Revenues, Finance and Header work, D146 to D149; this entry was renumbered from D146 to D150, with no code conflict and one append-only conflict in this file, kept on both sides) it was run twice and stopped at the same single failure, `UT-GEN-930` (`generators/Screen.rollback.test.tsx`, 6,895 other tests passed), so the build step of that chain did not run; `npm run build` was then run separately and passed. **That failure is not caused by this change:** the unmodified base `c216294` (a clean detached worktree, no part of this commit) fails the same test the same way in the same full run (6,867 passed, 1 failed); it passes alone 3 of 3; it is the first test of its file and waits 1 s for the Generators panel's lazy chunk (D143), and the file took 57 s in the full run on a machine whose CPU another application held near 80 %. Nothing in this change is imported by the Generators code or its tests (the only file outside the checklist folder is the new `data/checklistPerfFlags.ts`). Owner action: give that test a longer wait or pre-load the panel; not changed here. NOT run: the E2E parity suite (it needs a signed-in browser, live data and the Canvas and Code app URLs, which were not supplied; the question was not put to the user separately because the task pre-authorised the delivery), any DEV or browser check, `npx -y knip@5` (a DEV-push step). The opt-in benchmark was last run on a quiet machine; later runs on a loaded one were not used.

**Needs a live check (DEV):** a Complete and a Move with the `[VSB]` console lines (a row action should show the rows read only); a first visit to an empty cluster (rows copied once, owner bind on every row, no 429 at 16 in flight on `vsb_projectchecklists`); that the host really runs the reads and creates in parallel; the Entra lookups are the likely largest remaining cost and are unmeasured.
**Remaining levers, each needing a decision:** Entra off the critical path (Request Approval waits for the mails), the boot prefetch, the pre-flighted guards of a Move, an optimistic Complete, and `CHECKLIST_BULK.materialise` after its DEV test.


## D152 — Check List Settings: Reorder by drag-and-drop, as the canvas (20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `application-settings-bugs`, **uncommitted, NOT product-approved, not run on DEV, not seen in a browser**. The user (20 Nov 2026), with a screenshot of the canvas Checklist settings screen: "application settings sorting like canvas is not in code apps".

### 1. Canvas

- `con_Admin_Checklist_Reorder` lists the cluster's tasks in `pcf_ReorderTaskList_AdminScreen`, a `pdd_CustomControl.PowerDragDrop` list (`Admin Project Default Checklists Screen.pa.yaml` L1543-1600). The hint `TextCanvas1` reads "To reorder drag and drop listed items" (L1542).
- Save writes each row's new position as its Order (L1644-1661).
- The only other canvas screen with PowerDragDrop is CAPEX Accounts.

### 2. What was wrong

D18 b (19 Oct 2026, decided with the product owner) is "native drag-and-drop plus Move up / Move down buttons", and file 13 Part 2 A said Default Checklists had it. The D36 port wired the shared `ReorderPanel` with `draggable` on for CAPEX Accounts only, so Check List Settings could be reordered with the arrow buttons only, and its hint said so (`REORDER_HELP`).

### 3. What changed

- `admin-default-checklists/Screen.tsx`: the Reorder panel passes `draggable: true`. The rows show a grip and can be dragged; the "1." positions renumber as a row moves; the Move up / Move down buttons, focus handling and announcements are unchanged. Save, the stale-list guard and the written Orders are unchanged (`reorderPatch`, 1-based).
- `admin-default-checklists/rules.ts` `REORDER_HELP`: "To reorder drag and drop listed items, or use the move up / move down buttons." **DIVERGENCE** from the canvas text (it names the buttons too), the same words as the CAPEX Accounts panel's `REORDER_HINT`.
- `components/ReorderItems.tsx`: a drag start also calls `dataTransfer.setData("text/plain", <row id>)`. Firefox starts no HTML5 drag without it, so drag-and-drop did not work in Firefox on CAPEX Accounts either. Fixed for both screens.

**Tests:** UT-ADCHK-941 (rows are draggable, the hint text, a drag of Order 1 to the end, Save writes `[T2 → 1, T3 → 2, T1 → 3]`), UT-REORDITEMS-005 (drag in the Check List Settings configuration renumbers positions and carries the row id). UT-REORDITEMS-004's drag mock gained `setData`.

**Not run:** the E2E parity suite, a DEV or browser check (native drag in the Power Apps host iframe, Firefox).

## D153 — Application Settings: canvas parity sweep of all six screens (20 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `application-settings-bugs`, **uncommitted, NOT product-approved, not run on DEV, not seen in a browser**. The user (20 Nov 2026) listed problems across Application Settings and asked for the whole area to match the canvas:
- the Active / Inactive and Completion Date icons;
- the Add Task form and the reorder type;
- the Add / Edit approver form;
- the delete dialog's button colour;
- the CAPEX account order, the New / Edit account and Edit subaccount forms, the Deactivate icon and the grid UI;
- the Costs blue italic text.

The user also asked that **only Application Settings changes**. Shared components therefore got opt-in props only. Two shared fixes that would also have changed PM screens were withdrawn (§3).

### 1. What changed

The entry in `13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md` lists each change per screen with its tests. The main causes:
- **Delete / confirm dialogs (every screen):** `ConfirmDialog destructive` painted Confirm red, but every admin dialog is `cmp_PopUp_Confirmation`. That component hard-codes a themePrimary Confirm with CheckMark at 128 px (L193-219) and never reads the instances' `IconRightButton`.
- **Check List Settings icons:** a `& td span` colour rule in `TaskTable.tsx` (0-1-2) out-ranked the icon tone class (0-1-0), so every grid icon rendered `#242424`.
- **Costs blue italic:** `drawerStyles.ts` copied the shared standard style onto every input of both panels. The canvas sets the pair per control, unconditionally, on 22 controls. `STANDARD-ASSUMPTION-STYLING-AUDIT.md` said no Admin screen had any; corrected.
- **Elsewhere:** captions, required marks, error styles, placeholders, counters and texts that the port had added or reworded without a decision were restored to the canvas.

### 2. Kept (recorded decisions)

- D18 a, e-k: tab sort, the corrected typos.
- D19: Delete Account also blocked by the account's own contract; the deactivate cascade; the server number check; trimming.
- D20 / D21 / D67: no Apply bars.
- D22: blank Check List blocks Save; Reset Gate disabled without a saved row.
- D35 / X1, and doc 13 Part 1: the "Discard changes?" prompts.
- D36 §4: panels stay open on a failed save.
- D64 row 7: the row hover fill.
- D65 / rule 22: the "Save" / "Cancel" hover texts.
- D152: drag and drop with the Move up / Move down buttons.
- **Rule 16:** existing `data-testid`s were not renamed to the canvas names. This covers the dialog buttons and the panel ✕; the reorder lists only gained a new id.

### 2a. Canvas defects kept fixed (the user, 20 Nov 2026)

The user: "if you have changed a canvas defect which was resolved in code back to the canvas defect, revert it". The sweep had put nine canvas defects back. They were restored, and each is marked `SOURCE DEFECT (fix kept, D153)` in the code so a later parity pass does not undo them again. Where a twin was useful, the canvas behaviour stays as a `…CanvasParity` twin.

| Screen | Canvas defect | Kept fix | Tests |
|---|---|---|---|
| CAPEX Accounts | `IsNumeric` lets "-5", "+5" and "1e3" through as account / subaccount numbers | Digits only (`isDigitsOnly`); the canvas rule is `isCanvasNumberCanvasParity` | UT-ADCAPEX-049, 942, 943, 950 |
| CAPEX Accounts | Activate is offered on a subaccount under an inactive account | Activate only under an active account (doc 09 §1) | UT-ADCAPEX-050, 941 |
| CAPEX Accounts | The delete-account text says "with its all related subaccounts", but Delete is only offered for an account without any | That claim dropped | UT-ADCAPEX-033, 946, 906, 935 |
| CAPEX Accounts | The Activate texts don't say that removed forecast costs are not restored | The sentence added (account and subaccount) | UT-ADCAPEX-945 |
| Project Gates | The Check List error reads "The cluster cannot be blank.", the Gate field's text copied onto it | "The check list item cannot be blank." | UT-ADGATE-025 |
| Project Gates | A mode change clears saved people on Save without a word | Warning under Approval Mode (`droppedRoles`) | UT-ADGATE-032, 936 |
| Project Gates | The Draft gate's "Gate active" shows the stored value (can be OFF) while Save writes ON | Shows ON, with "The Draft gate is always active." | UT-ADGATE-935 |
| Project Gates | Reset Gate writes on click, with no confirmation; the write cannot be undone | "Reset Gate?" confirmation, in the canvas blue look (no red) | UT-ADGATE-054, 910 |
| Contracts | An inactive contract is listed unmarked, so it looks active but never seeds project contracts | "Inactive" badge | UT-ADCONTR-928 |

These were **not** treated as defects, so they follow the canvas:
- the Check List Settings "permanently delete" text (the flow does delete the row);
- the blank-name message shown as soon as the form opens;
- the "Edit Approvers" title (D22);
- Reorder subaccounts always enabled (D19);
- empty cells instead of "-";
- the raw margin number;
- the red border on a blank value.

### 3. Not done (would change other screens, or needs a shared design)

- `ConfirmDialog` `classicPopUp` description `PaddingTop` 20 (PM `cmp_PopUp_Confirmation:148`; the code has 16). The PM screens use the same variant.
- The semibold-caption fix in `Fields.tsx` / `canvas.css`: `.canvas-panel .fui-Field label { font-weight: 400 }` cancels `labelWeight="semibold"` everywhere, PM Checklist and Generators included. Each admin panel sets its semibold captions locally instead.
- People search from 1 character (`data/adminGatesApprovals.ts` `searchPeople`): the same function serves PM Checklist, General Data and Team.
- `PanelButtons look="brand"`: the canvas Save at 16 px regular with a transparent disabled state, and the 14 px Cancel. Every brand-look panel would change.
- The CAPEX `<parent>_` prefix drawn outside the input box (needs a new `TextField` prop).
- `PM_CONFIRMATION_POPUP` is still defined twice (Production, Check List Settings `CANVAS_POPUP`). A shared export would touch Production.
- `PeoplePicker` combobox semantics (`role="combobox"`, Escape).
- `check-canvas-identities.mjs`: accept `ChoiceField` for a canvas ComboBox.

### 4. Open for the product owner

1. ~~Reset Gate confirmation~~ and ~~CAPEX account number~~: settled by the user, as defect fixes kept (§2a). Still open: whether Edit Account should check the number, as the canvas does.
2. **Check List Settings delete text**: the canvas "permanently delete" is used; the row is flagged To Delete and the sync flow then deletes it.
3. **Additions without a decision**:
   - Costs: the sticky Actions column; Add Period stops at 10; the comment icon is disabled without rights; Edit / Delete are disabled on rows without a sub-account.
   - Milestones: blank FID shows "-"; Edit is disabled for non-admins.
   - Contracts: the Add button is focusable at its limit.
   - Gates: the extra Save checks; the optimistic toggles; inactive tasks are hidden.

**Verification (21 Nov 2026, merge commit 4f7791b):** `npm run verify`: `check:power` 96 registered, typecheck, lint, control-label (0 missing) and canvas-identity (C1-C5 all 0) gates passed; tests 6,961 passed, 15 skipped, 3 todo, 2 failed (UT-GEN-930, UT-GEN-931 in Generators, untouched by this branch; they fail only under full-suite load and passed alone, 32 of 32, as recorded for D148); build passed. **Not run:** the E2E parity suite (skipped by the user, 21 Nov 2026), DEV and a browser check (icon colours, panel spacing, native drag in the host iframe, Firefox).

## D154 — Check List Settings: the country / technology tabs sort A → Z by name (21 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `application-settings-bugs`, **uncommitted, NOT product-approved, not run on DEV**. The user (21 Nov 2026, with a screenshot of the code app): "why again like this not alphabetical".

### 1. The two sources disagree

- The extracted canvas YAML (solution 1.21.709, `Admin Project Default Checklists Screen.pa.yaml` L231-236) sorts the strip by Order: `Sort('Checklist Country And Technologies', Order, SortOrder.Ascending)`. In VSBCloud_Dev that reads Germany Wind, Germany PV, Poland PV, …, which is what the code app showed.
- The **live** canvas app in the same environment lists the tabs alphabetically — Croatia PV, Croatia Wind, Finland PV, … Spain Wind — and opens on Croatia PV (the user's canvas screenshot of 20 Nov 2026; the E2E parity run of 29 Oct 2026 logged the same as O5 and left it unchanged). The live app was changed after the extract.

### 2. Decision

The live app wins (the user, 21 Nov 2026): `sortTabs` orders by name A → Z, case-insensitive, with the Order key as the tie-break. The default tab is the left-most, which is now also the canvas `OnVisible` default (`First(SortByColumns(…, "vsb_name"))`, L23-28), so the D18 f mismatch (strip by Order, default by name) no longer arises. The Order-sorted strip stays as the twin `sortTabsByOrderCanvasParity` (D18 e's numeric-aware sort).

**Tests:** UT-ADCHK-013 (A → Z, case, tie-break), 014 / 015 (the twin), 017, UT-ADCHK-901 (the strip and the default tab). The fixture tab "DE PV" was renamed "DK PV" so the fixtures' default tab (DE Wind, whose tasks they hold) stays first under the new sort.

**Open:** the extracted YAML should be refreshed from the live app (the migration's canvas-identity gate and the parity harness still read 1.21.709).

## D155 — Revenues and Milestones: one price-curve rule, the COD year's row first, else the nearest year (23 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `RounakDev1`, **uncommitted, NOT product-approved by a recorded sign-off (the user asked for the change on 23 Nov 2026), not run on DEV or QA**. Type: BUG against the user's expectation, a DIVERGENCE from the live canvas. It **reverses the answer of 17 Nov 2026** (canvas parity: question D6 of `gap-analysis/pm-revenues.md`, `priceForYearCanvasParity`).

### 1. Report

QA, code app, Revenues, Add Revenue Contract, project "Test - Marsel": Germany, Wind, COD 29 Jan 2034 (read from VSBCloud_QA, read-only). Label FiT opened with Bidding Price 52.00, Tariff / Price p50 and p90 52.00. The Fabric price curve of Germany has a `price / 2034` row with wind 60 (rows 2025 to 2035, wind 52 for 2025 and 2026, else 60; PV 47). Expected 60.00.

### 2. Root cause

1. `applyRevenueEngine` seeded with `priceForYearCanvasParity(…, exactRegion)`. `priceExactRegion` is `null` outside Italy, which switches the exact-year branch off (the canvas 1.21.753 added `country = locAreaWithRegion` to the lookup, BLANK outside Italy: SOURCE DEFECT 1.21.753-1). So the row of the COD year was never read for Germany.
2. The fallback compares the COD YEAR with the PRICE columns (SOURCE DEFECT 1, the same comparison as the canvas L6018-6377). 2034 is greater than every price, so it returns `Last(prices)`, the last row of the table.
3. Fabric returns the rows unsorted (`listRevenueAssumptions` has no order). In the QA table the last rows are 2026 and 2025, so "last" was the 2025 row: 52. The unit-test fixtures were in ascending year order, where "last" is the highest year, so the order dependence did not show.

### 3. The rule (`domain/priceCurve.ts`, `priceForYearOnCurve`; one definition for both screens)

1. The curve's row for the COD year, if there is one.
2. Otherwise the row whose YEAR is nearest. This covers both ends: before the first year the first year's price, after the last year the last year's price, inside a gap the closer side.
3. Two years equally near: the higher price (the canvas's own secondary sort, `"pv"/"wind", SortOrder.Descending`).

It never reads an array position, so it does not depend on the order Fabric returns. A row with no usable price is not chosen as the nearest row; an exact row with a blank price answers blank. A year listed twice (a data error) uses the first row, as the canvas `LookUp`.

### 4. What changed

- `domain/priceCurve.ts` (new) and its test. `features/pm/revenues/rules.ts`: `priceForYear` is built on it; `seedPrice(…, mode)`; `p90Price` takes the mode; `applyRevenueEngine` takes `priceLookup` (default `REVENUE_PRICE.lookup`). `features/pm/milestones/rules.ts`: `pickPrice` is built on the same function (before, an exact tie went to the EARLIER year there and to the higher price in Revenues; now both take the higher price).
- Switch `REVENUE_PRICE.lookup` in `data/revenuesFlags.ts`: `"yearCurve"` (default) or `"canvasParity"` (the 17 Nov behaviour, kept reachable as the rollback, CONVENTIONS rule 8).
- Not changed: an existing contract keeps its saved price (only a new contract and the reset-to-standard seed read the curve); the Italian zone pools; the German FiT block (Bidding Price × correction factor = Tariff); the PPA rule (no standard, blank price).

### 5. DIVERGENCES

- From the live canvas: a German (or any non-Italian) project now opens with the COD year's curve row where the canvas shows the last row of the table. The user's expectation, 23 Nov 2026 ("it should be 60 when confirmed for 2034"). The canvas itself is unchanged; whoever fixes `country = locAreaWithRegion` there makes both agree.
- Milestones: the default revenue's price in an exact tie between two years (see §4).

### 6. Tests

UT-PRICECURVE-001…011 (exact year on the QA curve in Fabric's order, PV, both ends, gap, tie, all 120 orderings of five years, blank prices, no year, duplicates); UT-REV-076 (the Add panel seeds the COD year, the parity mode is the old seed), UT-REV-077 (the QA case: Bidding Price, Tariff p50 and p90 60.00, the rollback mode 52.00, PV 47.00), UT-REV-078 (a COD after the curve takes the last YEAR). UT-REV-075 (the canvas parity function) is unchanged. Mutation-checked: with the mode set to `canvasParity`, UT-REV-076, 077 and 078 fail.

### 7. Needs a live check

Open Add Revenue Contract on the QA project with FiT (expect 60.00 / 60.00 / 60.00, correction factor 1.000) and, after the deploy, on a project whose COD year has no row (the nearest year's price). Italy: one price zone per project, unchanged.
## D156 — Cluster Check List: the reference reads are kept and shared, not repeated (23 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `RounakDev1`, **uncommitted, NOT product-approved, not run on DEV or QA, nothing timed**. Request: "check on the performance optimization which can improve the performance in the Cluster Checklist screen without compromising any business logic", then "proceed for the fixes" (the safe set A1 to A4 of the analysis; the options that need a decision or a DEV probe are NOT built).

### 1. Finding

D150 left the usual visit at 4 modelled rounds: project, states and trackings; then the gates and the rows; then the gates' Entra lookups (the loader waits for them); then the approval settings and their own Entra lookups (the row actions that depend on the approval mode wait for them). Four of the screen's reads are REFERENCE data that no write of this screen changes (the project states, the gate settings, the approval settings, the Portfolio Managers' mails), and they were kept for 30 seconds, per project, and refetched on every window focus:
- `PEOPLE_FRESH_MS = 30 s` (`data/checklistPeople.ts`): every visit older than 30 s asked Entra again, twice (gates, approvals).
- the gate key carried the project id (`hooks.ts`), so the next project of the same country and technology read the gates and their mails again; the project states had a per-project key and 30 s, although Revenues, Milestones and Project Overview share one 30-minute cache (already prefetched at start-up).
- `refetchOnWindowFocus: true` with a 30 s `staleTime` (`app/Providers.tsx`) re-ran that whole chain on every return to the tab.

### 2. Changed (four switches in `data/checklistPerfFlags.ts`; `CHECKLIST_PERF_ALL_OFF` is D150's behaviour exactly)

1. `longPeopleCache`: an Entra answer is reused for 30 minutes (`PEOPLE_FRESH_LONG_MS`). A failed lookup is still dropped at once; the command bar's Refresh still clears the cache.
2. `scopedGates`: the gate settings are cached by country and technology (`qk.checklistGates`), which is all `listChecklistGates` reads.
3. `sharedStates`: the project states use the shared key `qk.generalDataProjectStates` with the 30-minute stale time; a `select` guarantees `clusterDescription` is `null`, never `undefined`, whichever screen filled the cache.
4. `quietFocus`: the project states, the gates and the approval settings are not refetched on window focus. The project, the trackings and the rows still are (what a second user changes).

The full Refresh invalidates the two keys that no longer sit under the project's key (`generalDataProjectStates`, `checklistGatesAll`), so it still refreshes everything. No read, filter, `$select`, write, write order, payload, text or flow call changed; every visit still reads the gates, the states and the settings when its query is stale (30 s) or missing.

### 3. DIVERGENCES (timing and freshness only; proposed, not approved)

- A Portfolio Manager's mail changed in Entra is picked up at the next Refresh or after 30 minutes (the canvas read it at every `OnVisible`). The mail feeds a tooltip and the Request Approval payload; if it is wrong, Refresh fixes it.
- The project states are up to 30 minutes old (the canvas reads them once per session, App.OnStart: no staler).
- The gate settings and approval settings of a visit are fresh within 30 s of a read, as before; they are no longer re-read when the window regains focus. An admin change is seen at the next visit after 30 s, or at Refresh.

### 4. Expected effect (MODELLED from the dependency chain, NOT measured)

On a repeat visit the two Entra rounds disappear (4 modelled rounds become 3, and the loader ends one round earlier); the next project of the same country and technology reads no gates, no mails and no states; returning to the tab no longer starts the gate, approval and Entra chain. A cold first visit is unchanged. The size of the Entra cost has never been measured; the gain is whatever that lookup costs on DEV.

### 5. Tests

`UT-CHKREF-001…009` (`checklistReference.perf.test.tsx`: a second project of the same country and technology reads states and gates once, another country or technology reads its own gates; ALL_OFF reads per project; foreign cache rows get `clusterDescription` null and are not re-read; on focus only the trackings refetch, and all of them with the switch off; the full Refresh invalidates the shared keys and re-reads them, a history Refresh and ALL_OFF do not), `UT-CHKPERF-015, 016` (`checklist.people.perf.test.ts`: reused for 31 s and 29 min, asked again at 31 min; a failed lookup is dropped; Refresh clears). **Existing test changed:** `UT-CHKPERF-014` pinned the 30 s lifetime; it now runs with `longPeopleCache: false`. Mutation-checked: with the four switches off by default, UT-CHKPERF-015 and UT-CHKREF-001, 004, 005, 007 fail.

### 6. Not built (each needs a decision or a DEV probe)

Entra off the critical path (Request Approval must still wait for the mail), a start-up prefetch of the Check List, the approval settings read beside the rows (an OData filter on the template's scope, to be probed), the PATCH's returned row instead of the reload and a conditional PATCH instead of the guard read (probe), `CHECKLIST_BULK.materialise` (measure first: a bulk request was 1.2 to 1.9 s through the host, ordinary writes 0.25 to 0.5 s), the Move's pre-flighted guards (changes a pinned write order), an optimistic Complete.

### 7. Needs a live check

A repeat visit and a visit to a second project on DEV with the `[VSB]` console lines: the second read of the gates and of `aadusers` should be absent inside 30 minutes; Refresh should read them again; a tab switch should not.
## D157 — Code review (ponytail audit): a failed delete is not "deleted", a read that hit the cap fails, the InfoCenter link is checked, a steadier test gate (23 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `RounakDev1`, **uncommitted, NOT product-approved, not run on DEV or QA**. Request: "perform additional skills required to perform code review and identify the anti-patterns", then "classify these into critical and proceed for the fixes with immediate effect". The audit is a 12-finding report; this entry records the fixes made now and what was deliberately left.

### 1. Classification of the 12 findings

| Class | # | Finding | Action |
|---|---|---|---|
| CRITICAL | 1 | A failed delete is shown as "deleted" (`unwrapDelete` accepted any "does not exist" text) | **fixed (§2.1)** |
| HIGH | 2 | `fetchAll` returned a short list as a success at the 50-page cap (25,000 rows) | **fixed (§2.2)** |
| HIGH | 3 | A first-visit Check List copy that stops part-way is never completed (count above zero) | NOT done: a DIVERGENCE from the canvas (copy only the missing templates), needs product approval |
| HIGH | 4 | The owning-business-unit bind is written in about 8 places; only one validates the id; a blank id drops it silently | NOT done: replacing the copies breaks tests that use non-GUID business-unit ids, and "refuse a create without a business unit" is a product decision |
| MEDIUM | 5 | One table cached under four keys with four copies of `useProjectStates` | **fixed (D159 §2)** |
| MEDIUM | 6 | The test gate fails under load (UT-GEN-930 and 931, worker-start timeouts) | **fixed in part (§2.3)** |
| MEDIUM | 7 | `generators/rules.ts`, 5,307 lines of unrelated jobs | **fixed (D159 §3)** |
| LOW | 8 | Every tab return refetches everything stale | **fixed in part (D159 §4)** |
| LOW | 9 | `@microsoft/power-apps` 1.3.1, 1.6.0 is available | **evaluated, not upgraded: no `If-Match` in 1.6.0 (D159 §5)** |
| LOW | 10 | Four copies of the date helpers | **fixed in part (D159 §6)** |
| LOW | 11 | Small dead weight (`rulemap.report.ts`, `read-pcf-port.mjs`, the unused BoP data source) | **mostly wrong, nothing deleted (D159 §7)** |
| LOW | 12 | The InfoCenter link was opened without a scheme check | **fixed (§2.4)** |

### 2. Fixed now

1. **`unwrapDelete` (CRITICAL).** "Gone" is now only HTTP 404 or the code `0x80040217`, read exactly as `unwrapDeleteStrict` reads it (`unwrapDelete` calls it). Before, the free text "does not exist" anywhere in the error also counted, so a 400 naming ANOTHER missing object (a cascade, a plug-in, a related row) was reported as "deleted" while the row stayed, on every delete that is not a hardened Generators delete (`executePlan.ts`, the only caller). A real `Error` carrying `0x80040217` in its message is now also recognised (before it stringified to `{}`). DIVERGENCE (a safety fix; the canvas shows the error). Tests: UT-ERR-DELETE-002, 003; **UT-PLAN-913 changed**: its last line pinned the lenient behaviour (`not.toThrow()`), it now expects a `DataError`.
2. **`fetchAll` (HIGH).** Reaching the DEFAULT cap (50 pages of 500) with more rows on the server now throws a `DataError` ("more than N rows match … incomplete") instead of returning the first 25,000 as a success; the `[VSB] ERROR` trace line stays. A caller that names its own `maxPages` (the three search boxes: `adminGatesApprovals`, `projects`, `project`) still gets the slice it asked for. Tests: UT-FETCHALL-001…005 (`client.fetchAll.test.ts`; `fetchAll` had no test before).
3. **The test gate (MEDIUM).** `src/test/setup.ts` raises Testing Library's wait (`findBy*`, `waitFor`) from 1 s to 5 s (`asyncUtilTimeout`). UT-GEN-930 and 931 wait 1 s for the lazy Generators panel and failed only in a full run on a busy machine, which taught people to rerun a red gate. A failing test still fails, a passing one returns as soon as its condition holds; the 30 s per-test limit is unchanged. Not done: capping the workers in `vite.config.ts`.
4. **InfoCenter link (LOW).** `isOpenableUrl` moved to `domain/url.ts` (re-exported from `project-main/rules.ts`, so no import changed); the header opens `infoCenterUrl` only when it is http(s). Tests: UT-URL-001, 002, UT-HEADER-017.

### 3. Needs a live check
A delete of a row that another user already removed (it must still read as deleted), and one that Dataverse refuses (it must show the error). A Project Overview or Check List load on a project with very many rows must not hit the new `DataError`.
## D158 — Code review findings #3 and #4: finish an interrupted checklist copy, and no project-scoped create without its owning business unit (23 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `RounakDev1`, **uncommitted, NOT product-approved by a recorded sign-off (the user asked for both on 23 Nov 2026: "Fix #3 & #4"), not run on DEV or QA**. Both are DIVERGENCES from the canvas. They are the two HIGH findings D157 left open.

### 1. #3 — a copy that stopped part-way is never finished (`completeCopy`)

**Problem.** The canvas copies the cluster's templates only when the project has NO checklist row for the cluster (`shouldMaterialiseChecklist`, rule 11). The copy is a group of single creates (16 wide since D150). When one of them fails or is throttled, the cluster keeps a few tasks, and every later visit sees "rows exist" and never copies the rest.

**Change** (`data/checklistPerfFlags.ts` `completeCopy`, default ON; OFF is the canvas rule).
- `features/pm/checklist/rules.ts`: `copyProbeRowTouched`, `templatesMissingFromCluster` (pure) and `planPrepareCluster({ completeWith })`.
- `data/checklist.ts`: `listClusterCopyProbe`, a read of the cluster's rows of ANY status reduced to template key, task state, comment and approval state.
- `hooks.ts` `prepareCluster`: when the cluster has rows, is not Completed and the rows on screen show no work, it reads the probe; when no row was worked on it reads the templates (the 30 s cached read) and copies only the templates that have no row. Best effort: any failure is traced and means "copy nothing", exactly as before.

**Boundary (why it cannot reach work in progress).** Nothing is copied when ANY row of the cluster has a task state, a comment or an approval state, or when the cluster is Completed. So a template an admin adds later never lands in a project's work in progress (a new gate-relevant task could block its move). It does land in a cluster nobody has touched yet. **Known limit:** a half-copied cluster whose tasks were already worked on is not completed automatically.

**Cost.** No extra request for the usual worked-on cluster (the rows already on screen show work). A visit to an untouched cluster that has rows reads the probe (one small request) and the cached templates.

### 2. #4 — the owning-business-unit bind (`OWNER_BIND_GUARD`)

**Problem.** The rule-4 bind was written by about eight pieces of code, each returning `{}` for a blank business unit, with nothing central checking it: one forgotten `$select` or a drifted key made every create silently lose it (the rows become invisible to colleagues in other business units).

**Change.**
- `data/ownerBindGuard.ts` (new) and one call in `executePlan`: a plan with a `create` (or a bulk create row) that binds the row to a project (`<lookup>@odata.bind: /vsb_projects(…)`) and has no lower-case `owningbusinessunit@odata.bind` is REFUSED BEFORE ANYTHING IS SENT (`PlanRefusedError`, "Nothing was saved: “…” would create a row without an owning business unit …"). Admin tables and the project itself never bind a project and are untouched. Switch `OWNER_BIND_GUARD.refuseCreateWithoutOwner` (the Generators screen F6 and the bulk backend already refused; this makes every screen do the same).
- The three private copies of `ownerBind` (Finance, Production, Revenues) are replaced by the shared `owningBusinessUnitBind` of `data/odata.ts`, which also checks that the id is a GUID. **Not merged:** the Checklist's exported `ownerBind` (nine uses, builds its bind inline) and the data-layer writers (`addCostSheet`, `capexWrites`, `contracts`, `periodWrites`): the guard now checks what they write.

**Evidence.** With only the guard in place the whole suite (7,031 tests) had ONE failure: UT-FINPERF-126, which pinned the old behaviour (a project with no business unit saved its tranche without the bind). No other plan builder omits the bind when the project has a business unit.

### 3. DIVERGENCES and risks

- A project whose row carries no owning business unit can no longer create rows on any project-scoped table; the save is refused with a message. Before, the rows were saved and hidden from colleagues. If a screen's project read ever omits `_owningbusinessunit_value`, its creates are refused (loud) instead of losing the bind (silent): check this on DEV (§5).
- The shared bind validates the id (a non-GUID throws before any write). **33 test fixtures** used the fake ids `bu-1` and `bu-fr`; they were changed to GUIDs (14 test files in Finance, Production and Revenues, and the 54 occurrences in the Production golden-master snapshot `productionPlans.baseline.test.ts.snap`, which changes only by that id).
- #3 adds an extra copy of tasks into untouched clusters that were missing templates (also templates added by an admin after the first copy).

### 4. Tests

`UT-OWNER-001…009` (`ownerBindGuard.test.ts`: which creates the guard looks at, the key, single and bulk creates, the refusal with nothing sent, the switch off); `UT-CHKCOPY-001…009` (`checklistCopy.complete.test.ts`: touched rows, missing templates, the plan); `UT-CHKCOPY-010…018` (`hooks.completeCopy.test.tsx`: the real hook: exactly the 3 missing of 10, a worked-on row, work visible on screen, a Completed cluster, a complete cluster, an empty cluster, a failed probe, the switch off, a second visit). **Existing tests changed:** UT-FINPERF-126 (now expects the refusal, with the old assertions kept behind the switch), and the fixtures above. Mutation-checked: with either switch off by default UT-OWNER-006 and 008 and UT-CHKCOPY-010 fail.

### 5. Needs a live check

On DEV: save a new row on each project-scoped screen (Revenues, Production, Finance, Generators, Check List, Land Lease, OPEX, Contracts) and confirm none is refused; visit a half-copied cluster (delete two of its tasks in a test project) and confirm the two come back; confirm a worked-on cluster is left alone.
## D159 — Code review findings #5, #7, #8, #9, #10, #11: one Project States cache entry, the Generators rules split by job, fewer tab-return refetches, one date helper, and two findings that were wrong (23 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** working tree of `RounakDev1`, **uncommitted, NOT product-approved, not run on DEV or QA**. Request: "Proceed with the fixes #5, #7 and so on". These are the findings D157 left open. Pure refactors except where marked.

### 1. What was done

| # | Finding | Result |
|---|---|---|
| 5 | One table cached under four keys, four copies of `useProjectStates` | **fixed (§2)** |
| 7 | `generators/rules.ts`, one file for unrelated jobs | **fixed (§3)** |
| 8 | Every tab return refetches everything stale | **fixed in part (§4)**: the one reference read that was still affected |
| 9 | `@microsoft/power-apps` 1.3.1 vs 1.6.0 | **evaluated, NOT upgraded (§5)** |
| 10 | Four copies of the date helpers | **fixed in part (§6)**: the copies that behave the same; the ones that differ are kept and recorded |
| 11 | Small dead weight | **mostly wrong, nothing deleted (§7)** |

### 2. #5 — one `Project States` read, one key, one freshness

**Before.** Seven screens read the ten rows through four functions under four keys (`generalDataProjectStates`, `["projectStates"]`, `["capex-project-states"]`, `adminGateStates`, plus `financeReference("projectStates")`), so Project Overview then General Data read the table twice and each key went stale on its own clock (Admin: never).

**After.** `listProjectStates` (`data/generalData.ts`) is the one read. It selects two more columns (`statecode`, `_owningbusinessunit_value`) and returns `active`, `orderRaw` and `businessUnitId` beside the fields it always had. The key is `qk.generalDataProjectStates`, fresh for 30 minutes (`data/projectStates.ts`, `projectStatesQueryOptions`). Each screen takes its own view with `select`, so what it shows is what it showed:
- Project Overview and its boot prefetch: `overviewStates` = active states, `Order` as stored (null stays null).
- Capex / Cost screens: `costStates` = active states, a missing `Order` read as 0.
- Admin gate screen: `adminStates` = every state, the raw `Order`, the business unit copied onto saved templates.
- General Data, Check List, Revenues, Milestones, Finance: the list as before (Finance now uses the shared options instead of its own key).

Removed: `projects.listProjectStates`, `adminGatesApprovals.listProjectStates` and `STATE_SELECT`, the keys `adminGateStates` and `financeReference("projectStates")`, and the key `["capex-project-states"]`.

**Behaviour changes (all small).** (a) The Admin gate screen's states are no longer kept for the whole session (`staleTime: Infinity`): 30 minutes like the others. (b) Overview and Cost states used to be ordered by the server; they are ordered in the browser, a missing `Order` read as 0, ties in read order. (c) General Data, Check List, Revenues and Milestones select two more columns of a ten-row table. **Not merged:** `costBook.loadProjectStates` (read inside every contract load) and `adminGatesApprovals.listGateStates` (the Check List settings screen) still read the table themselves; they are not hooks and have their own shapes.

### 3. #7 — `generators/rules.ts` split by job

`rules.ts` (5,730 lines) is now a barrel of 7 `export *` lines, so no importer changed (every importer, in the screen, its hooks, the data layer and the tests, is unchanged). The code moved unchanged, section by section, by a script that checked the import graph is acyclic: `rulesCore.ts` (columns, types, catalogue, pricing, turbines, command bar, guards, validation, save gates, permissions: 2,590 lines), `captions.ts` (441), `display.ts` (417), `plans.ts` (733), `rollback.ts` (599), `panelPlans.ts` (615), `replacePlans.ts` (388). Twenty-one helpers that two or more of the new files share are now exported (`ins`, `upd`, `del`, `ref`, `owner`, `group`, `wave`, `bulkOn`, `perfOn`, `guardedIf`, `uniqueRows`, `sumCapacity` and nine more), so they are visible through the barrel too. The source-scan test UT-GENPERF-027 (`reload.test.ts`) read `rules.ts` as text; it now reads the seven files and asserts it found entity sets, so it cannot pass on an empty file.

### 4. #8 — tab-return refetch

The global default is a 30 s stale time and a refetch on window focus. A reference read with a 30-minute stale time never refetches on focus, and most already had one. One did not: the standard-assumption catalogue of the CAPEX screens (`["capex-standard-assumptions", …]`) now has `staleTime` 30 minutes and `refetchOnWindowFocus: false`. **Left as it is on purpose:** the project's own rows (Contracts, payment targets, DevCo links: `staleTime: 0`, "re-read on every visit", CONTR-010) and every other project-scoped read keep refetching on focus: that is what shows a second user's change (the comment in `Providers.tsx`).

### 5. #9 — SDK 1.6.0, evaluated

The 1.6.0 package was unpacked and compared with 1.3.1 file by file. The data layer adds: `partitionId` on update, delete and file calls (elastic tables), `nextLink` on `retrieveMultipleRecords` (with a check that it targets the same table), and `retrieveSavedQueryAsync`. **There is no `If-Match` / ETag handling in either version**, so upgrading does NOT close the update race (`data/client.ts` still needs its existence read). Not upgraded: the paging code changed underneath `fetchAll` and the benefit the audit hoped for is not there. Revisit when a release notes optimistic concurrency.

### 6. #10 — date helpers

`opexRules.addMonths` is now the shared `domain/dates.addMonths` (it was a byte-for-byte copy); `landLeaseRules.addMonths` and `periodWrites.addMonths` keep their text-in text-out signature but clamp through the shared function (`dateOnly` of `data/odata.ts` for the text). The three identical `ymd` helpers of `data/planning.ts`, `production.ts` and `team.ts` are `dateOnlyOf` in `data/odata.ts`. **Not merged, and why:** the `toDate` copies differ (`domain/dates` reads a date-only text as UTC midnight, `opexRules` / `landLeaseRules` as local noon, `contracts.ts` as local midnight, `landLeaseRules` also cuts a full timestamp to ten characters). Making them one would change which instant a Date holds and therefore comparisons at day boundaries; the audit's own case (a day early) needs a browser west of UTC, and no user is. `monthsOf` (four one-line copies with different inputs) and `opexRules.ymd` (a different format) stay.

### 7. #11 — dead weight, corrected

- `e2e/screens/land-lease/rulemap.report.ts` is **not dead**: the parity harness loads `e2e/screens/<screen>/*.report.ts` by name (coverage map G3, D80). knip lists it because nothing imports it.
- `scripts/read-pcf-port.mjs` is **not dead**: it is the documented way the vendored CAPEX grid renderer was produced (`PCF-RENDERER-PORT.md` and four other docs); it needs PCF clones that are in a sibling workspace.
- The registered `Assumptions BoP Contracts` Fabric SQL source (D54) is unused by code (Contracts reads the Dataverse copy, a recorded DIVERGENCE in `data/contracts.ts`). **Not removed:** removing it changes the deployed app's connection references, needs `pac code delete-data-source` (which has dropped other registrations before, CONVENTIONS rule 9), a `check:power` count change (96 to 95) and a DEV push. A product / platform decision; it is a tidy-up, not a defect.

### 8. Tests

`UT-PSTATES-001…007` (`data/projectStates.test.tsx`: the one read and its columns, the three views, the key and freshness, the four hooks sharing one request, a later screen reading nothing); `UT-DATESHARED-001…003`; `UT-STDASSUME-QUERY-001`. **Changed:** `UT-BOOT-020` (the Status filter's states are the shared read), the Admin gate screen tests (they mock the shared read through `asSharedStates`), `UT-GENPERF-027` (§3). **Removed:** `UT-ADGATE-001` (the Admin screen's own read; its checks moved to UT-PSTATES-001, 004). The 39 Generators test files (723 tests) pass unchanged against the barrel.

### 9. Needs a live check

On DEV with the `[VSB]` console lines: open Project Overview, then General Data, then a Cost screen, then the Admin gate screen: `list project states` appears once. The Overview Status filter lists the same states as before (inactive ones absent). The Admin gate screen still lists all states. A Generators save, a Delete and a Replace still work (the code moved, it did not change).

## D160 — Business logic and computation optimization programme (23 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** branch `optimization/stage3` (from `origin/RounakDev1` at `b976a96`), **uncommitted, NOT product-approved, not run on DEV**. Request: "Proceed with fixing these"
(the findings register `ProjectDocs/app-docs/optimization/02_Optimization_Findings_Register.md`, 34 entries OPT-01…34 and 9 held decisions DEC-1…9). Plan: `04_Execution_Roadmap.md`;
tracker: `05_Implementation_Tracker.md`; measurements: `06_Performance_Comparison.md`. This record grows one section per batch.

### 1. B2 — the Cost read path (OPT-04, 05, 06, 07b, 07c, 07d, 08, 12, 25 key, 26, S1-07)

Reads were reduced without changing any row, order, total or validation. Wave counts (UT-COSTWAVE-OPT-*, the old numbers recorded on the unmodified tree first):

| Action | Before | After |
|---|---|---|
| OPEX visit (a project with devices) | 4 waves, 10 requests | 2 waves, 4 requests |
| CAPEX tab load, cold | 4 waves, 5 requests | 3 waves, 5 requests |
| CAPEX tab load, chart warm | 4 waves | 2 waves |
| CAPEX Summary tab, chart-of-accounts requests | 3 | 1 |
| Contracts screen, DevCo contracts reads | 2 | 1 |

`loadCostBook(project, category?, { scope?, loadStates? })`: the default scope `"all"` keeps the old behaviour and the `CostBook` shape; `"opex"` returns only the OPEX periods (`accounts`, `lines` and the Land Lease group empty). The only caller of
`useCostBook(undefined)` is `OpexScreen`, which reads only `book.periods` filtered by mode; Land Lease reads through `useLeaseBook`. The OPEX-scoped book has the key `["cost-book", p, "none", "opex"]`, so every existing `["cost-book", p, "none"]` invalidation still reaches it by prefix.

### 2. DIVERGENCE: two short freshness windows (reversible)

`DIVERGENCE:` a shared read is reused for a short time, where the canvas (and the previous build) read the table again each time.
- The **CAPEX chart of accounts** (`data/capexChart.ts`) is shared for 30 s and **dropped by any CAPEX-account write in the same session** (`invalidateCapexChart()` from `invalidateAfterCapexAccountsWrite` and from the admin save's `finally`). Another user's chart edit shows within 30 s. Switch: `CAPEX_CHART_MEMO_MS = 0` (coalescing only).
- The **currency table** (`data/currencies.ts`) is shared for 5 min. Switch: `CURRENCIES_MEMO_MS = 0`.
- Neither changes a business result. The save-time currency lookup in `periodWrites.ts` (ACTIVE only) is untouched.
- Cost-side chart reads now arrive ordered by `vsb_number` from the server (the shared read uses Contracts' `orderBy`); every loader sorts by `(order, number)` itself, so only exact ties could differ.

### 3. Two deviations from the plan, both toward safety

- The plan said a panel save would stop reloading comments. A payment-date comment points at its month's cost row (`vsb_CapexCost`), so a save that **clears a month** still reloads the comments (`save-deleted`); only a save that deletes no row skips them.
- A project with **no OPEX rows** now sends two extra reads in parallel with the rows (OPEX sub-accounts, currencies), because they start at t = 0. Their failures are swallowed unless a row needs them, as before.

### 4. Needs a live check on DEV

1. Edit an account in Application Settings, then open a CAPEX tab, Contracts and Add Cost from Table in the same session: all show the edit at once.
2. OPEX: O&M and Other OPEX cards, rows and currency names unchanged; Add Standard Contract on O&M refreshes the device cards; the Area dropdown on an Italian project is unchanged; Other OPEX sends no device-type request.
3. CAPEX: toggle Paid and confirm in the console that only the book reloads; clear a month that has a payment-date comment and confirm the comment dot; edit and resolve a comment with no book reload.
4. Contracts: save a contract (no payment-target refetch); payment targets are still right after a delete.
5. Large project: the 5,000-row page on cost rows (a host that caps lower only changes the number of requests).

### 5. Tests

New: `data/costReadPath.waves.test.ts`, `data/costReadOptions.test.ts`, `data/sharedRead.test.ts`, `features/cost/periods/inflationAreas.test.ts`, `features/cost/costing/capexInvalidation.test.ts`, `useCostBook.invalidation.test.tsx`, `useCostBook.reads.test.tsx`, `features/cost/contracts/hooks.reads.test.tsx`,
`features/admin/admin-capex-accounts/hooks.chart.test.tsx`, and the harness `test/waveClient.ts` (UT-WAVE-001…005). Changed deliberately, none loosened: `costBook.test`, `landLease.test`, `periodWrites.test` (shared memos reset, labels moved to the shared read labels), `OpexScreen.test`, `hooks.save.test` (UT-CONTR-170/171: 3 → 2 invalidations), `useCostBook.everyVisit.test`.

### 6. B3 — the Cost write path (OPT-10, OPT-11, OPT-34)

Combined verify with B2, B5, B6 and B7: 390 files, 7,310 tests, build green. Wave counts from the fake writer (the OLD numbers recorded first on the unmodified executor):

| Action | Before | After |
|---|---|---|
| Land Lease 40-WTG Period-1 save | 44 sequential waves | 9 (header 1, 40 re-writes 8 wide = 5, period 1, 2 followers) |
| Land Lease contract delete, 40 allocations | 44 | 7 (40 allocation deletes 16 wide = 3, 3 periods one by one, cost 1) |
| Land Lease standard import (1 header, 40 allocations, 3 periods) | 44 | 9 (header 1, allocations 5, periods 3) |
| OPEX head save, 6 children | 9 waves, 11 requests | 4 waves (3 waves, 8 requests with the catalogue and a warm currency read) |
| OPEX child edit with 4 followers | 8 waves | 3 |
| OPEX head delete, 6 children | 8 | 3 |
| OPEX standard import, head + 5 rows | 9 | 5 |

`data/landLease.ts` runs the plan in tiers behind `LEASE_WRITE_PARALLEL = true` (the old loop is kept as the exported oracle `applyLeaseWritesSequentially`). **Tier rule (corrected after the independent review, see §12):** a write joins the current tier only if the tier and the write are both on the ALLOCATION entity set (`LEASE_ENTITY_SET.allocation`), have the SAME op (create, update and delete each get their own tier, in plan order), target a different row, and do not depend on a create already in the tier. Every header, period or other write is sent alone in plan order, as the old loop did, so the selected-period update is a barrier before the D118 follower updates. `leaseWriteTiers` (pure, `landLeaseRules.ts`) and `mapLimitFirstFailure` (`concurrency.ts`). Proof: a 400-seed old-vs-new test (same rows, payloads, created ids, bindings), 400 seeds with shuffled completion order (every ordering constraint holds), a failure injected at every index of 60 random plans and 2 to 4 failures at once over 400 plans: every write the new executor started was also started by the old loop, or is a same-tier, same-op sibling of the failed write (UT-LLWRITE-038…042). Named tests pin the two scenarios the review found: a refused selected-period update sends NO follower update (UT-LLWRITE-041) and a refused allocation create sends NO allocation delete or update (UT-LLWRITE-042); removing the allocation-only and same-op conditions makes UT-LLWRITE-040…042 fail (mutation check).
OPEX: `PeriodWriteContext.opexCatalog` is filled from the cached catalogue queries; the save-time currency lookup uses the ACTIVE view of the shared currency read; no child query for a child period (the chain is a star); cascade, re-chain and child-delete PATCHes go through a bounded pool that still tries every item and reports the first failure by item order; the import creates the head, then the tail in a bounded pool (`OPEX_IMPORT_PARALLEL = true`).
OPT-34: about 450 lines of the unused Land Lease branch of `periodWrites.ts` removed (grep and call graph: no caller in `src`, `e2e` or `scripts`); the removed tests pinned only that code (UT-PWRITE-009…015, 019, 021, 026…029, 032, UT-BOOK-016…018, 066). The default `"all"` scope of `loadCostBook` and its Land Lease period loader stay for the sweep (public default, pinned by B2's tests).

**DIVERGENCE (Land Lease, partial failure):** on a failed allocation write, same-op, same-tier siblings that were already in flight may have landed, where the sequential loop would not have sent them (for example up to 7 other allocation re-writes, or up to 15 sibling allocation deletes of a contract delete, which were being deleted anyway). They are independent per-row re-writes, so the end state is a subset of what a full save writes. The thrown error is still the first failure in plan order and no later tier starts: a delete after a failed create, a follower update after a refused period update and any later-tier write cannot land. The real Save (independent-steps mode) still continues to the next step after a failed step, as before (FT-BR-LEASE-089). `useLeaseWrites.onError` still invalidates only on `LeaseStepsError`, so a partly failed delete or import can leave a stale screen. Switch: `LEASE_WRITE_PARALLEL = false`.
**DIVERGENCE (OPEX, created-on order):** the code app never reads OPEX `createdon` (the book has no such column and `OpexScreen` passes `deviceCosts: []`), but the canvas does in `startDateDefault` branch 3 ("last created row on the card"). Parallel tail creation changes the creation order of an imported chain. Decision needed while the canvas stays in use; `OPEX_IMPORT_PARALLEL = false` restores the order.
**DIVERGENCE (OPEX, freshness):** the save-time currency lookup can be up to 5 minutes old (`CURRENCIES_MEMO_MS`) and the catalogue ids up to 30 minutes (a currency or account deactivated inside the window could still be bound). The catalogue sorts by order then name, so two accounts with the same order tie-break by name (live data has distinct orders).
Skipped on purpose: passing the following-starts plan into `periodWrites` (a few microseconds on a chain of about 10 rows; would change the `save.mutateAsync` input type) and making the import execute the pure planner (not provably equal to the loop).

### 7. B6 — Generators and Check List (OPT-15, OPT-07a, OPT-24, OPT-30)

- WTG type delete 4 → 3 sequential reads, PV type delete 5 → 3 (`GENERATORS_PERF.deleteReadWaves`, default on; UT-GENWAVE-OPT-001…007). Same rows and plans.
- Generators project read: country name and ISO currency come from the shared countries list (`qk.adminCountries`, 30 min) started beside the project read; first load 2 requests in parallel (was 2 sequential), every save reload with a warm list 1 request (was 2). **DIVERGENCE:** a country name or ISO edit made outside this session shows up to 30 minutes late on Generators; the 30-minute window is the only bound (nothing in the app writes `vsb_countries`, confirmed by the independent review). Switch `GENERATORS_PERF.countryFromSharedList = false`.
- Check List: `readClusterTracking` and `readClusterTask` (top 1, 3 columns, fresh and uncached; the C6 fresh-read guard and `staleTaskRequestRefusal` are unchanged); the scope row id is remembered per country and technology for the people-cache window (`SCOPE_ID_MEMO`, only a found id is kept). **DIVERGENCE (timing only):** a scope row deleted and re-created inside the window is seen at the next Refresh or after 30 minutes.
- Skipped, need profiling with the owner: S4-07 (supplier join for inverter and substructure types: changes `PREFETCHED_READS` and the gating, catalogue size unknown) and S4-08 (warm the orderable catalogue; touches the D141 F3 hold-back).

### 8. B5a — PM reload scope, Team, Planning, small reads (OPT-13, 14, 16, 19, 07, 08a, 24)

Reload scope: Team invalidates the members key only (was project + members + 2 Entra lookups); Grid Operator its row only; Planning per job (permit → permits, acquisition → acquisition, planning save → row + project; `planningAll` stays as fallback); General Data's cluster-panel job is stale-only and `runSave` reloads once (was twice; on a failed cluster job the screen does a real reload). Each of Team, Grid Operator and Planning has a safety-net test: every table a real plan writes must refresh every query that reads it. No flow or plugin changes the project on these tables (hooks headers citing `04-flow-inventory`); the Planning save keeps the project key as a cheap one-row read. Not applied: `qk.project` stale-only for General Data (it can change name and state) and for Milestones (its save writes COD and FID dates, which the Cost screens read from the session project).
Team: `data/personCache.ts` (`PERSON_CACHE_MS` 30 min, 0 disables; `PERSON_LOOKUP_CONCURRENCY` 6; only successes remembered, in-flight shared, failures isolated per person); descriptions joined from the cached descriptions query; member search debounced 250 ms. Team of 20: 1 members read + 1 descriptions read + 20 lookups at once → 1 + 0 + 20 at 6 once, then a reload after a save is 1 read, 0 lookups.
Other: Planning row and acquisition statuses keyed on the project id (start with the project read); Milestones takes the business unit from the cached countries list (2 requests → 1), remembers the Fabric job-type id (`JOB_TYPE_MEMO_MS` 30 min) and reads one EUR row (D136 form); Production reads device types in one request per 40 types in `createdon asc` order, and `generateIfDue` reuses the roll-up's project (UT-PRODBASE-103 now 1 read); Finance total CAPEX read `maxPageSize: 5000`, two columns, no ACTIVE, and the active turbine count filters on the server.
**DIVERGENCE (freshness):** a Project Manager, Deputy or member's display name or mail changed in Entra can show up to 30 minutes old on Team (same trade as D156); a description renamed in Dataverse within 5 minutes; the Milestones job-type id 30 minutes; the Milestones business unit up to 30 minutes (falls back to the country row if the list read fails).
**Evidence for the owner (OPT-19, no code change):** `searchGermanMunicipalities` / `searchFrenchMunicipalities` call `fetchPage` with `top: 5000`; `fetchPage` (`client.ts:104-115`) makes one SDK call with `maxPageSize: 500` and `$top` together and never follows a skip token; the repo's own record (`client.ts:255-284`, UT-PAGE-014) says `$top` caps the result and removes the nextLink. A state with more than 500 municipalities (Bayern about 2,000) is therefore truncated unless Dataverse lets `$top=5000` override `maxpagesize=500`, which is not evidenced in the repo. **Check on DEV:** search Bayern with an empty term and count the options (about 2,000 = fine, 500 = truncated; fix with `fetchAll` or a raised `maxPageSize`). The municipality debounce itself stays a product decision (DEC-6).

### 9. B5b — PM project loader, boot prefetch, project-state stragglers (OPT-01, 03, 07d)

A Project Management route's session project is loaded from the project row alone (1 request, 1 round trip; was 4 requests, 2): the cluster-state name comes from `_vsb_clusterstate_value@OData.Community.Display.V1.FormattedValue` (the SDK sends `odata.include-annotations=*`, D119 F6; Generators, Check List and Milestones already read it), and if the row has a cluster state but the annotation is blank the old state lookup is the fallback, so the header never shows a wrong or empty state. `qk.projectPm(id)` is a child of `qk.project(id)`, so every PM-save prefix invalidation reaches both scopes. PM save session reload: 1 request (was 4). Header and approval state are identical to the full load for Draft, Approving, Approved, Rejected, Canceled and no state (UT-PROJLOAD-OPT-011). Consumer evidence: PM routes read only `projectName`, `clusterStateName` and `approvalState` (App.tsx), `project/projectNotFound/error/loading` (routes.tsx) and `projectName`/`projectId` (ReportProblemPanel); `isoCurrencyCode`, `countryName`, `areaStateProvince`, `clusterStateOrder`, `totalCapacity`, `startClusterNo` are Cost-only. Switch: `PM_ROW_ONLY_PROJECT_LOAD = false` restores the full load for every route.
Boot prefetch (OPT-03): a direct link to a Cost screen or to Milestones, Production, Check List, Team, Planning, Grid Operator, Revenues or Finance prefetches the session project (same keys, scope-aware) and the screen chunk; `routes.tsx` lazy-loads the same functions (`app/screenLoaders.ts`) so a chunk is not fetched twice; a failed prefetch leaves the gate's own read to retry (UT-BOOT-OPT-015).
OPT-07d: the cluster state in the full load and the Simulate gate's state order resolve from the shared Project States list through `data/projectStateLookup.ts` (uses `orderRaw`, never the null-to-0 `order`), with the old single-row read as fallback; differential tests on ordinary, tie, blank order next to 0, inactive, blank name, no name column and unknown id.
**DIVERGENCE (freshness):** the Cost session context's cluster-state name and order, and the Simulate gate's order, come from the 30-minute shared list; an admin rename or re-order of a project state can take up to 30 minutes to show there. The 5-minute stale time of the session project is unchanged. Rare cases: the PM header now shows the state name even if the user cannot read the state row; PM → Cost in-tab navigation does one full load (the Cost key was not warmed). Not done: re-keying the PM screens' country-dependent reads onto the session project, and `costBook.loadProjectStates`.

### 10. B7 — Admin (OPT-08c, 17, 27, 20 (S6-14), 07c, 07d)

Locks read 3 columns (was 9, three JSON columns of up to 1,000 characters), more than 5× smaller on a 300-row fixture. Gates load (100 tasks): the approvals chunks start together (`mapLimit` 4, chunk order kept); template managers resolve while the checklist chain loads; 31 distinct managers = one wave instead of three serial chunks; `getEntraPeople` is bounded to 6 in flight (result map in input order, a single failure still rejects); reload reuses the previous dataset's people (0 name lookups when all ids are known). Render: `buildTaskIndex` once per dataset (65,538 element reads per render → 400 once, 0 per render; identical to the old functions on 40 generated datasets); `groupContracts`/`contractMenu` calls on mount 12 → 3 and the per-row `contracts.find` gone; Contracts tag groups per keystroke 6 → 0 and `isDirty` once per render; `buildCapexHierarchy` about 15,000 element reads → at most 3× rows (897) with the same hierarchy over 30 generated charts. CAPEX Accounts: create-number check and sibling-order read together, delete-account children and contracts guards together, message priority unchanged. Root CAPEX constants imported from `dataverseNames.ts`. Check List Settings clusters: `{...projectStatesQueryOptions(), select: checklistClusterView}` sorted by `orderRaw ?? -Infinity` (differential over 60 generated tables).
**DIVERGENCE (freshness):** Project Gates people names and mails already resolved for a country and technology stay as shown until the dataset's cache entry is dropped (page reload, or about 5 minutes after leaving the screen); switch `GATES_REUSE_PEOPLE` in `data/adminGatesApprovals.ts`. Check List Settings clusters follow the shared Project States entry (30 minutes; was 5); rollback is a one-line revert of `useChecklistClusters`. Tie order for equal `vsb_order` is a stable client sort of an unordered read; only provably equal to the old server order if both follow the table's key order (tests model the server as stable, NULLS FIRST).
Skipped on purpose: S6-13 (removals and additions together: if removals fail, additions would now land, where the old flow guaranteed no link is added unless all removals completed; the in-flight cap would force narrowing the delete pool; gain one round trip), S6-12, S6-07 (canvas parity, DEC-5), S6-15 (SDK). `qk.adminChecklistClusters` in `keys.ts` is now unused (removed in the sweep).

### 11. B4 — Cost UI / render path (OPT-25, OPT-26, OPT-28 Cost part)

No canvas behaviour, validation message or order changed, so no DIVERGENCE or SOURCE DEFECT marker was added. Counts, not time (renderer mocked with a counter; the OLD numbers measured on the unmodified code):

| Check | Before | After |
|---|---|---|
| 5 parent renders, rendered inputs unchanged: `grid.render` / `gridRows` calls (UT-PCFGRID-OPT-001) | 6 / 6 | 1 / 1 |
| 10 observer ticks at an unchanged size (OPT-005) | 11 renders | 0 extra |
| 10 ticks after a width change (OPT-006) | 11 | exactly 1, with the new width |
| Changing one rendered input (year, showEmpty, showPlanned, payer, lines, accounts, commentFlags, clusterDates, standardOptions, writeActionsDisabled) (OPT-002) | | repaints exactly once; `gridRows` reruns only for year, lines, accounts, commentFlags |
| O&M card of 40 rows, `localeCompare` calls (UT-OPEX-OPT-005) | 3,040 | 76 |
| Other OPEX chain of 40 (OPT-006) | 5,840 | 39 |
| 5 panel keystrokes: calls to the duration badge, command gates and `toOpexRow` (UT-OPEXUI-OPT-001, UT-LLUI-OPT-001) | every open card, every keystroke (by construction; the old code was not re-run) | 0 extra |
| Folded cards (UT-OPEXUI-OPT-002, UT-LLUI-OPT-002) | computed | nothing until opened |

OPT-25: `PcfGrid` compares `accounts`, `clusterDates` and `standardOptions` by value (`useStable`), builds the dataset once next to `rows`, repaints on explicit dependencies only (`onAction` stays read through a ref), and coalesces the `ResizeObserver` into one `requestAnimationFrame` that repaints only when the host size really changed; the vendored `pcf/` renderer is untouched. `commentThreads` groups replies by `parentId` in a Map; `commentCosts(lines, referenced?)` projects only the payments comment threads link to (2 objects for 2 linked costs out of 5,000, was 5,000). Differential tests with the old functions as oracles: 400 seeds for `commentThreads` and for `gridCommentIndicators`.
OPT-26: `cardAlignWarnings` computes the warnings once per card (O&M reproduces the O-4b canvas defect: one answer per card; Other OPEX uses a last-by-chain Map, ties to the later row as the old stable sort did); `toOpexRow` keeps the old per-row path as the oracle (600, 600 and 300 generated cards, including grandchildren, orphan parents, ties and the O-4b card). `OpexCardView` and `SubaccountCard` are `memo` with stable handlers (`useStableCallback`); Land Lease rows and commands only for an open card; `standardByCard` Map replaces the per-card scan that built a 20-field object; `buildContracts` groups by project cost in a Map (400-seed differential).
OPT-28: `canSaveContractFromErrors` returns `recalculated && errors.length === 0` for Development and Construction forms (Project Rights falls back to the untouched `canSaveContract`); 1,500 generated forms, 0 mismatches. `closingSplit()` replaces four passes in `recalculateForm`, bit-identical with `Object.is` over 500 seeds with NaN, negatives, undefined, 1e15 and out-of-range months. Land Lease `canSaveLandLease` reuses the screen's `errors`; OPEX shares one numeric validation pass between `opexFormErrors` and `canSaveOpexCost` (they are not equivalent: `canSave` validates `thresholdIndividual` even when the threshold block is off, so one is not derived from the other).
Skipped on purpose: Add Cost from Table validation and `sanitizeRow` (the bench on 15,000 rows: `validateSheet` 13 ms, a whole Save prepare 6 ms, UT-ADDPERF-002/003 count no scan per row, so nothing justifies a change); the contracts account-tree memo split and cost-row indexing (not in B4's files; `costRowsForAccounts` is already one Set pass); the Land Lease allocation-dropdown `includes` (inside the panel body, which re-renders per keystroke anyway).
Not run live: the DEV checks (type in the CAPEX Add panel and confirm the grid does not flicker and still updates after Save; resize and open/close the side menu and confirm the columns re-fit; add a comment and confirm the dot; unfold OPEX and Land Lease cards while typing; edit a contract and check Save enables and disables as before).

### 12. Independent review (B9) — findings fixed and noted

Three independent reviewers (Cost, PM/app/Generators/Check List, Admin/shared) read the whole diff against the register without seeing the implementers' conclusions. No BLOCKER and no wrong-data finding. Fixed after the review, each with a test:
- `useRefreshSessionProjectOnLeave` (Generators) looked up the session project by the exact key `["project", id]`; on a PM route the live entry is `["project", id, "pm"]` (B5b), so the "refresh the session project on leave" never fired on a PM-first visit. It now checks every scope by prefix.
- Milestones took the country's business unit from the cached countries list with `ensureQueryData` (no freshness check); that value is re-stamped as the owning business unit on save (rule 4). It now uses `fetchQuery`, which honours the list's 30-minute stale time.
- Team person cache: an EMPTY directory answer (a member added a moment ago) was remembered for 30 minutes; it is dropped now, like a failure.
- Project Gates people reuse: a person resolved with a blank name was reused on every reload; only entries with a name are reused now.
- The Generators country comment and §7 above claimed an Application Settings country save invalidates the list; nothing writes `vsb_countries`, so the 30-minute window is the only bound. Corrected.
- A stray whitespace edit in `planning/Screen.tsx` reverted.
Noted, not changed: the Check List Settings clusters' failure now reads "list project states" instead of "Load checklist clusters" (the 30-minute freshness is already in §10); `readClusterTracking` uses `top: 1` with no `$orderby` (the old full list was unordered too); `readClusterTask` keeps the `guid()`-guarded filter string the repo uses elsewhere; `adminInvalidation.ts` now imports the chart module.

Correction recorded by the review: the first version of the tier rule split only on entity set, so a tier could hold allocation creates, updates and deletes together, and the selected-period update beside the follower updates; a failed create could leave a delete landed (an allocation lost without replacement) and a refused period update could leave the followers' start dates rewritten. Fixed before this record was closed; the wave counts in §6 are the corrected ones. Also fixed after the Cost review: the DevCo-contracts read in Contracts now sets `staleTime: 0` explicitly (the client default is 30 s), two comments corrected (the payer-defaults read for a category with no accounts sends one request the old code did not; stale `costBook.ts` header), and `capex-costs/comments.ts` restored to LF line endings (an agent's edit had rewritten the whole file as CRLF and hidden a 30-line change). Noted, not changed: payment-target and DevCo-link cache keys are the exact sorted id list (about 18 KB at 500+ contracts; collision-free), the "before" wave figures in the B2 tests are recorded constants (the old code is not kept as an oracle there, unlike OPT-10 and OPT-11), the currency table is shared for 5 minutes including the ACTIVE-only save-time lookup.

### 13. DEV push of `ed4354e`, local smoke test waived (24 Nov 2026)

`ed4354e` (the optimization work `887fc4a` plus the merge of upstream `RounakDev1`) is on `master` and `RounakDev1` in GitHub. It was then pushed to VSBCloud_Dev at the user's explicit request ("Proceed", then "Push now, smoke-test on DEV").

The "Before pushing to DEV" checklist ran as follows: `npm ci` (exit 0), `check:power` (96 registered, 0 problems), `npm run verify` (exit 0: 406 test files, 7,405 tests passed, build green), `knip@5` (40 unused files, none from this change; the baseline of 36 in D83 is older than the OPEX harness manifests and the Azure Maps script, which account for the difference) and the duplicate check (only the three waived `*MultipleModel.ts` stubs and the canvas-drift test fixtures), `pac auth list` / `pac org who` (VSBCloud_Dev, environment `be41add6-6f60-ebb0-9c73-2480d6bc615d`).

**WAIVED: step 5, the local smoke test with `pac code run`.** Reason: it needs a signed-in browser session, which the agent cannot provide, and the user chose to smoke-test on the deployed DEV app instead (the repeat in step 7). The same checklists apply there: §4 and §6–§11 above, plus the Bayern municipality count (§8). Rollback if a check fails: set the switch named in the failing section (`LEASE_WRITE_PARALLEL`, `OPEX_IMPORT_PARALLEL`, `PM_ROW_ONLY_PROJECT_LOAD`, `GENERATORS_PERF.deleteReadWaves`, `GENERATORS_PERF.countryFromSharedList`, `PERSON_CACHE_MS`, `GATES_REUSE_PEOPLE`, `CAPEX_CHART_MEMO_MS`, `CURRENCIES_MEMO_MS`, `SCOPE_ID_MEMO`, `JOB_TYPE_MEMO_MS`), or revert `887fc4a`.

## D161 — Application Insights: Dataverse requests sent as dependencies, app-load time as a custom metric (24 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** code in the working tree, not on DEV. Unit tests pass; not yet checked against a real resource.
**Report:** "there is no network logs and metrics in Application Insights, user and session is visible" (24 Nov 2026).

### 1. Why the portal showed users and sessions but no network calls and no metrics

- Users and Sessions come from the `pageViews` table, which `trackPageView` and the auto route tracking fill. Telemetry was therefore arriving (the D122 CSP entry is in place in that environment).
- The SDK's own fetch / XHR tracking is off (`disableAjaxTracking`, `disableFetchTracking`; D-era privacy rule: no `$filter` values leave the browser). Turning it on would not help: the host makes the Dataverse calls and reports them back as `networkRequest` metrics (CA-28), so the SDK inside the app never sees them.
- Those `networkRequest` metrics were forwarded as **custom events** (`customEvents | where name == "networkRequest"`). No portal blade reads network calls from there: Performance, Failures > Dependencies, the Application Map and the browser network view all read the `dependencies` table, which was empty.
- The Metrics blade was empty for the same reason: nothing called `trackMetric`, so `customMetrics` was empty, and the standard browser metrics other than counts read `dependencies` and `browserTimings`.

### 2. What changed (`src/appInsights/sanitize.ts`, `src/appInsights/appInsights.ts`, `src/platform/powerClient.ts`)

- `toDependency(data, id?)` (pure, `sanitize.ts`): a `networkRequest` metric as an `IDependencyTelemetry`: `name` = `METHOD /path` with GUIDs folded to `:id` (one row per entity set), `data` = the URL without its query, `target` = the host when the URL is absolute, `type` = `HTTP`, `duration`, `responseCode` = the status (0 when the host sent none, D122 §7), `success` = status < 400, `responseSize` as a property. The id is random (`crypto.randomUUID`), never derived from data.
- `trackMetric` sends a `networkRequest` with `trackDependencyData` **instead of** `trackEvent` (the custom event is no longer sent; nothing in the repo queried it). A `sessionLoadSummary` stays a custom event and, when it carries `timeToAppInteractive`, also goes out as the custom metric `timeToAppInteractive` (dimension `appLoadResult`), in the same queued action so `MAX_PENDING` still counts metrics.
- `powerClient.ts` forwards and logs only the two typed metrics. The host's `dataRequestsSummary` (D122 "noticed, not changed") is ignored instead of printing `[VSB] HTTP undefined undefined → undefined · NaN ms` and adding NaN to the open action's timings.
- No user identity is attached (unchanged, D122 §6). The query-stripping rule is unchanged: the dependency's `data` and `name` carry no query.

### 3. Tests

`UT-AI-007`, `UT-AI-008` (`sanitize.test.ts`: the mapping, the 4xx/5xx and missing-status cases, the relative URL, the random id); `UT-AI-012` (now a dependency and no event), `UT-AI-020` (undefined status → code 0, success), `UT-AI-021` (custom event plus custom metric; no metric without `timeToAppInteractive`). The fake SDKs gained `trackMetric` / `trackDependencyData`. `UT-AI-018` (the queue cap) is unchanged and still passes.

### 4. How to confirm in the Azure portal (not done)

After a deploy, open the app, use a few screens, wait about five minutes, then in Logs:
`union pageViews, customEvents, dependencies, customMetrics | where timestamp > ago(1h) | summarize count() by itemType` should show `dependency` and `customMetric` rows. Performance > Dependencies lists `GET /api/data/v9.2/<entity set>` rows with durations; Failures > Dependencies lists the 4xx/5xx ones; Metrics > Custom offers `timeToAppInteractive`. The Application Map shows the Dataverse host as a dependency node.

### 5. Not done / open

- Not checked against a real ingestion endpoint; the host's `statusCode` being undefined on DEV (D122 §7) is still unexplained, and such rows show as code 0 successes.
- `browserTimings` (page load time) depends on the SDK's `PageViewPerformance`, which is unchanged here; whether it arrives from inside the Power Apps player was not checked.
- The `networkRequest` custom event is gone; if a saved query or workbook reads it, re-add one `trackEvent` next to the `trackDependencyData` call.

## D162 — Frontend performance programme: rendering, state, hooks, components, memory and bundle (25 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status: implemented on branch `feature/frontend-performance-optimization` (from `origin/RounakDev1` at `ed4354e`). Uncommitted, NOT product-approved, not run on DEV.** Full record: `ProjectDocs/app-docs/frontend-optimization/01`–`11`.

### 1. Scope and approval

D160 covered round trips and computation; this programme covers what D160 did not:
- React rendering and state;
- hooks and component structure;
- memory;
- the bundle.

The audit found 50 findings (`06` §3). The owner approved #1–#36 and decisions D-1 to D-5 on 25 Nov 2026. Outcome:
- **Implemented:** 34.
- **FE-SH-03 withdrawn:** CAPEX does not in fact remount under Add Cost from Table. React unwraps the unkeyed Fragment; this is now pinned by UT-CAPEXROUTE-FE-001…003.
- **FE-P1-04 skipped:** the Overview URL debounce would not be behaviour-identical. UT-OVUI-047 and UT-OVFIX-060 read the URL straight after typing.
- **Deferred:** 14 findings, with reasons in `06`.

### 2. Bug fixed: CA-31

Add Cost from Table dropped unsaved edits whenever the session project refetched: on a tab return after 5 min, or after any `qk.project` invalidation. Save then sent no changed rows. See `01-BUGS-FOUND.md` CA-31.

### 3. Decisions

| Gate | Decision | Where |
|---|---|---|
| D-1 | The `QueryClient` default `structuralSharing` keeps equal `Date`s. It is TanStack's `replaceEqualDeep` plus one rule. An unchanged refetch therefore keeps every cached object, even objects holding dates. It is safe because no code mutates a cached `Date` in place (checked 25 Nov 2026) | `app/queryStructuralSharing.ts` |
| D-2 | **DIVERGENCE.** `fast-formula-parser` is aliased to a stub (`platform/formulaParserStub.ts`). A sheet cell typed as `=x` now shows `=x`, which is also what is saved. Before, it showed the evaluated value (e.g. `#NAME?`) while `=x` was saved | `vite.config.ts` |
| D-3 | Moot: there is no remount to remove (§1) | — |
| D-4 | The header error icon subscribes to the trace store (`useSyncExternalStore`, notified in a microtask so a trace during another component's render does not update `App` mid-render). The "Report a problem" detail is built when the panel opens | `app/useHasTracedError.ts`, `ReportProblemPanel.tsx` |
| D-5 | Approved, not built (§1) | — |

### 4. Changes the owner should know

- **Bundle** (`09`):
  - Startup JavaScript is 1,319.9 → 1,018.3 KiB minified and 373.9 → 297.9 KiB gzip.
  - Every screen's first visit is 6–27 % smaller (gzip); Add Cost from Table is −27 %, Finance −20 %.
  - The mechanisms:
    - `treeshake.moduleSideEffects: false` for `src/components` and `src/domain`. A module there that ever needs an import-time side effect must be imported for a value.
    - The `fluent` manual chunk is limited to the packages the start-up files need (`STARTUP_FLUENT`).
    - The formula engine stub.
    - Three moved modules, each re-exported from its old home:
      - `data/countryInflation.ts`;
      - `data/pmProjectRow.ts` with `features/pm/shared/projectRow.ts`;
      - `data/capexAccounts.ts`.
- **Tests now run the grid users run.** Under Vitest, react-spreadsheet had resolved to its CommonJS build, whose `require()`s no alias reaches. So since D140 the Add Cost grid tests ran on the original `use-context-selector`. `vite.config.ts` now points Vitest at the ES build the browser uses, inlined so both aliases apply.
- **`[VSB]` log format** (D74): a load that TanStack cancels or removes now closes its ACTION with `, cancelled`. Before, its scope stayed open and tagged every later line with its id.
- **Azure Maps token:** the proactive refresh runs only while a map is mounted. A later map open fetches on demand.
- **Small visible differences:**
  - The Check List Settings task drawer keeps its last values while it slides closed; before, it blanked.
  - The Grid Operator success flash timer is cleared on unmount.
- **Test seam:** `platform/renderProbe.ts` generalises the Generators D143 probe. In production it costs one property read per render of a probed component.
- **Review:** an independent review found no blockers and two should-fix items, both fixed with tests (`10` §2):
  - a trace during render could update `App` mid-render;
  - an edit's pending read-back timer could outlive a sheet reload.
- **Unused export:** `canSavePaymentTarget` (`cost/contracts/rules.ts`) has no caller now. Contracts disables Save on `targetErrors.length > 0`, which is identical by definition. It is kept, with its tests, as the canvas rule's port.

### 5. Rollback

Each finding is an isolated change (`08` lists the files). The configuration items revert as follows:
- **FE-C1-01:** remove the `fast-formula-parser` alias (one line).
- **FE-SH-04:** remove the `treeshake` block.
- **FE-SH-05:** restore the all-Fluent `manualChunks`.
- **D-1:** remove the `structuralSharing` default line (`app/Providers.tsx`).

### 6. Owed before merge or push

1. The E2E parity question (AGENT-GUIDE item 6): asked on 25 Nov 2026, **skipped by the owner**; the DEV smoke test below stands in for it.
2. The owner's DEV routine (`07` §4):
   - React Profiler milliseconds;
   - heap after 20 General Data round trips;
   - cold-cache network on `/projects`;
   - the CA-31 check: edit the sheet, leave the tab for more than 5 min, return.
3. Commit approval.
### 7. DEV push of `df4ad56`, local smoke test waived (25 Nov 2026)

`df4ad56` (D162 plus the merge of `origin/master`: the D161 Application Insights change and two bug-fix commits) is on `RounakDev1` and `master` in GitHub. It was then pushed to VSBCloud_Dev at the owner's explicit request ("build the code app from this RounakDev1 branch and deploy to the DEV Environment").

The "Before pushing to DEV" checklist ran as follows:
- `npm ci`: exit 0, with no dev server or `pa app run` running.
- `check:power`: 96 registered, 0 problems.
- `npm run verify`: exit 0, 428 files and 7,484 tests passed, build green (15:31).
- `knip@5`: 40 unused files, equal to the D160 §13 baseline. The duplicate check found only the three waived `*MultipleModel.ts` stubs.
- `pac auth list` / `pac org who`: VSBCloud_Dev, environment `be41add6-6f60-ebb0-9c73-2480d6bc615d`, profile ServiceAccount_DEV.

**WAIVED: step 5, the local smoke test with `pac code run`.**
- **Reason:** it needs a signed-in browser session, which the agent cannot provide. As for D160 §13, the smoke test moves to the deployed app (step 7).
- **What the owner checks on DEV:**
  - the `07` §4 routine in `frontend-optimization/`;
  - the CA-31 check: edit the Add Cost sheet, leave the tab for more than 5 min, return, then Save;
  - no console errors on the five Cost screens, Project Overview, the ten PM screens and the six Application Settings screens.
- **Rollback, if a check fails:** see §5 (one-line reverts per finding), or revert the `3b65425` merge.

## D163 — Generators: the turbine grid shows all its rows without a scrollbar, as the canvas (24 Nov 2026; renumbered from D162 at the merge of 25 Nov 2026, D162 being the frontend performance programme; D161 is the Application Insights dependencies record on `master`)

**Status:** code in the working tree of branch `few-fix`, not on DEV.
**Report:** "for 6 generator show it without scrollbar like canvas" (canvas / code app screenshot pair of a WTG card with six generators, 24 Nov 2026).

**Canvas:** `pcf_…_GeneratorsList.Height = If(TotalRows < PageSize, TotalRows * 35 + 50, PageSize * 35 + 50)` (Y:2085-2098). In the live canvas the six rows and the header sit inside that 260-px box with no scrollbar (the rows draw about 35 px tall).
**Code app before:** the same box (`maxHeight` inline per card) with a 42-px header and 42-px rows, so six rows need 294 px: the sixth row was cut and a vertical scrollbar appeared. This followed an 18 Nov 2026 reading that the canvas grid itself overflowed its box; the 24 Nov screenshot shows it does not.
**Now:** the rows are 35 px (`turbineRow`, `sections/styles.ts`); the header stays 42 px. `42 + 35n ≤ 50 + 35n` for every n, so a page (at most `GENERATORS_PAGE_SIZE` = 30 rows) always fits its box. The reserved scrollbar gutter (`scrollbarGutter: stable`) is dropped; `overflowY: auto` remains as a safety net only. Alternate-row fill, widths and icons are unchanged.
**Tests:** none added: the row height is a style token with no rule behind it (CONVENTIONS rule 5 covers data-dependent branches). The 37 Generators test files (629 tests), typecheck and lint pass.


## D164 — No console output in the Production environment (25 Nov 2026; renumbered from D163 at the merge of 25 Nov 2026, D163 is the Generators grid above; number PROVISIONAL)

**Status:** committed in `d6cf9b2`, on `RounakDev1` and `master` in GitHub (`30afece`), on Azure `develop` (`df9ba5b`), and pushed to DEV on 25 Nov 2026 at 18:26 (§7; the later push of `e4bab5d` at 21:03 is §8). NOT product-approved; the browser checks of §5 are not done. Supersedes the "no switch" line of D72 (29 Oct 2026) for Production only.
**Request (25 Nov 2026):** the `[VSB]` console logs must keep working in every environment except Production, where `vsb_EnvironmentName` = `Prod`: there nothing may be generated, on any screen, for any operation.

### 1. What changed

| Where | Change |
|---|---|
| `platform/consoleGate.ts` (new) | The one gate. `consoleOutput(method, …args)` prints, holds or drops a console call; `applyEnvironmentName(name)` is told the environment; `consoleIsOpen()` is for third-party code that prints on its own. No imports, so no cycle. |
| `platform/requestLog.ts` | `emit` (every HTTP, DATA, ACTION, ERROR, SLOW and `logAction` line) prints through the gate instead of `console[level]`. |
| `data/saveLog.ts` | `printReport` (the Add Cost from Table, CAPEX, Land Lease and OPEX bulk-save reports: summary, collapsed groups, `console.table`, raw error) uses a gated console. |
| `appInsights/appInsights.ts` | The SDK's `loggingLevelConsole` is `2` when the console is open, `0` otherwise (Prod, or environment not yet known). Its own start-up lines already go through `logAction`. |
| `data/project.ts`, `app/SessionContext.tsx` | `loadEnvironmentVariables` (and the effect that starts Application Insights) tell the gate the value of `vsb_EnvironmentName` as soon as the variables have been read. |
| `src/test/*` | None needed: the gate starts open under Vitest (`MODE === "test"`), so the 400 existing test files are unchanged. |

### 2. Decisions

| # | Decision | Why |
|---|---|---|
| 1 | **Prod = `vsb_EnvironmentName` equal to `Prod`, any letter case, spaces ignored.** `Production`, `Pre-Prod`, `Prod2` and an empty or missing value are NOT Prod. | The condition the owner gave. The loose case match is there so `prod` or `PROD` cannot slip through. |
| 2 | **One gate, no per-logger switch.** Nothing in `src/` may call `console.*` directly (a test pins it, UT-CONGATE-030). | A second print path would be a way for a line to escape in Prod. |
| 3 | **Lines before the answer are held, not printed.** The variable is read from Dataverse after start-up, so the first lines (the session and variable reads themselves) come before it. They wait (at most 1,000, oldest dropped), then print in their original order (not Prod) or are discarded (Prod). | "Not at any cost" for Prod, and "as it is" for every other environment. |
| 4 | **Prod is final for the page.** A later read that says anything else cannot reopen the console. | The value cannot change while the page is open in a way that matters; reopening would be a hole. |
| 5 | **If the variable cannot be read, nothing is printed** until a read succeeds. | Without the answer the app cannot tell Prod from another environment. The cost: in a non-Prod environment where that read fails (for example a missing privilege on Environment Variable Value), the console stays empty, so the first thing to check is that read, in the Network tab. **Open question for the owner:** accept this, or print in that case (which would print in a Prod whose variable read failed)? |
| 6 | **Only the console is silenced.** The in-memory trace buffer behind "Report a problem", the on-screen messages and the Application Insights telemetry (traces, exceptions, dependencies, page views) are unchanged. | They are not console output. The report panel is how Prod users report a fault. |
| 7 | **Not covered:** messages the browser or a third-party library prints on its own (a failed request line from the browser, the Power Apps player, React in a development build). | The app cannot suppress what it does not print. The Application Insights SDK is the one library the app configures, and it is switched off. |

### 3. Visible differences outside Prod

- Lines produced before the environment variable has been read now appear when it has been read (a fraction of a second to a few seconds into the page load), not as they happen. Their order and text are unchanged.
- If the variable read fails, the console stays empty until a read succeeds (decision 5).

### 4. Tests

`consoleGate.test.ts` UT-CONGATE-001…016 (the gate, and every logger in Prod and not Prod), `project.environmentName.test.ts` UT-CONGATE-020…025 (the read tells the gate, default versus value row, missing variable, failed read), `appInsights.diagnostics.test.ts` UT-AIDIAG-021…023 (the SDK's console level and the OFF lines in Prod).

### 5. Check on DEV and QA, then Prod (not done: needs a signed-in browser)

1. DEV and QA (`vsb_EnvironmentName` not `Prod`): open Project Overview and each Cost screen, do one save: the `[VSB] HTTP / DATA / ACTION` lines and the save reports appear as before.
2. A copy of an environment (or a test environment) with `vsb_EnvironmentName` = `Prod`: the same walk prints no line at all in the Console tab, including at page load and on a failed save; "Report a problem" still shows the last error.
3. Console filter for `Application Insights` and `[VSB]`: empty in Prod.

### 6. Rollback

Revert the `consoleOutput` calls in `requestLog.ts` and `saveLog.ts` to `console[level]` / `console`, and set `loggingLevelConsole: 2` again. The gate file can stay.

### 7. DEV push of `30afece`, local smoke test waived (25 Nov 2026)

`30afece` (D164 `d6cf9b2` plus the merge of `origin/master`: Sourabh Kumar's D163 Generators grid, the Add Cost from Table dialog text, Revenues rules and notification fixes) is on `RounakDev1` and `master` in GitHub. It was pushed to VSBCloud_Dev from a scratch worktree at that commit; `lastpublishtime` of the app (`807a2fba-665c-40f3-b158-ffe822aa7da4`) reads 25.11.2026 18:26.

The "Before pushing to DEV" checklist ran as follows:
- `npm ci`: exit 0 (346 packages), no dev server or `pa app run` in that folder.
- `check:power`: 96 registered, 0 problems.
- `npm run verify`: exit 0, 431 files and 7,512 tests passed, build green.
- `knip@5`: 40 unused files, equal to the baseline; the 2 unlisted dependencies (`vitest-environment-jsdom`, `use-context-selector`) are unchanged, and no `package.json` or lockfile line changed since `df4ad56`. The duplicate check found only the three waived `*MultipleModel.ts` stubs and the three identical canvas-drift test fixtures.
- `pac auth list` / `pac org who`: VSBCloud_Dev, environment `be41add6-6f60-ebb0-9c73-2480d6bc615d`, profile ServiceAccount_DEV; `power.config.json` names the same environment.
- Push: `npx -y @microsoft/power-apps-cli@1.3.0 app push --non-interactive`, exit 0. The CLI changed `power.config.json` in line endings only.

**WAIVED: step 5, the local smoke test with `pac code run`.**
- **Reason:** it needs a signed-in browser session, which the agent cannot provide. As for D160 §13 and D162 §7, the smoke test moves to the deployed app.
- **What the owner checks on DEV:** the §5 checks above (nothing is printed with `vsb_EnvironmentName` = `Prod`; the `[VSB]` lines still appear on DEV), and the usual walk: no console errors on the five Cost screens, Project Overview, the ten PM screens and the six Application Settings screens.
- **Rollback, if a check fails:** §6, or push the previous commit (`df4ad56`) the same way.

### 8. DEV push of `e4bab5d`, local smoke test waived (25 Nov 2026)

`e4bab5d` (Sourabh Kumar's "Round off bug fix": `domain/powerFxNumeric.ts`, its test and a Production rules test, on top of `30afece`) is on `master` and `RounakDev1` in GitHub and on Azure `develop` (`a3712df`). It was pushed to VSBCloud_Dev from a scratch worktree at that commit; `lastpublishtime` of the app (`807a2fba-665c-40f3-b158-ffe822aa7da4`) reads 25.11.2026 21:03.

The "Before pushing to DEV" checklist ran as in §7: `npm ci` exit 0 (346 packages); `check:power` 96 registered, 0 problems; `npm run verify` exit 0 with 431 files and 7,514 tests passed and the build green; `knip@5` 40 unused files (the baseline) and the same 2 old unlisted dependencies; the duplicate check found only the three waived `*MultipleModel.ts` stubs and the three canvas-drift test fixtures; `pac auth list` / `pac org who` and `power.config.json` all name VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`); `app push --non-interactive` exit 0, `power.config.json` changed in line endings only.

**WAIVED: step 5, the local smoke test with `pac code run`**, for the reason in §7 (it needs a signed-in browser). The owner's checks on DEV are those of §7, plus the round-off fix: a value that rounded wrongly before (see the `13` entry of `e4bab5d`) now rounds as the canvas does.
- **Rollback, if a check fails:** push `30afece` the same way.

### 9. DEV push of `dde9e92` (D165 merged), local smoke test waived (26 Nov 2026)

`dde9e92` (`e4bab5d` plus the D165 Dataverse and network performance programme, merged as `dde9e92`) is on `master` and `RounakDev1` in GitHub and on Azure `develop` (`01c4e5b`). It was pushed to VSBCloud_Dev from a scratch worktree at that commit; `lastpublishtime` of the app (`807a2fba-665c-40f3-b158-ffe822aa7da4`) reads 26.11.2026 11:45. This is the first time D165 runs on DEV.

The "Before pushing to DEV" checklist ran as in §7: `npm ci` exit 0 (346 packages); `check:power` 96 registered, 0 problems; `npm run verify` exit 0 with 491 files (1 skipped) and 8,275 tests passed (15 skipped, 3 todo) and the build green; `knip@5` 41 unused files (baseline 40; the new one is `scripts/request-census.d.mts`, the type stub of the D165 census script, like the other `.d.mts` entries) and the same 2 old unlisted dependencies; the duplicate check found only the three waived `*MultipleModel.ts` stubs and the three canvas-drift test fixtures; `pac auth list` / `pac org who` and `power.config.json` all name VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`); `app push --non-interactive` exit 0, `power.config.json` changed in line endings only.

**WAIVED: step 5, the local smoke test with `pac code run`**, for the reason in §7 (it needs a signed-in browser).
- **What the owner checks on DEV:** the walk of §7, plus the D165 switches that ship ON (the table in D165 §2, which lists them): retries on every write path, the Land Lease and OPEX save guards, the CAPEX clean-up, Add Cost from Table and CAPEX saves, Finance bulk saves, Check List and Planning, and the Application Settings deletes. The request counts and latencies in D165 are still estimates; a `[VSB]` capture on DEV is needed for the first real baseline (`scripts/request-census.mjs`).
- **Rollback, if a check fails:** turn the failing switch off, or push `e4bab5d` the same way.

### 10. DEV push of `b5d03f0` (board bug fixes 15408-15413), local smoke test waived (27 Nov 2026)

`b5d03f0` (`dde9e92` plus three Contracts fixes, `f8e0701`, `6e7e7e0`, `871bd28` "15408 bug fixed", and `b5d03f0` "board bug fixes no 15410-15413": Add Cost from Table `Screen.tsx`, `rules.ts`, the spreadsheet and `rowWindow.ts`) is on `master` and `RounakDev1` in GitHub. It is not on Azure `develop`, which is at `01c4e5b` (`dde9e92`). It was pushed to VSBCloud_Dev from a scratch worktree at that commit; `lastpublishtime` of the app (`807a2fba-665c-40f3-b158-ffe822aa7da4`) reads 27.11.2026 15:18.

The "Before pushing to DEV" checklist ran as in §7: `npm ci` exit 0; `check:power` 96 registered, 0 problems; `npm run verify` exit 0 with 491 files (1 skipped) and 8,285 tests passed (15 skipped, 3 todo) and the build green; `knip@5` 41 unused files (as in §9) and the same 2 old unlisted dependencies; the duplicate check found only the three waived `*MultipleModel.ts` stubs and the three canvas-drift test fixtures; `pac org who` and `power.config.json` name VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`); `app push --non-interactive` exit 0, `power.config.json` changed in line endings only.

**WAIVED: step 5, the local smoke test with `pac code run`**, for the reason in §7 (it needs a signed-in browser). The owner's checks on DEV are those of §9, plus the Contracts and Add Cost from Table fixes of the board items 15408-15413.
- **Rollback, if a check fails:** push `dde9e92` the same way.

### 11. DEV push of `957a247` (QA regression pack fixes, bottleneck batch), local smoke test waived (30 Nov 2026)

`957a247` (`b5d03f0` plus `f9e6467` "shrink first-visit bundles, prefetch screen reads, bound id-chunk reads", `9cdfb4b` docs, `956d4e3` "Failed Test Case Fixes" and the merge of `board-bug-fixes`: QA regression pack fixes DEVEX/CAPEX 028-030, 033, 042, 044) is on `master` and `RounakDev1` in GitHub, and on Azure `develop` (`4bf5fba`). It was pushed to VSBCloud_Dev from a scratch worktree at that commit; `lastpublishtime` of the app (`807a2fba-665c-40f3-b158-ffe822aa7da4`) reads 30.11.2026 12:05.

The "Before pushing to DEV" checklist ran as in §7: `npm ci` exit 0; `check:power` 96 registered, 0 problems; `npm run verify` ran 502 files: 500 passed, 1 skipped and 1 failed, 8,398 tests passed (21 skipped, 3 todo); the one failure was UT-GRIDOP-FE-001 (`features/pm/grid-operator/Screen.flash.test.tsx`, a success bar that goes after one second), a jsdom timing flake under the full parallel run (the class described in `TESTING-AND-HARNESS.md`). The file passed on its own (2 of 2), and `npm run build` was then run separately because the aborted `verify` skipped it: exit 0. **A full `verify` was therefore not green in one run for this commit.** `knip@5` 41 unused files (as in §9) and the same 2 old unlisted dependencies; the duplicate check found only the three waived `*MultipleModel.ts` stubs and the three canvas-drift test fixtures; `pac org who` and `power.config.json` name VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`); `app push --non-interactive` exit 0, `power.config.json` changed in line endings only.

**WAIVED: step 5, the local smoke test with `pac code run`**, for the reason in §7 (it needs a signed-in browser). The owner's checks on DEV are those of §9 and §10, plus the CAPEX and DEVEX regression fixes and the first-visit load of each screen (the bundle and prefetch changes of `f9e6467`).
- **Rollback, if a check fails:** push `b5d03f0` the same way.

### 12. DEV push of `9daa343` (D1 / HP-1), local smoke test waived (30 Nov 2026)

`9daa343` (`957a247` plus the D1 / HP-1 change: the header Permissions row is omitted while the server decides, and the open-decisions close-out documents 17 and 18) is on `master` and `RounakDev1` in GitHub and on Azure `develop` (`dd181c4`). It was pushed to VSBCloud_Dev from a scratch worktree at that commit; `lastpublishtime` of the app (`807a2fba-665c-40f3-b158-ffe822aa7da4`) reads 30.11.2026 13:10.

The "Before pushing to DEV" checklist ran as in §7: `npm ci` exit 0; `check:power` 96 registered, 0 problems; `npm run verify` exit 0 in one pass, 501 files (1 skipped) and 8,400 tests passed (21 skipped, 3 todo), build green (the same result in the main tree before the commit); `knip@5` 41 unused files and the same 2 old unlisted dependencies; the duplicate check found only the three waived `*MultipleModel.ts` stubs and the three canvas-drift test fixtures; `pac org who` and `power.config.json` name VSBCloud_Dev (`be41add6-6f60-ebb0-9c73-2480d6bc615d`); `app push --non-interactive` exit 0, `power.config.json` changed in line endings only. The E2E parity suite was not run (not requested).

**WAIVED: step 5, the local smoke test with `pac code run`**, for the reason in §7 (it needs a signed-in browser). The owner's check on DEV: on a PM screen, the user menu (top right) shows no "Permissions" row; the other menu rows are unchanged; the Cost screens are as before.
- **Rollback, if a check fails:** push `957a247` the same way.

## D165 — Dataverse and network performance programme: one retry layer, integrity guards and request savings, all behind switches (25 Nov 2026; number PROVISIONAL, may be renumbered at merge)

**Status:** implemented on branch `feature/dataverse-network-performance-optimization` (worktree `Project-Management-Energy-WorkDev1-DataverseOptimization`, from `origin/RounakDev1` at `30afece`), committed locally (`6952b4d`, `3da4143`, `755fe7a` and a documentation commit), NOT pushed. NOT product-approved. NOT run on DEV, and no runtime request or latency baseline exists yet (every request count below is estimated from code or asserted in a unit test). `npm run verify`: exit 0 on an idle machine (25 Nov 2026): 96 data sources registered, 0 problems; typecheck, lint, control-label and canvas-identity gates, 491 test files and 8,273 tests pass (15 skipped, 3 todo), build OK.
**E2E parity suite:** offered before the commit and DECLINED by the owner on 25 Nov 2026; it has not been run for any of these changes. DEV smoke tests (`CONVENTIONS.md` "Before pushing to DEV") are still required before any push.
**Record:** `ProjectDocs/app-docs/dataverse-network-performance-optimization/` (index `00`; audit `01`-`14`; design and plan `15`-`26`; implementation, QA and validation records `27`-`35`). 83 findings, 3 at P0, 15 at P1, 28 at P2, 37 at P3; the register is `12`, the task-to-finding matrix is `22` section 4.
**Method:** five read-only audits, then ten implementation agents in separate worktrees with disjoint file ownership, merged byte-for-byte; two independent QA reviews (`33`, no blockers; 6 majors in total, all fixed or switched off).

### 1. Finding that no audit reported (OR-01)

The SDK's HTTP error carries no headers (`PowerDataRuntimeHttpError { message, status?, requestId? }`), so `Retry-After` can never be read. Every `Retry-After` branch in `data/retry.ts` was dead code: a 503 was never retried and a 429 waited 1 s then 2 s. The retry layer is now status-based with backoff and jitter. There is also no request deadline anywhere (the SDK has none either).

### 2. What changed (switch, default)

| Area | Change | Switch (default) |
|---|---|---|
| Retry core | classify an error by status; exponential backoff with jitter (throttled 429: equal jitter on a 2 s base, 4 tries; transient: full jitter on 1 s, 3 tries); `isRetryable` honours a deterministic marker (`fetchAll` page-cap error no longer retried) | `RETRY_POLICY_V2` (on) |
| Retry adoption | single-row writes, plan engine writes, bulk transport, per-row fallback, verify reads and admin row writes go through `sendWithPolicy` per the matrix (429 retries all kinds; transient only reads, deletes, absolute PATCHes; creates and bulk calls never after a 5xx; flows never); one retry layer per request | `POLICY_CLIENT_WRITES`, `POLICY_PLAN_WRITES`, `POLICY_BULK_TRANSPORT`, `POLICY_VERIFY_READS`, `POLICY_ADMIN_WRITES`, `COST_WRITES_POLICY` (on) |
| Deadline, global gate | built and tested, wired to nothing | `REQUEST_DEADLINES` (off), `GLOBAL_GATE` (off) |
| Guards | Land Lease and OPEX updates refuse the save, writing nothing, if a row was deleted (CB-01); Check List back-fill writes only existing trackings (PB-14) | `LEASE_GUARD`, `OPEX_GUARD`, `CHECKLIST_BACKFILL_GUARD` (on) |
| Refresh | the cost book refreshes on every outcome; the Land Lease standard-contract import decides "already imported" from a fresh server read (CB-02) | `COST_REFRESH_ON_FAILURE` (on) |
| Deletes | "already gone" (404 or `0x80040217`) counts as done in Land Lease, OPEX and admin deletes; one shared helper in `data/client.ts` (CB-03, AD-05) | `GONE_AS_DONE_LEASE_OPEX`, `ADMIN_DELETE_ALREADY_GONE_OK` (on) |
| CAPEX clean-up | deletes and zero-PATCHes retry; a failed row no longer stops the others; failure reports counts and says a rerun is safe (AD-01) | `CLEANUP_RESILIENT` (on) |
| Plan engine | a malformed plan is refused before the first request (WE-06) | `PLAN_SHAPE_CHECKS` (on) |
| Add Cost / CAPEX | tab hold while deferred deletes run; the CAPEX book is patched from what was written instead of reloaded; no whole-project Summary refetch after an Add Cost Save; shared SPV/DevCo mapping; comments with payments; overlapping comment deletes; WTG count for standard contracts only; changed contract columns only on an Edit | `HOLD_TAB_FOR_DEFERRED_DELETES`, `CAPEX_PATCH_BOOK`, `ADDCOST_LEAN_REFRESH`, `SPV_MAPPING_SHARED`, `COMMENTS_WITH_PAYMENTS`, `COMMENT_DELETES_OVERLAP`, `WTG_COUNT_STANDARD_ONLY`, `PANEL_CHANGED_CONTRACT_COLUMNS` (on) |
| Contracts, OPEX, Land Lease | Cost reads retry a transient failure; Land Lease follower updates and period deletes together; OPEX book reuses the catalogue; OPEX writes together; Contracts links read with the PATCH and keys once; one BoP read; lean Land Lease reload | `COST_READS_RETRY`, `LEASE_TIER_WIDER`, `OPEX_BOOK_REUSES_CATALOGUE`, `OPEX_WRITES_TOGETHER`, `CONTRACT_LINKS_WITH_PATCH`, `CONTRACT_KEYS_ONCE`, `BOP_ASSUMPTIONS_ONE_READ`, `LEASE_LEAN_RELOAD` (on) |
| Generators, Production, Finance | Finance registers the bulk backend (PA-02, no switch); Production reload without re-reads; turbines refetched once; id-only type reads lean; persisted catalogue key scoped by environment and user (cache stays off) | `productionLeanReload`, `turbinesRefetchOnce`, `typeReadsLean` (on) |
| Boot and PM | PM screens' first reads prefetched; one `vsb_countries` key; Planning and Grid Operator share a key; Planning seeds once per project; Check List trackings read once; General Data cancellation reuses cached gates; one Entra person cache; Milestones re-pricing together | `BOOT_PREFETCH_SCREEN_READS`, `COUNTRIES_ONE_KEY`, `PM_PROJECT_ROW_SHARED`, `PLANNING_CREATE_ONCE`, `CHECKLIST_TRACKINGS_ONCE`, `GD_CANCEL_REUSES_CACHE`, `ONE_PERSON_CACHE`, `MILESTONES_REPRICE_TOGETHER` (on) |
| Admin | `hasContracts` fan-out bounded (6); Project Gates reload only the changed slice; no existence GET right after a create; plugin-cascade deletes invalidate project caches | `ADMIN_HAS_CONTRACTS_POOL`, `ADMIN_GATES_NARROW_RELOAD`, `ADMIN_NO_REDUNDANT_EXISTS`, `ADMIN_CASCADE_INVALIDATE` (on) |
| Tool | `scripts/request-census.mjs` summarises the `[VSB]` lines of a capture (requests, duplicates, waves, p95, 429/5xx, retries) | - |
| Gate | G-REQ (`src/test/requestSites.test.ts`): direct request sites per file may not grow without review (baseline raised for 11 reviewed sites in 8 files) | - |

### 3. Switches shipped OFF, and why (owner decision or DEV check needed)

| Switch | Finding | Why off | To turn on |
|---|---|---|---|
| `PLAN_PERMISSION_LOOKUP` | WE-07 | changes the visible text of a refused write | owner approves the text |
| `changedRowsOnly` (Finance) | PA-03 | skipped rows keep their `modifiedon`/audit history: a divergence from the canvas | product approves |
| `flowBesideReads` | PA-05 | on a replace the cancellation flow may run before the Identify reads finish | owner accepts |
| `ADMIN_SCOPE_READS_ONCE` | AD-09, AD-12 | D160 section 10 skipped this merge on purpose (active and hidden OPEX reads would fail together) | owner reverses D160 |
| `STABLE_CREATE_IDS` | CB-14 | needs proof that the host honours a client primary key on a plain POST | DEV check |
| `PANEL_STABLE_ID` | CA-07 | same proof, and QA-02: a retry after the user shortened the schedule keeps stale month rows | DEV check and fix QA-02 first |
| `omGuardOneRead` | PA-15 | an unprobed navigation-path filter must not replace a fail-closed safety guard (QA-03) | DEV probe: identical answers |
| `ENV_VARS_TOGETHER` | PB-08 | `vsb_EnvironmentName` decides the Production console gate (D164) (QA-09) | DEV check |
| `CHECKLIST_BACKFILL_TOGETHER` | PB-14 | concurrent writes change the order a server flow sees (QA-07) | DEV run with flows on |
| `CURRENT_USER_BY_ENTRA` | PB-07 | not provable from the repo; nothing reads it | DEV probe |
| `GENERATORS_WARMUP_LAZY` | PB-09, PA-11 | trade-off with first paint | measured capture |
| `REQUEST_DEADLINES`, `GLOBAL_GATE` | CA-02, WE-03 | values not calibrated; a deadline frees a gate slot while the request still runs (QA-13) | calibrate from the capture |

### 4. Behaviour changes with the switches ON (rule 8: DIVERGENCE)

- A save on a Land Lease or OPEX row another user deleted is refused with the existing "deleted by someone else" text and nothing is written (canvas: the PATCH re-created the row as an orphan). In `independentSteps` mode the guard is per step.
- A delete that answers 404 counts as done in Land Lease, OPEX and the admin screens. A plain `deleteRecord` whose RETRY answers 404 is an error (the safe direction: callers that treat "gone" as done still do).
- A throttled (429) request now waits at least about 1 s on the first retry, 2 s, then 4 s; before it waited 1 s then 2 s, and a 503 was never retried.
- The CAPEX clean-up continues past a failed row; its failure toast gains a new string ("N of M ... running the clean-up again is safe ...", marked `NEW (dvopt)`).
- The Check List Refresh also clears the shared person cache, so Team re-reads Entra.
- A Check List back-fill skips a vanished tracking (trace warning) instead of re-creating it.

### 5. Risks and DEV checks

Nothing was measured on DEV. Before DEV: run the five read-only probes (P-1 `In` filter, P-2 navigation filters, P-3 `UpdateMultiple` with `statecode`, P-4 throttled burst, P-5 hung request) and the spot checks above. Console lines to look for (outside Production): `[VSB] ACTION ... try N of M failed (throttled, HTTP 429); trying again in X ms`; `delete try N of M failed (HTTP 503)`; the clean-up counts; one `list ... existence` read per table per Land Lease / OPEX plan; the absence of a whole-book reload after a CAPEX paid toggle. Rollback: each switch is one constant; the old code path is kept.

### 6. Not done / held

T-08 (flow outcome message: needs the owner's wording), T-30, T-31, T-33 (need probes P-1, P-2 and a DEV count), T-40 to T-43 (need P-3, the Generators DEV test plan, the D36 section 1 decision and the `SynchroniseProjectState` order check), and DEC-A to DEC-G (Land Lease header-only delete, roll-up skip, new-tab boot, Summary aggregate, Check List order flow, focus-refetch policy, roll-up from server). Details and reasons: `22` sections 2 and 3.

### 7. Tests

Baseline before the programme: 432 files, 7,512 tests. After: 491 files, 8,273 tests (+59 files, +761 tests). New tests carry ids `UT-CLIENTGONE`, `UT-COSTGUARD`, `UT-STABLEID`, `UT-LLDVOPT`, `UT-OPEXDVOPT`, `UT-CONTRDVOPT`, `UT-REFRESHFAIL`, `UT-ADCLEAN`, `UT-CAPEXPATCH`, `UT-CAPEXSTABLE`, `UT-FINROWS`, `UT-GENFLOW`, `UT-BOOTENV`, `UT-CENSUS`, `UT-GREQ`, `UT-COSTPOLICY`, `UT-COSTSTACK`, `UT-CLIENTPOL` and more (full list: `27`). Existing tests that pinned behaviour which changed on purpose (retry waits, plan-shape errors, default values) were adjusted; each is named in the agents' sections of `27`.
