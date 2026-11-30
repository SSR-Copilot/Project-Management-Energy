# 11. Test strategy and evidence

Written 30 Nov 2026 for the QA lead and the developers taking over `ProjectCosts-CodeApp/`.
Every count below was read from the repo or from the decision log on that date. Where a figure
could not be checked it says "not verified".

Related reading: `ProjectDocs/instructions/TESTING-AND-HARNESS.md` (how to run things),
`E2E-PARITY-PROMPT.md` (the parity prompt), `FUNCTIONAL-TEST-CASES.md` (the workbook method),
`CONVENTIONS.md` (rules 13, 16, 23 and the DEV checklist).

---

## 1. Test layers

There is no mock mode. Anything that needs data runs against the real `VSBCloud_Dev`
environment. The canvas apps are the source of truth for expected behaviour, so a test never takes
its expected result from the code app's own source.

| Layer | What it proves | What it does NOT prove | Command | Typical time | Prerequisites |
|---|---|---|---|---|---|
| **Unit and component tests** (Vitest 5, `threads` pool, 30 s test timeout). Node by default; a component test opts into jsdom with `// @vitest-environment jsdom` on the first line. Ids are `UT-<AREA>-NNN`, one per `it()`, never renumbered. 492 test files in `src/` plus 11 in `e2e/harness/` | Business rules in `rules.ts`, write plans, OData filters, labels, hooks and component behaviour hold, with the SDK faked | That Dataverse, flows, plug-ins or security roles behave the same. Nothing here calls the real server | `npm test` (or `npx vitest run <file>`) | Part of `verify`; run time of one full pass not verified (not recorded in the log) | `npm ci`. No browser, no sign-in |
| **Typecheck** | Types are consistent (`tsc --noEmit -p tsconfig.app.json`) | Runtime behaviour | `npm run typecheck` | Not verified | `npm ci` |
| **Lint** (oxlint on `src/`) | No lint errors. Warnings do not fail the gate, but add no new ones | Style beyond the rules | `npm run lint` | Not verified | `npm ci` |
| **Data-source gate** `check:power` | Every table, action and flow in `power.config.json` is registered under `.power/` (96 registered, 0 problems on 30 Nov) | That the data source is reachable | `npm run check:power` | Seconds | `.power/schemas` present (tracked in git) |
| **Control-label gate G-LABELS** (`scripts/check-control-labels.mjs`; also `src/test/controlLabels.test.ts`, UT-LABELS) | Every interactive control has an explicit `aria-label` and `data-testid`; no literal test id is used twice in one file | That the label text is right. That is the next gate | `npm run check:labels` (list plus warnings); `verify` runs the strict form | Seconds | None |
| **Canvas-identity gate G-CANVASID** (`scripts/check-canvas-identities.mjs`; `src/test/canvasIdentities.test.ts`, UT-CANVASID) | Each canvas-named `data-testid` is a real control on that feature's own canvas screen, of the same type, and the `aria-label` equals the canvas `AccessibleLabel`. 22 feature folders plus `components/` and `report-problem` are mapped in `MODULES` | Anything newer than canvas solution 1.21.709 (the copy on disk). A new feature folder needs a `MODULES` entry | `npm run check:canvas` | Seconds | `ProjectDocs/_extracted/msapp/` next to the code repo |
| **Canvas drift check** (`scripts/check-canvas-drift.mjs`, UT-CANVASDRIFT-001..005) | Compares the on-disk canvas source with a freshly downloaded live canvas app: controls added or removed, changed `AccessibleLabel` (exit 1). `--strict` also fails on control version and live-formula changes | It is not part of `verify`. With no folder it prints SKIPPED and exits 0, which is a skip, not a pass | `npm run check:canvas:drift -- <dir>` | Seconds | `pac canvas download`, unpacked into a folder you pass. No default folder is read |
| **Request-site gate G-REQ** (`src/test/requestSites.test.ts`, UT-GREQ-*) | The number of direct request sites (a generated service or SDK client call that bypasses the shared retry core in `data/requestPolicy.ts`) never grows per file | That the shared helpers are correct. Raising the baseline needs a review reason | Runs inside `npm test` | Seconds | None |
| **Console-source gate UT-CONGATE-030** (`src/platform/consoleGate.sources.test.ts`) | Nothing in `src/` calls `console.*` directly, so in Production (`vsb_EnvironmentName` = `Prod`) nothing can reach the console (D164) | That a real Production build is silent. That needs a live check | Runs inside `npm test` | Seconds | None |
| **Other static gates inside the suite** | UT-EXPAND (no plain Fluent chevron on a fold control), test-id uniqueness, import graph, hints, locale numbers | | Inside `npm test` | | |
| **Unused-code hygiene (knip)** | No new unused files or dependencies. Baseline 41 unused files plus 2 old unlisted dependencies (30 Nov 2026) | Behaviour | `$env:PARITY_SCREEN = "land-lease"; npx -y knip@5` (without the variable knip stops on `playwright.config.ts`) | Not verified | Network for `npx` |
| **Duplicate-file check** | No file in `src/` is byte-identical to another, except three waived generated `*MultipleModel.ts` stubs and three canvas-drift fixtures | | Manual (see DEV checklist, `CONVENTIONS.md`) | | |
| **Build** | `tsc -b && vite build` succeeds. The dist output is what is pushed | That the app works in the Power Apps host | `npm run build` | Not verified | `npm ci` |
| **Playwright parity harness** (Canvas app vs code app) | Visible text, states, gates, validation messages, flows and written rows are the same in both apps for the screens that have a manifest | Screens without a manifest. Different roles (one saved account). Fabric SQL. Anything the canvas cannot be driven to show | `npm run parity -- --screen <slug> ...` | Full 30-37 min, compare 13-19 min, smoke a few minutes (measured 3-4 Nov 2026 on Land Lease) | Two saved sessions, `pa app run` or `npm run dev` plus `pac code run`, DEV test project, see section 4 |
| **Per-screen Playwright specs** (older, Land Lease, Admin Milestones, Application Settings) | The same, one screen at a time | Superseded for Land Lease by the one-hour harness | `npm run e2e:landlease:*`, `e2e:codeapp`, `e2e:canvas` | Not verified | As above |
| **Functional test-case workbook** (FT-ACC / FT-BR, Excel) | A catalogue of cases written from the canvas formulas, each tied to the unit tests that pin it, with a recorded status per run | A pass from unit tests is not a live sign-off. FT-ACC role cases are Blocked (no role accounts) | Manual, plus `npx vitest run <file>` for the pins | Per run | The template, canvas YAML, a tester |
| **QA release workbooks** (`ProjectDocs/test-cases/Release-<date>/`) | The cases for the changes in one release, each judged against the unit tests that ran in that release's full test run, with an independent review | Not a sign-off in QA or DEV. Cases "covered in part" still need a look on screen | Manual review process | | See section 5 |

