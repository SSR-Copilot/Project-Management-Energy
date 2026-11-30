# Build, release and deployment runbook

| | |
|---|---|
| **Document** | Handover document 04 of the must-have set |
| **Basis** | The procedure used for every DEV push in the log (records 7 to 12 at the end of `ProjectDocs/app-docs/02-OPEN-DECISIONS.md`, latest `9daa343` on 30 Nov 2026), `ProjectDocs/instructions/CONVENTIONS.md` ("Before pushing to DEV", "The Azure DevOps mirror"), and `ProjectDocs/devops/AZURE-DEVOPS-DEPLOYMENT-PIPELINES.md` (12 Nov 2026) |
| **Audience** | Developers and release managers |
| **Not verified** | A run of the QA and Prod import with the **code app** component (the pipeline document describes the solution as a whole). Confirm in the first QA import that the code app arrives and starts |

---

## 1. The release path in one picture

```
 Code (GitHub RounakDev1 → master, ff-only)
        │
        ├── Azure DevOps mirror: one snapshot commit per sync → branch `develop`   (code only, not ProjectDocs)
        │
        ▼
 DEV build + push  (this runbook, section 3)       ← the code app goes to VSBCloud_Dev DIRECTLY
        │
        ▼
 Export pipeline (nightly 02:00 UTC or manual)  ─ takes the VSBCloud solution (with the code app) from DEV
        ▼
 Import-Nightly (03:00 UTC)  →  Nightly environment
        ▼
 Import (manual, approvals):  QA (1 approval)  →  Prod (2 approvals)  →  Budgeting  and  Hotfix
```

Two different things move code: **the push** puts the built app into DEV; **the pipelines** move the whole solution between environments. QA and Prod receive the code app only through the solution.

## 2. Roles and rules

| Rule | Why |
|---|---|
| Work on `RounakDev1`; merge to `master` **fast-forward only**. A merge commit only on an explicit decision | Keeps the history linear for the mirror |
| **No commit, merge or push without the owner's explicit approval** | Standing instruction (AGENT-GUIDE) |
| **No Claude Co-Authored-By trailer** on commits, merges or pull requests | Owner rule of 16 Nov 2026 |
| Before any commit or merge: `npm run verify` green, `13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md` current, the question "run the E2E parity suite?" asked | AGENT-GUIDE items 4 to 6 |
| Never push from a tree where `verify` was skipped, unless the waiver is recorded in `02-OPEN-DECISIONS.md` | CONVENTIONS |
| Credentials: the Azure DevOps token is passed only as an in-memory header, never stored in a file or git config | Security |

## 3. Build and push the code app to DEV (step by step)

Run from a **clean scratch worktree** at the commit to release, so a running `pa app run` or dev server in your normal folder is not disturbed (Vite holds `esbuild.exe` open and `npm ci` fails while it runs).

