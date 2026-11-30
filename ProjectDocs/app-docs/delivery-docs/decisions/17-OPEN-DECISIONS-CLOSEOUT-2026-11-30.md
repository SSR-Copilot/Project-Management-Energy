# Open decisions: close-out list (30 Nov 2026)

**Purpose.** A working list for the review that finalises the open decisions before the app is declared complete.
Source: `02-OPEN-DECISIONS.md` (D1 to D165, 9,222 lines at `957a247`), read in six parts. Each item was checked
for a later decision that settled it. **Not checked against the code or live environments.** Items the readers were
unsure about are marked *(unsure)*. The recommendations are proposals for the owner to accept or change, not decisions.

**Where things stand.** Everything below is built and most of it runs on DEV (`957a247`, published 30 Nov 12:05 IST).
The log records no product-owner approval for D38, D39, D41 to D45, D51, D56, D62 to D80, D115 to D165 as a whole.
So "decide" mostly means "approve what is already built, or say what to change", not "choose what to build".

## How to use this list

Tier 1 is what can lose or corrupt data, or block a rollout to QA/Prod: decide these first.
Tier 2 is built behaviour that differs from the canvas and needs one sign-off, which can be done as a batch.
Tier 3 is parked or accepted-risk items that can be closed with a one-line "accepted".
Section 5 lists live checks (not decisions) that must be done before the sign-offs mean anything.

---

## Tier 1: decide before go-live

### 1.1 Permissions and the server-refuses model (D1, D5, D12, D38 Q7)
- **Open:** the SDK has no way to read a user's rights, so commands are never greyed; the server refuses and a 403 becomes a message. D1 is still "provisional". The header Permissions row shows "Can edit Project" for every project, which can be untrue. D5 (Delete gated on Edit, not Delete) and D12 (Delete Project visible but disabled) wait on it. D12 may already have moved on *(unsure)*.
- **Options:** (a) keep "server refuses" (live); (b) a role-to-table matrix; (c) a Dataverse Custom API returning effective privileges.
- **Proposal:** accept (a) for go-live, and either hide the Permissions row or reword it so it is not untrue. Put (c) on the post-go-live list together with D6.
- **Owner:** product owner (tech scopes (c)). **If undecided:** users learn about missing rights only on click.

### 1.2 Non-transactional saves (D6, D51.4, D51.5, R-12)
- **Open:** Contract save (3 requests), Add Cost from Table, Land Lease and OPEX can half-apply. A row deleted between the existence check and the write can be re-created without owner or binds. A contract created by a failed save and then removed before the retry is left as an orphan.
- **Proposal:** record as accepted risk for go-live (messages and retry exist); decide on a Custom API / `If-Match` after go-live.
- **Owner:** product owner and tech.

### 1.3 Approve the bulk-save and performance bundle that is already live
These changed how data is written and ship ON; none was approved, and several were never timed or run live.
| Id | What | Switch / rollback |
|---|---|---|
| D51 (incl. §11.x) | Add Cost from Table bulk Save, concurrent order, deferred contract/cost deletes (a removed contract can show ~5 s), optimistic CAPEX state, new failure wording | `BULK_SAVE`, `DEFER_CONTRACT_DELETES`, `DEFER_COST_DELETES` |
| D51 §11.14 | Resurrection window: a CAPEX Edit PATCH can re-create a contract whose background delete is pending (narrowed in §11.19, still open across tabs and users) | product decision |
| D56 | CAPEX panel bulk Save, skip unchanged months, refuse rows deleted by someone else | `PANEL_BULK_SAVE`, `SKIP_UNCHANGED_COSTS` |
| D75 | Add Cost save tuning (chunking, gate 24, changed columns only: last writer wins per column). The 2.5x target was not met | `TUNED_CHUNKING`, `CHANGED_COLUMNS_ONLY` |
| D135 to D150 | Parallel and 16-wide write groups, targeted reloads (Production, Generators, Revenues, Finance, Check List). 5x targets not met, nothing timed on DEV. Risk: HTTP 429, lock contention | per-screen switches |
| D160, D162 | Business-logic and frontend programmes. Freshness trade-offs (names/states up to 5 or 30 min old), the OPEX import runs in parallel (creation order changes) | one-line rollbacks listed in D160 |
| D165 §2/§4 | One retry layer; Land Lease/OPEX guards that refuse a save if a row was deleted; 404 counts as "gone" on deletes; 429 backoff 1/2/4 s; new CAPEX clean-up toast | switches ON |
- **Proposal:** approve as one bundle **conditional on** the DEV checks in section 5, with each rollback switch named in the approval. Anything the DEV check fails stays OFF.
- **Owner:** product owner; tech runs the checks.

