# Contracts (Edit Costs -> Contracts): regression report, static phase (2 Dec 2026)

**Scope.** The canvas Contracts screen (`Contracts Screen.pa.yaml`, 7,831 lines, solution 1.21.709, plus `App.pa.yaml` and the `cmp_*` / `fn_*` components it uses) against `ProjectCosts-CodeApp/src/features/cost/contracts/` and the data modules behind it.
**Code state:** `7819a07` (on DEV since 02.12.2026 17:59). **Environment read:** VSBCloud_Dev, read only.
**What this is NOT yet:** a runtime regression. No browser run of either app has happened (see section 6). Every status below comes from reading the code and the YAML.

Companion files in this folder: `RULEMAP-contracts.md` (242 rule rows, three parts), `CONTRACTS-CODE-INVENTORY-2026-12-02.md` (every rule, write order, switch, extra, risk and test gap of the code), `CONTRACTS-SERVER-AND-TESTS-2026-12-02.md` (tables, columns, server effects, live DEV data shape, the existing test catalogue).

## 1. Method and confidence

Five read-only readers: three covered the canvas YAML by line range (each rule: live Power Fx quoted, code location, test ids, status), one inventoried the code, one read the Dataverse side and the test catalogue (DEV queries were aggregates only). Commented-out formulas were listed apart and not counted (CONVENTIONS rule 10).
**Verified by hand by me** (read the code and the canvas lines myself): items marked **[V]** below. Everything else is the readers' reading and should be treated as a lead until a browser run or a unit test confirms it.

## 2. Counts (readers' own, 242 rules)

| Status | Part 1 | Part 2 | Part 3 | Total |
|---|---|---|---|---|
| Matched | 48 (+3 with a minor gap) | 59 | 58 | 165 (+3) |
| Divergent | 20 (14 marked, 6 recorded in D120 §7 / D101 without a code marker) | 15 | 20 (12 marked, 8 not) | 55 |
| Missing in code | 1 | 2 | 3 | 6 |
| Extra in code | 0 | 2 | 1 | 3 |
| Unclear | 7 | 0 | 3 | 10 |

The code inventory adds 24 behaviours without a canvas source, 15 risks, 16 test gaps; 92 exported rule functions, 5 writes over 3 tables, 9 feature switches, 374 tests in 26 files.
**Baseline run today:** the 32 existing Contracts-related test files pass, 379 tests (`src/features/cost/contracts` and `src/data/contract*`), and the whole suite passes except the two known canvas-identity findings (waiver in `02-OPEN-DECISIONS.md` §18-21).

## 3. Findings that change what a user sees or what is stored (ranked)

Marked **[V]** = I confirmed it in the code (and in the canvas where stated).

1. **Total Costs radio does not reset the other box [V].** Canvas `rad_Contracts_RightPanel_NewEdit_TotalCosts.OnChange` (yaml 5429): choosing Calculated does `Reset(...TotalCosts_Overwrite)`, choosing Overwrite does `Reset(...Calculated)`, then `Select(but_..._Recalculate)`. The code (`Screen.tsx:1086`) only changes the type. A value typed into the Overwrite box and then abandoned by switching to Calculated stays in the form and can be saved. Needs a browser test to see the stored result.
2. **Payment date is trimmed before the format check [V]** (`rules.ts:1334`). `" 05/2026"` passes; the canvas (per reader) rejects it. The code also shows a "blank" message the canvas never shows, and a start day of 31 rolls into the next month. Extra, no decision entry.
3. **Numbers with inner spaces are accepted [V]** (`numeric.ts:49` strips every space, `isInteger` goes through `parseNumber`): `"1 5"` is read as 15 and saved. Whether the canvas `Value("1 5")` agrees is not verified. `"5."` passes `isDecimal` but `parseNumber` rejects it, so the user sees the range message and Save stays blocked (reader, C2-006).
4. **The standard-assumption link is never cleared on update [V in the code].** The docstring at `contracts.ts:471` says the canvas writes `'BoP Standard Assumption Contract': Blank()`; the payload does not carry the column. Effect on an edit of a standard contract: the flag is lost on Save (the test catalogue lists this as an uncovered behaviour).
5. **Margin = No with a bad percentage** (C-6, D3): the code fixes the canvas total (`rules.ts:927`, marked SOURCE DEFECT, `…CanvasParity` twin). Stored totals differ from the canvas until D3 is signed off.
6. **Rights contract name on edit** (`rules.ts:1444`): the canvas writes `BoP RC-<id>-<stored description>`, the code `BoP RC-<id>-`. Marked SOURCE DEFECT (D100) but no `CanvasParity` twin.
7. **Four reads filter `statecode eq 0`** where the canvas has no state filter (`contracts.ts:172, :202, :245, :317`): the Add Period gate, the DevCo "used" marks, the Plan figures. In D120 §7, but no DIVERGENCE comment at the sites.
8. **Owning business unit is sent on create only** (`contracts.ts:510, 530, 676`); the canvas re-sends it on every save and OPEX does too (reader, C2-017).
9. **A new contract starts clean** in the code; the canvas copies the previously selected card's figures into its locals first (C1-020, stale-local behaviour). **Card order** (`rules.ts:1581`) sorts by option value with a description tie-break; the canvas `Sort(..., 'Contract Types')` may sort by label (C1-033, unclear).
10. **Create retried after a lost response duplicates the contract** (`leaseOpexFlags.ts:23`, `STABLE_CREATE_IDS` false); payment-target creates never use the stable-id path (R3). Two users can claim the same DevCo account (no re-read before create, the canvas has the same gap).
11. **Banner and retry-panel behaviour:** the error banner clears only on a command-bar click (`Screen.tsx:678`); after a link failure the retry panel marks the contract's own partial links as "used by another contract" (`Screen.tsx:295`); a 403 on the link step reads "no permission to save this contract" though the contract was saved (`Screen.tsx:708`); saving a payment target does nothing, silently, if the contract has left the list (`Screen.tsx:817`).
12. **Smaller:** saved payment target is not selected after create (C2-019); no error under the Calculated total box (C2-082, C3-002); save-error Notify text lacks "Internal error: originated on <Source>. Message: ..." (`rules.ts:1945`); `App.ConfirmExit` not honoured on the Contracts panels; card caption tooltips (`Tooltip: =Self.Text`) missing (`Screen.tsx:1927-1949`); Add Period rounds its sum to 6 decimals where the canvas compares the raw sum (`rules.ts:1817`); closing date shows "-" for a blank and uses the browser locale; Notes and Comment test ids are not the canvas control names (rule 16 gap); the "Total cost of contract" box for a Fixed Value margin is shown in the code but has height 0 in the extracted YAML (6131), while file 13 says hidden: only a live-canvas run can settle it.

