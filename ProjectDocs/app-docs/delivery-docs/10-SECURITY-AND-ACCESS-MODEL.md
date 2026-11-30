# Security and access model

| | |
|---|---|
| **Document** | Handover document 10 of the must-have set |
| **Date / basis** | 30 Nov 2026. Read from a fresh export of the `VSBCloud` solution (version 1.21.810, unmanaged) from VSBCloud_Dev, read-only queries of business units, teams and roles in VSBCloud_Dev, and the code of `ProjectCosts-CodeApp` at `9daa343` |
| **Audience** | Security reviewers, administrators who assign access, developers |
| **Out of scope** | The Dataverse plug-ins (11 assemblies, 14 steps) are not analysed here. Their effect on data is documented separately where known (`ProjectDocs/migration-plans/04-flow-inventory.md`) |
| **What is NOT verified** | The role assignments of real users, the membership of the Entra groups behind the teams, the QA and Prod business-unit structure (only DEV was read), and how the Entra group teams obtain country-scoped role copies (see 4.3) |

---

## 1. The model in one page

Access to VSB Cloud data is controlled in **four layers**. Only the first two are security; the other two only shape what a user sees.

| Layer | What it does | Where | Strength |
|---|---|---|---|
| 1. **Dataverse security roles** (9 `VSB - …` roles) | Decide which tables a user can create, read, write, delete, and at what depth (own records, business unit, parent and child business units, organisation) | Solution `VSBCloud`; assigned to users and teams | **Real security.** Enforced by the server on every call |
| 2. **Business units and record ownership** | Decide which rows a role's depth reaches. A row belongs to the business unit that owns it | 12 business units (Global, Business Development, Functional, nine countries) | **Real security.** This is why every create writes `OwningBusinessUnit@odata.bind` (rule 4, D158 guard) |
| 3. **App-level visibility** | Shows or hides screens, menu rows and badges from the user's role names | `data/currentUser.ts`, `app/adminAccess.ts`, `components/LeftNav.tsx` | **Not security.** UI only. A user who types a URL still reaches the screen; Dataverse then refuses what the role does not allow |
| 4. **Flow and connection identity** | Flows run with the identity of their connection references (a service account) | 13 connection references | Real, but separate: see section 7 |

**Design decision D1 (settled for go-live, 30 Nov 2026):** the app does **not** pre-check rights. Commands are enabled; Dataverse refuses what the user may not do; a refusal appears as "You do not have permission to … Ask your administrator if you believe you should." The header Permissions row is omitted because the app cannot know the answer.

---

## 2. Business units and teams (VSBCloud_Dev)

### 2.1 Business-unit hierarchy

```
Global (root)
├── Business Development
│   ├── Germany    ├── Croatia   ├── Romania   ├── Finland
│   ├── Italy      ├── Spain     ├── France    ├── Poland
│   └── Greece
└── Functional
```

12 business units. Each of the nine `VSB - …` roles exists once per business unit, so **12 copies of each role** (Dataverse creates a role copy per business unit).

### 2.2 Teams

| Kind | Examples (by pattern) | Purpose |
|---|---|---|
| **Owner teams**, one per business unit | `Germany`, `Italy`, `Global`, `Functional`, `Business Development`, and a few system-named ones | Own records; rows can be owned by a country team so the whole country sees them |
| **Microsoft Entra security-group teams** | `… Project Data Own Country - <country>` (nine), `… Project Data Foreign Country - <country>` (nine), `… Project Manager Own Projects - Germany`, `… Project Data All Countries`, `… Controller Own Data`, `… Read Functional Data Globally`, plus platform groups `Administrator`, `Developer`, `User` | Give users a role by group membership: the Entra group is the control point for who gets which role |
| **Access teams** (system) | three names ending `_0`, `_1`, `_2` | Created by the platform; not managed by hand |

Note: in DEV the group-team names carry a `VSBcloud-QA` prefix, which suggests they were copied from QA. **Check the QA and Prod team names before relying on this list.** Only `Project Manager Own Projects` for Germany exists in DEV, so other countries' project-manager groups are not present there.

---

## 3. The nine roles

All nine roles are in the solution and are managed by the pipelines. Privilege levels: **U** = own records, **BU** = the user's business unit, **PBU** = parent and child business units, **Org** = whole organisation.

