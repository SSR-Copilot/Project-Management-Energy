# Decisions status and known risks

| | |
|---|---|
| **Document** | Handover document 08 of the must-have set |
| **Basis** | `ProjectDocs/app-docs/02-OPEN-DECISIONS.md` (D1 to D165 and the DEV push records 7 to 12), `decisions/17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md`, `decisions/18-HIGH-PRIORITY-DECISIONS-REPORT-2026-11-30.md`, `ProjectDocs/instructions/KNOWN-RISKS-AND-DECISIONS.md`, and the settled decision D1 of 30 Nov 2026 |
| **Audience** | The product owner, the architect and the next team lead |
| **Status of this document** | A **snapshot of 30 Nov 2026**. The owner's decision session had not yet been held except for D1 / HP-1. Update the table in section 2 as each decision is settled; the log (`02-OPEN-DECISIONS.md`) stays the long record |

---

## 1. How decisions were made in this project

- The canvas apps are the specification. Where the code app **differs on purpose**, the difference is marked `SOURCE DEFECT:` (the canvas is wrong) or `DIVERGENCE:` (a deliberate improvement or a technical limit), carries a `…CanvasParity` twin function where numbers are involved, a test, and an entry in the log.
- A decision is **settled** when the owner has said so and the log says so. Everything marked "PROPOSED" or "NOT product-approved" in the log is built and running but **not signed off**.
- The log holds about 165 decisions. Most are build records and DEV-push records. About 35 are real open questions; section 2 lists the ones that matter at handover.

## 2. Decisions that need the owner (from the 30 Nov 2026 close-out)

Details, options and recommendations: `decisions/18-HIGH-PRIORITY-DECISIONS-REPORT-2026-11-30.md` (HP-1 to HP-12). Tier 2 and Tier 3 items: `decisions/17-OPEN-DECISIONS-CLOSEOUT-2026-11-30.md`.

| Id | Decision | Recommendation | Status at 30 Nov 2026 |
|---|---|---|---|
| **HP-1** (D1, D5, D12, D6) | Permission model: server refuses vs. pre-emptive greying; non-transactional saves | Keep "server refuses"; omit the header Permissions row; Custom API after go-live with D6 | **Settled for go-live** (30 Nov 2026), deployed to DEV (`9daa343`); product-owner confirmation to be noted |
| HP-2 (D51, D56, D75–D77) | Add Cost from Table bulk save, deferred deletes, optimistic CAPEX | Approve with named rollback switches; keep D76/D77 off | Open |
| HP-3 (D160, D162, D165) | Performance and integrity switches (ON) and the 12 OFF ones | Approve the ON group after the DEV walk; ship OFF ones off | Open |
| HP-4 (D3, D38 M-5) | `Margin = No` fix; 1.21.753 arithmetic | Confirm D3; defer M-5 until the live canvas version is known | Open |
| HP-5 (D155) | Price curve: COD-year row, else nearest year | Keep; live check | Open |
| HP-6 (D158 + the Cluster 5 → 6 failure) | Finish an interrupted checklist copy; refuse creates without owner; fix the flow and the template data | Approve; test and deploy the flow fix | Open |
| HP-7 (D45 G2, D101, D120) | Inactive rows listed or hidden | Canvas parity everywhere | Open (partly aligned 23 Nov) |
| HP-8 (D2, D54) | BoP margin source; Fabric override in other environments | Dataverse for Contracts; prove the override in QA | Open |
| HP-9 (D164, D122, D161) | Production console silence, fail-closed; monitoring | Accept; run the browser checks; confirm the CSP | Open |
| HP-10 (D81, D86, D97) | First live test of the PM approval flows | Run the §7 test plan with named recipients | Open |
| HP-11 (D115, D116, D121) | Generators deletes and bulk flags | Answer the eight questions; flags off | Open |
| HP-12 (D134, D154) | Refresh the canvas extract; run the parity suite | Both before sign-off | Open |

## 3. Accepted divergences from the canvas (selected)

The full list is `ProjectDocs/app-docs/13-CODE-APP-IMPROVEMENTS-OVER-CANVAS.md` (Part 1 cross-cutting, Part 2 per screen). Notable ones:

| Area | Divergence | Decision / switch |
|---|---|---|
| Header | No Permissions row while the server decides | D1, `answersPerRecord: false` |
| Console | No output in Production | D164 |
| Add Cost from Table | Bulk save; background deletes (a removed contract can show for about 5 s) | D51, `BULK_SAVE`, `DEFER_*` |
| Contracts | `Margin = No` and bad percentages fixed | D3 |
| Revenues, Milestones | Price from the COD year's curve row | D155, `REVENUE_PRICE.lookup` |
| Check List | Interrupted copies are finished; creates without owning business unit refused | D158 |
| Overview | Pages are one continuous run with `maxPageSize` | D41–D45 |
| Land Lease, OPEX | A save on a row deleted by someone else is refused, not re-created | D165, `LEASE_GUARD`, `OPEX_GUARD` |
| Delete paths | A 404 counts as already gone | D165 |
| Generators | Hardened deletes, tiered widths | D115, D116 |

## 4. Deliberately reproduced canvas defects (do not "fix" without the owner)

| Defect | Where | Why it stays |
|---|---|---|
| `CANVAS_PARITY_DELETION = true`: removing a contract from the Add Cost from Table sheet deletes its **entire** cost history | `data/addCostSheet.ts` | The client's confirmed choice; an identity round-trip safety net was added after a real incident (a single save removed about 168 cost rows) |
| Several defects listed in `01-BUGS-FOUND.md` for OPEX and Land Lease | per screen | Each needs client sign-off before anyone fixes it (R-16) |
| A page number past the end behaves differently in the canvas (page 1) and the code app (last page) | Project Overview | D41 P-3 open |

