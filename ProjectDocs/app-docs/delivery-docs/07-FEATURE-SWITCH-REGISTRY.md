# 07 - Feature switch registry

Status date: 30 Nov 2026 (code at the working tree of branch `RounakDev1`, after `9daa343`).
Source of truth is the code. Every default below was read from the source today, not from a document.
All paths are under `ProjectCosts-CodeApp/src/` unless they start with `ProjectDocs/`.

## 1. Count at a glance

| Item | Count |
|---|---|
| Code switches listed in sections 3.1 to 3.8 (boolean or mode, one row each) | **138** |
| Shipping ON (the new, optimised or guarding path is active) | **106** |
| Shipping OFF (the old behaviour ships; the new path is built but not used) | **32** |
| Numeric tuning values that act as a rollback (section 4, not counted above) | 6 |
| Runtime, data-driven toggles (environment variables, session flag; section 5, not counted above) | 3 |
| Switch-like constants that do nothing (section 6, not counted above) | 4 |

How the counts were made:
- A flag object member counts once (for example `GENERATORS_PERF` has 18 members and counts 18).
- `CHECKLIST_TRACKINGS_ONCE`, `CHECKLIST_BACKFILL_GUARD` and `CHECKLIST_BACKFILL_TOGETHER` are the same switches as three members of `CHECKLIST_PERF` and are counted once.
- The same applies to the boot and entry-prefetch constants and their object members.
- `REVENUE_PRICE.lookup` is a two-value mode, counted as ON because the new rule (`yearCurve`) ships.
- `startupFlags.envVarsBlockFirstPaint` ships `false`, which IS the new path (the old value was `true`), so it counts as ON.
- `NEW_TASK_DEFAULT_ACTIVE` and `SEED_INFLATION_START_YEAR` ship `false` and are counted OFF; `false` there means "as the live canvas".

Status words used in the tables:
- **approved** - a product decision is recorded in the log.
- **built, not approved (ON)** - ships ON; no product-owner sign-off is recorded. Per `ProjectDocs/app-docs/delivery-docs/decisions/17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md`, no approval is recorded for D38, D39, D41 to D45, D51, D56, D62 to D80 and D115 to D165 as a whole.
- **proposed, not approved (OFF)** - built, ships OFF, needs a product decision.
- **OFF awaiting probe** - ships OFF until a DEV probe or a measured capture passes.

"Test" column: the unit-test id family found in the test file that flips the switch. Where no test names the switch, the cell says "not found by name".

## 2. Rules that apply to every switch

- There is **no runtime toggle** for any code switch. A switch is a constant in source. Changing it is a code change (section 7).
- Every switch keeps the old code path in the tree (`CONVENTIONS.md` rule 15: a live product decision, not dead code). Setting it back to its old value is the rollback.
- Do not flip or remove a switch without reading its decision in `ProjectDocs/app-docs/02-OPEN-DECISIONS.md` first.
- Tests flip switches with a setter or a `vi.mock`; they never change the shipped value.
- Flag objects that hold a `*_ALL_OFF` twin (`GENERATORS_PERF_ALL_OFF`, `CHECKLIST_PERF_ALL_OFF`, `FINANCE_PERF_ALL_OFF`, `CAPEX_OPT_ALL_OFF`) give "today's behaviour before the work" for tests and for a one-line rollback.

## 3. The registry

### 3.1 Add Cost from Table and CAPEX (21)

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `BULK_SAVE` | `data/addCostSheet.ts:676` | ON | D51 | Add Cost from Table Save writes through native `CreateMultiple` and `UpdateMultiple`, run as a concurrent graph | OFF: the per-row legacy save returns (about 10 s for 70 rows instead of about 2 s) | built, not approved (ON) | UT-ACSHEET-BULK-* (`data/addCostSheet.bulk.test.ts`) |
| `DEFER_CONTRACT_DELETES` | `data/addCostSheet.ts:321` | ON | D51 section 11.14 | Save returns before the contract deletes (server cascade) finish; they finish in the background | OFF: Save waits for the cascade (about 5 s longer) | built, not approved (ON) | UT-ACSHEET-BULK-* |
| `DEFER_COST_DELETES` | `data/addCostSheet.ts:339` | ON | D51 section 11.15 | The deletes of cleared cells also finish in the background; totals are reconciled if one fails | OFF: Save waits for those deletes | built, not approved (ON) | UT-ACSHEET-BULK-* |
| `DEEP_INSERT_NEW_CONTRACTS` | `data/addCostSheet.ts:361` | OFF | D76 | New contracts are created with their cost rows in one deep-insert request | ON: fewer hops on a save with new contracts; the host forwarding nested arrays and client-minted ids is unproven | proposed, not approved (OFF); needs a live DEV run and sign-off | UT-ACDEEP-* (`data/addCostSheet.deep.test.ts`) |
| `TUNED_CHUNKING` | `data/bulkSend.ts:128` | ON | D75 | Bulk requests use the tuned split (min chunk 10, 8 in parallel, write gate 24) | OFF: `LEGACY_BULK_TUNING` exactly | built, not approved (ON); provisional until measured | UT-BULKCHUNK-* (`data/bulkTuning.test.ts`) |
| `CHANGED_COLUMNS_ONLY` | `features/cost/add-costs-from-table/savePlan.ts:143` | ON | D75 | A contract update sends only the changed columns plus the total | OFF: every contract column is sent. ON diverges only under concurrent edits: column-level last writer wins | built, not approved (ON) | UT-ACSAVE-* (`savePlan.test.ts`) |
| `CANVAS_PARITY_DELETION` | `features/cost/add-costs-from-table/Screen.tsx:74` | ON | not found as a D-number; recorded as bug A-1 in `ProjectDocs/instructions/KNOWN-RISKS-AND-DECISIONS.md` and referenced in D51 | Removing a contract from the sheet deletes its whole cost history, as the canvas does | OFF: `planContractDeletions` spares contracts that carry past-year costs and reports it. Do not flip without the client | **approved** (client confirmed; real incident behind the guards) | not found by flag name; `planContractDeletions` is covered in UT-ADDCOST-* (`add-costs-from-table/rules.test.ts`) |
| `BACKGROUND_SAVE` | `features/cost/costing/backgroundSave.ts:56` | OFF | D77 | Add Cost Save navigates back at once and finishes in the background | ON: the user sees DEVEX/CAPEX before Dataverse has the rows; on a failure the sheet edits are gone | proposed, not approved (OFF); product decision | UT-ACBG-* (`Screen.background.test.tsx`, `backgroundSave.test.ts`) |
| `PANEL_BULK_SAVE` | `data/capexWrites.ts:171` | ON | D56 | The CAPEX Add/Edit Cost panel Save and Delete use the bulk path | OFF: the per-row path as before D56 | built, not approved (ON) | not found by name; `planPanelCostWrites` in UT-CAPEXSAVE-* (`capex-costs/savePlan.test.ts`) |
| `SKIP_UNCHANGED_COSTS` | `data/capexWrites.ts:178` | ON | D56 section 3 | The panel bulk path skips a month whose stored amount equals the new one | OFF: every month is written | built, not approved (ON) | not found by name; UT-CAPEXSAVE-* |
| `CAPEX_OPT.HOLD_TAB_FOR_DEFERRED_DELETES` | `data/capexOptFlags.ts:45` | ON | D165 (CA-03) | Browser asks before the tab closes while deferred deletes run | OFF: no prompt | built, not approved (ON) | UT-CA03-* (`data/pendingDeletes.hold.test.ts`) |
| `CAPEX_OPT.CAPEX_PATCH_BOOK` | `data/capexOptFlags.ts:46` | ON | D165 (CA-05) | After a paid toggle, panel save or delete the cached CAPEX book is patched, not reloaded | OFF: awaited whole-book reload | built, not approved (ON) | UT-CAPEXPATCH-* (named in D165 section 7) |
| `CAPEX_OPT.ADDCOST_LEAN_REFRESH` | `data/capexOptFlags.ts:47` | ON | D165 (CA-06) | After an Add Cost Save the not-shown project Summary totals are marked stale, not read twice | OFF: `refetchType: "all"` | built, not approved (ON) | in `data/costBook.dvopt.test.ts` family; id not checked |
| `CAPEX_OPT.SPV_MAPPING_SHARED` | `data/capexOptFlags.ts:48` | ON | D165 (CA-08) | SPV/DevCo mapping read is shared and kept 5 minutes | OFF: read each time | built, not approved (ON) | UT-SPVMAP-* |
| `CAPEX_OPT.COMMENTS_WITH_PAYMENTS` | `data/capexOptFlags.ts:49` | ON | D165 (CA-09) | Comment threads are requested in the same wave as the payments | OFF: one wave after the book | built, not approved (ON) | in `data/costBook.dvopt.test.ts`; id not checked |
| `CAPEX_OPT.COMMENT_DELETES_OVERLAP` | `data/capexOptFlags.ts:50` | ON | D165 (CA-15) | The comments panel deletes run 4 at a time before creates and edits | OFF: one after another | built, not approved (ON) | not found by name |
| `CAPEX_OPT.WTG_COUNT_STANDARD_ONLY` | `data/capexOptFlags.ts:51` | ON | D165 (CA-16) | Active-WTG count is read only when a per-WTG standard contract can use it | OFF: read on every CAPEX tab visit | built, not approved (ON) | not found by name |
| `CAPEX_OPT.PANEL_STABLE_ID` | `data/capexOptFlags.ts:52` | OFF | D165 section 3 (CA-07) | A new CAPEX contract and its month rows are created under client-made ids that survive a retry | ON: needs proof the host honours a client primary key on a plain POST, and fix QA-02 (a retry after shortening the schedule keeps stale month rows) | OFF awaiting probe (DEV check and QA-02 fix) | UT-CAPEXSTABLE-* (`data/capexWrites.dvopt.test.ts`) |
| `CAPEX_OPT.PANEL_CHANGED_CONTRACT_COLUMNS` | `data/capexOptFlags.ts:53` | ON | D165 (CA-12) | A CAPEX Edit sends the changed contract columns, not the whole bag | OFF: whole bag | built, not approved (ON) | UT-CAPEXSTABLE-* family; id not checked |
| `SMALL_FIXES.CAPEX_KEEP_COMMENT_DOTS` | `data/smallFixesFlags.ts:30` | ON | none in the decision log; bottleneck programme T-E06 (SCC-16), `ProjectDocs/app-docs/13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md` | CAPEX grid keeps the previous category's comment dots while the next loads | OFF: dots vanish on every category change | built, not approved (ON) | not found by name |
| `READ_LANE` | `data/readLaneFlags.ts:11` | ON | none in the decision log; bottleneck programme T-C05 (NET-04) | Id-chunk reads of the Cost core go through one 16-wide lane (`READ_LANE_WIDTH`) | OFF: the old unbounded `Promise.all` at every adopted site | built, not approved (ON); width to be calibrated by probe P-4 | UT-READLANE-* (`data/readChunks.test.ts`) |