| Role | Intended user | Summary of rights on the 83 `vsb_` tables | App behaviour it drives |
|---|---|---|---|
| **VSB - App Opener** | Everyone who may open the apps | Read at **Org** on most master and assumption tables; full rights on the scenario and session tables (`vsb_scenario*`, `vsb_session*`, `vsb_computejobs`) used by the Analytics app; flow rights (`prvFlow`, `prvWorkflowExecution` at Org); read of business units, teams, roles, environment variable definitions and connection references | Baseline. Needed so the app can read configuration and run flows. No write rights on project data |
| **VSB - Application Administrator** | Platform administrators of the app | **Create, write, delete at BU; read at Org** on almost every master and project table (`BOBB`); full Org rights on the standard-assumption tables for CAPEX/DEVEX and OPEX/Land Lease and on the Fabric sync tables | `IsApplicationAdministrator`: shows the **Application Settings** entry (header menu and left rail). The six admin screens write master data with this role |
| **VSB - Controller Own Data** | Controllers | **User-level create, BU-level read/write/delete** on master and assumption tables (`UBBB`) incl. standard assumptions and the Fabric job tables; read at Org on account lists | `IsControllerOwnData`: also shows **Application Settings**. Maintains assumption and account master data for own business unit |
| **VSB - Project Data All Countries** | Portfolio roles that see every country | **Read at parent/child BU level** on project tables, read at Org on master data; scenario tables full | `isProjectDataAllCountries`: shows the **"Project Data All Countries"** badge row on the Cost app and removes the country restriction in `canEditCountry` |
| **VSB - Project Data Own Country** | Staff of one country | Create at user level, read/write/delete at BU level (`UBBB`/`BBBB`) on project tables of their business unit; read at Org on master data | With `Project Manager Own Projects` the code derives **editable countries** from the role's business unit; shown in the badge menu |
| **VSB - Project Data Foreign Country** | Colleagues allowed to see another country's projects | **Read only** at BU level (`-B--`) or Org on most project tables; no create, write or delete | Read-only access to another country's data |
| **VSB - Project Manager Own Projects** | Project managers | **Full rights at user level only** (`UUUU`): create, read, write, delete only records the user owns | Editable countries as above. The owning-user restriction is why the owner and owning business unit written on create matter |
| **VSB - Functional Approval Confirmation** | Functional approvers (gates, checklist) | **Write at parent/child-BU level** on most project, cost, gate and checklist tables (`--P-`), **read at Org** on master data, and no create or delete. The export records no read or create privilege on the project tables for this role, so it works **together with another role** (for example App Opener or Project Data All Countries) | Lets approvers confirm and update state on projects they do not own. Confirm with the business that the combination is intended |
| **VSB - Read Functional Data Globally** | Read-only functional view | Read at Org on one table (`vsb_customchoicevalue`) | Read-only functional lookups |

The complete role-by-table matrix (83 tables × 9 roles) is in `ProjectDocs/app-docs/delivery-docs/_data/role-matrix.csv`. Read each cell as four characters, Create / Read / Write / Delete, with the level letters U, B (business unit), P (parent and child business units), O (organisation), `-` none, `.` no privilege row. Example: `UBBB` is create at user level, read, write and delete at business-unit level.

### 3.1 What the matrix shows (analysis)

1. **Only the Application Administrator can write most master data**: it is the one role with create/write/delete on the admin tables (accounts, countries, standard assumptions, gates) beyond the controller's limited set. Everyone else has `-O--` (read at Org) there.
2. **Project Manager Own Projects is the narrowest write role** (user-owned records only). A project row created for a manager must be owned by that manager (or a team they belong to) or they cannot edit it.
3. **Cross-country reading** is separate from writing: `Project Data Foreign Country` and `Project Data All Countries` read; only `Own Country`, `Controller` and `Administrator` write.
4. **Write without delete exists.** `Functional Approval Confirmation` writes at parent/child-BU level on gate, checklist and project tables but has no delete (`--P-`); `Project Data Own Country` has write without delete on `vsb_fabricsyncjob` (`OOO-`). So the D5 case (Delete shown enabled, refused by the server) can occur for those users. It is accepted for go-live (D1)
5. **The scenario, session and compute-job tables** (`vsb_scenario*`, `vsb_session*`, `vsb_computejobs`) belong to the Analytics app: App Opener and All Countries have full rights; the code app does not use them.
6. **System tables:** the roles hold few privileges on standard tables (business unit, team, role: read at Org for App Opener and Administrator; `workflow` for flows). The base "Basic User" privileges that every user needs (user, organisation, etc.) come from the platform, not from these roles. *(not verified: how the platform assigns them in this tenant)*

---

## 4. How the code app applies roles

### 4.1 Reading the user's roles (`data/currentUser.ts`, `domain/session.ts`)
At start-up the app reads the user's effective roles (directly and through teams), keeps those whose name starts with `VSB`, and removes duplicates by role id. From them it builds:

