# Environment and configuration guide

| | |
|---|---|
| **Document** | Handover document 03 of the must-have set |
| **Basis** | Fresh read-only export of the DEV solutions on 30 Nov 2026 (`VSBCloud` 1.21.810, `VSBCloudCodeAppsMigration`, `VSBCloudAnalyticsApp`), `power.config.json`, `src/data/project.ts` (what the code reads), `ProjectDocs/devops/AZURE-DEVOPS-DEPLOYMENT-PIPELINES.md` (12 Nov 2026) |
| **Audience** | Administrators, release managers, developers |
| **Rule** | This guide lists variable **names and purposes**. It never records values that identify a person or a secret. Values live in the environment and in the deployment settings files in the deploy repository |
| **Not verified** | The state of QA, Prod, Nightly, Hotfix and Budgeting (only DEV was exported); the contents of the deployment settings files (counts only, from the pipeline document) |

---

## 1. Environments

| Environment | Used for | Dataverse name | How it receives changes | Approval |
|---|---|---|---|---|
| **Dev** | Development; the only environment where the solution is edited (unmanaged) and where the code app is pushed directly | VSBCloud_Dev (`https://vsbclouddev.crm4.dynamics.com/`, environment id `be41add6-6f60-ebb0-9c73-2480d6bc615d`) | `pa app push` for the code app; maker edits for the rest | none |
| **Nightly** | Automatic smoke import every night | VSBCloud_Nightly | Import-Nightly pipeline (03:00 UTC) | none |
| **QA** | Test | VSBCloud_QA (`https://vsbcloudqa.crm4.dynamics.com/`, environment id `f9db41be-2e60-e260-aae0-afe9226d2d4a`). Solution **managed**, name `VSB Cloud`, version 1.21.804 on 26 Nov 2026 | Import pipeline | 1 approval |
| **Prod** | Production | VSBCloud_Prod | Import pipeline (after QA) | 2 approvals |
| **Hotfix** | Fixes made on a copy of Prod, then moved back | VSBCloud_Hotfix (unmanaged copy) | Import / Deploy-Hotfix | none |
| **Budgeting** | A further production-like environment | VSBCloud_Budgeting | Import pipeline (after Prod) | none |

Rules that follow from this:
1. **The code app is pushed to DEV directly** (`app push`). It reaches QA and Prod **only through the solution**: the Export pipeline takes the solution from DEV (nightly or on demand) and the Import pipeline deploys it. A push to DEV that is not yet exported is not in QA.
2. Code app source is **mirrored to Azure DevOps** `develop` as one snapshot commit per sync (`vsbcloud` repository `VSB Cloud Code App`); the deploy repository `vsbcloud-deploy` holds the solution files and the per-environment settings.
3. Always run `pac auth list` and `pac org who` before any push; both CLIs deploy to the **active** profile.

### 1.1 `pac` profiles on the engineering machine (names only)
`ServiceAccount_DEV` (default environment VSBCloud_Dev), `ServiceAccount_QA` (its default environment is "VSB (default)"; pass `--environment` explicitly), and the OS-account profile. Credentials are not kept in this repository.

## 2. Solutions in DEV that belong to VSB Cloud