The Playwright code (`e2e/`) is also type-checked (`npm run typecheck:e2e`) and its pure modules
have unit tests that run in the normal suite (`npx vitest run e2e/harness`, UT-PH*).

---

## 2. Commands cheat sheet

All run from `ProjectCosts-CodeApp/`. Every script name below was checked against `package.json`.

| Purpose | Command |
|---|---|
| Install exactly the lockfile (stop `pa app run` first) | `npm ci` |
| Dev server on port 3000 (no data alone) | `npm run dev` |
| Local run against DEV (second terminal) | `pac code run --appUrl http://localhost:3000` (or `npm run power:run`) |
| Whole unit suite | `npm test` (`vitest run`) |
| Watch mode | `npm run test:watch` |
| One file or one id | `npx vitest run <path>` / `npx vitest run <path> -t "UT-XXX-001"` |
| Typecheck | `npm run typecheck` |
| Lint | `npm run lint` |
| Data sources registered | `npm run check:power` |
| Control labels, list and warnings | `npm run check:labels` |
| Canvas identities, per-module report | `npm run check:canvas` |
| Canvas drift against a live download | `npm run check:canvas:drift -- <dir>` (`--strict` for formulas) |
| Build | `npm run build` |
| **Release gate** | `npm run verify` |
| Bundle size report | `npm run bundle:report` |
| Generators orphan report (guarded clean-up tool) | `npm run orphans:generators` |
| Save the Code app session | `npm run e2e:auth:codeapp` |
| Save the Canvas session | `npm run e2e:auth:canvas` |
| Parity, full run, both apps | `npm run parity -- --screen land-lease --tier full --mode full` |
| Parity, code app only against the cached canvas reference | `npm run parity:compare -- --screen <slug>` |
| Parity, quick smoke | `npm run parity:smoke -- --screen <slug>` |
| Draft a manifest from a canvas YAML | `npm run parity:gen` |
| Mutation proof of the harness | `npm run parity:mutate` |
| Delete leftover `PW-` rows | `npm run parity:sweep` (see section 4) |
| Type-check the e2e code | `npm run typecheck:e2e` |
| Harness unit tests | `npx vitest run e2e/harness` |
| Older Land Lease steps | `e2e:landlease:explore`, `:canvas`, `:code`, `:smoke`, `:validation`, `:write`, `:gates`, `:flows`, `:standard`, `:report` |
| Other older specs | `e2e:codeapp`, `e2e:canvas`, `e2e:report` |
| Knip (needs the variable) | `$env:PARITY_SCREEN = "land-lease"; npx -y knip@5` |
| Push to DEV | `npx -y @microsoft/power-apps-cli@1.3.0 app push --non-interactive` (not `pac code push`; D55, D83) |

