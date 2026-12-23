# Code app vs canvas app — improvements so far, by screen

For the team and the product owner. Part 1 gives the cross-cutting improvements; Part 2 goes
screen by screen (23 screens: 6 Admin, 10 Project Management, Project Overview and 6 Cost
screens); Part 3 lists what is **not** improved yet.

Sources: `01-BUGS-FOUND.md` (item ids in brackets), `02-OPEN-DECISIONS.md` (D-numbers),
`gap-analysis/*.md`, `CONVENTIONS.md`, and commits to 26 Oct 2026.

**How to read "improved".** It means the code app has a mechanism, fix or test that the canvas
lacks. It does not mean the behaviour is product-approved. By default a canvas defect is
**reproduced bug-for-bug** (CONVENTIONS rules 7–8); a fix is only made under a recorded decision,
marked `SOURCE DEFECT:` / `DIVERGENCE:` and usually kept reversible by a `…CanvasParity` twin.
Where this file says **reproduced**, the code app deliberately keeps the canvas behaviour.
Where it says **fixed**, a decision recorded it. D38–D45 are still PROPOSED, not approved.
Live performance is unmeasured (R-11), and the two latest DEV pushes had no smoke test (D37, D40).

> **Admin screens:** the six were built and connected 19 Oct (D18–D24), then replaced on 22 Oct by
> the RounakDev1 versions (D36). The canvas findings under D18–D24 still stand, but the code now
> follows D36. `PROJECT-MAP.md` still calls the Admin/PM screens "not connected"; that is stale.
> `gap-analysis/README.md` records them as connected.

---

## Part 1 — Cross-cutting improvements

### 1.1 Data volume and delegation
| Canvas challenge | Code app |
|---|---|
| `ClearCollect(col, Filter(T, …))` caps at 2,000 rows (`DefaultConnectedDataSourceMaxGetRowsCount`) with no warning; `in` is not delegable, so A-1's protection query ran on truncated data | Server-side OData `$filter` only, built with the `f.*` helpers in `data/odata.ts` (rule 2) |
| No column list, so Dataverse returns every column (112 on `vsb_projects`) | `$select` on every query (rule 1) |
| Whole-table collections; N+1 round trips (C-4) | Scoped, paged reads; Project Overview uses a skip-token cache, one `@odata.count` per query, prefetch of the next page |

### 1.2 Errors and silent failures
| Canvas challenge | Code app |
|---|---|
| Write errors ignored; app errors captured and never shown (B-4); "Report a problem" does nothing (B-1) | Every read and write goes through `unwrap` (rule 3); `platform/userMessage.ts` maps SDK errors to wording; B-1 is recorded, not copied (D9) |
| Generated `delete()` discards the SDK result, so a 403 looks like success | `deleteRecord` in `data/client.ts` checks it (rule 14) |
| A failed read looks like an empty list | Load-error state "Cost data is unavailable" on every data screen (rule 19), shared `QueryStates` / `useQueryHealth` |
| The header's Permissions row states the platform's answer ("Can edit Project" / "Can view Project") | **Proposed (not approved by the product owner), 30 Nov 2026, D1 / HP-1.** The SDK cannot report the caller's rights and the server decides every write, so the row would read "Can edit Project" for every project, including for a user Dataverse refuses. It is omitted instead (`answersPerRecord: false`, `headerRules.projectPermissionLabel`, UT-HEADER-016/018). A DIVERGENCE: the canvas shows the row. It returns unchanged with a provider that answers (D1 option b or c) |

### 1.3 Data safety
| Canvas challenge | Code app |
|---|---|
| Rows created without an owning business unit become invisible to colleagues, with no error | Every project-scoped create writes `OwningBusinessUnit@odata.bind` (rule 4) |
| Multi-request saves can half-apply | Declared as a `WritePlan` (`data/writePlan.ts`, `executePlan`, `runPlan`), invalidated after each accepted write. Still non-transactional (D6) |
| Date-only values shift a day east of UTC | `dateOnly` from local parts (rule 18) |
| A record deleted by someone else | `recordGone` and `updateRecordIfExists` give a defined outcome |
| A save that fails part-way leaves what it wrote (Generators: a type without its allocations) | **Proposed (not approved), D115:** Add WTG type and an out-of-country type are rolled back when they fail, with **Retry cleanup** if the cleanup fails; flag `createRollback`, off until its DEV check. Replace and apply-to-all are not covered |
| A bulk write without the owning business unit succeeds and hides the rows | **Proposed (not approved), D115:** the Generators bulk transport refuses a target without `owningbusinessunit@odata.bind`, with an empty or repeated id, or with a reserved key, before anything is sent; bulk updates are guarded by an existence read |
| The canvas had no bulk Dataverse actions, so no such failure existed | **Fixed (build gate), D115:** `check:power` now fails when the bulk actions are registered but `power.config.json` has no `environment_<id>` entry. Losing that entry (a CLI rewrite) answered HTTP 501 to every bulk Save and silently dropped each tab to one request per row (D51, 27 Oct 2026). Tests UT-POWERSRC-001..006. Also part of the delete work of D116 |
| A delete that fails transiently, or that answers 404 or "does not exist", is taken as done with nothing read back (Generators) | **Proposed (not approved), D116:** every Generators delete is retried on 429, 503 with `Retry-After`, 500, 504 and network errors (3 tries), counts only 404 or `0x80040217` as gone, and reads "gone" rows back; `confirm` rows are read back after a successful delete when `verifyDeletes` is on (off). Live with no flag, not run against DEV |
| A failed delete or rollback does not say what it removed (Generators) | **Proposed (not approved), D116:** a failed delete job shows `Removed: ... Not removed: ... Press Delete again to finish.`; a failed rollback names only the rows really left. Not run against DEV |
| A type delete cleans up the O&M costs of the first bridge row only (Generators) | **Proposed (not approved), D116:** the O&M clean-up and its guard cover every bridge row and chain member, in any status |
| Two users: a stale save re-creates a row the other user deleted (Generators) | **Proposed (not approved), D116:** the listed updates are guarded (`guardedUpdates`, off until its DEV check); the version check is not built |
| Orphan rows from a failed or declined save are invisible | **Proposed (not approved), D116:** `npm run orphans:generators` reports them read-only and deletes only a reviewed manifest, with a backup first |

### 1.4 Logic, traceability and release control
| Canvas challenge | Code app |
|---|---|
| Logic scattered in `OnSelect` / `OnVisible` / timers across 20,000-line YAML; no tests | Pure functions in `rules.ts` (rule 5); about 3,989 tests in 148 files (last reported run 26 Oct); stable `UT-…` ids (rule 13) |
| Commented-out formulas beside live ones | Rule 10: check which formula is live; rule 11: keep `OnSelect` validation apart from `ItemEnabled` |
| Hard to prove a control matches the canvas | `check-canvas-identities.mjs` (UT-CANVASID) checks name, type and `AccessibleLabel`; canvas-named ids on admin screens went from about 3 to 177 (D36) |
| Tosca cannot find controls | `aria-label` + `data-testid` on every control, enforced by `check-control-labels.mjs` (rule 16) |
| Wording drift | Verbatim strings in `MSG` objects with the canvas control cited (rule 7) |
| No gate before publishing | `npm run verify` plus a pre-push checklist; per-screen gap reports with COVERED / PARTIAL / MISSING / WRONG rows |
| Standard-assumption blue/italic rebuilt per control | One shared style, `components/standardValue.ts` (rule 20, D35); 168 canvas controls audited on 10 screens, 56 fixed |
| A version footer strip on every screen takes 32 px of height and repeats the version already in the header (`lbl_…_FooterVersion`) | **Divergence, proposed (not approved), 27 Oct 2026:** removed once in the shared `AppShell`, so every screen gains the height; the version stays in the header and user menu (D63) |
| Fold chevrons drawn per screen: small and grey on some, blue and large on others | **One shared `ExpandChevron`** on every accordion and card header, enforced by UT-EXPAND (27 Oct 2026, D64, proposed) |
| Same feature built in different ways per screen | Shared kit: `FormPanel`, `ConfirmDialog`, `CountryTechnologyPicker`, `StatusPill`, `RowActions`, `ReorderPanel`, `SettingsAccordion` and others, so one fix reaches every screen |
| Unsaved-changes guard missing or inconsistent | Shared guards: leave guard between screens (PO X1, D35), panel discard guard and `beforeunload` |

### 1.5 Load time and request volume (optimization programme, D160, 23 Nov 2026)

Status of every row: **uncommitted on branch `optimization/stage3`, NOT product-approved, not run on DEV**. Counts are from the wave-recorder tests
(`src/test/waveClient.ts`, ids in the last column), not from DEV timings. A "wave" is a set of reads that start together; one wave costs one round trip.

| Canvas challenge | Code app | Status | Evidence |
|---|---|---|---|
| Every screen loaded whole tables into collections on `OnVisible`, whether or not the screen used them | The OPEX screens load only the OPEX periods: **4 requests in 2 waves, down from 10 in 4**. No chart of accounts and no Land Lease book (OPT-04) | **fixed** | UT-COSTWAVE-OPT-001…004 |
| The same reference table was read again by every control that needed it | One shared read of the CAPEX chart of accounts (memo 30 s, dropped on any admin account write in the same session) serves the cost book, tab strip, Summary totals, Add Cost from Table and Contracts: **1 request where the Summary tab made 3** (OPT-07c). One shared read of the currency table (unfiltered, memo 5 min) serves the OPEX and Land Lease books and the Land Lease dropdown (OPT-07b). A linked contract's Project States come from the shared D159 entry (OPT-07d) | **fixed** (freshness note: D160 §2) | UT-COSTWAVE-OPT-009, UT-COSTREAD-OPT-009…017, UT-SHARED-OPT-001…008 |
| Collections were loaded one after another | A CAPEX tab starts the payer-defaults read beside the chart: **3 waves instead of 4**, 2 when the chart is warm (OPT-05). OPEX sub-account and currency reads start with the cost rows (OPT-06) | **fixed** | UT-COSTWAVE-OPT-005, 010 |
| Paging at 500 rows with many round trips on large collections | The narrow CAPEX cost-row reads page at 5,000: one request per chunk of contracts instead of one per 500 rows (OPT-08a). The standard-assumption read is filtered on the server by the category's sub-accounts instead of reading the whole table (OPT-08b) | **fixed** | UT-COSTWAVE-OPT-007, UT-COSTREAD-OPT-001…008 |
| A save refreshed every collection | Marking a month paid reloads only the cost book; a comment save reloads only the comments; a panel save leaves the comments alone unless it deleted a month row (a payment-date comment points at that row); a contract save no longer refetches payment targets, which are keyed by their contract ids, not their count (OPT-12). The Contracts screen reads the DevCo contracts once (S1-07). Other OPEX no longer reads the O&M device types (OPT-26) | **fixed** | UT-CAPEXINV-OPT-001…008, 101…106, UT-CONTR-OPT-001…006, UT-OPEXLOAD-005…007 |
| Land Lease Save, Delete and standard import wrote row after row | Independent per-row allocation writes of one kind go 8 at a time (deletes 16): a **40-WTG save drops from 44 sequential requests to 9 waves, a contract delete to 7, the import to 9** (OPT-10). Only the per-row allocation writes of one kind run side by side; header, periods and cost go one at a time in plan order, so a failed create never lets a delete land and a refused period update never lets the follower dates land. Reversible with `LEASE_WRITE_PARALLEL`; DIVERGENCE: on a failure, same-kind allocation siblings already in flight may have landed (the thrown error is still the first failure in plan order) | **fixed** (D160 §6) | UT-LLWRITE-010…012, 030…033 (400-seed old-vs-new) |
| OPEX Save, Delete and Add Standard Contract re-read reference tables and wrote one PATCH at a time | No account, sub-account or currency re-read per save; no child query for a child period; cascade, re-chain and child-delete PATCHes go side by side; the standard-contract tail is created in parallel: **a head save with 6 children 9 → 3–4 waves, a head delete 8 → 3, the import 9 → 5** (OPT-11). Reversible with `OPEX_IMPORT_PARALLEL` | **fixed** (D160 §6, divergences) | UT-PWOPEX-001…014 |
| (the code app carried a second, unused Land Lease write path) | About 450 lines removed; OPEX period writes refuse a Land Lease period, so Land Lease has one write implementation (`applyLeaseWrites`) (OPT-34) | **fixed**, no behaviour change | UT-PWRITE-050 |
| Generators: deleting a type waited on a chain of reads | A WTG type delete waits 3 sequential reads (was 4) and a PV type delete 3 (was 5), because the O&M read starts as soon as the device-type read answers; same rows, same plan (OPT-15). The project's country name and currency come from the shared countries list: a save reload makes 1 request (was 2) (OPT-07a, DIVERGENCE). `GENERATORS_PERF.deleteReadWaves`, `countryFromSharedList` | **fixed** (D160 §7) | UT-GENWAVE-OPT-001…007, UT-GENCOUNTRY-OPT-001…005, 101…104 |
| Check List polled every tracking of the project | Waiting for the gate flow to move a cluster polls one tracking row with 3 columns (was all trackings, 11 columns, up to 20 times); Request Approval on a task re-checks that one task by id; the scope row id is read once per country and technology per 30 minutes (OPT-24). Copying templates no longer draws row ids on the single-create path; the land-lease clean-up groups allocations in linear time (OPT-30) | **fixed** (D160 §7) | UT-CHKNARROW-OPT-001…022, UT-CHKMAT-OPT-001…004, UT-GENPLAN-OPT-001…003 |
| Team, Grid Operator, Planning and General Data reloaded everything after a save | Each save reloads only what it wrote: Team the member list (was project + members + 2 directory lookups), Grid Operator its row, Planning permits / acquisition / row+project per job (each with a safety-net test), General Data's cluster-panel save reloads once instead of twice (OPT-13) | **fixed** (D160 §8) | UT-TEAM-OPT-201…203, UT-GRIDOP-OPT-201…203, UT-PLAN-OPT-201…205, UT-GDATA-OPT-101…103 |
| Team: one directory lookup per member, all at once, again after every save | Lookups are remembered per person for 30 minutes and run 6 at a time: a team of 20 costs about 20 requests once, then about 1 per reload; the member descriptions table is read once per visit; the member search waits for a pause in typing (OPT-14, OPT-19; freshness DIVERGENCE, `PERSON_CACHE_MS`) | **fixed** (D160 §8) | UT-TEAM-OPT-001…010, 102, 103 |
| Planning and Milestones loaded their data one step after another | Planning's row and acquisition statuses load in parallel with the project (OPT-16). Milestones takes the country's business unit from the cached countries list, so a load is 1 request (was 2), remembers the Fabric job-type id, and reads one EUR row instead of the whole currency table (OPT-07a/e) | **fixed** (D160 §8) | UT-PLAN-OPT-101…106, UT-MSTONE-OPT-001…012, 101…104 |
| Production, Finance: more requests than needed | Device types of all types in one request per 40 (was one per type); the one-shot generation reuses the project the roll-up just read; Finance's total CAPEX read asks 5,000 rows per page with 2 columns, and the active turbine count filters on the server (OPT-07e, OPT-24, OPT-08a) | **fixed** (D160 §8) | UT-PROD-OPT-001…004, 101, UT-FIN-OPT-001…011 |
| Every Project Management screen waited for a project load of 4 requests in 2 round trips | The gate reads the project row only: **1 request in 1 round trip**, with the cluster-state name from the row's formatted-value annotation (old lookup as fallback); a PM save reloads the session project with 1 request (was 4). Cost routes keep the full load. A direct link to any Cost or PM screen now starts the screen code and the project read at once (OPT-01, OPT-03; DIVERGENCE: Cost cluster-state name from the shared 30-minute list, OPT-07d). `PM_ROW_ONLY_PROJECT_LOAD` | **fixed** (D160 §9) | UT-PROJLOAD-OPT-001…041, UT-SESSION-OPT-001…007, UT-BOOT-OPT-001…016 |
| Check List Settings and the Project Gates screen read more than they showed | The locks read selects 3 columns instead of 9 (three 1,000-character JSON columns dropped), more than 5× smaller (OPT-08c). Gates: approval reads go out together, template managers resolve while the checklist chain loads, an Active toggle / save / reset / delete no longer repeats the Graph lookup for names already shown (freshness DIVERGENCE), Entra single lookups are bounded to 6 (OPT-17). Check List Settings clusters come from the shared Project States entry (OPT-07d) | **fixed** (D160 §10) | UT-ADCHKTBL-OPT-001…006, UT-ADGATE-OPT-001…015, UT-ADCHK-OPT-001…003 |
| Admin screens recomputed their rows on every render | The Gates grid derives its task rows once per dataset (65,538 element reads per render → 400 once, 0 per render, identical output on 40 generated datasets); the Costs and Contracts settings stop regrouping and recomputing the dirty flag per keystroke; the CAPEX hierarchy is grouped by parent once (about 15,000 reads → under 900); CAPEX Accounts guard reads run together with the same message priority (OPT-27, OPT-20) | **fixed** (D160 §10) | UT-ADGATE-OPT-020…024, UT-ADCOST-OPT-001…004, UT-ADCONTR-OPT-001…003, UT-ADCAPEX-OPT-001…006 |
| Typing in the CAPEX Add / Edit panel rebuilt the whole cost grid | The grid repaints only when a rendered input changes: **5 parent renders with unchanged inputs now cost 1 grid render and 1 row build (was 6 and 6)**; 10 window-resize ticks at an unchanged size cost 0 (was 11) and after a width change exactly 1; comment threads group replies once and project only the payments they link to (OPT-25) | **fixed** (D160 §11) | UT-PCFGRID-OPT-001…006, UT-CAPEX-OPT-001, UT-CMT-OPT-001…004 |
| OPEX and Land Lease cards re-derived their rows, gates and warnings on every keystroke | Cards skip re-rendering while a panel is typed in; folded cards compute no rows or gates; OPEX row warnings are computed once per card with the O-4b behaviour kept (O&M 40 rows: 3,040 comparisons → 76; Other OPEX chain of 40: 5,840 → 39); Land Lease `buildContracts` groups once (OPT-26) | **fixed** (D160 §11) | UT-OPEX-OPT-001…006, UT-OPEXUI-OPT-001/002, UT-LLUI-OPT-001/002, UT-LLRULES-OPT-001 |
| The Contracts, OPEX and Land Lease panels validated twice per render | The Save gate reuses the errors already computed, with every message and the order unchanged (Contracts: 1,500 generated forms, 0 mismatches against the old gate); the closing-date split is one pass, bit-identical to the old four (OPT-28) | **fixed** (D160 §11) | UT-CONTR-OPT-001…004, UT-OPEX-OPT-007/008, UT-LLRULES-OPT-002/003 |

### 1.6 Rendering, memory and bundle (frontend optimization programme, D162, 25 Nov 2026)

Status of every row: **uncommitted on branch `feature/frontend-performance-optimization`, NOT product-approved, not run on DEV**.
- Render counts come from jsdom tests (`platform/renderProbe.ts`), each written to fail on the old code first.
- Bytes come from production builds of `ed4354e` and of this branch.

Details: `ProjectDocs/app-docs/frontend-optimization/09`.

| Canvas challenge | Code app | Status | Evidence |
|---|---|---|---|
| (code-app defect) Add Cost from Table lost the user's unsaved edits when the session project refetched (tab return after 5 min, any project invalidation); Save then sent nothing | The sheet keys on whether a project is loaded, not on the project object; app-wide, an unchanged refetch keeps its cached objects (CA-31, FE-C1-02, FE-SH-01) | **fixed** (D162 §2) | UT-ACIDENT-001…003, UT-QSHARE-001…007 |
| The app loaded every screen's controls at start-up | Start-up JavaScript **1,320 → 1,018 KiB minified, 374 → 298 KiB gzip (−20 %)**: the Fluent chunk keeps only what the shell needs, and shared components no longer ride along unused. Every screen's first visit is 6–27 % smaller | **fixed** (D162 §4) | `npm run bundle:report`; `09` §1–2 |
| (code-app cost) Add Cost from Table shipped a spreadsheet formula engine it never uses | The engine is replaced by a stub: the screen's chunk **351 → under 75 KiB**; one formula parser fewer per cell commit. DIVERGENCE (D-2): a typed `=x` shows `=x`, which is also what is saved | **fixed** (D162 §3) | UT-FORMULASTUB-001, 002 |
| Finance, Production and Admin Contracts loaded other screens' code | Finance no longer loads Revenues, Generators or Land Lease modules (−20 % on its first visit); Production no longer loads Land Lease (−16 %); Admin Contracts no longer loads Cost Contracts (−14 %). Each helper was moved, not copied | **fixed** (D162 §4) | UT-ADCONTR-FE-001, 002 (import boundary), UT-CAPEXACC-FE-001, 002 |
| Galleries re-evaluated every control on any change | Typing in a side panel no longer redraws the screen behind it, whether the panel is on screen or still closing. Finance gallery and repayment rows: 12 → 1 rows per keystroke. Production season and negative-price rows: 27 → 0. Check List task table and stepper: 0 per comment keystroke. Contracts cards and DevCo picker: 0. Admin Check List Settings tables: 16 → 0 for 8 keystrokes. Admin Contracts cards: 0 | **fixed** (D162) | UT-FIN-FE-001…004, UT-PROD-FE-001…005, UT-CHK-FE-001/002, UT-CONTRACTS-FE-001…004, UT-ADCHK-FE-001…003, UT-ADCONTR-FE-003/004 |
| The Project Gates grid redrew every gate and task on any click | One status-pill click redraws one row (was 2 full-table renders); opening the editor redraws none | **fixed** (D162) | UT-ADGATE-FE-001…005 |
| Folding a card redrew every card | Land Lease: one card per fold click (was 9). OPEX: one commit per mount and rail switch (was 2) | **fixed** (D162) | UT-LEASE-FE-001, UT-OPEX-FE-001/002 |
| (code-app) The header's error icon appeared only when something else redrew the header; "Report a problem" often missed the error that prompted it | The icon appears when the error is traced. The report is built when the panel opens (D-4) | **fixed** (D162 §3) | UT-SHELLRENDER-001, 003, 006 |
| (code-app) Small lifecycle leaks | The Azure Maps token is refreshed only while a map is shown. The Grid Operator success flash timer is cleared on leave. The CAPEX grid's comment tooltip is removed with the grid. A cancelled load closes its `[VSB]` ACTION line | **fixed** (D162 §4) | UT-MAPTOKEN-FE-001…003, UT-GRIDOP-FE-001/002, UT-CAPEX-FE-001/002, UT-REQLOG-024/025 |
| General Data waited for its data before starting the 1.7 MB map download | The map code starts downloading as the screen mounts, alongside the reads | **fixed** (D162) | UT-GDATA-FE-003 |
| (test gate) The Add Cost grid tests ran react-spreadsheet on the original packages, not the ones the app is built with (since D140) | Vitest now loads the same ES build with the same aliases as the browser | **fixed** (D162 §4) | UT-FORMULASTUB-002 |

---

### 1.7 Reliability and request volume (Dataverse and network programme, D165, 25 Nov 2026)

Status: implemented behind switches on branch `feature/dataverse-network-performance-optimization`, uncommitted, not run on DEV, not product-approved. Switches that are OFF at integration are marked. Details, finding ids and DEV checks: D165 and `ProjectDocs/app-docs/dataverse-network-performance-optimization/`.

| Improvement over the canvas / the earlier build | Status | Finding / decision |
|---|---|---|
| A throttled (429) request is retried with backoff and jitter in every write path; before, a 429 reached the user as a failed save (canvas: no retry at all) | **fixed** (ON) | OR-01, WE-02, CA-01, D165 |
| A request that the platform marked "not processed" can be retried; a create, a bulk call and a flow call are never retried after an unknown outcome | **fixed** (ON) | doc 21 matrix |
| A page-cap error in `fetchAll` is no longer retried (it used to burn up to 150 extra page requests) | **fixed** (ON) | WE-01 |
| Land Lease and OPEX saves refuse to write to a row another user deleted (the canvas PATCH re-created it as an orphan with no project or business unit) | **fixed** (ON); deliberate divergence | CB-01 |
| The cost book refreshes after a failed or partial Land Lease / OPEX write, so a second click cannot import a duplicate standard contract | **fixed** (ON) | CB-02 |
| A delete retried after a partial failure no longer fails because rows already went (Land Lease, OPEX, admin) | **fixed** (ON) | CB-03, AD-05 |
| The CAPEX forecast clean-up survives throttling, continues past a failed row, reports what landed and says a rerun is safe | **fixed** (ON) | AD-01 |
| Check List back-fill cannot bring a deleted tracking back | **fixed** (ON) | PB-14 |
| Planning creates its rows once per project (a retry, focus or second tab cannot run it twice) | **fixed** (ON); owner to confirm | PB-05 |
| Closing the tab while a deferred Add Cost delete is running asks first | **fixed** (ON) | CA-03 |
| A malformed write plan is refused before the first request | **fixed** (ON) | WE-06 |
| Finance can register its bulk tables without a half-saved tranche when the bulk switch is turned on | **fixed** (no switch) | PA-02 |
| Fewer requests: no whole-book reload after a CAPEX paid toggle, panel save or delete; no whole-project Summary refetch after an Add Cost Save; one SPV/DevCo mapping read; comments in the payments wave; Land Lease / OPEX / Contracts duplicated reads removed; Planning, Grid Operator and PM boot reads shared or prefetched; Milestones re-pricing and Check List trackings; one Entra person cache; bounded admin fan-out and narrower Project Gates reloads | **fixed** (ON), counts asserted in tests, not measured on DEV | CA-05, CA-06, CA-08, CA-09, CB-07 to CB-15, PB-03, PB-06, PB-10, PB-12, PB-13, PB-15, PB-16, AD-03, AD-06, AD-08, AD-11 |
| New test and gate: the census tool for `[VSB]` captures; G-REQ keeps direct request sites from growing | **new** | T-00, WE-03 |
| Refused-write text found inside a plan error | **proposed (not approved)**, OFF | WE-07 |
| Finance tranche Save writes only changed schedule rows | **proposed (not approved)**, OFF | PA-03 |
| Stable client ids for creates (headers, CAPEX panel) | **proposed**, OFF until proven on DEV | CB-14, CA-07 |
| One-read O&M guard, by-name environment read, concurrent Check List back-fill, lazy Generators warm-up, request deadlines, global request ceiling | **proposed**, OFF until probed or calibrated | PA-15, PB-08, PB-14, PB-09, CA-02, WE-03 |