| Flag | Rule | Used for |
|---|---|---|
| `isApplicationAdministrator` | has `VSB - Application Administrator` | Application Settings entry |
| `isControllerOwnData` | has `VSB - Controller Own Data` | Application Settings entry |
| `isProjectDataAllCountries` | has `VSB - Project Data All Countries` | the "Project Data All Countries" badge row (Cost app only); `canEditCountry` |
| `editableCountries` | for roles `VSB - Project Manager Own Projects` and `VSB - Project Data Own Country`: the country of the role's business unit | the countries row of the user menu; `canEditCountry` |

The Dataverse System Administrator role does **not** count for the admin entries (decision of 19 Oct 2026).

### 4.2 What the flags do and do not protect
- **Application Settings visibility** (`app/adminAccess.ts`): the entry shows only for the two roles above. When the app runs locally with `npm run dev` every admin entry is shown (the local-run bypass); a built and pushed app compiles that bypass out.
- **There is no route guard.** A search of `src` found no guard on the `/admin/<screen>` routes (a comment in `domain/session.ts` that mentions `routes/guards.tsx` is stale; the file does not exist). A user who types `/admin/cost` reaches the screen, and **Dataverse then refuses their writes** if their role does not allow them; their reads of master data succeed because every role reads master data at Org. This is the canvas behaviour reproduced (`SOURCE DEFECT` in `domain/session.ts`). **Recommendation:** accept for go-live (data is protected), and decide whether to add a route guard for appearance; record it in the decision log.
- **Country scoping is a display aid.** `canEditCountry` is used by master-data screens; the real limit is the role's business-unit depth on the rows.
- **A hard-coded developer list** exists in `domain/session.ts` (`DEVELOPERS`, e-mail addresses) and the open decision D13 records two hard-coded address lists in the canvas. Check whether `DEVELOPERS` is still used on any production path before go-live; do not copy the addresses into documents.

### 4.3 The owning business unit rule (critical for security)
Dataverse row visibility depends on the business unit that owns the row. A row created **without** an owning business unit is invisible to colleagues in other business units, and nothing reports it. Therefore:
- **Rule 4** (`CONVENTIONS.md`): every create on a project-scoped table writes `OwningBusinessUnit@odata.bind` (the write form, never `_owningbusinessunit_value`).
- **D158 `OWNER_BIND_GUARD`** (on): a create plan that binds a project but has no owning business unit is **refused before anything is sent**. Check on DEV that no screen's project read omits `_owningbusinessunit_value`.
- **Role copies per business unit:** the code maps a role's business unit to a country (`badgeScopeFromRoles`), so the role copies must exist in the country business units. *(not verified how the Entra group teams in the Global business unit obtain the country-scoped copies; the exported solution shows the roles, not the assignments. Confirm with the platform administrator.)*

---

## 5. Application Settings (admin) screens: who can do what

| Screen | Tables it writes (examples) | Roles that can write on the server |
|---|---|---|
| Check List Settings | `vsb_projectdefaultchecklists`, `vsb_checklistcountryandtechnology` | Application Administrator (BU); Controller (`UOBB`/`UBBB`, BU) |
| Project Gates | `vsb_projectdefaultapprovals`, `vsb_projectstate` | Application Administrator; Controller |
| CAPEX Accounts | `vsb_capexaccountlist` | Controller (`UOBB`); Administrator read-only on that table in the export (`-O--`) *(verify: see below)* |
| Milestones | `vsb_milestonesstandardassumptions` | Administrator; Controller |
| Costs | `vsb_opexaccount`, `vsb_opexsubaccount`, `vsb_landleaseaccount`, `vsb_revenueaccount` and sub-accounts | Administrator (BU) |
| Contracts | `vsb_bopcontractsstandardassumptions`, `…devcocosts` | Administrator (BU) |

**Check:** in the export, `vsb_capexaccountlist` gives Application Administrator `-O--` (read only) while Controller Own Data has `UOBB`. If the CAPEX Accounts screen must be editable by administrators, confirm this on DEV; it may be intended (controllers own the account list) *(not verified against the business intention)*.

---

## 6. Data protection features

| Feature | State |
|---|---|
| **Auditing** | Enabled on 77 of the 83 `vsb_` tables of the solution. Not audited: `vsb_analyticsappexplainusers`, `vsb_capexprojectcostsmargin`, `vsb_checklistdefaultapprovals`, `vsb_fabricjobtype`, `vsb_fabricsyncjob`, `vsb_projectchecklisttrackingnote` (`ProjectDocs/app-docs/delivery-docs/_data/tables.csv`, column `audit`). Audit history is the only record of who changed a value; the app writes no change log of its own. The role matrix also lists scenario and session tables that belong to the Analytics solution and are not in this count |
| **Field-level security** | None. The export has no field security profiles |
| **Soft delete** | Rows are deactivated (`statecode`), not archived; hard deletes are used by several screens (cost rows, contract rows) and cascade to children by relationship |
| **Row sharing** | Not used by the app *(not verified)* |
| **Secrets** | None in the code or in environment variable values by design (see section 7). The Azure Maps SAS token is created by a flow on demand, not stored |
| **Production console** | With `vsb_EnvironmentName = Prod` nothing is printed to the browser console (D164). Telemetry and the "Report a problem" buffer are unchanged |
| **Opening stored links** | Only `http` and `https` addresses open from the Project Overview (D132 / D157 `isOpenableUrl`); other screens that open stored links are not covered (risk R-9) |
| **Content security policy** | Application Insights needs each environment's ingestion host in the policy `connect-src` (D122) |