There is no `npm run e2e:compare` script, although the prompt file mentions one. Use
`parity:compare`.

---

## 3. The release gate

### 3.1 What `npm run verify` runs, in order

1. `node scripts/check-power-sources.mjs` (data sources registered)
2. `npm run typecheck`
3. `npm run lint`
4. `node scripts/check-control-labels.mjs` (G-LABELS, strict)
5. `node scripts/check-canvas-identities.mjs` (G-CANVASID)
6. `vitest run` (the whole suite, which also holds G-REQ, UT-CONGATE-030, UT-EXPAND and the rest)
7. `npm run build`

It stops at the first failure. Steps 4 and 5 are also inside step 6 as tests, so a plain
`npm test` already enforces them.

### 3.2 Latest recorded result

The newest DEV push record is `02-OPEN-DECISIONS.md`, Add-on section 12, "DEV push of `9daa343`
(D1 / HP-1)", 30 Nov 2026:

- `npm ci` exit 0; `check:power` 96 registered, 0 problems.
- `npm run verify` exit 0 **in one pass**: 501 test files (1 skipped), **8,400 tests passed**
  (21 skipped, 3 todo), build green.
- knip: 41 unused files and the same 2 old unlisted dependencies. Duplicate check: only the
  waived stubs and fixtures.
- `pac org who` and `power.config.json` both named VSBCloud_Dev. `app push --non-interactive`
  exit 0.
- The E2E parity suite was not run (not requested). The local smoke test was waived.

The push before it (section 11, `957a247`, 30 Nov 2026) did **not** get a green `verify` in one
run: 502 files, 8,398 tests passed, and UT-GRIDOP-FE-001 failed (a jsdom timing flake). The file
passed alone, and `npm run build` was run separately and passed. The record states this
plainly.

Earlier points for comparison: 8,285 tests (27 Nov, `b5d03f0`), 8,275 tests (26 Nov, `dde9e92`),
7,405 tests in 406 files (the 24 Nov QA release notes).

### 3.3 The DEV checklist (before `app push`)

Run in order from `ProjectCosts-CodeApp/`; stop at the first failure (full text in
`CONVENTIONS.md`, "Before pushing to DEV"):

1. `npm ci`
2. `npm run check:power` (96 registered, 0 problems; the count grows as sources are added)
3. `npm run verify` exits 0
4. Hygiene: knip (baseline 41 unused files) and the duplicate check
5. Local smoke test with `pac code run` against VSBCloud_Dev: open Project Overview and each
   Cost screen, add, edit, delete, reload. Do not start an approval flow without the test plan
   in `16-PM-FLOWS-IN-THE-CODE-APP.md` section 7
6. `pac auth list` and `pac org who` both show VSBCloud_Dev
7. Push, then check `git diff --ignore-cr-at-eol -- power.config.json`, restore the file, and
   repeat the smoke test on the deployed app

Before any commit or merge (AGENT-GUIDE, standing rules): the improvements log (file 13) is
current, the user is asked whether to run the E2E parity suite, and the user approves. A green
`verify` is not approval.

### 3.4 The known flake class and what to do

**What it is.** jsdom screen tests that open a Fluent dialog, drawer or a timed success bar can
miss their timing under the full parallel run. In jsdom, tabster never activates a modalizer for a
dialog that has just opened, and 250 ms later marks every open dialog and drawer `aria-hidden`.
Named cases: UT-ADGATE-910 (fixed, CA-19) and UT-GRIDOP-FE-001
(`features/pm/grid-operator/Screen.flash.test.tsx`, a success bar that goes after one second,
seen on 30 Nov 2026). A failure shows as a timeout, or as "Timeout waiting for worker to
respond", not as an assertion about the rule.

**The rule when writing tests.** Query an open Fluent dialog or drawer with `{ hidden: true }`
(as UT-ADGATE-905/906/910/914/915/916 do, and `ConfirmDialog.testIds.test.tsx`). Do not raise the
timeout further (it is already 30 s).

**When one timing test fails in a full `verify`:**

1. Read the failure. If it is a timing or worker-start failure on a jsdom test, it is the flake
   class. If it is an assertion about a rule, it is a real failure: stop.
2. Re-run that one file alone: `npx vitest run <file>`.
3. If it passes alone, run `npm run build`, because an aborted `verify` skips the build.
4. Record it plainly in the push or commit record (as section 11 did): "a full `verify` was not
   green in one run for this commit", with the file name and the two results. Better, re-run the
   whole `verify` once more on an idle machine first.
