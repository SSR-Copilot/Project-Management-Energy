# Code app — Contracts section (Edit Costs -> Contracts): inventory, extras, risks, coverage

Read-only audit, 2 Dec 2026, branch RounakDev1 (working tree). Canvas ground truth: `ProjectDocs/_extracted/msapp/projectcosts/Src/Contracts Screen.pa.yaml` (7,835 lines).
Code: `ProjectCosts-CodeApp/src/features/cost/contracts/{rules.ts 1995, hooks.ts 348, Screen.tsx 2049}`, `src/data/contracts.ts` (703), `src/data/costRepository.ts`, `src/data/keys.ts`, `src/data/leaseOpexFlags.ts`, `src/data/client.ts`, `src/data/stableCreateId.ts`, `src/features/cost/costing/costQueries.ts`, `src/domain/{numeric,locale,writeGuard}.ts`.

Counts: 92 exported functions + 130 exports in `rules.ts`; 13 query/mutation hooks; 5 writes to 3 tables; 9 feature switches; 374 `it()` in 26 contract/data test files.
"Has canvas source" below is based on the code's own citations (`:line` of the yaml) and spot checks of the yaml (command bar `:440-520`, OnVisible `:30-160`, payment-target Save `:3078-3140`, contract Save `:7320-7520`, deletes `:7740-7830`, payment-date error `:2540-2600`). Items I did not re-open in the yaml are tagged "(per code comment)".

---------------------------------------------------------------------------------------------------

## 1. INVENTORY

### 1.1 rules.ts — decisions (pure)

