# Contracts screen: server-side picture, DEV data shape and test-case coverage

Prepared 2 Dec 2026. Read-only: no repo file, commit or Dataverse row was changed. DEV data was read with `pac org fetch`
(profile `ServiceAccount_DEV` -> `VSBCloud_Dev`, confirmed `*` on `pac auth list`), aggregate counts and names only; no GUIDs recorded.
Sources: `ProjectDocs/_extracted/msapp/projectcosts/Src/Contracts Screen.pa.yaml`, `ProjectDocs/_extracted/VSBCloud/customizations.xml`
(solution 1.21.709), `Workflows/*.json`, `ProjectDocs/migration-plans/04-flow-inventory.md`, `ProjectCosts-CodeApp/src/data/contracts.ts`,
`src/features/cost/contracts/{rules,hooks}.ts`, `ProjectDocs/test-cases/Cost/FT-CONTR-*.xlsx`.

---------------------------------------------------------------------------------------------------

## TASK 1. Tables and columns

The canvas screen is the BoP (balance-of-plant) Contracts screen. It has no `.Run(` call (0 hits) and no Dataverse custom action.

### 1.1 Tables

| Canvas data source | Logical name / entity set | Canvas use | Code app module |
|---|---|---|---|
| `BoP Projects Contracts` | `vsb_bopprojectscontracts` / `vsb_bopprojectscontractses` | READ (OnVisible Filter by project), CREATE/UPDATE (`Patch`, 2 panels), DELETE (`Remove`) | `data/contracts.ts` (`listContracts`, `saveContract`, `deleteContract`) |
| `BoP Contracts Payment Targets` | `vsb_bopcontractspaymenttargets` / `vsb_bopcontractspaymenttargetses` | READ (per card), CREATE/UPDATE (`Patch`), DELETE (`Remove`) | `listPaymentTargets`, `savePaymentTarget`, `deletePaymentTarget` |
| `BoP Contracts DevCo Costs` | `vsb_bopcontractsdevcocosts` / `vsb_bopcontractsdevcocostses` | READ (which account is used by which contract), CREATE (`Patch(Defaults)` per ticked account), DELETE (`RemoveIf` per contract) | `listDevCoLinks`, `replaceDevCoLinks` (D120 diff write) |
| `CAPEX Account Lists` | `vsb_capexaccountlist` / `vsb_capexaccountlists` | READ ALL states, no filter (the picker tree under parent number `00001`, excluding `10006`) | `listCapexAccounts({includeInactive})` |
| `CAPEX Project Contracts` | `vsb_capexprojectcontract` / `vsb_capexprojectcontracts` | READ, filter Project and `Cost Type = DevCo` (952850001). Only `Account` and `Total Cost` are used | `listDevCoCapexContracts` |
| `CAPEX Costs` | `vsb_capexcost` / `vsb_capexcosts` | READ, rows whose `Contract` is in the DevCo CAPEX contracts and not SPV; `Name`, `Month`, `Year`, `Cost`, `Contract` | `listCapexCostRows` |
| `Assumptions BoP Contracts` (Fabric SQL connector, columns `countryname, technology, contracttype, marginvalue, margin, margintype`) | NOT Dataverse | READ, margin seed for a new Development/Construction contract | DIVERGENCE (D2): code reads Dataverse `vsb_bopcontractsstandardassumptions` / `...ses` (`findBopStandardAssumptions`, oldest ACTIVE row per type) |
| `gblSelectedProject` (project row) and its country | `vsb_project`, `vsb_country` | READ: `Project ID` (`vsb_name`), `Project Start Date` (`vsb_projectstartdate`, drives the Payment Date check; code falls back to `vsb_startdate`), `Technology`, `Country`, owning business unit (`Besitzer (Unternehmenseinheit)` = `owningbusinessunit`), `ISO Currency Code` (`vsb_country.vsb_isocurrencycode`) | `data/project.ts`, `loadProjectExtras` |
| `Environment`/choice sets | `BoP Contract Types`, `Closing Date Type`, `Total Costs Type`, `Contract Margin Type`, `Margin (BoP Projects Contracts)`, `Is Standard Contract (BoP Projects Contracts)`, `Cost paid type` | local option sets | `rules.ts` constants |

