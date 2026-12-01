# VSB Cloud code app: technical handover pack (index)

| | |
|---|---|
| **Status** | **Draft 1, 30 Nov 2026.** Prepared from the code at `9daa343`, a fresh read-only export of the VSBCloud_Dev solutions on 30 Nov 2026 and the project documents. It has **not** been reviewed by the product owner or the platform administrator |
| **Scope** | The VSB Cloud solution: the code app, the Dataverse tables, roles, flows, variables, connections and the release path. **Excluded on purpose:** the Dataverse plug-ins (11 assemblies, 14 steps) |
| **Environments read** | **DEV only.** QA, Prod, Nightly, Hotfix and Budgeting were not read; their state is marked "not verified" |
| **Audience** | The receiving team: product owner, architect, developers, release manager, administrator, support |

## 1. The eleven must-have documents

| # | Document | For | Status |
|---|---|---|---|
| 01 | [Solution overview and architecture](01-SOLUTION-OVERVIEW-AND-ARCHITECTURE.md) | everyone | Draft |
| 02 | [Code repo README](02-CODE-REPO-README.md) | developers | Draft (text for the repo README; adding it to the repo needs approval) |
| 03 | [Environment and configuration guide](03-ENVIRONMENT-AND-CONFIGURATION-GUIDE.md) | administrators, release manager | Draft (DEV verified; other environments not) |
| 04 | [Build, release and deployment runbook](04-BUILD-RELEASE-AND-DEPLOYMENT-RUNBOOK.md) | developers, release manager | Draft (DEV push proven; QA/Prod import of the code app not recorded) |
| 05 | [Data model and integration reference](05-DATA-MODEL-AND-INTEGRATION-REFERENCE.md) | developers, analysts | Draft (written by a code read; lookup targets partly not verified) |
| 06 | [Flow and automation inventory](06-FLOW-AND-AUTOMATION-INVENTORY.md) | developers, administrators | Draft (from the exported definitions; no run history read) |
| 07 | [Feature-switch registry](07-FEATURE-SWITCH-REGISTRY.md) | developers, product owner | Draft (138 switches found in the code: 106 ship ON, 32 OFF; several have no test that names them) |
| 08 | [Decisions status and known risks](08-DECISIONS-STATUS-AND-KNOWN-RISKS.md) | product owner, architect | Draft (decisions still open at 30 Nov 2026) |
| 09 | [Operations and support runbook](09-OPERATIONS-AND-SUPPORT-RUNBOOK.md) | support, developers | Draft (nothing run against a live environment) |
| 10 | [Security and access model](10-SECURITY-AND-ACCESS-MODEL.md) | security, administrators, product owner | Draft (roles, business units and teams read from DEV) |
| 11 | [Test strategy and evidence](11-TEST-STRATEGY-AND-EVIDENCE.md) | QA, developers | Draft |

Supporting data (extracted from the DEV export, no personal data): `_data/role-matrix.csv` (83 tables × 9 roles), `_data/tables.csv` (92 tables with display name, attribute count, audit flag).

### Folder structure (`ProjectDocs/app-docs/delivery-docs/`)

```
delivery-docs/
├─ 00-HANDOVER-INDEX.md                  this file
├─ 01 … 11-*.md                          the eleven must-have documents
├─ _data/                                extracted data used by the documents
│    ├─ role-matrix.csv                  83 tables × 9 security roles
│    └─ tables.csv                       92 tables: display name, attribute count, audit flag
└─ decisions/                            the open-decision close-out (moved here on 30 Nov 2026)
     ├─ 17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md          every open item, tiered
     ├─ 18-HIGH-PRIORITY-DECISIONS-REPORT-2026-11-30.md   the 12 high-priority decisions in full (options, risks, outcome)
     └─ 19-OPEN-DECISIONS-STATUS-VERIFIED-AGAINST-CODE-2026-11-30.md   which decisions are open and which are closed, checked against the code
```
The long decision log stays where it was, `ProjectDocs/app-docs/02-OPEN-DECISIONS.md`. New delivery documents go in this folder; keep the numbers stable so links do not break.

## 2. Reading order by role

| If you are … | Read in this order |
|---|---|
| **Product owner** | 01 → 08 → `decisions/18-HIGH-PRIORITY-DECISIONS-REPORT-2026-11-30.md` → 10 |
| **Architect / tech lead** | 01 → 05 → 06 → 10 → 07 → 08 |
| **Developer** | 02 → 01 → 05 → 07 → 11 → 04 |
| **Release manager** | 03 → 04 → 06 → 08 |
| **Administrator (platform)** | 03 → 10 → 06 → 04 |
| **Support** | 09 → 10 → 06 → 03 |
| **QA** | 11 → 04 §5 → 08 |

## 3. Cross-check of numbers used in several documents

| Fact | Value | Source |
|---|---|---|
| Solution version in DEV | `VSBCloud` 1.21.810 (unmanaged); QA 1.21.804 (managed, 26 Nov) | `pac solution list`, export |
| Tables | 92 entries, 83 custom `vsb_`; audit on 77 of 83 | export |
| Registered data sources in the code app | 96 | `npm run check:power` |
| Security roles | 9, each in 12 business-unit copies | export, DEV query |
| Business units | 12 (Global, Business Development, Functional, 9 countries) | DEV query |
| Cloud flows | 18 (15 on, 3 off in DEV); 7 called by the code app | export, code |
| Connection references | 13 | export |
| Environment variables | 34 | export |
| Screens ported | 22 of 23 canvas screens | `PROJECT-MAP.md` |
| Tests | 8,400 passed in 501 files (30 Nov 2026) | `npm run verify` |
| Deployed commit | `9daa343` (DEV published 30 Nov 2026 13:10 IST; Azure `develop` `dd181c4`) | log §12 |

## 4. What is not covered, and what must be confirmed by a person

| # | Gap | Who confirms |
|---|---|---|
| 1 | The **Dataverse plug-ins** (excluded) | Architect: analyse before any change to write order or columns |
| 2 | **QA and Prod:** business units, teams, role assignments, environment variable values, connection bindings, flow states, CSP | Platform administrator: repeat the queries in document 10 §9 |
| 3 | **How users get roles** (Entra group membership to team to role copy per business unit) | Platform administrator |
| 4 | **The owners** of the connections and the service account, and who holds the licences | Product owner |
| 5 | **The decisions** in document 08 §2 | Product owner (a session using document 18) |
| 6 | **Rotation of tokens** pasted into chats (Azure DevOps PAT; an Azure Maps SAS item) | Security |
| 7 | **Where this pack lives** for the receiving team: `ProjectDocs/` is not mirrored to Azure DevOps and the folder `delivery-docs/` is not committed yet | Owner |
| 8 | **A walkthrough** per area with a named recipient | Owner |

## 5. How to keep this pack true

1. Re-run the extraction (document 10 §9) after each solution release; update documents 03, 06, 10.
2. Update document 07 whenever a switch is added or its default changes.
3. Update document 08 §2 as soon as the owner settles a decision, and record it in `02-OPEN-DECISIONS.md` as "Settled (date, by whom)".
4. Every DEV push still adds its record to `02-OPEN-DECISIONS.md`; document 04 §3 is the procedure.
5. Documents older than a quarter should be re-verified against the solution export.