5. If it fails alone, it is a real failure.

Other environment notes: the project path is OneDrive-synced with spaces, which is why Vitest
uses the `threads` pool (`forks` never completed its worker handshake here) and pre-bundles Fluent
for jsdom tests. Do not undo those settings.

---

## 4. Parity testing (Canvas app vs code app)

### 4.1 How it works

The harness runs the same scenarios in the Canvas app and the code app, reads visible text,
states, sizes, messages and written rows, and compares them. **The Canvas app always runs first**
and is the reference; the code app is compared with it. A "matches the canvas" claim that was
never confirmed in a live Canvas run is only a YAML reading.

Design: `ProjectDocs/app-docs/e2e/PARITY-ONE-HOUR-PLAN.md`. Code: `e2e/harness/` (runner,
lanes, readers, reporter) and `e2e/screens/<slug>/manifest.ts`. Lanes (in `e2e/harness/lanes/`):
visual, ux, validation, gates, flows, platform. Phases: preflight, read lanes side by side, write
lanes, one re-run of failed tests (a test that passes only then is listed as flaky), then the
offline report. The hard limit is 60 minutes per screen.

Differences are classed new, known (a manifest KNOWN entry citing a `DIVERGENCE` or
`SOURCE DEFECT` and a D-number), stale, artefact (font metrics, icon glyphs) or not-captured.
Only a **new** difference is a finding. Known differences are listed in `e2e/lib/known.ts` and
the manifests.

### 4.2 Inputs asked every run

- The role or test account, the screens in scope, the Canvas play link (Project Management app,
  and the Cost app opened for a named project), the code app link (the
  `apps.powerapps.com/.../app/local?...` URL that `pac code run` prints, never bare
  `localhost:3000`), and the test project in VSBCloud_Dev.
- **Project ids are asked for every run and kept in environment variables only**:
  `PARITY_READ_PROJECT_ID`, `PARITY_WRITE_PROJECT_CANVAS`, `PARITY_WRITE_PROJECT_CODE` (Enter =
  the read project). They are printed masked. Never write them into a file, a workbook or a log.
  Other variables: `CANVAS_URL` / `CANVAS_PM_URL` / `CANVAS_COST_URL`, `CODEAPP_URL`,
  `PARITY_SCREEN`, `PARITY_MODE`, `PARITY_TIER`, plus per-screen card variables (for example
  `LANDLEASE_CARD`, `OPEX_CARD`).
- Do not confuse the ids: the code app and the two Canvas apps have different app ids in DEV.
  The suite tells them apart by `data-control-name` (Canvas) and `data-testid` (code app).

### 4.3 Saved sessions

`npm run e2e:auth:codeapp` and `npm run e2e:auth:canvas` open a browser; MFA is done by hand and
the session is saved under `e2e/.auth/` (git-ignored, no passwords stored). The harness has
**one account**, so it cannot compare roles.

### 4.4 The PARITY_WRITE rule

Read lanes write nothing. The write lanes (create, edit, delete, standard-contract import) run
only when `$env:PARITY_WRITE = "1"`. They create rows prefixed `PW-<runId>` on VSBCloud_Dev and
delete them afterwards, even when a test fails. DEV only, never production. Never start an
approval flow (Check List, General Data) in a run without the test plan in
`16-PM-FLOWS-IN-THE-CODE-APP.md` section 7.

**Sweep.** If a cleanup failed, `npm run parity:sweep` deletes the leftover rows. Set
`PARITY_SCREEN`, `PARITY_SWEEP_TAG=PW-<runId>...` and `PARITY_WRITE=1`. Only a `PW-` tag is
accepted, so real data cannot be selected. Start with `PARITY_SWEEP_DRY=1`, which only lists the
tags it would delete, and check them first.

### 4.5 Reference refresh and drift

- A **full** run with no Canvas failure refreshes the Canvas reference in
  `e2e/reference/<screen>/`. A **compare** run reuses it and records the code app only. Run a
  full run first after any reader change.
- The harness never touches the canvas source on disk. To catch a canvas that changed after
  solution 1.21.709, download and unpack the live app and run
  `npm run check:canvas:drift -- <dir>`. Refreshing `ProjectDocs/_extracted/` needs the lead's
  approval.
- Run one parity command at a time: each run empties `e2e/results/`.
- `npm run parity:mutate` is the mutation proof: it applies a deliberate change, runs compare
  mode and checks the harness notices (6 of 6 caught on 4 Nov 2026).

### 4.6 Screens that have a parity manifest