## Part 2 — Screen by screen

Status legend: **Connected** = reads and writes live Dataverse. **Reproduced** = canvas defect kept
on purpose. **Fixed** = changed under a recorded decision.

### A. Administration (Application Settings) — 6 screens

All six: connected, no Apply / Apply All (D20; the disabled bars on Contract and Cost were removed too, D67), canvas-named test ids and `AccessibleLabel`s
(D36), shared `FormPanel` / `ConfirmDialog` / `ReorderPanel`, and a per-screen `messages.ts`,
`fixtures.ts` and `writes.test.ts`. None of their tables fires a flow or plugin unless noted.

| Screen | Canvas problem found | What the code app does |
|---|---|---|
| **Default Checklists** (001, D18) | Gap report found 69 requirements: 37 covered, 20 partial, 3 missing, 9 wrong. Reordering relied on the PowerDragDrop component | Native drag-and-drop plus Move up / Move down buttons, no extra library (drag-and-drop was missing from the D36 port until D152, 20 Nov 2026); canvas defects fixed and documented; New-task Active toggle off as in canvas |
| **CAPEX Accounts** (002, D19) | Delete Account checked only the subaccounts; Reorder's `ItemEnabled` is commented out | Delete is also blocked when a contract references the account itself (safer, a documented divergence); reorder kept enabled as in canvas, Dataverse refuses without the privilege; the cascade filter `vsb_month gt N` reproduces `Month > Month(Today())` |
| **Milestones** (003, D21) | The plan called it "blocked by a missing flow", but the flow call is commented out in the canvas | Block cleared and screen connected. Two column errors corrected (primary key `vsb_milestonesstandardassumptionsid`; "Sales End" is `vsb_salesduration`). Apply, per-country Apply and the recalculating badge left out (D20) |
| **Gates & Approvals** (004, D22) | Several column names wrong in earlier code (`vsb_gateisactive`, navigation properties); people search used a wrong source | Two payload builders (one per table); people search through Entra (`aadusers`, enabled users only); Spain, Greece and Romania excluded from the country rail as in canvas; hidden controls (Reset, hidden order label) ported; no invented country-scope rule. A live people-search test is still pending |
| **Contract** (005, D23) | Plugin `DevCoCostRootCapexPlugin` sets the root CAPEX account on DevCo cost creation | Client does not redo the plugin's work. `createdRowRef(n)` lets one write plan reference rows it has just created. DevCo cost table registered. Option-set values corrected |
| **Cost** (006, D24) | Option sets had swapped or invented values (DevCo / SPV, an invented "Portfolio"); currency table name wrong | `costPaidType`, `thresholdType` and unit labels ("EUR/MW(p)", "SUM / MAX / MIN") corrected from `customizations.xml`; DEVEX and OPEX split into tree, drawers and contract table; 10 tables connected |

**Check List Settings UI parity (27 Oct 2026, D64, proposed, not approved):** measured against the live canvas screenshot and
`Admin Project Default Checklists Screen.pa.yaml`.
- **Page title in the header band** (`cmp_Header.Project.Name`) on all six admin screens, as on the PM screens; a visually hidden
  heading stays for screen readers.
- **Text sizes corrected:** row values 12 px (a modern Text `Size` is px) under 14 px Semibold headers; the earlier port had them inverted
  (16 px values, 12 px header).
- **Canvas action icons restored** on the Completion Date and Active buttons (an earlier divergence removed).
- **Hover hints on every panel and dialog ✕** ("Cancel", or "Close" where the canvas says so): the shared `FormPanel` and `ConfirmDialog` carry
  them, so no screen can miss one (D65, proposed). The canvas has 33 such hints; the earlier port had none.
- **12 canvas Save buttons showed a wrong hint** ("Filter projects details list view.", pasted from the filter icon). Fixed: they say "Save"; a test
  (UT-HINTS-001) keeps the pasted text out (D65).
