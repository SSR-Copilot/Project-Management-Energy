# 05 · Data model and integration reference

Audience: engineers and the technical product owner taking over the VSBCloud code app.
State of the code: branch `RounakDev1`, read on 30 Nov 2026. Paths are relative to the workspace root
(`ProjectCosts-CodeApp/` = the code repo, `ProjectDocs/` = docs).
Dataverse environment `VSBCloud_Dev` (`be41add6-6f60-ebb0-9c73-2480d6bc615d`, app id `807a2fba-665c-40f3-b158-ffe822aa7da4`) (ProjectCosts-CodeApp/power.config.json).
Dataverse plugins (server-side code on the tables) are out of scope for this document.

Rule of this document: a claim carries its source in brackets. Anything the code or the data did not show is marked "not verified".

## 0. Business words used below

| Term | Meaning in this app |
|---|---|
| Project | One renewable-energy project (wind, PV, hybrid, battery, hydrogen, hydro, substation). Row in `vsb_project`. Technology values: `CHOICE_FINANCE.technology` (ProjectCosts-CodeApp/src/data/dataverseNames.ts). |
| CAPEX | Capital expenditure: the one-off cost of building the project. Held per contract and per month in `vsb_capexcost`. |
| DEVEX | Development expenditure: the cost of getting a project ready to build (permits, studies). Shares the CAPEX tables; the screen is "CAPEX/DEVEX" (ProjectCosts-CodeApp/src/features/cost/capex-costs). |
| OPEX | Operating expenditure: yearly running cost (for example Operation and Maintenance). Tables `vsb_opex*`. |
| BoP | Balance of Plant: the construction and development contracts around the turbines or modules. The "Contracts" screen. Contract types `development`, `construction`, `projectRights` (CHOICE_ADMIN.bopContractTypes, dataverseNames.ts). The exact business meaning of the abbreviation is the standard industry one; the code does not spell it out (not verified). |
| SPV / DevCo | SPV = the project company that owns the plant. DevCo = the development company that pays early costs. A cost line records who pays it: `costPaidType` none / DevCo / SPV (CHOICE_COST.costPaidType, dataverseNames.ts). |
| Cluster | A development stage of a project, numbered Greenfield and Cluster 1 to 6. Stored as a lookup `vsb_clusterstate` to `vsb_projectstate` (CHOICE.clusterState, dataverseNames.ts; ProjectCosts-CodeApp/src/data/generalData.ts). |
| Gate | An approval step a project must pass when it moves between clusters. Rows in `vsb_projectdefaultapprovals` (templates) and `vsb_projectstatetracking` (per project) (dataverseNames.ts `ES_PROCESS`; checklist.ts). |
| WTG | Wind turbine generator. The land-lease table `vsb_landleaseallocationwtg` allocates a lease cost to turbines. |
| FiT / PPA | Feed-in tariff / power purchase agreement. The two revenue contract labels (`CHOICE.revenueLabel` fit 952850000, ppa 952850001, dataverseNames.ts). |

## 1. How data is accessed

The app has no mock mode. Every screen reads and writes live Dataverse through the Power Apps SDK
(ProjectDocs/instructions/TESTING-AND-HARNESS.md).

| Layer | Path | What it does |
|---|---|---|
| Generated services | `ProjectCosts-CodeApp/src/generated/` and `.power/` | `pac` output: one `<Table>Service` plus model per registered table, connector and flow. Never hand-edit; regenerate with `pac code add-data-source` or the `pa` CLI (ProjectDocs/instructions/CONVENTIONS.md rule 9). 96 service files at the time of reading. |
| Registry | `ProjectCosts-CodeApp/power.config.json` | `databaseReferences` = 81 Dataverse sources (plus one `environment_<id>` binding that the bulk actions need and must stay), `connectionReferences` = Fabric SQL and 7 flows. `npm run check:power` checks `.power/` against it. |
| Data layer | `ProjectCosts-CodeApp/src/data/` | One module per area (for example `finance.ts`, `landLease.ts`, `contracts.ts`). Screens call these through TanStack Query hooks; screens never call a generated service. |
| Read helpers | `src/data/client.ts` | `fetchAll` (follows the skip token, 500 rows a page, stops with an error after 50 pages), `fetchPage` (one page), `countedPage` (Project Overview paging), `deleteRecord` / `deleteIfExists` (check the delete result), `updateRecordIfExists`, `guardedResult`. |
| OData helpers | `src/data/odata.ts` | `f.*` filter builders, `eq`, `and`, `or`, `lookupEq`, `lookupIn`, `idIn`, `inList`, `ACTIVE` (`statecode eq 0`), `bind`, `owningBusinessUnitBind`, `OWNING_BU_BIND`, `dateOnly`, `numberOf`, `money`. Never build a filter string by hand. |
| Error wrapper | `src/platform/errors.ts` | `unwrap` turns `{success:false}` into a thrown error; `unwrapDelete`, `unwrapDeleteStrict`, `isRecordGone`, `classifyError`. |
| Write plans | `src/data/writePlan.ts`, `executePlan.ts`, `runPlan.ts` | A screen's `rules.ts` returns a `WritePlan` (pure data). `executePlan` runs it, logs it and applies the owner-bind guard. |
| Bulk writes | `src/data/bulkWrites.ts`, `bulkSend.ts` | Native `CreateMultiple` / `UpdateMultiple` / `UpsertMultiple`. Used by Add Cost from Table, the CAPEX panel and a few PM screens (decision D51, D56). |
| Names | `src/data/dataverseNames.ts` | Entity-set names (`ES`, `ES_PLANT`, `ES_FINANCE`, `ES_ADMIN`, `ES_PROCESS`, `ES_PRODUCTION`) and option-set values (`CHOICE*`). |
| Console trace | `src/platform/requestLog.ts`, `consoleGate.ts` | Every call prints a `[VSB]` line, except when the environment variable `vsb_EnvironmentName` is `Prod` (then nothing prints) (CONVENTIONS.md rules 23). |

The nine core rules, in one line each (ProjectDocs/instructions/CONVENTIONS.md, rules 1 to 9):

| # | Rule | Why |
|---|---|---|
| 1 | `$select` on every query | Without it Dataverse returns every column (112 on `vsb_projects`). `fetchAll` makes `select` a required option (client.ts). |
| 2 | Never load a table to filter it in memory | The canvas did, and silently capped at 2,000 rows. Filter on the server. |
| 3 | Every read and write goes through `unwrap` | The SDK returns `{success:false}`; it does not throw. |
| 4 | Every create on a project table writes `OwningBusinessUnit@odata.bind` | A missing owner never errors; the row just disappears for a colleague in another business unit. See section 6. |
| 5 | Business rules are pure functions in `rules.ts` | No React, no network; tested. |
| 6 | Theme values are copied from the canvas palette | `src/theme/tokens.ts`. |
| 7 | Visible strings are copied from the canvas, verbatim | In a `MSG` object in `rules.ts`. |
| 8 | A deliberate difference from the canvas is marked `SOURCE DEFECT:` or `DIVERGENCE:` and logged | In `ProjectDocs/app-docs/02-OPEN-DECISIONS.md`. |
| 9 | `src/generated/` and `.power/` are tool output | After `add-data-source`, diff `dataSourcesInfo.ts`: the old CLI has dropped other entries before. |