| Screen | Manifest | Live history |
|---|---|---|
| Land Lease | `e2e/screens/land-lease/` (plus its own code and standard lanes, `mutations.json`). Rule map `RULEMAP-land-lease.md` (97 rules); coverage `COVERAGE-MAP-land-lease.md` | Yes, 21 batch folders, 3 to 4 Nov 2026 |
| OPEX (both tabs) | `e2e/screens/opex/`. Rule map draft `RULEMAP-opex.draft.md`; coverage `COVERAGE-MAP-opex.md` | **No live run recorded.** No canvas reference exists under `e2e/reference/` for it, and the Cost test-case README (4 Nov) says the manifest has never run live. Not verified since |

Older per-screen specs (not harness manifests): Admin Milestones (pilot, 28 and 29 Oct 2026),
Application Settings visual comparison (29 Oct 2026), Cluster Checklist, Contracts, CAPEX and
Costs Canvas text references in `e2e/reference/`. Every other screen has no parity coverage.

### 4.7 The last full run and its outcome

- **Last full harness run: batch `20261104-1016`, Land Lease, 4 Nov 2026** (run 16). 37 min 10 s,
  84 tests, 0 failed, 3 flaky (passed on the re-run), 0 new differences, 0 stale, 2 known,
  58 artefacts. Verdict: pass. `e2e/runs/latest.json` still points at it.
- Runs 12 and 13 were also clean; run 15 had the real gap CA-30, fixed on 4 Nov (D80 section 3).
  Acceptance in the plan is three clean runs in a row plus the mutation proof; the log does not
  say the third clean run was recorded. Not verified.
- Land Lease report: `ProjectDocs/app-docs/E2E-PARITY-REPORT-LANDLEASE-2026-11-03.md`.
- Nothing has been run since 4 Nov 2026. The owner declined the parity question on 25 Nov
  (D165) and it was not requested for the 30 Nov pushes.

---

## 5. Manual test assets

### 5.1 The functional test-case workbook

Template: `VSBCloud-Functional-Test-Case-Template.xlsx` (workspace root, untracked). Method:
`ProjectDocs/instructions/FUNCTIONAL-TEST-CASES.md`. Never overwrite the template; write each
filled workbook as a new file.

- Six sheets: Read Me, Summary (formulas only), Test Cases (latest run only, 34 columns A-AH,
  600 rows ready), Column Guide, Execution Log (one row per case per run), Lookups.
- Ids: `FT-ACC-NNN` (one case per screen and VSB role; target 23 x 5 = 115), `FT-BR-<CODE>-NNN`
  (one business rule on one screen), and the unit-test id that pins the rule goes in "Pinned By".
- Columns of note: Acceptance Criterion (a pass or fail statement), Expectation Source (canvas
  formula, decision or defect id), Execution Mode, Status (Not Run, Pass, Fail, Blocked,
  Expected Fail, Skipped), Parity Class, Defect Raised (`CA-NN` from `01-BUGS-FOUND.md`).
- Six red-cell rules: duplicate or wrong id, suite and prefix mismatch, wrong screen code,
  empty Acceptance Criterion, FT-ACC without a role, Fail without a defect. Summary "catalogue
  health" must read 0.

**How to record a result.**
1. Run the case (manual steps from column L, or the harness / `npx vitest run <file>` for the
   pinned ids). A failing unit pin makes the FT-BR case Fail whatever the browser showed.
2. Fill Test Cases columns Y-AH (environment, build as `code <git sha> - canvas 1.21.709`,
   executed by and on, actual result, status, parity class, defect, evidence link).
3. Add one Execution Log row per case, Run ID `RUN-<date>-NN`.
4. Map harness outcomes: same and green = Pass / MATCH; new difference = Fail (raise a `CA-NN`)
   or Blocked / UNEXPECTED; known = Pass / EXPECTED; artefact = Pass / MATCH; flaky = Pass with
   a note; not runnable = Blocked or Skipped with the reason.
5. Never put project ids, row values or personal data in the workbook.

**Cost module workbooks** (`ProjectDocs/test-cases/Cost/`, README in the same folder): five
workbooks written 4 Nov 2026 (Contracts 108, CAPEX 188, OPEX 105, Land Lease 110, Add Costs from
Table 87; 598 cases in total, 573 of them FT-BR). All Not Run except CAPEX (run 2 on 5 Nov: 171
Pass, 0 Fail, 6 Blocked, 11 Not Run). Run 3 files exist for Contracts, OPEX and Land Lease (6 Nov
2026); their counts were not read here, not verified. The 25 FT-ACC role cases stay Blocked until
there is one test account per role.

### 5.2 QA release workbooks

