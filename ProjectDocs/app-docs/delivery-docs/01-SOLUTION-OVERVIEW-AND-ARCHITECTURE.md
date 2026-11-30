# Solution overview and architecture

| | |
|---|---|
| **Document** | Handover document 01 of the must-have set |
| **Basis** | Export of the DEV solutions on 30 Nov 2026, the code at `9daa343`, `package.json`, `power.config.json`, and the project documents under `ProjectDocs/` |
| **Audience** | Everyone taking over: product owner, architects, developers, administrators |
| **Out of scope** | Dataverse plug-ins (named in section 3.3 only) |

---

## 1. What VSB Cloud is

VSB develops, builds and finances wind, solar and storage projects. **VSB Cloud** is the internal system where project managers, controllers and functional approvers keep each project's data: its master data, milestones, generators, production forecast, revenues, financing, costs (development, construction, operating, land lease), and the checklist of tasks and gate approvals that move a project from one stage ("cluster") to the next.

It was built as **two Power Apps canvas apps** on one Dataverse database:

| Canvas app | Purpose |
|---|---|
| **Project Management** | The project list and ten project screens (General Data, Milestones, Generators, Production, Check List, Team, Planning, Grid Operator, Revenues, Finance), plus six "Application Settings" admin screens |
| **Project Costs** | Five cost screens (CAPEX/DEVEX, Contracts, OPEX, Land Lease, Add Cost from Table) |

The modernisation replaced both with **one Power Apps code app** (called *Project App* in Dataverse): **22 of the 23 real canvas screens** rebuilt as a React application that reads and writes the same Dataverse tables (the 23rd, the canvas "App Loading Screen", has no screen: its job is done by the session start-up). The canvas apps still exist in the solution as the reference ("canvas parity" is the rule: copy the canvas behaviour unless a decision records a difference).

## 2. Context

```
                     Users (browser, Microsoft Entra sign-in)
                                 │
              ┌──────────────────┴──────────────────┐
              │   Power Apps host (play.powerapps)   │   hosts the code app, supplies the user's identity
              └──────────────────┬──────────────────┘
                                 │  @microsoft/power-apps SDK (generated services)
   ┌─────────────────────────────▼───────────────────────────────┐
   │                 VSB Cloud code app (React 19)                │
   │   screens · rules (pure) · hooks (TanStack Query) · data layer│
   └───┬───────────┬───────────┬───────────┬───────────┬──────────┘
       │           │           │           │           │
       ▼           ▼           ▼           ▼           ▼
 Dataverse     Fabric SQL   Power Automate  Azure Maps   Application
 (83 vsb_     (assumption   flows (7 are   (map on       Insights
 tables,       tables,      called by the   General      (telemetry)
 roles, audit) read-only)   app)           Data)
       │                       │
       ▼                       ▼
 Server-side logic:       Approvals, Teams, Outlook, SharePoint
 flows triggered by       (notifications and approvals)
 writes + plug-ins
```

Related products that share the data: the **Analytics app** (a canvas app with scenario tables, `VSBCloudAnalyticsApp`), **Power BI** reports (linked from the Project Overview), and **Fabric** (computes DEVEX/CAPEX recalculations from jobs the app or a flow writes, and holds the assumption tables).

## 3. Components

### 3.1 The code app (`ProjectCosts-CodeApp/`)