| Function | Inputs -> decides | Canvas source | Notes / MSG keys |
|---|---|---|---|
| `cardShowsClosingCosts(type)` | card shows closing-cost block unless Project Rights | `con_..._Card_Body_Fields_*.Visible` :(per comment) | |
| `cardTotalLabel(type,cur)` | "Total {Dev/Construction/Project Rights} Contract [cur]" | `lbl_..._TotalDevContract` :1163, `..._TotalCosts_RC` :1023 | |
| `longAbbreviatedDate` | closing date as "Tue, Nov 24, 2026" or "-" | `dtp_..._ClosingDate.Format LongAbbreviated` :1056 | |
| `buildAccountTree(accounts, devCoContracts)` | 3-level tree under account "00001", excl. "10006"; level-3 totalCost = sum DevCo CAPEX contract totals; sorted by `number.localeCompare` | OnVisible `:163-243` (nested ForAll) | one pass with index (perf change only) |
| `applyUsage(tree, links, editingId)` | leaf `used` = claimed by a contract other than the one being edited | command bar OnSelect `:543-660` | last link wins when 2 contracts claim one account (`claim.set`) |
| `applySelection`, `selectedLeafAccounts` | ticks; saved set = ticked level 3 | OnSelect `:543-660`, Save `:7411-7440` | |
| `planDevCoLinks(existing, accounts, visibleIds)` | diff: create ticked-without-link, remove unticked + duplicate rows; keep links to accounts not in the tree | canvas = `RemoveIf` all + `Patch` all (`:7442-7450`) | EXTRA: D120 §2 DIVERGENCE |
| `devCoParents/devCoLeaves/leafSelectable/parentCheckState/parentCheckHasChildren/toggleParentAccounts` | picker rows, enabled = `TotalCost>0 && !Used`, 4-state parent box, toggle clears from partial | `gal_..._DevCoCosts`, `chb_..._CostssRow.DisplayMode`, `img_..._ParentCheckbox.Image/OnSelect` :6392-7005 | |
| `closingSplit / costsUntilClosing / costsAfterClosing` | split monthly DevCo CAPEX costs at the closing month (inclusion-exclusion form kept) | `but_..._Recalculate.OnSelect` :7655-7690 (per comment) | `closingSplit` is the one-pass perf twin (OPT-28); other two stay as oracle |
| `totalCostsCalculated`, `totalCostsRaw`, `roundUpClean` | Calculated = Plan/Actual per half, else Overwrite; `RoundUp(round(x,6))` | :7667-7669 | `roundUpClean` = deliberate guard against binary noise (differs from Power Fx for noise < 1e-6) |
| `totalCostOfContract` / `...CanvasParity` | margin: none -> calculated; % -> x(1+p/100); fixed -> +fixed | `:7700-7710` | SOURCE DEFECT C-6 FIXED (D3, needs sign-off); twin reproduces canvas |
| `validateCostField` | blank -> "Input must not be blank"; non-integer -> "Numeric value without decimals"; outside 0..1,000,000,000 -> "Please select a value between 0 and 1,000,000,000" | error labels per field (`:4419` etc.) | D-3 SOURCE DEFECT fixed (sibling shape used for Plan) |
| `validateDescription` | blank (trim) -> "Input must not be blank" | `lbl_..._Description_ErrorMessage` :3996 | DIVERGENCE D-4/D120 §9: canvas shows no message |
| `validateMarginPercentage` | 1 decimal, 0..100; "Please select a value between 0 and 100.0" | :5767 | |
| `validateMarginFixedValue` | 2 decimals (sign allowed), 0..1e9 | :5570-5588 | range text format `"###,###0,00"` rendered as plain grouped max, "to be confirmed against a Canvas run" |
| `validateRightsTotal` / `rightsTotalOutOfRange` | only non-integer blocks; -1 and 20,000,000 accepted | :3540-3579 | SOURCE DEFECT reproduced (CONTR-090); range text kept, unreachable |
| `canSaveRightsContract` | description + closing date + integer total | :3708 | |
| `canSaveContract` / `canSaveContractFromErrors` | recalculated && ticked leaf && no error (9-way And) | `pcf_..._Save.DisplayMode` | `FromErrors` = perf twin, equivalence tested over 1,500/3,000 forms |
| `contractErrors(form, tree, locale, editing)` | ordered error list; closing date blank -> "The Contract Closing Date cannot be empty." on Edit, "Input must not be blank" on Add; no DevCo account -> "Input must not be blank" | :4106, :3434 | blank-field messages EXTRA (D-4) |
| `touchFields/visibleFieldError/visibleFieldErrorPanelWide` | show an error only after the field was touched | none (canvas computes per control) | EXTRA: D61, CA-23; old behaviour kept as twin (no non-test caller) |
| `patchEditsMargin`, `shouldSeedMargin` | seed margin once per opened panel, never over a typed margin | canvas seeds synchronously in command OnSelect `:583-602` | EXTRA: D120 §7 |
| `queriesReady` | form needs list+accounts+cost rows+DevCo contracts+links+targets; targets needs list+targets | `locContractScreenLoading` spinner | EXTRA: D120 §4 |
| `validatePaymentDate` | blank / `^(0[1-9]|1[0-2])/\d{4}$` / not before project start month (day borrowed from project start) | `lbl_..._PaymentTarget_PaymentDate_ErrorMessage` :2540-2600 | code TRIMS before matching; canvas matches the untrimmed value |
| `remainingPercent`, `validateTargetPercent` | 100 - others, rounded 1 dp; 1 decimal, 0..remaining; blank -> "Input must not be blank" | `lbl_..._Payment_Targets_RightPanel_TotalCosts_ErrorMessage` | blank message EXTRA (D-4) |
| `paymentTargetErrors`, `canSavePaymentTarget` | description, date, percent, note | | note error "Maximum 55 characters" has NO canvas string (and `maxLength=55` makes it unreachable) |
| `contractName`, `rightsContractName`, `contractNameFor`, `paymentTargetName`, `devCoCostName` | `BoP-<ProjectID>-<desc>`, `BoP RC-<ProjectID>-` (empty suffix), `BoP-PT-<contract desc>-<desc>`, `<number>-<name>` | `:7331+`, `:3752`, `:3088`, `:7418` | description trimmed in names (canvas untrimmed); rights name SOURCE DEFECT reproduced for create, simplified for edit (product question open, no decision id) |
| `contractCommands` | Add x3 -> canCreate; Edit -> selection && canWrite; Delete -> selection && canDelete | `cmd_Contracts_CommandBar.Items` :446-505 | canvas gates Delete on Edit permission (D-5); code passes `canDelete` (provider allows all, see 1.3) |
| `gatedContractCommands`, `writeCommandsDisabled` | disable all while loading / pending / write in flight | canvas covers screen with spinner pop-up | EXTRA: D58, CA-15 |
| `contractSelectionAfterDelete` | keep a card picked while the delete ran | canvas locks UI | EXTRA: CA-17 |
| `sortContracts`, `sortPaymentTargets` | type then description; `createdon` asc | `Sort(..., 'Contract Types')`, `:1627` | `localeCompare` is locale-dependent |
| `recalculateForm` | form -> form; no closing date -> unchanged | `:7655-7690` | DIVERGENCE: canvas recalculates with 0 Plan halves without a date (D120 §9) |
| `contractTotalFromForm` | stored total until first recalculation, then RoundUp(margin applied to unrounded) | :6167, :7705; BUG 15408 | |
| `inputDecimalText`, `wholeNumberText`, `oneDecimalText`, `targetPercentText`, `formatOneDecimal`, `formatThousands` | locale text; canvas `###,##0` grouping in every language | :925-1725 | |
| `cardClosingFigure`, `cardTotalCostsFigure`, `cardMarginFigure`, `cardContractTotalText`, `cardRightsTotalText`, `marginIsStandard` | card figures | :857, :930, :1005, :1136, :1223, :1318 | |
| `devCoLeafCostByAccount`, `devCoLeafTotalText` | leaf amount; no cost row -> "-" | :6464-6488 | |
| `selectionAfterHeaderClick`, `selectionAfterTargetClick`, `canAddPaymentTarget`, `canChangePaymentTarget` | selection, Add Period needs selected card && sum < 100, Edit/Delete need card + target | :1986, :1850, :1407, :1422, :1431 | |
| `nextPeriodDescription`, `newPeriodDescription`, `periodDescriptionLocked` | " - n" numbering from newest; lock when the contract has a target | :2365-2380 | |
| `closingTypePatch`, `marginChangePatch`, `marginTypeChangePatch`, `showTotalCostOfContract`, `commentCounter` | panel resets, total box visibility, `Len(Trim)/255` | :4546, :4986, :6022, :5911, :6126, :7147 | `showTotalCostOfContract` follows the LIVE canvas, not the extracted yaml |
| `saveErrorText`, `deleteErrorText`, `confirmDelete*Description`, `rightsTotalLabel`, `CARD_LABEL`, `usedInContractTooltip` | strings | :3126, :7487, :7781, :7745, :3619, :6429 | `deleteErrorText` EXTRA (canvas delete has no error text) |