| Solution (unique name) | Version / managed | Contains | Notes |
|---|---|---|---|
| **VSBCloud** ("VSB Cloud") | 1.21.810, unmanaged in DEV | 92 table entries (83 `vsb_` custom tables, 9 standard), 70 global option sets, **9 security roles**, **18 cloud flows**, **4 canvas apps** (Project Management, Project Costs, Project App = the code app, Gate Concept – Migration Scripts), 34 environment variables, 13 connection references, 2 web resources (icons), 11 plug-in assemblies and 14 steps (not covered here) | The main deployable. Exported nightly by the pipeline |
| **VSBCloudCodeAppsMigration** | 1.0.0.0 | One canvas-app entry: the **code app** `vsb_projectapp_2f794` | A convenience solution for the code app; the code app is also in `VSBCloud` (it was added to the solution on 28 Oct 2026, D55) |
| **VSBCustomComponents** | 1.0.0.115, managed | The two custom **PCF controls** used by the canvas apps (the spreadsheet grid and the CAPEX summary table; the code app has its own ports, `ProjectDocs/app-docs/PCF-RENDERER-PORT.md`) | Built from separate repos by the pipeline *Build-Deploy-Both-PCF-Components*. A copy of the managed zip is in `ProjectDocs/Existing Solution/` |
| **VSBCloudAnalyticsApp** | 1.0.7.5270 | The **Analytics app** (a canvas app), 15 tables (scenario, session, compute job, base case, explain users, project and others) and a custom connector | A separate product that shares the project data. The code app does not use its scenario tables |
| Other `VSB…` solutions in DEV | various | `VSBCloudSPO`, `VSBVirtualTable`, `VSBobsoleteComponents`, personal and proof-of-concept solutions (`VSBCloudRounakMathur`, `VSBCloud-ACH` and others), `DevexCapex_POC` (managed) | Not part of the delivery; do not deploy. Decide at handover which to delete |
| Platform solutions | managed | Creator Kit, Power Drag Drop, IFrame and Responsive iFrame PCF | Used by the legacy canvas apps; confirm they are still needed before removing |

## 3. Environment variables (34 in `VSBCloud`)

Type codes in the solution: text, number, **data source** (a connection-bound value, used here for the Fabric SQL settings). "Read by the code app" is taken from `src/data/project.ts` and a search of `src`. "Set in DEV" says only whether a **current value** exists in the DEV export; **no values are recorded here**.