Nothing else is written. The screen never writes `vsb_project`, CAPEX tables or the standard-assumption table.

### 1.2 `vsb_bopprojectscontracts` (contract). Written by Save (two payloads)

Source for lengths/ranges: `customizations.xml` attribute definitions (the reference JSON has no lengths). Decimal accuracy is 2 everywhere.

| Canvas display name | Logical name | Type | Required | Server constraint | Canvas-side limit (stricter) |
|---|---|---|---|---|---|
| Name (primary) | `vsb_name` | nvarchar, AUTONUMBER format `BOP--{SEQNUM:8}` | none | max 850 | Written as `BoP-<Project ID>-<Description>` (Dev/Constr, untrimmed in canvas, trimmed in code) or `BoP RC-<Project ID>-<…>` (Rights; canvas suffix reads the wrong box, so effectively `BoP RC-<id>-`) |
| Project | `vsb_project` | lookup -> `vsb_project` | none | **cascade delete from project** | bind `vsb_Project@odata.bind: /vsb_projects(<id>)` |
| Description | `vsb_description` | nvarchar | none | max 512 | required in UI, trimmed; no canvas MaxLength |
| Contract Types | `vsb_contracttypes` | picklist | none | 952850000 None, 952850001 Development, 952850002 Construction, 952850003 Project Rights (default -1) | set from the Add command |
| Closing Date | `vsb_closingdate` | date-only | none | DateOnly behaviour | required in UI; written with local parts (`dateOnly`) |
| Costs Until Closing Date [EUR] | `vsb_costsuntilclosingdate` | picklist `vsb_closingdatetype` | none | 952850000 None, 952850001 Plan, 952850002 Actual | |
| Costs Until Closing Date Plan / Actual | `vsb_costsuntilclosingdateplan` / `...actual` | **int** | none | 0..2,147,483,647 | whole number 0..1,000,000,000; the non-selected half is written Blank |
| Costs After Closing Date [EUR] (+Plan/Actual) | `vsb_costsafterclosingdate`, `...plan`, `...actual` | picklist (same set), int, int | none | same | same |
| Total Costs Type [EUR] | `vsb_totalcoststype` | picklist | none | 952850000 None, 952850001 Calculated, 952850002 Overwrite | |
| Total Costs Calculated / Overwrite | `vsb_totalcostscalculated` / `vsb_totalcostsoverwrite` | **int** | none | 0..2,147,483,647 | 0..1,000,000,000, whole; other half Blank |
| Margin | `vsb_margin` | bit | none | | Yes/No radio |
| Margin Type | `vsb_margintype` | picklist `vsb_contractmargintype` | none | 952850000 Percentage, 952850001 Fixed Value | Blank when Margin = No |
| Margin Percentage | `vsb_marginpercentage` | decimal(2) | none | 0..100 | **one** decimal, 0..100 |
| Margin Fixed Value | `vsb_marginfixedvalue` | decimal(2) | none | 0..2,147,483,647 | two decimals, 0..1,000,000,000 |
| Total cost of contract [EUR] | `vsb_totalcostofcontract` | decimal(2) | none | 0..100,000,000,000 | read-only, rounded UP to whole; Rights panel: integer, range text 0..10,000,000 is never shown (CONTR-090, accepted) |
| Comment | `vsb_comment` | nvarchar | none | max 512 | MaxLength 255, trimmed |
| Is Margin Standard Assumption? | `vsb_ismarginstandardassumption` | bit | none | | `locIsStandardAssumtions` |
| Is Standard Contract | `vsb_isstandardcontract` | bit | none | | ALWAYS written No by Save (so editing a plugin-created standard contract drops the flag) |
| BoP Standard Assumption Contract | `vsb_bopstandardassumptioncontract` | lookup -> standard assumptions (RemoveLink on delete) | none | | ALWAYS written Blank() by canvas; code writes nothing |
| Owning Business Unit | `owningbusinessunit` | lookup | none (Owner is systemrequired = caller) | | **CREATE only**, `owningbusinessunit@odata.bind: /businessunits(<project's BU>)` (lower case). Never on update |
| Status | `statecode` | state | | canvas lists all states; code lists `statecode eq 0` (CONTR-005, product decision) | |