### 1.4 Divergences that change stored data or numbers
| Id | Decision | Default today |
|---|---|---|
| D3 | `Margin = No` (canvas defect C-6) stops adding a margin; a bad percentage no longer blanks the total. Changes stored contract totals | fixed; canvas kept as `…CanvasParity` twin |
| D38 M-5 | 1.21.753 arithmetic R2 (RoundDown), R3 (shortfall to last positive month), R4. Depends on which canvas version is live | not applied |
| D155 | Price curve: COD-year row, else nearest year (reverses the 17 Nov canvas-parity answer; the canvas still uses the last table row) | `yearCurve` ON; `canvasParity` is the rollback |
| D158 #3 | `completeCopy`: finish an interrupted checklist copy. Limit: half-copied clusters already worked on are not completed | ON |
| D158 #4 | `OWNER_BIND_GUARD`: a project row with no owning business unit refuses creates on every project-scoped table (loud refusal instead of silent hiding). Needs a DEV pass on every project-scoped screen | ON |
| D45 G2 / D101(a) / D120 LD-9 | Inactive rows: canvas lists them, the code filters `statecode eq 0`. Decided as canvas parity for Overview and session reads on 23 Nov; the other reads stay open | partly aligned |
| D100 LEASE-057 | A header save overwrites a stored Italian Area with the project region, as the canvas does | canvas parity |
| D79 V4 | Land Lease: changing Year clears the custom inflation % (reproduced canvas defect) | reproduced |
| D90 / D96 | "Follow the canvas" downsides: a month above 100 % can be saved; a payment-date comment with no month; spaces-only description; start cluster 6 offers no standard contract | canvas behaviour |
| D120 WR-3 | Canvas writes `BoP Standard Assumption Contract = Blank` on every save, the code does not (an edited seeded contract stays linked) | not written; test on DEV first |
| D2 | BoP margin source. Contracts reads the Dataverse copy; Revenues/Finance/Production read Fabric. Is the Fabric copy ever deliberately different? | Dataverse for Contracts |
- **Proposal:** the owner takes each row as accept / revert; the ones with a rollback switch can be accepted conditionally. D3, D38 M-5 and D2 first, since they change numbers.

### 1.5 Prerequisites for QA and Production
| Id | Needed | Status |
|---|---|---|
| D54.1/.2 | Fabric SQL `datasetOverride` (comma pair) proven in a second environment; deployment settings and the `vsb_VSBCloudFabricSQL` connection set at import | works on DEV only |
| D122 / D161 | Application Insights CSP `connect-src` entry for each environment's ingestion host | DEV done; QA and Prod not confirmed *(unsure)* |
| D164 dec. 5 + §5 | If the `vsb_EnvironmentName` read fails, the console stays empty (fail-closed) or prints (and could print in Prod). Prod browser check (nothing prints) and DEV/QA check (prints as before) not done | open |
| D13 | The report-viewers allow-list is still in code; only `vsb_AnalyticsAppUsers` is an environment variable | open |
| D25.7 | Azure Maps control: needs the Azure Maps Contributor role for the service account | not on DEV *(unsure)* |
| D81 / D86 / D97 | PM approval flows (Check List, General Data, both Generators flows) never run live. Each run sends real mails, Teams cards and approvals. Needs a test project, approvers and recipients | open |
| D134 / D154 | Refresh `_extracted` (canvas 1.21.709) from the live app so the identity gate and parity runs compare against the current canvas. Separate commit with a `SOURCE.json` stamp; needs the lead's approval | open |
- **Owner:** tech / platform admin, with the product owner for the flow test project.

### 1.6 Features built but switched OFF and never run live
Decide for each: **ship OFF, test on DEV then turn on, or remove**.
- D115 Generators bulk flags (`allocations`, `status`, `applyAll`, `turbines`, `replace`, `createRollback`); D116 delete flags (`verifyDeletes`, `parentOrder`, `guardedUpdates` OFF, `tieredDeletes` ON; the hardened delete path itself is live and never exercised on DEV).
- D76 `DEEP_INSERT_NEW_CONTRACTS`; D77 `BACKGROUND_SAVE` (plus its wording, double status line, other-tab lock gap).
- D137 Finance `bulkSchedules`; D138/D150 `CHECKLIST_BULK.materialise`; D142 `readsByProject`, `persistCatalogue`; D143 `optimisticToggle`.
- D165 §3, 12 switches OFF: `PLAN_PERMISSION_LOOKUP`, `changedRowsOnly`, `flowBesideReads`, `ADMIN_SCOPE_READS_ONCE`, `STABLE_CREATE_IDS`, `PANEL_STABLE_ID`, `omGuardOneRead`, `ENV_VARS_TOGETHER`, `CHECKLIST_BACKFILL_TOGETHER`, `CURRENT_USER_BY_ENTRA`, `GENERATORS_WARMUP_LAZY`, `REQUEST_DEADLINES`, `GLOBAL_GATE`. Most need a DEV probe or a calibrated capture.
- **Proposal:** ship every one of these OFF for go-live; record that in one decision line; keep the DEV tests as a post-go-live backlog. Delete from the code only what the owner says will never be turned on.