## 2. Table catalogue

### 2.1 How to read the catalogue

- Sources: the exported solution list (ProjectDocs/app-docs/delivery-docs/_data/tables.csv, 92 rows: 83 `vsb_` tables and 9 system or other tables), entity sets (ProjectDocs/reference/dataverse-entities.json, `dataverse-attributes.json`, ProjectCosts-CodeApp/src/data/dataverseNames.ts), and the registry (ProjectCosts-CodeApp/power.config.json).
- "Attrs" = attribute count from tables.csv. **Reg** = registered as a code-app data source (Y/N). 72 of the 83 `vsb_` tables are registered; `vsb_basecase` is registered but is not in tables.csv (see 2.13).
- Entity-set name: the plural Dataverse uses. Many end in `...ses` or `...ies` (for example `vsb_projectmemberses`). Use `dataverseNames.ts` or `tables.csv`; never guess the plural. Rule: take the `entitySet` column of tables.csv.
- **Lookups** list only what the code or the attributes file shows. The attributes file (`dataverse-attributes.json`) holds 23 tables and names lookup columns but not their target tables; where a target is not shown by a bind in the code, it is "target not verified".
- **Screens** come from a static read of which `src/data/*.ts` modules touch the table and which feature folders import those modules. W = the module writes (create, update or delete); R = read only. This is a guide, not a trace: confirm in the module before relying on it.
- Screen folder names: `pm/project-main` = Project Overview; `pm/general-data` (also New Project); `pm/checklist`; `pm/milestones`; `pm/generators`; `pm/production`; `pm/team`; `pm/planning`; `pm/grid-operator`; `pm/revenues`; `pm/finance`; `cost/capex-costs` (CAPEX/DEVEX); `cost/add-costs-from-table`; `cost/contracts`; `cost/periods` holds both the OPEX and Land Lease screens; `cost/costing` is the shared cost data layer used by CAPEX, OPEX and Land Lease; `admin/*` = the six Application Settings screens.
- Audit flag: tables.csv shows audit off for six tables: `vsb_analyticsappexplainusers`, `vsb_capexprojectcostsmargin`, `vsb_checklistdefaultapprovals`, `vsb_fabricjobtype`, `vsb_fabricsyncjob`, `vsb_projectchecklisttrackingnote`. Audit is on for all other `vsb_` tables.
- The tables.csv ownership and lookup columns are empty; they were not used. Security roles per table are in ProjectDocs/app-docs/delivery-docs/_data/role-matrix.csv (not analysed here).

### 2.2 Project core

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_project` | Project (112) Y | The project. Every other project table points here. Also holds the SharePoint and Teams links as text (`vsb_sposharepointurl`, `vsb_spoteamsurl`) | `vsb_country`, `vsb_countryarea`, `vsb_clusterstate` (to `vsb_projectstate`), `vsb_projectmanager`, `vsb_deputyprojectmanagerentra` (to `aadusers`), `vsb_terrainutilizationlookup` (target not verified); owning business unit (dataverse-attributes.json; src/data/generalData.ts) | All PM and Cost screens; R/W in `pm/general-data`, W field `vsb_financingoptions` from `pm/finance` (src/data/finance.ts) |
| `vsb_country` | Country (29) Y | Country master. Has a business unit and a portfolio manager | `vsb_businessunit` (use not verified), `vsb_portfoliomanagerid` (to `aadusers`, src/data/adminGatesApprovals.ts) | Project Overview filter, all admin screens, General Data, Generators, Planning, Production, Contracts |
| `vsb_countryarea` | CountryArea (19) Y | Area, state or province of a country | `vsb_areascountry` (to country) | `pm/project-main`, `pm/general-data`, `cost/contracts` (src/data/project.ts, generalData.ts) |
| `vsb_customchoicevalue` | Custom Choice Value (21) Y | Admin-maintained dropdown values by field name; optionally limited to a country (`vsb_fieldname`, `vsb_country`) | `vsb_country` (optional) | `pm/general-data`, `pm/planning`, `pm/grid-operator` (src/data/planning.ts L185, generalData.ts) |
| `vsb_shareholderentitiy` | ShareholderEntityInProject (22) Y | Shareholders of a project. The spelling `entitiy` is the real table name | Project (not verified in detail) | `pm/general-data` (generalData.ts) |
| `vsb_basecase` | Base Case (not in tables.csv) Y | Base case used by the Simulate command | not verified | `pm/project-main` read (src/data/projects.ts L448) |

### 2.3 Project state, checklist and gates

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_projectstate` | Project State (21) Y | The cluster list (Greenfield, Cluster 1 to 6) and its order. Admin-owned master | none (attributes file) | General Data, Checklist, Overview, admin Gates and Default Checklists (R) |
| `vsb_projectstatetracking` | Project State Tracking (30) Y | Per project, per cluster: the cluster's progress and approval state. Rebuilt when a project starts a cluster | `vsb_project`, `vsb_clusterstate` (src/data/checklist.ts L207, L242) | `pm/general-data` (W), `pm/checklist` (R/W) |
| `vsb_projectstatetrackingnote` | Project State Tracking Note (23) Y | Note per tracking row (`vsb_notetype`) | tracking row (not verified) | `pm/checklist` |
| `vsb_projectchecklist` | Project Checklist (36) Y | The project's copy of the checklist tasks for a cluster. Copied from the templates the first time a cluster is opened | `vsb_project`, `vsb_clusterstate`; binds `vsb_ProjectDefaultCheckListId` (template) (checklist.ts L320; dataverseNames.ts) | `pm/checklist` R/W (checklist.ts, checklistBulk.ts) |
| `vsb_projectchecklisttrackingnote` | Project Checklist Tracking Note (22) Y | Note per checklist row | not verified | `pm/checklist` |
| `vsb_projectdefaultchecklists` | Project Default Checklists (26) Y | Checklist task templates per cluster and country-technology scope. Admin screen "Default Checklists" | `vsb_clusterstate`, `vsb_associatedcountryandtechnology` (checklist.ts L417-418) | `admin/admin-default-checklists` (W); copied by `pm/checklist` |
| `vsb_checklistcountryandtechnology` | Checklist Country And Technology (21) Y | Scope header that groups templates by country and technology | `vsb_country` (target by name only; not verified) | `admin/admin-gates-approvals`, `admin/admin-default-checklists`; read by General Data and Team |
| `vsb_projectdefaultapprovals` | Project Default Approvals (27) Y | Gate templates: which approvals a cluster step needs. Admin screen "Gates and Approvals" | `vsb_approvalscountry` (checklist.ts L282; which table carries it not verified); participants are Entra users (`vsb_approvalparticipant1` to `aadusers`) | `admin/admin-gates-approvals` (W), `pm/checklist`, `pm/general-data` (R) |
| `vsb_checklistdefaultapprovals` | Check List Default Approvals (25) Y | Approval templates per checklist task | not verified | `admin/admin-gates-approvals` (W), `pm/checklist` (R) |
| `vsb_applyandapplyalltracking` | Apply and Apply All Tracking (25) N | Not used by the code (no reference found) | not verified | none |