The Project Rights Save writes only seven columns: Name, Project, Description, Closing Date, Contract Types, Total cost of contract, Owning BU. Every cost/margin/comment/standard column stays null (confirmed by DEV rows: the 3 Rights contracts have null types).

Alternate keys on this table: none. Duplicate (project, description) pairs are therefore legal.

### 1.3 `vsb_bopcontractspaymenttargets` (period)

| Canvas name | Logical | Type | Required | Constraint | Canvas limit |
|---|---|---|---|---|---|
| Name | `vsb_name` | nvarchar | none | max 850 | `BoP-PT-<contract description>-<period description>` |
| BoP Project Contract | `vsb_bopprojectcontract` | lookup | **required** | **cascade delete from the contract** | bind `vsb_BoPProjectContract@odata.bind: /vsb_bopprojectscontractses(<id>)` |
| Description | `vsb_description` | nvarchar | none | max 256 | MaxLength 55; first period editable, later ones locked to `<base> - n+1` |
| Payment Date | `vsb_paymentdate` | nvarchar | none | **max 8** | `MM/YYYY` text (7 chars), must be >= project start month (day borrowed from the start date) |
| Total Costs Contract | `vsb_totalcostscontract` | decimal(2) | none | 0..100,000,000,000 | actually a PERCENTAGE: one decimal, 0..(100 - other periods) |
| Note | `vsb_note` | nvarchar | none | **max 100** | MaxLength 55 |
| Owning Business Unit | `owningbusinessunit` | lookup | none | | create only |

**Alternate key `vsb_BoPContractDescription` = (`vsb_bopprojectcontract`, `vsb_description`): a payment-target description must be unique per contract.** A duplicate create or edit is refused by Dataverse (DuplicateRecordEntityKey, HTTP 412). Neither the canvas nor `rules.ts` checks it; no test case covers it (gap).

### 1.4 `vsb_bopcontractsdevcocosts` (DevCo link, one per ticked level-3 account)

| Canvas name | Logical | Type | Required | Constraint |
|---|---|---|---|---|
| Name | `vsb_name` | nvarchar | none | max 850; written `<account number>-<account name>` |
| BoP Contract | `vsb_bopcontract` | lookup | **required** | cascade delete from contract. Bind `vsb_BoPContract@odata.bind: /vsb_bopprojectscontractses(<id>)` |
| CAPEX Account | `vsb_account` | lookup | **required** | RemoveLink on account delete. Bind `vsb_Account@odata.bind: /vsb_capexaccountlists(<id>)` |
| BoP Contract Standard Assumption | `vsb_bopcontractstandardassumption` | lookup | none | not written by this screen |
| Owning Business Unit | `owningbusinessunit` | lookup | none | create only |

**Alternate key `vsb_BopContractCAPEXAccount` = (`vsb_account`, `vsb_bopcontract`): one link per account per contract.** Creating a second link for the same pair is refused. The code's `planDevCoLinks` diff avoids this; the canvas avoids it by deleting first (`RemoveIf`) and re-creating (the canvas also runs `RemoveIf` on a NEW contract, where `locSelectedContract` is blank).
`IsDuplicateCheckSupported` = 1 on this table, but the solution contains 0 duplicate-detection rules.

### 1.5 Read-only tables (only what the screen selects)

- `vsb_capexaccountlist`: `vsb_number` (nvarchar 100), `vsb_name` (100, required), `vsb_order` (decimal -1000..1000), `vsb_parentaccount` (lookup), `vsb_accountcategory`. DEV has 71 active + 11 inactive accounts. The picker shows inactive ones too since 23 Nov (canvas reads all states).
- `vsb_capexprojectcontract`: `vsb_account`, `vsb_totalcost` (int), `vsb_project`, `vsb_costtype` (DevCo 952850001, SPV 952850002; the global option set `vsb_costpaidtype`).
- `vsb_capexcost`: `vsb_contract`, `vsb_year` (int), `vsb_month` (global picklist, 1..12), `vsb_cost` (decimal), `vsb_name`.
- `vsb_bopcontractsstandardassumptions` (code only): `vsb_contracttypes`, `vsb_margin`, `vsb_margintype`, `vsb_marginpercentage`, `vsb_marginfixedvalue`, `vsb_country`, `vsb_technology` (Wind 952850000, PV ...01, Hybrid ...02, BESS ...03, Hydrogen ...04, Hydro ...05, Substation ...06).