Folders under `ProjectDocs/test-cases/`: `Release-2026-11-18/`, `Release-2026-11-23/` and
`Release-2026-11-24/`, each with a run workbook (`FT-RELEASE-<date>-Run-01.xlsx`: all cases and
the run log) and a consolidated workbook (`FT-CONSOLIDATED-Release-<date>.xlsx`: the passed
cases only). A cumulative file `FT-CONSOLIDATED-Passed-QA-Release-2026-11.xlsx` is in the folder
root. The 24 Nov files replace the 23 Nov snapshot, which stopped before the last seven pieces of
work.

Counts from the release notes (workbook cells were not opened):

| Release | Cases | Passed | Still to check on screen | Failed | Automated tests in that release |
|---|---|---|---|---|---|
| 18 Nov 2026 (build 1.21.791) | 534 | 506 (352 fully covered by tests, 154 in part) | 28 | 0 | not verified here |
| 24 Nov 2026 | 614 | 554 (245 fully covered, 309 in part) | 60 | 0 | 406 files, 7,405 tests |

How a case passes in these runs: every automated test it points at ran and passed in the full
suite, and an independent reviewer read each test against the case. Cases whose tests did not
really check the rule were moved to "needs a check on a screen". **A pass here comes from
automated tests with test data. It is not a sign-off in QA or DEV.** The 24 Nov release notes
list the screens still to look at: the General Data map controls, the Contract Type panel layout,
Add Costs from Table inactive-contract matching, and Cluster Checklist and Generators items that
are timing or layout only.

The 24 Nov release is on DEV; it is not recorded as deployed to QA.

### 5.3 Who does what

| Task | Owner |
|---|---|
| Unit tests, gates, `verify`, DEV checklist, test ids and labels | Developer making the change |
| Improvements log (file 13), decision entries, bug ids in `01-BUGS-FOUND.md` | Developer |
| Asking about the E2E parity run before every commit | Whoever commits (a person or Claude Code) |
| Approval to commit, merge or push; product decisions on divergences | Product owner |
| Parity runs (sessions, project ids, write rule) | Developer or QA with a signed-in browser and DEV access |
| Writing and running FT cases, recording Y-AH, raising defects | QA lead and testers |
| Manual DEV smoke test (waived at every push since 24 Nov) | Product owner or QA, per the checks listed in the push record |
| Test plans needing a person on DEV: `13-ADDCOST-BULK-SAVE-TEST-PLAN.md` (Part B), `GENERATORS-BULK-DEV-TEST-PLAN.md`, `GENERATORS-DELETE-DEV-TEST-PLAN.md` (Parts B0 and B) | QA, on the DEV test project, after Part A (automated) is green |

The two Generators plans were drafted on 16 Nov 2026 and say "not run against DEV". Their later
outcome is not recorded in the files I read; not verified.

---

## 6. Coverage map by screen

The 23 canvas screens (18 Project Management including the six Application Settings screens, and
5 Project Costs). Folders were checked with a directory listing; test prefixes were counted from
the `UT-` ids in each folder's test files on 30 Nov 2026 (largest first, not exhaustive). Other
tests for a screen can live in `src/data/`, `src/domain/` and `src/components/`. The
parity column is the manifest in `e2e/screens/`; "specs" means an older per-screen spec only.