### 2.4 Contracts (BoP)

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_bopprojectscontracts` | BoP Projects Contracts (40) Y | A project's BoP contract (development, construction, project rights) with margin and total | `vsb_project`, `vsb_bopstandardassumptioncontract` (dataverse-attributes.json) | `cost/contracts` R/W (src/data/contracts.ts) |
| `vsb_bopcontractsdevcocosts` | BoP Contracts DevCo Costs (21) Y | Links a BoP contract to the CAPEX accounts it pays as DevCo cost | `vsb_bopcontract`, `vsb_account` (CAPEX account), `vsb_bopcontractstandardassumption` | `cost/contracts` R/W |
| `vsb_bopcontractspaymenttargets` | BoP Contracts Payment Targets (23) Y | Payment milestones of a BoP contract. `vsb_paymentdate` is free text `MM/YYYY` (D7) | `vsb_bopprojectcontract` | `cost/contracts` R/W |
| `vsb_bopcontractsstandardassumptions` | BoP Contracts Standard Assumptions (30) Y | Admin template: default margin per country and technology. The code reads this Dataverse copy, not Fabric (D2) | `vsb_country` | `admin/admin-contract` (W), `cost/contracts` (R) |
| `vsb_bopcontractsstandardassumptiondevcocosts` | BoP Contracts Standard Assumption DevCo Costs (23) Y | The DevCo cost accounts of a standard contract | standard contract (not verified) | `admin/admin-contract` W |

### 2.5 CAPEX / DEVEX costs

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_capexaccountlist` | CAPEX Account List (22) Y | Chart of accounts for CAPEX/DEVEX: a tree (root number `00001`, categories, sub-accounts) | `vsb_parentaccount` (self) | `admin/admin-capex-accounts` (W), CAPEX, Add Cost, Contracts, admin Cost and Contract (R) |
| `vsb_capexprojectcontract` | CAPEX Project Contract (37) Y | A cost contract of a project under an account. Holds totals, payment distribution, "is standard" flag and the Linked Cluster | `vsb_project`, `vsb_account` (to `vsb_capexaccountlists`), `vsb_capexstandardassumptioncontract`, `vsb_linkedcluster` | `cost/capex-costs`, `cost/add-costs-from-table`, `cost/contracts` R/W (capexWrites.ts, addCostSheet.ts); `pm/finance` reads it for the total CAPEX (src/data/finance.ts L186) |
| `vsb_capexcost` | CAPEX Cost (24) Y | One month of cost for one contract. The biggest table the app writes | `vsb_contract` (to the CAPEX contract), `vsb_capexcontractstandardassumption` | `cost/capex-costs`, `cost/add-costs-from-table` R/W (bulk) |
| `vsb_capexcomments` | Capex Comments (26) Y | Comment threads on contracts and cost cells (`vsb_capexcommenttype`: general 1, payment date 2) | `vsb_capexcontract`, `vsb_capexcost`, `vsb_parentcomment`, `vsb_rootcomment`, `vsb_resolvedby` | `cost/capex-costs`, `cost/add-costs-from-table` R/W (src/data/comments.ts) |
| `vsb_devexcapexstandardassumptions` | Devex/Capex Standard Assumptions (37) Y | Admin templates of standard CAPEX/DEVEX contracts per country; copied into a project on request | `vsb_category`, `vsb_subaccount` (both to `vsb_capexaccountlists`), `vsb_country` | `admin/admin-cost` (W), `cost/capex-costs` (R) |
| `vsb_spvdevcomappingcapexdevex` | SPVDevCo Mapping Capex Devex (22) Y | Default "Cost paid by" (SPV or DevCo) per sub-account | `vsb_namesubaccount` | `admin/admin-cost` W, `cost/costing` R (costBook.ts) |
| `vsb_capexprojectcostsmargin` | CAPEX Project Costs Margin (21) N | Dead in the canvas: every reference was commented out. Do not build on it (`DEAD_CAPEX_MARGIN`, dataverseNames.ts) | not verified | none |

### 2.6 OPEX

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_opexaccount` | Opex Account (20) Y | Top level: "Operation & Maintenance" and "Other OPEX Costs" (`OPEX_MODE_NAMES`, dataverseNames.ts) | none | `cost/periods` (OPEX) R; admin Cost R |
| `vsb_opexsubaccount` | Opex Subaccount (22) Y | Sub-accounts of an OPEX account | `vsb_account` (to `vsb_opexaccount`, src/data/periodWrites.ts L211) | OPEX R; `admin/admin-cost` W |
| `vsb_opexprojectcost` | Opex Project Cost (47) Y | A project's OPEX contract with periods, inflation and standard flag. Period rows chain through `vsb_parentcost` | `vsb_project`, `vsb_subaccount`, `vsb_currency` (to `transactioncurrencies`), `vsb_devicetypeinproject`, `vsb_parentcost` (self) | `cost/periods` OPEX R/W (periodWrites.ts, costBook.ts); also written by `pm/generators` (bulk) |
| `vsb_opexlandleasestandardassumptions` | OPEX & Land Lease Standard Assumptions (59) Y | Admin templates for OPEX and Land Lease contracts; up to 10 periods (`vsb_opexlandleaseperiod`) | `vsb_country` (not shown in the attributes file; used as a filter, src/data/landLease.ts L379) | `admin/admin-cost` (W), OPEX and Land Lease (R) |

### 2.7 Land Lease

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_landleaseaccount` | Land Lease Account (21) N | Top level of the land-lease tree. Not registered, so the code app never reads it | not verified | none |
| `vsb_landleasesubaccount` | Land Lease Subaccount (23) Y | Sub-account (the "card" on the Land Lease screen) | `vsb_account` (target not verified; presumably `vsb_landleaseaccount`) | `cost/periods` Land Lease R; `admin/admin-cost` W |
| `vsb_landleaseprojectcost` | Land Lease Project Cost (38) Y | A project's lease contract under a sub-account | `vsb_project`, `vsb_subaccount`, `vsb_currency` | Land Lease R/W (landLease.ts, periodWrites.ts); `pm/generators` (bulk W) |
| `vsb_landleaseperiod` | Land Lease Period (31) Y | A period of a lease (up to 9, `CHOICE_PRODUCTION.landLeasePeriod`) with dates and amounts | `vsb_projectcost` (to the lease cost) | Land Lease R/W |
| `vsb_landleaseallocationwtg` | Land Lease Allocation WTG (20) Y | Which turbine a lease cost is allocated to | `vsb_projectcost`, `vsb_generatorinproject` | Land Lease and Generators R/W (landLease.ts, generatorsBulk.ts) |

