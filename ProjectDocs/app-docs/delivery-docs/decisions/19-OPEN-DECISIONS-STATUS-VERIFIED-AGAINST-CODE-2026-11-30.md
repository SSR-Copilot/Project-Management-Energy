# Open decisions: status checked against the code (30 Nov 2026)

**What this is.** Document 17 listed the open decisions from the log alone and said "not checked against the code".
This document is that check. Five read-only readers compared each group of decisions with `ProjectCosts-CodeApp/`
at `24d78bd` (defaults, flags, markers, tests) and with the log `02-OPEN-DECISIONS.md`. **Nothing was run**: no
browser, no DEV data. "Built" means the code does it; it does not mean it was seen working.
Not checked in code: D66, D68, D64 details, D71 rail default, D101(e), D41 P-8, D42 root cause.

## 1. The result in one paragraph

Almost everything is **built and on**. Almost nothing is **approved**. The log records an owner decision for only a
few items: D1 (settled for go-live, 30 Nov, option a), D90 (follow the canvas, 5 Nov), D153 §2a (Reset Gate and
CAPEX account number kept as fixes), the D162 audit (#1 to #36 and D-1 to D-5, 25 Nov), the 20 Oct PM answers
(D33/D35 list, D26 Q1 and Q5), the 20 Nov change of write order in D144, D80 §4 (run 16 accepted), and D57's visual
parity ("user-confirmed in DEV"). Everything else says "PROPOSED" or "not product-approved". So the work left is
mostly **approving what exists**, plus a short list of questions the code cannot answer.

## 2. Status classes

| Class | Meaning | Examples |
|---|---|---|
| **RESOLVED** | Decided, built, recorded | D7 (text date), D157 #9 (stay on SDK 1.3.1), D26 Q1/Q5, D80 §4, D5 for go-live |
| **BUILT, NOT APPROVED** | In the code and on by default; no owner approval recorded | D1, D2, D3, D6, D51 and its switches, D56, D75, D61, D62, D63, D65, D67, D69, D70, D72/D74, D79 V4, D89, D100, D105/D106, D119, D128, D132, D133, D147, D155, D156, D158 #3/#4, D163 |
| **OFF, NEVER RUN** | Built behind a switch that ships OFF, never tried on DEV | D76, D77, D115 (6 flags), D116 (3 flags), D137, D138/D150, D142, D143, 13 D165 switches |
| **OPEN** | The code cannot answer it: the owner must choose, or something is not built | see section 4 |
| **STALE LOG** | The log says something the code no longer does | see section 5 |

## 3. What the code check changed in document 17 (corrections)

| Doc 17 said | The code says |
|---|---|
| D1 still provisional; hide or reword the Permissions row | **Done.** The row is omitted (`headerRules.ts`, UT-HEADER-018). Only the owner's confirmation is missing. D5 follows D1 |
| D12 "Delete Project may have moved on" | **It has.** Delete Project is built and gated (`project-main/rules.ts:572-582`, `Screen.tsx:817`). Decide: approve or re-disable |
| D13: the allow-list is in code, only `vsb_AnalyticsAppUsers` is a variable | Only `DEVELOPERS` (10 addresses, `domain/session.ts:72`) is hard-coded. `vsb_AnalyticsAppUsers` is **not read by the code**. The Simulate list is a dead canvas formula |
| D10 "accept: both constants always written" and D120 WR-3 as two items | **One item.** Code writes `Is Standard Contract = No` only; the Blank `BoP Standard Assumption Contract` is not written. The code comment at `contracts.ts:470-474` is wrong |
| D2: Revenues, Finance and Production read the Fabric BoP copy | **No code reads it.** Contracts reads Dataverse; the Fabric source is registered but unused (D159 #11) |
| D9: "flow disabled" | The `ReportDevOpsBug` flow was **never registered**. The panel is copy-only and honest. The question is whether to file bugs at all |
| D81/D86/D97: Generators flows blocked | **Wired** (`generators/hooks.ts:389,397`), no switch. All 7 flows are wired. Only the live run is open |
| D164: the risk is printing in Prod | The code already **fails closed** (prints nothing if the variable cannot be read). That also means non-Prod prints nothing if the read fails. The owner's open choice is D164 decision 5 |
| D122/D161: DEV CSP done | A CSP is **admin-center configuration**, not in the repo. "DEV done" rests on a log line |
| D54: works on DEV | The log status is still "PROPOSED, not proven at runtime" |
| D45 G2 decided on 23 Nov | Decided for ~6 of ~66 reads. **A mixed state remains**: `listContracts`, Land Lease, payment targets, DevCo links and OPEX reads still filter active only |
| D51 §11.15 "null instead of delete: reject" | §11.15 is the **background cost delete, built and ON** (`DEFER_COST_DELETES`). Only the closing "null cost" idea is unbuilt. The thing needing approval is the deferred delete, not a null write |
| D26 Q1/Q5 open | **Confirmed by the product owner on 20 Oct** (M1, M5) |
| D80/D78 §4 conflated | D80 §4 is accepted; the Escape and DATA-line checks belong to D78 §4 |
| D7 and D157 #9 open | Both already decided |
| D155: `canvasParity` is the rollback | True for Revenues only. **Milestones has no switch** and always uses the new rule |
| D49 §1 "one caller" | **9 callers** of `canvasFooter`. The log question is moot |
| D47 §3 "gates follow the canvas" | **Overtaken** by the 27 Oct product-owner divergence (Add Period on any row; Delete uses `chainLastPeriod`), recorded in D101 |
| D57 §4 "package still in package.json" | The font package is gone; `tokens.ts` lists Open Sans first and falls back to Segoe UI |
| D165 §3 "12 switches" | **13 names** (one row holds two). All 13 are OFF. `CURRENT_USER_BY_ENTRA` is **inert** (nothing reads it): do not test it |
| D160 "one-line rollbacks in D160" | Only two memo constants are named in D160. The others are registry flags; D162's are config edits (§5) |
| D51.9 "waived in knip" | No waiver is recorded. The `UpsertMultiple` files are still present and used only by tests |
| D163 owner confirmation "unsure" | Simply **absent** |
| D160 DEC-1 to DEC-9 "unsure" | All nine sit in `optimization/02_Optimization_Findings_Register.md:415-424`, all **"Held"** |

## 4. Genuinely open (the owner or tech must choose)

| # | Item | What decides it | Who |
|---|---|---|---|
| 1 | **D3** Margin = No fix changes stored totals | confirm the fix or say "parity" | owner |
| 2 | **D38 M-5** R2/R3/R4 (1.21.753 arithmetic) | the live canvas version first (1.21.709 itself uses `Round`) | owner + tech |
| 3 | **D10 / D120 WR-3** Blank link not written | DEV null-bind test, then accept or revert | owner + tech |
| 4 | **D45 G2 / D101(a) / D120 LD-9** one rule for the remaining inactive-row reads | one decision, then fix three log entries | owner |
| 5 | **D13** move `DEVELOPERS` to an environment variable, or accept | owner |
| 6 | **D9** file bugs (register and wire the flow) or stay copy-only | owner |
| 7 | **D12** Delete Project: approve or re-disable | owner |
| 8 | **D61 §4 = D38 Q5 = D39 UX-9** Save disabled with no message: leave, tooltip, or show errors on click (one question, asked three times) | owner |
| 9 | **D62** the "Discard changes?" prompt on Cancel | owner |
| 10 | **D39 UX-3** "Cluster-linked" title vs "milestone-linked" body; **UX-12** error bar flush against buttons | owner |
| 11 | **D41 P-3** out-of-range page: snap to page 1 (canvas) or keep last | owner |
| 12 | **D47 §4, D48 §3** keep and add a `DIVERGENCE:` marker, or remove (rule 8 gap). Also D49 §3 needs a marker | owner + tech |
| 13 | **D48 §2** dead `startDateError`: keep or delete | tech |
| 14 | **D38 M-4** categories half Dataverse-driven | accept or schedule | owner |
| 15 | **D57 §4 / D66** Open Sans bundling (app-wide), 14.67 vs 16 px, focus ring, failed Fabric read has no message | owner |
| 16 | **D71** country rail default; chevron colour (code already blue) | owner |
| 17 | **D116 §2.4** eight delete questions. Q1/Q6 need unbuilt DEL-6, Q8 needs unbuilt DEL-9, Q7 decides `guardedUpdates` | owner (three tiers, not one sitting) |
| 18 | **D115 §8** no rollback after an approval started | owner |
| 19 | **D127 §10** no resume after a failed Move | accept or build |
| 20 | **D153 §4.1** Edit Account has no number check (confirmed in code) | owner |
| 21 | **D36 §6** items 2 (Gates banner) and 5 (Cost trim); the 10 dropped twins | owner |
| 22 | **D118** deleting a middle period: re-chain or not | owner |
| 23 | **D79 V4, D100 LEASE-057** keep the canvas defect | one line each | owner |
| 24 | **D160 DEC-1 to DEC-9** all held; **DEC-1** (`round` vs `pfxRound` on ties) is the only one with a possible data-correctness impact | owner decides which are before go-live |
| 25 | **D160 §8** Bayern municipality search may stop at 500 (`maxPageSize` 500 with `top` 5000) | a DEV count |
| 26 | **D2** is the Fabric BoP copy ever deliberately different | owner |
| 27 | **D6 / D1(c)** the Custom API for transactional saves, after go-live | owner |
| 28 | **D51 §11.14** resurrection window: still open across tabs, users, the DevCo reads, and a PATCH without `If-Match` | owner |
| 29 | **D134 / D154** `_extracted` is still 1.21.709 (no `SOURCE.json`); the identity gate compares against it | refresh needs the lead |
| 30 | **QA/Prod prerequisites**: CSP ingestion host and Azure Maps hosts per environment; Fabric `datasetOverride` proven in a second environment; Azure Maps Contributor role and the `vsb_AzureMaps*` values; the 7 flow connection references; the D164 Prod browser check | platform admin |

## 5. Log entries that are stale and need a one-line edit

D45 (header "nothing decided", §5, "What the PO is asked", D46 text) against its own G2 row; D101(a); D120 LD-9;
D47 §3; D49 §1; D12 (still "disabled"); D13 (names a list that no longer exists); D54 status line; D9 file path
(`src/features/report-problem/` is now `src/features/shared/report-problem/`); D72/D74 "every build" (changed by D164);
D26 Q1/Q5; D36 §6 items 1, 3, 4 (settled by D153); D57 §4 font package; D51 final list (CA-12 fixed).

## 6. Items document 17 missed (found by scanning the log for open wording)

D15 rows c, h, i, j (row d is now stale: the option values in `dataverseNames.ts` are correct); D20 / D36 §5
(Apply bars, overlaps D67); D38 §1 H-1 ("2 months" Distribution Frequency) and §2 H-2 (delete paths that bypass
`deleteRecord`); D39 §10 UX-9 to UX-11; D42, D43, D44 ("awaiting the product owner"); D58 §3 known gaps; D66 Open Sans
bundling; D120 RB-10, LD-7, RB-8; the open-question blocks of D25 (Q7 map), D27 to D32 and D34 (Q1 to Q5); D35's nine
questions; the unanswered PM questions S1 to S10, S12, G10 to G15, V7 to V9 and V7' to V9', S8 (router smoke test).
Parked with no answer: P1, P3 to P5, C1, C2, L1, L2, V5, F2 to F4, X6, Z1.

## 7. Other findings from the check

- **Test gaps on live switches:** `PANEL_BULK_SAVE`, `SKIP_UNCHANGED_COSTS`, `CANVAS_PARITY_DELETION`, `CURRENT_USER_BY_ENTRA`
  and the D160 memo constants are not named by any test.
- **`CANVAS_PARITY_DELETION`** is approved only in `KNOWN-RISKS-AND-DECISIONS.md` (bug A-1), not in the decision log.
- **Doc 07** matches the code on every default checked. Its header comment for `ENV_VARS_TOGETHER` ("default ON") is wrong
  in the code; the constant is `false`.
- **Rule 8 gaps** (a divergence with no `DIVERGENCE:` token): D47 §4, D48 §3, D49 §3.
- **No secret** is committed in `src`, `index.html`, `vite.config.ts`, `power.config.json`, `scripts` or `public`. The e2e
  auth files are git-ignored and untracked.

## 8. What to do with this

1. Take section 4 items 1 to 12 in one owner session: they change numbers, data or visible behaviour.
2. Approve the "built, not approved" classes as the batches in document 17 (Tier 1.3 and Tier 2), now corrected by section 3.
3. Run the live checks of document 17 §5 before any approval is called "verified".
4. Apply section 5 as one edit of `02-OPEN-DECISIONS.md` ("Settled (date, by whom)") once the owner has answered.
