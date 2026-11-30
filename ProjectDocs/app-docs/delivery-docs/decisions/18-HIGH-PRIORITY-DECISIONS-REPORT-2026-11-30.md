# High-priority decisions to finalise: full report (30 Nov 2026)

**Audience:** the product owner and the people who sign off the VSBCloud code app (Project Management and Project Costs).
**Source:** `02-OPEN-DECISIONS.md` (D1 to D165), read in full by six readers; the primary text of every decision below was re-read for this report. The shorter list of all open items is `17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md`.
**Not verified against code or environments.** Where a statement is my assessment rather than a fact from the log, it is marked *(assessment)*. Where the log is unclear, it is marked *(unsure)*.

**State of the app on 30 Nov 2026:** commit `957a247` is on GitHub `master` and `RounakDev1`, on Azure `develop` (`4bf5fba`) and on DEV (published 12:05 IST). The log records **no product approval** for most of what is listed here. So the decisions are mostly "approve what is already running on DEV, change it, or switch it off", not "choose what to build".

---

## 0. The decisions at a glance

| # | Decision | Main modules | What it protects | Recommendation | Urgency |
|---|---|---|---|---|---|
| HP-1 | Permission model: server refuses vs. pre-emptive greying (D1, D5, D12), and non-transactional saves (D6) | every screen with a command bar; header | Users and security expectations | Keep "server refuses"; fix the header row; schedule Custom API after go-live | Before go-live |
| HP-2 | Add Cost from Table bulk save, deferred deletes, optimistic CAPEX (D51, D56, D75 to D77) | Add Costs from Table, CAPEX, Contracts | Cost data integrity and speed | Approve bulk save with named rollback switches; keep D76/D77 OFF | Before go-live |
| HP-3 | The performance and integrity switches that are ON (D160, D162, D165 §2/§4) and the OFF ones (D165 §3) | all cost, PM and admin screens | Save reliability, request volume | Approve ON group after the DEV walk; ship OFF group OFF | Before go-live |
| HP-4 | Numbers that change stored values: `Margin = No` (D3), 1.21.753 arithmetic (D38 M-5) | Contracts, CAPEX/DEVEX | Contract totals and cost splits | Confirm D3 fix; defer M-5 until the live canvas version is known | Before go-live |
| HP-5 | Price curve rule (D155) | Revenues, Milestones | Seeded tariffs and prices | Keep the COD-year rule; confirm with a live check | Before go-live |
| HP-6 | Checklist integrity: finish an interrupted copy, refuse creates without owner (D158), and the Cluster 5 → 6 failure data and flow fix | Cluster Check List, every project-scoped create | Hidden rows, blocked cluster moves | Approve D158; fix and deploy the flow; clean template data | Before go-live |
| HP-7 | Inactive rows: list them (canvas) or hide them (D45 G2, D101, D120) | Project Overview, Contracts, CAPEX, Land Lease, OPEX | Totals and what users can see | Canvas parity everywhere, in one decision | Before go-live |
| HP-8 | BoP margin source and Fabric in other environments (D2, D54) | Contracts, Revenues, Finance, Production | Margin figures, QA/Prod readiness | Keep Dataverse for Contracts; prove Fabric override in QA | Before QA/Prod |
| HP-9 | Production console silence and monitoring (D164, D122, D161) | whole app | Prod behaviour, support | Accept fail-closed; run the three browser checks; confirm CSP per environment | Before Prod |
| HP-10 | PM approval flows live test (D81, D86, D97) | Cluster Check List, General Data, Generators | Real mails, Teams cards, approvals | Run the §7 test plan with named recipients | Before go-live |
| HP-11 | Generators delete and bulk programme (D115, D116, D121) | Generators | Orphan rows, partial deletes | Answer the eight questions; ship the bulk flags OFF | Before go-live |
| HP-12 | Canvas reference refresh and parity evidence (D134, D154, E2E suite) | all screens (checks, not behaviour) | Confidence in "same as canvas" | Refresh the canvas extract; run the parity suite on the high-risk screens | Before sign-off |

---

## HP-1. Permission model and non-transactional saves (D1, D5, D12, D6)

### What the decision is
In the canvas app, buttons were greyed out from the platform's own answer: `DataSourceInfo(…, CreatePermission)` and `RecordInfo(rec, EditPermission)`. The `@microsoft/power-apps` SDK has **no equivalent**. It gives create/read/update/delete and `executeAsync`, which accepts only `getEntityMetadata` and `customapi`; the Web API function that reports a caller's rights (`RetrievePrincipalAccess`) cannot be called through it. Table metadata says which privileges exist, not which ones the user holds.
**Today (provisional):** commands are enabled, Dataverse refuses what the user may not do, and a 403 becomes a clear message (`platform/privileges.ts`). Nothing can be wrongly *allowed*; what is lost is greying before the click.