### 2.8 Revenues and price

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_projectrevenue` | Project Revenue (58) Y | A revenue contract (FiT, PPA, merchant) of a project: tariff, volumes, hedge type | `vsb_project` (src/data/revenues.ts L124) | `pm/revenues` R/W; read by Milestones, Production (src/data/revenues.ts) |
| `vsb_revenueindividualhedgevolume` | RevenueIndividualHedgeVolume (23) Y | Per-year hedged volume when hedge type is "individual volumes" (value 3) | `vsb_revenuecontract` (to `vsb_projectrevenues`) | `pm/revenues` R/W |
| `vsb_balancingprice` | Balancing Price (27) Y | Balancing prices per period (10 periods) | `vsb_project` | `pm/revenues` R/W |
| `vsb_revenuesubaccount` | Revenue Subaccount (21) Y | Revenue categories (read for the revenue picker) | not verified | `pm/revenues` R |
| `vsb_revenueaccount` | Revenue Account (20) N | Parent of the above; not registered | not verified | none |
| `vsb_countryinflationprofile` | Country Inflation Profile (24) Y | Yearly inflation per country (default for inflation fields) | `vsb_country` | `pm/revenues`, admin Cost (R) |
| `vsb_estimationpriceinflation` | Estimation Price Inflation (21) Y | Price escalation index per FID year, used to re-price on a Final Investment Decision date change | by `vsb_fidyear` | `pm/milestones` R (src/data/milestones.ts) |
| `vsb_tarrifpricestandardassumption`, `vsb_negativepricestandardassumptions` | Tarrif Price / Negative Price Standard Assumptions (29 / 22) N | Dataverse tables for standard prices. Not registered; the code reads the standards from Fabric SQL instead (section 4) | not verified | none |

### 2.9 Financing

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_financingcategory` | Financing Category (19) Y | Category of a financing input (Senior debt, Equity, VAT and so on), ordered by `vsb_order` | none | `pm/finance` R (src/data/finance.ts L77) |
| `vsb_financinginput` | Financing Input (86) Y | One financing row of a project: a senior-debt tranche, equity, VAT facility, decommissioning, DSRA/DSRF reserve. Many two-option flags are real booleans (D34) | `vsb_project`, `vsb_financingcategory` | `pm/finance` R/W (finance.ts, financeBulk.ts) |
| `vsb_financinginputsrepaymentamount` | Financing Inputs Repayment Amount (23) Y | The repayment schedule of a tranche (profile "Individual") | `vsb_financinginput` | `pm/finance` R/W |
| `vsb_financinginputstepupmargins` | Financing Input Step Up margins (25) Y | Step-up bank margins of a tranche | `vsb_financinginput` | `pm/finance` R/W |

### 2.10 Generators, device types in a project, plant catalogues

Pattern: a catalogue table (`vsb_generator`, `vsb_pvmodule`, `vsb_inverter`, `vsb_substructure`, ...) is the supplier list. A "TypeInProject" table says which catalogue entry a project uses. A "GeneratorInProject" row is one turbine. (ProjectCosts-CodeApp/src/data/generators.ts, dataverseNames.ts `ES_PLANT`)

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_generator` | Generator (44) Y | Turbine model catalogue (WTG). Large; cached (`generatorCatalogueCache.ts`) | none | `pm/generators` R |
| `vsb_generatortypeinproject` | GeneratorTypeInProject (27) Y | A turbine type chosen for a project, with count and hub height | `vsb_project`, bind `vsb_Generator` (src/features/pm/generators/plans.ts, rulesCore.ts) | `pm/generators` R/W; `pm/milestones` R |
| `vsb_generatorinproject` | GeneratorInProject (25) Y | One turbine. Carries the type via `vsb_TypeInProjectId_vsb_generatortypeinproject` bind | type row (bind), project | `pm/generators` R/W; Land Lease allocation; Finance counts active turbines |
| `vsb_pvmodule`, `vsb_inverter`, `vsb_substructure` | PVModule (21), Inverter (23), Substructure (21) Y | PV supplier catalogues (a catalogue row may need approval: Request Module Permission flow) | none | `pm/generators` R |
| `vsb_pvmoduletypeinproject`, `vsb_invertertypeinproject`, `vsb_substructuretypeinproject` | PVModule... TypeInProject (35 / 31 / 28) Y | PV module, inverter, substructure chosen for a project; carry `Request Permission State` (pending, approved, declined, canceled) | `vsb_project`; binds `vsb_PVModule`, `vsb_Inverter`, `vsb_Substructure` | `pm/generators` R/W |
| `vsb_storagetypeinproject`, `vsb_hydrogentypeinproject`, `vsb_substationtypeinproject` | (24 / 23 / 23) Y | Storage, hydrogen, substation chosen for a project | `vsb_project` (not verified in detail) | `pm/generators` R/W |
| `vsb_storage`, `vsb_hydrogen`, `vsb_substation` | Storage (20), Hydrogen (20), Substation (20) N | Catalogues for the three above; not registered, so not read | not verified | none |
| `vsb_devicetypesinproject` | DeviceTypesInProject (19) Y | Bridge: which type (`vsb_typeinprojectid`) a cost belongs to. OPEX costs point to it (`vsb_devicetypeinproject`) | `vsb_typeinprojectid` (generator or PV type row) | `pm/generators`, OPEX, `cost/costing` (periodWrites.ts) |
| `vsb_devicecost` | Device Cost (21) Y | Cost items per device | not verified | `pm/generators` (generators.ts) |

### 2.11 Production and energy yield

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_energyyield` | Energy Yield (36) Y | A yield assessment (type WTG = 100, PV = 200; internal or external) with P50/P75/P90 values | `vsb_project` | `pm/production` R/W; read by `pm/revenues` |
| `vsb_pvseasonalityvalues` | PV Seasonality Values (32) Y | Monthly seasonality; used for WTG as well (despite the name) | `vsb_pvenergyyield` (to `vsb_energyyields`) | `pm/production` R/W |
| `vsb_pvnegativeprices` | PV Negative Prices (23) Y | Negative-price hours per period; also used for WTG | `vsb_pvenergyyield` | `pm/production` R/W |
| `vsb_energyyieldgenerator` | Energy Yield Generator (19) N | Not used by the code | not verified | none |