## 5. Standing risks

| # | Risk | Likelihood / impact (assessment) | Mitigation | Owner |
|---|---|---|---|---|
| K-1 | **Saves are not transactional.** A multi-request save (Contract save, Add Cost from Table, Land Lease, OPEX, Generators) can half-apply; bulk saves are all-or-nothing per chunk of 500 only | Medium / high for data quality | Messages, reconciliation and retry exist; a Custom API after go-live (D6) | Tech lead |
| K-2 | **Row deleted by another user between check and write** can be re-created without owner or binds (R-12) | Low / medium | Existence check in phase 0; `If-Match` is not available in the SDK in use | Tech lead |
| K-3 | **Unapproved, never-timed performance work is live on DEV** (D160, D162, D165): retry layer, guards, parallel writes, caches | Medium / medium | Switches with one-line rollbacks (document 07); DEV walk and a request census | Product owner, tech lead |
| K-4 | **No smoke test and no E2E parity run for the last several pushes** (waived or declined) | Medium / medium | Owner's walk (document 04 §5); run the parity suite on high-risk screens | Product owner |
| K-5 | **Approval flows have never run live from the code app**; the Compose Checklist Items fix exists only in DEV | Medium / high | Test plan, then deploy the flow fix to QA (document 06) | Release manager |
| K-6 | **The reference canvas on disk (1.21.709) is older than the live canvas** | Medium / medium | Refresh `_extracted` (HP-12) | Tech lead |
| K-7 | **Dataverse plug-ins fire on the app's writes** and are not analysed in this handover | Medium / high if a write changes | `04-flow-inventory.md`; analyse before any change to write order or columns | Architect |
| K-8 | **Tokens pasted into chats** (the Azure DevOps token; an Azure Maps SAS item from an audit) | High until rotated | Rotate; use a vault or pipeline variable | Security / owner |
| K-9 | **Environment gaps in DEV** (no Application Insights string, Azure Maps variables unset) | Low in DEV, high if copied to Prod | Document 03 §3; compare per environment | Release manager |
| K-10 | **Admin routes are hidden, not guarded** | Low / medium | Dataverse roles protect writes (document 10 S-1) | Product owner |
| K-11 | **A hung request hangs.** Deadlines and the global request gate are built but off | Low / medium | Calibrate from a request census, then switch on | Tech lead |
| K-12 | **Row ceilings:** `@odata.count` 5,000, `fetchAll` 50 pages × 500 rows; DEV volumes only | Low now / medium later | Revisit when a project's row counts grow (R-10) | Tech lead |
| K-13 | **Live performance is unmeasured**; request counts in the log are estimates (the Fluent UI chunk is about 570 kB gzipped, R-11) | Medium / low | One `[VSB]` capture and `scripts/request-census.mjs` | Tech lead |
| K-14 | **Documentation drift:** older status files (`03-STATUS`, `05-SCREEN-TRACKER`) lag the code; the log has stale status lines | Medium / low | This handover set supersedes them; fix the stale lines (document 17 §6) | Doc owner |
| K-15 | **Preview-era platform:** code apps, the SDK and CLIs change; versions are pinned in the push records | Medium / medium | Pin versions; read release notes before upgrading; SDK 1.6.0 was evaluated and not adopted (no `If-Match`) | Architect |

## 6. Hard-coded lists and technical debt to clear

| Item | Where | Action |
|---|---|---|
| Two hard-coded address lists (D13) and a developer list | `domain/session.ts` and the canvas | Move to environment variables or remove |
| Unused Fabric source `Assumptions BoP Contracts` | `power.config.json`, `.power` | Remove (96 → 95 data sources) or keep with a note (D159 #11) |
| Unused generated `UpsertMultiple` artifacts | `src/generated` | The owner's call (D51.9); waived in knip |
| 41 knip "unused files" | mostly type stubs and harness files | Re-check before each release; baseline is recorded in the push records |
| Duplicate test ids in a few Add Cost tests (UT-ADDCOST-033/034/036/037) | tests | Renumber when touched |
| Control-label warnings (48 computed labels) | `npm run check:labels` | Review gradually |
| Stale comment mentioning `routes/guards.tsx` | `domain/session.ts` | Correct the comment |
| Comment above `ENV_VARS_TOGETHER` says "default ON" but the code and D165 say OFF | `data/bootDvoptFlags.ts` | Correct the comment (the code is right) |
| `CURRENT_USER_BY_ENTRA` is read by nothing; `REQUEST_DEADLINES` and `GLOBAL_GATE` do nothing while OFF; four `*_CAN_EDIT*` constants are fixed `true` placeholders for D1 | see document 07 | Remove or wire; record in the log |
| Several switches have no test that names them, and a few have no decision id (`READ_LANE`, `SMALL_FIXES`, `CANVAS_PARITY_DELETION`) | document 07 | Add the ids when next touched |

## 7. What not to touch without reading first

1. `CANVAS_PARITY_DELETION` and the `identityRoundTripFailures` safety net (Add Cost from Table).
2. The `environment_<id>` entry in `power.config.json` (bulk actions need it).
3. `src/generated/` and `.power/` (regenerate with the CLI, then diff `dataSourcesInfo.ts`).
4. The owner-bind guard (`OWNER_BIND_GUARD`) and rule 4.
5. The cascade delete paths (Generators, contracts): read D115 and D116 first.
6. The write order of any save: flows and plug-ins read those rows.
7. The `vsb_EnvironmentName` read and the console gate (a mistake prints logs in Production).