### Where it applies
- **Modules:** every screen with a command bar (Contracts, CAPEX/DEVEX, OPEX, Land Lease, Add Costs, Project Overview, the ten PM screens, the six Application Settings screens).
- **Specific effects:** the PM header "Permissions" row reads "Can edit Project" for every selected project (D1 addendum), even for a user Dataverse would refuse. Delete is gated on Edit, not Delete (D5), so a user who may edit but not delete sees Delete enabled. Delete Project on the Overview is visible but disabled (D12); a later log line suggests it may now enable with a selection *(unsure)*.
- **D6:** a Contract save is three requests (write contract, delete old DevCo links, create new links). There is no changeset on the SDK, so an interruption leaves a contract with wrong links. The canvas had the same exposure.

### Options and their effect on the application flow
| Option | How it works | Effect on users and the business process | Cost and limits |
|---|---|---|---|
| **A. Keep "server refuses" (current)** | Click, then Dataverse answers 403, the app shows a message | A user without rights learns on click. Security stays entirely in Dataverse: no second copy of the rules. The header row can be untrue | None to build. The wording of the 403 message and the header row are the only things to fix |
| **B. Role-to-table matrix read at start-up** | The app holds a table of which role may do what | Commands grey out before the click; fast | The app keeps a second opinion about security that can drift from Dataverse. Someone must maintain it per role change |
| **C. Dataverse Custom API returning the caller's effective privileges** | A solution component answers "what may this user do" | Correct and pre-emptive, per record if designed so; the header row becomes true. Also the natural home for an atomic Contract save (D6) | A solution component someone must build, test and deploy; the log says five screens will want it |

### Recommendation
Accept **A** for go-live. Either reword or hide the header "Permissions" row so it makes no claim the app cannot know. Scope **C** after go-live together with D6 (the log says they should be decided together). Pass the real `canDelete` into the contract commands only when C exists.

### Benefits, risks, limitations
- **Benefit of A:** no new security code; Dataverse remains the single authority; nothing can be wrongly allowed.
- **Risk of A:** support questions ("why is Delete enabled when I cannot delete?"); a user may lose typed input before learning they lack rights *(assessment)*.
- **Limitation:** until C exists, D6's half-saved contract is only reduced by messages and retry, not prevented.

### What to evaluate
Which user roles exist in production, and how many of them are view-only; whether any approver relies on the greying as a control; whether the header row is shown to users who could misread it.

### Outcome
If A is accepted: close D1 and D5 as "accepted for go-live", record D6 as accepted risk with a post-go-live Custom API item, and fix the header row. If C is chosen: a Custom API workstream starts, and D1, D5, D6 and D12 close together when it ships.

---

## HP-2. Add Cost from Table bulk save, deferred deletes and optimistic CAPEX (D51, D56, D75, D76, D77)

### What the decision is
The Add Cost from Table Save was rebuilt (27 Oct 2026) to write through native `CreateMultiple` and `UpdateMultiple` in parallel instead of row by row. Measured on DEV: **9.5 s for 70 requests before, 1.6 to 1.9 s after**. Later waves added: deletes that start only after the writes settle and finish in the background (`DEFER_CONTRACT_DELETES`, `DEFER_COST_DELETES`), a pre-write existence check, an optimistic saved state on CAPEX with a registry that hides rows being deleted (CA-13), and a CAPEX panel bulk save (D56). D75 (tuned chunking, changed columns only), D76 (deep insert of new contracts with their costs) and D77 (optional background save) are follow-ups, the last two **OFF**.
The log lists eleven questions for the product owner (D51 §10). None is recorded as answered.

### Where it applies
- **Modules:** Add Costs from Table (the sheet and its Save), CAPEX/DEVEX cost panel, Contracts (totals), Project Summary figures.
- **Data:** `vsb_costs` rows, contracts and their totals, comments on payments. This path writes the numbers the cost reports are built from.

### The questions and what each answer does
| Question | Answer A | Answer B | Impact on flow and process |
|---|---|---|---|
| **Bulk save on** (`BULK_SAVE`) | Keep (current) | Off: legacy per-row path | A: a save of ~70 rows takes about 2 s. B: back to ~10 s and many requests, but the proven old path. A rollback is one constant |
| **Stale-totals fix CA-9** | Keep: every touched contract total is recomputed | Restore legacy totals | A: totals stay right after an edit. B: totals can go stale |
| **Ambiguous sheets throw before writing** | Keep | Allow | A: nothing is written for a sheet that cannot be matched. B: risk of duplicate writes |
| **Residual resurrection (R-12)** | Accept (phase 0 mitigates) | Require `If-Match` concurrency | A: a row deleted by someone else between the existence check and the write can still be re-created without owner or parent binds. B: closes it, but the SDK 1.6.0 has no `If-Match`, so it needs a different transport |
| **Deferred deletes** | Keep (background) | Wait for deletes (`false`) | A: Save returns faster, but a removed contract can still show for about 5 s on CAPEX and in Add Costs if reopened (and editing it then reads "deleted by someone else", which is safe but confusing). B: Save waits; no stale window |
| **Resurrection window (§11.14 finding 5)** | Accept: needs the user to edit, within seconds, a contract they just removed; narrowed within the saving tab by a pending-delete registry (§11.19), still open across tabs and users | Delay CAPEX invalidation until the background settles, or filter pending ids | A: low to medium chance of a bare contract row reappearing. B: more code, slightly slower CAPEX refresh |
| **Orphan contract caveat** | Accept | Clean up on retry | A: a contract created by a failed attempt and then removed from the sheet before the retry is left empty |
| **Failure wording** | Approve the new texts (no canvas equivalent) | Change | Users see "Some of your changes were already saved"-style messages and the raw technical error under the mapped message (D51 §3c) |
| **Concurrent order and 429/locks** | Approve | Return to phased order | A: faster; risk that a plugin or flow added later to these tables could deadlock or serialise the save, and parallel cascades can hit service-protection throttling (HTTP 429) |
| **CA-12 duplicate-contract check** | Confirm the canvas rule (now built) | Keep a looser check | The canvas refuses two same-named rows under one sub-account in one year; the log line 4870 still lists it as open although §11.13 built it |
| **Clear a cell as `vsb_cost = null` instead of a delete** (§11.15) | **Do not adopt** without sign-off | Adopt | Would speed saves but leave empty cost rows in Dataverse, Fabric and reports *(assessment: pollutes reporting)* |
| **Background save** (D77, OFF) and **deep insert** (D76, OFF) | Keep OFF | Test then enable | Enabling D77 lets the user continue before the save ends; adds wording, a double status line and an other-tab lock gap. D76 needs a live DEV test; if the host refuses nested arrays, the alternative is a Custom API (days of work) |