---

## 7. Identities that are not users

| Identity | Used by | Notes |
|---|---|---|
| **Service account** (a licensed mailbox user) | The `pac` and Power Apps CLI profiles (`ServiceAccount_DEV`, `ServiceAccount_QA`), pushes of the code app, probes | Holds the rights needed to import and push; its mail address is stored in the variable `vsb_VSBCloudServiceaccountmail`. **Rotate its credentials and review its roles at handover** |
| **Connection references** (13) | Every flow | Dataverse ×2 (`VSBCloud - Microsoft Dataverse Primary`, `VSBCloud - Microsoft Dataverse`), Approvals, Office 365 Outlook, Office 365 Users, Office 365 Groups, Mail, Teams, Azure DevOps, Power Automate Management, HTTP with Entra preauthorized, **Fabric SQL** (`shared_sql`), **Azure Maps SAS (ARM)**. A flow acts with its connection's owner, so the owner's rights and licence bound what the flow can do |
| **Azure Maps managed identity** | The flow `Get Azure Maps SAS Token` asks Azure Resource Manager for a short-lived SAS token | Needs the Azure Maps Contributor role (D25.7). The Azure subscription, resource group and account are set by environment variables |
| **Azure DevOps service connections** | Pipelines (one per environment) | Service principals named `PA VSB-Cloud [<environment>] Environment Connection` (`ProjectDocs/devops/AZURE-DEVOPS-DEPLOYMENT-PIPELINES.md`) |
| **Azure DevOps PAT** | Mirroring the code to the `develop` branch | A personal access token passed on the command line, never stored. **It was pasted into chat sessions several times: rotate it** |

---

## 8. Findings and recommendations

| # | Finding | Severity (assessment) | Recommendation |
|---|---|---|---|
| S-1 | Admin routes have no guard; only navigation hides them. Writes are protected by role privileges | Low to medium (data is protected; a non-admin can open the page and read master data) | Decide: accept, or add a route guard for the two admin roles. Record in the log |
| S-2 | The role matrix has gaps between intent and the export (e.g. CAPEX Accounts admin rights; the Functional Approval Confirmation role writes at parent/child level) | Low | Confirm the intent with the business and keep this matrix as the baseline |
| S-3 | Permission model is "server refuses" (D1); users learn of missing rights on click | Low (UX) | Accepted for go-live; post-go-live Custom API option with D6 |
| S-4 | Credentials and tokens pasted in chat (Azure DevOps PAT); Azure Maps SAS token item from the earlier audit | **High until rotated** | Rotate before handover; store in the DevOps variable library or a key vault |
| S-5 | `DEVELOPERS` list of e-mail addresses in `domain/session.ts`, and two canvas allow-lists (D13) | Low | Remove if unused; move the report-viewers list to an environment variable |
| S-6 | Hidden dependency on the owning business unit (D158) | Medium if the guard is switched off | Keep `OWNER_BIND_GUARD` ON; verify on DEV that no screen refuses a legitimate create |
| S-7 | QA and Prod security structure not read in this analysis | Unknown | Repeat the three queries (business units, teams, roles) in QA and Prod and compare with section 2 |
| S-8 | Auditing is off on 6 `vsb_` tables | Low | Confirm the list is intended (Fabric and analytics tables) |

---

## 9. How to repeat this analysis

1. `pac solution export --name VSBCloud --path <zip> --environment <url>` (read-only), unpack with Python `zipfile` to a short path such as `C:\vsbsol\VSBCloud` (Windows path limits break `Expand-Archive`).
2. Roles: `customizations.xml` → `Roles/Role/RolePrivileges/RolePrivilege` (`name` = `prv<Action><table>`, `level` = Basic / Local / Deep / Global).
3. Business units and teams: `pac org fetch --xmlFile <fetch> --environment <url>` with `businessunit`, `team` and an aggregate over `role`.
4. Compare with `ProjectDocs/app-docs/delivery-docs/_data/role-matrix.csv` and `tables.csv`.