### 1.6 Rules a regression test must respect (summary)

1. Write `owningbusinessunit@odata.bind` on every CREATE (contract, payment target, DevCo link), never on update; omitted = row invisible to a BU-scoped colleague, nothing errors.
2. Integers: the six cost columns (plan/actual until/after, calculated, overwrite) are `int`, never send decimals. Contract total, margin %, margin fixed, payment % are decimal(2).
3. Server maxima are looser than the canvas ones (Description 512 vs none, Comment 512 vs 255, PT description 256 vs 55, PT note 100 vs 55), so the tester must test the CANVAS limits (UI), not rely on Dataverse to refuse.
4. `vsb_paymentdate` max 8 chars, format `MM/YYYY`.
5. The two alternate keys above (payment target description per contract; account per contract).
6. `vsb_name` on the contract is an autonumber column, but both apps write an explicit name; names are not unique (DEV already has two Rights contracts both named `BoP RC-<id>-`).
7. Date: `Closing Date` is date-only; store local calendar day (rule 18), the day must survive for users east of UTC.
8. A canvas Save never persists the standard link (`Blank()`) or `Is Standard Contract` (always No). Reproduced in code.

---------------------------------------------------------------------------------------------------

## TASK 2. Server-side effects of Contracts writes

Method: read the verified map at the top of `04-flow-inventory.md`, then checked the extract itself: all 17 flows in `customizations.xml` are modern flows (none is a classic workflow, business rule or BPF; 0 duplicate-detection rules); the 15 JSON files under `Workflows/` reference none of `vsb_bopprojectscontracts`, `vsb_bopcontractspaymenttargets`, `vsb_bopcontractsdevcocosts`, `vsb_capexprojectcontract`, `vsb_capexcost` (case-insensitive grep: 0 files); the 14 `SdkMessageProcessingStep` entries were listed.