| # | Canvas screen | Code folder (`src/features/`) | Main test prefixes | Parity |
|---|---|---|---|---|
| 1 | Admin CAPEX Accounts | `admin/admin-capex-accounts` | UT-ADCAPEX | specs (App Settings) |
| 2 | Admin Cost | `admin/admin-cost` | UT-ADCOST | specs |
| 3 | Admin Contract | `admin/admin-contract` | UT-ADCONTR | specs |
| 4 | Admin Project Gates Approvals | `admin/admin-gates-approvals` | UT-ADGATE | specs |
| 5 | Admin Milestones | `admin/admin-milestones` | UT-ADMILE | specs (pilot, rule map exists) |
| 6 | Admin Project Default Checklists | `admin/admin-default-checklists` | UT-ADCHK | specs |
| 7 | App Loading Screen | not ported: `app/SessionContext.tsx` and the `Landing` route | tests under `src/app/` | none |
| 8 | Project Main (Project Overview) | `pm/project-main` | UT-OV, UT-OVUI, UT-OVFIX (pagination: UT-PROJPAGE, UT-PAGE) | none |
| 9 | Project General Data | `pm/general-data` | UT-GDATA, UT-GDDVOPT | none |
| 10 | Project General Milestones | `pm/milestones` | UT-MSTONE | none |
| 11 | Project General Team | `pm/team` | UT-TEAM | none |
| 12 | Project General CheckList | `pm/checklist` | UT-CHKLST, UT-CHKPERF, UT-CHKHOOK | none |
| 13 | Project Planning | `pm/planning` | UT-PLAN, UT-PLANSEED | none |
| 14 | Project Generators | `pm/generators` | UT-GEN, UT-GENPERF, UT-GENLAT | none |
| 15 | Project Production | `pm/production` | UT-PROD, UT-PRODBASE | none |
| 16 | Project Revenues | `pm/revenues` | UT-REV, UT-REVPERF | none |
| 17 | Project Finance | `pm/finance` | UT-FIN, UT-FINPERF | none |
| 18 | Grid Operator | `pm/grid-operator` | UT-GRIDOP | none |
| 19 | Contracts | `cost/contracts` | UT-CONTR, UT-CON, UT-CONTRACTS | none |
| 20 | Capex Costs | `cost/capex-costs` (with `cost/costing`) | UT-CAPEXR, UT-CMT, UT-CAPEX, UT-CLU, UT-STD, UT-GRID | none |
| 21 | Opex Costs | `cost/opex-costs` (screen file only); logic in `cost/periods` (`OpexScreen`, `opexRules`) | UT-OPEX, UT-OPEXUI | manifest, never run live |
| 22 | Land Lease Costs | `cost/land-lease` (screen file only); logic in `cost/periods` | UT-LAND, UT-LEASE, UT-LLUI | manifest, 21 batch folders |
| 23 | Add Costs from Table | `cost/add-costs-from-table` (with `cost/costing`) | UT-ADDCOST, UT-ACSAVE, UT-ACBG, UT-ACPERF, UT-ACSHEET | none |

Not in the 23: the shared `report-problem` panel (`features/shared/report-problem`; mapped for
identity checks only) and the unused canvas scaffolding screens. The six admin screens are
connected under D36 (22 Oct 2026). `05-SCREEN-TRACKER.md` is historical (September 2026), so
status per screen comes from `gap-analysis/README.md` and the code, not from the tracker.

Cross-cutting test areas: data layer in `src/data/` (bulk writes UT-BULK, UT-ACBULK, request
policy, retry, plan engine), platform in `src/platform/` (errors, request log UT-REQLOG, console
gate), and `src/test/` (gates and fixtures).

---

## 7. Evidence index

| Evidence | Where | In git? |
|---|---|---|
| Unit and gate results | The terminal output of `npm run verify`. **No result file is kept.** The recorded numbers are in the DEV push records, `02-OPEN-DECISIONS.md` (grep "DEV push of") | The records, yes |
| Decision and defect records | `ProjectDocs/app-docs/02-OPEN-DECISIONS.md`, `01-BUGS-FOUND.md` (`CA-NN`), `13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md` | Yes |
| Parity run output (summary, facts, traces, timings per batch) | `ProjectCosts-CodeApp/e2e/runs/<batch>/<screen>/summary.md` and `index.md`; `e2e/runs/latest.json` | **No, git-ignored** (`e2e/runs/`). 21 batch folders on this machine only, dated 3-4 Nov 2026, plus a few `integ-list` listings |
| Playwright working output | `e2e/results/`, `e2e/report/`, `e2e/parity-out/`, saved sessions `e2e/.auth/` | **No, git-ignored**. `e2e/results/` is emptied by every run |
| Canvas reference captures (texts, states, rule inputs) | `e2e/reference/` (per screen: `land-lease/` plus older `*.canvas.texts.json` files) | Tracked |
| Parity reports | `ProjectDocs/app-docs/E2E-PARITY-REPORT-2026-10-28.md` (Admin Milestones pilot, code app only, no live Canvas run), `-2026-10-29.md` (Admin Milestones, Canvas first), `-APPSETTINGS-2026-10-29.md`, `-LANDLEASE-2026-11-03.md` | Yes |
| Rule maps and coverage maps | `ProjectDocs/app-docs/e2e/` (`RULEMAP-admin-milestones`, `RULEMAP-land-lease` and drafts, `RULEMAP-opex.draft`, `COVERAGE-MAP-land-lease`, `COVERAGE-MAP-opex`, `PARITY-ONE-HOUR-PLAN`) | Yes |
| Functional workbooks | `ProjectDocs/test-cases/Cost/` and `ProjectDocs/test-cases/Release-2026-11-18`, `-23`, `-24` | The 24 Nov folder and the 24 Nov release notes are currently untracked (git status, 30 Nov); commit them if they are to be kept |
| Release notes | `ProjectDocs/release-notes/RELEASE-NOTES-QA-2026-11.md` (6 Nov), `-2026-11-18.md`, `-2026-11-24.md` (each also as `.docx`) | 24 Nov files untracked, as above |
| Manual test plans | `13-ADDCOST-BULK-SAVE-TEST-PLAN.md`, `GENERATORS-BULK-DEV-TEST-PLAN.md`, `GENERATORS-DELETE-DEV-TEST-PLAN.md` | Yes |
| Console trace of a real run | The browser console `[VSB]` lines (CONVENTIONS rule 23). A new write path is not done until its lines were seen in a real run | Not stored |