---

## Tier 2: sign off the built behaviour (batch)

| Group | Items | Proposal |
|---|---|---|
| Add Cost / Contracts panels | D61 §4 (Save disabled with no message: options: leave, tooltip, reveal errors on click), D62 (right panel instead of pop-up; Cancel with no "Discard changes?"), D51 §11.15 (write a cleared cell as `vsb_cost = null` instead of a delete: diverges and leaves empty rows in reports; do **not** adopt without sign-off) | approve D62; pick a D61 option; reject §11.15 |
| UI parity group | D63 to D71, D74 (footer strip removed, Check List Settings parity, "Cancel"/"Save" hover texts, Apply bars removed, Admin Milestones sizes, menu expanded, numbers follow browser language, request log) | approve as one batch; D70 needs the German-browser check |
| Dialog chrome | D39 UX-1 to UX-12 (affects 36 `ConfirmDialog` sites and the Revenues ⓘ dialog). UX-3: the Paid dialog says "Cluster-linked" in the title and "milestone-linked" in the body, a canvas wording quirk kept verbatim: keep or correct. UX-12 error bar flush against buttons on 7 admin screens | approve; decide UX-3 wording |
| D38 | M-3 strings, L-7 explicit cost-row deletes, C-7 keep writing `Average Payment` and `Linked Cluster`, M-4 categories only half Dataverse-driven | approve as built |
| Project Overview | D41 P-3 (out-of-range `?p=999`: snap to page 1 as the canvas, or keep last page), D41 P-2 (Next follows the token, label and Next can disagree above 5,000 rows), D41 P-6/P-8, D43, D44, D45 G1 (continuous pages, `RoundUp(total/200)`), G4 | approve; D41 P-3 and the live page-count check first |
| OPEX / Land Lease | D47 §4 (last-period display order and warning icon follow `byPeriodOrder`, not the canvas, with no `DIVERGENCE:` marker), D48 §2/§3/§4 (dead start-date correction; duplicate-description message from a commented-out formula; Years dropdown quirk needs a live canvas look), D49 §1/§3, D118 (a deleted middle period leaves a gap; no re-chain), D101 (b), (c), (d), (e) | decide D47 §4 and D48 §3 (keep and mark `DIVERGENCE:`, or remove) |
| Application Settings | D36 §4 (12 behaviour differences), D36 §6 (aria-labels with record data; 10 dropped `…CanvasParity` twins), D153 §3 (shared-component parity items not done), §4.1 Edit Account number check, §4.2 delete wording, §4.3 undocumented additions | accept D153 §4.3 additions as a list; decide §4.1 |
| Generators | D116 §2.4 eight delete questions (keep out-of-country type, inactive type delete, all-WTG land-lease contracts, orphan report sign-off, "Press Delete again", invisible inactive Replace type, "Not saved, reload", managed-solution change), D115 §8 (no rollback after approval started), D121 §7, D89 (warning text), D163 (grid row height 35 px; owner confirmation not recorded *(unsure)*) | answer the eight questions in one sitting |
| Check List | D105/D106 (Move panel closes on failure and discards the comment, as the canvas), D127 §10 (no resume after a failed Move; 3 to 4 non-transactional writes), D156 (Entra mail and project states up to 30 min old; no refetch on focus) | approve or ask for the resume step |
| Revenues / Finance / dates | D57 §4 (silent failed Fabric read, Open Sans font, 14.67 vs 16 px, keyboard focus ring), D128/D147 (date styles: weekday removed only in Finance Financial Close), D117 (French grouping in Cost vs PM screens), D132/D133 (PO-022, PO-007, GD-008, plus buckets B and C) | decide the font and the failed-read message |
| Start-up and monitoring | D119 (start-up switches ON, not measured), D161 §5 (App Insights not checked against a real endpoint), D160 §8 (Bayern municipality search may truncate at 500: needs a DEV count), D160 DEC-1..9 (only DEC-5, DEC-6 named in the log; the rest sit in the register `optimization/02`) *(unsure)* | measure on DEV, then approve |
| Checklist data (QA RCA, 26 Nov) | Germany Wind Cluster 5 gate relevance (all five tasks marked not gate-relevant, unlike other markets), 38 header-less templates (17 still referenced), rows marked to delete, unexplained bulk creation on 17 Nov | owner decides; not in the log yet |

---

## Tier 3: accept, park or close with one line