| Item | Fires when the Contracts screen writes? | What it does / writes | Consequence for the code app |
|---|---|---|---|
| **Cloud flows (15 exported, plus 2 missing)** | NO. The server-triggered ones are on `vsb_projectdefaultchecklists`, `vsb_projectstatetracking`, `vsb_project` only. | n/a | The Contracts code app calls no flow. `020-contracts.md` row CONTR-FX-012 ("LoadDevexCapexCostTotalCapacityTrigger when recalculation is required") is wrong for this screen: that flow fires on `vsb_project` capacity columns (creates a `vsb_fabricsyncjobs` row), which Contracts never writes. Case FT-BR-CONTR-098 pins this. Do not add a flow call. |
| **Missing / blocked flows** | Not relevant to Contracts. `PerformRequestofCheckListApprovalCancellation` (not in export) and the four missing Fabric/standard-assumption flows (`SynchronizeStandardAssumptionCosts`, `ForCountriestriggerFabricrecalculationsforProjects`, `SynchroniseRecalculationCapexStandardCost`, `ForaProjecttriggerFabricDEVEX/CAPEXrecalculation`) belong to PM and Admin screens and are commented out in every canvas caller. | | No blocker for Contracts. |
| **Plugins on the 3 written tables** | NONE registered (14 steps: 9 on `vsb_project`, 1 on `vsb_balancingprice` x2, 1 on `vsb_devexcapexstandardassumptions`, 1 on `vsb_bopcontractsstandardassumptions`, 2 on `vsb_bopcontractsstandardassumptiondevcocosts`). | | A Contracts write triggers no plugin. |
| **Calculated / rollup / formula columns** | NONE on these tables: every attribute has `SourceType` 0; the 5 formula files cover other tables. | | The totals (`vsb_totalcostofcontract`, `...calculated`, split until/after) are computed ONLY on the client by Recalculate (as in the canvas) and must be written by the app. No server will fix a wrong total. |
| **Business rules** | NONE (no category-2 workflow in the solution). | | All validation is client-side. The only server-side refusals are field ranges/lengths, required lookups, the two alternate keys, and security roles. |
| **Relationship cascades (real server behaviour)** | Delete contract: **cascade-deletes its payment targets and its DevCo links** (`CascadeDelete = Cascade`, also assign/share cascade). Delete project: cascade-deletes its contracts (and so on down). Delete CAPEX account: DevCo links to it are un-linked (RemoveLink), not deleted. Delete a BoP standard assumption: contracts' standard link is un-linked. | | The code app deletes only the contract row (`deleteContract`) and must NOT delete the children client-side (the canvas `Remove` does the same). Test FT-BR-CONTR-095 checks the cascade. |
| **`VSB.BoPContractAssumptionDeletion`** (plugin, pre-validation Delete of `vsb_bopcontractsstandardassumptions`) | Not from this screen (Admin Contract screen). | Deletes the template DevCo costs, every project's `vsb_bopcontractsdevcocosts` and every `vsb_bopprojectscontracts` built from that standard assumption. | Risk for the tester: an Admin Contract delete on DEV silently removes project contracts. |
| **`InitialP50StandardBOPContractsCreate`** (async, `vsb_project` Update of `vsb_capexstandardcontractscreated, vsb_capexstandardcostscreated, vsb_initialp50trigger`) | Not from this screen (fires from the PM Production/Generators flag write). | Creates a project's standard BoP contracts (rows with `Is Standard Contract = Yes`, names of the form `BoP-<Project ID>-952850001-<description>`), with their DevCo links. DEV holds 299 such rows (see Task 3). Plugin internals are from the plugin step name and the data shape; the DLL was not opened in this task. | The code app must never create standard contracts or standard DevCo links itself. |
| Dataverse security (role + BU scope) | Yes, for every write | `403` becomes the error banner (D1) | FT-ACC-091..095 (blocked: need one account per role). |

**Must NOT be duplicated client-side:** (1) any flow call or Fabric recalculation trigger; (2) deleting a contract's payment targets or DevCo links (cascade does it); (3) creating or editing standard contracts or standard assumptions; (4) project-level writes (`vsb_project`), which would fire `LoadDevexCapexCostTotalCapacityTrigger` and the COD/construction plugins; (5) re-computing totals on the server side (there is none). Conversely the client MUST write: Owning BU on create, all totals, the DevCo links (canvas rewrites them per Save; code writes the difference, DIVERGENCE D120 §2).

---------------------------------------------------------------------------------------------------

## TASK 3. LIVE DEV data shape (VSBCloud_Dev, 2 Dec 2026, read-only)

Totals: 314 contracts (all `statecode` Active; 0 inactive), 5 payment targets (all active), 678 DevCo links, 1,165 active projects (290 of them have contracts), 7 BoP standard-assumption rows, 71 active + 11 inactive CAPEX accounts, 2,498 DevCo CAPEX project contracts (3,173 SPV, 36 none).

**Contracts per project** (290 projects): 271 have 1, 15 have 2, 3 have 3, 1 has 4. Top projects by contract count: Tanya test 12-11 (4); Tanya Test 26-11 (3); Tanya Test 26-11Cnvas (3); Wirmighausen (3); then 2 each for Eicklingen Repowering West, Elster Repowering, Test SSR - 01-11-2025, Test Project 11-11, Vockenrod II, Harst, Test Cluster Notification, Test Project Poland, 0 Test Lucas, Vockenrod III, Vockenrod I, Kittendorf, Reimershagen, Arnsdorf, Eicklingen Repowering. Note: project names are not unique ("0 Test Lucas" exists twice: Wind/Italy with 2 contracts, PV/Germany with none). Always select by id.