### 2.12 Planning, grid, team

| Logical name | Display (attrs) / Reg | Purpose | Key lookups (verified) | Screens |
|---|---|---|---|---|
| `vsb_projectplanning` | Project Planning (31) Y | Planning facts of a project (one row per project) | `vsb_project` (src/data/planning.ts L69) | `pm/planning` R/W; `pm/generators` W |
| `vsb_permit` | Permit (23) Y | Permits of a project's planning row (date type plan or actual) | `vsb_projectplanning` (planning.ts L103) | `pm/planning` R/W |
| `vsb_aquisitionstatus` | Aquisition Status (23) Y | Land acquisition status per type (secured, required, percentage) | `vsb_projectid` (planning.ts L153) | `pm/planning`, `pm/grid-operator` |
| `vsb_aquisitiontype` | Aquisition Type (21) Y | Master list of the above (in personam, in rem) | none | `pm/planning` R |
| `vsb_gridoperator` | Grid Operator (29) Y | Grid connection data (one row per project) | `vsb_projectid` (src/data/gridOperator.ts L34) | `pm/grid-operator` R/W |
| `vsb_projectmembers` | Project Members (23) Y | People on a project and their position (17 positions; project manager 952850006, deputy 952850007) | `vsb_project`; bind `vsb_Member` (to `aadusers`), `vsb_ProjectDescription` | `pm/team` R/W (src/data/team.ts) |
| `vsb_projectmemberdescriptions` | Project Member Descriptions (19) Y | Role descriptions for members | none | `pm/team` R |

### 2.13 Master data and standard assumptions (admin-owned)

| Logical name (attrs) Reg | Display | Purpose | Screens |
|---|---|---|---|
| `vsb_milestonesstandardassumptions` (29) Y | Milestones Standard Assumptions | Average duration and success rate per milestone and country. The row Name is the type (`average duration [months]`, `success rate [-]`) (dataverseNames.ts `MILESTONE_ROW_NAME`) | `admin/admin-milestones` W; `pm/milestones` R (milestoneDurations.ts) |
| `vsb_assumptionslocaltaxgermany`, `vsb_assumptionslocaltaxfrance` (25 / 22) Y | Local tax assumptions | Local trade tax data for Germany and France | `pm/general-data` R (generalData.ts) |
| Standard-contract templates | see 2.4 (BoP), 2.5 (CAPEX), 2.6 (OPEX, Land Lease), 2.3 (checklists, gates) | Admin tables that seed project data | admin screens |