### Recommendation
Approve bulk save as a **named, reversible live decision** (as the project treats `CANVAS_PARITY_DELETION`): `BULK_SAVE`, `DEFER_CONTRACT_DELETES`, `DEFER_COST_DELETES`, `PANEL_BULK_SAVE`, `SKIP_UNCHANGED_COSTS` with their rollback switches written into the approval. Accept the orphan-contract and R-12 residuals. Keep D76 and D77 OFF for go-live. Reject §11.15 unless reporting is told to tolerate empty rows. Do the live DEV test first (the `identify()` form, the cascade delete of costs and comments, the plan `13-ADDCOST-BULK-SAVE-TEST-PLAN.md`).

### Benefits, risks, limitations
- **Benefit:** a save that took ~10 s now takes ~2 s; far fewer requests; fewer chances for a user to close the tab mid-save.
- **Risks:** partial failure (each chunk of up to 500 rows is all-or-nothing, the save as a whole is not); throttling and lock contention under parallel writes; a stale 5-second window after deleting a contract.
- **Limitations:** the 2.5x target of D75 was **not met**; no live timing exists for the later waves; no atomic transaction exists on the SDK.

### What to evaluate
On DEV: a large sheet save; delete a contract and reopen the sheet within 5 s; edit the same contract on CAPEX immediately after deleting it in another tab; throttling lines (`HTTP 429`) in the `[VSB]` log; totals of five touched contracts against the cost rows.

### Outcome
Approved: D51 §10 items 1 to 8, 10, 11 close as "approved with these switches". Rejected for one item: set its switch to the legacy value and re-test that screen. The resurrection window and orphan caveat remain recorded accepted risks.

---

## HP-3. The performance and integrity switches (D160, D162, D165)

### What the decision is
Three programmes changed behaviour behind one-line switches: business logic (D160), frontend (D162) and Dataverse/network (D165). Most switches ship **ON**; twelve in D165 §3 ship **OFF**. **None has run on DEV before 27 Nov.** Request counts and latencies in the log are estimates; no baseline capture exists. The agent's smoke tests were waived at every push.

### Group 1: switches ON that change visible behaviour (D165 §4, D160)
| Behaviour change | Where | Effect on the user and the process |
|---|---|---|
| A save on a Land Lease or OPEX row that another user deleted is **refused**, nothing written (canvas re-created the row as an orphan) | Land Lease, OPEX | Fewer orphan rows; a user may now see "deleted by someone else" where the canvas silently re-created |
| A delete answering 404 counts as done | Land Lease, OPEX, admin screens | Deleting something already gone no longer errors. Risk: a delete sent to a wrong entity set would also read as "gone" |
| A throttled request (429) waits 1, 2 then 4 s (before: 1 then 2 s; a 503 was never retried) | all writes | Fewer failed saves under load; a few seconds more before a final failure |
| CAPEX clean-up continues past a failed row; new toast "N of M … running the clean-up again is safe" | CAPEX admin clean-up | Partial clean-up possible; wording needs approval |
| Check List Refresh also clears the shared person cache | Check List, Team | One extra Entra read |
| Check List back-fill skips a vanished tracking | Check List | No re-creation of a row someone removed |
| Freshness: currency memo up to 5 min; catalogue ids, project states and Entra mail up to 30 min; no refetch on window focus | OPEX, CAPEX, Generators, Check List | A currency or account deactivated inside the window could still be bound; stale mail in Request Approval until Refresh |
| `OPEX_IMPORT_PARALLEL`: parallel tail creation changes the creation order of an imported chain | OPEX import | The canvas's "last created row on the card" default start date (`startDateDefault` branch 3) could differ; the code app never reads `createdon` |
| `LEASE_WRITE_PARALLEL`: on a failed allocation write, same-tier siblings may have landed | Land Lease | A partial save leaves a subset of the intended writes; a partly failed delete or import can leave a stale screen |