### 3.2 Contracts (3)

All three live in `data/leaseOpexFlags.ts` (dvopt Batch 2, D165). `COST_WRITES_POLICY` and `COST_READS_RETRY`, which also cover Contracts, are listed in 3.3.

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `CONTRACT_LINKS_WITH_PATCH` | `data/leaseOpexFlags.ts:51` | ON | D165 (CB-11) | A Contracts edit reads the DevCo links beside the contract save | OFF: reads them after the save | built, not approved (ON) | UT-CONTRHOOK-* (`features/cost/contracts/hooks.batch2.test.tsx`) |
| `CONTRACT_KEYS_ONCE` | `data/leaseOpexFlags.ts:52` | ON | D165 (CB-12) | A Contracts create or delete invalidates payment-target and link reads without refetching the old id-set key | OFF: the old key is refetched too | built, not approved (ON) | UT-CONTRHOOK-* |
| `BOP_ASSUMPTIONS_ONE_READ` | `data/leaseOpexFlags.ts:53` | ON | D165 (CB-13) | Development and Construction BoP standard assumptions are one request | OFF: two requests | built, not approved (ON) | UT-CONTRB2-* (`data/contracts.batch2.test.ts`) |

### 3.3 OPEX and Land Lease (13)

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `LEASE_WRITE_PARALLEL` | `data/landLease.ts:610` | ON | D160 section 6 (OPT-10) | A Land Lease plan's writes run in tiers; independent allocation writes of one op side by side | OFF: the legacy one-by-one loop. ON: after a failed allocation write, same-tier siblings may have landed | built, not approved (ON) | UT-LLWRITE-* (`data/landLease.writes.test.ts`) |
| `OPEX_IMPORT_PARALLEL` | `data/periodWrites.ts:773` | ON | D160 section 6 (OPT-11) | OPEX standard import creates the rows after the first through a bounded pool | OFF: one request after another. ON changes the creation order of an imported chain (the canvas reads "last created row" in `startDateDefault`; the code app does not) | built, not approved (ON) | not found by name |
| `GONE_AS_DONE_LEASE_OPEX` | `data/leaseOpexFlags.ts:19` | ON | D165 (CB-03) | A delete answering 404 or `0x80040217` counts as done in Land Lease and OPEX deletes | OFF: a 404 fails the plan | built, not approved (ON) | UT-LLDVOPT-* (`data/landLease.dvopt.test.ts`) |
| `LEASE_GUARD` | `data/leaseOpexFlags.ts:20` | ON | D165 (CB-01) | A Land Lease update first reads the row ids and refuses the save, writing nothing, if a row is gone | OFF: unguarded PATCH, which can re-create the row as an orphan | built, not approved (ON) | UT-LLDVOPT-* |
| `OPEX_GUARD` | `data/leaseOpexFlags.ts:21` | ON | D165 (CB-01) | Same guard for OPEX updates | OFF: unguarded PATCH | built, not approved (ON) | UT-COSTGUARD-* (named in D165 section 7) |
| `COST_REFRESH_ON_FAILURE` | `data/leaseOpexFlags.ts:22` | ON | D165 (CB-02) | The cost book refreshes on every outcome of a Land Lease / OPEX write; the standard import decides "already imported" from a fresh read | OFF: success-only refresh, cached-book check | built, not approved (ON) | UT-REFRESHFAIL-* (named in D165 section 7) |
| `STABLE_CREATE_IDS` | `data/leaseOpexFlags.ts:23` | OFF | D165 section 3 (CB-14) | A header create carries a client-made id kept across a retry, so a create that landed but looked failed cannot duplicate | ON: needs a DEV check that the host accepts a client primary key on a plain create | OFF awaiting probe | UT-STABLEID-* (named in D165 section 7); `data/contracts.guard.test.ts` |
| `COST_READS_RETRY` | `data/leaseOpexFlags.ts:47` | ON | D165 (CA-11, T-14) | The four main Cost reads retry a transient failure (never a 403 or other 4xx) | OFF: no retry; one failure shows "Cost data is unavailable" | built, not approved (ON) | UT-COSTPOLICY-* (`data/periodWrites.test.ts`) |
| `LEASE_TIER_WIDER` | `data/leaseOpexFlags.ts:48` | ON | D165 (CB-07) | The D118 follower start-date updates share one write tier | OFF: one period write per tier | built, not approved (ON) | UT-LLWRITE-* |
| `OPEX_BOOK_REUSES_CATALOGUE` | `data/leaseOpexFlags.ts:49` | ON | D165 (CB-08) | The OPEX book takes sub-account names from the cached catalogue | OFF: reads `vsb_opexsubaccounts` itself | built, not approved (ON) | UT-COSTWAVE-OPT-* (`data/costReadPath.waves.test.ts`) |
| `OPEX_WRITES_TOGETHER` | `data/leaseOpexFlags.ts:50` | ON | D165 (CB-09) | Independent awaits in the OPEX writes start together | OFF: one after the other | built, not approved (ON) | UT-PWOPEX-* (`data/periodWrites.opex.waves.test.ts`) |
| `LEASE_LEAN_RELOAD` | `data/leaseOpexFlags.ts:54` | ON | D165 (CB-15) | A Land Lease write reloads the book in the background and leaves the OPEX book keys alone | OFF: awaited reload of both | built, not approved (ON) | UT-LLDVOPT-* |
| `COST_WRITES_POLICY` | `data/leaseOpexFlags.ts:55` | ON | D165 (T-11 adoption) | Single-row writes of Land Lease, OPEX and Contracts go through `sendWithPolicy` | OFF: the plain call, no retry | built, not approved (ON) | UT-COSTSTACK-* (`data/costWrite.stacking.test.ts`), UT-CONTRB2-* |