System tables registered in `power.config.json` that are not in the 83: `systemuser` (current user), `team`, `role` (user's roles; src/data/currentUser.ts), `businessunit` (owner bind), `transactioncurrency` (currency lookups), `aaduser` ("Microsoft Entra ID", virtual table over Entra; the people picker), `environmentvariablevalue` / `environmentvariabledefinition` (settings, section 5). `systemuser`, `team`, `role` are read for the header and permission hints (src/data/currentUser.ts); the exact use of each is not verified beyond that file.

### 2.14 Fabric sync and not used by this app

| Logical name (attrs) Reg | Display | Purpose | Screens |
|---|---|---|---|
| `vsb_fabricsyncjob` (27) Y | Fabric Sync Job | Tracks Dataverse-to-Fabric sync jobs. Milestones shows "Currently recalculating" while a job for the project is In Progress or Importing | `pm/milestones` R (src/data/milestones.ts L312) |
| `vsb_fabricjobtype` (21) Y | Fabric Job Type | Job type list; the code looks up the type named "Project Milestones changed" and remembers its id for 30 minutes (`JOB_TYPE_MEMO_MS`) | `pm/milestones` R |
| `vsb_analyticsappexplainusers` (20) N | Analytics App Explain Users | Belongs to the separate Analytics app. Not used | none |
| Others marked N above | | Not registered, no code reference | none |

Not in the catalogue: `adx_inviteredemption`, `adx_portalcomment`, `chat`, `msdyn_flow_approvalresponse`, `workflow` (platform tables from the export; not used by the code).

## 3. Key relationships (text diagrams)

Arrow = "points to" (a lookup column on the left table). Verified from binds and `_..._value` reads in `src/data/`; exceptions are marked.

```
COUNTRY (vsb_country) <-- vsb_country -- PROJECT (vsb_project) -- vsb_clusterstate --> PROJECT STATE (cluster)
   ^                                        ^   |
   | area                                   |   +-- vsb_projectmanager, vsb_deputyprojectmanagerentra --> aadusers (Entra)
 COUNTRY AREA                               |
                                            | (every project-scoped row carries vsb_project + owning business unit)
```

**Contracts and costs**

```
PROJECT <-- vsb_project -- BoP PROJECT CONTRACT (vsb_bopprojectscontracts) -- vsb_bopstandardassumptioncontract --> BoP STANDARD ASSUMPTION
                              ^                         ^
                              |                         +-- BoP DEVCO COST (vsb_bopcontract; vsb_account --> CAPEX ACCOUNT)
                              +-- BoP PAYMENT TARGET (vsb_bopprojectcontract; payment date = free text)

PROJECT <-- vsb_project -- CAPEX PROJECT CONTRACT -- vsb_account --> CAPEX ACCOUNT (tree: vsb_parentaccount, self)
                              |   `-- vsb_linkedcluster --> project state;  vsb_capexstandardassumptioncontract --> standard template
                              +<-- vsb_contract -- CAPEX COST (one row per month)
                              +<-- vsb_capexcontract / vsb_capexcost -- CAPEX COMMENT (vsb_parentcomment, vsb_rootcomment: thread)
```
(ProjectCosts-CodeApp/src/data/contracts.ts, costBook.ts, capexWrites.ts; ProjectDocs/reference/dataverse-attributes.json)

**Checklist, gates and approvals** (partly verified)

```
PROJECT STATE (cluster) <-- vsb_clusterstate -- PROJECT STATE TRACKING (vsb_project)        one row per project and cluster
PROJECT STATE (cluster) <-- vsb_clusterstate -- PROJECT CHECKLIST (vsb_project)             project's copy of the tasks
PROJECT CHECKLIST --bind vsb_ProjectDefaultCheckListId--> PROJECT DEFAULT CHECKLIST (template)
PROJECT DEFAULT CHECKLIST --vsb_associatedcountryandtechnology--> CHECKLIST COUNTRY AND TECHNOLOGY (scope)
PROJECT DEFAULT APPROVALS (gate templates) / CHECKLIST DEFAULT APPROVALS (task approval templates): participants --> aadusers
Approvals themselves are created by cloud flows (section 5.1), not by the code app.
```
(src/data/checklist.ts, adminGatesApprovals.ts). The exact lookup from a tracking row to the gate template is not verified.

**Land Lease**

```
LAND LEASE SUBACCOUNT <-- vsb_subaccount -- LAND LEASE PROJECT COST (vsb_project, vsb_currency)
LAND LEASE PROJECT COST <-- vsb_projectcost -- LAND LEASE PERIOD (up to 9)
LAND LEASE PROJECT COST <-- vsb_projectcost -- ALLOCATION WTG -- vsb_generatorinproject --> GENERATOR IN PROJECT (one turbine)
```
Account level: `vsb_landleasesubaccount.vsb_account` exists; its target (`vsb_landleaseaccount`) is not registered in the code app (not verified).
(src/data/landLease.ts; ProjectDocs/reference/dataverse-attributes.json)

**OPEX**

```
OPEX ACCOUNT <-- vsb_account -- OPEX SUBACCOUNT <-- vsb_subaccount -- OPEX PROJECT COST (vsb_project, vsb_currency)
OPEX PROJECT COST --vsb_parentcost--> OPEX PROJECT COST (period chain, self)
OPEX PROJECT COST --vsb_devicetypeinproject--> DEVICE TYPES IN PROJECT --vsb_typeinprojectid--> generator-type or PV-type row
```

**Revenue**

```
PROJECT <-- vsb_project -- PROJECT REVENUE <-- vsb_revenuecontract -- INDIVIDUAL HEDGE VOLUME (only hedge type 3)
PROJECT <-- vsb_project -- BALANCING PRICE
PROJECT <-- vsb_project -- ENERGY YIELD <-- vsb_pvenergyyield -- SEASONALITY VALUES / NEGATIVE PRICES
```

**Financing**

```
PROJECT <-- vsb_project -- FINANCING INPUT -- vsb_financingcategory --> FINANCING CATEGORY
FINANCING INPUT <-- vsb_financinginput -- REPAYMENT AMOUNT   (tranche, profile "Individual")
FINANCING INPUT <-- vsb_financinginput -- STEP-UP MARGIN
```
(src/data/finance.ts, financeBulk.ts). Binds `vsb_FinancingInput` and `vsb_FinancingCategory` are in the write code; which child table takes which bind is not verified in detail.

**Generators**

```
GENERATOR (catalogue) <-- bind vsb_Generator -- GENERATOR TYPE IN PROJECT (vsb_project) <-- type bind -- GENERATOR IN PROJECT (a turbine)
PV MODULE / INVERTER / SUBSTRUCTURE (catalogues) <-- binds -- PV/INVERTER/SUBSTRUCTURE TYPE IN PROJECT
DEVICE TYPES IN PROJECT: vsb_typeinprojectid --> the type row (used by OPEX costs)
```
(src/features/pm/generators/plans.ts, rulesCore.ts; src/data/generators.ts)

## 4. Fabric SQL sources

Fabric SQL (a data warehouse fed from Dataverse) holds assumption tables. The code app registered five as connector data sources in decision D54 (ProjectDocs/app-docs/02-OPEN-DECISIONS.md, "D54").

| Data source | Table (value in DEV) | Environment variable that sets the table name | Read by | Screens |
|---|---|---|---|---|
| `assumptionsdebt` | `[dbo].[AssumptionsDebt]` | `vsb_AssumptionsDebtSQL` | `listDebtAssumptions` (src/data/finance.ts) | `pm/finance` |
| `assumptionsbanks` | `[dbo].[AssumptionsBanks]` | `vsb_AssumptionsBanksSQL` | `listBanks` (finance.ts) | `pm/finance` (bank picker) |
| `assumptionskfwtranche` | `[dbo].[AssumptionsKfWTranche]` | `vsb_AssumptionsKfWTrancheSQL` | `listKfwTranches` (finance.ts) | `pm/finance` (KfW picker) |
| `assumptionsrevenue` | `[dbo].[AssumptionsRevenue]` | `vsb_AssumptionsRevenuesSQL` | `listRevenueAssumptions`, `listStandardRevenueAssumptions` (src/data/milestones.ts, production.ts) | `pm/milestones`, `pm/production`, `pm/revenues` |
| `assumptionsbopcontracts` | `[dbo].[AssumptionsBoPContracts]` | `vsb_AssumptionsBoPContracts` | not read by the code: registered only. Contracts reads the Dataverse copy instead (D2, src/data/contracts.ts) | none |

(ProjectCosts-CodeApp/power.config.json; D54)

How the binding works:

| Item | Detail |
|---|---|
| Connection | Connection reference `vsb_VSBCloudFabricSQL` ("VSBCloud - Fabric SQL", connector `shared_sql`), auth `oauthSP` (power.config.json; D54). No credential is stored in the repo. |
| Server and database | Two environment variables, `vsb_FabricSQLServer` (the Fabric warehouse endpoint) and `vsb_FabricSQLDatabase` (DEV: `Lakehouse_Gold`). |
| `datasetOverride` | In `power.config.json`, `datasetOverride.environmentVariableName` = `"vsb_FabricSQLServer,vsb_FabricSQLDatabase"`. It was added by hand because the CLI only records the dataset it resolved at add time, so a second environment would otherwise still point at DEV's server. Table names use `tableNameOverride` with the variables above. |
| Status of the override | D54 open item 1: the comma-pair override is not proven at runtime in a second environment; no Microsoft sample shows it. Treat it as "to be checked on every new environment". Whether it was later proved is not verified in the files read. |
| Solution | The code app is a component of the unmanaged solution `VSBCloud` since D55. On import, set the variables' values and the connection for `vsb_VSBCloudFabricSQL` in the target environment (D54, D55). |
| Read only | The generated services also expose create, update and delete, but the canvas policy allows `get` only. Code must only read (D54 open item 4). |
| Delay | Fabric lags Dataverse by `vsb_FabricSyncDelayMinutes` (a Dataverse variable named in the code comment; its value is not verified) (src/data/contracts.ts L344). Do not expect a just-saved Dataverse row to be in a Fabric read. |
| Country matching | Fabric `country` is text. The code compares case-insensitively with trimmed spaces (D109) and re-checks the rows after the server filter (finance.ts `listDebtAssumptions`). Italy reads every `Italy*` row (milestones.ts). |

Fallback behaviour:

| Screen | If the Fabric read is loading or fails |
|---|---|
| Finance | While the debt read loads or has failed, `seedsAllowed` is false: no seed built from Fabric is written from empty rows. Bank and KfW pickers fall back to one empty array (src/features/pm/finance/hooks.ts header and `useBanks`). |
| Revenues, Production, Milestones | The panel stays empty. Revenues has no error line for a failed Fabric read; D57 records this as open (02-OPEN-DECISIONS.md). |
| Contracts | Not affected: it reads Dataverse (D2). |

## 5. Other integrations

### 5.1 Cloud flows (src/data/flows.ts)

All seven are solution-aware instant flows with the Power Apps V2 trigger, called only through `src/data/flows.ts` (one place maps canvas arguments to the trigger fields). Each call prints a `[VSB] DATA execute flow` line with time and outcome, never the payload. Detail: ProjectDocs/app-docs/16-PM-FLOWS-IN-THE-CODE-APP.md.

| Flow display name | Used for | Screen |
|---|---|---|
| Perform Common Request of Check List Approval | Start an approval on a checklist task | `pm/checklist` |
| Perform Common Request of Gate Approval | Start a gate approval | `pm/checklist`, `pm/general-data` |
| Perform Request of Gate Approval Cancellation | Cancel a gate approval | `pm/checklist`, `pm/general-data` |
| Perform Request of Check List Approval Cancellation | Cancel a checklist approval | `pm/checklist` |
| Request Module Permission | Ask for approval of a new PV module, inverter or substructure; the flow writes the Pending state and later Approved or deletes the row | `pm/generators` (D97) |
| Request permission cancellation | Cancel that request | `pm/generators` |
| Get Azure Maps SAS Token | Returns a short-lived map token | `pm/general-data` (map) |

Each flow has a `shared_logicflows` connection reference in power.config.json. The approvals send real mail, Teams cards and approvals; do not start one in a smoke test without the test plan in 16-PM-FLOWS-IN-THE-CODE-APP.md section 7 (CONVENTIONS.md, push checklist step 5). Creating the Teams and SharePoint site for a new project is done server-side when the project row is created; the code app calls nothing (flows.ts header; src/features/pm/general-data/hooks.ts).

### 5.2 Azure Maps

| Item | Detail |
|---|---|
| Purpose | The map on Project General Data (lazy-loaded). |
| Token | `src/platform/azureMapsToken.ts` calls the flow "Get Azure Maps SAS Token". The flow asks Azure Resource Manager `listSas` on the Maps account, as the service account, signed by a managed identity. The app stores no key. |
| Cache | Memory plus `localStorage`; refresh 10 minutes before expiry only while a map is on screen; one flow call is shared by parallel requests; after a failure the same error is returned for a short time to avoid one flow run per map tile. |
| Environment variables | Flow side: `vsb_AzureMapsSubscriptionId`, `vsb_AzureMapsResourceGroup`, `vsb_AzureMapsAccountName`, `vsb_AzureMapsPrincipalId`, `vsb_AzureMapsSasTokenHours` (12), `vsb_AzureMapsSasMaxRatePerSecond` (50); connection reference `vsb_AzureMapsSasArm`. |
| Open at writing | Document 18 states the service account needed the Azure Maps Contributor role (requested 6 Nov 2026, "not yet assigned" then); the current state is not verified. |

(ProjectDocs/app-docs/18-AZURE-MAPS-IN-THE-CODE-APP.md)

### 5.3 Application Insights

| Item | Detail |
|---|---|
| Module | `ProjectCosts-CodeApp/src/appInsights/` (`appInsights.ts`, `sanitize.ts`, `diagnostics.ts`). |
| Switch | Environment variable `vsb_ApplicationInsightsConnectionString`; empty or missing = telemetry off. Each environment can use its own resource. |
| Sends | Dataverse calls as dependencies, the platform's session-load summary and time to interactive, every `trace()` entry as trace or exception, page views per screen. SDK's own fetch and XHR tracking is off; query strings are stripped (`sanitize.ts`). |
| Console | Lines printed only if the console gate is open (not Prod). |

### 5.4 Entra and people

| Use | How |
|---|---|
| People picker (project manager, deputy, team members, gate participants, portfolio manager) | The virtual table `aaduser` (entity set `aadusers`, "Microsoft Entra IDs"), searched on display name, given name, surname and mail (src/data/adminGatesApprovals.ts L154; `useEntraPeople` in src/features/pm/general-data/hooks.ts). |
| Office 365 Users | The canvas used `Office365Users.UserProfile`. The code app has no such connector; DIVERGENCE D25: the person comes from `aadusers` by id (general-data/hooks.ts L160; team/rules.ts L377). |
| Signed-in user | `systemuser` (full name, mail) plus `aadusers` (company name) (src/data/currentUser.ts). The host context's display name differs from the Dataverse one, so the badge uses Dataverse. |

### 5.5 SharePoint, Teams, InfoCenter, Power BI and other links

| Item | Where stored | Handling |
|---|---|---|
| Project SharePoint and Teams links | Text columns `vsb_sposharepointurl`, `vsb_spoteamsurl` on `vsb_project` (src/features/pm/project-main/rules.ts) | Opened only if `isOpenableUrl` accepts `http:` or `https:` (src/domain/url.ts; R-9, D132). |
| InfoCenter | Environment variable `vsb_VSBCloudInfoCenterUrl` (src/data/project.ts, src/App.tsx) | Header link "VSB Cloud InfoCenter". |
| Other environment variables read at start | `vsb_AppVersion`, `vsb_EnvironmentName`, `vsb_ProjectManagementAppID`, `vsb_VSBcloudControllingApprovalGroup`, `vsb_PrimarilyApprovalGroupID`, `vsb_AnalyticsAppID`, `vsb_PowerBIDashboardLink`, `vsb_ProjectOverviewPowerBIReportID`, `vsb_PortfolioOverviewPowerBIReportID`, `vsb_PowerBITenantID`, `vsb_ApplicationInsightsConnectionString` | Read in two queries from `environmentvariablevalue` filtered by definition schema name (src/data/project.ts `ENV_VAR_NAMES`). `vsb_EnvironmentName` = `Prod` silences the console. |

## 6. Data rules every developer must know

| Rule | What it means | Source |
|---|---|---|
| Owning business unit on create | Every create on a project-scoped table writes `owningbusinessunit@odata.bind: /businessunits(<id>)`, the project's business unit. Omitting it never errors; the row becomes invisible to colleagues in another business unit. | CONVENTIONS.md rule 4; src/data/odata.ts (`OWNING_BU_BIND`, `owningBusinessUnitBind`) |
| D158 owner-bind guard | `ownerBindProblem` checks a whole plan before anything is sent: a create (or a row of a bulk create) that binds to `/vsb_projects(` but carries no owner bind refuses the plan; nothing is saved. Switch `OWNER_BIND_GUARD.refuseCreateWithoutOwner` (default true). Tables not bound to a project (admin tables, the project itself) are not touched. | src/data/ownerBindGuard.ts; 02-OPEN-DECISIONS.md D158 |
| Bind forms | Write with `<Lookup>@odata.bind: "/<entityset>(<guid>)"`; read with `_<lookup>_value`. Never write `_x_value`. Use `bind` / `bindPath` from odata.ts. | CONVENTIONS.md rule 4; odata.ts |
| Date-only values | Format from local parts with `dateOnly` (src/domain/dates.ts, re-exported by odata.ts). `toISOString().slice(0,10)` stores the previous day east of UTC (India, the Netherlands). | CONVENTIONS.md rule 18 |
| Free-text payment date (D7) | `vsb_paymentdate` on `vsb_bopcontractspaymenttargets` is text `MM/YYYY`, parsed by regex. It cannot be sorted or reported on in Fabric without parsing. A real date column is a schema decision with a data migration; proposed as post-go-live. | 02-OPEN-DECISIONS.md D7; decisions/17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md |
| Status filters | Reads use `statecode eq 0` (`ACTIVE`) in many places. The canvas often has no state filter and lists inactive rows too. D45 G2 (23 Nov 2026): Overview and the session project read, and the CAPEX contract and cost reads, now include inactive rows as the canvas does. D101: contracts, accounts, sub-accounts, costs and assumptions still filter active only, kept as a product question. Check the module before assuming. | D45, D101 in 02-OPEN-DECISIONS.md; src/data/projects.ts |
| Row ceilings (R-10) | `fetchAll` reads 500 rows a page and fails (D157) after 50 pages, rather than return a short list. `@odata.count` is capped at 5,000 by the platform, so a counted total above that reads exactly 5,000. The canvas capped lists at 2,000 rows without telling the user. | src/data/client.ts; KNOWN-RISKS-AND-DECISIONS.md R-10 |
| Page size | Overview pages travel as `maxPageSize`, never `$top`; the page count is `RoundUp(TotalRows / 200)` as in the canvas; Next follows the skip token (D41 to D45). | KNOWN-RISKS-AND-DECISIONS.md |
| Non-transactional saves (D6) | The SDK has no changeset. A contract save is three requests (contract, delete DevCo links, create new links); any later request can fail and leave a half-saved state. Same for CAPEX standard contracts, Add Cost from Table, Land Lease and OPEX chains. A Dataverse custom API is the documented fix; not built. | D6, D51 in 02-OPEN-DECISIONS.md |
| Add Cost from Table bulk save | Each 500-row chunk of `CreateMultiple` / `UpdateMultiple` is all-or-nothing; the whole save is not. After a partial failure the code re-reads the touched contracts and corrects totals. New rows keep their ids across a retry. `power.config.json` must keep its `environment_<id>` entry or the bulk action answers HTTP 501. | D51; CONVENTIONS.md rule 9 |
| Deletes | Go through `deleteRecord` (checks the result) or the strict variants; the generated `delete()` swallows failures. A 404 on delete counts as already gone. | CONVENTIONS.md rule 14; client.ts |
| Deleting a contract in Add Cost from Table | Removes the contract's whole cost history (`CANVAS_PARITY_DELETION = true`), the client's confirmed choice. Do not "clean up" this flag. | KNOWN-RISKS-AND-DECISIONS.md |
| Fabric sync delay | Fabric copies lag Dataverse (`vsb_FabricSyncDelayMinutes`). Milestones shows "Currently recalculating" while a `vsb_fabricsyncjob` of type "Project Milestones changed" is In Progress or Importing. | src/data/milestones.ts L312; contracts.ts L344 |
| Option-set values | Most start at 952850000, but not all: hedging type 1/2/3, capex comment type 1/2, yield type 100/200, BoP contract type 128470001. Always use the `CHOICE*` constants; never type a number. | dataverseNames.ts |
| Concurrency | No optimistic-concurrency check between two users or tabs (R-12). A save panel is a snapshot from when it opened. | KNOWN-RISKS-AND-DECISIONS.md |
| Permissions (D1) | The SDK cannot read a user's rights, so buttons are not greyed; the server refuses and a 403 becomes a message. | 02-OPEN-DECISIONS.md D1 |

## 7. Where to look

| Concern | Path |
|---|---|
| Registered tables, flows, Fabric bindings | ProjectCosts-CodeApp/power.config.json; `npm run check:power`; ProjectCosts-CodeApp/.power/schemas/appschemas/dataSourcesInfo.ts |
| Generated services and models | ProjectCosts-CodeApp/src/generated/services, src/generated/models |
| Read, page, delete helpers | ProjectCosts-CodeApp/src/data/client.ts |
| Filters, binds, dates | ProjectCosts-CodeApp/src/data/odata.ts, src/domain/dates.ts |
| Error handling | ProjectCosts-CodeApp/src/platform/errors.ts |
| Entity-set names, option sets | ProjectCosts-CodeApp/src/data/dataverseNames.ts; ProjectDocs/reference/dataverse-entities.json, dataverse-attributes.json |
| Table list with attribute counts | ProjectDocs/app-docs/delivery-docs/_data/tables.csv; table security: ProjectDocs/app-docs/delivery-docs/_data/role-matrix.csv |
| Owner bind and guard | ProjectCosts-CodeApp/src/data/ownerBindGuard.ts, src/data/executePlan.ts |
| Write plans, bulk writes | src/data/writePlan.ts, runPlan.ts, executePlan.ts, bulkWrites.ts, bulkSend.ts |
| Project Overview and paging | src/data/projects.ts, countedPage in client.ts |
| Contracts (BoP) | src/data/contracts.ts, src/features/cost/contracts |
| CAPEX/DEVEX and Add Cost | src/data/capexWrites.ts, addCostSheet.ts, addCostSheetBulk.ts, costBook.ts, comments.ts |
| OPEX and Land Lease | src/data/periodWrites.ts, landLease.ts, opexCatalog.ts, src/features/cost/periods |
| Checklist, gates, state tracking | src/data/checklist.ts, checklistBulk.ts, generalData.ts, adminGatesApprovals.ts |
| Finance and Fabric SQL | src/data/finance.ts, financeBulk.ts, src/features/pm/finance/hooks.ts |
| Revenues, production, milestones | src/data/revenues.ts, production.ts, milestones.ts |
| Generators and plant catalogues | src/data/generators.ts, generatorsBulk.ts, generatorCatalogueCache.ts |
| People, current user | src/data/currentUser.ts, team.ts; adminGatesApprovals.ts (Entra search) |
| Environment variables | src/data/project.ts (`ENV_VAR_NAMES`) |
| Cloud flows | src/data/flows.ts; ProjectDocs/app-docs/16-PM-FLOWS-IN-THE-CODE-APP.md |
| Azure Maps | src/platform/azureMapsToken.ts; ProjectDocs/app-docs/18-AZURE-MAPS-IN-THE-CODE-APP.md |
| Application Insights | src/appInsights/ |
| Console trace | src/platform/requestLog.ts, consoleGate.ts |
| Decisions, risks | ProjectDocs/app-docs/02-OPEN-DECISIONS.md (D1 to D165); ProjectDocs/app-docs/delivery-docs/decisions/17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md; ProjectDocs/instructions/KNOWN-RISKS-AND-DECISIONS.md |
| Conventions | ProjectDocs/instructions/CONVENTIONS.md |

All `src/...` paths in this appendix are under ProjectCosts-CodeApp/.