### Group 2: switches OFF (D165 §3), each needs an owner decision or a DEV probe
`PLAN_PERMISSION_LOOKUP` (owner approves the new refusal text), `changedRowsOnly` (Finance rows skipped; their audit history stays, unlike the canvas), `flowBesideReads` (the cancellation flow may run before the Identify reads finish), `ADMIN_SCOPE_READS_ONCE` (D160 §10 skipped it on purpose), `STABLE_CREATE_IDS` and `PANEL_STABLE_ID` (need proof the host honours a client-supplied primary key; the second also needs fix QA-02), `omGuardOneRead` (a probe must show identical answers before it replaces a fail-closed guard), `ENV_VARS_TOGETHER` (it feeds the Production console gate), `CHECKLIST_BACKFILL_TOGETHER` (concurrent writes change the order a server flow sees), `CURRENT_USER_BY_ENTRA`, `GENERATORS_WARMUP_LAZY` (first-paint trade-off), `REQUEST_DEADLINES` and `GLOBAL_GATE` (values not calibrated).

### Options
| Option | Impact |
|---|---|
| **A. Approve the ON group as a bundle after the DEV walk; ship the OFF group OFF** | Go-live carries the reliability gains; the unproven switches cost nothing while OFF |
| **B. Approve item by item** | Most control; slow, and the code has 138 switches (106 ON, 32 OFF; `ProjectDocs/app-docs/delivery-docs/07-FEATURE-SWITCH-REGISTRY.md`) |
| **C. Switch the whole programme OFF for go-live** | Safest against unknown regressions; loses the 429 backoff, the delete guards and the request savings; without the new retry layer a 503 is never retried and a 429 waits only 1 s then 2 s (D165 OR-01: the old `Retry-After` branches were dead code) |

### Recommendation
**A.** Condition: the DEV checks of §5 below, plus the five read-only probes P-1 to P-5 and one `[VSB]` capture run through `scripts/request-census.mjs` so that the first real baseline exists. Any check that fails turns that one switch OFF; the rollback is a constant.

### Benefits, risks, limitations
- **Benefit:** the largest request savings and the status-based retry layer; guards against writing to rows another user deleted.
- **Risk:** a visible refusal where the canvas silently continued; 429 pressure from 16-wide groups; nothing was timed on DEV; the "5x" targets of D145 to D150 were not met.
- **Limitation:** E2E parity was declined for D162 and D165; the DEV walk is manual.

### What to evaluate
Request count and p95 per screen before and after (census); whether any refused save surprises a tester; that no screen shows `HTTP 429` lines at normal use; CA-31 (edit the sheet, leave for 5+ minutes, return, Save).

### Outcome
Approved group: the switches stay ON and the D160/D162/D165 status lines change to approved. Failed check: that switch is OFF and recorded. The OFF group moves to a post-go-live backlog with its probe named.

---

## HP-4. Decisions that change stored numbers (D3, D38 M-5)

### What the decision is
**D3, `Margin = No` (canvas defect C-6).** The canvas "Total cost of contract" adds the fixed margin even when Margin is No (the branch is identical to the fixed-value branch). It is masked while the user toggles the radio (the handler zeroes the field) but reachable on Edit of a stored row and on a new contract seeded from a standard assumption whose margin value is non-zero. Second half: a non-numeric percentage yields `Blank()` and wipes the stored total. **The code app fixes both**, and keeps the canvas behaviour as the `totalCostOfContractCanvasParity` twin (tests UT-CON-029/030 pin both).
**D38 M-5, three 1.21.753 arithmetic changes not applied:** R2 (`% Values` months use RoundDown, not Round), R3 (the shortfall after flooring goes to the latest month with a positive amount so the contract sums exactly to the typed Total Cost), R4 (a `% Values` contract opens in percent mode only if Total Cost is non-zero). None can be verified against the 1.21.709 canvas on disk.

### Where it applies
Contracts (Add/Edit Development Contract, total cost), CAPEX/DEVEX contract panels and cost distributions; every report reading `vsb_totalcost` or monthly cost rows.

### Options
| Item | Option | Effect |
|---|---|---|
| D3 | **A. Confirm the fix** | Margin = No adds nothing; bad percentage keeps the stored total. Contract totals on affected rows will differ from the canvas's numbers |
| D3 | **B. "Parity"** | Ship the canvas defect knowingly: totals identical to the canvas, but a Margin-No contract can carry a margin and a bad percentage blanks the total. One-line flip |
| M-5 | **A. Apply R2 to R4** | Monthly costs round down; the contract sums exactly to the typed total; stored figures change versus the current app |
| M-5 | **B. Defer until the live canvas version is known** | No change; risk that the live canvas (if 1.21.753) differs from the code app by a few cents per month and a shortfall month |

### Recommendation
**D3: A** (the defect is documented, tested and reversible). **M-5: B first**: unpack `VSBCloud_managed (2).zip` (1.21.753, in `VSBCloud_CodeApps/`) or download the live canvas, confirm the version, and only then apply R2 to R4 (each is a local arithmetic change with a parity twin; reverting cost is low).

### Benefits, risks, limitations
- **Benefit (A):** correct totals; the reporting stops carrying phantom margin.
- **Risk:** the owner compares a contract in both apps and sees different totals; a parity test that expects canvas numbers will fail on affected rows.
- **Limitation:** both figures depend on which canvas version is the reference (see HP-12).