| # | Step | Command / check | Expected |
|---|---|---|---|
| 1 | Create the worktree | `git worktree add --detach <path> <commit>` (use a short path on Windows) | HEAD at the commit |
| 2 | Clean install | `npm ci` in `<path>\ProjectCosts-CodeApp` | exit 0, about 346 packages, 3 to 7 minutes |
| 3 | Data sources present | `npm run check:power` | **96 registered, 0 problems** (count grows when tables are registered) |
| 4 | Full gate | `npm run verify` | exit 0. Runs: data-source gate, typecheck, lint, control-label gate, canvas-identity gate, all tests, build. Last result: 501 files, 8,400 tests, build OK. 8 to 18 minutes |
| 5 | Hygiene | `npx -y knip@5` with `$env:PARITY_SCREEN = "land-lease"` | 41 unused files (the recorded baseline; was 40 before the D165 census stub), 2 unlisted dependencies (`vitest-environment-jsdom`, `use-context-selector`). No new unused file other than a reviewed one |
| 6 | Duplicate files | Compare git blob ids of `src/**` (`git ls-tree -r <commit> ProjectCosts-CodeApp/src`) | Only the three `*MultipleModel.ts` stubs and the three identical `cmp_Demo.pa.yaml` canvas-drift fixtures |
| 7 | Right environment | `pac auth list` (the `*` profile) and `pac org who`; `power.config.json` `environmentId` | all show VSBCloud_Dev, `be41add6-6f60-ebb0-9c73-2480d6bc615d` |
| 8 | Smoke test | **Waived at every push so far** because it needs a signed-in browser. Moves to the owner on the deployed app (section 5) | record the waiver in the log |
| 9 | Push | `npx -y @microsoft/power-apps-cli@1.3.0 app push --non-interactive` | "App pushed successfully", exit 0. The CLI rewrites `power.config.json` line endings only: check with `git diff --ignore-cr-at-eol -- power.config.json`, then `git checkout -- power.config.json` |
| 10 | Confirm | `pac org fetch` on the `canvasapp` row (app id `807a2fba-665c-40f3-b158-ffe822aa7da4`), attribute `lastpublishtime` | The time just now (shown in the machine's local time) |
| 11 | Clean up | `git worktree remove --force <path>` | |
| 12 | Record | Add a "DEV push of `<commit>`" section to `02-OPEN-DECISIONS.md` with the numbers above and the waiver | |

`pac code push` also works, but Microsoft advises the npm CLI (`pa`) when the app has connector sources with connection references (the Fabric SQL tables and the cloud flows): it keeps the app record, name and id (D55, D83). Do not pass `--solution-id`: the app is already a VSBCloud component.

### 3.1 Known issues during the steps
| Symptom | Cause and fix |
|---|---|
| `npm ci` fails half-way with a locked file | A dev server, `pa app run` or Vite is running in that folder. Stop it (ask the owner; do not end their processes) |
| One jsdom test times out in the full run (for example `UT-GRIDOP-FE-001`) | A known timing flake under parallel load. Re-run that test file alone; if it passes, run `npm run build` (the aborted `verify` skipped it) and record both in the log. If a test fails twice, treat it as a real failure |
| `check:power` reports a missing table after `add-data-source` | The legacy `pac code add-data-source` regenerates `dataSourcesInfo.ts` from scratch. Diff it and restore the dropped entries (CONVENTIONS rule 9) |
| HTTP 501 from a bulk action | The `environment_<id>` entry in `power.config.json` was removed. Restore it |
| `Expand-Archive` fails on a solution zip | Windows path length. Unzip with Python `zipfile` into a short path (for example `C:\vsbsol\…`) |

## 4. Merge and mirror

### 4.1 GitHub (`SSR-Copilot/Project-Management-Energy`)
1. Commit on `RounakDev1` (stage specific files, never `git add -A`: the working tree holds other documents and skills). Use a message file (`git commit -F`), because PowerShell splits a multi-line `-m`.
2. `git fetch origin`; confirm `origin/master` is an ancestor of `RounakDev1`.
3. Fast-forward local `master` without switching: `git fetch . RounakDev1:master`.
4. `git push origin RounakDev1` and `git push origin master`. Confirm with `git fetch origin` that the four refs match.
5. To bring `master` into `RounakDev1` (another contributor pushed): `git fetch origin`, then `git merge --ff-only origin/master`, then `git push origin RounakDev1`.

### 4.2 Azure DevOps mirror (`vsbazure / vsbcloud`, repository "VSB Cloud Code App", branch `develop`)
`develop` is **not a shared history**. Each sync is **one snapshot commit** whose tree is `master:ProjectCosts-CodeApp` at the repository root, plus Azure's own `README.md`. `ProjectDocs/` is not mirrored. Procedure (plumbing, never copy files):
1. `git fetch azure` with the token (see below). Note the tip `azure/develop`.
2. Build the tree in a temporary index: `GIT_INDEX_FILE=<temp>`, `git read-tree master:ProjectCosts-CodeApp`, add Azure's `README.md` blob with `git update-index --add --cacheinfo`, `git write-tree`.
3. `git commit-tree <tree> -p <azure/develop> -F <message file>`. The message names the source ("Source: ProjectCosts-CodeApp/ from GitHub master at `<sha>` …") and the decisions the snapshot brings. No trailer.
4. **Three checks before pushing:** `git diff --name-only master:ProjectCosts-CodeApp <commit>` prints only `README.md`; the `README.md` blob equals Azure's; the parent is the current `azure/develop`.
5. `git update-ref refs/heads/azure-develop <commit>`; `git -c "http.extraheader=Authorization: Basic <base64(:PAT)>" push azure azure-develop:develop` (a fast-forward, no force); `git fetch azure` to confirm; delete the temporary branch.
Token handling: pass it only in the `extraheader`; do not store it anywhere. Git Credential Manager does not hold it in the automation. **Rotate the token**: it has been pasted into chats.

### 4.3 The solution pipelines (QA and Prod)
Summary; the full description is in `ProjectDocs/devops/AZURE-DEVOPS-DEPLOYMENT-PIPELINES.md`.

| Pipeline | When | What |
|---|---|---|
| **Export** (id 9) | Daily 02:00 UTC or manual | Sets the version `1.21.<n>` on the DEV solution, publishes customisations, exports unmanaged and managed, runs the Solution Checker (fails on a critical issue), unpacks to Git, tags `v<version>`, builds the artifact `VSBCloud` and lists the done work items |
| **Import-Nightly** (id 14) | Daily 03:00 UTC | Deploys the newest Export to Nightly |
| **Import** (id 31) | Manual | QA (1 approval) → Prod (2 approvals) → Budgeting and Hotfix (unmanaged). Writes the released version into the variable group `Production` |
| **Deploy-Hotfix** (id 25) | Manual | Export from the Hotfix environment → Prod → Budgeting |
| **Build-Deploy-Both-PCF-Components** (id 30) | Manual | Builds `VSBCustomComponents` and releases it through all environments |

**Before promoting to QA or Prod, in this order:**
1. The code is on DEV and has been exported (the `lastpublishtime` of the DEV app is older than the export run). Take the Export run you tested, not just the latest.
2. Compare `config_<environment>.json` with the variable table in document 03.
3. Bump nothing by hand: the version is set by the Export (`Major`/`Minor` in the variable group `Versioning`).
4. Ask the owner for the approvals; for Prod two are needed.
5. After the import: check the header version (`vsb_AppVersion`), the environment name, the connection references, and the flows that must be on (document 06).
6. Run the smoke checklist (section 5).

## 5. Smoke checklist for a deployed build (owner or QA)

| Area | Check |
|---|---|
| Start | The app opens without a console error (not in Prod: nothing prints there, by design). The header shows the right environment and version |
| Project Overview | List, search with a space, paging: page count and Total Rows as the canvas |
| Each Cost screen | CAPEX/DEVEX, Contracts, OPEX, Land Lease, Add Costs: add, edit, delete one record, reload and confirm the change persisted |
| Add Cost from Table | Save a large sheet; delete a contract and reopen within a few seconds (deferred delete window) |
| PM screens | The ten screens open; save once on Production, Revenues, Finance, Generators; Check List "Move to next cluster" on a test project |
| Admin | The six Application Settings screens, with an administrator and with a non-administrator (the entry must not show) |
| Flows | Only with the test plan of `16-PM-FLOWS-IN-THE-CODE-APP.md` §7, named recipients: real mail and approvals go out |
| Prod only | Open the browser console: nothing printed. `vsb_EnvironmentName` is `Prod` |

## 6. Rollback

| Layer | How |
|---|---|
| A bad DEV push | Push the previous commit the same way (steps 1 to 10 at the previous commit). The log lists the rollback commit per push |
| A feature | Flip its switch in code (document 07), verify, push. There is no runtime toggle |
| A solution import in QA or Prod | Re-import the previous Export artifact (stage-and-upgrade removes components deleted in the newer build; confirm data effects first). Hotfix path for an urgent fix |
| Azure `develop` | A snapshot cannot be "undone": push a new snapshot of the earlier commit |

## 7. Versioning and records

- **Solution version** `1.21.<n>`: set by the Export pipeline. DEV was 1.21.810 on 30 Nov 2026; QA 1.21.804.
- **Code version:** the git commit. The header version shows `vsb_AppVersion`, which the pipeline stamps at import (DEV pushes by `app push` do not change it).
- **Records:** every push adds a section in `02-OPEN-DECISIONS.md`; every improvement over the canvas goes into `13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md` before approval.

## 8. Open points

| # | Point |
|---|---|
| R-1 | The release of the code app through QA and Prod has not been recorded in the log: run the first import and note the result here |
| R-2 | The smoke test has been waived at every DEV push: assign an owner |
| R-3 | The E2E parity suite has not been run for the last pushes; the question is asked before each commit |
| R-4 | `ProjectDocs/` (including these documents) is not mirrored to Azure DevOps; decide where the handover documents live for the receiving team |