**Re-run before a release:**
1. `npm ci`, then `npm run verify` on an idle machine, in one green pass. Record the file and
   test counts.
2. `npm run check:power`, knip and the duplicate check.
3. `npm run check:canvas:drift -- <fresh download>` if the live Canvas apps may have changed.
4. The DEV smoke test of the checklist, on the deployed app, including the `[VSB]` console lines.
   In Production (`vsb_EnvironmentName` = `Prod`) check that the console stays empty.
5. The parity suite for the screens in the change, if the owner agrees: Land Lease first
   (full run, since the last one is 4 Nov and the code has changed a lot since).
6. Re-judge the FT cases whose pinned unit tests or rules changed; the 24 Nov workbook is a
   snapshot of that date.

---

## 8. Known gaps

State these plainly in any sign-off.

1. **Parity has not been run for any recent change.** The last harness run was Land Lease on
   4 Nov 2026. The owner declined the parity question on 25 Nov (D165). The 30 Nov pushes record
   "not requested". The D165 request-saving programme, the D162 frontend programme, the 24 Nov
   Application Settings restyle and the 30 Nov fixes have no parity run behind them.
2. **Only two screens have a parity manifest**, and OPEX has never run live. The other 21 have
   unit tests and the FT workbooks only. The Application Settings screens had a one-off visual
   comparison on 29 Oct 2026 that ended with open items (for example Check List Settings with a
   re-run pending).
3. **No G-WALK.** There is no scripted real-browser walk through every screen. A defect class
   that only shows against a real browser (an unreachable create path) is unguarded outside the
   two parity screens. A label-text gate against canvas strings exists only as G-CANVASID (labels
   and ids), not for all visible strings.
4. **Role-based access cases have not been run.** FT-ACC (one per screen per VSB role) needs one
   test account per role and the harness has one saved session, so these cases are Blocked. Access
   behaviour rests on D1: the server decides, and a refusal is shown as an error. Whether
   Dataverse itself refuses an unauthorised write per role is untested from the repo (no G-SEC).
5. **The local smoke test was waived at every DEV push since 22 Oct 2026** (the agent has no
   signed-in browser). The owner's walk on DEV is listed in each push record; the record does not
   say the walk was done. Not verified.
6. **Request counts and latencies are estimates.** D165 and the 24 Nov speed work state that no
   runtime baseline exists on DEV; use `scripts/request-census.mjs` on a `[VSB]` capture to make
   the first one. Several D165 switches ship OFF pending DEV probes.
7. **A pass in the release workbooks comes from automated tests.** 309 of the 554 passes on the
   24 Nov workbook are "covered in part" and 60 cases need a look on screen. Nothing is signed off
   in QA or DEV by those files. The 24 Nov release is on DEV only.
8. **Fabric SQL data (Finance, BoP margin) is not covered** by parity or by a live case unless a
   run is scoped to it ("not tested (Fabric)").
9. **The approval flows (Check List, General Data) have no live run.** They send real mails,
   Teams cards and approvals; use the test plan in `16-PM-FLOWS-IN-THE-CODE-APP.md` section 7.
   The two Generators flows wait on a connection change in DEV. Generators bulk and delete test
   plans (D115, D116) were drafted 16 Nov as "not run against DEV"; the later result is not
   recorded in the files read.
10. **The latest `verify` before the last push needed a split run** (section 11 of the push
    records, UT-GRIDOP-FE-001). The final commit `9daa343` was green in one pass, but the flake
    class stays; see 3.4.
11. **Doc drift.** `APP-README.md` still quotes old test counts, `TESTING-AND-HARNESS.md`
    narrates runs up to 27 Oct and the Land Lease state of 4 Nov, `05-SCREEN-TRACKER.md` is
    historical, and `E2E-PARITY-PROMPT.md` mentions an `e2e:compare` script that does not exist.
    Prefer a fresh run and the push records over any figure in these files.
12. **Uncommitted test assets** at the time of writing: the 24 Nov release notes and workbooks,
    and `ProjectDocs/app-docs/delivery-docs/`, are untracked in git.

Not verified in this document: the duration of one full `verify`, the counts in the Run 3 Cost
workbooks, whether the third clean Land Lease run was recorded, and whether the owner walked the
DEV checks listed in the waived smoke-test records.