MSG keys with NO canvas source (code comments say "NEW TEXT"): `savedButLinksFailed`, `supportingDataUnavailable`, `deleteErrorContract`, `deleteErrorPaymentTarget`, `usedByAnotherContractSuffix`, `failureBannerTitle`, `noProjectTitle/Description`, `projectNotFoundTitle/Description`, `goToProjects`, `costDataUnavailableTitle/Description`, `loadingContracts`, plus `RECORD_GONE_TEXT` (platform) and the note message "Maximum 55 characters".

### 1.2 Gates (disabled / visible)

| Gate | Condition (code) | Canvas |
|---|---|---|
| Add Dev/Constr/Rights, Edit, Delete (command bar) | `contractCommands` then `gatedContractCommands(writesDisabled)`; `writesDisabled = loading || !ready.contractForm || busy || writeInFlight` (Screen.tsx:352) | canvas `DisplayMode` disabled while `locContractScreenLoading`; permission via DataSourceInfo/RecordInfo (no equivalent, `serverEnforcedProvider` allows all) |
| Add Period / Edit / Delete period | `targetWritesDisabled` (needs only `ready.targets`) + `canAddPaymentTarget` / `canChangePaymentTarget` (Screen.tsx:1969-1992) | :1407-1431 |
| Contract Save | `!canSaveContractFromErrors || busy || !ready.contractForm` (Screen.tsx:1007) | Save needs `locContractDevCoCostsDirty` first |
| Rights Save | `busy || !ready.contractForm || !canSaveRightsContract` (:1270) | :3708 |
| Payment-target Save | `busy || !ready.targets || targetErrors.length > 0` (:1344) | |
| Payment-target Description | disabled when the contract already has a target; `maxLength 55` (:1352) | :2365, :2376 |
| Plan boxes | read-only (`disabled`) | `DisplayMode.View` :4436 |
| Total Costs "Calculated" box | read-only | DIVERGENCE: canvas editable (:5320-5352) |
| DevCo leaf checkbox | `disabled = !(totalCost > 0 && !used)`; `checked = selected || used` | `chb_..._CostssRow` |
| Reset-to-standard icon | `disabled = !standardAssumption.data` | CONTR-053: canvas has no such gate (live check open) |
| "Total cost of contract" box | `showTotalCostOfContract` | `Height` 80/0 :6126 |
| Panels | `keepOpenOnOutsideClick` on all three; Esc and X close | canvas overlays have no scrim click |
| Screen states | no project / not found / failed list read with no data -> EmptyState; list refetch failure keeps rows; supporting read failure -> banner `contracts-data-unavailable` and Add/Edit stay off | EXTRA (rule 19, D120 §4) |

### 1.3 Save paths and WRITE ORDER

**A. Create / edit Development or Construction contract** — `Screen.tsx:727 saveContractNow` -> `hooks.ts:248 useSaveContract` -> `data/contracts.ts saveContract` + `replaceDevCoLinks`.
1. Screen guards: no project -> silent return; `editing && !selectedContract` -> RECORD_GONE banner, panel closed, nothing sent (:731).
2. Panel closes FIRST (`setPanel("none")`, :752), status line shows "Saving Contract data...".
3. (CB-11, `CONTRACT_LINKS_WITH_PATCH`) for an EDIT of a non-rights contract the stored links are read in parallel with step 4 (hooks.ts:258-261).
4. `saveContract`:
   - EDIT: `updateRecordIfExists` = GET by primary key (`$select` key) then PATCH of 22 columns; no OwningBU bind; 404 -> `RecordGoneError` (nothing written). Wrapped by `costWrite("patchAbsolute")` (retry 429 and transient 5xx, once).
   - CREATE: POST `vsb_bopprojectscontractses` with `vsb_Project@odata.bind`, `owningbusinessunit@odata.bind` ONLY when `project.owningBusinessUnitId` is set (else a `[VSB]` warn line and the write goes ahead, contracts.ts:411-415, :540). `costWrite("create")` retries a 429 only. `createWithStableId` (client id, read-back on retry) is wired but `STABLE_CREATE_IDS = false` (leaseOpexFlags.ts:23), so the create is NOT idempotent.
   - Payload columns: name, project bind, description (trim), closing date (`dateOnly`, local parts), type, until/after type + Plan/Actual (only the selected one, other null), total type + Calculated/Overwrite (selected only), margin, margin type + % / fixed (selected only, null when Margin = No), total of contract, comment (trim), `is margin standard assumption`, `isstandardcontract = false`. `vsb_bopstandardassumptioncontract` is NOT written (canvas writes Blank(); WR-3 not applied, D120 §7).