| Layer | Folder | Responsibility |
|---|---|---|
| Entry and shell | `src/app`, `src/App.tsx`, `src/components` | Routing (react-router, routes `/project/<screen>?projectId=`, `/admin/<screen>`, `/costs/...`), session and the signed-in user, header, left navigation, shared UI kit (Fluent UI v9 plus canvas-style fields), boot planning and prefetch |
| Screens | `src/features/{admin,pm,cost,shared}/<slug>/` | One folder per screen. **`rules.ts`** (pure business rules and the visible strings, no React or network), **`hooks.ts`** (TanStack Query reads and writes), **`Screen.tsx`** (layout only) |
| Data | `src/data` | The only place that talks to Dataverse: OData filter helpers, paged and counted reads, `unwrap`, write plans and their executor, bulk writes, the retry policy, caches, flows, Fabric reads |
| Domain | `src/domain` | Shared pure logic: dates, price curves, numeric rules, session and role rules |
| Platform | `src/platform` | Logging (`requestLog`), the Production console gate, error mapping, privilege seam, the Azure Maps token, the SDK client |
| Telemetry | `src/appInsights` | Application Insights set-up and the dependency/metric tracking |
| Generated | `src/generated`, `.power/` | **pac output: never edit by hand.** Services and models for each registered data source and flow |
| Theme | `src/theme` | Colours and fonts transcribed from the canvas palette |
| Tests | `src/**/*.test.*`, `src/test`, `e2e/`, `scripts/` | 8,400 unit and component tests, gates and the Playwright parity harness |

Stack (from `package.json`): React 19, TypeScript, Vite, `@microsoft/power-apps` 1.3, Fluent UI v9, TanStack Query 5, react-router 7, Application Insights, Azure Maps control, react-spreadsheet.

**Screens (22):**
- **Project Management (11):** Project Overview (landing), General Data (also New Project), Milestones, Generators, Production, Check List (cluster check list), Team, Planning, Grid Operator, Revenues, Finance.
- **Application Settings (6):** Check List Settings, Project Gates, CAPEX Accounts, Milestones, Costs, Contracts.
- **Cost (5):** CAPEX/DEVEX, Contracts, OPEX, Land Lease, Add Cost from Table (the `src/features/cost` folders also hold the shared `costing` and `periods` code).
(The canvas "App Loading Screen" and two scaffolding screens per canvas app are not ported; the start-up job is done by `app/SessionContext.tsx` and the Landing route.)

### 3.2 The Dataverse solution (`VSBCloud`)

| Component | Count | Notes |
|---|---|---|
| Tables | 92 entries (83 custom `vsb_` tables) | Project, contracts, costs, checklist and gate tables, master data, standard assumptions. Auditing is on for 77 of the 83 custom tables (document 05) |
| Global option sets | 70 | |
| Security roles | 9 (each in 12 business-unit copies) | Document 10 |
| Cloud flows | 18 (15 on, 3 off in DEV) | Document 06 |
| Canvas apps | 4 | Project Management, Project Costs, **Project App (the code app)**, and a migration-scripts helper |
| Environment variables | 34 | Document 03 |
| Connection references | 13 | Document 03 and 06 |
| Web resources | 2 (icons) | |
| Plug-in assemblies / steps | 11 / 14 | Business logic that fires on writes (for example date and price rebalancing, deletions). **Not analysed here**; the code app must not redo what they do |

### 3.3 Server-side logic that the app depends on
Two kinds react to the app's writes: **flows** (document 06: the project state, the checklist synchronisation, the Fabric job rows, Teams and SharePoint) and **Dataverse plug-ins** (not analysed: see `ProjectDocs/migration-plans/04-flow-inventory.md` for the verified map). The golden rule of the migration: *write exactly the rows, columns and order the canvas wrote; never redo a flow's or plug-in's work in the client.*

### 3.4 Other solutions and assets
`VSBCustomComponents` (two PCF controls for the canvas apps), `VSBCloudAnalyticsApp`, the Azure DevOps deploy repository (`vsbcloud-deploy`, five pipelines), the code mirror in Azure DevOps, and the Fabric workspace that holds the assumption tables. See document 03 for the full list.

## 4. How the app works

### 4.1 Start-up
1. The Power Apps host loads the app and provides the signed-in user.
2. `SessionContext` reads the **environment variables** (name, version, group ids, links) and the **current user's roles** (document 10). The environment name opens or closes the console gate (`Prod` closes it).
3. The boot plan starts the reads the landing route needs and prefetches the first PM screens' reads.
4. The route decides the screen: `projectId` in the URL opens a project; the launch parameter `costScreen` or `pmScreen` opens a given screen (needed because the player strips the URL fragment).