- **Hover and press feedback on row action icons** (Edit, Delete, and the Completion Date / Active buttons): a mid grey fill (#D0D0D0) and the
  pointer cursor on hover, darker while pressed, none while busy or locked. The canvas gives no feedback (`HoverFillColor` transparent);
  this is an addition, shared in `RowActions` so every screen has it (D64 row 7, proposed).
- **One expand / collapse chevron everywhere** (blue, 1.4x, as the Cost cards), shared as `ExpandChevron`, with a test (UT-EXPAND)
  that fails if a screen draws its own small grey one (CONVENTIONS rule 21). Applies to every accordion and card header.
- **Milestones matrix text and column width match the canvas** (28 Oct 2026, D68, proposed, not approved): technology name 14 px, values and
  sub-labels 12 px (the earlier port read the modern Text sizes as pt, so they were 20 px and 16 px), and the blank column 110 px instead of 130.
  The columns now keep their fixed canvas widths instead of stretching with the window, and the strip is 32 px (D68 rows 11-12, found by the browser suite).
  The Edit panel follows the same sizes and the 80 px column layout (D68 rows 5-10), and its inputs show long values in full instead of the
  canvas's clipped "3…" and "0…".
- **Canvas-first parity run found three more differences, now fixed** (29 Oct 2026, D68 rows 13-14, D69, proposed, not approved): the admin left menu opens with both
  groups expanded as the Canvas does; Milestones rows are 55 px with 4 px cell padding (the sub-label no longer wraps to three lines); the country name is 14.6667 px.
  The suite compares the code app with a measured Canvas reference on every run and fails on any unexplained difference.
- **Numbers follow the user's language** (29 Oct 2026, D70, proposed, not approved): on Generators, Planning, Grid Operator, Finance and Revenues the boxes now OPEN in the
  decimal separator their validators read (a German user no longer sees "1.80x" in a box that only accepts "1,80x"), cards and range messages use the language, and the Contracts
  and Capex range messages group in it. The Grid Operator voltage stays dot-only, as in the canvas. A unit test per rule proves that each box's opening text passes its own
  validator in five languages (UT-LOCALE). Found by comparing the code app with the Canvas run.
- **Disabled Apply / Apply to All bars removed** from Admin Contract and Admin Cost (28 Oct 2026, D67, proposed, not approved). The canvas ships
  them permanently disabled with the sync call commented out, so they never did anything; the code app no longer draws them. Tests assert
  they are absent (UT-ADCONTR-936, UT-ADCOST-910).
- **"…" overflow menu for the country / technology tabs** instead of a scrollbar, in the shared tab strip (CAPEX Accounts too).
- **Application Settings panel UX fixes (5 Nov 2026, D85, fixed, awaiting approval).** Reported by the product owner on DEV:
  - **The save spinner covers the whole screen, not just the panel.** The shared `FormPanel` drew its blocking spinner inside the drawer; the drawer slides in with a `translate3d` transform, which makes it the containing block of a `position: fixed` child, so the scrim was only as large as the panel. The spinner is now portalled to the page body for every panel (`busyLabel` and `coverLabel`), and the two screen-level delete spinners of Admin Contract and Admin Cost are portalled too. The canvas spinner is a full-screen component (`cmp_PopUp_Loading`). Tests: UT-SETPANEL-007, 018.
  - **Admin Cost, DEVEX/CAPEX Add / Edit panel: the five clusters list one per line** (Cluster 2 and 3 had run onto one line). Test: UT-ADCOST-937.
  - **The panel's Save and Cancel have the canvas hover again** (`hoverButton` fill, `themePrimary` text and icon; Save, `pcf_btn_AdminCost_RightPanel_Form_AddStandardCost_Button_Save` L10865-10867, and Cancel L10959-10962). The port had left it to Fluent. Applies to every panel that uses the shared footer, so also the Costs and Gates panels. Tests: UT-PANELFTR-011.

- **Cost module side panels, same fixes as Application Settings (5 Nov 2026, D88, fixed, awaiting approval).** All eight Cost panels (Contracts x3, Capex Costs, Capex comments, OPEX, Land Lease, Add Costs from Table):
  - **The write spinner covers the whole screen.** `WriteStatus` now portals its overlay to the page body. Add Costs from Table and the Capex comments panel rendered it inside the panel, so the dimmed layer was panel-sized (same cause as D85). Test: UT-WSTATUS-005.
  - **The ✕ is centred in the header bar, as the canvas icon is** (`ico_…_Cancel`: `Y: =Parent.Height/2-Self.Height/2`). It sat about 2 px low in the 48 px bar and about 7 px high on Land Lease, whose skin zeroes the header padding. `FormPanel centerClose` (opt-in, the Application Settings and PM panels are untouched). Tests: UT-SETPANEL-024, UT-COSTCLOSE-002, 003.
  - **The ✕ hover is the shared one** (translucent white fill, icon stays white). Every Cost panel already inherited it; UT-COSTCLOSE-001 and 004 stop a screen skin from restyling the ✕.

**Net on 22 Oct (D36):** a collapsed-rail defect (CA-1) was fixed to follow the live
`pcf_Left_Navigation_Menu.Items` formula (test `UT-RAIL-003`). Five behaviours still contradict
earlier decisions D19, D22 and D24 and are waiting on the product owner (D36 §6).

### B. Project Management — 10 screens (connected 19–20 Oct, D25–D34)

| Screen | Canvas problem found | What the code app does |
|---|---|---|
| **General Data / New Project** (D25) | Terrain, local tax tables and shareholder entities were thought to be Fabric SQL | Confirmed they are Dataverse tables and connected them (5 tables). **Creating a new project** added on 20 Oct (PO). Cancellation flow for gate approvals left out until D81 (4 Nov 2026), now called between Patch #2 and the Draft return; leave guard added in D35. **3 Nov 2026 (commits 260fb5b / 73e4cc6 on master, merged 4 Nov, D82):** the municipality comboboxes back to the canvas rules (user, 3 Nov) — Germany searches the Area's municipalities from the first letter and lists them all (a 5,000-row page, not 50), France waits for three letters, a click starts a fresh search instead of editing the chosen name; DIVERGENCE recorded in the code: no `DelayOutput` |
| **Milestones** (D26) | Plan said "formally blocked" by a missing flow | Cleared: the flow call sits inside a comment block. 4 SOURCE DEFECTs fixed; the COD guard, FID re-pricing and recalculating notice connected. Default revenue seed stays unconnected (Fabric SQL, D2) |
| **Generators** (D27) | Module-permission flows send mails and Teams cards; a type Save blocker and a PV supplier write error | Both fixed. 7 SOURCE DEFECTs fixed; 10 tables connected; permission-request controls shown but disabled with an `EXCLUDED.*` tooltip; `CommandBar` gained a tooltip for a disabled command. **4 Nov 2026 (D89, proposed):** the WTG type panel names the hidden reason Save is disabled (no price for the count, no inflation index for the FID year, a 0 m hub height), where the canvas shows nothing; the Save rule itself is unchanged |
| **Production** (D28) | Seasonality and negative-price values come from Fabric SQL | Shows a clear "not connected" notice instead of silently blank values; save, delete, activate / deactivate, project roll-up and the one-shot standard Land Lease / Other OPEX / O&M contracts are connected |
| **Checklist** (D29) | Approval buttons start flows (mails, Teams cards) | Everything not tied to a flow is connected: back-fill, tracking, materialisation, Complete / In Progress, comments, ungated moves, Reset, Abandon / Inactivate / Activate. Approval buttons visible but disabled until D81 (4 Nov 2026), now wired to the four flows (Request Approval in both modes, Cancel Approval Request, the row ✕). **3 Nov 2026 parity pass (commits 5271005 / 260fb5b on master, merged 4 Nov, D82):** Country Description stops before Completion Date as on the canvas; no hover / pressed highlight on a record; canvas hover fills on In Progress / Complete, a green Complete keeps its colour and paints at once while its write runs; the stepper tick bold and white; the Comment and Cluster Movement panels no longer close on an outside click; the Request Approval arrow and the cluster-name hover text; the page lock lists all four sections with no project |
| **Checklist, UI parity** (27 Oct, D66, proposed) | Screenshot comparison with the canvas | Mail / People gate icon at 20 px; state text lined up across the stage cards; the clock under the gate; plain refresh icon; 16 px text and a plain ✕ on three action buttons; table capped at 1520 px (a table ignores `max-width`, so it had filled the window); 37 px rows with 80 x 26 toggles; Note comment icon and a 20 px approval icon in the canvas colours |
| **Team** (D30) | Office 365 Users search | Entra (`aadusers`) people search and pre-selection (D25-Q6); 5 SOURCE DEFECTs fixed; add / edit / delete a member |
| **Planning** (D31) | Description lookup name guessed wrongly in earlier code; acquisition type caption mismatch | Correct names from generated models; get-or-create of planning and acquisition rows on visit; permit add / edit / delete; Save and Clear & Save; 33 canvas ids verified |
| **Grid Operator** (D32) | Gap report: 53 requirements, 24 covered, 12 partial, 10 missing, 7 wrong | Save as one create or update with Project and Owning Business Unit; 16 canvas ids verified; no flow or plugin on its table |
| **Revenues** (D33) | Gap report: 118 requirements, 45 covered, 27 partial, 23 missing, 23 wrong | Contract save with the 14 standard flags, hedge 100 % check, individual volumes, balancing price; stale hedge-type choice removed; the five live hidden-control items ported. Standard-assumption engine runs but has no rows until Fabric is connected (D2) |
| **Finance** (D34) | Gap report: 126 requirements, 50 covered, 33 partial, 12 missing, 31 wrong | Financing options and cascade, VAT / Decommissioning / tranche / DSRA activate-deactivate, tranche delete cascade, repayment amounts and step-up margins; Boolean option fix; four Date Only columns written as `yyyy-mm-dd`. Debt, Banks and KfW tranche assumptions are Fabric SQL and stay empty with a visible notice |

**Net on 20 Oct (D35):** standard-assumption styling applied across 10 screens; unsaved-changes guard added; M4 on Generators; Planning identity gate.

### C. Project Overview (landing screen)

| Canvas challenge | Code app |
|---|---|
| App opened one specific hard-coded test project when no `projectId` was given (A-2) | No fallback project; a missing project is a defined state |
| Project grid read through collections, capped at 2,000 rows | Server-paged, 200 per page, with a skip-token cache |
| Page 2 blank, then Next disabled (CA-2) | `maxPageSize` instead of `$top`, which had suppressed the paging cookie (D41, D42) |
| "Page 6 of 7" with Next disabled (CA-3) | `vsb_projectid` tie-breaker and a walk-derived total (D44) |
| Page count 7 against the canvas's 6 (CA-4) | Count follows `RoundUp(TotalRows / PageSize)` over named and blank segments together; property test of 2,704 cases, 0 failures (D45) |
| Next-page lag | Count once per walk, concurrent probe, prefetch of the next page, memoised rows (selection re-renders 1–2 rows, not 200) (D43) |
| New-tab links opened the wrong app during `pac code run` | `resolvePlayAppUrl` is environment-aware; `costScreen` / `pmScreen` / `projectId` parameters carry the target (rule 12) |
| **Open:** Next gate and `clampPage` differ from the canvas (canvas resets to page 1); the code app hides inactive projects, the canvas lists them (G2) | PROPOSED, awaiting the product owner |

### D. Cost — DEVEX / CAPEX

| Canvas challenge | Code app |
|---|---|
| The custom PCF grid is a dependency outside the app | Real PCF renderer ported and vendored (`DatasetParser.js`, `GridRenderer.js`, `ActionDropdown.js` and the stylesheet), documented in `PCF-RENDERER-PORT.md` |
| New equal-distribution contract never gets Average Payment or cluster link (C-7) | **Fixed**: `saveCostLine` computes `vsb_averagepayment` and binds `vsb_LinkedCluster` on create (D38 §9 Q4 asks whether to keep or revert) |
| The two entry paths select different tabs depending on load timing (D-7) | **Fixed**: category comes from `?category=` and defaults to the Summary tab, so the landing tab is deterministic |
| Comment numbering stored in the name; deleting a thread renames others (N-4) | **Reproduced** (marked `SOURCE DEFECT: N-4`, test `UT-CMT-037`); a real fix needs a schema change |
| Resolving one thread resolves them all (N-5, `Not()` wraps the whole `And`) | **Fixed**: `resolveThread` / `reopenThread` scope to the thread and its replies. Raised for client confirmation |
| CAPEX deletes bypassed the result check | Delete safety pass via `deleteRecord` (D38; backlog H-2) |
| Gap report of 23 Oct | 65 rows: 51 covered, 7 partial, 2 missing, 5 wrong; 12-item UI register for popups; D39 popup and dialog chrome fixes (every item PROPOSED) |
| Cost book logic spread across screens | Complete cost-book data layer and domain logic for CAPEX and OPEX (`data/costBook.ts`, `domain/costStandards.ts`, `domain/contractStandards.ts`, 26 Oct) |

- **Capex panel, Total Costs accepts only what the canvas validates (5 Nov 2026, D93, fixed, awaiting approval).** The box was a browser number field: a typed `e` (or `abc`, `-`, `.`) showed in the box while the browser reported an empty value, so no message appeared and the user was never told. The canvas box is a plain text input (`MaxLength: 512`) whose red label `lbl_AddContract_RightPanel_TotalCost_ErrorMessage_1` shows for any non-blank value that is not an integer in range. It is now a text box with a numeric keypad hint, so the existing `validateTotalCost` message shows and Save stays disabled. Tests: UT-CAPEXTOTAL-001..003. The month boxes of an Individual contract have the same pattern and are not changed yet (D93).

- **Capex panel and grid, 15 decisions settled by following the Canvas (5 Nov 2026, D90, reproduced / fixed, awaiting approval).** Following the Canvas here means the code app **loses** some safeguards it had added: month amounts out of range, a payment-date comment with no month, and a spaces-only Description can be saved again; relinking no longer deletes payment-date comments. It also **gains** Canvas features that were missing: the author gate on comment Edit / Delete / Reset, the header logo to the PM app, the standard blue-italic styling on every listed field, the edited-from-spreadsheet warning, the Canvas menu rule for standard contracts (start cluster 6 offers none, refusal at creation as a toast), the grid payer tag from Cost Type alone, the panel year list `Year(start)` to `Year(end)+3`, and the stored start/end JSON in Canvas key order. Full list with canvas lines: D90.

- **Capex panel and grid, the remaining run failures fixed to the Canvas (5 Nov 2026, D91, fixed, awaiting approval).** Linked Cluster is cleared when the cluster-linked paid dialog is confirmed (the contract was staying linked: a data-integrity defect); a contract created in the panel is a Powerapps one and an Individual contract stores the sum of its months as its Total Cost; every cost row of a standard contract carries its assumption; a standard contract is checked live against Dataverse before creation; Save needs a change since the panel opened and, for Individual % Values, a Total Cost; the Average Amount shows `total / n` to two decimals; a new contract's payer follows the sub-account mapping; the cluster timeline never loses a band; month boxes show a typed letter with its message instead of swallowing it; message wording, hover texts and the cluster checkbox `aria-label` follow the Canvas. Full list: D91.

- **Side-panel close icon centred in the bar, root cause fixed (5 Nov 2026, D92, fixed, awaiting approval).** Fluent pins the ✕ to the top of its row (`align-self: start`), which left it 8-10 px above the middle on every Cost panel and the Revenues panels; the first fix (D88) made it worse by stretching the row. The ✕ is now centred as the canvas icon is (`Y: =Parent.Height/2-Self.Height/2`), and the stray Fluent focus box around it is hidden.

- **Capex panel, six more Canvas parities from test run 2 (5 Nov 2026, D96, fixed, awaiting approval).** An Individual contract's months are checked when Save is clicked, with the Canvas strip texts, instead of silently disabling Save; an unreadable or cleared month box is blank after Recalculate; the Link to Milestone and Distribution Frequency dropdowns carry the Canvas control names (and the identity gate now covers `CostSelect`); a duplicate standard contract is an Information notice and leaves the menu; a standard contract whose payments come out empty is refused; the paid write shows the Canvas spinner texts.

- **Capex Comments panel, no "Required" under an empty Year (1 Dec 2026, CA-32, fixed, awaiting approval).** The code app showed its own red "Required" under Year the moment "Comments to payment date" was chosen, before the user had touched the field, and it never blocked Save. The canvas has no such text (`drp_Draft_Edit_Year_Value`, `:9213-9263`; Save reads blank comment text only, `:10058-10067`). The message is removed; Save is unchanged. UT-CMT-056, UT-CMT-074.

- **Capex Comments Save keeps its status until the grid is current (1 Dec 2026, CA-33, fixed, awaiting approval).** The code app ended "Saving comments..." when the grid's re-read of the comments STARTED, so a deleted comment's red dot stayed on the grid for the length of that read. The canvas keeps its spinner through `Select(btn_Capex_Cost_Refresh_Capex_Cost_Code)` (`:10216-10222`); the status now waits for the re-read, as the canvas does. A delete that has landed also leaves the cached threads at once, so the dot goes as soon as the delete returns (an improvement on the canvas, which waits for its full refresh). UT-CMT-GRIDSYNC-001/002/003, UT-CAPEXINV-OPT-107/108.

### E. Cost — Add Cost from Table

| Canvas challenge | Code app |
|---|---|
| Deleting a contract's description deletes the contract and **all** its historical costs because the guard is commented out (A-1) | **Reproduced on purpose** as `CANVAS_PARITY_DELETION = true` (client-confirmed, rule 15), now with a safety net, `identityRoundTripFailures`, added after the Wirmighausen incident (about 168 CAPEX rows lost to one save) |
| Year range off by one for projects longer than 15 years (C-1) | The CAPEX screen's correct `max − min + 1` form is the one used |
| Duplicate-contract error can name the wrong account (C-2) | Not reproduced |
| Whole save is a long timer in the canvas | Phased save as a write plan; still non-transactional |
| The table opened as a centred 90 % × 90 % pop-up over a scrim, unlike every other form | **Divergence, proposed (not approved), 26 Oct 2026:** opens as the shared right-docked `FormPanel` at about 95 % width (new `grid` preset) over the DEVEX/CAPEX screen, so the grid keeps its room and the panel behaves like the other features. The URL `/costs/add-from-table` stays a deep link. Behaviour, ids and the save logic are unchanged; Cancel still closes without a prompt. Checked in the browser by the user, who found it good; recorded as D62 |

- **Add Costs from Table, pasting a table again no longer cuts it off at the changed row (1 Dec 2026, CA-34, D166, fixed, awaiting approval).** The PCF sheet (and so the canvas) works out how long a whole-worksheet paste is from the rows that differ from the sheet, so pasting a table over its earlier version with one contract changed kept it only up to that contract and dropped every unchanged row after it (the stakeholders' report; a Save then deletes the dropped contracts). The paste's own length, read from the clipboard, now says how far the table runs. A whole-worksheet paste still replaces the sheet, an identical paste still changes nothing, and the canvas rule is kept as `wholeSheetKeepRowsCanvasParity` behind `WHOLE_SHEET_PASTE_EXTENT`. The paste's length has no time limit, so a big table that takes the sheet seconds to rebuild is kept whole too (second pass, 1 Dec 2026). The same fix covers a table pasted with a wrong entry (Apply VAT, Cost Paid By, Depreciation, a text month; CA-35): the row with the error used to be the one row that differed, so the table ended there; now the whole table is pasted, the wrong entry is cleared as before and the validation reports it. UT-ADDCOST-PASTE-010..015, 020..026, 030..034.

### F. Cost — Contracts

| Canvas challenge | Code app |
|---|---|
| `Margin = No` still adds the fixed margin; a bad percentage wipes the total (C-6, D3) | Fixed in the rebuild, with canvas behaviour kept as `totalCostOfContractCanvasParity`; tests `UT-CON-029` and `UT-CON-030` (needs final sign-off) |
| Wrong field tested in one validation message (D-3); two format strings disagree | Corrected, with the original noted |
| A blank required field greys out Save with no message (D-4) | Blank is reported (D4) |
| Delete is gated on Edit permission (D-5) | Delete gated on Delete permission (D5); until D1 is decided a 403 becomes a message |
| Payment date stored as text (D-6) | Kept as text, flagged as a schema decision (D7); parse errors no longer swallowed |
| Save is three separate requests | Declared and tested as a plan; still non-transactional (D6) |

### G. Cost — OPEX (Operation & Maintenance and Other OPEX)

Found while porting about 8,900 lines of canvas code: 13 numbered defects (O-1 … O-13), each
pinned by a `UT-OPEX-###` test.

- **Reproduced with a parity twin:** Edit / Delete missing selection and permission checks on the
  O&M bar (O-1); Save unreachable on Italian projects (O-2); unreachable cascade warning (O-3);
  one-row badge per device card (O-4); warning icon on every row (O-4b); duplicate guard that is
  project-wide (O-8); inflation "off" and "0.0 %" indistinguishable (O-9); wrong-row month loss
  in the start-date picker (O-6, `defectiveMonths` makes the loss visible).
- **Corrected:** start-date error `.Text` / `.Visible` inverted (O-12). Period ordering by text
  (`… - 10` before `… - 2`, O-5) was corrected, then reproduced again on 26 Oct for the Add
  Period and Delete gates.
- A shared `OpexScreen` now holds the logic that the canvas copied between two tabs.

### H. Cost — Land Lease

Found while porting about 6,100 canvas lines against the newer `.pa.yaml`: 13 defects
(LL-D1 … LL-D13) and one resolved ambiguity, each pinned by a `UT-LAND-###` test.

- **Corrected with a parity twin:** period 9 wraps to a second Period 1, with no cap on Add Period
  (LL-D1, `nextPeriodCanvasParity`); stale cost header after deselect (LL-D5); inverted blank
  start-date error that let a blank date save silently (LL-D6).
- **Reproduced:** one-time payment saving a blank economic row (LL-D7, `UT-LAND-085`, because
  live data may already hold that shape); standard import chaining dates off Description order
  (LL-D8); allocation names beginning with `-`, **confirmed in live Dataverse** (LL-D9).
- **Resolved with the client:** `Text(x, "…0.00 %")` shows `20.00 %`, not `2,000.00 %`.
- **UI parity (26 Oct):** grid, Add/Edit panel and delete popups matched to the canvas (650 px
  panel, 42 px headers, scrollbar, 11 pt captions, canvas date picker, dropdown lists), through an
  optional `canvasFooter` setting on `ConfirmDialog` used only here.
- **Parity run fixes (3 Nov 2026, D79, uncommitted):**
  - **Fixed:** a refused delete now fails visibly. Land Lease, OPEX and Contracts deletes go through `deleteRecord`
    (CA-27; the canvas `Remove` is silent too).
  - **Reproduced:** the text sizes, weights and colours are now the canvas values; the earlier +0.5 pt is gone.
    Validation matches the canvas for spaces and `"1."` (V1–V3), with the earlier trimming kept as the
    `"trimmed"` twin. A Year change clears the custom inflation % (V4, `SOURCE DEFECT` reproduced).
  - **Fixed (rule 16):** the Year / Month / Month accessible names; the period row's hover text (X1, X2).
  - **New gate:** the Land Lease Playwright parity suite (`e2e/landlease.*`; rule map
    `e2e/RULEMAP-land-lease.md`).
- **Parity harness fixes (4 Nov 2026, D80 §3, uncommitted; confirmed live in run 16: 0 new differences):**
  - **Reproduced:** "Add Period" clears the selected row while its panel is open, as the canvas arm `"newLandLeasePeriodKey"`
    (LL:396) blanks `locSelectedLandLeasePeriod` (`leaseSelectionOnAddPeriod`, UT-LEASE-SEL-006, UT-LLUI-017). Edit keeps
    the row, as before.
  - **Reproduced (rule 6):** the panel dropdown values are the modern controls' rgb(36, 36, 36), not this app's #000
    (`MODERN_TEXT`, shared with the toggle captions of D79); the delete pop-up title and description are the canvas 11 pt
    again (D49 §1 had enlarged them to 15.6 / 15.4 px).
  - **Fixed, shared:** the card toolbars' icon box and first-command offset (see the D80 entry below).
- **Period start chain (17 Nov 2026, D118, fixed, awaiting approval):**
  - **Fixed (divergence):** the Start Date picker is disabled on every period after Period 1, so a later period's start cannot
    be typed off the previous period's End Date + 1 day (the canvas leaves it editable). `startDateEditable`,
    canvas twin `startDateEditableCanvasParity`. Tests: UT-PCHAIN-001, 002, 030, 031 (UT-LLUI-009 updated).
  - **Fixed (divergence):** saving a Land Lease period re-chains the periods after it, as OPEX already does
    (`planFollowingLeaseStarts`, UT-PCHAIN-003..011); an aligned contract writes nothing.
  - **Fixed (divergence):** an OPEX Save of an earlier period also repairs following periods whose stored start drifted (hand-typed
    before the picker was disabled, D98); an aligned chain writes nothing. Other OPEX and Operation & Maintenance already
    follow end + 1 on Add Period (UT-PCHAIN-020..025).

---

## Part 3 — What the code app does not improve yet

- **Privileges (D1, D12):** no SDK equivalent of `DataSourceInfo` / `RecordInfo`; the provisional
  answer is "server refuses, a 403 becomes a message". Delete Project is visible but disabled.
- **Non-transactional saves (D6):** the SDK has no changeset; a custom API would be needed.
- **Concurrency (R-12):** no optimistic-concurrency check between two people or tabs.
- **Scale and performance (R-10, R-11):** `fetchAll` caps at 50 pages × 500 rows; `@odata.count`
  caps at 5,000; the Fluent chunk is about 570 kB gzipped; live performance is unmeasured.
- **Fabric SQL assumptions (D2):** Revenues, Finance, Production and Milestones seeds stay empty,
  with a visible notice. Deliberately not touched.
- **Flows that send mails and Teams cards** (approvals, module permissions) are shown disabled, not
  rebuilt.
- **No scripted browser walk (G-WALK)** and no automated check that the owning business unit is
  set (G-OWN). The last two DEV pushes (D37, D40) had the smoke test waived.
- **Canvas defects reproduced until the client signs off (R-16)**, including `CANVAS_PARITY_DELETION`.
- **Not product-approved:** D36 §4–§6, D38, D39 and D41–D45.
- **Waiting on the product owner:** D36 contradictions with D19, D22 and D24; the disabled Apply
  bars (D20); labels still containing record data; the Overview `clampPage` and inactive-project
  questions (G2).

## Parity run, Application Settings (29 Oct 2026, D71) — fixed

- **Project Gates:** header, people and gate/task text sizes and colours now equal the Canvas; Status column and Add Task inset aligned.
- **CAPEX Accounts:** account caption size aligned (13.3333 px).
- **Costs / Contracts:** page inset and breadcrumb size aligned.
- **Check List Settings:** command bar height and caption inset aligned.
- **New gate:** `e2e/appsettings.parity.spec.ts` compares each screen with the Canvas, text by text.

## Request log (29 Oct 2026, D72) — fixed / new

- **Cross-cutting:** every request, data call, page load and save now prints a `[VSB]` line in the browser console (requests, rows, milliseconds), in every build. The canvas has no such trace. The Add Cost from Table lines use the same format.
- **Fixed (3 Nov 2026, D79, CA-28):** a load named by its raw query key printed the project GUID; `keyText` now prints `<id>` (UT-REQLOG-023).
- **New (25 Nov 2026, D164, proposed, not approved):** in the Production environment (`vsb_EnvironmentName` = `Prod`) the app prints nothing to the browser console, on any screen, for any operation: the `[VSB]` request log, the save reports, the Application Insights start-up lines and the Application Insights SDK's own console output are all behind one gate (`platform/consoleGate.ts`). Every other environment prints exactly what it printed before. Lines produced before the variable has been read are held and then printed (not Prod) or discarded (Prod); if the variable cannot be read, nothing is printed. The canvas app has no console trace at all (UT-CONGATE-001…025, UT-AIDIAG-021…023).

## Add Cost from Table, year view (29 Oct 2026, D73) — removed 19 Nov 2026 (D139)

- A "Show all years" switch limited the table to the current year's columns, so clicking and Tab were fast on big sheets. **Removed (D139):** the sheet always shows every year again, as the canvas does.

## Add Cost from Table, typing with every year shown (19 Nov 2026, D139) — fixed

- **Fixed:** typing in a cell redrew the whole sheet (about 28,000 cells) up to three times per keystroke, and re-read and re-validated the whole sheet each time. Now an edit rebuilds only its own row, the grid is not reloaded when it already shows the typed value, and the read-back and validation wait for a 200 ms pause. Save reads back an edit made within that pause first, so it always saves what the grid shows. In a jsdom benchmark a keystroke went from about 3.5–6.1 s to 1.1–1.8 s. One redraw per keystroke remains, inside `react-spreadsheet` itself.
- **Fixed (D140):** in a real browser typing still took 0.6–1.9 s per key. Now the grid's cells update only when their own state changes (`src/platform/useContextSelector.ts`), and only the cells in view are drawn, with column widths pinned from every row. Measured on the real screen in Edge (production build): a keystroke 21–28 ms, a click 16–33 ms, scrolling smooth. Selection, keys, copy, paste and Save still work on the whole sheet.

## Add Cost from Table, text colour of the read-only rows (20 Nov 2026) — fixed

- **Fixed:** the header row and the grey account rows (`80000`, `Turbine / PV Supply Agreement`, `*Account*`) were drawn in light grey; the canvas draws them black. `react-spreadsheet` adds `.Spreadsheet__cell--readonly { color: rgba(0, 0, 0, 0.4) }` when the sheet loads, after the app's stylesheet, so at equal specificity it beat the ported `.header` / `.filled-row` black. In the PCF the control's CSS loaded last, so black won there. `MySpreadsheet.css` now sets black on `.Spreadsheet__cell.header` and `.Spreadsheet__cell.filled-row`, which outrank the library's rule whatever the load order. Column letters and row numbers stay grey, as in the canvas. CSS only; no test (jsdom does not apply the cascade), checked against the user's DEV and canvas screenshots, 20 Nov 2026; not yet seen in a browser after the change.

## One-hour parity harness, any screen (3–4 Nov 2026, D80) — new gate, proposed (not approved)

- **New gate:** `npm run parity` checks one screen across every layer, in both apps, within an hour. The layers are visual,
  UX, validation (every input in both apps), gates, write flows with Owning Business Unit, and platform. The Land Lease full
  run takes 30 min on DEV (run 9, 4 Nov 2026). A screen is a manifest
  (`e2e/screens/<slug>/manifest.ts`), not new specs. The canvas has no automated parity check.
- **Code app (test-only):** `platform/e2eHook.ts` exposes `window.__vsbIdle()` only when the harness sets `localStorage
  __vsbE2E`, and `LoadingOverlay` marks itself `data-vsb-busy`. Users see no change.
- **Harness defects fixed during the live runs (3–4 Nov 2026):**
  - Lanes now run in default mode, and an over-budget lane only gets a warning; before, one failure cost the rest of the lane.
  - A screen is read only once its rest marker shows (`openScreenReady`).
  - The code-app frame is matched by origin; before, the write cleanup ran in the player page and left 14 `PW-` rows, which
    the new `parity:sweep` removed.
  - Validation messages are read in one page call, down from 23 s to about 4 s per Canvas input.
  - A visual state can wait for its panel (`until`).
  - The Land Lease text window starts at y 80, so the first card title is captured.
  - A folded Canvas card's clipped command is never chosen (the standard import had used the wrong card).
  - A Canvas row selection accounts for the gallery's Selected card.
  - The preflight reloads a Canvas player stuck on "Fetching your app" once, and a row click waits for the rows to show.
  - The Land Lease text window starts at y 50, so an open panel's top fields are compared too.
- **Proved:** the mutation proof (6 deliberate code-app changes, one per layer) is caught 6 of 6 (4 Nov 2026). Runs 12
  and 13 were clean.
- **Found by the harness, then fixed (4 Nov 2026, D80 §3, on the user's go-ahead; confirmed live in run 16, 37 min 10 s,
  0 new differences):**
  - **Fixed (rule 16), CA-30:** every date field's calendar button now carries `<field test id>-calendar` and the caption
    "Open calendar" (shared `DateInput`; UT-DATEFIELD-005). The canvas picker has no separate control for it.
  - **Fixed, shared:** the command rows' icon box is the PowerCAT 16 px, not Fluent's 20 px, and the first command's 3 px
    pull is gone, so every command bar's captions sit where the canvas's do (`commandRow.ts`; measured on Land Lease, the
    other screens are re-measured in their next parity run).
  - **Harness, fixed:** CSS-drawn texts (`::before` / `::after` with a quoted `content`) are read as texts, and a native
    `<select>` value is placed where its text starts (UT-PHREAD-DOM-004…006). Before, 64 of the Land Lease "differences"
    were these two measuring artefacts plus the four code-app differences listed under section H.

## The PM app's cloud flows in the code app (4 Nov 2026, D81) — in progress (not approved for DEV)

- **Connected (Check List, General Data):** the four approval flows the canvas calls are called from the code app through
  one typed module (`data/flows.ts`), each inside one job with the canvas's writes before and after it, in the canvas
  order (`PlanJob.then`). The controls D29 / D25 had disabled (Request Approval, Cancel Approval Request, the row ✕, the
  start-cluster change during a Draft approval) work as the canvas's.
- **Fixed (rule 3):** a flow the platform refuses, or a checklist cancellation that answers `success: false`, is shown as
  an error; the canvas stored the result in a context variable and showed nothing. The General Data cancellation keeps
  the canvas `IfError(…, false)` (the save goes on) but logs the failure with its cause (rule 23).
- **Fixed (rule 23):** every flow call prints a `[VSB] DATA execute flow <name>` line with its time and outcome; the
  canvas had no trace.
- **New gate:** `check:power` verifies each flow's schema and registration and prints the `pa app add flow` command for a
  missing one.
- **Reproduced (DIVERGENCE recorded):** the General Data cancellation's gate record is looked up in the project's own
  country and technology; the canvas `LookUp` ran across all countries and took the first row for that cluster.
- **Connection references:** nothing to add in the code app — the flows' actions run through the solution's connection
  references, all bound in DEV to the service account's connections (`16-PM-FLOWS-IN-THE-CODE-APP.md` §3). Found: two
  Generators flows use *Provided by run-only user* connections, which a code app cannot supply (§3b); they wait for that
  setting.

## Troubleshooting aids (29 Oct 2026, D74) — new

- **Cross-cutting:** console lines carry an action id, errors print their Dataverse root cause with the route, slow requests and actions are flagged `SLOW`, and unhandled errors are logged with the last actions. The canvas silently swallowed these (`App.OnError`, B-1).

## Contracts, OPEX and Land Lease test run 3 (6 Nov 2026, D100, D101) — fixed / reproduced / proposed

Not committed. Where a row says **fixed**, the code app was changed to follow the Canvas; the improvement over the earlier build is that the difference is gone and pinned by a test.

| Screen | Change | Status |
|---|---|---|
| Contracts | Card figures `###,##0` (blank as 0), `RoundUp` for Plan and calculated totals, integer total stored, margin only with Margin = Yes in one decimal, payment-target % one decimal | fixed |
| Contracts | Margin Fixed Value accepts two decimals; range message "0 and 100.0"; Rights total blocked only when not an integer | fixed |
| Contracts | Standard blue/italic on the card and edit-panel margin, restored on Reset; Margin and Margin-type change reset the boxes to 0 | fixed |
| Contracts | A failed DevCo link create is shown (`unwrap`), not silent (CONTR-081) | fixed (a silent-failure bug removed) |
| Contracts | Rights contract written as the Canvas writes it (`BoP RC-…`, 7 columns, 'Total cost of contract [EUR]', no DevCo rows) | fixed (reproduces a Canvas source defect in the name) |
| Contracts | Add Period needs a selected card and a sum under 100, pre-fills "<base> - n+1" and locks Description; Edit and Delete need the selected card; targets sorted by Created On; card expanded and selection cleared after Save; Cancel and ✕ clear the target | fixed |
| Contracts | Contracts, targets and DevCo links re-read on every visit; hover texts on card header, captions and the used-account tooltip; Monday week start and project-start calendar on the closing date | fixed |
| OPEX | No card open at load; Other OPEX keeps its fold state; aria-labels "Year", "Month", "Month"; hover texts; Description limit 100 | fixed |
| OPEX | The live create and the standard import write what the Canvas writes (Name, COD year + 1, area, profile, threshold, `timezoneruleversionnumber` 4, one contract per Period-1 assumption) | fixed (the tests had pinned helpers the live path did not call) |
| OPEX | A lone space is not blank (numeric message, Save off), with the `"trimmed"` twin; Country Inflation Profile on lets Save enable; duplicate description compared without case; Threshold resets; selection cleared after Save | fixed / reproduced |
| OPEX | Start Date flag follows the edited Canvas: Add Contract Type Yes, follow-on from the parent, picker compares with the default date; Start Date editable only on a root; reset icon root-only; a stored Blank flag stays Blank | fixed (edited Canvas confirmed as reference, D100) |
| OPEX | Save re-chains the periods that follow an edited period when its start date or duration changed, and copies the flag to the child periods; failures of those steps are shown, the save continues | fixed || OPEX | Area dropdown hidden on Italian projects but defaulted to the project zone, so Save works | reproduced (O-2) with a working Save |
| Land Lease | Picking a Start Date clears the standard flag; header save writes PLN/EUR by country; picking generators by hand no longer changes "Allocate to all WTGs" or the saved flag; Save needs a generator | fixed |
| Land Lease | Inflation Profile off resets country, year, Area and profile; Start Year and profile follow the Start Date and Area; One-Time Payment restores stored values; payment blocks 2 and 3 follow their own flags | fixed |
| Land Lease | The save runs the header, allocation and period steps independently and reports every failure; the allocation Name uses the new description; case-insensitive "Standard" | fixed |
| Land Lease | F5 keeps the route and "Cost data is unavailable" shows on a failed read | improvement over the Canvas (already built; LEASE-003) |
| All three | Reads keep `statecode eq 0`; Add Period on any period and the Delete last-period gate stay as the 27 Oct 2026 divergence | proposed (not approved), see D101 |

## Finance, Senior Debt tranche: Individual repayment schedule (6 Nov 2026, D102) — fixed

| Screen | Change | Status |
|---|---|---|
| Project Finance | Term Sheet <-> Credit Agreement keeps the Individual repayment schedule and the step-up rows (they were cleared on every status change, and the next Save then deleted the stored repayment rows) | fixed (a data-loss bug removed) |
| Project Finance | Tenor, Start Repayment, Commitment Fee Free Period and Fixed Interest Rate months read 0 once their years are chosen, so the schedule appears and Save can enable without opening the month lists | fixed |

## Project Overview: the Project search accepts spaces (6 Nov 2026, D103) — fixed

| Screen | Change | Status |
|---|---|---|
| Project Overview | The Project search box accepts spaces, as the Canvas does (the typed text is kept as typed; only the query trims it). A space was erased on the keystroke that typed it because the URL copy of the criteria was written trimmed | fixed |

## Finance, Add Tranche panel layout (6 Nov 2026, D104) — fixed (a deliberate divergence)

| Screen | Change | Status |
|---|---|---|
| Project Finance | The Individual repayment column no longer runs under the next column: a long validation message wraps inside its column instead of widening the box, and the row grows with it, so no text sits on the next caption. The Canvas clips the one-line message instead | fixed (DIVERGENCE, readable full text) |

## Azure Maps on Project General Data (6 Nov 2026, D25 map) — new (merged to master 6 Nov 2026)

Branch `feature/azure-maps-integration`; details in `18-AZURE-MAPS-IN-THE-CODE-APP.md`.

| Screen | Change | Status |
|---|---|---|
| General Data | The map placeholder is now an Azure Maps map (`ProjectMap`, lazy-loaded): the labelled project pin, the device dot, zoom 12, a click → *Project Location Confirmation* → Confirm fills Latitude / Longitude, as the canvas `Map@1.8.27` | reproduced |
| General Data | **DIVERGENCE:** the view opens on the project pin, not on the device location (the canvas opened on the user's position, so a distant project's pin was off-screen); a typed position outside the view eases the camera to it | proposed (not approved) |
| General Data | The map's access token comes from a solution flow (`Get Azure Maps SAS Token`) that reads all Azure values from six `vsb_AzureMaps*` environment variables: no key, token or Azure id in the app or the flow; users need no Azure rights; the token is read-only, rate-limited and short-lived (the canvas used a Microsoft-managed account with no control over any of this) | new |
| General Data | Token cache: one flow call per token lifetime per browser, background refresh before expiry, a 401/403 drops the token, no refresh loop on a short-lived token (UT-AZMAP-001…007) | new |
| General Data | A failed token or map load shows one plain sentence per cause in the map area (access not granted / not set up / service did not respond / access denied / unknown, `MAP_MESSAGES`), not the raw error; the technical detail is one console line (`[VSB] ERROR Azure Maps token — <kind> — <code>: <message>`); the rest of the screen keeps working (UT-AZMAP-008/009) | new |
| General Data | The token flow catches its own failure (scope → `Failed_steps` → `Respond_error` → `Terminate_failed`): the app gets `errorcode` / `errormessage` at once instead of a 502 *NoResponse* after a wait, and the run still ends as Failed in the run history | new |
| General Data | After a token failure the app waits 60 s before calling the flow again: panning a broken map no longer starts a flow run per tile (UT-AZMAP-006) | new |
| General Data | A map that cannot load at all (SDK chunk, WebGL, a CSP block) is caught by an error boundary around the map: "The map cannot be displayed. Please reload the page." in the map area, the form and Save unaffected (UT-GDATA-911; found when UT-ROUTES-020/021 crashed the whole route without it) | new |
| General Data | The Azure Maps SDK's "Feedback" link (bottom right, to Microsoft's map-feedback site) is hidden (`showFeedbackLink: false`); the © TomTom / Microsoft attribution stays, as the map data's licence requires (23 Nov 2026, user request) | new |
| General Data | The map now has the canvas's compass (rotate left / right, reset north) and pitch (tilt up / down, 2D / 3D) controls beside zoom, top right in the canvas order; the canvas `Map@1.8.27` leaves `ShowCompass` / `ShowPitchControl` at their default (on), and the code app had only zoom (23 Nov 2026, user request) | reproduced |

## Cluster Checklist, Move to Cluster: loading and layers (6 Nov 2026, D105) — fixed / kept

| Screen | Change | Status |
|---|---|---|
| Cluster Checklist | The save spinner now covers the open transition panel, as the Canvas pop-up does; before, it sat under the panel and Save and the ✕ stayed clickable during the write | fixed |
| Cluster Checklist | The panel's ✕ and Escape are locked while a write runs | fixed |
| Cluster Checklist | The panel closes after a failed move or approval request, as the Canvas does (Reset runs after the IfError); the error bar is no longer left behind the panel | fixed (the typed comment is discarded; product to confirm) |
| Cluster Checklist | An error bar with the root cause shows where the Canvas shows nothing (its error text is hidden in the same step) | improvement over the Canvas, kept |

## Cluster Checklist, Move to Cluster: the panel closes when the writes end (6 Nov 2026, D106) — fixed

| Screen | Change | Status |
|---|---|---|
| Cluster Checklist | The transition panel closes as soon as the writes end, success or failure, as the Canvas does, and the "Loading, please wait..." spinner then covers the reload behind it; before, the panel stayed open under the spinner for the whole write and reload | fixed |

## Production: the "can't be deleted/deactivated" pop-up and the disabled Save (6 Nov 2026, D107) — reproduced

| Screen | Change | Status |
|---|---|---|
| Production | Delete or Deactivate of the last active study shows the Canvas pop-up itself (blue 64-px header, ⓘ tag, rule, outlined Close; 550 × 220), not a stock Fluent dialog. The behaviour (both commands, the texts) was already the Canvas's | reproduced |
| Production, Generators | The pop-up is one shared component (`InformationPopUp`) with the per-copy size as props; Generators' inline copy now uses it, unchanged on screen. New tests UT-INFOPOP-001…004, UT-PROD-912 | new (reuse, a new test) |
| Production | The disabled Save of the Add/Edit panel is the Canvas PowerCAT ActionButton (transparent "✓ Save"), not Fluent's grey filled box; enabled it is unchanged. UT-PROD-913 | reproduced |

## Production: faster Save, Delete and Activate / Deactivate (6 Nov 2026, D108) — fixed (divergences proposed, not approved)

| Screen | Change | Status |
|---|---|---|
| Production | After the yield write, the seasonality, negative-price (one per curve year), revenue-sync and superseded-yield writes are sent together, 8 at a time, instead of one round trip each | fixed (DIVERGENCE: a failure among them lets the others finish) |
| Production | The roll-up runs in the same job as the Save / Delete / status change, from a fresh read after the writes: one spinner and one reload instead of two | fixed (DIVERGENCE: a roll-up failure carries the Save's error text) |
| Production | The spinner closes once the writes land; the screen reloads behind it with the command bar off until it has (as Generators) | fixed (DIVERGENCE: the old rows show for about one reload) |
| Production | Tests UT-PROD-130 and UT-PRODHOOK-001…004 pin the plan shape, the single job and reload, the post-write read and the generation rule | new (tests) |

## Production: the first save's standard-contract generation sends its creates together (D135) — fixed (divergence proposed, not approved)

| Screen | Change | Status |
|---|---|---|
| Production | The one-shot generation of the standard Land Lease, Other OPEX and O&M contracts sent every create as its own request, one after the other: 151 requests for 4 land leases over 30 turbines, 831 for 200 turbines. Independent creates now go out together, 8 at a time; a child waits for the run that holds its parent. Same rows, same order, same parent links: 151 requests in 22 awaited round trips, and 831 in 109. The four project flags are still written last and alone | fixed (DIVERGENCE: the canvas created these rows one by one inside `Concurrent` families; the creation order on the server can differ, and a refused create lets the writes already in flight finish, then stops the plan). Switch `PRODUCTION_GENERATION_WAVES` (`rules.ts`), `{ waves: false }` is the old plan |
| Production | A write no longer reloads the session project query: its select list has no yield column and this screen writes only yield columns and the four flags, so it can never change. About six requests and one round trip less in the window where the command bar is off. Milestones and General Data are still marked stale | fixed |
| Production | Tests: UT-PRODPLAN-001…009 (rows identical to the sequential plan for 400 random assumption sets, runs never hold a parent and its child, the real engine sends the same bodies and ids, a refused create stops the plan), UT-PRODHOOK-005, UT-PRODBASE-* (the baseline and the golden master taken before the change) | new (tests) |

## Production: the Save's write group goes out 16 wide (20 Nov 2026, D145, number provisional) — proposed (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Production | The Save sends its group (seasonality, negative prices, revenue syncs, superseded Internals) 16 at a time instead of 8, as the Generators saves do since D144. The yield still goes first alone. Same writes, same order, same binds. The write rounds are modelled with the real engine and a fixed latency per request (UT-PRODSAVE-010); the pre-read and the roll-up's two rounds are counted from `hooks.ts`, not modelled: a 15-year curve save is 3 write rounds instead of 4 (critical path 7 to 6), a 28-year curve 3 instead of 5 (8 to 6); an edit of the description only, a delete and a status change are unchanged (5; 4 for a delete or status change with no revenue sync). **No real timing exists; the 5x target was NOT achieved** (D145 gives the arithmetic, the cut ideas and the remaining levers) | proposed (DIVERGENCE: the canvas wrote the rows one by one; more are in flight at once, and a throttled request ends a Save part-way as before). Switch `PRODUCTION_WIDE_GROUPS` (`rules.ts`), `{ wide: false }` is the old plan |
| Production | Tests: UT-PRODSAVE-001…005, 010, 011 (rows and binds identical to the 8-wide plan for eleven scenarios, zero / null / negative reductions kept, the real engine sends the same bodies with at most 16 in flight, a refused child reports true counts). The `saveNew` helper of UT-PRODBASE passes `{ wide: false }` so its golden snapshot stays the 8-wide plan | new (tests) |

## Cost: German number audit, the panel boxes open in the user's language (6 Nov 2026, `pm-validation` 4b832e0) — fixed

| Screen | Change | Status |
|---|---|---|
| CAPEX Costs | The month-amount checks read a stored decimal with the user's separator: a German "12.5" no longer flags every decimal % as "Value must be numeric upto one decimal" | fixed |
| Contracts | Every number in the Edit panel (contract figures, margin % / fixed value, payment-target totals) opens with the user's decimal separator (`inputDecimalText`); a stored 7.5 % opened as "7.5", which German read as 75 % in the total | fixed (a wrong-total bug removed) |
| Land Lease | The one-time payments, rates, percentages and inflation profile open in the user's locale (`leaseDecimalText`): an English "65.00" was rejected in German, and a hidden "2.3" was saved as 23 | fixed (a data-corruption bug removed) |
| OPEX | Fix Costs, the EUR rates and the inflation profile open in the user's locale (`opexDecimalText`), and the save reads them in that locale (`opexNumberOrNull`): a German "1234,50" was saved blank and the inflation profile as 0 | fixed (a data-loss bug removed) |

## Revenues: the Balancing Price panel opens as the Canvas (6 Nov 2026, `pm-validation` 4b832e0) — fixed

| Screen | Change | Status |
|---|---|---|
| Revenues | A new balancing period opens with Shift of COD "0" and both duration pickers blank, so the End Date is the day before the Start Date (L3673-3687, L3996-4077, L4185-4197); it opened on "0 Year" / "1 Month" with a blank shift, a month later than the Canvas. A blank picker saves blank, as in the Canvas (L4591-4592). An edited period opens its stored values (`balancingFormFor`). UT-REV-161/162, UT-REV-908 | fixed |

## Cluster Checklist: the information pop-up, the Info notice, and the Only Notifications gate (6 Nov 2026, `pm-validation` 4b832e0) — fixed / new

| Screen | Change | Status |
|---|---|---|
| Cluster Checklist | `cmp_PopUp_CheckList_GeneralData_Information` is the Canvas `cmp_PopUp_Information` (450 × 260, 0.7 scrim, themePrimary header with the ✕, one 90-wide "✓ OK"), the shared `ConfirmDialog` "information" variant; it was a plain Fluent dialog | reproduced |
| Cluster Checklist | The Info notice shows whenever the page is not locked and Next Cluster is disabled, on the last cluster too (`con_…_Buttons_Info.Visible`, S:2026); it also required a next cluster | fixed |
| Cluster Checklist | **NEW (not in the Canvas):** after a gate approval request on an active Only Notifications gate, the loader stays ("Cluster Transition in Progress. Please wait...") and re-reads the trackings every 1.5 s, for up to 30 s, until the gate flow has completed the cluster, so the screen opens on the moved project. The Canvas shows the half-way state and its tooltip asks the user to "wait 30 Seconds and then Refresh the Page" (Y:1972). UT-CHKLST-082 | proposed (not approved) |

## Finance: the page and the panels compared with the Canvas (12 Nov 2026, D109) — fixed / one safer divergence kept

A read of the Canvas YAML against the code (data reads, ~95 page items, ~64 panel opening values, the five Save payloads); everything not listed matched.

| Screen | Change | Status |
|---|---|---|
| Finance, tranche panel | The four month pickers and Frequency of Repayment keep only a listed value (`colMonthsForDuration` 0…11, `colFrequencyInMonths`): an SQL "fixed interest rate time" of 120 now selects nothing with Save off, as the Canvas; the picker looked blank but Save wrote 120 | fixed (a hidden-value save removed) |
| Finance | Duration of Saving (panel, reset icon, card) and the MMYY labels read any length (`"005"` = 5 years), as `Value(Left(v, 2))` / `Value(Right(v, 2))`; "005" opened as 0 / 0 with the zero-duration error and Save off | fixed |
| Finance | Financing Options shows Debt Financing while the column is blank (`Coalesce`, Y:2381) | fixed |
| Finance | VAT Bank Margin shows in the user's language ("1,5" in German / French) | fixed |
| Finance | The six project-scoped reads re-read on every visit, as `OnVisible`; they were kept 30 s, so a change made elsewhere could show stale values | fixed |
| Finance, cards | Blank values show as the Canvas: Decommissioning Total "" (not "0"), year / month parts "", DSRA Type "DSRA" and the bare " Year  Month" duration, Equity "[EUR]" / no loan line for a blank Free Equity choice, the Upfront Fee currency caption and format for a blank option | fixed |
| Finance | The Fabric country re-check ignores case and trailing spaces, as the delegated SQL compare; a differently spelt country dropped every standard | fixed |
| Finance | French / Polish card amounts use one formatter (`textFormat`, D70); the Decommissioning total and the fixed Upfront Fee used Intl grouping | fixed (French grouping still to check live) |
| Finance | The category "Edit …" and DSRA Activate / Deactivate buttons need their row to exist; the Canvas keeps them always enabled | DIVERGENCE (safer, kept) |

## Finance: the Equity, VAT, Decommissioning and DSRA/DSRF panels laid out as the Canvas (12 Nov 2026, D110) — reproduced

| Screen | Change | Status |
|---|---|---|
| Finance panels | The four panels use the Canvas row metrics (`con_GeneralData_RightPanel_*_InpForm`): fixed-height rows, the box at `Parent.Width/2 + X`, year / month pairs 10 apart, the Reload icon 10 right of the box; the boxes ran across the panel and the rows were further apart. The tranche panel's year / month pairs are 10 apart too. UT-FIN-920 | reproduced (sizes need a live look) |

## Finance: Edit panels keep Save off until something changed (12 Nov 2026, D111) — divergence (the user's request) / reproduced

| Screen | Change | Status |
|---|---|---|
| Finance | **NEW (not in the Canvas):** the Equity, VAT-Financing and DSRA/DSRF Edit Saves stay off until the form differs from what it opened with (`formChanged`, values compared, standard flags included); a value typed back turns Save off again. The Canvas `DisplayMode` has no dirty term (Y:7893, Y:8632, Y:16821). Tranche Edit and Decommissioning already had one; Add Tranche is unchanged. UT-FIN-816, UT-FIN-921 | DIVERGENCE (the user's request, 12 Nov 2026) |
| Finance | DSRA/DSRF Edit and Activate / Deactivate keep the Canvas 2-px themePrimary border when hovered, pressed or focused; Fluent's transparent button cleared it | reproduced |
| Finance, Decommissioning panel | "End Date of Saving must not be later than Project End Date" gets 4 px under the End Date box and 8 px before "Date of Expiry". The Canvas puts the 16-px label at Y 54 of the 70-high container (PFS:15032): over the box's bottom edge, with the next caption directly under it. The user asked for room (23 Nov 2026). `canvas.css` `.finance-form-decom .finance-row-error` | DIVERGENCE (the user's request, 23 Nov 2026) |

## Locked pages: the disabled radio and the New Project Production bar (12 Nov 2026, D112) — reproduced / divergence

| Screen | Change | Status |
|---|---|---|
| Finance | In New Project mode Financing Options shows Debt Financing, as the Canvas `Coalesce(gblRecordSelectedProject.'Financing Options', 'Debt Financing')` does with no project; it showed nothing chosen. UT-FIN-922/923 | reproduced |
| Finance (and every `.canvas-radio-group`) | A disabled radio draws the Canvas `Radio@0.0.25` look: #e0e0e0 ring, #bdbdbd dot on the chosen option, #bdbdbd captions (the browser's own had a grey filled ring and dark captions) | reproduced |
| Production | In New Project mode the bar shows Add Production WTG / PV, Edit, Delete and Deactivate Production, all disabled, as the Canvas does. The Canvas gets the extra three by selecting a yield that has **no project** (`Filter('Energy Yields', Project.Project = <blank>)`, Y:42); the code app shows them without loading or selecting such a row. UT-PROD-131, UT-PROD-914 | DIVERGENCE (the user's choice, 12 Nov 2026) |

## Revenues: Edit Balancing Price keeps Save off until something changed (12 Nov 2026, D113) — divergence (the user's request)

| Screen | Change | Status |
|---|---|---|
| Revenues | **NEW (not in the Canvas):** editing a balancing period, Save stays off until the form differs from what it opened with; a value typed back turns it off again. The Canvas Save (`pcf_…_Save_2.DisplayMode`, Y:4498) has no dirty term. Add Balancing Price is unchanged; the contract panel already had the Canvas dirty flag (`locRevenueContractFormDirty`). UT-REV-917 | DIVERGENCE (the user's request, 12 Nov 2026) |
| Revenues, Finance | `formChanged` is one shared helper (`@/domain/formChanged`), moved from Finance, which re-exports it | new (reuse) |

## Project overview: the selected project can be deselected (12 Nov 2026, D114) — reproduced

| Screen | Change | Status |
|---|---|---|
| Project overview | The grid's check circle toggles the row, as the PowerCAT Fluent DetailsList with `SelectionAlwaysVisible` (Project Main Screen Y:1759): clicking the selected row's circle (or Space on it, or Ctrl / Cmd + click on the row) deselects it, and Edit Project, Edit Costs and Delete Project turn off again. The native radio could move the selection but never clear it. UT-OVUI-048 | reproduced |

## Generators: faster saves, parallel deletes and rollback of a failed create (16 Nov 2026, D115) — fixed (status toggle) / proposed (not approved)

Implemented and merged on `integration/generators-bulk`, not product-approved, not run against DEV. Every bulk and rollback path is behind a flag in `data/generatorsBulkFlags.ts` that is `false` until its DEV check has passed (`GENERATORS-BULK-DEV-TEST-PLAN.md`). The analysis and plan are `GENERATORS-BULK-DATAVERSE-ANALYSIS-AND-PLAN.md` and `GENERATORS-BULK-IMPLEMENTATION-PLAN.md`. The Canvas patches every row one after another and leaves a partly-saved type behind; the entries below say where the code app differs. Step counts are asserted in tests and request counts are computed from the transport's chunking, not timed live.

| Screen | Change | Status |
|---|---|---|
| Generators | **Activate / Deactivate:** the turbine `statecode` updates are one parallel group (8 in flight) instead of N one after another; the type update stays first and the project roll-up last. For a 10-turbine type that is the same 12 requests in 3 awaited steps instead of 12 (computed). Payloads, messages and ids unchanged; no flag. UT-GEN-123 (D115) | fixed (DIVERGENCE: a failure among the turbine updates lets the others finish) |
| Generators | **Tiered parallel deletes:** leaf rows (allocations, O&M costs, units, bridge rows, turbines deleted one by one) up to 16 at once, cascading deletes (land-lease costs, types) up to 4, children before parents. A single bridge, unit or type delete stays a plain step. In Replace the old-allocation deletes run as their own leaf group after the creates settle, and the O&M detach (8 in flight) still precedes every bridge delete. No flag; the timed DEV test sets the final numbers (D115 §2 item 3). UT-GEN-200...209; UT-GEN-127 and UT-GEN-138 changed shape | proposed (not approved) (DIVERGENCE: parallel deletes, delete order in Replace) |
| Generators | **Bulk allocation creates:** the N × L land-lease allocation rows of Add type, Add turbine, Add PV type and the Replace follow-ups become one `createMany` step of N × L rows instead of N × L single creates; the transport cuts it into HTTP requests (under 20 rows one, from 20 rows chunks of 10 to 500, at most 8 in parallel: 30 rows are 3 requests). Flag `allocations`. UT-GEN-210...220 | proposed (not approved) |
| Generators | **Bulk turbine creates:** Add type with N turbines is 3 steps (type create, one `createMany` of N rows with pre-generated ids, roll-up) instead of N + 2 writes; the type stays a single create. With the flag on the device-type row is no longer wrapped in a group. Flag `turbines`; stays off unless the polymorphic bind passes its DEV probe. UT-GEN-240...247 | proposed (not approved) |
| Generators | **Bulk status and apply-to-all updates:** the status toggle is 3 steps (type update, one `updateMany` of the N turbines, roll-up) instead of N + 2 writes; apply to all is 4 steps (turbine, one `updateMany` of the siblings, type totals, roll-up) instead of S + 3. The turbine edit itself is not part of the bulk; sibling rows keep today's payload, including the owning-business-unit bind. Flags `status`, `applyAll`. UT-GEN-230...239 | proposed (not approved) |
| Generators | **Bulk Replace Generator / PV:** the new turbines, allocations and re-links composed from the bulk steps; the old rows are still deleted and recreated as in the Canvas (single delete requests), as their own leaf group after the creates settle. Flag `replace`. UT-GEN-250...263 | proposed (not approved) (DIVERGENCE: delete order) |
| Generators | **Guarded bulk updates:** before an `UpdateMultiple` chunk (and its per-row fallback) the ids are read; if one is gone, nothing is sent and the user is told to reload, so a row another user deleted is never re-created. The Canvas patches without the check. `data/generatorsBulk.ts`; UT-GENBULK-* | proposed (not approved) |
| Generators | **Roll back a failed create save:** if Add WTG type fails part-way (scenario A) or an out-of-country type's Request Module Permission flow fails to start (B), the rows that landed are deleted (allocations, bridge row, turbines, type) with the progress text "Undoing the failed save, please wait..." and, in country, the project roll-up is recomputed from the remaining types. The error bar shows the original reason plus the undone text. If the cleanup fails, the message lists exactly what is left and a **Retry cleanup** button (`generators-retry-cleanup`) deletes only the recorded rows, with no automatic retries. Not for apply-to-all, a new turbine, a PV type or the simple types, and not possible for Replace. The Canvas leaves the partly-saved type. Flag `createRollback`. UT-GEN-170...186, UT-GEN-930...941. Known limits: after a failed rollback every recorded row is listed as left over even if some deletes landed (Retry is safe, a 404 counts as gone); the failed rollback's own error text is hidden behind the leftover message | proposed (not approved) (DIVERGENCE) |
| Generators | **Fail-closed bulk builder:** a bulk target without `owningbusinessunit@odata.bind`, with an empty or repeated id, or with a reserved key (`@odata.type`, `@odata.id`, the primary key) is refused before anything is sent (CONVENTIONS rule 4: omitting the bind never errors and the row becomes invisible to a colleague). UT-GENBULK-* | new (safety guard, proposed (not approved)) |
| Generators | **Writes land per chunk; failures count rows:** with a bulk flag on, "N of M changes had already been saved" counts rows, not requests; a chunk lands whole or not at all and parallel chunks can land partly. A 501 on an action's first chunk falls back to row-by-row writes for that action (kept per tab); a 429, or a 503 with `Retry-After`, is retried up to three tries in all after the header's wait. D115 | proposed (not approved) (DIVERGENCE) |
| Generators | Every bulk request prints one `[VSB] DATA create|update <entity set>` line with rows and milliseconds (no values, no ids); a rollback and its Retry cleanup print their delete lines (CONVENTIONS rule 23). UT-GENBULK-* | new (traceability) |
| Generators | **Hardened deletes (D116):** every Generators delete is retried up to 3 tries on 429, 503 with `Retry-After`, 500, 504 and network errors (never on 400, 401, 403, 404, 409), counts only HTTP 404 or code `0x80040217` as "already gone" (the free text "does not exist" no longer does), and reads every row that answered "gone" back (one read per 40 ids); a row still present, or a read that fails, stops the plan (`DeleteNotConfirmedError`, counts only). Types, PV types, land-lease costs, units and the inverter, substructure, BESS, hydrogen and substation rows are also read back after a successful delete when `verifyDeletes` is on (off). The canvas sends one request and treats a 404 as done. Live for every Generators delete, no flag. UT-RETRY-002..015, UT-PLAN-911..947 | proposed (not approved) (DIVERGENCE: retry, strict gone, read-back; not run against DEV) |
| Generators | **O&M clean-up for every bridge row (D116):** a type delete, a PV delete and Replace delete or re-link the O&M costs of all the type's bridge rows and their chain members, in any status. The canvas reads the first bridge row only, so a second bridge's costs survived as "Other OPEX"; the delete guard now checks every active bridge row. UT-GENDATA-OPEX-001..023 | proposed (not approved) (DIVERGENCE) |
| Generators | **Failed delete says what was removed (D116):** after a delete job fails part-way the error bar adds `Removed: ... Not removed: ... Press Delete again to finish.`, counted per family from the plan and the rows the engine reports as deleted. The canvas shows one error. New text (`DELETE_PARTIAL_MSG`). UT-GEN-1110..1153 | proposed (not approved) (DIVERGENCE: new text) |
| Generators | **Truthful rollback leftovers (D116):** a failed rollback names only the rows really left (its own deletes subtracted), also undoes rows that may have landed (`maybeLanded`), shows its own error and keeps **Retry cleanup** on the reduced list. D115 listed every recorded row. Needs `createRollback` (off). UT-GEN-1100..1109, UT-GEN-953..998 | proposed (not approved) |
| Generators | **Allocation deletes ordered by land-lease cost (D116, flag `parentOrder`, off):** deletes that share a cost run one after another and other costs in parallel (`serialKey`, `createSerialRunner`). O&M head and period ordering is not built. UT-CONC-020..024, UT-GEN-953..998 | proposed (not approved) (off until a timed DEV test) |
| Generators | **Tier switch (D116, flag `tieredDeletes`, `true`):** the D115 tiers (leaf 16, cascade 4) stay live; `false` restores one group at limit 8, so the old shape is switchable and tested. UT-DELFLAG-001..003 | new (safety switch; tiers proposed (not approved)) |
| Generators | **Guarded updates (D116, flag `guardedUpdates`, off):** the type totals of the turbine save and delete, the type status update, apply-to-all (single-request path) and the O&M re-links of the Replace follow-ups read the row first and refuse when it is gone, so a stale save never re-creates a row another user deleted (a PATCH without `If-Match` is an upsert). The canvas patches without the check. UT-GEN-953..998 | proposed (not approved) (off until its DEV check) |
| Generators | **Orphan report and guarded clean-up (D116):** `npm run orphans:generators` lists allocations with no turbine, O&M costs with no bridge, second bridges and the other orphan classes, read-only by default (counts on the console, ids in a local CSV). `--apply` deletes only a reviewed manifest of one class (not B4, B8), writes a JSON backup first, deletes 4 at a time and reads every id back. The canvas has no such tool. UT-ORPH-001..043 | new (tool, proposed (not approved); filters never run against DEV) |
| Generators | Every delete retry prints one `[VSB] ACTION <entity set>: delete try N of 3 failed (...); trying again in T ms` warning (no ids, no values); the read-back prints its own read line (CONVENTIONS rule 23). UT-RETRY-*, UT-PLAN-922..947 | new (traceability) |

**D116 not built:** the create-first Replace saga (DEL-6), the version check (DEL-7(b)), the server-side options (DEL-9), O&M head and period ordering, the rollback's allocation ordering by parent, and a roll-up-only retry. Nothing of D116 has run against DEV (`GENERATORS-DELETE-DEV-TEST-PLAN.md`).

**Kept as is:** in `planSaveTurbine` and the PV follow-up the allocations come after the roll-up (the canvas order, kept on purpose), so the roll-up is not the last write in those two plans. The type create stays a single request (its autonumber name feeds the device-type row), as do the roll-ups, the device-type bridge create, the flow calls and every single-row save; Replace keeps delete-and-recreate (no repointing).

## Start-up of the Project Overview and Project General Data (17 Nov 2026, D119) — new (not approved, not measured on DEV)

The canvas ran about 40 sequential statements in `App.OnStart` before the first screen. The code app already ran them in parallel (`SessionContext`); this pass shortens what was left.

| Item | What | Status |
|---|---|---|
| First paint no longer waits for the environment variables | The shell and the first screen open when the session is known; the header labels fill in a moment later | **new**, behind `envVarsBlockFirstPaint` |
| The first screen's chunk and reads start from the URL | Project list: page 1 and the two filter lists. General Data (also from Edit Project): the project row, lists, shareholders, state trackings, the country's areas and utilizations | **new**, behind `bootPrefetch` |
| The user's role lookups | Five dependent round trips down to three; only the five roles the badge reads are requested (106 down to a handful of rows in DEV) | **new**, behind `parallelUserLookups`; the badge, the admin gate and the country scope are unchanged (UT-CU-105) |
| The next project page is fetched 1.5 s after the page is on screen | The start-up reads no longer share the line with a 540 kB page the user may never open | **new**, behind `nextPagePrefetchDelayMs`; the pager's arithmetic and the blank-tail probe are untouched (UT-PROJPAGE-*, UT-OVUI-042..045) |
| Application Insights loads on demand | About 270 kB less decoded JavaScript (95 kB less gzip) before the first screen | **new** (no switch; revert to roll back) |
| Gate | `*.har` is git-ignored (a browser capture holds request headers) | **new** |

## Contracts screen: failed saves, loading, deleted rows, panels and smaller fixes (17 Nov 2026, D120) — fixed / new (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Contracts | A save that fails after the contract was written no longer leaves the list stale or creates a duplicate on retry; the panel reopens with the typed input (the canvas closes and resets it) | **fixed** (DIVERGENCE) |
| Contracts | DevCo links: only the difference is written (an unchanged selection is one read, a +2/-1 edit is 4 requests, before 1 + D + C), deletes tolerate "already gone" | **new** (improvement over the canvas `RemoveIf` + `Patch`) |
| Contracts | A link to an account the picker cannot show (inactive) survives a save | **new** (DIVERGENCE, safer than the canvas) |
| Contracts | Add and Edit wait for the cost rows, DevCo contracts, links and targets; a form can no longer save zero totals or an Edit delete the links before they loaded | **fixed** (a canvas-style gate on every collection) |
| Contracts | A failed secondary read shows a banner; a failed background refresh keeps the screen and an open panel | **new** (rule 19) |
| Contracts | Editing a contract or payment target another user deleted reports "gone" instead of re-creating it | **fixed** (a canvas-equivalent upsert risk removed; not tested on DEV) |
| Contracts | The three panels ignore an outside click, as the canvas overlays | **fixed** (parity) |
| Contracts | The screen resets when the project changes | **new** |
| Contracts | The margin seed runs once per panel and never over a typed margin; both assumptions are preloaded as in the canvas | **fixed** |
| Contracts | A failed delete says "could not be deleted correctly" (the canvas shows nothing) | **new** (NEW TEXT) |
| Contracts | "Total cost of contract" hidden for a Fixed Value margin, Payment Date right-aligned, number grouping in es / it / pl / pt-PT | **fixed** (parity) |
| Contracts | Cost sums cannot overflow on very large projects; the standard-assumption pick is deterministic; a create without an owning business unit is traced | **new** |
| Contracts | Comment-only DIVERGENCE tags (LD-11, 12, 14, 15, 16) and strings moved into `MSG` | **new** (traceability) |
| Contracts | The standard-assumption lookup is not cleared on Edit as the canvas does (WR-3); the card date locale, Payment Description gating, test-id names and raw error text were left | **proposed (not approved)**, see D120 §7 |
| Contracts | Payment targets, DevCo links, DevCo CAPEX contracts and CAPEX cost rows keep `statecode eq 0` (the canvas has no state filter) | **proposed (not approved)**, joins D101 |
## Generators screen: O&M guard, failed second saves, loading, double saves, text length and smaller fixes (17 Nov 2026, D121) — fixed / new (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Generators | Delete Generator Type, Deactivate and Delete PV wait for the O&M check; a failed check keeps them off and shows a banner (the earlier build let the delete through and removed the O&M costs) | **fixed** (a canvas-style synchronous guard restored) |
| Generators | A failure of the second save step says the type and rows were saved, so it is not added twice | **new** (NEW TEXT) |
| Generators | The turbine and model data are kept while the type set reloads, and Save, Replace and the commands wait while data settles; a turbine, PV or type save no longer writes cost 0 or repeats names before the index and device costs have loaded | **new** |
| Generators | A failed background refresh keeps the screen and an open panel and shows a banner | **new** (rule 19, as Contracts) |
| Generators | A second Save, Replace or delete confirm is refused while a write runs; the progress spinner sits above the drawer | **new** |
| Generators | PV label and Other Supplier, and the BESS, Hydrogen and Substation name and supplier, stop at 100 characters (Dataverse), so Replace PV can no longer delete the old type and then fail | **fixed** (DIVERGENCE: the canvas allowed more) |
| Generators | A project without an owning business unit refuses create plans instead of creating rows other business units cannot see | **new** (fail-closed, rule 4) |
| Generators | Degradation 1st Year opens with the stored value; the AllWTG back-fill also runs when an edit creates the missing PV unit; the pager counts the loaded turbines; Total Height shows 130.4; the screen resets on a project change | **fixed / new** |
| Generators | The data loaders, the write hooks and the real `usePlanWrite` run in tests; permission chip labels and delete texts are pinned | **new** (test gate) |
| Generators | A type left without its O&M row, refusing saves when the index or model is missing, the out-of-country Replace rollback and roll-up, the approval cancel for an Approved type, live reads at write time, retries and the UI parity items | **proposed (not approved)**, see D121 §7 |

## Application Insights in QA: console diagnostics and a recoverable start-up (17 Nov 2026, D122) — new (not approved, not run on QA)

The canvas apps had no Application Insights (`appinsightserrortracing: false`), so this is an improvement over the code app's own first build, not over a canvas rule.

| Item | What | Status |
|---|---|---|
| Console shows the connection string in use | The complete value, the host it sends to, the app id and the exact Content Security Policy entry to allow, as `[VSB] ACTION Application Insights …` lines (console only, never sent as telemetry) | **new** |
| Telemetry off is explained | Empty variable, failed read (with root cause), SDK not starting, SDK chunk blocked, malformed value: each prints its reason | **new** |
| Delivery is reported | `SENT (not confirmed)` for the first batch handed to the browser; `FAILED (status N)` with the meaning; `BLOCKED by the Content Security Policy` from the browser's own violation event; the SDK's warnings and errors in the console | **new** |
| A failed read no longer switches telemetry off for the page's life | A later successful read of the environment variables starts it | **fixed** |
| Tests | `UT-AIDIAG-001…019` | **new** |
| One host to allow, not two (D122 addendum) | The SDK no longer downloads its config from `js.monitor.azure.com`; a Content Security Policy needs only the ingestion host | **new** |
| Quiet console in the player (D122 addendum) | The SDK no longer registers the `unload` event the player forbids (about ten Permissions-Policy violations per load) | **fixed** |
| The "sent" line no longer claims delivery (D122 addendum) | `SENT (not confirmed)` replaces `OK … telemetry is flowing`, which printed for items the browser then blocked | **fixed** |
| Tests | `UT-AISDK-001…003` (the real SDK, network stubbed), `UT-AIDIAG-020` | **new** |

## OPEX: 11 functional differences fixed to match the Canvas (17 Nov 2026, D123) — fixed

| Screen | Change | Status |
|---|---|---|
| O&M, Other OPEX panel | Escape and a click on the dark backdrop no longer close the Add/Edit panel and throw away the form; only ✕ and Cancel close it, as on the Canvas (`FormPanel keepOpenOnEscape`, new and opt-in). UT-SETPANEL-025, UT-OPEXUI-055 | fixed (a data-loss bug removed) |
| O&M, Other OPEX | After Add Contract Type / Add Period and Cancel, no row stays selected, so the commands follow the "nothing selected" rules and one click selects a row again; the row used to stay selected with every command off. UT-OPEX-135, UT-OPEXUI-056 | fixed |
| O&M, Other OPEX panel | Inflation Start Year follows a Start Date moved to another year on a new cost type (and on a row with no stored year), so the year and the country % saved are right. UT-OPEX-136, UT-OPEXUI-057 | fixed (wrong saved values removed) |
| O&M, Other OPEX panel | Italian projects: the hidden Area is always the project's zone, as the Canvas; an Edit no longer keeps an old stored area the user cannot see. UT-OPEXUI-061 | fixed |
| O&M panel | Switching the threshold option back to Individual shows the stored figure again instead of an empty box. UT-OPEXUI-058 | fixed |
| O&M, Other OPEX panel | A stored Custom Inflation of 0.0 % opens as "0.0", so Save is not off for no visible reason; the grid cell still shows it empty (O-9). UT-OPEX-138, UT-OPEXUI-059 | fixed |
| O&M, Other OPEX | A blank Duration or Distribution Frequency shows an empty cell, not "0 years 0 months" / "1" (`CostPeriod` keeps the blank). UT-BOOK-077, UT-OPEXUI-060 | fixed |
| O&M | The Individual Threshold cell uses the user's language, like the other grid cells (the last en-GB cell). UT-OPEX-137 | fixed |
| O&M, Other OPEX | The costs and the O&M device cards are re-read on every visit, as `OnVisible`; a second visit shows the cached rows at once with no loader and refreshes them behind. Add Standard Contract also refreshes the device cards. UT-OPEXLOAD-001…004 | fixed (stale data removed) |
| O&M, Other OPEX | Every Save re-binds the owning business unit to the project's, as the Canvas Patch; it was set on create only. UT-PWRITE-049 | fixed |

## Contracts: the opened DevCo account rows laid out as the Canvas (17 Nov 2026, D124) — reproduced

| Screen | Change | Status |
|---|---|---|
| Contracts, Add / Edit Development Contract | The opened account's rows use the Canvas layout: the list inset 10 px, names at X 40 in 8 pt (no longer cut off), the 120-wide 8 pt total right after them, and the checkbox column under the header's checkbox, also while the list scrolls (a reserved 10 px canvas scrollbar). UT-CONCHECK-004, UT-CONCHECK-006 | reproduced |
| Contracts, Add / Edit Development Contract | A leaf another contract uses shows the Canvas orange square over its checked box, with the "Used in contract" tooltip, and its caption is no longer greyed. UT-CONPANEL-012 | reproduced |
| Contracts, Add / Edit Development Contract | An account with no DevCo cost row shows "-", as the Canvas `Coalesce(Text(Sum(…)), "-")`; it showed "0". UT-CONTR-009, UT-CONPANEL-011 | fixed |

## Cluster Checklist screen: approvals and gates before actions, failed refreshes, quiet visits, stale clicks, accessibility (17 Nov 2026, D127) — fixed / new (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Cluster Checklist | Complete and In Progress wait for the approval settings; a task that needs approval can no longer be completed directly while they load or after they fail; a failed read shows a banner | **fixed** (the canvas read the approval row live per row) |
| Cluster Checklist | Move, Save, Reset and the stepper wait for the gates and the first load; a loader replaces the false "not available for this technology" tip | **new** |
| Cluster Checklist | A failed Entra lookup only loses the mail in the tooltip, not the approval mode or the gates | **new** |
| Cluster Checklist | A failed refresh keeps the screen and an open panel (banner); the error page has a Refresh button; a failed history read is shown | **new** (rule 19, as Contracts and Generators) |
| Cluster Checklist | Opening a cluster creates its tasks in parallel, skips the write job when there is nothing to write, and no longer reloads the states, gates and Entra lookups | **new** (improvement over the earlier build and the canvas) |
| Cluster Checklist | Guarded updates: a task or tracking an admin deleted is reported as gone instead of re-created without a business unit | **fixed** (also a canvas upsert risk) |
| Cluster Checklist | Save, Reset and Request Approval refuse a stale click; the cancel flow is refused before any change when the app id is blank | **new** |
| Cluster Checklist | The progress text no longer says "successfully" while saving; the panel ✕ says "Cancel" instead of "Home"; notes keep up to their column length; dates use the user's language | **fixed** (SOURCE DEFECT for the "Home" hint) |
| Cluster Checklist | Keyboard focus moves with the date editor, focus rings are back, stepper cards and row buttons describe state and task to screen readers, the busy overlay has a name | **new** (no existing label or test id changed) |
| Cluster Checklist | Real-function tests for the loaders, hooks and screen writes | **new** (test gate) |
| Cluster Checklist | A resume step after a failed Move, re-creating missing tasks, the order of the cancel patch and flow, contrast colours, the cross-screen cache refresh | **proposed (not approved)**, see D127 §10 |
| Cluster Checklist, next-cluster button | The hover text of `pcf_…_Buttons_NextCluster` ("View history", "Gate Relevance Tasks: n / m", the Only Notifications texts) is the browser's native tooltip on the button and its wrapper, as the PowerCAT button and the Cancel Approval button here; the Fluent tooltip that wrapped it did not show in the player (user screenshot, 25 Nov 2026). UT-CHKLST-945 | **fixed** |

## Milestones: one date style for all date boxes (18 Nov 2026, D128) — fixed (SOURCE DEFECT, not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Milestones | Project Start and Cluster 3 no longer show the long date ("Thursday, May 10, 2018"); all eleven date boxes show "Thu, May 10, 2018", as the canvas shows the other nine. The canvas mixes the two styles because it uses two different picker controls without a `Format` | **fixed** (DIVERGENCE, twin `milestoneDateFormatCanvasParity`) |
| General Data | The Acquisition Date and the cluster-change panel date keep the long date, as the canvas | **proposed (not approved)**, see D128 §3 |

## Project Overview: parity pass, bucket A (18 Nov 2026, D132) — fixed / new, one divergence proposed (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Project Overview | The column headings that can be sorted (Project Name, Short Name, Technology, Capacity, Project ID, Approval) are focusable buttons: Tab, then Enter or Space sorts, and the heading announces its sort state (`aria-sort`, "none" until sorted). The canvas Fluent DetailsList exposes sortable headings as focusable buttons; the first code-app build only reacted to a mouse click (PO-003). UT-OVFIX-001..006 | **fixed** |
| Project Overview | Tosca hooks: the grid, the seven filter captions, the capacity error message, the command-bar container and the first-load spinner now carry the canvas control names (`psf_MainScreen_DetailList_Container_FluentDetailsList`, `lbl_Main_Project_Overview_Context_Filter_*`, `..._Capacity_ErrorMessage`, `con_Main_Project_Overview_Header_SuitBar_CommandBar`, `cmp_MS_Spinner`) as `data-testid`; the six funnel ids are now written as literals in the screen (they were a computed map) (PO-012a, PO-013). No existing id was changed. UT-OVFIX-010..012, 018 | **fixed** (rule 16) |
| Project Overview | Three canvas hover texts that were missing are shown: the Project caption ("Search (Project name, Short Name, ID)"), the Project Manager box ("Search for project manager") and the grid ("Project overview list") (PO-014). The command-bar text "Home screen navigation" is NOT reproduced: the same string sits on the Revenues grid, a canvas copy-paste. The logo text belongs to the shared header. UT-OVFIX-013..016, 019 | **fixed** / **SOURCE DEFECT** (one text deliberately omitted) |
| Project Overview | Croatian projects: View Sharepoint Site and View Teams now come before Dashboard, as in the canvas `Items` order (PO-015). UT-OVFIX-020, 021 | **fixed** |
| Project Overview | A row's selection circle is named by the project's name cell instead of an `aria-label` built from the name (no bound data in a label) (PO-029). UT-OVFIX-017 | **improvement** |
| Project Overview | SharePoint, Teams and the report link open only when the stored address is http(s); anything else (for example `javascript:`) shows the existing "could not be opened" message and opens nothing (PO-027, R-9). The canvas `Launch()` took any text. UT-OVFIX-080..083 | **fixed** (improvement over the canvas) |
| Project Overview, Simulate | A failed read of the Base cases or of the cluster-state order now says so ("Could not check this project for simulation. ...") instead of "Base data missing" or "only Wind/PV in Clusters 1 to 5"; the click waits for the cluster order instead of reading a stale value; a double click opens one tab; the check is traced as ACTION `simulate project` with its `check base case` read (PO-006, PO-017). The canvas lookups could not fail visibly. UT-OVFIX-040..046 | **fixed** |
| Project Overview | A Project Manager filter that arrives through the address (reload, shared link, a Back step) is shown as a chip with its name and its clear button; before, the list was filtered by a person nobody could see or clear. The name is looked up in `systemusers` (one row, traced as a DATA read); a person picked from the suggestions needs no lookup; a failed or empty lookup shows "Selected project manager" (PO-001). The canvas keeps the picker state for the session only; the code app keeps filters in the address. UT-OVFIX-030..036 | **fixed** |
| Project Overview | A failed read of the Country, Area, Status or Project Manager list shows a message ("The country list could not be loaded. ..."), with Retry for the first three, instead of an empty list (PO-031, CONVENTIONS rule 19). The canvas shows nothing either. UT-OVFIX-070..075 | **fixed** (improvement) |
| Project Overview, Capacity | A capacity that is not a number leaves the list as last filtered, with the red message, as the canvas does (the first build showed every project under the red message); typing is debounced like the keyword (300 ms), so "125.5" is one request, not one per key; a malformed `?cap=` link prefetches under the key the screen reads (PO-007, PO-025). An emptied box clears the filter after the debounce; the canvas leaves a blank box alone until the funnel is pressed (kept as before). UT-OVFIX-050..056, 059..063 | **fixed** / improvement |
| Project Overview | Changing the Country clears the Area filter at once; the canvas keeps a stale Area from the other country until the Country funnel is pressed (Country `OnChange` sets only Country, `Project Main Screen.pa.yaml` 1138-1144) (PO-022). Marked `DIVERGENCE:` in `rules.ts` (`applyFilterPatch`); revert by dropping the `areaId = null` line. UT-OV-021..023 | **proposed (not approved)** |
| Project Overview (tests) | The five duplicate test ids in the two Project Overview suites are renumbered (UT-OV-099, UT-OV-100, UT-OVUI-063..065) and a test (UT-OVFIX-100) fails on any repeated id in those two files (PO-030, D41 14b) | **new test** |

## Project General Data and the canvas-identity gate: parity pass, bucket A (18 Nov 2026, D133, D134) — fixed / new, one divergence proposed (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| General Data | The Custom Shareholder Entity counter counts `Len(Trim(text))` as the canvas does (A:6504); every other counter stays plain `Len` (GD-010) | **fixed** (D133) |
| General Data | The Manager and Terrain Size error labels are 12 px, as the canvas (`Size: =9`, A:2095, A:3992); the other body error labels stay 10.67 px (GD-012) | **fixed** (D133) |
| General Data | The Start-Cluster change panel is 400 px wide, as the canvas (A:6990), not the 450 px preset (GD-014) | **fixed** (D133) |
| General Data | The Start-Cluster change explanation sits in the canvas info box (fill `RGBA(204,226,241,0.75)`, radius 3, information icon, 12 px semibold text; A:7271-7332) (GD-015) | **fixed** (D133) |
| General Data | The delete, location and leave pop-ups carry the PM component's control names (`ico_PopUpConfirmation_BodyHeader`, `pcf_PopUpConfirmation_BodyButtons_Confirm`, `pcf_PopUpConfirmation_BodyButtons_Cancel`) instead of the Project Costs / generic ids (GD-016) | **fixed** (D133) |
| General Data | The shareholding panel's close button carries the canvas CommandBar identity `con_GeneralData_RightPanel_ShareholdingEntity_CommandBar-closeKey` instead of `panel-close` (GD-017) | **fixed** (D133) |
| General Data | The map area is a named region (`role="region"`) for screen readers; the canvas had no equivalent (GD-025) | **new** (D133) |
| General Data | Validation (`fieldErrors`) runs once per render, not three times; same results (GD-022) | **new** (D133) |
| General Data | The Manager and Deputy search waits for a 250 ms pause in typing instead of querying on every keystroke; the first suggestions appear up to 250 ms later, the final list is the same (the canvas PCF searches per call) (GD-024) | **new** (D133) |
| General Data | DIVERGENCE: the map-click confirmation compares the click with the TYPED Latitude / Longitude; the canvas compares with the last confirmed or saved position (`locChangedLatitude`, A:4412, A:8773, A:8778). Only differs when a new coordinate is typed and then the project's original point is clicked: the canvas shows no dialog, this app shows one (GD-008) | **proposed (not approved)** (D133) |
| General Data | Direct tests for 27 `rules.ts` exports that no test named, and a unique id for the second `UT-GDATA-083` (GD-026, GD-027) | **new** (D133) |
| Cross-cutting (tests and tooling) | The canvas-identity gate can compare against another canvas tree (`--msapp <dir>`), and a new drift tool (`npm run check:canvas:drift -- <liveDir>`) reports renamed or removed controls, changed `AccessibleLabel`s, changed control versions and changed live formulas between the on-disk copy and a freshly downloaded live app (GD-004) | **new** (D134) |
| Cross-cutting (tests and tooling) | `ConfirmDialog`, `UnsavedChangesGuard` take an optional `testIds` (default ids unchanged) and `PeoplePicker` an optional `errorClassName` (default markup unchanged) | **new** (D133) |

## Revenues: faster contract Save, a lighter reload and cheaper loads (19 Nov 2026, D136) — fixed (divergence proposed, not approved)

| Screen | Change | Status |
|---|---|---|
| Revenues | A contract Save sends its stored-volume deletes as one concurrent group (16 at a time) and its new volumes as another (8 at a time), the contract write first and every delete before the first create, as the Canvas orders them. Edit with 12 stored and 12 new volumes: 25 requests in 25 round trips before, 25 in 4 after; 36 and 36: 73 in 73 before, 73 in 9 after (counted with a mock SDK at a fixed 10 ms per request, not timed on DEV). The same rows, ids and payloads, owner bind included. UT-REVPERF-001…023 | fixed (DIVERGENCE: when one row of a group fails, the other rows of that group still run, then the Save stops; before, the rows after the failed one were never sent. Switch `REVENUE_PERF.parallelVolumeWrites`, off = the old sequential plan) |
| Revenues | After a Save or Delete the screen no longer waits for the project, the project states and the energy-yield check to reload (about five parallel reads); the screen writes none of them. A contract write reloads the contracts and volumes, a balancing write reloads the balancing prices (still reloaded: the "Balancing-price period date sync" plugin computes the dates on the server). The Canvas reloads nothing after a Save. UT-REVPERF-030…034, 080…083 | fixed (less server load; the wait is the slowest read, so little wall time) |
| Revenues | The project load takes the project states from the cache General Data shares (30 minutes) instead of reading the whole table again on every load, every reload and every window focus: one request instead of two | fixed |
| Revenues | The contract currency is read after the project is known and filtered on its ISO code. Before: the whole currencies table was read for the "EUR" default first and read again for a Polish project's "PLN". The Milestones screen's lookup is unchanged. UT-REVPERF-040…044, 070…072 | fixed |
| Revenues | A keystroke in the contract or balancing panel no longer rebuilds every contract card (10–16 read-only boxes per card, about 150 inputs with 10 contracts). The card's field grid is a memoized component with the same markup, `aria-label`s and test ids. UT-REVPERF-084…086 | fixed (render cost not measured) |
| Revenues | Tests that run the contract Save through the real plan engine against a recording mock SDK, with the sequential plan as the oracle (24-case equivalence matrix, failure at step k, ordering, owner bind, refusals), and that pin what each write reloads | new (tests) |

## Revenues: a wider volume create group, the Save's two reads side by side, no per-row re-render of the volume gallery (20 Nov 2026, D146) — fixed (divergence proposed, not approved, not run on DEV)

Numbers are MOCK-MODEL (a fixed virtual 10 ms per request through the real plan engine) or LOCAL-MOCK (jsdom, relative only). Nothing was timed against Dataverse and nothing was seen in a browser. The 5x target was not reached (D146 explains why: the screen was already optimized in D136 and what remains is a chain of awaited round trips that protect data integrity).

| Screen | Change | Status |
|---|---|---|
| Revenues | A contract Save sends its NEW individual hedge volumes 16 at a time instead of 8 (the stored-volume deletes were already 16). Same rows, ids, payloads, owner bind and order (contract, every delete, then the creates). Write round trips: New contract with 12 volumes 3 to 2; Edit with 12 stored and 12 new 4 to 3; 36 and 36 9 to 7; the request counts stay 13 / 25 / 73. UT-REVPERF-100…108 | fixed (DIVERGENCE: 16 in flight instead of 8, so lock contention on the parent contract and throttling pressure are higher, not measured; the failure semantics of D136 are unchanged. Switch `REVENUE_PERF.wideCreateGroup`, off = the D136 plan) |
| Revenues | Saving an edited contract of a percentage hedge type starts the read of its stored volume ids beside the hedge check's overlap read, not after it: one serial read less (LOCAL-MOCK, two 60 ms reads: click to plan ready 134–176 ms before, 77 ms after). The read is still a fresh server read, never the cache. UT-REVPERF-121, 125, 126 | fixed (DIVERGENCE (timing): the ids are read about one round trip earlier, so a volume another user added to the same contract in that moment would be missed; a Save blocked by the over-100 % message now also sends one id read whose answer is dropped) |
| Revenues | A keystroke in an Individual-volume box re-renders only that row. Before, every row of the gallery (two Fluent fields each, up to about 74 for a 37-year term) re-rendered: 30 `volumeRowLabel` calls per keystroke for a 30-year contract before, 1 after; commit time of the keystroke in jsdom 52.8–61.7 ms before, 30.5 ms after (relative only; a real browser was not measured). The rows are a memoized `VolumeRow` with a stable functional setter, the same markup, `aria-label`s and test ids. UT-REVPERF-120, 122…124 | fixed (render cost in a real browser not measured) |
| Revenues | Tests that run the contract Save through the real plan engine and a screen with mocked reads: a 48-case equivalence against the D136 plan, the plan shape and limit markers, the order and binds on the wire, the failure semantics at 16 wide, the rollback, a project without a business unit, the default plan with no override, the typed volume values reaching the creates, a failed early id read (no write, no unhandled rejection), a blocked hedge check (no write). Mutation-checked | new (tests) |

## Revenues and Milestones: the standard price is the COD year's row, else the nearest year (23 Nov 2026, D155) — fixed (divergence from the live canvas, proposed, not approved, not run on DEV or QA)

| Screen | Change | Status |
|---|---|---|
| Revenues | Add Revenue Contract seeds the Bidding Price, Tariff / Price p50 and p90 from the price curve's row for the project's COD year. QA case: Germany, Wind, COD 2034, curve with a 2034 row of 60: the panel showed 52.00 (the LAST row of the table, the 2025 row, because the canvas 1.21.753 lookup cannot match the exact year outside Italy and its fallback compares the year with the prices) and now shows 60.00 / 60.00 / 60.00. UT-REV-076…078, UT-PRICECURVE-001…011 | fixed (DIVERGENCE: the live canvas still seeds the last row. Switch `REVENUE_PRICE.lookup`, `"canvasParity"` = the 17 Nov 2026 behaviour) |
| Revenues, Milestones | One price-curve rule for both screens (`domain/priceCurve.ts`): the COD year's row, else the row of the nearest YEAR (before the first year the first, after the last the last), the higher price when two years are equally near, independent of the order Fabric returns the rows in. Before, the Revenues clamp read the first and last row of the table, so a COD after the curve could take an old year's price | fixed |
| Milestones | An exact tie between two years now takes the higher price (it took the earlier year); the exact-year and clamp results are unchanged | fixed (DIVERGENCE, minor) |
| Cross-cutting (tests) | The Fabric order dependence is pinned: a curve in the order of the QA table, all 120 orderings of five years, mutation-checked | new (tests) |
## Finance: fewer requests on every visit, reload and save (19 Nov 2026, D137) — new / divergences (not approved, not run on DEV)

Implemented in the worktree `optimize-finance-perf`, uncommitted until approved. Every change is behind a switch in `data/financeFlags.ts` (`FINANCE_PERF_ALL_OFF` gives today's requests exactly) and keeps the rows, columns, binds and write order of the business rules; `rules.ts` is unchanged. The numbers below are MODELLED (a fixed fake latency over the real hooks, reads and write engine: `financePerf.bench.test.ts`), not DEV timings. The Canvas itself runs these writes concurrently (`Concurrent` in `OnVisible` Y:100, the tranche Delete Y:8981-9000, the tranche Save Y:13850).

| Screen | Change | Status |
|---|---|---|
| Finance | **A visit reads 9 requests in 3 serial steps instead of 15 in 5:** the inputs no longer wait for the categories (each row's `Order` is attached when both are in), the CAPEX cost chunks are read together, and the project-state list is cached like the other reference reads. Switch `parallelReads`. UT-FINPERF-001, 160 | new (same rows) |
| Finance | **DIVERGENCE (timing only): the CAPEX total and the active turbine count are read when the Equity panel or the Decommissioning card opens, not at start** (the Canvas computes `locTotalDevexCapexCost` in `OnVisible`, Y:1888-1910). The Equity card never shows the total (its loan line is `100 - value` for a percentage); the panel keeps Save off and its messages hidden while the total loads. Once wanted it stays wanted for the visit. Switch `lazyReads` | proposed (not approved) |
| Finance | **A write reloads only what it can change:** the option switch the project and the inputs, a toggle or panel save the inputs, a tranche Save or Delete the inputs and the two schedules. The CAPEX total and the turbines (the dearest part of the old reload: 11 requests in 5 steps) are never reloaded. A toggle or panel save is 2 requests instead of 12. Switch `targetedReload`. UT-FINPERF-110, 111, 007 | new (same rows) |
| Finance | **First visit of a new project: 8 requests instead of 72.** The option patch and the five seeds are ONE concurrent job with ONE reload (before: six jobs, six reloads of the whole screen). The Canvas `IfError` per seed is kept: a failing seed stops no other. Switch `concurrentWrites`. UT-FINPERF-140..144, 201..203 | new (same rows) |
| Finance | **DIVERGENCE: every failed seed is named** ("Error while creating <X> financing input: ..."), with the text a lone seed job showed. Before, each job cleared the previous message, so only the last failure was visible. New optional `PlanJob.failureText`. UT-FINPERF-142, 143 | proposed (not approved) |
| Finance | **Tranche Delete: 33 requests in 5 steps instead of 41 in 43** (30 deletes + reload): the step-ups and repayments go 16 at a time, then the tranche, as the Canvas `Concurrent`. After a failed child delete the tranche is never deleted. UT-FINPERF-130, 131, 004 | new (same rows) |
| Finance | **Tranche Save: 34 requests in 9 steps instead of 42 in about 45** (duplicate check + tranche + 25 repayments + 4 step-ups + reload): the tranche is written first and alone, then all its repayment and step-up writes go as one concurrent group, as the Canvas `Concurrent`. After the first failure no new write starts (as the sequential save stopped). UT-FINPERF-120..128, 002, 003 | new (same rows) |
| Finance | **Financing Options switch: 8 requests in 3 to 4 steps instead of 17 in about 12:** the project write first, then the status updates together. UT-FINPERF-132, 005 | new (same rows) |
| Finance | **Bulk schedules (`bulkSchedules`, OFF until the live probe on DEV passes):** from 5 rows of a table the repayment and step-up creates and updates go through `CreateMultiple` / `UpdateMultiple` (a tranche Save with 25 repayments and 4 step-ups: 11 requests instead of 34). A create row without the Owning Business Unit stays a single create (CONVENTIONS rule 4). UT-FINPERF-120..127, 150..152 | proposed (not approved) (off) |
| Finance | **DIVERGENCE (bulk only): the bulk update is guarded.** If another user deleted a repayment or step-up row, nothing of that step is sent and the user is told to reload; the per-row PATCH of today re-creates such a row (a PATCH without `If-Match` is an upsert). UT-FINPERF-127 | proposed (not approved) (off) |
| Cross-cutting | `registerBulkTables` adds tables to the bulk backend without touching the frozen Generators list (the repayment and step-up tables; the inputs table is not registered); `PlanJob.failureText` is optional and used only by the Finance seeds | new |
| Cross-cutting (tests) | Before / after benchmark with request counts per flow and a mutation-checked equivalence suite (same rows from the per-row, concurrent and bulk paths). UT-FINPERF-001..008, 099, 101..104, 110..160, 201..203 | **new test** |

**Modelled numbers** (25 ms per call; whole flows, reload included): visit reads 15 → 9 requests; tranche Save (edit) 42 → 34 (11 with bulk), serial steps about 45 → 9; tranche Delete 41 → 33, steps about 43 → 5; option switch 17 → 8; first visit seeds 72 → 8; a toggle or panel save 12 → 2. The step counts vary by about two between runs (timer jitter in the model); the request counts are exact.


## Cluster Checklist: less work per keystroke and per visit (19 Nov 2026, D138) — new (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Cluster Checklist | Typing in the panel comment no longer rebuilds the cluster sequences, the stepper cards, the history notes or the approval lookups (10 rebuilds per 10 keystrokes before, 0 after); the same screen, texts and behaviour | **new** (performance only) |
| Cluster Checklist | The Portfolio Manager's mail is asked from Entra once per person per visit instead of once in the gates and again in the approval settings; Refresh asks again; a failed lookup is never remembered | **new** |
| Cluster Checklist | The visit effects no longer re-run on every render; Refresh still runs the visit again | **new** |
| Cluster Checklist | The first visit to a cluster can copy its default templates as one bulk create instead of N single creates (switch `CHECKLIST_BULK.materialise`, OFF until the DEV test; projects without an Owning Business Unit keep the single creates) | **new**, behind a switch |
| Cluster Checklist | Request-count and render-count tests (`UT-CHKPERF-*`) pin the baseline and the result | **new** (test gate) |
| Cluster Checklist | Component extraction so typing no longer re-renders the rows; one batched people request; dropping the guarded reads of Move to Cluster (rejected: removes the D127 §5 protection) | **proposed (not approved)**, see D138 |


## Cluster Checklist: rows read beside the gates, a rows-only reload for row patches, a copy that reads ahead (20 Nov 2026, D150, number provisional) — new / divergences (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Cluster Checklist | The cluster's rows and the visit's own work no longer wait for the gates and their Entra lookups: a usual visit is usable after 4 round trips instead of 6 (modelled); the loader still shows until the gates answer | **new** (timing only), switches `earlyRows`, `earlyVisit` |
| Cluster Checklist | Completing a task, toggling In Progress, and saving a date or comment reload the rows only: 3 requests instead of 11 and 3 round trips instead of 4 (modelled); the project, trackings, approval settings and the session project are no longer refetched for a change that cannot touch them | **new**, switch `targetedReload` |
| Cluster Checklist | The first visit to a cluster reads the approval settings of the templates while it copies them, keeps the templates in the cache, and a Move warms the next cluster's templates during its own writes: 11 round trips instead of 16 for a Move into an empty cluster, 6 instead of 11 for a first visit with 10 templates (modelled) | **new**, divergence: up to three extra read-only requests per Move (proposed, not approved), switch `prefetchCopy` |
| Cluster Checklist | The template creates go out 16 wide instead of 8 | **new**, divergence (proposed, not approved), switch `wideCopy` |
| Cluster Checklist | Tests pin which plans may reload only the rows (every other plan builder is checked), the early cluster against the full sequence in 400 generated cases, the screen with the gates held back, and an opt-in modelled benchmark that reproduces the baseline with the switches off | **new** (test gate) |
| Cluster Checklist | Entra lookups off the critical path, a boot prefetch, pre-flighted guards of a Move, an optimistic Complete | **proposed (not approved)**, see D150; the 5x target was not reached (best 1.83x modelled) |

## Cluster Checklist: the reference reads are kept and shared, not repeated (23 Nov 2026, D156, number provisional) — new / divergences (not approved, not run on DEV)

MODELLED from the dependency chain; nothing was timed. Every change is behind a switch in `data/checklistPerfFlags.ts` (`CHECKLIST_PERF_ALL_OFF` is D150's behaviour exactly).

| Screen | Change | Status |
|---|---|---|
| Cluster Check List | A Portfolio Manager's mail from Entra is reused for 30 minutes instead of 30 seconds. Every visit older than 30 s asked Entra twice (the gate rows, which the loader waits for, and the approval settings, which the approval-dependent row actions wait for). The Refresh still clears it; a failed lookup is still dropped at once. UT-CHKPERF-015, 016 | new (DIVERGENCE (freshness): a changed mail is seen at Refresh or after 30 minutes; the canvas read it at every visit. Switch `longPeopleCache`) |
| Cluster Check List | The gate settings are cached by country and technology, not per project: the next project of the same country and technology reads no gates and no mails. UT-CHKREF-001, 002 | new (switch `scopedGates`) |
| Cluster Check List | The project states come from the 30-minute cache the other Project Management screens share, not a read per visit; the canvas reads them once per session. UT-CHKREF-001, 004 | new (DIVERGENCE (freshness): up to 30 minutes old; no staler than the canvas. Switch `sharedStates`) |
| Cluster Check List | Returning to the browser tab no longer re-runs the gate, approval-settings and Entra reads; the project, trackings and rows still refetch (what a second user changes). UT-CHKREF-005, 006 | new (switch `quietFocus`) |
| Cluster Check List | The command bar's Refresh still refreshes everything: it also invalidates the shared states and the gate scope. UT-CHKREF-007…009. Tests: the 30 s lifetime test UT-CHKPERF-014 now runs with the switch off | new (tests) |
## Code review fixes: a failed delete is not "deleted", a capped read fails, a checked InfoCenter link (23 Nov 2026, D157, number provisional) — fixed (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| All screens (delete) | A delete that Dataverse refuses with text such as "…does not exist" about ANOTHER object (a cascade, a plug-in) is now an error, not "deleted". Only HTTP 404 and `0x80040217` mean "already gone". Before, the row stayed while the screen said it was gone. UT-ERR-DELETE-002, 003, UT-PLAN-913 | fixed (DIVERGENCE: a safety fix; the canvas shows the error) |
| All screens (reads) | A read that was meant to be complete and reaches the 50-page cap (25,000 rows) fails with a clear error instead of returning a short list that totals, diffs or deletes would act on. A search box that asked for one page still gets one. UT-FETCHALL-001…005 | fixed (new guard) |
| Header | The "VSB Cloud InfoCenter" item opens only an http(s) address (R-9, as the Project Overview links). UT-URL-001, 002, UT-HEADER-017 | fixed (new guard) |
| Cross-cutting (tests) | The screen tests wait up to 5 s (was 1 s) for a lazy panel or dialog, so the gate no longer fails under load for no reason | fixed (tooling) |
## Code review #3 and #4: finish an interrupted checklist copy, no project-scoped create without its business unit (23 Nov 2026, D158, number provisional) — fixed (divergences, not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Cluster Check List | A cluster that has some of its template tasks but not all (a copy that stopped part-way) is completed at the next visit, for the missing templates only. Only when nobody has worked on the cluster and it is not Completed, so a template an admin adds later never reaches work in progress. The canvas copies only into an empty cluster, so a half-copied one stayed incomplete for good. UT-CHKCOPY-001…018 | fixed (DIVERGENCE from the canvas; a half-copied cluster whose tasks were already worked on is not completed. Switch `completeCopy`) |
| All screens (writes) | A save that would create a row tied to a project WITHOUT the owning business unit is refused before anything is sent ("Nothing was saved: …"). Before, the row was saved and became invisible to colleagues in other business units. UT-OWNER-001…009, UT-FINPERF-126 | fixed (DIVERGENCE: a project with no business unit on record can no longer create rows; the canvas saved them without the bind. Switch `OWNER_BIND_GUARD.refuseCreateWithoutOwner`) |
| Finance, Production, Revenues | The three private copies of the bind are replaced by the shared one, which also checks the id is a GUID | fixed (internal) |
## Generators screen: targeted reloads, a split load gate and a prefetch (19 Nov 2026, D141, number provisional) — new / divergences (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Generators | A save reloads only the queries it can change (the types, that type's turbines, the one family it wrote, the project roll-up) instead of every Generators query; rollback and Retry cleanup keep the full reload. A BESS save is modelled at 3 requests instead of 12 to 14 (from the code, not measured). Switch `GENERATORS_PERF.targetedReload`. UT-GENPERF-004..031 | **new** (performance only), behind a switch |
| Generators | **DIVERGENCE:** what no plan writes (planning, other families, unrelated turbines) is no longer refetched after a save; another user's change to it shows at the next visit or window focus. UT-GENPERF-006..012 | **proposed (not approved)** |
| Generators | The first view waits only for what the list shows; the orderable catalogue, price index, device costs and AllWTG costs load when a panel or confirmation that needs them opens. Writes stay held back until they have landed (F3 unchanged), the Delete Turbine and Delete PV confirmations stay open until their read has landed. Switch `GENERATORS_PERF.gateByList`. UT-GENPERF-032..050 | **new** (performance only), behind a switch |
| Generators | **DIVERGENCE:** a panel that needs one of those reads shows its Save disabled for the length of one read; the Canvas loaded everything in `OnVisible`. UT-GENPERF-040..046 | **proposed (not approved)** |
| Generators | The ten reads that need only the project id start before the screen mounts for a Generators deep link, and 1.5 s after any Project Management screen of the project opens (once per project), together with the screen's chunk (D119 pattern). Switch `GENERATORS_PERF.prefetch`. UT-GENPERF-051..064 | **new** (performance only), behind a switch |
| Generators | **DIVERGENCE:** ten small speculative reads per project start whether or not the person goes to Generators. UT-GENPERF-062..064 | **proposed (not approved)** |
| Cross-cutting (tests) | A safety net for the reload map: the real plan builders of every kind are run and every table they write must be covered; `rules.ts` is scanned so a table added to a plan builder fails the suite until it is mapped. UT-GENPERF-015..028 | **new test** |


## Generators screen: reads without load chains, and a catalogue kept across sessions (19 Nov 2026, D142, number provisional) — new / divergences (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Generators | The id-chunked reads (turbines by type, generator models, inverter and substructure suppliers, the turbines' land-lease allocations) send their chunks together (at most 4 at once) instead of one after another; same rows, same order, a failed chunk still fails the read. Switch `GENERATORS_PERF.parallelChunks`. UT-GENPERF-200..210 | **new** (performance only), behind a switch (ON) |
| Generators | The turbines can be read by the project in one request instead of waiting for the types and then reading by type ids (a filter through the turbine's WTG-type lookup). Not verified against the server: the switch `GENERATORS_PERF.readsByProject` ships OFF until the DEV probe (`GENERATORS-READ-PERF-DEV-PROBE.md`). UT-GENPERF-220..223, 270..275 | **new** (performance only), behind a switch (OFF) |
| Generators | **DIVERGENCE:** with `readsByProject` on, the turbine list is the server's answer for the project's WTG types at read time, not the rows of the type ids an earlier read returned; the two differ only if a type is created or removed between the reads. UT-GENPERF-220, 223 | **proposed (not approved)** |
| Generators | The orderable generator catalogue is kept across sessions in IndexedDB (version key with the build id, 12 h maximum age, shown at once and re-read in the background, any storage failure behaves as an empty cache, only the catalogue's model columns, no personal data). Seeded rows never allow a save before the fresh read has landed. Switch `GENERATORS_PERF.persistCatalogue`. UT-GENPERF-240..265, 280..286 | **new** (performance only), behind a switch (OFF) |
| Generators | **DIVERGENCE:** with `persistCatalogue` on, the catalogue panel can show a copy up to 12 h old for the length of one read at the start of a session, where the Canvas always read it fresh. UT-GENPERF-281, 284 | **proposed (not approved)** |
| Cross-cutting | A reusable `data/persistedReference.ts` (stale-while-revalidate storage in IndexedDB with version, age, timeout and a never-throws fallback) and its tests against a fake `IDBFactory`. UT-GENPERF-240..265 | **new** (reusable module, test gate) |
| Generators | Models by project and PV types without waiting: not done. The generator table has no project column and the SDK has no `$expand`; the PV types are already read by the project and do not wait | **not done**, see D142 section 2 |


## Generators screen: optimistic status toggle, a split screen component, long lists and lazy panels (19 Nov 2026, D143, number provisional) — new / divergences (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Generators | Activate / Deactivate can show the new status at once (the type's chip and the command caption, its turbines' status) and puts the exact previous rows back if the save fails, is stopped part-way or finds its rows gone, with the existing error and partial-save texts; the targeted reload still runs after a success and after a failure. The write plan is built from the real rows and the screen holds every command back until the reload has replaced the optimistic rows (F3). Switch `GENERATORS_PERF.optimisticToggle`, ships OFF. UT-GENPERF-300..307, 310..316, 320..323 | **new** (perceived speed), behind a switch (OFF) |
| Generators | **DIVERGENCE:** with `optimisticToggle` on, the status changes before the save has landed; the Canvas shows it after the writes and the reload. Twin: `optimisticTypesCanvasParity`, `optimisticTurbinesCanvasParity`; switch off = today. UT-GENPERF-302, 316, 321 | **proposed (not approved)** |
| Generators | The 3,159-line screen is split: seven memoized family sections and eight panels in their own files, stable handlers, memoized id lists and PV rows. An update of one family's query, a card selection or a fold re-renders that family's section only; typing in a panel re-renders none. No visible change; the existing tests pass unedited. UT-GENPERF-330..336, 347..349, 360, 361 | **new** (performance and maintainability, no switch) |
| Generators | An expanded WTG card with 10 or more turbines on its page is skipped by the browser while far off screen (`content-visibility: auto`, no windowing, no new dependency); rows, buttons, test ids and keyboard focus are unchanged. UT-GENPERF-350..352 | **new** (performance only) |
| Generators | The eight form panels are loaded on first use (`React.lazy`), preloaded when the browser is idle; a named loading overlay shows if one is opened before its chunk has arrived. The Generators `Screen` chunk goes from 86.0 kB to 75.1 kB (gzip 22.6 to 22.1 kB). UT-GENPERF-340..346 | **new** (performance only) |
| Generators | **DIVERGENCE (timing only):** a panel opened before its chunk has arrived shows a loading overlay for the length of one small download. UT-GENPERF-341, 343 | **proposed (not approved)** |
| Cross-cutting (tests) | Render-count tests with a render probe (`sections/renderProbe.ts`) for the memoized sections; a hand mutation check (removing `memo`) fails six of the seven tests. UT-GENPERF-330..336 | **new test** |

## Generators: faster saves, parallel deletes and rollback of a failed create (16 Nov 2026, D115) — fixed (status toggle) / proposed (not approved)

Implemented on the integration branches, not product-approved, not run against DEV. Every bulk and rollback path is behind a flag in `data/generatorsBulkFlags.ts` that is `false` until its DEV check has passed (`GENERATORS-BULK-DEV-TEST-PLAN.md`). The analysis and plan are `GENERATORS-BULK-DATAVERSE-ANALYSIS-AND-PLAN.md` and `GENERATORS-BULK-IMPLEMENTATION-PLAN.md`. The Canvas patches every row one after another and leaves a partly-saved type behind; the entries below say where the code app differs. Request counts are computed from the code, not timed live. Packages S and R2 are in progress, so the entries that depend on them say so.

| Screen | Change | Status |
|---|---|---|
| Generators | **Activate / Deactivate:** the turbine `statecode` updates are one parallel group (8 in flight) instead of N one after another; the type update stays first and the project roll-up last. For a 10-turbine type that is the same 12 requests in 3 awaited steps instead of 12 (computed). Payloads, messages and ids unchanged; no flag. UT-GEN-123 (D115) | fixed (DIVERGENCE: a failure among the turbine updates lets the others finish) |
| Generators | **Tiered parallel deletes:** leaf rows (allocations, O&M costs, units, bridge rows, turbines deleted one by one) up to 16 at once, cascading deletes (land-lease costs, types) up to 4, children before parents, the roll-up last. The engine and the two constants exist; the delete plans using them are in progress. No flag; the timed DEV test sets the final numbers (D115 §2 item 3) | proposed (not approved) |
| Generators | **Bulk allocation creates:** the N × L land-lease allocation rows of Add type, Add turbine, Add PV type and the Replace follow-ups go out as `CreateMultiple` instead of one request each (30 rows in about 3 requests, 500 rows in about 8, computed from the splitter). Flag `allocations`; the plan builders (package R2) are in progress. D115 | proposed (not approved) |
| Generators | **Bulk turbine creates:** one `CreateMultiple` for the N new turbines after the type, with pre-generated ids. Flag `turbines`; builders in progress; stays off unless the polymorphic bind passes its DEV probe. D115 | proposed (not approved) |
| Generators | **Bulk status and apply-to-all updates:** one `UpdateMultiple` for the N turbines of a status change and for the N − 1 siblings of "apply to all". Flags `status`, `applyAll`; builders in progress. D115 | proposed (not approved) |
| Generators | **Bulk Replace Generator / PV:** the new turbines, allocations and re-links composed from the bulk steps; the old rows are still deleted and recreated as in the Canvas, the deletes running as a wave after the creates settle. Flag `replace`; in progress. D115 | proposed (not approved) (DIVERGENCE: delete order) |
| Generators | **Guarded bulk updates:** before an `UpdateMultiple` chunk (and its per-row fallback) the ids are read; if one is gone, nothing is sent and the user is told to reload, so a row another user deleted is never re-created. The Canvas patches without the check. `data/generatorsBulk.ts`; UT-GENBULK-* | proposed (not approved) |
| Generators | **Roll back a failed create save:** if Add WTG type fails part-way (scenario A) or an out-of-country type's Request Module Permission flow fails to start (B), the rows that landed are deleted (allocations, bridge row, turbines, type) and the project roll-up is recomputed if it had run; the error says the save was undone. If the cleanup fails, the message lists exactly what is left and a **Retry cleanup** button deletes only the recorded ids. Not for apply-to-all and not possible for Replace. The Canvas leaves the partly-saved type. Flag `createRollback`; the pure builders and the landed-row record exist, the screen wiring (package S) is in progress. UT-GEN-170…186 | proposed (not approved) (DIVERGENCE) |
| Generators | **Fail-closed bulk builder:** a bulk target without `owningbusinessunit@odata.bind`, with an empty or repeated id, or with a reserved key (`@odata.type`, `@odata.id`, the primary key) is refused before anything is sent (CONVENTIONS rule 4: omitting the bind never errors and the row becomes invisible to a colleague). UT-GENBULK-* | new (safety guard, proposed (not approved)) |
| Generators | **Writes land per chunk; failures count rows:** with a bulk flag on, "N of M changes had already been saved" counts rows, not requests; a chunk lands whole or not at all and parallel chunks can land partly. A 501 on an action's first chunk falls back to row-by-row writes for that action (kept per tab); a 429, or a 503 with `Retry-After`, is retried up to three tries in all after the header's wait. D115 | proposed (not approved) (DIVERGENCE) |
| Generators | Every bulk request prints one `[VSB] DATA create|update <entity set>` line with rows and milliseconds (no values, no ids); a rollback and its Retry cleanup print their delete lines (CONVENTIONS rule 23). UT-GENBULK-* | new (traceability) |

**Kept as the Canvas (reproduced):** the type create stays a single request (its autonumber name feeds the device-type row), as do the roll-ups, the device-type bridge create, the flow calls and every single-row save; Replace keeps delete-and-recreate (no repointing).

## Finance: Financial Close without the weekday (20 Nov 2026, D147, number provisional, bug 15290) — fixed (DIVERGENCE, not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Finance, Senior Debt card | Financial Close reads "September 1, 2033" ("1 September 2033" in en-GB) instead of the canvas `DateTimeFormat.LongDate` "Thursday, September 1, 2033": the weekday says nothing about a financial close date. UT-FIN-925, 927 | **fixed** (DIVERGENCE, twin `financialCloseCardTextCanvasParity`) |
| Finance, Add / Edit Tranche | The Financial Close date box shows "Sep 1, 2033" instead of the canvas LongAbbreviated "Thu, Sep 1, 2033", so the panel matches the card; typing a date is unchanged. UT-FIN-926, 927 | **fixed** (DIVERGENCE, twin `financialCloseBoxTextCanvasParity`) |
| Finance | End of debt service savings and the other date boxes keep the canvas format (weekday included) | **reproduced**, see D147 §3 |

## Header: the (i) environment icon removed (20 Nov 2026, D148, number provisional, bug 15341) — DIVERGENCE (the user's request, not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Every header (Cost, PM project and admin, project list) | The (i) environment marker is gone in every environment: the canvas draws it under "Cloud" on Cost screens (`ico_cmp_Header_Info`) and before Help on PM screens (`ico_cmp_Header_Info_4`), with no OnSelect and no Tooltip, so it did nothing when clicked. The band colour, the environment name and the version still show the environment. UT-HEADER-004, 004d | **DIVERGENCE** (the user's request), twins `brandInfoColorCanvasParity`, `environmentInfoColorCanvasParity` (UT-HEADER-003) |
| Header | The project-status glyph, the Help menu's InfoCenter item and the user menu's Version row keep their icons | **reproduced** |

## Finance: the tranche Save's write group goes out 16 wide (20 Nov 2026, D149, number provisional) — proposed (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Finance | The tranche Save sends its schedule writes (up to 25 repayments and 4 step-ups) 16 at a time instead of 8, as the Generators and Production saves do. The tranche still goes first alone. Same writes, same order, same binds. Modelled with the real hooks and engine and a fixed latency per request (UT-FINPERF-002, 003): 9 awaited rounds become 7 (D137 had taken it from about 47 to 9). **No real timing exists; the 5x target was NOT achieved** (D149 gives the reason: D137 had already taken most of it, and the rest is a floor) | proposed (DIVERGENCE: the canvas used `Concurrent`; 16 instead of 8 are in flight, and a throttled request ends a Save part-way as before). Switch `wideGroups` (`data/financeFlags.ts`), off = the 8-wide group |
| Finance | Tests: UT-FINPERF-170…173 (same rows, tranche alone, rounds, switches off), UT-FINPERF-129 (a failed child, window 16). UT-FINPERF-101, 128 and 002 were adjusted for the new switch (D149 says why) | new (tests) |

## Check List Settings: Reorder by drag-and-drop, as the canvas (20 Nov 2026, D152, number provisional) — reproduced / fixed (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Check List Settings, Reorder panel | The task list drags and drops like the canvas `pcf_ReorderTaskList_AdminScreen` (PowerDragDrop), with a grip on every row and the positions renumbering as a row moves. Since the D36 port the panel had Move up / Move down buttons only, although D18 b and the Default Checklists row in Part 2 A said "drag-and-drop plus Move up / Move down". The buttons stay for the keyboard and touch. Save writes the same 1-based Orders. UT-ADCHK-941, UT-REORDITEMS-005 | **reproduced** (canvas behaviour restored) |
| Check List Settings, Reorder panel | The hint is the canvas `TextCanvas1` text verbatim, "To reorder drag and drop listed items", as CAPEX Accounts' (D153). A first version of D152 had added ", or use the move up / move down buttons."; withdrawn the same day. UT-ADCHK-941 | **reproduced** |
| CAPEX Accounts and Check List Settings (shared `ReorderItems`) | A drag now carries the row id (`dataTransfer.setData`), without which Firefox starts no drag at all; Chrome and Edge were unaffected. UT-REORDITEMS-004, 005 | **fixed** |

## Application Settings: canvas parity sweep of all six screens (20 Nov 2026, D153, number provisional) — reproduced / fixed (not approved, not run on DEV, not seen in a browser)

The user: "scan whole application settings … not same as canvas". Each screen was compared control by control with its `.pa.yaml`. Only Application Settings code changed. The shared components got opt-in props only, so no other screen renders differently. The user also asked that every canvas defect the code had already fixed **stays fixed**, so the nine such fixes the sweep had reverted were restored and marked `SOURCE DEFECT (fix kept, D153)`. Details, the items kept, and the open questions are in D153.

| Screen | Change | Status |
|---|---|---|
| All six (delete / confirm dialogs) | The confirm button is the canvas `cmp_PopUp_Confirmation` one: themePrimary, white text, CheckMark, 128 px; Cancel 96 px. Also the 490 px box, the 40 px header and the 0.7 scrim. The red `destructive` Confirm and the bin icon (no canvas counterpart) are gone from Check List Settings, Project Gates, CAPEX Accounts, Costs and Contracts. Milestones' discard prompt has no canvas instance, so it was kept with the red removed. UT-ADCHK-947/948, UT-ADGATE-934, UT-ADCAPEX-951, UT-ADCOST-941/944, UT-ADCONTR-947 | **reproduced** |
| Check List Settings, grid | The Completion Date, Active, Edit and Delete icons were dark grey: TaskTable's own `td span` colour rule beat the icon tone class. They are the canvas akzent3 / themePrimary again, 16 px, with the canvas spacing. Active is centred. Locked rows are grey `#bbb`. Edit / Delete are 34 px. UT-ADCHK-942..945 | **fixed** |
| Check List Settings, Add / Edit Task | Semibold captions; the red `*` before the caption; counters on the caption row; the canvas spacing; the blank-name message shown while the name is blank, in the 9 pt canvas red with no icon. UT-ADCHK-946, 949 | **reproduced** |
| Check List Settings, Reorder | 15 px bold names, no row border, no "1." numbers (PowerDragDrop template); the canvas hint text; the command uses the NumberedList icon; the ✕ is themeTertiary; the list carries `pcf_ReorderTaskList_AdminScreen`. UT-ADCHK-941, UT-REORDITEMS-006 | **reproduced** |
| Check List Settings, delete text | "Are you sure that you want to permanently delete task "…"?" verbatim (L1706). The port had a longer soft-delete explanation with no decision behind it. UT-ADCHK-048, 912 | **reproduced** (PO to confirm) |
| Project Gates, Add / Edit Approvers | A gate always shows "Edit Approvers" (D22). Semibold captions with the canvas `*`. Gate is a disabled dropdown. No invented placeholder. The duplicate-gate error is a plain red label. The people pickers have chips in one box, the canvas tooltips and no invented status texts. The field heights, the Reset Gate band and the save text "Approvals was successfully saved." follow the canvas. The ✕ is themeTertiary. UT-ADGATE-070, 071, 708, 934, 937 | **reproduced** |
| Project Gates, canvas defects kept fixed | The Check List error names its field, "The check list item cannot be blank." (canvas: the Gate's "The cluster cannot be blank." copied onto it). A mode change that will clear saved people warns before Save (the canvas clears them silently). The Draft gate's "Gate active" shows ON, which is what Save writes, with "The Draft gate is always active." (the canvas shows the stored value, which can read OFF). Reset Gate asks "Reset Gate?" first, in the canvas blue look (the canvas writes on click and the write cannot be undone). UT-ADGATE-025, 032, 054, 910, 935, 936 | **fixed** (SOURCE DEFECT, kept) |
| Project Gates, screen | The grid header is filled Grayscale40, 32 px high. The headline is 16 px black. The country rail starts with every country collapsed (`startCollapsed`, PGAS:118-119). UT-ADGATE-938, UT-CTPICK-034 | **reproduced** |
| CAPEX Accounts, grid | The canvas icons (NumberedList, ActivateOrders, DeactivateOrders) on the command bar and the rows, not pause / play. The canvas column widths and radio image. No header tooltip, no line under an open card, no invented "No accounts" / "No subaccounts" texts. UT-ADCAPEX-940, 944, 947..952 | **reproduced** |
| CAPEX Accounts, Order panel | Names only (no "<number> - "), 15 px bold, no row border. The canvas hint verbatim. The lists carry their canvas names. Reorder subaccounts is always enabled (D19). | **reproduced** |
| CAPEX Accounts, New / Edit account and subaccount | Category is a disabled dropdown. Semibold captions with the red `*`. No Name counter, no "Name is required." message. The canvas error-label style. The `<parent>_` prefix at 10 pt. The Deactivate and delete-subaccount texts are verbatim. | **reproduced** |
| CAPEX Accounts, canvas defects kept fixed | Account and subaccount numbers are digits only (the canvas `IsNumeric` let "-5", "+5" and "1e3" through; its rule is the twin `isCanvasNumberCanvasParity`). Activate is offered only under an active account (the canvas allowed an active subaccount under an inactive account). The delete-account text drops "with its all related subaccounts" (Delete is only offered for an account without any). The Activate texts say that previously removed forecast costs are not restored. UT-ADCAPEX-033, 049, 050, 941..943, 945, 946, 950 | **fixed** (SOURCE DEFECT, kept) |
| Costs, side panels | Blue italic follows the canvas per control: 22 fixed `FontColor: themePrimary` / `FontItalic: true` controls (no condition on this screen). The copied all-inputs rule in `drawerStyles.ts` was removed. Currency is plain; Distribution Frequency, Cost Paid By and Comment are italic only; the cluster checkboxes and Unit are blue italic. The Description asterisk is hidden (its `Visible` is commented out). UT-ADCOST-939, 940, 942, 943 | **reproduced** |
| Milestones | Blank cluster cells are empty, not "-". The red border shows as soon as a value fails the check. #BD3133 border, akzent5 message, MaxLength 256, themeTertiary ✕. The header rule was first drawn only while folded (the extract's `shp_BottomLine.Visible = IsFolded`); on 23 Nov 2026 the user asked for the live-canvas look seen on Check List Settings here too: the rule stays under an unfolded header and the open section ends with a faint #F5F5F5 line (`border="headerAndEnd"`). UT-ADMILE-934..938 | **reproduced** |
| Contracts | The fixed blue italic on Description, Month, Margin Fixed Value, Margin % and Comment. The canvas `*`, captions and error style; the blank message is never shown. No Month placeholder and no "%" or currency suffix. No Margin Type caption. The PLN / EUR caption. Margin reset to "0". The DevCo hint line is removed. The canvas card sizes and blank values. UT-ADCONTR-947..952 | **reproduced** |
| Contracts, canvas defect kept fixed | An inactive contract keeps its "Inactive" badge: the canvas lists it unmarked, so it looks active although it never seeds project contracts. UT-ADCONTR-928 | **fixed** (SOURCE DEFECT, kept) |
| Shared components (opt-in only) | `FormPanel closeIconColor`, `ReorderPanel closeIconColor`, `ReorderItems listTestId`, `CountryTechnologyPicker startCollapsed`. The `ReorderItems` look (15 px bold, no border) and the Firefox `setData` fix reach CAPEX Accounts and Check List Settings, its only users. UT-SETPANEL-026, UT-REORDITEMS-005/006, UT-CTPICK-034 | **new** (no other screen changes) |

## Check List Settings: tabs A → Z by name, as the live canvas (21 Nov 2026, D154, number provisional) — reproduced (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Check List Settings, tab strip | The country / technology tabs sort by name A → Z and the screen opens on the first (Croatia PV), as the live canvas app does. The extracted YAML sorts by Order (Germany Wind first), which the code had followed; the live app had been changed after the extract (parity run 29 Oct 2026, O5). The Order sort stays as `sortTabsByOrderCanvasParity`. UT-ADCHK-013, 017, 901 | **reproduced** (live canvas) |

## Application Settings: CAPEX form spacing, CAPEX row icons, Costs DEVEX grid (21 Nov 2026, D153 follow-up) — reproduced / the user's request (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| CAPEX Accounts, New / Edit Account and subaccount panels | The form starts at the panel's own 20 px padding (the port added 20 more) and each field is a 70 px block with the caption 22 px over a 5 px gap (`con_…_BodyContent` CA:1049, `_Category` CA:1063). UT-ADCAPEX-953 | **reproduced** |
| CAPEX Accounts, subaccount rows | The Edit pencil is the MDL2 `Edit` glyph the v8 DetailsList drew (shared `EditIcon`, also Check List Settings), 15 px. Edit and Deactivate / Activate are **black** with no hover fill or hover recolour; Delete keeps the brand blue. UT-ADCAPEX-948 | **the user's request** (black; the canvas draws themePrimary) |
| Costs, DEVEX tree | The comment icon is the canvas image (`Frame 3` with a red dot when a comment exists, `Frame 3 (1)` otherwise, 23 px, ACS:4236-4276) instead of Fluent's speech bubble; the tree connector sits at X 16 / 15 (ACS:4400-4455). UT-ADCOST-945 | **reproduced** |
| Costs, DEVEX tree, Action column | 120 px with no cell padding: the 23 px comment image at the left, then 32 px Edit and Delete buttons (16 px glyphs) 10 px apart, flush right, as `img_…_Comment` / `btn_…_Action_Edit` / `_delete` are placed (ACS:4236-4365). UT-ADCOST-946 | **reproduced** |
| Check List Settings, task rows | The Edit pencil comes from the shared `EditIcon` (one definition, rule 17) instead of a local path | **no visible change** |
| Costs, Add / Edit Contract Type panel | Description and Start Date are the canvas `DisplayMode.Disabled` inputs: grey italic text in a white box with a grey outline (the pair's blue never shows on a disabled control; `opexFieldStandard` returns `"italic"` for them). Currency is the canvas disabled dropdown — the currency name greyed, with the chevron — instead of a plain read-only input. The Year, Month, Distribution Frequency and Area dropdowns show an empty box when nothing is chosen, not "Select" (a modern `DropDown@0.0.45` has no placeholder); Year is 100 wide, Month 120, 20 px apart (ACS:5460-5474). Aggregation already matched (SUM). The open lists are the canvas lists: as wide as their box (not Fluent's 160 px minimum), 27 px rows with the text at the left and no check-mark column, the hovered row themePrimary with white text, about twenty rows then a scrollbar (Fluent's default 80 % of the viewport ran the 36-year list the full panel height). Every enabled dropdown shares one hover (#f4f4f4 box, darker bottom line); the disabled Currency has none. The title is the canvas `Font.Large` Open Sans Semibold (ACS:4908-4911), drawn at 17 px because the canvas face runs about 6 % larger than the code app's fallback (measured 17 / 297 px against 16 / 280), and the header grows with a wrapped title instead of clipping its second line. Captions are the canvas 11 pt with the same compensation (15.75 px, as the Opex panel's) in a 32 px row right above the 32 px box, fields 76 px apart (12 px between), and the required `*` is the canvas `lbl_…Asterisk_1`: Error red, Bold, hung 10 px left of the caption (ACS:5524-5555). Add Period / Period 2+: the port's note "Inflation and External Contract are contract-level settings inherited from Period 1…" is gone (the canvas has none; the disabled controls say it), Inflation Start Year and Country Inflation Profile are the canvas disabled boxes there (greyed, white outlined; `DisplayMode` ACS:7175, 7479), and the two inflation toggles sit 35 px apart (`Y: =35`, ACS:6990) while the other toggles keep their 50 px pitch. UT-ADCOST-916, 930, 940, 943 | **reproduced** |
| Costs, Operation & Maintenance / Land Lease / Other OPEX, empty section | With no standard contracts the column header row shows over an empty grid, as the canvas gallery's fixed header does (`lbl_…_CostsTableHeader_*`, ACS:1360-1809); the port's text "No standard contracts for this country and technology yet. Use "Add Contract Type" to create one." had no canvas equivalent and is gone (user, 25 Nov 2026). UT-ADCOST-947 | **reproduced** |
| Costs, Operation & Maintenance / Land Lease / Other OPEX | "Add Contract Type" is one 32 px command on a single line, "··· Add Contract Type ⌄", as the PowerCAT CommandBar `cmp_Admin_Cost_LandLease_AddStandardContractType_CommandBar` draws it; the slot grows past the canvas 180 px instead of wrapping the caption onto two lines. |  **reproduced** |
| Contracts, Add / Edit panel | The Month Difference box shows the grey hint "Months" again, as the live canvas does (user screenshot, 21 Nov 2026); the extracted YAML (ACS:2398) sets no hint, so the D153 redo had removed it. UT-ADCONTR-949 | **reproduced** (live canvas) |
| Contracts, Add / Edit panel, DevCo Cost Form | The category rows ("10000 Wind Turbine / Panels" …) are the canvas `lbl_…_DevCoCostForm_Card_Category`: Semibold, 11 pt (14.67 px), black (ACS:3346-3369); the weight was already right, the size was Fluent's 14 px. | **reproduced** |
| Project Gates, task rows | The hierarchy lines are continuous: one vertical from the first child to the last (overrunning each row by 1 px to cover the separator; the last child's ends at its elbow) and a mid-row elbow that starts on the vertical, both sized by the real row height (absolute inside the relative cell), so wrapped names and many people no longer break the line. The user's spec, 21 Nov 2026 (the canvas draws a per-row "└"). UT-ADGATE-939 | **the user's request** |
| Project Gates, headline and column header | A fixed area, as the canvas (the header sits outside the scrolling gallery, PGAS:400-447): the 64 px headline and the 32 px header row sit directly on each other (the 8 px gap is gone) and both stay put (`position: sticky`) while the rows scroll in the section; the table box no longer adds a scroll root of its own. UT-ADGATE-940 | **reproduced** |
| Project Gates, rows | Every cell is vertically centred in its row, as the canvas labels and people lists are (`Y: =(Parent.Height-Self.Height)/2`); the task name and the "-" cells were top-aligned beside tall people lists. | **reproduced** |
| Contracts, Add Development / Add Construction Contract | Hovering keeps the themePrimary text and icon on the canvas `hoverButton` fill (the shared panel-footer hover, D85) instead of Fluent's grey secondary hover, which made the blue vanish (user, 21 Nov 2026; `btn_AdminContract_Add_*_Contract` are modern Secondary buttons with themePrimary border and font, ACS:569-612). UT-ADCONTR-953 | **reproduced** |
| All six, panel footer | A disabled Save is the canvas PowerCAT `ActionButton` disabled look — transparent, no border, the caption in the theme's disabled text #595959 (`neutralTertiary`, the v8 `disabledText`) and a black ✓ (`pcf_but_…_Buttons_Save`, `IconColor: If(DisplayMode = Disabled, black, white)`) — instead of Fluent's grey filled primary, and the Save caption is the canvas `FontSize: =16` in regular weight (Cancel stays 14 px). While a save runs it keeps the primary look. `PanelButtons look="brand"` only, so no other screen changes. UT-PANELFTR-012 | **reproduced** |
| Check List Settings, empty cluster | The column header band shows with no rows, as the canvas (`con_Header_TasksInClusterDefaultChecklist_AdminScreen` has no Visible condition and the gallery is simply empty); the port's "No tasks in this cluster yet." text is gone. UT-ADCHK-950 | **reproduced** |
| CAPEX Accounts, New / Edit Account and subaccount panels | The captions render Semibold as the canvas (`Weight: Semibold`): the panel rule used to lose to canvas.css's regular-weight rule. The disabled Category dropdown is the modern DropDown's white box with a grey outline (CA:1074-1083), not the panel's filled grey input. Both panels share the component, so New and Edit change together. UT-ADCAPEX-950 | **reproduced** |
| CAPEX Accounts, New Subaccount | The `80000_` prefix is a separate 10 pt label OUTSIDE the number box, on the input's row, with the input starting after it (`lbl_…_AccountNumberAsPrefix`, CA:1687-1717, 1740); the port drew it inside the box. The disabled Main Account box (and the Edit-mode number) is the modern TextInput's white box with a grey outline (CA:1611). The subaccount grid keeps the canvas 45 px below its last row (`Height: =Max(Self.Y + TotalRecords*32, 30)` adds the grid's own Y). UT-ADCAPEX-916 | **reproduced** |
| Check List Settings, task editor | Closing with ✕ no longer flashes "Value cannot be blank." during the close animation (the screen hands the drawer an empty form while it leaves). UT-ADCHK-951 | **fixed** |
| Project Gates, Edit Approvers (Draft gate) | The hint "The Draft gate is always active." under the locked toggle is removed (the user, 23 Nov 2026); the toggle still shows ON, what Save writes. UT-ADGATE-935 | **the user's request** |
| Check List Settings, task grid | The Active / Inactive flag is left-aligned in its 90 px, icon 16 px in, so both states' icons line up as in the canvas (`ico_ActivateDeactivate_…` sets no TextAlignment; centring had shifted the shorter "Active"). The grid draws no lines at all (Fluent's per-row and header borders are off): the canvas screenshot shows none under the header band or between rows. The two lines the user pointed at belong to the cluster accordion, not the grid: the live canvas keeps the Grayscale20 rule under a cluster header while it is unfolded and closes the unfolded cluster with a faint #F5F5F5 line (`SettingsAccordion border="headerAndEnd"`; the user asked for the same on Milestones, so both screens use it and the `folded` mode has no user left). | **reproduced** |
## Code review #5, #7, #8, #10: one Project States read, the Generators rules split, fewer refetches, one date helper (23 Nov 2026, D159, number provisional) — fixed (not approved, not run on DEV)

| Screen | Change | Status |
|---|---|---|
| Project Overview, Cost screens, Admin gates, General Data, Finance | The ten Project States rows are read ONCE and shared: opening one screen after another no longer reads the table again, and every screen sees the list as fresh for 30 minutes (the Admin gate screen kept it for the whole session, the others had four different clocks). Each screen shows the same states as before (Overview and Cost: active only; Admin: all). The canvas reads them once per session. UT-PSTATES-001…007 | fixed (small DIVERGENCE: Admin freshness 30 minutes; Overview and Cost states are ordered in the browser) |
| Generators (code) | `rules.ts` was one 5,700-line file of unrelated jobs; it is now seven files (rules, captions, display, write plans, rollback and delete handling, panel plans, replace plans) behind the same imports. No behaviour change; the 723 Generators tests pass untouched | fixed (internal) |
| Cost screens | The standard-assumption catalogue is no longer re-read every time the browser tab is entered again (master data from the Settings screens). The project's own rows still refetch on focus | fixed |
| Cost screens, Planning, Production, Team | One month-clamping `addMonths` and one `dateOnlyOf` instead of four and three copies | fixed (internal) |

## Write feedback: success texts go away after two seconds, as the canvas Notify (25 Nov 2026) — reproduced

| Screen | Change | Status |
|---|---|---|
| Every Project Management screen (shared `usePlanWrite` / `WriteFeedback`) | A save or delete success text ("Storage type was successfully saved for current project!", "Permit deleted." …) disappears after 2 s, as the canvas `Notify(…, NotificationType.Success, 2000)` does (21 of the PM app's 24 success notifications; three use 1000 ms). The code app's green bar had stayed until the next action (user, 25 Nov 2026). Error texts still stay until the next action: a failure must not be missed (the canvas kept its errors 10 s). The next run or leaving the screen cancels the timer. UT-PLANWRITE-032 | **reproduced** |
| Application Settings and Cost screens (shared `useNotify` success toasts) | The success toasts ("New order was successfully saved.", "The period was deleted." …) stay 2 s instead of 5 s, the same timer as the Project Management success texts (user, 25 Nov 2026). The Settings and Cost canvas apps have no success `Notify` at all (the Settings canvas wrote its success text into a loading dialog it blanked in the same step, a SOURCE DEFECT), so the 2 s is the PM canvas's figure. Info toasts keep 5 s, warnings 10 s, errors stay until dismissed. UT-NOTIFY-* | **the user's request** |

## Revenues: Add Revenue Contract opens with an empty Inflation Start Year, as the live canvas (25 Nov 2026) — reproduced (live canvas)

| Screen | Change | Status |
|---|---|---|
| Revenues, Add Revenue Contract | The Inflation Start Year box opens empty with its "YYYY" hint, as the live canvas does (user screenshot pair, 25 Nov 2026); the code had seeded the COD (or FID / cluster) year from the `inflationstartyear` standard assumption, which is what the extracted 1.21.709 seed does (Y:6711-6760). The live app wins, as for the tab sort (D154) and the "Months" hint. Picking a Contract Start Date still fills the year, as the canvas picker's OnChange does; the field stays required, so Save waits for a year while inflation is on. The extract's seed is kept behind `SEED_INFLATION_START_YEAR` (`rules.ts`, `true` = the extract). UT-REV-919 | **reproduced** (live canvas) |

## Add Costs from Table: the save text is this screen's own "Saving costs..." (25 Nov 2026) — reproduced

| Screen | Change | Status |
|---|---|---|
| Cost, Add Costs from Table | The footer status while the sheet saves reads "Saving costs...", the screen's own `locSpinnerInformationText` (`Add Costs from Table.pa.yaml` line 30); the code had borrowed the single-cost panel's "Please wait, saving costs..." (user, 25 Nov 2026). The canvas's first text, "Checking subaccounts validations...", covered its 1 s timer before the save branch ran; the code app validates as the sheet is edited and the Save's own check takes under a millisecond before the first request leaves (WS-E), so there is no checking phase to label and none is shown. The non-blocking footer line itself stays as decided (D58). UT-ADDCOST-NOSPIN-002, UT-ADDCOST-BUSY-001/002 | **reproduced** |

## Error messages drawn regular where the canvas draws them regular, second pass (1 Dec 2026, CA-36, bug 15434) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| General Data (shareholding panel, cluster-change panel), Checklist (change-cluster panel's Comment error), Admin Default Checklists (task Description), Admin Gates Approvals (Gate, Check List, four people pickers), Admin Cost (DEVEX drawer: Subaccount, Unit, Cost), Add Costs from Table (the "N validation error(s):" heading) | These messages were bold (600, or 700 for the heading) where the canvas label sets no `FontWeight`. The shared stylesheet draws every field message 600; the side panels render outside the page, so a rule on the page body did not reach them, and a single-class `errorClassName` loses to the shared rule. Each place now carries a three-class regular rule (`& .fui-Field .fui-Field__validationMessage`) on the container that holds it, and the heading is plain text. The contract / period drawer of Admin Cost keeps its semibold errors, as its canvas labels are Semibold. Found by an application-wide static audit (`ERROR-MESSAGE-WEIGHT-AUDIT-2026-12-01.md`); about 35 messages the canvas draws Semibold are still regular here (OPEX, Contracts, Capex months, Planning height limitation) and are not part of this change. UT-ERRWEIGHT-001..007 | **fixed** (not seen in a browser) |

## Error messages drawn Semibold where the canvas draws them Semibold (2 Dec 2026, CA-37, bug 15434, the other direction) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Contracts (11 fields), OPEX (the whole panel), Capex (the twelve month errors), Planning (height limitation), General Data (duplicate shareholder) | About 35 error messages whose canvas `*_ErrorMessage` label is `FontWeight.Semibold` were drawn regular, because the shared field error span is 400 for every caller. `CostField` has an opt-in `errorWeight="semibold"` and one `canvas.css` rule draws an opted-in error 600; each field opts in exactly where its canvas label is Semibold, so the labels that are regular in the same screens (Contracts closing dates, Capex Description / Total Costs / dates, Notes) stay regular. OPEX's two `Text` errors share a semibold class; Planning's height limitation and General Data's duplicate error have their own rule. UT-ERRWEIGHT-010..017 | **fixed** (not seen in a browser) |

## Add Costs from Table: Cost Paid By follows the sub-account and is validated as the sheet changes (2 Dec 2026, CA-38, D167) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Add Costs from Table (CAPEX / DEVEX) | **Add Row** leaves the new row selected, so a second Add Row stays under the same sub-account with its Cost Paid By (the PCF cleared the selection and sent it to the end of the sheet, under the last sub-account). UT-ADDCOST-CPB-010 | **fixed** (DIVERGENCE from the PCF; `ADD_ROW_FOLLOWS_NEW_ROW` is the way back) |
| Add Costs from Table | A contract row a **paste** brings in with a blank Cost Paid By takes the DevCo/SPV default of its sub-account from `SPVDevCo Mapping Capex Devex`, as Add Row does. A pasted DevCo or SPV is never replaced; a value that is not DevCo or SPV stays blank. UT-ADDCOST-CPB-020..022 | **fixed** (new, no canvas equivalent) |
| Add Costs from Table | A blank Cost Paid By has its own validation line per row, naming the sub-account and the contract ("Cost Paid By is missing or is not DevCo or SPV. Please select DevCo or SPV."), shown as the sheet changes and blocking Save like every validation. The canvas folded it into one generic line per sub-account. UT-ADDCOST-CPB-001, 002 | **fixed** (DIVERGENCE: new message) |
| Add Costs from Table | A **notice that never blocks Save** for a row the user added, or whose Cost Paid By the user changed against the stored contract, when it differs from the sub-account's mapping. Stored contracts the user did not touch give none (51 % of DEV's contracts differ from the mapping). UT-ADDCOST-CPB-003..006 | **fixed** (new; product owner's option (a)) |

## Add Costs from Table: a row without a Cost Description is reported as the sheet changes (3 Dec 2026, CA-39, D168) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Add Costs from Table (CAPEX / DEVEX) | A contract row with no Cost Description (an Add Row row, a pasted row, or an existing contract whose description was cleared) is reported in the validation list as `<number - name> : Cost description required.`, about 200 ms after the grid settles and again on Save, and blocks Save like every validation. The canvas and the PCF dropped such a row silently, so it was neither saved nor reported. A row with every cell empty is still a blank line. UT-ADDCOST-DESC-001..007, 010..014 | **fixed** (new, no canvas equivalent; not seen in a browser) |
| Add Costs from Table | Clearing the description of an EXISTING contract no longer makes the next Save delete that contract and its cost history (the row left the read-back and was read as "removed"); Save is refused until a description is typed or the row is deleted. Same tests | **fixed** (safety guard; DIVERGENCE from the canvas, which deleted it) |

## Add Costs from Table: a sub-account the sheet does not hold is named as such (3 Dec 2026, CA-40, D169) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Add Costs from Table (CAPEX / DEVEX) | A pasted or typed row under a sub-account the sheet does not hold (inactive, unknown, or of another category) now says `<number - name> : Sub-account not found in this category or inactive. Please remove its rows.` The canvas gave every row without a sub-account id the text "Cost entered below Account instead of Sub-Account.", which blamed the user for a cost "below Account" when the row sat under `80000_0`. An ACCOUNT number (no `_`) keeps the canvas text. UT-ADDCOST-SUBUNAVAIL-001..003, 010 | **fixed** (DIVERGENCE from the canvas message; `UNAVAILABLE_SUBACCOUNT_OWN_MESSAGE` is the way back; not seen in a browser) |

## Add Costs from Table: Ctrl+A selects the whole worksheet (3 Dec 2026, CA-41, D170) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Add Costs from Table (CAPEX / DEVEX) | Ctrl+A (Cmd+A) in the grid now selects the whole worksheet, as clicking the corner cell does. The PCF's grid library has no such shortcut, so Ctrl+A changed nothing and a table pasted next landed at the last clicked cell (up to 33 rows where 25 were pasted, 21 to 23 of them in the wrong place, account columns written into month columns). With the whole worksheet selected a paste replaces the sheet from its first row (CA-34). Not active while a cell is being edited, nor with Shift or Alt. UT-ADDCOST-SELALL-001..004; checked in real Chromium (8 scenarios, 0 differing rows) | **fixed** (new, no canvas equivalent; `SELECT_ALL_SHORTCUT` is the way back; not seen on DEV) |
| Add Costs from Table | A table copied WITH its header row (first three header cells recognised) selects the whole worksheet before it is pasted, wherever the user clicked last, or selected the row numbers from the first data row. Before, it started at that cell and moved every row (CA-41, second part). Rows without a header still go to the clicked cell. UT-ADDCOST-PASTE-040..042, UT-ADDCOST-SELALL-005, 006; real Excel and Chromium, both scenarios pass | **fixed** (new; `HEADER_LED_PASTE_SELECTS_WORKSHEET` is the way back) |

## Add Costs from Table: a row without a description does not make a sub-account "duplicated" (3 Dec 2026, CA-42, D171) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Add Costs from Table (CAPEX / DEVEX) | An Add Row row, a blank line pasted from Excel, or a cleared description no longer makes the sheet say "<sub-account> is duplicated. Please ensure it is unique." The PCF started a new row group at every row without a description and then dropped that row, so the contracts around it looked like two places of one sub-account. Only an account or sub-account row starts a group now; a sub-account that really sits at two places is still reported. UT-ADDCOST-ROWGROUP-001..004 | **fixed** (SOURCE DEFECT of the PCF; `BLANK_ROW_STARTS_NEW_GROUP` is the way back; real Excel confirmed) |

## Add Costs from Table: every row that differs from the DevCo/SPV mapping is noticed (3 Dec 2026, CA-43, D172) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Add Costs from Table (CAPEX / DEVEX) | A contract row whose Cost Paid By differs from the DevCo/SPV mapping of its sub-account now gets a notice whether it is new, changed or already stored that way, as the sheet opens and as it changes (it was only new or changed rows, CA-38). Still non-blocking: Save stays enabled. The canvas has no such check. Product owner's rule after the project "Revenue Individual Hedge Volume" showed 6 of 8 DevCo contracts under an SPV-mapped sub-account with no line. UT-ADDCOST-CPB-005, 007, 010, 011 | **fixed** (new; `COST_PAID_BY_NOTICE_ONLY_FOR_CHANGES` is the way back; not seen on DEV) |

| Add Costs from Table | The Cost Paid By / mapping lines are drawn as a WARNING (amber box, warning icon, role "status", heading "N warning(s) – these do not prevent saving"; each line reads "<sub-account> : Cost Paid By is set to DevCo instead of the standard value SPV. This may impact liquidity planning." — wording changed 3 Dec 2026 at the product owner's request), no longer in the red box of the validation errors under "notice(s)". They never disable Save; a missing Cost Description stays an error that does. UT-ADDCOST-CPB-010, 011, 012 (CA-44) | **fixed** (new, no canvas equivalent; not seen on DEV) |

## Add Costs from Table: the validation errors and the warnings each fold (3 Dec 2026, CA-45, D173) — fixed, awaiting approval

| Screen | Change | Status |
|---|---|---|
| Add Costs from Table (CAPEX / DEVEX) | The "N validation error(s):" box and the "N warning(s) (they do not block Save):" box each have a heading that folds and unfolds its own list, independently of the other (the shared `ExpandChevron`, at the right end of the heading after the text; `aria-expanded`, `aria-controls`, aria-label "Validation errors" / "Warnings", test ids `add-costs-errors-toggle` / `add-costs-warnings-toggle`). Both start open. The count stays in the folded heading, so a blocking error is never out of sight; folding changes nothing about Save. The error box is built exactly like the warning box (tinted background, accent bar, icon, text, chevron at the right end, same spacing) and keeps its own red colours; the warnings keep amber (CA-46, UT-ADDCOST-FOLD-006). A section that empties opens again when its problem returns. The canvas shows its errors through an indicator and a pop-up, with no warnings. UT-ADDCOST-FOLD-001..005 | **fixed** (new; not seen in a browser) |
| Add Costs from Table (CAPEX / DEVEX) | The blank-field errors share one format, `<sub-account>[ - <contract>] : <Field> is missing. Please <select\|enter> …`, for Cost Description, Cost Paid By, Depreciation and Apply VAT. A blank Depreciation and a blank Apply VAT each get their own line (per row, naming the contract); the canvas gave one generic "Please fill out the missing cost information." per sub-account for either. "Each cost item must be assigned a cost." is unchanged. Way back: `DEPRECIATION_VAT_OWN_MESSAGES = false`. UT-ADDCOST-META-001, 002 (CA-47, D175) | **fixed** (new, divergence from the canvas text; not seen in a browser) |
| Project Management, Milestones and General Data (cluster panel, project save) | A milestone, cluster or acquisition date that carried a time (`2026-12-10T00:00:00Z`) made Dataverse refuse the whole save of a project ("Cannot convert the literal … to the expected type 'Edm.Date'"; reported for the project "Acuried"). Every write of a date-only project column now goes through one helper (`dateColumn`: blank is null, otherwise the `yyyy-mm-dd` part), so a date read or seeded with a time can no longer fail the save. The canvas wrote the picker's date as a date, so it never sent a time. UT-MSTONE-DATECOL-001..003, UT-GDATA-040b (CA-48, D176) | **fixed** (new, no behaviour change for a plain date; not seen in a browser) |
| Cost, DEVEX CAPEX Add/Edit Cost panel | The "Recalculate Allocated Cost" button (Individual distribution) is removed. Save already rounds an Individual / Absolute month to a whole number and checks the rounded sum (0.4 + 0.4 stores nothing, "No cost is allocated."), so the stored rows are the canvas's. One control less, nothing to forget to press. UT-CAPEXR-210..214, UT-CAPEXRECALC-001..005 (CA-49, D177) | **fixed** (new, DIVERGENCE: the canvas has the button; stored result unchanged; not seen in a browser) |
| Project Management, Cluster Check List stage bar | For a project that starts at a later cluster (Acquired), Cluster 1 and 2 were faded for good, also after the move out of Draft. They are now faded only while Draft is not Completed; after the move they show the same full Completed green as Draft. Projects that start at Greenfield or Cluster 1 (Owned) are unchanged: they have no skipped step. The canvas never faded these steps. UT-CHKLST-012b, 012c (CA-50, D178) | **fixed** (new; not seen in a browser) |
| Project Management, Production, Add/Edit Production PV panel | The space between the Description caption and the Irradiation caption now equals the canvas (169 px: containers 70 + 2 + 95 + 2); it was 150 px at the QA report and 165 px after the first fix. 3 px above the two allocation radios and 17 px (was 16) above the Irradiation row. Azure bug 15418 (CA-51) | **fixed** (new; measured in Chromium against the canvas screenshot, not yet seen in the deployed app) |
| Project Management, Milestones and General Data saves | Opening Generators right after a Milestones or General Data save no longer shows the old lock banner for up to 30 s: both saves now mark the cached Generators reads stale, so the page reads the saved dates at once (the canvas reads the project on every visit). A closed Generators screen costs no extra request. Azure bug 15497. UT-GENLOCK-001..005 (CA-52, D179) | **fixed** (new; reproduced with the real hook and cache settings, not timed in QA) |
| Project Management, Generators saves | Opening Production right after a Generators save (WTG, PV, BESS ...) no longer shows the old "• Generator" lock for up to 30 s when Production was read just before: the saves now mark the cached Production project read stale (the canvas reads the project on every visit). A closed Production screen costs no extra request. Azure bug 15497. UT-PRODLOCK-001..005 (CA-54, D181) | **fixed** (new; reproduced with the real hook and cache settings, not timed in QA) |
| Edit Costs, CAPEX | The Years dropdown beside "Show All Cost" now lists the same years as the Add/Edit panel's year gallery (start to COD year + 3, a year with a payment is never hidden) instead of running to the project End Date (the canvas builds the two lists with two formulas). Azure PBI 15442. UT-CLU-031..037, UT-CAPEX-YEARS-001 (CA-55, D182) | **fixed** as a deliberate divergence (switch `DROPDOWN_YEARS_FOLLOW_PANEL`; the PBI's "COD + 5" is not in the canvas, so COD + 3 was kept; not run on DEV) |
| Project Management, all screens | A save that lifts a page lock (General Data, Milestones, Generators, Production, Check List) now marks the cached project row of EVERY screen stale, so Check List, Team, Planning, Grid Operator, Revenues, Finance, Production and Generators read the saved project when they open instead of a copy up to 30 s old (the canvas reads the project on every visit). A closed screen costs no extra request. Azure bug 15497. UT-PMCOPIES-*, UT-PRODHOOK-006 (CA-56, D183) | **fixed** (new; reproduced with the real hooks and cache settings, not timed in QA) |
| Milestones | A blank Sales Start Date, or one that is not before the Sales Completion Date, now shows "The date needs to be earlier than Sales Completion Date." under the field, as every other date field already shows its message. The canvas has no label there: the field turned invalid (a line in the Required fields tooltip, Save disabled) with nothing written under it. The text is NEW (the mirror of the Sales Completion Date text), pending the product owner's wording. Azure PBI 15566. UT-MSTONE-085..087, 912 (CA-57, D184) | **fixed** (new; divergence, switch `SALES_START_ERROR_LABEL = false` restores the canvas; proposed, not approved) |
| Add Costs from Table | The sheet's years are now the Add / Edit panel's list, the same one the Years dropdown beside Show All Cost uses: the allowed start year to `Year(Coalesce(COD, End Date, 5-Construction, Today())) + 3`, widened to every year that already holds a cost. The canvas ends the sheet at COD year + 3 (else 2050) and the grid dropped everything after it, so a contract booked later (e.g. Standard costs booked before the milestones were moved earlier) read back with no cost, blocked the whole Save with "Each cost item must be assigned a cost.", and a contract with some months past the end lost them from view. Azure bug 15568. UT-ADDYEARS-001..004, 010, 011 (CA-58, D185) | **fixed** (new; divergence, switch `SHEET_YEARS_FOLLOW_PANEL = false` restores the canvas range; proposed, not approved) |
| All screens (header) | The user badge's picture is the signed-in user's Microsoft 365 profile photo, as the canvas `User().Image` is, instead of only the Dataverse user record's `entityimage` (usually empty, so the template silhouette showed even for a user who had set a photo). A user with no Microsoft photo, or a call that cannot be made, keeps the Dataverse image and then the silhouette. Needs the Office 365 Users connector (a first-use consent for each user). UT-CU-110..114, 120..123 (CA-59, D186) | **fixed** (new; proposed, not approved, not run live on DEV; `MICROSOFT_PROFILE_PHOTO = false` is the way back) |
| General Data (map) | The map no longer glides across a long distance: a pin far outside the view (the device location arriving, or coordinates typed in another country) is followed with a jump, so only the tiles of the final view are requested. A capture of one New Project saw 322 of 529 requests go to the map host and 272 of 295 tile requests cancelled. A short move still eases. The ease is this app's own (D25); the canvas map has none. UT-GDMAP-001..007, 010..013 (CA-60, D187) | **fixed** (new; proposed, not approved, not yet re-measured on DEV; `GD_MAP_FAR_JUMP = false` is the way back) |
| Project Management (new project) | A project created in this session no longer triggers the Generators warm-up's 10 reads 3 s after it opens (eight are certain to be empty, plus the 184-row PV module catalogue). The Generators chunk still loads, and the screen reads for itself when opened. UT-GENWARM-FRESH-001, 010, 020..023, UT-GDATA-909 (CA-60, D187) | **fixed** (new; proposed, not approved; `GENERATORS_WARMUP_SKIP_NEW = false` is the way back) |
| Milestones | The Sales Completion Date error now reads "The date needs to be later than Sales Starts date." (capitalised), where the canvas label has "…later than sales starts date." Wording only; the rule that shows it is unchanged. UT-MSTONE-052, 087 (D188) | **fixed** (a deliberate wording divergence; proposed, not approved) |
| Milestones | The Project Start date error ("The Project Start date cannot be empty.") and the Feasibility Studies error ("The date needs to be later than Project Start date.") use a lower-case "date", as the other date messages do; the canvas has "Project Start Date". Every date error message on the screen now also shows its own text as a hover hint (the message is cut with an ellipsis when long); the canvas labels have none. UT-MSTONE-062 (rules.test.ts), UT-MSTONE-913, UT-DATEFIELD-006 (D189; the hint first showed for a fraction of a second because Fluent hid it while its trigger sat in the clipped message box, corrected in D189 item 5) | **fixed** (wording + hint divergence; proposed, not approved) |
| Cluster Check List | The clock alarm under a cluster card whose approval is waiting now shows the canvas hint on hover: "Pending:", the Portfolio Manager (only while that step runs) and the approvers who have not answered yet, read from the Approvals responses as the canvas does. The code app drew the clock but had never ported the canvas overlay that carries this tooltip, and the clock ignored the pointer. **Fixed**; bug 15632 / CA-61, D191 (proposed, not approved). If the answers cannot be read, every approver is listed (a marked DIVERGENCE). The same text also reaches screen readers through the card description (NEW). UT-CHKLST-093..098, 946..949, UT-CHKLST-RESP-001..005 |
| Project Overview | Simulate is no longer offered where the environment variable `vsb_EnvironmentName` is `Budgeting` (letter case and surrounding spaces ignored). It is hidden, not greyed, and the other commands are unchanged. The canvas shows Simulate to everyone (`ItemVisible: true`, the live formula), and that stays the condition in every other environment: the new rule is ANDed with it, and Simulate's enablement (a project is selected) and its launch checks (`simulateGate`) are untouched. Until the variable has been read (it loads in the background) the button is held back, so it never flashes or can be clicked in Budgeting; if the read fails it shows. UT-OV-101..105, UT-OVUI-066..069 (D192) | new (DIVERGENCE: requested by the product owner on 17 Dec 2026, not in the canvas; proposed, not approved) |
| Add Costs from Table (CAPEX / DEVEX) | A cost typed under an Account row (or under a sub-account the sheet does not hold) now shows only its own line, "Cost entered below Account instead of Sub-Account."; the canvas also showed "Please fill out the missing cost information." and "Each cost item must be assigned a cost." for the same row (and a missing description in this build). Those checks run again once the row sits under a sub-account. Save is blocked either way. Way back: ACCOUNT_ROW_ERROR_ONLY = false. Azure PBI 15445. UT-ADDCOST-ACCTONLY-001..010 (CA-53, D180) | **fixed** (new, DIVERGENCE from the canvas; not seen in a browser) |
| Generators (WTG type delete) | Deleting a WTG type no longer deletes land-lease COSTS. It removes only the land-lease allocations (links) of the type's turbines, as the current canvas does (`cmp_…ConfirmationDeleteGeneratorType.OnConfirm`: `Remove('Land Lease Allocation WTGS', …)` for every turbine of the type, no `Remove` of a cost). The code app applied the single-turbine rule to the whole type, so a cost whose every link belonged to the type (an "Allocate to all WTGs = Yes" cost included) was deleted with it: three costs lost on one delete in PROD. A cost left with no links stays, for the user to reassign. The O&M costs of the type are still removed. The type delete also no longer reads the per-cost allocation counts it no longer needs. The type-delete dialog still says "All related cost in O&M and Land Lease will be removed", verbatim as in the canvas (stale there too). **Not changed here:** the single-turbine delete (matches the canvas) and the PV type delete (still removes a cost whose links all belong to the type, a separate step). Azure bug 15646. UT-GEN-122, 122A..122C, 203, 955, 960, 969, 986 (D193) | **fixed** (aligned to the current canvas; proposed, not approved, not run on DEV) |
| Generators (WTG type delete / deactivate) | A deactivated WTG type can be deleted again when its capacity equals the project's Total Capacity. The canvas refuses with "Generator can't be deleted/deactivate" when `Total Capacity - <type capacity> = 0`, but the Total counts only ACTIVE types, so a deactivated type (A active 35 MW, B deactivated 35 MW, Total 35) was refused although it was never inside the Total. The test is skipped for an inactive WTG type; deleting or deactivating the only active type is still refused. Switch `CAPACITY_GUARD_SKIPS_INACTIVE_WTG` with the canvas twin `capacityGuardReasonCanvasParity`. **Not changed:** PV, BESS, hydrogen and substation (their roll-ups add every row), an active type waiting for approval, the zero-capacity case. Azure bug 15647. UT-GEN-062A..062E (D194) | **fixed** (proposed, not approved, not run on DEV) |

## Round: a half hidden by a binary representation error rounds up, as the canvas (25 Nov 2026) — reproduced

| Screen | Change | Status |
|---|---|---|
| Every screen that reproduces a canvas `Round` (shared `pfxRound`, 42 call sites: Production, Revenues, Finance, General Data, Generators, Milestones, yield statistics, dates) | The Add Production WTG negative-price curve showed 10.5 for 2027 where the canvas shows 10.6 (user screenshot pair, 25 Nov 2026). The standard assumption is stored as 0.1055; `0.1055 * 100` is 10.549999999999999 as a double, and the code's `Round` twin rounded that scaled value with `Math.round` to 10.5, while the canvas runtime snaps to 15 significant digits first and rounds the half away from zero to 10.6. `pfxRound` now snaps the scaled value to 15 significant digits before rounding, so every reproduced `Round` agrees with the canvas on such halves; a value genuinely below the half is unchanged. UT-DOM-013a, UT-PROD-122 | **reproduced** |

## Bottleneck identification and first optimisation batch (26-27 Nov 2026) — fixed / proposed (not approved, not run on DEV)

Source: `ProjectDocs/bottleneck-identification/` (docs 01-33). Scope: the approved first batch (waves 0-2) of the Stage 2 plan. Every behaviour-affecting change is behind a named switch (default ON except `INTENT_PREFETCH_DATA`). Nothing here changes a canvas behaviour, a write path, a validation or a business rule. All gains are measured in bytes, requests or waves (tests and builds), not in seconds, and not in a browser or on DEV.

| Screen | Change | Status |
|---|---|---|
| Cross-cutting (first visit of Planning, Grid Operator, Revenues, Milestones, General Data, Finance and the landing page) | Helpers are imported from `domain/` and from small modules instead of through the Generators barrel, the General Data module and `costBook` (BND-03, BND-04, BND-06, BND-07; tasks T-E01, T-E02). A first visit downloads 16 to 61 KiB gzip less (Milestones 128 to 67, General Data 118 to 77, Revenues 141 to 103, Finance 108 to 86, Planning 94 to 74, Grid Operator 52 to 32, landing 56 to 40, measured in builds with `bundle:report`). No behaviour change. | fixed (performance; measured in builds, not in a browser; per-screen sizes measured on this change alone) |
| Cross-cutting (build gate) | `src/test/importGraph.test.ts` (7 tests, 32-edge allowlist) fails when a new import from `data/` into `features/` appears, so the savings above cannot silently return (BND-18, T-E03). Proven by six temporary edges. | fixed (new gate) |
| Cross-cutting (first paint) | A static loading splash in `index.html` shows while the start-up code loads (BND-09, T-C08). Markup and CSS only; React replaces it on its first commit. | new (not yet seen in a browser) |
| Cost screens (CAPEX/DEVEX, Contracts, OPEX, Land Lease, Add Cost from Table) | On a deep link, reload, new tab or Edit Costs the first Cost reads start with the session project instead of two waves later (SCC-01 = NET-01, T-C01). Same reads, same keys, same data; the first Cost read moves from wave 2 to wave 0 and the Summary's last read from wave 3 to 1 (wave recorder over the real data modules). Reads the canvas re-reads on every visit (Contracts rows, payment targets, DevCo links, OPEX book, device types) are deliberately not prefetched (canvas `OnVisible` parity). Switch `BOOT_PREFETCH_COST_READS`. | fixed (performance; no visible behaviour change; seconds not measured) |
| Production, Revenues, Finance | Production and Revenues start their first reads one wave earlier on a deep link, reload or new tab; Finance prefetches only its reference reads, because its project, inputs, repayments and step-ups re-read on every mount (SPB-02, T-C02). Switch `BOOT_PREFETCH_PM_EXTRA_SCREENS`. | fixed (performance; no visible behaviour change) |
| Administration screens, left navigation | An admin deep link starts its chunk beside the session read, and hovering or focusing a rail entry starts that screen's chunk (BND-17, T-C03). Switches `BOOT_PREFETCH_ADMIN_CHUNK`, `INTENT_PREFETCH_CHUNKS` (ON). A static download, no Dataverse traffic. | fixed (performance) |
| Project Management screens (left navigation) | Hover/focus prefetch of a screen's first READS, bounded (150 ms dwell, 4 screens in flight, one start per project and screen per 30 s, never while hidden) and traced with a `[VSB] ACTION prefetch` line (SPA-09, T-C03). Implemented but OFF (`INTENT_PREFETCH_DATA`): it adds Dataverse traffic. | proposed (not approved) |
| Cost, Production, Revenues, Finance (build gate) | Key-equality tests mount the real screen hooks on a prefetch-filled client, so a prefetch whose key drifts from the screen's fails a test instead of silently wasting a request (UT-BOOT-COST-*, UT-BOOT-SCREENS-200..206). | fixed (new gate) |
| Cost (CAPEX/DEVEX tabs, Summary, Contracts, Land Lease, OPEX catalogue, Add Cost), Admin Gates | The 18 id-chunk reads (`Promise.all` over `chunk(ids)`) share one bounded 16-wide lane (NET-04 = SCC-10 = NET-12, T-C05). A category with hundreds of contracts started every chunk at once (up to 52 in flight with the payments and comments reads together); now the peak is 16 and larger reads queue. Same rows, same order, same errors. Waves are unchanged up to 16 chunks (640 contracts: 3 waves, 20 requests as before); at 17 chunks (680 contracts) one chunk waits, 3 waves become 4. Not a canvas behaviour. Switch `READ_LANE`. | fixed (proposed for approval as a performance change; the width 16 is unproven against real throttling, probe P-4) |
| Reference lists (countries, banks, KfW tranches, financing categories, currencies, project states, assumptions) | Lists declared fresh for 30 minutes were still dropped from memory 5 minutes after their screen closed, so a return visit re-read them. They now keep `gcTime = staleTime` (NET-08, T-C04). The staleness rule is unchanged; the global 30 s default, refetch on visibility and `gcTime` are untouched (DEC-F / DEC-3). Cost modules and typed-search keys are excluded on purpose (D51 patching of an unmounted book). Switch `REFERENCE_GC`. | fixed (performance) |
| Administration, CAPEX Accounts | The advisory per-sub-account has-contracts checks no longer re-run every time the tab regains focus (SAD-06 part, T-C04). Delete still re-checks on the server; a contract booked by a colleague after the check shows after the next mount past 30 s. Switch `ADMIN_HAS_CONTRACTS_NO_FOCUS`. | fixed (owner may want to confirm the consequence) |
| Administration, Project Gates | A failed load was traced inside render, so every re-render added a trace entry, a `[VSB] ERROR` line and an Application Insights event (10 renders gave 10 entries). It is traced once per distinct error (RND-09, T-D04); the line and the visible text are unchanged. Switch `GATES_TRACE_ONCE`. | fixed |
| Administration, Check List Settings | The environment-wide locks read and the clusters read no longer wait for the tab list although neither depends on it (SAD-02, T-E05). With no tabs configured one extra unused read now runs. Switch `DEFAULT_CHECKLISTS_REFS_PARALLEL`. | fixed |
| Administration, CAPEX Accounts | Closing or reloading the tab during the background forecast-cost clean-up after a deactivation stopped it half-way with no way to resume. The browser now asks before leaving while it runs, through the shared reference-counted prompt; one `[VSB] ACTION` line summarises the clean-up (SAD-05, T-B07). No resume action exists yet. Improvement over the canvas and the earlier build. Switch `CLEANUP_UNLOAD_GUARD`. | fixed |
| Cost, CAPEX/DEVEX | The red comment dots of the grid vanished for a moment after a contract was added or deleted (the comments query is keyed by the whole contract-id list). The grid keeps the previous threads until the new read lands; the dots stay filtered through the book's own payments. The comments panel does not opt in. Switch `CAPEX_KEEP_COMMENT_DOTS` (SCC-16, T-E06). | fixed (not verified in a browser) |
| Cluster Checklist (test harness) | The visit bench measured the session project as the Cost app's 4-request load; on a PM route it is the 1-request row load. The probe is corrected (shipped Move to next cluster: 34 requests, not 37, rounds unchanged at 11) and the bench gained Request Approval (formal and Only Notifications) and Cancel Approval Request, with stubbed flows and pinned counts (T-A08). | fixed (measurement; no production behaviour change) |
| Cross-cutting (start-up bundle) | The start-up closure grew from 302.0 to 303.9 KiB gzip (+1.9, 0.6 %; 8 to 12 files) because the boot prefetch needs the data and query modules at start; the planned criterion was no growth. Shipped as a recorded exception on the user's merge instruction of 27 Nov 2026; the owner has not confirmed it separately. QA found a cheap partial offset (about -0.5 KiB: drop the lane from `currentUser.ts` and the preset import from `countries.ts`). | exception (revisit) |