## 4. Server side (from the DEV read, 2 Dec 2026)

- Tables written: `vsb_bopprojectscontracts`, `vsb_bopcontractspaymenttargets`, `vsb_bopcontractsdevcocosts`. Read only: the account list, CAPEX contracts and costs, project, country. The canvas margin seed reads Fabric SQL; the code app reads `vsb_bopcontractsstandardassumptions` (D2).
- **No flow, plugin, business rule or calculated column fires on these tables.** Deleting a contract cascades to its payment targets and DevCo links. Two alternate keys exist (contract + payment-target description; account + contract on DevCo links) that no code path or test checks. The six cost columns are integers; payment date is at most 8 characters; Dataverse limits (description 512, comment 512, period note 100) are looser than the canvas ones.
- **DEV data:** 314 contracts (299 standard created by a plugin, 308 Development, 3 Construction, 3 Rights), 5 payment targets, 678 DevCo links, 309 contracts without a payment target. One stored contract has a blank closing date and one Development contract has no DevCo link (both would fail canvas validation); two Rights contracts share a name, one name has a trailing space, project names are not unique.
- **Candidate test projects (names only):** rich: "Tanya test 12-11" (4 contracts including 2 Rights, 3 payment targets, 22 DevCo links), add "Tanya Test 26-11" for a Construction contract; small: "Test Project 11-11".

## 5. Test coverage

- 108 functional cases exist (`FT-CONTR-Contracts-2026-11-04.xlsx`, `…Run3-2026-11-06.xlsx`): 91 Pass, 6 Blocked (five role cases and case 053), 11 Not Run. **Run 3 was a read-through, not a live run.** The catalogue predates D120 and the 23 Nov inactive-account change; about 14 behaviours have no case (alternate keys, editing a standard contract, stale-row and diff-write guards among them).
- Unit gaps named by the inventory: `contractPayload` column gating (the nulling of Plan / Actual / Overwrite / margin columns), the `savePaymentTarget` payload, error-banner clearing, the retry panel, the Contracts console lines, the spinner texts for payment target and rights saves.

## 6. The runtime regression: what is needed and what is not yet done

Not run, because it cannot be started from here without you:
1. **Sessions.** The saved sign-ins (`e2e/.auth/canvas.json`, `codeapp.json`) are from 2 Nov and will have expired. They are refreshed by `npm run e2e:auth:canvas` and `npm run e2e:auth:codeapp`, which open a browser for a person (MFA by hand).
2. **A running code app:** `pa app run` (or `npm run dev` plus `pac code run --appUrl http://localhost:3000`), and the `apps.powerapps.com/.../app/local?...` URL it prints.
3. **A Contracts manifest.** The parity harness has manifests for `land-lease` and `opex` only; `npm run parity:gen` drafts one from the canvas YAML, and the 242 rows above feed its scenarios. The first run is one screen, end to end, shown to you before more is added (E2E-PARITY-PROMPT section 6).
4. **Inputs (E2E-PARITY-PROMPT, "inputs the user supplies each time"):** the test account and role, the Canvas Cost-app link, the test project (named above; its id goes in an environment variable only, never in a file), and whether the write flows may run. They create and delete `PW-` contracts on DEV (`PARITY_WRITE=1`), including payment targets and DevCo links, and a failed cleanup has to be swept.
5. **Order:** Canvas first (it is the reference), then the code app, then the comparison. Fabric SQL parts (the margin seed) are marked not tested.

## 7. Proposed next steps (none started)

1. Run the browser phase as above on the small project first, read-only lanes, then the write lanes.
2. Turn the confirmed mismatches into decision entries (or fixes, if you decide) one by one. Nothing here has been changed in code.
3. Add the unit tests named in section 5 for the paths that are only reasoned about today.