### 4.2 A read
`hooks.ts` runs a TanStack Query that calls a function in `src/data`, which builds an OData query with `$select` (always), a server-side `$filter` (never materialise a table), and goes through the shared client, which logs the call (`[VSB] HTTP/DATA`), retries by status, and passes the result through `unwrap` so a failure is never taken for an empty list.

### 4.3 A write
A screen asks `rules.ts` for a **write plan** (an ordered list of creates, updates, deletes with their binds), and the plan executor sends it (singly, or as `CreateMultiple` / `UpdateMultiple` bulk calls for Add Cost from Table and a few others). Every create on a project-scoped table binds the **owning business unit**; a plan without it is refused (D158). Multi-request saves are **not transactional** (the SDK has no changeset): failures are reported with what landed (decision D6).

### 4.4 Approvals
The Check List screen calls cloud flows through `data/flows.ts`; the flows create approvals and notifications; an approver's answer changes the tracking row, a trigger flow updates the project's cluster state, and the screen reloads.

## 5. Design principles (the nine core rules and what followed)

1. `$select` on every query; 2. never materialise a table to filter it; 3. every call through `unwrap`; 4. owning-business-unit bind on every project-scoped create; 5. business rules as pure functions in `rules.ts`; 6. theme values transcribed, not chosen; 7. visible strings transcribed verbatim from the canvas; 8. every divergence marked `SOURCE DEFECT:` / `DIVERGENCE:` with a parity twin, a test and a decision entry; 9. `src/generated` and `.power` are pac output.
Later rules: control labels and test ids on every control (a gate enforces it), one definition per helper, date-only values from local parts, load-error states on every data screen, standard-assumption values in blue italic, one expand chevron, one console gate and request log. Source: `ProjectDocs/instructions/CONVENTIONS.md`.

## 6. Quality attributes

| Attribute | How it is met | Evidence |
|---|---|---|
| **Parity with the canvas** | Rules transcribed from the canvas YAML, divergences recorded, a Playwright harness compares both apps | Documents 08, 11 |
| **Correctness of saves** | Plans, guards (deleted rows, owner bind), reconciliation after partial failures | `02-OPEN-DECISIONS.md` D51, D158, D165 |
| **Performance** | Server-side filters, paging, prefetch, parallel write groups, caches with short lifetimes; budgets recorded as estimates, **not measured** | D160, D162, D165 (a first request census is owed) |
| **Security** | Dataverse roles and business units are the control; the app hides, it does not protect | Document 10 |
| **Operability** | `[VSB]` request log (silent in Production), Application Insights, "Report a problem" | Document 09 |
| **Maintainability** | Pure rules, a UI kit, gates (labels, canvas identity, request sites, console source), knip and duplicate checks | Document 11 |

## 7. Constraints and known limits

- The SDK has no changeset or rights query: saves are not atomic; the app cannot grey commands by rights (D1, D6).
- The app host strips the URL fragment: screen targets travel as launch parameters.
- The local run needs two processes (`npm run dev` and `pac code run`); there is **no mock mode**, so local work without Power context has no data.
- Dataverse caps: `@odata.count` 5,000, page size handling through `maxPageSize` (not `$top`), `fetchAll` 50 pages × 500 rows (R-10).
- A Power Apps code app is a preview-era product line: the CLI packages (`pa` 1.3, `pac`) and SDK change; pin versions as the push records do.

## 8. Where to read more

| Question | Document |
|---|---|
| How do I run and build it? | 02, 04 |
| What is configured per environment? | 03 |
| Which tables, and how do they relate? | 05 |
| What do the flows do? | 06 |
| What can be switched on or off? | 07 |
| What is decided and what is risky? | 08 |
| How do I support it? | 09 |
| Who can do what? | 10 |
| How is it tested? | 11 |