5. `replaceDevCoLinks` (skipped for Project Rights): existing links = [] for a new contract, else the early read or `listDevCoLinks`; `planDevCoLinks`; CREATES first (`mapLimit` WRITE_CONCURRENCY, each `unwrap`ped, `costWrite("create")`, each with `vsb_BoPContract@odata.bind`, `vsb_Account@odata.bind`, optional `owningbusinessunit@odata.bind`); THEN DELETES (`deleteIfExists`, 404 = done, DELETE_CONCURRENCY). First failed create stops further creates, waits for in-flight ones, and no delete runs (contract keeps old + some new links).
6. Any failure of step 5 -> `ContractLinksError(savedId)` (hooks.ts:276); Screen stores `retryContractId`, shows "Error: BoP Contract could not be saved correctly. The contract itself was saved, but..."; panel REOPENS with the typed input (DIVERGENCE D120 §1); next Save sends `id = retryContractId` (update path, no OwningBU, no duplicate).
7. `onSettled` (not onSuccess): invalidates `contracts` + `devCoLinks` (CREATE: devCoLinks only marked stale, CB-12). Success: card expanded, Dev/Constr selection cleared (as canvas :7452-7496).
Not atomic (no changeset on the SDK): contract + N link writes are separate requests; documented in hooks.ts:239-247, D6.

**B. Project Rights contract** — same entry; `rightsContractPayload` writes 7 columns (name, project, description, closing date, type, total cost of contract, OwningBU on create); no links read/written; total typed as integer (`totalCostsOverwrite` stored in `vsb_totalcostofcontract`). Name is always `BoP RC-<code>-` (rewrites the stored name on edit).

**C. Payment target create/edit** — `saveTargetNow` (Screen.tsx:816) -> `savePaymentTarget`. Panel closes first. EDIT: existence GET + PATCH (5 columns, no OwningBU); CREATE: `Vsb_bopcontractspaymenttargetsesService.create` through `unwrap` + `costWrite("create")` (retry 429 only), bind `vsb_BoPProjectContract@odata.bind`, OwningBU when known. Invalidates only `paymentTargets`. Single request.

**D. Deletes**
- Contract: `deleteContract` -> `costWrite("delete")` -> `deleteIfExists` -> `deleteRecord` (checks the SDK result, rule 14 satisfied); 404 / `0x80040217` = success. Relies on the Dataverse cascade for payment targets and DevCo links (as the canvas, `:7795-7799`). `onSettled` refetches `contracts`, marks `paymentTargets`/`devCoLinks` stale (CB-12).
- Payment target: same chain via `deletePaymentTarget`; invalidates `paymentTargets`.
- Failure -> `handleError(..., "contractDelete"|"paymentTargetDelete")` -> "Error: BoP Contract [payment target ]could not be deleted correctly. <detail>" (EXTRA).
- DevCo link delete (inside A.5): `deleteIfExists` per link.

### 1.4 Reads

| Read | Function | `$select` | Filter | Paging / order |
|---|---|---|---|---|
| Contracts | `listContracts` | 22 columns (CONTRACT_SELECT) | `_vsb_project_value eq <guid>` and `statecode eq 0` | `fetchAll`, 500/page, cap 50 pages -> throws (D157). CONTR-005: canvas lists INACTIVE too (product question, D101) |
| Payment targets | `listPaymentTargets` | 7 | `lookupIn(contract ids)` (chunks of 40, shared 16-wide lane) and ACTIVE | `fetchAll`; sorted client-side by `createdon`. D101/D120 §7 product question (inactive) |
| DevCo links | `listDevCoLinks` | 3 | `lookupIn` ids + ACTIVE; rows with blank account dropped | same |
| DevCo CAPEX contracts | `listDevCoCapexContracts` | 3 | project + `vsb_costtype eq DevCo` + ACTIVE | |
| CAPEX cost rows | `listCapexCostRows` | 5 | `lookupIn(contract ids)` + ACTIVE, `maxPageSize 5000` | 2 hops |
| Chart of accounts | `listCapexAccounts({includeInactive:true})` | 6 | NONE (all states, canvas parity, 23 Nov 2026) | `vsb_number asc`; cached 30 min |
| BoP standard assumption(s) | `findBopStandardAssumption(s)` | 6 | country + technology + type(s) + ACTIVE | `createdon asc`; one request for both types (CB-13); cached 15 min. Source is Dataverse, canvas reads Fabric SQL (D2/D54) |
| Project extras | `useProjectExtras` | none (derived from the session project, OPT-02) or `loadProjectExtras` | | |
| Existence check (edit) | `updateRecordIfExists` | primary key only | `${primaryKey} eq <guid>` (hand-built string, guid-validated; shared client code) | maxPageSize 1 |

Every list read runs with `refetchOnMount: "always"` and `staleTime 0` (CONTR-010, canvas re-reads on every visit) except accounts (30 min), assumptions (15 min), extras (5 min).

### 1.5 Cache invalidations

| Trigger | Keys |
|---|---|
| Save EDIT | `contracts`, `devCoLinks` refetched |
| Save CREATE | `contracts` refetched; `devCoLinks` marked stale only (new id-set key read once) |
| Delete contract | `contracts` refetched; `paymentTargets`, `devCoLinks` marked stale |
| Save / delete payment target | `paymentTargets` only |
| Not invalidated by anything on this screen | `devCoCapexContracts`, `devCoCapexCosts`, `capexAccountsAll`, `bopStandardAssumptions` (the last is invalidated by Admin Contract by prefix) |
| Mutation keys | `["cost-write", projectId, "contracts"]` on all four mutations (CA-15) |

### 1.6 Switches, twins, divergences (with decision ids)