**Contract type / flags** (n = 314):
- Development 308 (299 with `Is Standard Contract = Yes`, 9 No or blank), Construction 3, Project Rights 3. So 299 standard and 15 non-standard.
- `Is Margin Standard Assumption` = Yes on 4 of the 15 non-standard Dev rows; No elsewhere.
- Total Costs Type: Calculated 311, Overwrite 1, blank 2 (the two `test17-11` Rights contracts).
- Margin: Yes 306 (297 Fixed Value, 9 Percentage), No 8. Margin % values present: 10.00 (7), 20.00 (2); margin fixed value 20.00 on about 294 rows (standard seed), a few others (34.00, 2.00, 0.00); none out of canvas range.
- Costs Until / After Closing type: Plan/Plan 310, Actual/Actual 2, blank 2 (the Rights rows).
- Comment: 296 rows hold a 50-character `aaaa...` seed comment (plugin), others `test`, `Test Done`.
- CAPEX DevCo project contracts (read by the screen): depreciation Yes 2,226 / No 269 / blank 3; VAT Yes 2,203 / No 292; distribution Equal 1,353, Individual 1,140, blank 5. These attributes are not edited by Contracts. (Cost type / distribution type / depreciation / VAT do not exist on BoP contracts.)

**Payment targets** (5 rows, 4 contracts, 3 projects): 309 of 314 contracts have zero payment targets (all 1 Wirmighausen Construction "jjj" 11.0%, 1 "0 Test Lucas" Dev "New Contract" 1.0%, 3 on the two "Tanya test 12-11" Rights contracts "test17-11": 34.0% on one, 35.3% + 32.0% = 67.3% on the other). Payment dates 12/2024 .. 12/2029, all valid `MM/YYYY`. No contract exceeds 100%. Descriptions include a double-space/trailing-space variant (`test17-11 - 2 `) so the alternate key treats them as distinct.

**DevCo links**: 646 on Development contracts, 32 on Construction; none on Rights (expected). Contracts with zero links: 3 Rights (legitimate) and 1 Development ("Test Description 102" on project 00 LG), which cannot pass the Save gate (needs >= 1 ticked account) if opened for edit.

**Totals**: `vsb_totalcostofcontract` min 0.00, max 33,013,530.00 (Wirmighausen Dev "ssss"), none negative (the column minimum is 0), none above 1,000,000,000; 2 contracts at 0.00 (Test Project Poland "Poland Contract", 00 LG). By type: Dev 0..33,013,530 (avg 139,790), Construction 1,200..3,500,500, Rights 1,000..1,234,455.

**Names**: longest name 43 chars, longest description 20; 0 descriptions blank or with leading/trailing space; 1 contract name has a trailing space (`BoP-<id>-New Contract ` on 0 Test Lucas: canvas writes the untrimmed description into Name, as documented); 0 names >= 100 chars. Name shapes: 297 `BoP-<id>-952850001-<desc>` (plugin), 3 `BoP-<id>` (id only), 2 `BoP RC-<id>-` (Rights; both on Tanya test 12-11, so a DUPLICATE name), others canvas style. Duplicate (project, description) pairs: 11 projects (10 with `Test Description 102` twice, Tanya test 12-11 `test17-11` twice). The duplicate descriptions are legal (no key on the contract).

**Stored values that would FAIL the canvas validations on Edit/Save**:
- Closing Date blank: 1 (Development contract on project 11111; canvas message "The Contract Closing Date cannot be empty.").
- No DevCo account ticked: 1 Development contract (00 LG).
- Rights contracts: Description non-blank, closing date set, total integer: all pass. They carry null Total Costs Type and null Until/After types (never written by the Rights Save).
- Costs-until type Plan with a blank plan figure: 1 row.
- Out-of-range cost fields (> 1,000,000,000): 0. Margin % outside 0..100 or with 2 decimals: 0. Payment-target percentage above its remaining share: 0. Description over 55 (payment target) or note over 55: 0 observed.
- Payment Date earlier than the project start: not evaluated in bulk (needs the start date per project); Tanya test 12-11 starts 07.11.2026 and its targets are 11/2028+, so they pass.

**BoP standard assumptions in DEV (margin seeding data)**: Germany/Wind: Development x2 (one Fixed Value 20.00 "Test Description 102", one Percentage 10.00 "Test Description 101"; the code takes the OLDEST active row, TS-13), Construction x1 (Percentage 20.00). Poland/Wind: Development x2 (Fixed Value 2.00; one with margin No). France/Wind: Development x1 (margin No). Croatia/PV: Development x1 (margin No). A project in any other country/technology gets no seed. The canvas reads the Fabric SQL mirror instead, which may differ.