### 3.4 Revenues, Finance, Production, Milestones, General Data (15)

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `REVENUE_PERF.parallelVolumeWrites` | `data/revenuesFlags.ts:34` | ON | D136 | A contract Save sends the contract write, then deletes stored hedge volumes as one concurrent group, then creates new volumes as one group | OFF: one request after another. ON: if one row of a group fails, the other rows of that group are still sent | built, not approved (ON) | UT-REVPERF-* (`features/pm/revenues/writePerf.test.ts`) |
| `REVENUE_PERF.wideCreateGroup` | `data/revenuesFlags.ts:35` | ON | D146 | The create group of new volumes goes 16 wide instead of 8 | OFF: the D136 plan (8 wide). Read only while `parallelVolumeWrites` is ON | built, not approved (ON) | UT-REVPERF-* |
| `REVENUE_PRICE.lookup` | `data/revenuesFlags.ts:52` | `"yearCurve"` | D155 | Seeds the Add Revenue Contract standard price from the COD year's price-curve row, else the nearest year | `"canvasParity"`: the 1.21.753 canvas as shipped (takes the last table row outside Italy). Flag to the product owner before using it | built, not approved (ON); reverses the 17 Nov canvas-parity answer; owner sign-off open (HP-5) | not found by name |
| `SEED_INFLATION_START_YEAR` | `features/pm/revenues/rules.ts:3147` | OFF | D33 / extract Y:6711-6760 (decision id for the live-canvas choice: not found) | Seeds a new revenue contract's Inflation Start Year from the standard assumption | ON: restores the 1.21.709 extract's seed. OFF is the live canvas (empty, "YYYY" hint) | OFF by choice (live-canvas parity) | UT-REV-* (`features/pm/revenues/rules.test.ts`) |
| `financePerf.parallelReads` | `data/financeFlags.ts:37` | ON | D137 | Finance inputs read no longer waits for categories; CAPEX cost chunks read together; project states cached | OFF: the earlier sequential reads | built, not approved (ON) | UT-FINPERF-* (`features/pm/finance/perf.test.ts`) |
| `financePerf.lazyReads` | `data/financeFlags.ts:38` | ON | D137 | CAPEX total and active turbine count are read only while a card or panel that shows them is open | OFF: read on every visit | built, not approved (ON) | UT-FINPERF-* |
| `financePerf.targetedReload` | `data/financeFlags.ts:39` | ON | D137 | A write reloads only the reads it can change | OFF: reload the whole screen | built, not approved (ON) | UT-FINPERF-* |
| `financePerf.concurrentWrites` | `data/financeFlags.ts:40` | ON | D137 | Independent rows of one save go out together; visit seeds are one job | OFF: one by one | built, not approved (ON) | UT-FINPERF-* |
| `financePerf.wideGroups` | `data/financeFlags.ts:41` | ON | D149 | Tranche Save group goes 16 wide | OFF: 8 wide | built, not approved (ON) | UT-FINPERF-* |
| `financePerf.changedRowsOnly` | `data/financeFlags.ts:42` | OFF | D165 section 3 (PA-03) | A tranche Save writes only repayment and step-up rows whose values differ | ON: unchanged rows are not PATCHed, so their `modifiedon` and audit history stop moving (a divergence from the canvas `ForAll(Patch)`) | proposed, not approved (OFF); needs product approval | UT-FINROWS-* (`features/pm/finance/rules.changedRows.test.ts`) |
| `financePerf.bulkSchedules` | `data/financeFlags.ts:43` | OFF | D137 | Repayment schedule and step-up margins go through `CreateMultiple` / `UpdateMultiple` from `BULK_MIN_ROWS` (5) rows | ON: only after the live DEV probe has passed, with the result recorded in the decision log | OFF awaiting probe | UT-FINPERF-* |
| `PRODUCTION_WIDE_GROUPS` | `features/pm/production/rules.ts:1398` | ON | D145 | The Production Save's write group is sent 16 wide | OFF: 8 wide. ON carries a 429 risk not yet looked for on DEV | built, not approved (ON) | UT-PRODSAVE-* (`features/pm/production/saveWidth.test.ts`) |
| `PRODUCTION_GENERATION_WAVES` | `features/pm/production/rules.ts:1625` | ON | D135 | The first save's standard-contract generation sends its independent creates together in waves | OFF: one write per round trip | built, not approved (ON) | UT-PRODPLAN-* (`features/pm/production/generationWaves.test.ts`) |
| `MILESTONES_REPRICE_TOGETHER` | `features/pm/milestones/milestonesPerfFlags.ts:13` | ON | D165 (PB-12) | When FID moves, generator-type updates are one concurrent group (8) and price-ladder reads run side by side | OFF: one after the other | built, not approved (ON) | UT-MSTONE-DVOPT-* (`data/milestones.reprice.test.ts`) |
| `GD_CANCEL_REUSES_CACHE` | `features/pm/general-data/gdPerfFlags.ts:13` | ON | D165 (PB-15) | The gate-cancellation step of a cluster change reads gate settings from the Check List's cache when fresh | OFF: always reads gate rows and Entra. Applies only while `CHECKLIST_PERF.scopedGates` is ON | built, not approved (ON) | UT-GDDVOPT-* (`features/pm/general-data/hooks.dvopt.test.tsx`) |

### 3.5 Generators (28)