| Item | Where | Decision |
|---|---|---|
| `COST_WRITES_POLICY` (retry matrix) | leaseOpexFlags.ts | D165, T-11 |
| `STABLE_CREATE_IDS = false` (idempotent create) | leaseOpexFlags.ts:23 | D165 CB-14, "proposed, OFF until proven on DEV" |
| `CONTRACT_LINKS_WITH_PATCH`, `CONTRACT_KEYS_ONCE`, `BOP_ASSUMPTIONS_ONE_READ` | hooks.ts | D165 CB-11/12/13 |
| `READ_LANE`, `BOOT_PREFETCH_COST_READS` | readChunks.ts, costScreenPrefetch | NET-04/SCC-01 |
| `totalCostOfContractCanvasParity` | rules.ts:942 | D3 / C-6 |
| `visibleFieldErrorPanelWide` | rules.ts:1267 | D61 / CA-23 |
| `rightsTotalOutOfRange` | rules.ts:1062 | CONTR-090 |
| D-5 delete gating, D-4 blank messages, D-3 wrong-field message | rules.ts | D5, D4, D3 |
| DIVERGENCE tags: read-only Calculated box, recalc without date, picker start date (`vsb_startdate` fallback), stored closing type None shown as Plan | Screen.tsx:169, :1031, :1092 | D120 §9 |
| WR-3 lookup not cleared; `contractPayload` doc (contracts.ts:470-474) still says the Blank() is "copied unchanged" though the payload omits it | contracts.ts | D120 §7 (not applied) |
| Margin seed from Dataverse columns (each box its own column, fallback to the other) | Screen.tsx:395 | D2/D54, D100 |
| Edit opens `isMarginStandardAssumption` from `isstandardcontract` (always false once re-saved) | Screen.tsx:203 | CONTR-055, D100 (reproduced) |
| Inactive filters on 5 reads | data/contracts.ts | D101 / D120 §7 (proposed, not approved) |
| Note: no `*CanvasParity` twin for rights name on edit | rules.ts:1444 | "product question open", no decision id |

### 1.7 Project / session handling
- `ContractsScreen` is keyed by `projectId` (Screen.tsx:224): a project switch remounts the body, dropping panels/forms/selection (D120 §6). Mutation keys carry the project id (CA-15), so a write started on A still counts as "in flight" after leaving.
- The session project is read once per render (`useSession`); `project` is keyed per project id so a stale project cannot be mixed with a new `projectId`.
- `useProjectExtras` derives country/technology from the session project, else reads it (5 min).
- Failure after the screen was left goes to a toast (`useWriteFailureReport`).

### 1.8 Console traces (`[VSB]`)
No `console.*` in the section. All lines come from shared helpers: `fetchAll` (one DATA read line per read, with pages/rows/ms), `loggedCall` on every create/update/delete (`saveContract`, link creates, `deleteRecord`, `updateRecordIfExists` existence check + update), `queryLog` (ACTION per query/mutation), `warnNoOwningBusinessUnit` (trace + `logAction` warn, once per save for links), `sendWithPolicy` retry lines, `readChunked` lane line. Failures go through `unwrap`/`DataError` -> trace. Pinned by: UT-CONTR-235..238 (owner warning). Not pinned: the read/write lines of the contract section themselves (no `UT-REQLOG`-style test names the Contracts operations).

---------------------------------------------------------------------------------------------------

## 2. EXTRA IN CODE (no canvas source) and whether it is recorded