### Candidate test projects (names only)

- **Rich: "Tanya test 12-11"** (Wind, Germany, project start 07.11.2026): 4 contracts (2 Development, 2 Project Rights), 3 payment targets (one Rights contract at 67.3%), 22 DevCo links, 11 DevCo CAPEX contracts, a duplicate Rights name, null-type Rights rows, a test-named project. Germany/Wind means margin seeding applies on Add Development and Add Construction. It has no Construction contract: use "Tanya Test 26-11" (2 Dev + 1 Construction, 4 DevCo CAPEX contracts, no targets) or read-only "Wirmighausen" (2 Dev incl. the 33,013,530 one, 1 Construction with a payment target, 15 DevCo CAPEX contracts, 9 DevCo links; this was the Add Cost incident project, so read only) for Construction and big numbers.
- **Small: "Test Project 11-11"** (Wind, Germany, start 12.01.2019): 2 Development contracts (one standard, one "Desc Test" 33,000), no payment targets, 2 DevCo links, 3 DevCo CAPEX contracts; a clean place for create/edit/delete round trips with `PW-` rows. ("Herzberg 01" is the minimal read-only case: 1 standard contract, 1 DevCo link.)

---------------------------------------------------------------------------------------------------

## TASK 4. Existing functional test cases

Files: `ProjectDocs/test-cases/Cost/FT-CONTR-Contracts-2026-11-04.xlsx` (catalogue, all Not Run) and `FT-CONTR-Contracts-Run3-2026-11-06.xlsx` (same 108 cases with run 3 recorded; sheets Read Me, Run 3 Report, Summary, Test Cases, Column Guide, Execution Log, Lookups).

**Catalogue:** 108 cases = 103 FT-BR (FT-BR-CONTR-001..103) + 5 FT-ACC (091..095, one per VSB role). Priority P1 49 / P2 39 / P3 20. Execution mode: Semi-automated 88, Manual 15, Automated 5; 93 "To automate". Areas (Test Category): Validation 21, Calculation 20, Access/Visibility 12, Filter/Search 9, Label parity 8, Edit 8, Create 7, Data persistence 6, Delete 5, Navigation 4, Timezone/Locale 3, Cascade/Dependency 2, Accessibility 2, Flow call 1. 10 cases cite a known-defect ref, 39 a divergence ref; all 108 name a server-enforcement note.

**Run 3 (6 Nov 2026, build RounakDev1 5dfe3eb plus D100 fixes, 5,382 tests green) was NOT a live run**: no sessions, URLs, test project or role accounts; every verdict is by reading the canvas YAML and code, plus the unit suite.
- First pass: PASS 45, FAIL 46, AMBIGUOUS 1, NEEDS-LIVE-RUN 11. After the fixes and retest: **Pass 91, Fail 0, Blocked 6, Not Run 11** (108).
- **Blocked (6):** FT-ACC-091..095 (need one real account per VSB role: Application Administrator, Controller Own Data, Project Data All Countries, Project Data Own Country, Project Manager Own Projects); FT-BR-CONTR-053 ("Reset to standard assumption": canvas reads Fabric, which was not tested; the code disables the Reset icon when no assumption exists while the canvas icon has no gate; unrecorded minor divergence).
- **Not Run, need a live canvas-versus-code run (11):** 002 deep link / `costScreen` launch parameter / F5; 008 failed read shows "Cost data is unavailable" plus `[VSB] ERROR` line; 013 Delete gated on Edit permission (needs an edit-only account); 025 closing date format and the no-date display (canvas empty, code `-`); 036 Payment Date format/message order (canvas evaluates `DateValue` before the check, D-6); 050 and 051 Add Dev / Construction default margin seed (canvas Fabric vs code Dataverse, D2); 086 double-click Contract Save (no re-entrancy guard; check one contract + one set of DevCo rows); 088 number/locale behaviour per user language; 098 no flow or plugin runs on Contracts writes (observe Power Automate run history); 102 `check:labels` + `check:canvas` results.
- 47 cases failed or were ambiguous on the first pass and were fixed case by case (D100; accepted product decisions in D101). Open product decisions noted: inactive contracts (CONTR-005: canvas lists them, code filters `statecode eq 0`), margin seeding source (D2), Reset icon gating.