| Id | Item | Proposal |
|---|---|---|
| D7 | Payment date stays free text `MM/YYYY`; no real date column | accept (post-go-live schema change) |
| D9 | "Report a problem" files nothing (flow disabled); users may think a bug was filed | decide: re-enable the flow or relabel; small but user-visible |
| D10 | Two constants the canvas always writes (BoP Standard Assumption Contract = Blank, Is Standard Contract = No) | accept |
| D16, D17 | Control-label gaps (PCF grid renderer outside the gate, ~30 labels with record data, non-unique per-row ids); consolidation backlog a to p | accept; schedule |
| D26 Q1/Q5 | Fabric recalculation on milestone save stays off; default revenue seed notice | confirm |
| D33, D35, PM-OPEN-QUESTIONS | Parked PM questions: P1, P3 to P5, C1, C2, L1, L2, V5, F2 to F4, S1 to S12, Z1 | confirm "keep current behaviour" as one line |
| D51.9 | Remove unused `UpsertMultiple` generated files | user's call; waived in knip |
| D51 §11.11, §11.13 | F4/F6 (up to 4 refused 501 requests on a first save), L1 (refresh fires all chunks at once above ~1,000 contracts), duplicate test ids | accept |
| D157, D159 | #9 SDK 1.6.0 not adopted (no `If-Match`); #11 unused `Assumptions BoP Contracts` Fabric source (removal takes `check:power` from 96 to 95) | accept / tidy later |
| D92, D85 | Centred ✕ only on Cost panels and two Revenues panels; hover reading | confirm |
| D80, D78 §4 | Harness items, Escape inside a sheet cell, unseen DATA/ACTION lines | tech |

---

## 5. Live checks (not decisions) that the sign-offs depend on

The agent's smoke test was waived at every DEV push (§7 to §11); the owner's walk is still owed. In order of value:
1. **Prod console (D164):** `vsb_EnvironmentName = Prod` prints nothing on every screen; DEV and QA print `[VSB]` lines as before.
2. **Write paths on DEV:** save once in Add Cost from Table (large sheet), CAPEX panel, Contracts, Land Lease, OPEX, Finance, Production; delete a contract and a cost row; confirm the deferred delete and the resurrection window.
3. **OWNER_BIND_GUARD (D158 #4):** open and save on every project-scoped screen; none may refuse a save for a project with a business unit.
4. **Project Overview (D41 to D45):** page count and Total Rows equal the canvas; Next stays enabled to the last page; no duplicate row after an edit and paging.
5. **First-visit load and a request census:** capture one `[VSB]` session, run `scripts/request-census.mjs`; this gives the first real baseline for D160/D162/D165 (all counts so far are estimates).
6. **D162 owner routine:** React Profiler, heap after 20 round trips, cold-cache network on `/projects`, and CA-31 (edit the sheet, leave the tab for 5+ minutes, return, Save).
7. **D165 probes P-1 to P-5** and the Generators DEV test plan (GB-01 onward) before any OFF switch is turned on.
8. **PM flows:** the live test plan of `16-PM-FLOWS-IN-THE-CODE-APP.md` §7 with named recipients.
9. **E2E parity suite:** declined or skipped for D162 and D165 and never run for the last five DEV pushes; the 60 "Not Run" cases in the QA release workbook are also open.
10. **Test hygiene:** `UT-GRIDOP-FE-001` (a one-second success-bar timing test) failed once under the full run on `957a247`; make it deterministic so `verify` is green in one pass.

## 6. Housekeeping in the log itself

- Several status lines are stale: D51's final list still names CA-12 as open although §11.13 fixed it to the canvas rule; D45 G2 says decided on 23 Nov while D101(a) and D120 LD-9 still treat the same question as open; D12 and the D9/D13 entries predate later changes *(unsure)*; D160 says smoke tests "waived", later pushes moved them to DEV.
- Many headings still say "number PROVISIONAL, may be renumbered at merge" (D141 to D165); they are merged, so the label can go.
- Once decisions are made, record each in `02-OPEN-DECISIONS.md` as **Settled (date, by whom)** on the decision itself, move D1 to D13's "open" entries to the resolved record (`KNOWN-RISKS-AND-DECISIONS.md` says to), and update `13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md`.

## 7. Suggested order for the review

1. Tier 1.1, 1.2, 1.4 (permissions, transactions, the numbers-changing rows): the owner decides.
2. Tier 1.5 prerequisites: tech confirms what is done per environment, so QA/Prod dates are real.
3. Tier 1.3 and 1.6 as two bundle decisions with the section 5 checks attached.
4. Tier 2 as one batch, with the few real choices (D61, D62, D39 UX-3, D41 P-3, D47/D48, D116 questions, D57 font, D9) taken explicitly.
5. Tier 3 closed with a single "accepted" line each.