| # | Behaviour | Where | Recorded? |
|---|---|---|---|
| E1 | Difference-only DevCo link writes (creates before deletes, bounded pools, 404 = gone, duplicates removed) | contracts.ts:618, rules.ts:618 | D120 §2, 13-IMPROVEMENTS "Contracts ... DevCo links" **new** |
| E2 | Links to accounts the picker cannot show are never removed | rules.ts:629 | D120 §2 N1 (note: picker now lists inactive accounts, so this guard mainly protects accounts under the excluded root 10006 — comment in `replaceDevCoLinks` is stale) |
| E3 | `ContractLinksError` retry as an UPDATE; panel reopens with the typed values after a failed save | hooks.ts:276, Screen.tsx:802-810 | D120 §1, file 13 **fixed (DIVERGENCE)** |
| E4 | `updateRecordIfExists` guard (GET then PATCH) and `RecordGoneError` text | contracts.ts:547, 685 | D120 §3, file 13 **fixed** (NEEDS-LIVE-CHECK) |
| E5 | `queriesReady` gating of Add/Edit; banner when a supporting read failed | rules.ts:1285, Screen.tsx:342 | D120 §4, file 13 **new** |
| E6 | Touched-field error display | rules.ts:1258 | D61, CA-23 |
| E7 | Blank-required-field messages (description, closing date on Add, no DevCo account, payment %) | rules.ts:1006, 1165, 1199, 1373 | D4/D-4, D120 §9 |
| E8 | Write guard (`writeCommandsDisabled`, `useCostWriteInFlight`, `costWriteStatusLabel`, toast after leaving) | writeGuard.ts, Screen.tsx:344-354 | D58, CA-15, D60 |
| E9 | Selection kept when a card is picked during a delete | rules.ts:1557 | CA-17 |
| E10 | Delete error texts "could not be deleted correctly" | rules.ts:218-219 | D120 §8 **new** |
| E11 | Project switch remount | Screen.tsx:224 | D120 §6 **new** |
| E12 | Margin seed once per panel / not over typed margin; assumptions preloaded | rules.ts:1238, Screen.tsx:382 | D120 §7 |
| E13 | Standard assumption read from Dataverse (canvas: Fabric) and in ONE request for both types | contracts.ts:348-401 | D2/D54, CB-13 |
| E14 | Retry policy (`costWrite`), `createWithStableId`, `readChunked` lane, request counts reductions, `CONTRACT_KEYS_ONCE` | contracts.ts, hooks.ts | D165 (T-11, CB-11..14), D160/D162 perf wave; file 13 lines 81-99, 143, 1125-1130 |
| E15 | `ACTIVE` (`statecode eq 0`) on contracts, targets, links, DevCo contracts, cost rows | contracts.ts | D101, D120 §7 **proposed, not approved** |
| E16 | Warning trace for a create without owning BU | contracts.ts:411 | D120 RB-14 **new** |
| E17 | "Maximum 55 characters" note message (unreachable behind `maxLength`) | rules.ts:1410 | **NO entry** |
| E18 | Payment date matched after `trim()` (canvas matches the raw text; " 01/2026" is an error there) | rules.ts:1334 | **NO entry** (comment says only "Blank -> InputBlank...") |
| E19 | Payment-date check and closing-date picker use `vsb_projectstartdate ?? vsb_startdate`; canvas uses 'Project Start Date' only | data/project.ts:304 | Picker: D120 §9. **Payment-date validation: no entry** |
| E20 | Names built from the trimmed description (canvas: untrimmed) | rules.ts:1428, 1462 | Comment only ("deliberate, harmless divergence"); no decision id |
| E21 | Rights contract edit rewrites the stored name to `BoP RC-<code>-` | rules.ts:1444 | Comment "product question open"; no decision id |
| E22 | `inputDecimalText` / locale parse of every box | rules.ts:1668 | D88/D100, file 13 line 572 **fixed** |
| E23 | Account tree sorted `localeCompare` (no numeric collation) | rules.ts:542 | none |
| E24 | `isInteger` accepts embedded blanks (see R5) | domain/numeric.ts:49,111 | none |

---------------------------------------------------------------------------------------------------

## 3. RISKS AND CONVENTION CHECK (proved by reading; scenario given)

Convention pass (rules 1-23) on the section: `$select` on every read (yes); `unwrap` on every read/write (yes: `fetchAll`, `guardedCall`, link creates, payment-target create, `deleteRecord`; the contract create unwrap is inside `createWithStableId`); OwningBU bind on creates (yes when known, see R1); date-only through `dateOnly` (yes, `contractPayload` closing date; reads use local-part parsing); delete via `deleteRecord` (yes); load-error state (yes, EmptyState + banner); filters through `f.*` helpers (yes; one hand-built `${primaryKey} eq ${id}` in `updateRecordIfExists`, client.ts:493, with a `guid()`-validated id); aria-label/data-testid on controls (checked by gate, not re-audited); no bare `console.*` (yes).

Findings (ranked):

**R1 (Medium) Stale error banner stays after a successful retry or any later success.** `banner` is cleared only in `onCommand` (Screen.tsx:678). Scenario: a contract save fails (banner "Error: BoP Contract could not be saved correctly."), the panel reopens (E3), the user presses Save again and it succeeds: the red banner remains, because the retry goes through `PanelButtons`, not the command bar. Same after a successful Add Period / Edit / Delete of a target. No test asserts the banner clears (UT-CONTR-187/188 stop at the second `saveContract` call).

**R2 (Medium) Retry panel after `ContractLinksError` cannot untick accounts the failed save already linked.** `useAccountTree` is given `editingContractId: editing ? selectedContractId : undefined` (Screen.tsx:295). After a failed create, `editing` is false and `selectedContractId` is cleared, but the saved contract X now has partial links in `devCoLinks`. `applyUsage(…, undefined)` marks every account X linked as `used` by "another contract" (rules.ts:585), so those leaf boxes are disabled (`leafSelectable`), shown ticked, and the parent checkbox can be "locked". Scenario: create with accounts A and B, link B fails after A succeeded; panel reopens; the user wants to drop A: A's checkbox is disabled with the tooltip "Used in contract <this contract>". The retry can only add, not remove. Should use `retryContractId.current`. Untested.

**R3 (Medium) Create is not idempotent on a lost response.** `STABLE_CREATE_IDS = false` (leaseOpexFlags.ts:23) and `costWrite("create")` retries a 429 only. Scenario: the POST for a contract commits but the gateway answers 504; the screen reports a save error and reopens the panel (E3) with `retryContractId` unset (it is set only for `ContractLinksError`); Save again creates a second identical contract with its own links. Same for payment-target create (`createWithStableId` is not used there at all, contracts.ts:690). Known and switched off pending a DEV check (CB-14); no decision says who owns turning it on.