`GENERATORS_BULK` (D115) and `GENERATORS_DELETE` (D116) carry a rule in their own file: a flag becomes `true` only after its own DEV check, as a one-line change in its own commit with the result in the decision log. Setting it back to `false` is the rollback.

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `GENERATORS_BULK.allocations` | `data/generatorsBulkFlags.ts:19` | OFF | D115 | Land Lease allocation rows through `createMany` / `updateMany` | ON: bulk Dataverse writes for allocations | OFF awaiting probe (never run on DEV) | UT-GENBULK-* (`data/generatorsBulk.test.ts`), UT-GEN-2xx |
| `GENERATORS_BULK.status` | `data/generatorsBulkFlags.ts:20` | OFF | D115 | The Generators status writes through bulk | ON: bulk status writes | OFF awaiting probe | UT-GENBULK-* |
| `GENERATORS_BULK.applyAll` | `data/generatorsBulkFlags.ts:21` | OFF | D115 | The "apply to all" writes through bulk | ON: bulk apply-all | OFF awaiting probe | UT-GENBULK-* |
| `GENERATORS_BULK.turbines` | `data/generatorsBulkFlags.ts:22` | OFF | D115 | Turbine (generator in project) creates and updates through bulk | ON: bulk turbine writes | OFF awaiting probe | UT-GEN-2xx (`features/pm/generators/bulkTurbines.test.ts`) |
| `GENERATORS_BULK.replace` | `data/generatorsBulkFlags.ts:23` | OFF | D115 | Replacing generators of a project in one pass | ON: bulk replace | OFF awaiting probe | UT-GENBULK-* |
| `GENERATORS_BULK.createRollback` | `data/generatorsBulkFlags.ts:24` | OFF | D115 section 9.3 | Removes the rows a failed bulk create left behind | ON: the screen rolls back a partly-saved create (the canvas leaves it) | OFF awaiting probe | UT-GENBULK-* |
| `GENERATORS_DELETE.tieredDeletes` | `data/generatorsDeleteFlags.ts:33` | ON | D116 (DEL-1) | Leaf-row deletes run 16 at a time; cascade-locking deletes 4 at a time | OFF: one group at limit 8 (the shape before the tiers). Provisional until a timed DEV test | built, not approved (ON) | UT-DELFLAG-* (`data/generatorsDeleteFlags.test.ts`), UT-GEN-9xx |
| `GENERATORS_DELETE.verifyDeletes` | `data/generatorsDeleteFlags.ts:34` | OFF | D116 | Reads a `confirm` delete back after it was sent (`DeleteNotConfirmedError`) | ON: truthful delete check, one extra read | OFF awaiting probe (its DEV check) | UT-DELFLAG-* |
| `GENERATORS_DELETE.parentOrder` | `data/generatorsDeleteFlags.ts:35` | OFF | D116 (DEL-4) | Deletes rows that share a parent one after another (`serialKey`) | ON: safer against lock contention, slower. Needs a timed DEV test | OFF awaiting probe | UT-DELFLAG-* |
| `GENERATORS_DELETE.guardedUpdates` | `data/generatorsDeleteFlags.ts:36` | OFF | D116 (DEL-7a) | Generators updates that must not re-create a deleted row use the guarded form | ON: a stale update is refused ("not saved, reload") | OFF awaiting probe | UT-DELFLAG-* |
| `GENERATORS_PERF.targetedReload` | `data/generatorsPerfFlags.ts:114` | ON | D141 | A save reloads only the queries it can change | OFF: reload all Generators queries | built, not approved (ON) | UT-GENPERF-* |
| `GENERATORS_PERF.gateByList` | `data/generatorsPerfFlags.ts:115` | ON | D141 | First view waits only for what the list shows; the catalogue and costs load when a panel opens | OFF: all 16 reads gate the screen | built, not approved (ON) | UT-GENPERF-* |
| `GENERATORS_PERF.prefetch` | `data/generatorsPerfFlags.ts:116` | ON | D141 | Reads that depend only on the project id start before the screen mounts | OFF: reads start on mount | built, not approved (ON) | UT-GENPERF-* (`app/generatorsBoot.test.ts`) |
| `GENERATORS_PERF.parallelChunks` | `data/generatorsPerfFlags.ts:117` | ON | D142 | Id-chunk loops of turbine and model reads run through the shared concurrency gate | OFF: one chunk after another | built, not approved (ON) | UT-GENPERF-* (`data/generators.chunks.test.ts`) |
| `GENERATORS_PERF.readsByProject` | `data/generatorsPerfFlags.ts:118` | OFF | D142 | Turbines are read by project, not by type ids | ON: needs a DEV probe that the server returns the same rows (`GENERATORS-READ-PERF-DEV-PROBE.md`) | OFF awaiting probe | UT-GENPERF-* |
| `GENERATORS_PERF.optimisticToggle` | `data/generatorsPerfFlags.ts:119` | OFF | D143 | The status toggle updates the screen at once and rolls back on failure | ON: shows the new status before the save landed (a divergence from the canvas) | proposed, not approved (OFF) | UT-GENPERF-* |
| `GENERATORS_PERF.persistCatalogue` | `data/generatorsPerfFlags.ts:120` | OFF | D142 | The orderable catalogue is kept across sessions (IndexedDB, 12 h, stale-while-revalidate) | ON: can show a stale catalogue for one read | proposed, not approved (OFF) | UT-GENPERF-* |
| `GENERATORS_PERF.relaneWrites` | `data/generatorsPerfFlags.ts:121` | ON | D144 | Add PV Module, Add Individual Generator, Add WTG Type and the status toggle put independent writes into one `together()` wave | OFF: one wave after the other. ON: a failure inside the wave lets the wave finish | built, not approved (ON) | UT-GENLAT-* (named in D144) |
| `GENERATORS_PERF.replaceLanes` | `data/generatorsPerfFlags.ts:122` | ON | D144 | Replace Generator Type / PV Module read in fewer waves and delete and create siblings in one wave each | OFF: today's plans | built, not approved (ON) | UT-GENLAT-* |
| `GENERATORS_PERF.trimReload` | `data/generatorsPerfFlags.ts:123` | ON | D144 | After a save, the Milestones, General Data and session copies of the project are marked stale, not fetched | OFF: fetched | built, not approved (ON) | UT-GENLAT-* |
| `GENERATORS_PERF.wideGroups` | `data/generatorsPerfFlags.ts:124` | ON | D144 | Default `together()` group width 8 to 16 | OFF: 8 wide. Delete tiers (16 / 4) unchanged | built, not approved (ON) | UT-GENLAT-* |
| `GENERATORS_PERF.deleteReadWaves` | `data/generatorsPerfFlags.ts:125` | ON | D160 section 7 (OPT-15) | WTG / PV type delete reads its inputs as a dependency graph (4 to 3 waves, 5 to 3) | OFF: the staged reads | built, not approved (ON) | UT-GENWAVE-OPT-* |
| `GENERATORS_PERF.countryFromSharedList` | `data/generatorsPerfFlags.ts:126` | ON | D160 section 7 (OPT-07a) | Country name and ISO currency come from the shared countries list (30-minute cache) | OFF: a single-row country read after the project read. ON: a country edit shows up to 30 minutes late | built, not approved (ON) | UT-GENPERF-* |
| `GENERATORS_PERF.flowBesideReads` | `data/generatorsPerfFlags.ts:127` | OFF | D165 section 3 (PA-05) | A delete/replace of a type with an open permission request starts the cancellation flow and the Identify reads together | ON: the flow may run before the Identify reads finish (the plan is still built only after both settle; D97 order kept) | OFF awaiting owner decision | UT-GENFLOW-* (named in D165 section 7) |
| `GENERATORS_PERF.productionLeanReload` | `data/generatorsPerfFlags.ts:128` | ON | D165 (PA-08) | Production save does not re-read the yields the roll-up just read | OFF: every job reloads `productionAll` | built, not approved (ON) | UT-GENPERF-* family; id not checked |
| `GENERATORS_PERF.turbinesRefetchOnce` | `data/generatorsPerfFlags.ts:129` | ON | D165 (PA-09) | Adding, deleting or replacing a type reloads the turbines once, after the types | OFF: both at the same time | built, not approved (ON) | UT-GENPERF-* family; id not checked |
| `GENERATORS_PERF.typeReadsLean` | `data/generatorsPerfFlags.ts:130` | ON | D165 (PA-10) | Id-only type and turbine reads select only what they use; Finance reuses the warmed types list | OFF: the full lists | built, not approved (ON) | UT-GENPERF-* family; id not checked |
| `GENERATORS_PERF.omGuardOneRead` | `data/generatorsPerfFlags.ts:131` | OFF | D165 section 3 (PA-15) | A type's O&M guard is one read filtered through the cost's device-type lookup | ON: only after a DEV probe shows the navigation-path filter returns the same answer (a safety guard must not fail open, QA-03) | OFF awaiting probe | UT-GENPERF-* family; id not checked |