### Canvas behaviours with no (or only incidental) test case

The 243 canvas controls were cross-checked by name: every control with live behaviour is cited by at least one case except 24 (mostly plain `OnChange` inputs and the DevCo checkbox group, whose behaviour is covered under the parent cases 059-062, 065-077). The real gaps are behaviours the cases never name:

1. **Alternate keys** (new, Task 1): duplicate payment-target description on one contract (412) and a second DevCo link for the same account; the case file has no "duplicate" case at all.
2. **Editing a standard (plugin-created) contract:** Save rewrites `Is Standard Contract = No` and clears the standard-assumption link, so the standard flag is lost on the first edit; only 055 mentions the flag (open, not save). 299 of 314 DEV contracts are standard, so this is the common path.
3. **Stale-row guards** (code improvements: update/delete of a row another user deleted, `RecordGoneError`; stable-id create retries CB-14; retry after `ContractLinksError` updates the same contract; D120 diff-based DevCo link writes). Cases 080/081/086 cover the canvas shape (rewrite all links, non-transactional), not the diff outcome (unchanged selection = zero writes, link ids kept, creates before deletes).
4. **Project switch / reset of local state** when the project changes (unit tests `Screen.projectSwitch.test.tsx` exist; no case).
5. **Margin seeding detail:** oldest of two active assumption rows (Germany/Wind has two Development rows), scope by country + technology, inactive assumption rows ignored, project with no assumption (Croatia/PV, any other country): only 050-053 at a general level, and 050/051 are Not Run.
6. **Name composition:** `BoP-<id>-<desc>` untrimmed vs trimmed, trailing space in a stored name, Rights name `BoP RC-<id>-` (CONTR-091 mentions payload), duplicate names. No case checks trailing-space names or `Name` of an edited Rights contract.
7. **Dataverse limits above the canvas limits** (Description 512, Comment 512, PT description 256, PT note 100): no negative test pastes a longer value; only the canvas MaxLength is pinned (035, 041, 078).
8. **Boundary data:** stored `0.00` total, 33M total (card formatting `###,##0`), decimal margin fixed values with two decimals on the card, contracts with null Total Costs Type / null Until-After types (Rights) rendered in the card, a contract with zero DevCo links opened for Edit, a contract with null Closing Date opened for Edit (message path exists in 063 for clearing, not for loading).
9. **Month/year boundaries of the Recalculate split** (closing date in January/December, leap day) and DevCo costs across years: 065 states the rule (until inclusive, after exclusive) but not boundary dates.
10. **Inactive CAPEX accounts in the DevCo picker** (lifted 23 Nov, after run 3; 057 still says `statecode`). The catalogue predates D120, the 23 Nov change and the dvopt flags (`CONTRACT_LINKS_WITH_PATCH`, `BOP_ASSUMPTIONS_ONE_READ`, `CONTRACT_KEYS_ONCE`); expected results for DevCo save and standard-assumption read should be re-checked against them.
11. **Concurrent users / R-12** (two tabs editing the same contract; another user deleting the selected contract); canvas has no check either.
12. **Large lists / scroll / performance** (290 projects, 22 DevCo links on one contract; 71+11 accounts tree) and console trace lines (`[VSB] DATA/ACTION/ERROR`, rule 23): only 008 and 098 touch the trace.
13. **Cascade by project delete** (project -> contracts -> children) and Dataverse delete refusal by a restrict relationship (`Owning Business Unit`, Restrict): 095/096 cover the contract-level cascade and refusal only.
14. **Fabric vs Dataverse assumption drift** (D2): no case compares the seeded margin when the two stores differ.

Key facts for the tester: no server-side logic on these tables (only cascades, 2 alternate keys, range/length limits, security); DEV data is dominated by plugin-created standard contracts with fixed margin 20.00, so non-standard coverage depends on the ~15 hand-made rows listed above or on new `PW-` rows.