**R4 (Medium) Two users can claim the same DevCo account.** "Used" comes from the cached `devCoLinks` of the project loaded at mount (and refetched on mount only). `saveContractNow` / `replaceDevCoLinks` never re-reads the project's links before creating (a NEW contract reads nothing, contracts.ts:631). Scenario: users U1 and U2 both open Add Development Contract, both tick account X (unclaimed in both caches) and Save: X is linked to two contracts, and `applyUsage` then keeps the last claim only (`claim.set`, rules.ts:581), so one contract's claim is hidden and the account's DevCo total is counted twice in totals. Canvas has the same gap (collection read at OnVisible); no server uniqueness. Not recorded as a risk.

**R5 (Low-Medium) Numeric checks accept embedded whitespace.** `parseNumber` strips every whitespace after trim (domain/numeric.ts:49) and `isInteger` only rejects `.`/`,` (numeric.ts:111), so `validateCostField` and `validateRightsTotal` accept "1 5" or "1 000 000" and Save stores 15 / 1000000. Scenario: user types "1 5" in "Actual" intending a typo; no error, 15 is saved. Decimal validators (`isDecimal`) reject spaces, so the behaviour is inconsistent between fields. Canvas `IsInteger` is IsNumeric-based (not verified for embedded blanks). No test (`grep` found none). E24.

**R6 (Low-Medium) Payment-target Save silently does nothing when the contract left the list.** `saveTargetNow` starts `if (!selectedContract || !project) return;` (Screen.tsx:817). Scenario: another user deletes the contract; the list refetches on focus; the open Add Period panel's Save button is still enabled and does nothing: no banner, no close. The contract path handles the same case with RECORD_GONE (Screen.tsx:731). Untested.

**R7 (Low-Medium) `ContractLinksError` with a 403 is shown as "no permission to save this contract".** `handleError` checks `permissionMessage` first (Screen.tsx:708); `ContractLinksError` inherits `status` and `isForbidden` from the cause (contracts.ts:590). Scenario: a user may create contracts but not DevCo-cost link rows: the contract row is created, link create returns 403, the banner says they cannot save the contract, while the contract now exists and shows in the list; they retry (update path) and fail the same way. The accurate text (`savedButLinksFailed`) is shadowed.

**R8 (Low) Contracts and payment targets are created without an owning business unit when the project has none.** `warnNoOwningBusinessUnit` traces and the write goes ahead (contracts.ts:411, 540, 633, 680). CONVENTIONS rule 4 calls omission "the worst shape"; Generators (D121) and Add Cost (D158) REFUSE instead. Scenario: a project row with a blank owning BU: Contracts rows are created owned by the caller's unit and are invisible to BU-scoped colleagues. Canvas writes the (blank) project value, so this is parity; inconsistent with the app's later rule.

**R9 (Low) Description length is unbounded on the client.** The contract Description input has no `maxLength` (Screen.tsx:1011) while `vsb_description` is 512 and `vsb_comment` 512 (client caps comment at 255). Scenario: a 600-character paste gives a Dataverse 400 on Save, after the panel closed; the panel reopens with the raw error. Canvas has no cap either (only the payment-target boxes have 55).

**R10 (Low) Rights total accepts any integer including negatives and values beyond the decimal column.** `validateRightsTotal` (rules.ts:1054) is intentionally blocked only for non-integers (CONTR-090). Scenario: "99999999999999" passes, Save is enabled, Dataverse rejects `vsb_totalcostofcontract` (DecimalType) with a 400 after the panel closed; "-5" is stored. The Development/Construction total is bounded (each input 0..1e9, margin <= 100%), the rights total is not.

**R11 (Low) Stale `capexCosts` / link state while a panel is open.** Recalculation and the "used" flags come from the caches read when the screen mounted; a panel left open while a colleague changes CAPEX costs saves totals from old rows. Same as the canvas (OnVisible collections); no refresh on panel open.

**R12 (Low) Concurrent same-contract saves can duplicate link rows.** `replaceDevCoLinks` plans against one read; two tabs saving the same contract both see no link for account X and both create it (no unique constraint); the next save's `planDevCoLinks` removes the second row of the same account (rules.ts:630), so it self-heals.

**R13 (Low) Module-level mutable cache in a hook.** `extrasOf` (hooks.ts:133-137) mutates the module variable `lastExtras` during render, so two simultaneous callers with different country/technology flip the identity every render. Only one caller on this screen; harmless today.

**R14 (Info) `roundUpClean` differs from `RoundUp` for noise under 1e-6.** `roundUp(round(x, 6))` (rules.ts:866): a total of 1234.0000004 stores 1234 (Power Fx stores 1235). Deliberate; pinned by UT-CONTR-014.

**R15 (Info) `saved.id` is trusted from a PATCH answer.** `useSaveContract` passes `saved.id` (hooks.ts:267) as the link parent for an EDIT; the id comes from the PATCH response body mapped by `toContract`. If the host returned an empty body the link plan would bind `/vsb_bopprojectscontractses(undefined)`. The Screen hedges (`saved?.id ?? selectedContract?.id`, :795) but the hook does not use `write.id`. Not seen failing; no test of a bodyless PATCH answer.

Not findings (checked): double-click Save (panel closes and `busy` flips in the same discrete event; button disabled), project switch mid-save (keyed remount; write keys per project; failure goes to a toast), `toISOString` (not used), money rounding in `round` (half-away, tested), payment-date overflow on day 29-31 (cannot create a false accept), decimal-comma parsing (validators run on the same locale as `num()`).

---------------------------------------------------------------------------------------------------

## 4. TEST COVERAGE MAP

