# Power Automate flow and automation inventory

| | |
|---|---|
| **Document** | Handover document 06 of the must-have set |
| **Basis** | Fresh export of the `VSBCloud` solution (1.21.810, unmanaged) from VSBCloud_Dev on 30 Nov 2026: 18 cloud flows, 13 connection references; plus `ProjectDocs/app-docs/16-PM-FLOWS-IN-THE-CODE-APP.md`, `ProjectDocs/migration-plans/04-flow-inventory.md` and the QA root-cause analysis of 26 Nov 2026 |
| **Audience** | Engineers and administrators who run, change or deploy the automation |
| **Out of scope** | Dataverse plug-ins (11 assemblies, 14 steps). They also react to writes; see `04-flow-inventory.md` for the verified map |
| **Not verified** | Live run history, the owner and licence of each connection in QA and Prod, and flow behaviour beyond what the definitions show |

---

## 1. What the automation does, in one paragraph

The app writes Dataverse rows. Some writes trigger **server-side flows** (Teams and SharePoint site creation, project state sync, Fabric job rows, the project task list). Some actions in the screens **call flows** on purpose: asking for approval of a gate or a checklist, cancelling it, asking for permission for a new device type, getting a map token. Approvals use the Approvals connector; notifications use Teams, Outlook and Mail. The code app must **write exactly what the canvas wrote**, because these flows read those rows (rule: never redo a flow's work in the client).

## 2. Inventory (18 flows in the solution)

State: **On** or **Off** (draft) as exported from DEV. "Called by" means a screen of the code app (through `data/flows.ts`) unless stated.

### 2.1 Flows called from the code app (7)

| Flow | State | Trigger inputs | Called by (screen) | What it does | Connections |
|---|---|---|---|---|---|
| **Perform Common Request of Gate Approval** | On | Project, State, State tracking, Default approval ids | Cluster Check List, "Request Approval" in cluster mode | Starts the approval of a cluster's gate. 112 actions. Calls three child flows: *Request Portfolio Managers Approval*, *Request Approver Approvals* and *Compose Checklist Items*. Sends approval requests, Teams cards and mails; returns a run id and approval id | Approvals, Teams, Outlook, Mail, Users, Dataverse (two refs) |
| **Perform Common Request of Check List Approval** | On | Project, Checklist, Default approval, current state ids | Cluster Check List, "Request Approval" for a checklist | The same for a single checklist item (126 actions) | Approvals, Teams, Outlook, Mail, Users, Dataverse |
| **Perform Request of Gate Approval Cancellation** | On | App id, project (JSON) | Cluster Check List "Cancel Approval Request"; General Data when a Draft reset cancels a running approval | Cancels the running approval, updates rows, sends a mail | Dataverse, Mail |
| **Perform Request of Check List Approval Cancellation** | On | Checklist id | Cluster Check List row ✕ | Cancels a checklist approval (9 actions). Exists in DEV, not in the 1.21.709 canvas export | Dataverse |
| **Request Module Permission** | On | Requester mail, primary approval group id, app id, project (JSON) | Generators: out-of-country WTG type; an inverter or substructure with an "Other Supplier" | Asks the primary approval group to approve a new device type; on approval sets the type's state and rolls its cost and capacity into the project (122 actions) | Office 365 Groups, Mail, Dataverse, Approvals |
| **Request permission cancellation** | On | Requester mail, app id, project (JSON) | Generators: Cancel on a card; delete or replace of a type with an open request | Cancels the approval and resets the device-type row | Dataverse, Mail |
| **Get Azure Maps SAS Token** | On | none | General Data map | Asks Azure Resource Manager for a short-lived SAS token for the map, with a rate limit and an error response (7 actions) | Azure Maps SAS (ARM) |

### 2.2 Child flows (called by other flows, not by an app)

| Flow | State | Called by | Purpose |
|---|---|---|---|
| **Compose Checklist Items** | On | *Perform Common Request of Gate Approval* | Reads the gate-relevant checklist tasks of the project and cluster and builds the list shown in the approval card (28 actions). **See section 5: this flow caused the Cluster 5 → 6 failure** |
| **Request Approver Approvals** | On | Gate approval flow | Creates the approver approvals and notifications (49 actions) |
| **Request Portfolio Managers Approval** | On | Gate approval flow | Creates the portfolio managers' approvals (38 actions) |
| **Manual Trigger – Update Teams and SPO Site** | On | Button (manual) | Runs the Teams and SharePoint update by hand (22 actions) |

### 2.3 Server-triggered flows (fire on Dataverse writes)

| Flow | State | Fires when | What it does |
|---|---|---|---|
| **Synchronise Project State** | On | A `vsb_projectstatetracking` row is added or its `vsb_approvalclusterstate` changes (organisation scope) | Sets the project's active cluster state from the tracking row (10 actions). The cluster move ends here |
| **Synchronise Project Task List – Add_Update** | On | A row of the **master template table** `vsb_projectdefaultchecklists` is added or modified (scope: the owner's **business unit**) | Pushes template changes into the projects' task lists (38 actions). Because of the business-unit scope, an admin change by a user in one business unit reaches projects of that business unit only *(read from the trigger; effect not verified)* |
| **Load Devex/Capex Cost (Total Capacity Trigger)** | On | One of the plant capacity columns of `vsb_project` is modified (hydrogen, PV, storage and others; organisation scope) | Adds a **Fabric sync job** row for the matching job type so Fabric recalculates DEVEX/CAPEX (2 actions) |
| **Creating Teams and SPO Site – Project Creation** | **Off** | A `vsb_project` row is **added** | Would create the project's Teams channel and SharePoint site (20 actions). Off in DEV; confirm the QA and Prod state |
| **Update Teams and SPO Site** | **Off** | `vsb_project.vsb_clusterstate` is modified | Would update the Teams and SharePoint site (23 actions). Off in DEV |
| **When Project Data gets updated → Send E-Mail Card to Portfolio Manager and CCs** | **Off** | The same plant capacity columns of `vsb_project` are modified (German-language trigger name; runs as a fixed user) | Would send a mail card to portfolio managers (42 actions). Off; uses the second Dataverse connection reference |

### 2.4 Other

| Flow | State | Purpose |
|---|---|---|
| **Report DevOps Bug** | On | Creates an Azure DevOps work item. Its only canvas caller (the report panel) is commented out; the code app does not call it (D9). It uses a personal Azure DevOps connection |

## 3. Call graph of the approval path

```
Cluster Check List screen (code app)
   │  Request Approval (cluster mode)
   ▼
Perform Common Request of Gate Approval  ── returns run id + approval id to the screen
   ├─► Compose Checklist Items          (builds the task list for the card)
   ├─► Request Portfolio Managers Approval   ─► Approvals + Teams + mail
   └─► Request Approver Approvals            ─► Approvals + Teams + mail
         (approver answers)
   ▼
vsb_projectstatetracking.approval cluster state changes
   ▼
Synchronise Project State  ─► sets the project's cluster state  (the cluster move completes)
```

Cancel path: *Perform Request of Gate Approval Cancellation* (or the checklist twin) updates the rows and mails the people.

## 4. Connection references (13)

A flow acts with the identity of the connection behind its reference. Every environment needs these bound after import (deployment settings, `config_<environment>.json` in the deploy repository).

| Reference | Connector | Used by |
|---|---|---|
| VSBCloud – Microsoft Dataverse **Primary** | Dataverse | Almost every flow |
| VSBCloud – Microsoft Dataverse | Dataverse | The Portfolio Manager mail-card flow (off) |
| VSBCloud – Approvals | Approvals | The approval flows |
| VSBCloud – Office 365 Outlook | Office 365 Outlook | Notifications |
| VSBCloud – Office 365 Users | Office 365 Users | People look-ups in the approval flows |
| VSBCloud – Office 365 Groups | Office 365 Groups | Request Module Permission |
| VSBCloud – Mail | Mail | Notifications and cancellations |
| VSBCloud – Teams | Teams | Cards |
| VSBCloud – Azure DevOps | Azure DevOps | Report DevOps Bug |
| VSBCloud – Power Automate Management | Power Automate Management | **No flow in this solution references it** (searched all 18 definitions) |
| VSBCloud – HTTP with Entra preauthorized | HTTP with Microsoft Entra ID (preauthorized) | **No flow in this solution references it.** Request Module Permission contains an HTTP action ("List approvals member") but is bound to other references *(how that call authenticates is not verified)* |
| VSBCloud – Azure Maps SAS (ARM) | Azure Resource Manager | Get Azure Maps SAS Token |
| VSBCloud – Fabric SQL | SQL Server | The code app's Fabric data sources (not a flow) |

Rules learned (`16-PM-FLOWS-IN-THE-CODE-APP.md` §3): a flow that a code app runs must use **embedded** (run-only) connections, not the caller's; the two Generators flows needed a run-only connection change in DEV (done, D86/D97); the first open of the app may ask each user to consent to the Power Automate connection.

## 5. Known issue: Cluster 5 → 6 fails with "UnexpectedError" (QA, 26 Nov 2026)

- **Symptom:** moving a project from Cluster 5 to Cluster 6 shows "Project Status was updated … Perform Common Request of Gate Approval failed: UnexpectedError".
- **Where:** the child flow *Compose Checklist Items*, in a read at the top level, outside the flow's Try scope. Its reads build `IN` filters from earlier results. When a cluster has **no gate-relevant tasks**, the flow falls back to a very large filter (the probable cause; the exact failing action in QA is not confirmed).
- **Data contributing:** Germany Wind Cluster 5 has all five template tasks marked not gate-relevant (no other market has that); 38 template rows without a country/technology header (17 are still referenced by 28 project task rows); a few rows marked "to delete".
- **Fix:** applied in DEV by another person, **not yet run** and **not in QA**. Next steps: run it in DEV with a cluster that has no gate-relevant tasks in "Only Notifications" mode (real Teams cards and mails go out), check the empty-list card JSON for a trailing comma, then deploy to QA with a managed solution above version 1.21.804, after cancelling stuck parent runs.
- **Owner decision:** whether Germany Wind Cluster 5 should have a gate-relevant task, and what to do with the header-less templates.

## 6. How to work with the flows

| Task | How |
|---|---|
| Add a flow to the code app | Solution-aware instant flow with the Power Apps (V2) trigger, then `pa app add flow --flow-id <id>`; this writes the generated service, the schema, a `Connector` entry in `dataSourcesInfo.ts` and a `shared_logicflows` reference in `power.config.json`. Call it only through `data/flows.ts`. Run `npm run check:power` |
| Ids of the six PM flows | `ProjectDocs/app-docs/16-PM-FLOWS-IN-THE-CODE-APP.md` §6 (and the Azure Maps SAS flow in `18-AZURE-MAPS-IN-THE-CODE-APP.md`) |
| Test a change | Follow the test plan in `16-PM-FLOWS-IN-THE-CODE-APP.md` §7: a named test project, named approvers and named recipients. **Every run sends real mail, Teams cards and approvals** |
| Deploy a change | Change in DEV, let the Export pipeline take it, import through the pipeline to QA and Prod (`ProjectDocs/devops/AZURE-DEVOPS-DEPLOYMENT-PIPELINES.md`). Draft flows stay draft unless the import turns them on |
| Find a failed run | Power Automate → the flow → run history; the app's "Report a problem" buffer and the `[VSB] ACTION` lines show the run id returned by the flow |
| Stuck parent runs after a failure | Cancel them before re-testing; on 26 Nov failures were still arriving some time after the first one, so some parent runs were probably still retrying (the cause is the retry policy of the child flow; not verified) |

## 7. Risks and open items

| # | Item | Action |
|---|---|---|
| F-1 | The approval flows have **never run live** from the code app (D81, D86, D97) | Run the test plan with named recipients before go-live |
| F-2 | Compose Checklist Items fix is in DEV only | Test, then deploy to QA and Prod |
| F-3 | Three flows are **off** in DEV (Teams and SPO site creation and update, the mail card) | Confirm the intended state per environment; if they are meant to be on, the site creation for new projects does not run |
| F-4 | The flows depend on a **service connection owner**; if that account is disabled, approvals fail with a connection error | Document the owner of each connection (not in this repo); use a service account and review the licence |
| F-5 | The flow definitions use German UI names in one trigger and mixed connection reference names (`new_…` and `vsb_…`) | Cosmetic; keep the names, they are bound by the deployment settings |
| F-6 | The flow count in older documents is 17; the solution has 18 (the Azure Maps flow was added later) | This document supersedes the count |