### What to evaluate
A list of stored contracts with Margin = No and a non-zero stored margin value; a handful of `% Values` contracts compared in both apps; whether Finance or Controlling reconcile against canvas numbers.

### Outcome
D3 closed as "fixed, owner confirmed (date)" or "parity (date)". M-5 stays open with an owner and a date for the version check.

---

## HP-5. The price-curve rule for revenues and milestones (D155)

### What the decision is
QA project (Germany, Wind, COD 29 Jan 2034): Add Revenue Contract opened with Bidding Price 52.00; the Fabric curve has a 2034 row of 60. Cause: the canvas fallback compares the COD *year* with the *price* columns and returns the last table row, which depends on the order Fabric returns rows (here the 2025 row). The exact-year branch is also switched off outside Italy (SOURCE DEFECT 1.21.753-1). The code app now uses **one rule for Revenues and Milestones** (`domain/priceCurve.ts`): the COD year's row, else the nearest year (higher price on a tie), independent of row order. This **reverses the 17 Nov answer** (canvas parity). `REVENUE_PRICE.lookup` is `"yearCurve"` (on); `"canvasParity"` is the rollback.

### Where it applies
Revenues (Add Revenue Contract, reset-to-standard seed), Milestones (default revenue price). Only new contracts and the reset-to-standard seed read the curve; saved contracts keep their price. Italy (one price zone per project), the German FiT block (Bidding Price × correction factor = Tariff) and PPA are unchanged.

### Options
| Option | Effect on the process |
|---|---|
| **A. Keep the COD-year rule (current)** | A German project opens with the COD year's curve price (60.00 in the example) where the canvas shows the table's last row. Predictable and independent of Fabric's row order. A divergence from the live canvas until someone fixes `country = locAreaWithRegion` there |
| **B. Canvas parity** | Identical to the canvas today but the seeded price can be the wrong year and can change if Fabric changes its row order |