| Variable | Type | Purpose | Read by the code app | Set in DEV |
|---|---|---|---|---|
| `vsb_EnvironmentName` | text | The environment label. **`Prod` (any case) turns off all console output** (D164) and is shown in the header and the report panel | **Yes** (start-up) | yes |
| `vsb_AppVersion` | text | The installed build version; the pipeline overwrites it at deploy time. Shown in the header and report panel | Yes | yes |
| `vsb_EnvironmentID`, `vsb_TenantID` | text | The environment and tenant ids the app uses to build links | Yes | yes (both) |
| `vsb_ProjectManagementAppID` | text | App id of the Project Management app; passed to the approval flows | Yes | yes |
| `vsb_ProjectCostsAppID` | text | App id of the Project Costs app | not found in the code app | yes |
| `vsb_PrimarilyApprovalGroupID` | text | The Entra group of the primary approvers for module permission requests | Yes (Generators) | yes |
| `vsb_VSBCloudInfoCenterUrl` | text | The InfoCenter help link in the header (only `http(s)` addresses open) | Yes | yes |
| `vsb_ApplicationInsightsConnectionString` | text | The Application Insights connection string. **Not set in DEV**, so no telemetry in DEV | Yes | **no** |
| `vsb_AnalyticsAppID`, `vsb_AnalyticsAppUsers` | text | The Analytics app link on the Project Overview and the users who may see it | Yes (`vsb_AnalyticsAppID`) | both **no** |
| `vsb_PowerBIDashboardLink`, `vsb_PowerBITenantID` | text | Dashboard link used by the Project Overview | Yes | link: yes; tenant id: no |
| `vsb_PortfolioOverviewPowerBIReportID`, `vsb_ProjectOverviewPowerBIReportID`, `vsb_PowerBIGroupID`, `vsb_PowerBIReportSection` | text | Power BI report targets for the canvas apps | not found in the code app | mostly yes |
| `vsb_VSBCloudServiceaccountmail` | text | The mailbox of the service account used by flows | not found in the code app | yes |
| `vsb_FabricSQLServer`, `vsb_FabricSQLDatabase` | data source | The Fabric SQL server and database for the assumption tables; the code app overrides the data-source dataset with them (`datasetOverride`, D54) | Yes (Contracts, Revenues, Finance, Production, Milestones) | yes |
| `vsb_FabricSyncDelayMinutes` | number | How long the Fabric copy lags behind Dataverse; shown as a message | Yes | yes |
| `vsb_AssumptionsBanksSQL`, `vsb_AssumptionsBoPContracts`, `vsb_AssumptionsDebtSQL`, `vsb_AssumptionsKfWTrancheSQL`, `vsb_AssumptionsLocalTaxFranceSQL`, `vsb_AssumptionsLocalTaxGermanySQL`, `vsb_AssumptionsRevenuesSQL` | data source | The table names of the seven Fabric assumption tables | The code app registers five of the tables; `vsb_AssumptionsBoPContracts` is unused (D159 #11) | yes (all seven) |
| `vsb_AzureMapsAccountName`, `…ResourceGroup`, `…SubscriptionId`, `…PrincipalId` | text | Where the Azure Maps account lives; used by the flow *Get Azure Maps SAS Token* | the flow reads them; the app calls the flow | **no** (all four) |
| `vsb_AzureMapsSasTokenHours`, `vsb_AzureMapsSasMaxRatePerSecond` | number | Lifetime and rate limit of the SAS token | the flow | **no** |

Notes
- **Gaps in DEV:** Application Insights, the four Azure Maps identity variables and the two SAS settings, and the Analytics and Power BI tenant values have no current value in the DEV export. The map and telemetry therefore cannot work in DEV until they are set. Confirm what QA and Prod hold.
- **Per-environment values** are not in the solution. They come from the deployment settings files `configs/VSBCloud/config_<environment>.json` in the deploy repository: 31 variables and 13 connection references (Nightly), 32 and 12 (QA), 25 and 12 (Prod, Hotfix), 24 and 11 (Budgeting). A variable missing from a file keeps the default or stays unset. **Compare the file for each environment with this table before a release.**
- **Secrets:** no variable holds a password or key by design. `vsb_ApplicationInsightsConnectionString` is not secret but identifies the telemetry resource. Do not paste values into tickets or chat.
- `vsb_EnvironmentName` also drives the Production console gate: if the variable cannot be read, the console stays silent (fail-closed).

## 4. Connections (13 connection references)

See document 06 for the list and what uses each. Every environment must bind each reference to a live connection. The code app has its own entries in `power.config.json`:
- the registered **data sources** (96 at 30 Nov 2026: tables, the bulk Dataverse actions `CreateMultiple`, `UpdateMultiple`, `UpsertMultiple`, five Fabric SQL tables, the PM flows),
- the **`environment_<id>` entry** that the bulk actions need (**never remove it**; removing it produced HTTP 501 from `UpsertMultiple`),
- `datasetOverride` for the Fabric tables (the CLI does not write it back: restore it after any regeneration).

`power.config.json` holds the app id, the environment id and the build output folder; the CLI rewrites its line endings on push.

## 5. Configuration kept in code (not variables)

| Item | Where | Change by |
|---|---|---|
| Feature switches and rollback constants | `src/**/*Flags.ts` and named constants (document 07) | Code change, verify, DEV push |
| Row ceilings and chunk sizes | `data/client.ts`, `data/bulkWrites.ts`, `data/concurrency.ts` | Code change |
| Entity-set names and option sets | `data/dataverseNames.ts` | Code change (from `ProjectDocs/reference/*.json`) |
| Theme values | `theme/tokens.ts` (transcribed from the canvas palette) | Never change without a design decision |
| Hard-coded address lists | the open decision D13 (report viewers) and a developer list in `domain/session.ts` | Move to variables before go-live |

## 6. Checklist: preparing a new or refreshed environment

1. Import the managed solution `VSBCloud` (and `VSBCustomComponents` first).
2. Set every connection reference to a valid connection (service account for flows).
3. Set the environment variables from the settings file; check the gaps listed in section 3.
4. Business units and teams: create the 12 business units and the Entra group teams, assign the roles (document 10).
5. Fabric: grant the connection access to the Fabric SQL database and confirm `vsb_FabricSQLServer`/`vsb_FabricSQLDatabase`.
6. Application Insights: set the connection string and add the ingestion host to the content-security policy (D122).
7. Turn on the flows that must run (three are off in DEV; document 06).
8. Open the app; check the header version, the environment name and the console behaviour (on `Prod` nothing prints).
9. Run the smoke checklist (document 04, section 5).