### 4.1 Rule / path -> test ids
| Area | Tests |
|---|---|
| `buildAccountTree`, `applyUsage`, `applySelection` | UT-CON-001..013 |
| picker rows, parent check, toggle | UT-CON-012a..012m, UT-CONCHECK-001..006 |
| closing split, partition, blanks, December | UT-CON-014..019, UT-CONTR-OPT-001, UT-CONTR-209/210 |
| totals (calculated / overwrite / margin / canvas twin) | UT-CON-020..031, UT-CONTR-010..015 |
| cost, description, margin validation | UT-CON-032..035, UT-CONTR-020..021 |
| Save gate vs errors | UT-CON-036..043, UT-CONTR-248..250, UT-CONTR-OPT-003/004 |
| rights total / gate / name | UT-CONTR-022..024, 030, UT-CONTR-142 |
| touched-field errors | UT-CONTOUCH-001..007, UT-CONPANEL-001..010 |
| `queriesReady`, gating of commands | UT-CONTR-195..198, UT-CONTR-190..193, UT-CONTRACTS-NOSPIN-001..015, UT-CONTRACTS-FLIGHT-001 |
| payment date / percent / note | UT-CON-044..056 |
| names, titles, currency | UT-CON-057..064, UT-CONTR-251..264 |
| commands, D-5 twin | UT-CON-065..068 |
| selection, Add Period gates, descriptions | UT-CONTR-040..053, UT-CONTR-110..122, UT-CONTRACTS-SEL-001..013 |
| panel resets, margin, comment counter | UT-CONTR-060..063, 130..137, UT-CONTR-223..225, 233, UT-CONTR-219..222 |
| card figures and formats | UT-CONTR-001..009, UT-CONTR-101..105, UT-CONTR-205..207, UT-CONTR-228..231 |
| payload shape | UT-CW-001..005, UT-CONTR-080..083 |
| writes: guard, create-with-id, links diff, policy | UT-CONTR-180..184, UT-CONTRDVOPT-001..003, UT-CONTR-160..169b, 217/218, UT-CONTRB2-010..013, UT-COSTPOLICY-040..046 |
| owner warning | UT-CONTR-235..238 |
| reads | UT-CONTR-239..247, UT-CONTRB2-001..005, UT-CONTR-212, UT-CONTR-OPT-002..006, UT-CONTR-150/151 |
| hooks: save/delete invalidation, early links read | UT-CONTR-170..174, UT-CONTRHOOK-001..024, UT-PROJEXTRAS-OPT-020..024 |
| save UX: retry, refuse on gone, scrim | UT-CONTR-187..189, 199, 200, 226, 227, UT-CONTR-211 (project switch) |
| render cost | UT-CONTRACTS-FE-001..004 |

### 4.2 No test, or happy-path only
1. **`contractPayload` column gating** (Plan vs Actual, Calculated vs Overwrite, % vs fixed, Margin = No -> nulls, `isstandardcontract=false`, trimmed description/comment): UT-CW-001..005 pin only the BU bind, project bind, date and update-without-bind. Switching a radio could leave a stale value in the other column unnoticed. `rightsContractPayload` is pinned (UT-CONTR-080).
2. **`savePaymentTarget` payload**: no test pins the columns, trims, bind name `vsb_BoPProjectContract@odata.bind`, OwningBU on create only, or the returned mapping on create (only 429/503/403 retry cases and the BU warning).
3. **Banner clearing** after a successful retry or after any later success (R1).
4. **Retry panel after `ContractLinksError`**: the `used` flag of the contract's own partial links (R2); the 403 text (R7).
5. **`saveTargetNow` when the contract left the list** (R6); `saveContractNow` with no project.
6. **Stale-claim race** (R4): no test of two contracts claiming one account.
7. **Embedded whitespace / `+` sign / "1 000"** in integer fields (R5); `validateRightsTotal` with a locale.
8. **Contract Description / Comment length vs Dataverse caps** (R9): UT-CON-056 covers the NOTE cap only.
9. **`validatePaymentDate` trimmed input** (E18) and the `vsb_startdate` fallback (E19).
10. **`useSaveContract` link read in parallel (CB-11) when the PATCH answers without a body** (R15).
11. **Delete of a contract with payment targets / links** (cascade assumed; no test of a refused cascade or of the dialog text change).
12. **Console lines of this section** (read/write/retry): no `UT-REQLOG`-style test names the Contracts operations; only the owner warning is pinned.
13. **`STABLE_CREATE_IDS = true` through the Screen** (UT-CONTRDVOPT-001..003 test the data function with the switch on; the shipped value is off and the Screen path with a reused id is untested).
14. **`closingTypePatch`** "after Actual" and Edit-with-stored-None branches (only three cases in UT-CONTR-060); `nextPeriodDescription` with a description of 55 characters or two " - " separators.
15. **`sortContracts` / `buildAccountTree` ordering under a non-English collation** (`localeCompare`, no locale given).
16. **Dead/oracle exports with no production caller**: `visibleFieldErrorPanelWide`, `rightsTotalOutOfRange`, `totalCostOfContractCanvasParity`, `costsUntilClosing`, `costsAfterClosing`, `canSaveContract` (rights path only) — kept as twins on purpose; flagged so they are not mistaken for live rules.
