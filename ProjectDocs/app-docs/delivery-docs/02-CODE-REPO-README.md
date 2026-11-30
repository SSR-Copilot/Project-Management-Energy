# VSB Cloud code app: `ProjectCosts-CodeApp`

> Handover document 02. This is the text for the **repository README**. The repository rules say new documents live in `ProjectDocs/`, so a copy at `ProjectCosts-CodeApp/README.md` needs the owner's approval before it is added.

The VSB Cloud **Project Management** and **Project Costs** canvas apps, rebuilt as one **Power Apps code app**: React 19, TypeScript, Vite, Fluent UI v9, the `@microsoft/power-apps` SDK, reading and writing Dataverse (and Fabric SQL for assumption tables). 22 screens: project list, ten project screens, six Application Settings screens, five cost screens.

The only source of truth for behaviour is the canvas YAML under `ProjectDocs/_extracted/msapp/` ("canvas parity"); every deliberate difference is a recorded decision.

## 1. Prerequisites

| Tool | Notes |
|---|---|
| Node.js and npm | A current LTS. `package.json` sets no `engines` field and the repository has no version file, so the exact version is **not recorded**: note the version used for the first handover build and add an `engines` entry |
| Power Platform CLI `pac` | A profile signed in to the target environment; check with `pac auth list` |
| Power Apps CLI `pa` | `npx @microsoft/power-apps-cli@1.3.0 …` (pinned) |
| Git, PowerShell on Windows | The scripts and notes assume Windows |
| Access | A user with VSB roles in the target environment (document 10), a Fabric SQL connection for the assumption tables |

Keep `ProjectDocs/` **next to** this folder: the canvas-identity gate and two tests read `ProjectDocs/_extracted`.

## 2. Install and run

```powershell
cd ProjectCosts-CodeApp
npm ci
npm run dev                                    # http://localhost:3000, strict port; no Power context, so NO DATA on its own
pac code run --appUrl http://localhost:3000    # :8080, in a second terminal; gives the app its Power context
```
Open the `apps.powerapps.com/.../app/local?...` URL that `pac code run` prints, **not** `localhost:3000`. There is **no mock mode**. To open a project directly add `?projectId=<guid>` to that URL. In a local run (`npm run dev`) every Application Settings entry is shown; a built app does not have that bypass.

## 3. The commands you need

| Command | What it does |
|---|---|
| `npm run verify` | **The release gate.** Data-source gate, typecheck, lint, control-label gate, canvas-identity gate, all tests, build. Run before every commit, merge and push |
| `npm test` / `npx vitest run <file>` | The unit and component tests (Vitest, threads pool; a component test opts into jsdom with `// @vitest-environment jsdom`) |
| `npm run typecheck` · `npm run lint` · `npm run build` | The individual steps |
| `npm run check:power` | Every table, action and flow in `power.config.json` has its `.power` schema (96 registered, 0 problems) |
| `npm run check:labels` · `npm run check:canvas` | Every control has `aria-label` and `data-testid`; the names match the canvas controls |
| `npm run check:canvas:drift -- <folder>` | Compare an unpacked live canvas with `_extracted` |
| `npm run parity -- --screen <slug> --tier full --mode full` | The Playwright parity run (Canvas vs code app); needs saved sessions, `PARITY_WRITE=1` only for write flows. See document 11 |
| `npm run power:run` / `npm run power:push` | Convenience wrappers; the release uses `npx -y @microsoft/power-apps-cli@1.3.0 app push --non-interactive` (document 04) |
| `npx -y knip@5` (with `PARITY_SCREEN=land-lease`) | Unused files and dependencies |

## 4. Folder map

```
ProjectCosts-CodeApp/
├─ src/
│  ├─ app/            routing, session, start-up plan, prefetch, deep links
│  ├─ components/     shared UI kit (reuse before writing a control)
│  ├─ data/           THE data layer: OData helpers, client, write plans, bulk writes, retry, flows, Fabric
│  ├─ domain/         shared pure logic (dates, price curve, numerics, roles)
│  ├─ platform/       logging, console gate, errors, privilege seam, Azure Maps token
│  ├─ appInsights/    telemetry
│  ├─ features/{admin,pm,cost,shared}/<slug>/   one folder per screen: rules.ts · hooks.ts · Screen.tsx (+ tests)
│  ├─ generated/      pac output, DO NOT EDIT
│  └─ theme/ styles/ test/
├─ .power/            pac output (schemas), tracked, DO NOT EDIT
├─ e2e/               Playwright harness and per-screen manifests
├─ scripts/           gates and tools (check-*.mjs, request-census.mjs, ...)
├─ power.config.json  app id, environment id, data sources, connection references
└─ vite.config.ts     port 3000, base "./", output dist/
```

## 5. Rules that every change must follow

Full text: `ProjectDocs/instructions/CONVENTIONS.md` and `AGENT-GUIDE.md`. The ones that break things when forgotten:

1. **`$select` on every query**; filter on the server with the helpers in `data/odata.ts`; never load a table to filter it.
2. **Every read and write goes through `unwrap`**; the SDK returns `{success:false}` instead of throwing.
3. **Every create on a project-scoped table writes `OwningBusinessUnit@odata.bind`**; a plan without it is refused.
4. **Rules are pure functions in `rules.ts`** with a test (`UT-<AREA>-NNN`); `Screen.tsx` only composes.
5. **Visible strings are transcribed from the canvas verbatim**, with the control and property cited; a divergence is marked `SOURCE DEFECT:` or `DIVERGENCE:`, gets a `…CanvasParity` twin, a test and a decision entry.
6. **Every control has `aria-label` and `data-testid`** (the canvas control name); never change existing values.
7. **Search `@/components`, `data/` and `domain/` before writing a helper.** One definition per helper.
8. **Date-only values** come from local parts (`dateOnly`), never `toISOString()`.
9. **Console output only through `platform/requestLog.ts` / `consoleGate.ts`**; nothing may print in Production.
10. **`src/generated/` and `.power/` are pac output.** Re-run `pac code add-data-source` or `pa app add …`, diff `dataSourcesInfo.ts`, and keep the `environment_<id>` entry in `power.config.json`.

## 6. Adding a screen or changing a rule

Follow `ProjectDocs/instructions/MIGRATION-STRATEGY.md`: read the canvas YAML, list the live formulas, write `rules.ts` and its test first, then `hooks.ts`, then `Screen.tsx`; add the folder to `MODULES` in `scripts/check-canvas-identities.mjs`; update the improvements log (`ProjectDocs/app-docs/13-…`) before asking for approval.

## 7. Where to go next

The handover set is in `ProjectDocs/app-docs/delivery-docs/`: 01 architecture, 03 environments and variables, 04 release runbook, 05 data model, 06 flows, 07 feature switches, 08 decisions and risks, 09 operations, 10 security, 11 tests.