### 3.6 Check List (15)

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `CHECKLIST_BULK.materialise` | `data/checklistBulkFlags.ts:9` | OFF | D138 | First visit to a cluster copies the default templates as one `CreateMultiple` | ON: one bulk create instead of N creates (8 in flight). Ships OFF until the D138 DEV test | OFF awaiting probe | UT-CHKPERF-* (`features/pm/checklist/checklistBulk.perf.test.ts`) |
| `CHECKLIST_PERF.targetedReload` | `data/checklistPerfFlags.ts:96` | ON | D150 | A job writing only `vsb_projectchecklists` rows reloads the cluster's rows only | OFF: every job reloads `checklistWriteKeys` | built, not approved (ON) | UT-CHKPERF-* (`checklistPerf.test.ts`) |
| `CHECKLIST_PERF.earlyRows` | `data/checklistPerfFlags.ts:97` | ON | D150 | Cluster rows are read in parallel with the gates and their Entra lookups | OFF: after them | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.earlyVisit` | `data/checklistPerfFlags.ts:98` | ON | D150 | The visit's own work (Draft back-fill, template copy) starts before the gates answer | OFF: after the gates | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.prefetchCopy` | `data/checklistPerfFlags.ts:99` | ON | D150 | The template copy reads ahead (templates cached 30 s; approval settings read while the copy writes; "Move to next cluster" warms the next cluster) | OFF: read when the visit and reload ask | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.wideCopy` | `data/checklistPerfFlags.ts:100` | ON | D150 | Template creates of a first visit are one group 16 wide | OFF: 8 wide | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.longPeopleCache` | `data/checklistPerfFlags.ts:101` | ON | D156 | An Entra answer is reused for 30 minutes (`PEOPLE_FRESH_LONG_MS`) | OFF: 30 seconds. ON: a mail changed in Entra is seen at the next Refresh or after 30 min | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.scopedGates` | `data/checklistPerfFlags.ts:102` | ON | D156 | Gate settings are cached by country and technology, not per project | OFF: one entry per project | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.sharedStates` | `data/checklistPerfFlags.ts:103` | ON | D156 | Project states come from the shared 30-minute cache | OFF: a read per project and visit | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.quietFocus` | `data/checklistPerfFlags.ts:104` | ON | D156 | The reference reads are not refetched when the window regains focus | OFF: every stale query refetches on focus | built, not approved (ON) | UT-CHKPERF-* |
| `CHECKLIST_PERF.completeCopy` | `data/checklistPerfFlags.ts:105` | ON | D158 (finding #3) | A visit to a cluster that has rows but misses some templates completes the copy (only a cluster nobody has worked on, not Completed) | OFF: the canvas rule (copy only into an empty cluster). A behaviour change, not a speed switch | built, not approved (ON); a divergence from the canvas | UT-CHKPERF-* |
| `CHECKLIST_PERF.trackingsOnce` (= `CHECKLIST_TRACKINGS_ONCE`) | `data/checklistPerfFlags.ts:72` | ON | D165 (PB-13) | `prepareCluster` reuses the trackings the screen read at most 2 s earlier | OFF: a second list read per cluster visit | built, not approved (ON) | UT-CHKDVOPT-* (`features/pm/checklist/hooks.dvopt.test.tsx`) |
| `CHECKLIST_PERF.backfillGuard` (= `CHECKLIST_BACKFILL_GUARD`) | `data/checklistPerfFlags.ts:73` | ON | D165 (PB-14) | Before the Draft back-fill PATCHes trackings, one key-only read finds which still exist; a vanished tracking is not re-created | OFF: unguarded sequential upserts (can bring back an orphan) | built, not approved (ON) | UT-CHKDVOPT-* |
| `CHECKLIST_PERF.backfillTogether` (= `CHECKLIST_BACKFILL_TOGETHER`) | `data/checklistPerfFlags.ts:74` | OFF | D165 section 3 (PB-14, QA-07) | The guarded back-fill's seven writes go out as one concurrent group | ON: the server flow sees an unordered stream on `vsb_projectstatetrackings`; switch ON only after a DEV run with the server flows on. Effective only while `backfillGuard` is ON | OFF awaiting probe | UT-CHKDVOPT-* |
| `SCOPE_ID_MEMO` | `data/checklistPeople.ts:39` | ON | D160 section 7 (OPT-24) | The Check List scope row id is kept for the people-cache window (30 min); only a found id is kept | OFF: one read per call. ON: a scope row deleted and re-created inside the window shows at the next Refresh | built, not approved (ON) | not found by name |

### 3.7 Admin (14)

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `ADMIN_OPT.CLEANUP_RESILIENT` | `data/adminFlags.ts:45` | ON | D165 (AD-01) | The CAPEX forecast clean-up retries throttled rows, continues past a failed row, and reports landed / failed counts ("a rerun is safe") | OFF: the fail-fast pools of before | built, not approved (ON) | UT-ADCLEAN-* (`data/adminCapexAccounts.cleanup.test.ts`) |
| `ADMIN_OPT.ADMIN_DELETE_ALREADY_GONE_OK` | `data/adminFlags.ts:46` | ON | D165 (AD-05) | An admin per-row delete answering 404 / `0x80040217` counts as done | OFF: such a delete fails the save | built, not approved (ON) | UT-CLIENTGONE-* (named in D165 section 7) |
| `ADMIN_OPT.ADMIN_HAS_CONTRACTS_POOL` | `data/adminFlags.ts:47` | ON | D165 (AD-03) | "Has contracts" reads of the CAPEX tree go out at most 6 at a time (`HAS_CONTRACTS_POOL_WIDTH`) | OFF: all at once | built, not approved (ON) | UT-ADCAPEX-* |
| `ADMIN_OPT.ADMIN_GATES_NARROW_RELOAD` | `data/adminFlags.ts:48` | ON | D165 (AD-06) | The Project Gates Active pill reloads only the slice it changed | OFF: full dataset chain after every click | built, not approved (ON) | UT-ADGATE-* |
| `ADMIN_OPT.ADMIN_NO_REDUNDANT_EXISTS` | `data/adminFlags.ts:49` | ON | D165 (AD-08) | The second write of a create-then-update pair does not read back the row just created | OFF: guarded update with its existence read | built, not approved (ON) | UT-ADMINPOL-* family; id not checked |
| `ADMIN_OPT.ADMIN_SCOPE_READS_ONCE` | `data/adminFlags.ts:50` | OFF | D165 section 3 (AD-09, AD-12); D160 section 10 skipped it on purpose | Costs settings read each table once per scope (active and inactive OPEX rows in one read; CAPEX hierarchy from the shared chart) | ON: the active and hidden OPEX reads would fail together; needs the owner to reverse D160 section 10 | OFF awaiting owner decision | UT-ADCOST-ONCE-* (`data/adminCost.scope.test.ts`) |
| `ADMIN_OPT.ADMIN_CASCADE_INVALIDATE` | `data/adminFlags.ts:51` | ON | D165 (AD-11) | Deleting a standard DEVEX cost or standard BoP contract also marks the project caches its server plug-in changes as stale | OFF: only the standard-assumption keys | built, not approved (ON) | UT-ADCLEAN-* family; id not checked |
| `ADMIN_OPT.ADMIN_HAS_CONTRACTS_NO_FOCUS` | `data/adminFlags.ts:52` | ON | none in the decision log; bottleneck programme T-C04 (SAD-06) | The advisory "has contracts" checks do not re-run when the tab becomes visible again | OFF: the global focus refetch | built, not approved (ON) | not found by name |
| `SMALL_FIXES.GATES_TRACE_ONCE` | `data/smallFixesFlags.ts:27` | ON | none in the decision log; bottleneck programme T-D04 (RND-09) | Admin Project Gates traces a failed load once per distinct error, from an effect | OFF: traced inside render | built, not approved (ON) | UT-ADGATE-9xx (`admin-gates-approvals/Screen.test.tsx`) |
| `SMALL_FIXES.DEFAULT_CHECKLISTS_REFS_PARALLEL` | `data/smallFixesFlags.ts:28` | ON | none in the decision log; bottleneck programme T-E05 (SAD-02) | Check List Settings locks and clusters reads start in the same wave as the tab list | OFF: they wait for the tab list | built, not approved (ON) | UT-ADCHK-9xx (`admin-default-checklists/Screen.test.tsx`) |
| `SMALL_FIXES.CLEANUP_UNLOAD_GUARD` | `data/smallFixesFlags.ts:29` | ON | none in the decision log; bottleneck programme T-B07 (SAD-05) | The CAPEX Accounts clean-up holds the browser "leave this page?" prompt while it runs | OFF: no prompt | built, not approved (ON) | UT-ADCAPEX-9xx (`admin-capex-accounts/Screen.test.tsx`) |
| `GATES_REUSE_PEOPLE` | `data/adminGatesApprovals.ts:491` | ON | D160 section 10 (OPT-17c) | A gates dataset reload reuses Portfolio Manager names already resolved | OFF: a fresh Graph lookup on every reload. ON: a name or mail changed in Entra stays until the cache entry drops (page reload, about 5 min after leaving) | built, not approved (ON) | UT-ADGATE-OPT-* (`data/adminGatesApprovals.opt.test.ts`) |
| `INCLUDE_INACTIVE_STANDARD_CONTRACTS` | `features/admin/admin-contract/rules.ts:175` | ON | D153 (SOURCE DEFECT fix kept) | Inactive standard contracts are listed and count toward the limit of 10 (canvas parity), with an "Inactive" badge | OFF: not a tested alternative; this is a canvas-parity constant | built, not approved (ON) | UT-ADCONTR-* (`admin-contract/rules.test.ts`) |
| `NEW_TASK_DEFAULT_ACTIVE` | `features/admin/admin-default-checklists/rules.ts:410` | OFF (`false`) | D18 (a) | New Check List tasks default to INACTIVE, as the canvas does | ON: new tasks default to Active | **approved** (kept by product decision) | UT-ADCHK-* (`admin-default-checklists/rules.test.ts`) |

### 3.8 Boot, retry and request policy (29)

| Switch | File:line | Default now | Decision | What it does | Effect of flipping | Status | Test |
|---|---|---|---|---|---|---|---|
| `RETRY_POLICY_V2` | `data/requestFlags.ts:13` | ON | D165 (OR-01, T-10) | Status-based retry: classes from the HTTP status, exponential backoff with jitter; bulk writes retry only a 429; a DELETE also retries a bare 503; the query client waits with jitter. 429 waits about 1, 2 then 4 s | OFF: the previous rules exactly (`legacyRetryDelay`, `legacyDeleteRetryDelay`, TanStack default). A 503 is then never retried | built, not approved (ON) | UT-RETRYV2-*, UT-PROVRETRY-* (`app/Providers.retryDelay.test.ts`) |
| `REQUEST_DEADLINES` | `data/requestFlags.ts:20` | OFF | D165 section 3 (CA-02, T-12) | `sendWithPolicy` races each attempt against a deadline (a read throws a retryable timeout, a write throws `UnknownOutcomeError`) | ON: deadline values are not calibrated; a deadline frees a gate slot while the request still runs (QA-13) | OFF awaiting probe (calibrate from a DEV capture, probe P-5) | UT-PROVRETRY-*, UT-PLAN-9xx (see section 6 for what this switch really reaches) |
| `GLOBAL_GATE` | `data/requestFlags.ts:26` | OFF | D165 section 3 (WE-03, T-13) | Each `sendWithPolicy` attempt takes a slot of the global request gate (ceiling 40, write lane 24) | ON: caps in-flight requests, but only for calls that go through `sendWithPolicy` | OFF awaiting probe (calibrate from a capture, probe P-4) | UT-BULKPOL-* (`data/bulkSend.policy.test.ts`) |
| `POLICY_CLIENT_WRITES` | `data/requestFlags.ts:36` | ON | D165 (T-11) | `data/client.ts` `deleteRecord` and `updateRecordIfExists` go through `sendWithPolicy` | OFF: sends as before T-11 (no retry, no extra log line) | built, not approved (ON) | UT-CLIENTPOL-* (`data/client.policy.test.ts`) |
| `POLICY_PLAN_WRITES` | `data/requestFlags.ts:39` | ON | D165 (T-11) | The plan engine's create, update, delete, guarded update and `verifyGone` reads go through the policy | OFF: as before T-11 | built, not approved (ON) | UT-PLANPOL-* (`data/executePlan.policy.test.ts`) |
| `POLICY_BULK_TRANSPORT` | `data/requestFlags.ts:42` | ON | D165 (T-11) | Add Cost / CAPEX bulk transport, per-row upsert fallback, deep insert and per-row writes after a 501 go through the policy | OFF: as before T-11 | built, not approved (ON) | UT-BULKPOL-*, UT-GENBULKPOL-* |
| `POLICY_VERIFY_READS` | `data/requestFlags.ts:45` | ON | D165 (T-11, CA-17) | Reads made inside a write path (phase-0 verify, per-row guard, 404 read-back, Generators `readExisting`) go through the policy | OFF: as before T-11 | built, not approved (ON) | UT-BULKPOL-*, UT-PLANPOL-* |
| `POLICY_ADMIN_WRITES` | `data/requestFlags.ts:48` | ON | D165 (T-11) | `adminRowWrites` creates, updates and deletes go through the policy (CAPEX clean-up keeps its own retry) | OFF: as before T-11 | built, not approved (ON) | UT-ADMINPOL-* (`data/adminRowWrites.policy.test.ts`) |
| `PLAN_SHAPE_CHECKS` | `data/writePlan.ts:88` | ON | D165 (WE-06, T-15) | `executePlan` refuses a malformed plan before sending anything (`PlanShapeError`) | OFF: those shapes fail one step at a time while the plan runs | built, not approved (ON) | UT-PLAN-950 (`data/executePlan.shape.test.ts`) |
| `PLAN_PERMISSION_LOOKUP` | `data/writePlan.ts:89` | OFF | D165 section 3 (WE-07) | `writeErrorMessage` finds a 403 inside a `PlanError` cause chain and shows the permission sentence | ON: changes a visible message; the owner must approve the new refused-write text | OFF awaiting owner decision | UT-PLANWRITE-* (`data/usePlanWrite.test.ts`) |
| `OWNER_BIND_GUARD.refuseCreateWithoutOwner` | `data/ownerBindGuard.ts:25` | ON | D158 (finding #4); CONVENTIONS rule 4 | Refuses a whole plan before any request when a project-scoped create has no owning-business-unit bind | OFF: the create goes out without the bind and the row can become invisible to colleagues. Needs a DEV pass on every project-scoped screen | built, not approved (ON); a divergence from the canvas | UT-OWNER-* (`data/ownerBindGuard.test.ts`) |
| `BOOT_PREFETCH_SCREEN_READS` (`bootDvopt().prefetchScreenReads`) | `data/bootDvoptFlags.ts:31` | ON | D165 (PB-03) | A deep link to a PM screen also starts that screen's first reads in the boot prefetch | OFF: only the session project | built, not approved (ON) | UT-BOOT-SCREENS-* (`app/bootPrefetch.screenReads.test.ts`) |
| `COUNTRIES_ONE_KEY` | `data/bootDvoptFlags.ts:32` | ON | D165 (PB-06) | Project Overview's country list and the user's country-to-BU map share one `vsb_countries` read | OFF: each keeps its own read | built, not approved (ON) | UT-COUNTRIES-OK-* (`data/countries.oneKey.test.ts`) |
| `CURRENT_USER_BY_ENTRA` | `data/bootDvoptFlags.ts:33` | OFF | D165 section 3 (PB-07) | Declared only; the filter could not be proven from the repo. **Nothing reads it** | none today | OFF awaiting probe; not implemented (section 6) | not found by name |
| `ENV_VARS_TOGETHER` | `data/bootDvoptFlags.ts:34` | OFF | D165 section 3 (PB-08, QA-09) | Environment-variable values are read at the same time as the definitions (filtered by schema name) | ON: only after a DEV check of the by-name filter, because `vsb_EnvironmentName` decides the Production console gate (D164). **The doc comment above the constant says "default ON"; the code says `false`, and D165 section 3 says OFF. The code is what ships.** | OFF awaiting probe | UT-BOOTENV-* (`data/project.envVarsTogether.test.ts`) |
| `PM_PROJECT_ROW_SHARED` | `data/bootDvoptFlags.ts:35` | ON | D165 (PB-10) | Planning and Grid Operator read the project row under one query key | OFF: two keys | built, not approved (ON) | not found by name |
| `PLANNING_CREATE_ONCE` | `data/bootDvoptFlags.ts:36` | ON | D165 (PB-05) | Planning `OnVisible` seeds run through a once-per-project guard (one in flight, a re-check before create, no second create) | OFF: seeds run in every query-function run | built, not approved (ON) | UT-PLANSEED-* (`features/pm/planning/seedOnce.test.tsx`) |
| `GENERATORS_WARMUP_LAZY` | `data/bootDvoptFlags.ts:37` | OFF | D165 section 3 (PA-11, PB-09) | The 10 to 13 Generators warm-up reads (1.5 s after any PM screen opens) start only on hover/focus of the Generators nav entry or after a 20 s idle delay (`GENERATORS_WARMUP_IDLE_MS`) | ON: a trade-off with first paint; owner decides after a measured capture | OFF awaiting probe (measured capture) | UT-GENPERF-* (`app/generatorsWarmup.lazy.test.tsx`) |
| `startupFlags.envVarsBlockFirstPaint` | `app/startupFlags.ts:17` | OFF (`false` is the new path) | D119 | The shell and first screen do not wait for the two environment-variable reads | `true`: the shell shows "Please wait..." until both reads finish (the old behaviour) | built, not approved (ON, counted ON) | UT-BOOT-* (`app/bootPrefetch.test.ts`) |
| `startupFlags.bootPrefetch` | `app/startupFlags.ts:26` | ON | D119 | The screen chunk and first reads start at once from the URL, before React mounts (`app/bootPrefetch.ts`) | `false`: they start only after session, environment variables and project have loaded | built, not approved (ON) | UT-BOOT-* |
| `startupFlags.parallelUserLookups` | `app/startupFlags.ts:42` | ON | D119 | The signed-in user's lookups run in parallel and request only the roles the badge reads, by name | `false`: five dependent round trips reading every role (106 rows in DEV) | built, not approved (ON) | UT-BOOT-* family; id not checked |
| `BOOT_PREFETCH_COST_READS` (`entryPrefetch().costReads`) | `data/entryPrefetchFlags.ts:24` | ON | none in the decision log; bottleneck programme T-C01 (SCC-01) | A deep link, reload or new tab to a Cost screen also starts that screen's first reads in the boot prefetch | OFF: only the session project and the chunk | built, not approved (ON) | UT-BOOT-COST-* (`app/costScreenPrefetch.boot.test.ts`) |
| `BOOT_PREFETCH_PM_EXTRA_SCREENS` | `data/entryPrefetchFlags.ts:25` | ON | none in the decision log; bottleneck programme T-C02 (SPB-02) | The same prefetch for Production, Revenues and the Finance reference reads. Needs `BOOT_PREFETCH_SCREEN_READS` too | OFF: those screens start no boot reads | built, not approved (ON) | UT-BOOT-* |
| `BOOT_PREFETCH_ADMIN_CHUNK` | `data/entryPrefetchFlags.ts:26` | ON | none in the decision log; bottleneck programme T-C03 (BND-17) | An admin deep link starts the admin screen's chunk beside the session read (a download only) | OFF: the chunk waits for the route | built, not approved (ON) | UT-BOOT-* |
| `INTENT_PREFETCH_CHUNKS` | `data/entryPrefetchFlags.ts:27` | ON | none in the decision log; bottleneck programme T-C03 (SPA-09) | Hovering or focusing a navigation rail entry starts that screen's chunk (no Dataverse request) | OFF: the chunk starts when the route needs it | built, not approved (ON) | UT-INTENT-* (`app/intentPrefetch.test.tsx`) |
| `INTENT_PREFETCH_DATA` | `data/entryPrefetchFlags.ts:28` | OFF | none in the decision log; bottleneck programme T-C03 (SPA-09) | The same hover or focus also starts the screen's first reads (bounded, traced) | ON: adds Dataverse traffic the owner has not approved | proposed, not approved (OFF) | UT-INTENT-* |
| `ONE_PERSON_CACHE` | `data/personCache.ts:38` | ON | D165 (PB-16); D160 section 8 | One Entra person store for Team, the Check List and General Data | OFF: one store per screen; General Data reads Entra uncached | built, not approved (ON) | UT-PERSON-DVOPT-* (`data/personCache.shared.test.ts`) |
| `PM_ROW_ONLY_PROJECT_LOAD` | `data/project.ts:180` | ON | D160 section 9 (OPT-01) | A PM route's session project loads from the project row alone (1 request, cluster-state name from the row's formatted value); `/costs/*` keeps the full load | OFF: the full 4-request load for every route | built, not approved (ON) | UT-PROJLOAD-OPT-* (`data/projectLoad.pm.test.ts`) |
| `REFERENCE_GC` | `data/queryPolicy.ts:20` | ON | D165 / D162 (rule C6) | Fixed-key reference lists keep a longer `gcTime` besides the 30-minute `staleTime` | OFF: `REFERENCE` without `gcTime` (the old options) | built, not approved (ON) | UT-QPOL-* (`data/queryPolicy.test.ts`) |

### 3.9 Console and monitoring (0 code switches)

There is no code constant for these. They are driven by data, so they are listed in section 5.

## 4. Numeric values that act as a rollback (not counted above)

| Value | File:line | Shipped | What it controls | Rollback |
|---|---|---|---|---|
| `PERSON_CACHE_MS` | `data/personCache.ts:32` | 30 min | Entra person answers are reused | `0` switches the cache off (D160) |
| `PEOPLE_FRESH_LONG_MS` | `data/checklistPeople.ts:26` | 30 min | Check List Entra reuse while `longPeopleCache` is ON | see `longPeopleCache` (30 s otherwise) |
| `CAPEX_CHART_MEMO_MS` | `data/capexChart.ts:27` | 30 s | CAPEX chart-of-accounts shared read | `0` = in-flight sharing only (D160 section 2) |
| `CURRENCIES_MEMO_MS` | `data/currencies.ts:28` | 5 min | Currency table shared read (also the save-time currency lookup) | `0` (D160 section 2) |
| `JOB_TYPE_MEMO_MS` | `data/milestones.ts:294` | 30 min | Milestones Fabric job-type id memo | set to `0` (named in D160 section 13) |
| `startupFlags.nextPagePrefetchDelayMs` | `app/startupFlags.ts:34` | 1500 ms | Delay before the next Project Overview page is prefetched | `0` is the old behaviour (prefetch at once) |

Related limits, not switches: `WIDE_GROUP_CONCURRENCY` 16 (`data/concurrency.ts:41`), `GLOBAL_REQUEST_CEILING` 40 and `GLOBAL_WRITE_LANE` 24 (`data/concurrency.ts:241-242`), `READ_LANE_WIDTH` 16 (`data/readLaneFlags.ts:18`), `HAS_CONTRACTS_POOL_WIDTH` 6 (`data/adminFlags.ts:56`), `BULK_MIN_ROWS` 5 (`data/financeFlags.ts:66`), `DEEP_INSERT_MAX_CONTRACTS` 8 and `DEEP_INSERT_MAX_COSTS` 24 (`data/addCostSheetBulk.ts:386, 396`), `GENERATORS_WARMUP_IDLE_MS` 20 s (`app/generatorsWarmup.ts:48`).

## 5. Runtime toggles driven by data (no code change needed, not counted)

| Toggle | Where it is read | Behaviour | Decision | Test |
|---|---|---|---|---|
| Console gate: environment variable `vsb_EnvironmentName` | `platform/consoleGate.ts` (`applyEnvironmentName`), told by `data/project.ts` and `app/SessionContext.tsx` | Value `Prod` (any letter case, spaces ignored) means NOTHING prints to the browser console, on any screen. Any other value or a missing variable prints the `[VSB]` lines as before. Before the variable is read, lines are held (at most 1,000). `Prod` is final for the page. If the variable cannot be read, nothing prints until a read succeeds (open question 5 of D164). Under Vitest the gate starts open | D164 (supersedes the "no switch" line of D72); D72 request log. Owner browser checks (Prod prints nothing, DEV/QA print as before) are not done | UT-CONGATE-*, UT-AIDIAG-021..023 |
| Application Insights: environment variable `vsb_ApplicationInsightsConnectionString` | `appInsights/appInsights.ts` (`startAppInsights`) | An empty or missing connection string means telemetry does not start. The SDK's own console output follows the console gate (`loggingLevelConsole` 2 when open, 0 otherwise) | D122, D161, D164 | UT-AIDIAG-*, `appInsights/appInsights.test.ts` |
| Per-tab bulk fallback: `sessionStorage` keys `vsb.addCostSheet.createMultiple501` and `vsb.addCostSheet.updateMultiple501` | `data/bulkSend.ts` (`isBulkUnavailable`, `readSessionFlag`) | After a bulk action answers HTTP 501 once, the tab sends that action per row for the rest of the session. A page reload keeps the flag in the same tab. A new tab starts clean | D51 section 11 | UT-BULK-* (`data/bulkWrites.test.ts`) |

## 6. Switches that are dead or wired to nothing

| Item | What was found in the code | Consequence |
|---|---|---|
| `CURRENT_USER_BY_ENTRA` / `bootDvopt().currentUserByEntra` (`data/bootDvoptFlags.ts:33, 41`) | Only `bootDvoptFlags.ts` mentions it. Nothing reads it. Its own comment says "NOT IMPLEMENTED" (D165 section 3, PB-07) | Flipping it does nothing. It exists so the owner finds the whole set in one place |
| `REQUEST_DEADLINES` (`data/requestFlags.ts:20`) | Implemented inside `sendWithPolicy` (`data/requestPolicy.ts:186`), with the per-call override `flags.deadlines`. Only applies to calls that go through `sendWithPolicy`. D165 section 2 calls it "built and tested, wired to nothing" while OFF | Safe to leave OFF. Calibrate deadlines from a DEV capture (probe P-5) before turning ON |
| `GLOBAL_GATE` (`data/requestFlags.ts:26`) | Implemented inside `sendWithPolicy` (`requestPolicy.ts:187`) via the global `requestGate` (`data/concurrency.ts:324`). The comment in `requestFlags.ts` says "not wired into any caller yet"; the gate sees only requests sent through `sendWithPolicy`, and plain generated-service reads and writes bypass it | Safe to leave OFF. Turning ON caps only the policy-routed requests (probe P-4 first) |
| `CAN_EDIT_SELECTED_PROJECT` (`features/pm/checklist/hooks.ts:115` and `features/pm/production/hooks.ts:123`), `GRID_OPERATOR_CAN_EDIT` (`features/pm/grid-operator/hooks.ts:38`), `PLANNING_CAN_EDIT` (`features/pm/planning/hooks.ts:64`) | Four constants fixed at `true`. They are not rollout switches: they stand in for the canvas `gblCurrentUser.CanEditSelectedProject`, which the SDK cannot compute (`DataSourceInfo` / `RecordInfo` do not exist). Dataverse refuses what the user may not do (D1, "server refuses") | They are the open permission decision D1 in code form. Do not flip them to hide commands; the answer is D1 |

Also not code switches: the D162 frontend build-config changes (the `fast-formula-parser` alias, the `treeshake` block, the `manualChunks` split, the `structuralSharing` default in `app/Providers.tsx`). Their rollbacks are in D162 section 5 of `02-OPEN-DECISIONS.md`.

## 7. How to change a switch safely

There is no runtime toggle for a code switch. The change is a code change that must travel through the normal gates.

1. Read the switch's decision in `ProjectDocs/app-docs/02-OPEN-DECISIONS.md` (the id is in the tables above) and the live-check list for it. For a switch that ships OFF, the probe or owner decision named in the "Status" cell must be done first and its result recorded in the log.
2. Make the change as a one-line edit, in its own commit, on `RounakDev1`. Do not change the old code path.
3. Update the matching test only if it pins the shipped default. Tests that flip the switch through its setter stay as they are.
4. Add or update the entry in `ProjectDocs/app-docs/13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md`, then update the decision (D-number) with the new default and the date.
5. Run `npm run verify` from `ProjectCosts-CodeApp/`. It must exit 0. Ask the product owner about the E2E parity run and get explicit approval before any commit, merge or push (`AGENT-GUIDE.md` working agreement).
6. Deploy follows `ProjectDocs/instructions/CONVENTIONS.md`, section "Before pushing to DEV": `npm ci`, `npm run check:power`, `npm run verify`, the knip and duplicate checks, a local smoke test with `pac code run`, confirm the pac environment, then the push.
7. Repeat the smoke test on the deployed DEV app. For a switch that changes a write path, run the screen's write test (add, edit, delete, reload) and read the `[VSB]` console lines (outside Production).
8. To roll back, set the switch to its old value and repeat steps 5 to 7. The previous code path is still in the tree, so no other edit is needed.

Notes:
- Console lines are the first check. A throttled request shows `[VSB] ACTION ... try N of M failed (throttled, HTTP 429)`.
- `data/requestFlags.ts` and the other flag modules say "Tests flip them with `vi.mock(...)`" or a setter. Never leave a test override in production code.
- `GENERATORS_BULK` is declared `as const`; a caller or test passes per-flag overrides through the plan options (`bulk: { allocations: true }`), not by editing the object.

## 8. Gaps and cautions found while building this registry

- `ENV_VARS_TOGETHER`: the header comment of `data/bootDvoptFlags.ts` says "default ON" but the constant is `false`. The registry follows the code.
- Several switches carry no D-number: the bottleneck programme ones (`READ_LANE`, `entryPrefetch` set, `SMALL_FIXES`, `ADMIN_HAS_CONTRACTS_NO_FOCUS`). Their record is `ProjectDocs/bottleneck-identification/` (rollback strategy: file 24) and the Stage 2 section of `ProjectDocs/app-docs/13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md`. A decision id for them was not found in `02-OPEN-DECISIONS.md`.
- `SEED_INFLATION_START_YEAR`: no decision id found for the live-canvas choice (the log refers to the 25 Nov 2026 user screenshots in the code comment only).
- `CANVAS_PARITY_DELETION`: no D-number; the record is bug A-1 in `KNOWN-RISKS-AND-DECISIONS.md`.
- The close-out list (`decisions/17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md`, section 1.6) proposes to ship every OFF switch OFF for go-live and to keep the DEV probes as a backlog. That is a proposal, not a recorded decision.
- Probes named in D165 section 5 that gate several OFF switches: P-1 (`In` filter), P-2 (navigation filters), P-3 (`UpdateMultiple` with `statecode`), P-4 (throttled burst), P-5 (hung request). Generators bulk flags also need the Generators DEV test plan (`GENERATORS-BULK-DEV-TEST-PLAN.md`, GB-01 onward) and the delete flags need `GENERATORS-DELETE-DEV-TEST-PLAN.md`.
- Test ids in the "Test" column are the first id family found in the test file that exercises the switch. Where the cell says "id not checked", the family comes from the decision log's own test list or the file name, not from reading each case.