### Recommendation
**A**, with a recorded owner sign-off, since the user asked for it on 23 Nov and the log has no sign-off. Run the live check (QA FiT project: 60.00 / 60.00 / 60.00, factor 1.000; a project whose COD year has no row uses the nearest year's price) before declaring it closed.

### Benefits, risks, limitations
- **Benefit:** correct tariffs for non-Italian projects; deterministic.
- **Risk:** during the period both apps are used, the same project shows different seeded prices; parity tests can disagree.
- **Limitation:** not run on DEV or QA at the time of the log entry.

### What to evaluate
Prices on three projects (Germany wind, Germany PV, a COD after the curve); that the Milestones default and the Revenues seed now agree on ties.

### Outcome
Signed off: record it, and add the improvement to file 13. Declined: set `canvasParity` and accept the wrong-year price until the canvas is corrected.

---

## HP-6. Checklist integrity and the Cluster 5 → 6 failure (D158, QA root-cause analysis of 26 Nov)

### What the decision is
**D158 #3, `completeCopy`.** The canvas copies a cluster's template tasks only when the project has no checklist row for that cluster. If a copy stops part-way (a failed or throttled create), the cluster keeps a few tasks and no later visit copies the rest. The code app finishes the copy for an untouched cluster (no row has a task state, comment or approval state, and the cluster is not Completed). **Limit:** a half-copied cluster whose tasks were already worked on is not completed.
**D158 #4, `OWNER_BIND_GUARD`.** A create on a project-scoped table whose project row carries no owning business unit is now **refused before anything is sent** (the canvas saved the row and it became invisible to colleagues in other business units). Switch `OWNER_BIND_GUARD.refuseCreateWithoutOwner`.
**The Cluster 5 → 6 failure (QA, 26 Nov).** "Perform Common Request of Gate Approval failed: UnexpectedError". The probable cause is in the child flow *Compose Checklist Items*, at a top-level read outside its Try scope, when a cluster has **zero gate-relevant tasks** and the flow builds an oversized `IN` filter (exact failing action still unconfirmed). Template data: Germany Wind Cluster 5 has all five tasks marked not gate-relevant, which no other market has; 38 header-less template rows (17 still referenced by 28 project task rows); 6 active rows marked "to delete". A fix exists in **DEV** (applied by another person, not yet run) and is **not in QA**.

### Where it applies
Cluster Check List (visits, Move to next cluster, Complete), Team, Application Settings → Check List Settings (templates), the approval flows, and **every** project-scoped create (Revenues, Production, Finance, Generators, Check List, Land Lease, OPEX, Contracts).

### Options
| Item | Option | Effect |
|---|---|---|
| completeCopy | **A. ON (current)** | Missing tasks come back in untouched clusters, also templates an admin adds after the first copy. Extra read only on a visit to an untouched cluster with rows |
| | **B. OFF (canvas rule)** | A half-copied cluster stays half-copied; a new template never reaches existing projects |
| Owner guard | **A. ON (current)** | A project with no owning business unit cannot create rows; the user sees a refusal. If any screen's project read omits `_owningbusinessunit_value`, creates on that screen are refused (loud) instead of silently losing the bind |
| | **B. OFF** | Silent invisibility returns for rows created with a blank business unit |
| Cluster 5 → 6 | **A. Fix the flow, deploy to QA (managed solution, version above 1.21.804), cancel stuck parent runs, then clean the template data** | The move works for clusters with no gate-relevant tasks; needs a QA import window |
| | **B. Data-only workaround** (mark one Cluster 5 task gate-relevant) | Unblocks the test project; hides the flow defect; changes business meaning of the gate |

### Recommendation
Approve D158 **A/A** after the DEV pass (save a new row on each project-scoped screen; visit a half-copied cluster in a test project with two tasks deleted; confirm a worked-on cluster is untouched). For the flow: run it on DEV with a zero-gate-relevant cluster in "Only Notifications" mode (sends real Teams cards and e-mail), confirm the empty-list card JSON, then deploy to QA. Ask the owner whether Germany Wind Cluster 5 is *meant* to have no gate-relevant task before changing data; clean the 38 header-less templates only after the 17 still-referenced ones are resolved.

### Benefits, risks, limitations
- **Benefit:** no silent loss of rows; completes interrupted copies; unblocks clusters without gate tasks.
- **Risk:** an unexpected refusal on a screen whose project read omits the business unit; adding templates into untouched clusters changes what a gate shows.
- **Limitation:** worked-on half-copied clusters are not repaired; the failing action in QA is not yet confirmed.

### What to evaluate
All project-scoped screens save a new row; clusters that are untouched but incomplete; every market's gate relevance per cluster; flow runs for 24 h after deploy.

### Outcome
Signed off: D158 closes; the flow fix is a tracked QA release item. Template data is a separate business decision with a named owner.

---

## HP-7. Inactive rows: list them like the canvas, or hide them (D45 G2, D101, D120 LD-9)

### What the decision is
The canvas reads have **no state condition**, so inactive records are listed. The code app historically filtered `statecode eq 0`. On 23 Nov the Project Overview page read, the session `loadProject` read and the CAPEX contract and cost reads were aligned to the canvas ("canvas parity") after a status-filter audit (66 reads, 6 matching the canvas); **the remaining reads stay active-only pending the owner's rule** (D101 row 1: contracts, accounts, sub-accounts, costs, assumptions on Land Lease and OPEX; D120 LD-9 extends this to payment targets, DevCo links, DevCo CAPEX contracts and CAPEX cost rows).

### Where it applies
Project Overview (Total Rows and page count), Contracts, CAPEX/DEVEX, Land Lease, OPEX, Add Cost from Table. It affects totals, page counts and whether Add Cost from Table matches an existing contract or re-creates one.

### Options
| Option | Effect |
|---|---|
| **A. Canvas parity everywhere** | Same lists and totals as the canvas; inactive rows visible and editable again; Add Cost from Table can match inactive contracts instead of creating a duplicate |
| **B. Active only everywhere** | Cleaner lists; totals lower than the canvas; risk of re-creating a contract the canvas would have matched; inactive projects not openable |
| **C. Mixed (today)** | Inconsistent: the same record can appear on one screen and not another *(assessment)* |

### Recommendation
**A**, as one decision, then reflect it in D45 G2, D101 row 1 and D120 LD-9. It is the same question in three places; the 23 Nov decision already chose A for the screens it touched.

### Benefits, risks, limitations
- **Benefit:** parity of totals; no accidental duplicates.
- **Risk:** inactive rows reappear in lists users have grown used to being clean; delete/restore flows must be checked.
- **Limitation:** a read-by-read audit is needed for the rest (66 reads were found, 6 were canvas-matching).

### What to evaluate
Total Rows and page count against the canvas on the same filter; a contract that was deactivated, then re-added through Add Cost from Table.

### Outcome
One recorded rule; the remaining reads changed by the same audit list.

---

## HP-8. BoP margin source and Fabric in other environments (D2, D54)

### What the decision is
The canvas seeds a new Development or Construction contract's margin from the **Fabric SQL mirror** (`Assumptions BoP Contracts`, via `vsb_VSBCloudFabricSQL`, server and database from environment variables). The code app reads the same data from **Dataverse** (`vsb_bopcontractsstandardassumptionses`): no premium SQL connector for this screen, no environment-variable indirection that a design-time data source cannot express, and fresher numbers (the Fabric copy lags by `vsb_FabricSyncDelayMinutes`). Revenues, Finance, Production and Milestones were later wired to Fabric (D54, D57). D54 also registered a `datasetOverride` of the form `vsb_FabricSQLServer,vsb_FabricSQLDatabase`; it works on DEV and is **unproven in a second environment**. The Fabric connection and variable values must also be set at solution import.

### Options
| Option | Effect |
|---|---|
| **A. Contracts keep Dataverse for BoP margin (current)** | Fresh numbers; one less Fabric dependency. Only correct if the Fabric copy is never deliberately different |
| **B. Move Contracts back to the SQL connector** | Same source as the canvas; a dev/prod binding problem returns |
| Fabric override | **C. Prove the comma-pair override in QA before Prod** | Confirms the other three screens read QA's Fabric, not DEV's |
| | **D. Fallbacks** (a combined server,database variable, which the user ruled out; or no override, so DEV's server everywhere) | Only if C fails. "No override" would make QA and Prod read DEV's Fabric |

### Recommendation
**A** if the owner confirms the Fabric copy is never intentionally different; otherwise B. Run **C** as part of QA readiness; add the connection and variable values to the deployment-settings checklist. Decide the unused `Assumptions BoP Contracts` registered source (remove: `check:power` goes from 96 to 95).

### Benefits, risks, limitations
- **Risk:** contract margin differs from the canvas if the sources differ; a QA/Prod app reading DEV's Fabric would show wrong revenues and finance data.
- **Limitation:** DEV is the only environment where the override has been seen working.

### What to evaluate
A sample of five contracts' seeded margins in both sources; QA and Prod Fabric server/database values; connection reference binding in the managed solution.

### Outcome
Owner answers D2; QA gets a recorded "Fabric reads QA" proof.

---

## HP-9. Production console silence and monitoring (D164, D122, D161)

### What the decision is
D164: in **Production** (`vsb_EnvironmentName` equals `Prod`, any letter case, spaces ignored) the app prints **nothing** to the browser console, on any screen, for any operation; every other environment prints the `[VSB]` lines as before. One gate (`platform/consoleGate.ts`) controls it; lines produced before the variable has been read are held (at most 1,000) then printed or dropped. Prod is final for the page. **Open decision 5:** if the variable cannot be read, nothing is printed until a read succeeds. Not covered: lines printed by the browser or a third-party library on its own. D122: Application Insights was blocked by the content-security policy; each environment's ingestion host must be added to `connect-src`. D161: Dataverse requests are sent to Application Insights as dependencies; not checked against a real endpoint.

### Options for open decision 5
| Option | Effect |
|---|---|
| **A. Fail closed (current)** | In a non-Prod environment where the read fails (for example, a missing privilege on Environment Variable Value) the console stays empty; support must check the read in the Network tab. A Prod whose read fails stays silent |
| **B. Print when the read fails** | Support sees logs in non-Prod with a failed read; a Prod whose read failed would print, violating "not at any cost" |

### Recommendation
**A.** Then run the three checks of D164 §5 (DEV/QA print as before; a copy with `vsb_EnvironmentName = Prod` prints nothing, including at page load and on a failed save; filter `Application Insights` and `[VSB]` is empty in Prod). Add the Application Insights ingestion host to the CSP for QA and Prod and put it on the release checklist.

### Benefits, risks, limitations
- **Benefit:** no internal traces in the browser console of production users; telemetry and "Report a problem" are unchanged.
- **Risk:** blind spots in non-Prod when the variable read fails; missing CSP means no telemetry in QA/Prod *(unsure whether QA/Prod are done)*.
- **Limitation:** cannot suppress text the browser or a library prints by itself.

### What to evaluate
Prod copy with the walk of §5; QA environment variable and privileges; Application Insights ingestion from each environment.

### Outcome
Owner accepts A in writing; the three checks recorded; CSP confirmed for QA and Prod.

---

## HP-10. PM approval flows: the first live test (D81, D86, D97)

### What the decision is
The Project Management canvas calls Power Automate flows. In the code app, Check List and General Data call theirs (D81, 4 Nov); the two Generators flows (module permission and its cancellation) were wired in D97; `invoker` was changed to `embedded` (D86). **None has run live.** A run sends real e-mail, Teams cards and approvals.

### Options
| Option | Effect |
|---|---|
| **A. Run the test plan of `16-PM-FLOWS-IN-THE-CODE-APP.md` §7 with a named test project, named approvers and named recipients** | Proves each flow end to end; the one way to find a broken connection reference |
| **B. First real use in production** | Cheapest now; first failure is a user's |

### Recommendation
**A**, with a test project and recipients agreed beforehand, and the flow fix from HP-6 included. This is also the point to confirm the Generators flows' run-only connection change in DEV.

### Benefits, risks, limitations
- **Benefit:** confidence in approvals, which are the business core of the Project Management app.
- **Risk:** test mails reaching real approvers if recipients are not controlled.
- **Limitation:** needs a person with the right roles and a test project.

### What to evaluate
Each flow's trigger, run status, notification content and the project state change that follows.

### Outcome
A dated record per flow: ran, result, who verified.

---

## HP-11. Generators: deletes and the bulk programme (D115, D116, D121)

### What the decision is
D115 built a Generators bulk programme (flags `allocations`, `status`, `applyAll`, `turbines`, `replace`, `createRollback`, all **OFF**, never run on DEV). D116 hardened deletes: `tieredDeletes` is **ON** (leaf deletes 16 wide, cascade deletes 4 wide, provisional until a timed DEV test); `verifyDeletes`, `parentOrder`, `guardedUpdates` are OFF; the hardened delete path itself is live and was never exercised on DEV. **Eight product questions are open** (D116 §2.4):
1. Keep the old out-of-country type until its replacement is approved?
2. Is it intended that an inactive type with O&M contracts is deleted with them while an active one is blocked?
3. Deleting the last turbine of a project with all-WTG land-lease contracts: delete those contracts?
4. Allocations with no turbine: delete, re-link or keep, and who signs off the orphan report?
5. Is "press Delete again to finish" acceptable after a half-finished type delete?
6. Is a new Replace type that is invisible (inactive) for a few seconds acceptable, with the old type kept on failure?
7. "Your change was not saved, reload" (one extra read per update) or the second user's save wins?
8. May the managed solution change (decline flow, relationship cascade)?
Also open: D115 §8 (no rollback after the approval request started on an out-of-country change) and D121 §7 (a type left without its O&M device-type row if job 1 fails; a refused save when the price index or model is missing; an allocation with no cost is dropped on load).

### Options and effects
Questions 1, 5, 6, 7 decide the Replace flow: keeping the old type until approval means a longer period with two types; "press Delete again" is simple but needs training; a delete-then-recreate Replace risks a type missing for a moment. Questions 2, 3, 4 decide what is deleted in cascade, so they decide how many rows disappear and what orphans remain. Question 8 decides whether a solution change (which needs a managed release) is allowed to make cascades server-side and atomic.

### Recommendation
Answer the eight questions in one sitting; ship the bulk flags OFF; run the Generators DEV test plan (GB-01 onward) on a copy of a real project before turning `tieredDeletes` limits into final values; decide the orphan-report sign-off owner.

### Benefits, risks, limitations
- **Benefit:** no unexplained half-deletes; a defined behaviour for Replace.
- **Risk:** orphan rows and wrong totals if left; deletes that end in "press Delete again".
- **Limitation:** a true atomic delete needs a server-side change (question 8).

### What to evaluate
Delete a type with and without O&M contracts; delete the last turbine with an all-WTG land-lease contract; Replace on an out-of-country type; the orphan report on a project copy.

### Outcome
The eight questions answered and recorded; the flags' states written down.

---

## HP-12. Canvas reference refresh and parity evidence (D134, D154, E2E suite)

### What the decision is
The canvas-identity gate and the parity harness compare against canvas **1.21.709** unpacked in `_extracted/msapp`. The live canvas was changed after that extract. D134 added `npm run check:canvas:drift`; refreshing `_extracted` needs the lead's approval, a separate commit and a `SOURCE.json` stamp. Separately, the Playwright E2E parity suite (Canvas vs Code app, with the Power Fx rule map) was declined or skipped for D162 and D165 and has not been run for the last five DEV pushes. The 60 "Not Run" cases of the QA release workbook are also open.

### Options
| Option | Effect |
|---|---|
| **A. Refresh the extract now (download the live app, run `check:canvas:drift`, commit with a stamp)** | Gates and parity compare against reality; new differences appear immediately (found, then recorded) |
| **B. Keep 1.21.709** | No new noise; every "same as canvas" claim, including HP-4 and HP-5, rests on an old reference |
| Parity run | **C. Run the parity suite on the high-risk screens** (Contracts, CAPEX/DEVEX, Add Costs, Land Lease, OPEX) | Evidence that the save and rule behaviour matches |
| | **D. Decline again** | Release without machine evidence; relies on a manual walk |

### Recommendation
**A** and **C** before sign-off, for the screens HP-2, HP-3, HP-4 and HP-7 touch. It also answers whether the live canvas is 1.21.753 (HP-4).

### Benefits, risks, limitations
- **Benefit:** objective evidence; a new baseline.
- **Risk:** the refresh can surface many differences late in the programme; a parity run needs a signed-in browser, role accounts and a test project (project ids are asked per run and kept in environment variables only).
- **Limitation:** the identity gate covers controls and labels, not data.

### What to evaluate
Count of controls added/removed and `AccessibleLabel` changes against 1.21.709; parity result classes (new, known, stale, artefact).

### Outcome
A stamped reference and a parity report per screen, or a written waiver.

---

## Cross-cutting checks that every sign-off above depends on

The agent's smoke test was **waived at every DEV push** (§7 to §11 of the log). The owner's walk on DEV is owed:
1. Production console (HP-9): nothing prints with `vsb_EnvironmentName = Prod`; DEV and QA print as before.
2. Save once on each write path: Add Cost from Table (large sheet), CAPEX panel, Contracts, Land Lease, OPEX, Finance, Production, Revenues; delete a contract and a cost row.
3. A new row on every project-scoped screen (the owner-bind guard, HP-6).
4. Project Overview: page count and Total Rows against the canvas (D41 to D45).
5. A `[VSB]` capture through `scripts/request-census.mjs` (the first real baseline).
6. D165 probes P-1 to P-5 and the Generators DEV test plan before any OFF switch is turned on.
7. The PM flows plan (HP-10).
8. `UT-GRIDOP-FE-001` (a one-second timing test) failed once under the full run on `957a247`; make it deterministic so `verify` is green in a single pass.

## Suggested way to run the decision session

1. **Owner decisions (about 90 minutes):** HP-1, HP-4, HP-5, HP-7, HP-8 (the questions only the owner can answer).
2. **Joint product and technical (60 minutes):** HP-2, HP-3, HP-11 (approve the switches and the eight Generators questions; agree the DEV checks).
3. **Technical confirmations (30 minutes):** HP-6 flow fix and deployment window, HP-9, HP-10, HP-12.
4. **Record:** each decision in `02-OPEN-DECISIONS.md` as "Settled (date, by whom)", the improvements in `13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md`, and the rollback switch of every approval written next to it.
