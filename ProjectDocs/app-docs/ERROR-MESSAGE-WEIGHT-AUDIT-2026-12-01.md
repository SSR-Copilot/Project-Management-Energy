# Are the error messages bold? Application-wide audit (1 Dec 2026)

**Method.** Static: the canvas source (`_extracted/msapp/*/Src/*.pa.yaml`, every Label/Text control whose name contains "Error", by its `FontWeight`) against the code (`canvas.css`, the shared components and every screen and panel), worked out through the CSS cascade. **Nothing was rendered in a browser.** Five read-only readers covered: the shared layer, the Cost screens, PM screens A (Project Overview, General Data, Milestones, Generators, Checklist, Team), PM screens B (Production, Revenues, Finance, Planning, Grid Operator) and the six Admin screens. Code state: `db9a5a7` (DEV, 01.12.2026 16:07).

## 1. What the canvas draws (measured)

312 error-named text controls: **203 regular** (no weight set), **105 Semibold**, **4 Bold** (the Report-a-problem panel only: header and asterisks, not messages).
It differs per screen, so "not bold" is right for some and wrong for others:

| Canvas draws regular | Canvas draws Semibold |
|---|---|
| Finance (55), Generators (51), General Data (22 of 23), Milestones (12), Production (22 of 28), Admin Gates Approvals (5), Planning (3 of 4), Grid Operator (4 of 5), Capex (12 of 24), Team, Checklist, Project Overview | Revenues (all 15), Land Lease (all 15), OPEX (all 11), Contracts (14 of 16), Admin CAPEX Accounts (4), Admin Contract (5), Admin Cost (18 of 24), Capex (12 of 24), the Production cell / total / negative-price errors, Grid voltage, Planning height limitation |

## 2. How the code decides (shared layer)

- `canvas.css:760` `.fui-Field .fui-Field__validationMessage { font-weight: 600 }` makes **every Fluent Field message semibold** unless overridden. Used by `TextField`, `TextArea`, `ChoiceField`, `DateField`, `PeoplePicker`, `ReadOnlyField`.
- `canvas.css:768` (Tanya Amera, 1 Dec, bug 15434) `.pm-canvas-panel .fui-Field .fui-Field__validationMessage { font-weight: 400 }` helps **only** inside an element with the class `pm-canvas-panel`: Finance and Production panels. No other panel or screen carries it.
- `canvas.css:356` `.canvas-field-error { font-weight: 400 }`: the span errors of `CostField`, `CostSelect`, `TaggedDateField` are always regular (the whole Cost module and the Generators panels).
- Screens override per screen: General Data, Milestones, Generators, Planning, Grid Operator (regular, on the page body or panel wrapper); Revenues, Land Lease, Admin CAPEX / Contract / Cost period (semibold).
- Griffel injects its styles after `canvas.css` (no custom insertion point), so an override of EQUAL strength wins by order; a single-class override LOSES to the shared 0,2,0 rule.
- Banners are regular; **toasts (`notify.error`) and every title-bearing banner ("Could not complete that", `EmptyState` titles, `NotConnectedNotice`) are semibold**: Fluent's default, and the canvas used `Notify`, so there is no label to compare.

## 3. Findings

### 3a. Bold in the code, regular in the canvas (the answer to "are they bold")

| # | Screen / place | Code | Why |
|---|---|---|---|
| 1 | **General Data**, Shareholding panel: custom entity name `Screen.tsx:1173`, percentage `:1182` | 600 | the 400 override is on the page body; the panel is a `FormPanel` drawer in a **portal**, outside it |
| 2 | **General Data**, cluster-change panel: 8 chain-date errors `:1219-1222` | 600 | same |
| 3 | **Checklist**, change-cluster panel, Comment error `:1107` | 600 | `errorClassName` sets 400 as a single class (0,1,0) and loses to `canvas.css:760` (0,2,0); its size and padding lose too |
| 4 | **Admin Default Checklists**, task Description `TaskEditorDrawer.tsx:131-139` | 600 | no override |
| 5 | **Admin Gates Approvals**, gate and check-list dropdown errors `ApprovalsPanel.tsx:221, 238`; 4 people pickers `:178` | 600 | no override (its `:70` rule sets size only) |
| 6 | **Admin Cost**, DevEx drawer: Subaccount `DevexCostDrawer.tsx:180`, Unit `:228`, Cost `:255` | 600 | `drawerStyles.ts:26` `error` is semibold and shared with the Contract-period drawer, which wants it |
| 7 | **Add Costs from Table**, `<strong>N validation error(s):</strong>` `Screen.tsx:539` | 700 | the canvas sets no weight there (unsure: it is a PowerCAT tooltip) |

### 3b. Regular in the code, Semibold in the canvas (too light)

| Screen | Places | Note |
|---|---|---|
| **OPEX** | description, inflation start year, threshold, fixed / % / EUR per MWh / MW / WTG, inflation profile (about 11 labels) | all canvas labels are Semibold |
| **Contracts** | description (2), Total Costs overwrite (2), margin % and fixed (2), Plan / Actual (4), payment-target errors | 12 of the 14 Semibold labels |
| **Capex** panel | the 12 per-month errors `Screen.tsx:1325` | the other Capex errors match |
| **Planning** | Height limitation `Screen.tsx:753` | Tanya's blanket 400 catches it; canvas `lbl_HeightLimit_ErrorMsg_ProjectPlanning` is Semibold |
| **General Data** | duplicate-shareholder error `Screen.tsx:1157` (also another colour) | canvas Semibold |

Cause: the Cost module's span errors are regular by `canvas.css:356`; only **Land Lease** adds its own semibold rule (`LandLeaseScreen.tsx:369`).

### 3c. Match

Finance, Production (field messages 400, cell / total / negative-price errors 600), Grid Operator (Grid voltage 600), Generators (all panels, regular), Milestones, General Data page body, Team, Project Overview, Revenues (all 15 semibold), Land Lease (all 15 semibold), Admin CAPEX Accounts, Admin Contract, Admin Cost contract-period drawer, Admin Milestones, Gates Approvals main error, Capex description / total / dates.

### 3d. Fragile (correct today, breaks easily)

- General Data and Milestones page bodies equal `canvas.css:760` in strength and win only because Griffel's tags come later in `<head>`.
- Finance and Production are regular only because their drawers carry `pm-canvas-panel`: a new panel without the class goes back to 600.

## 4. Not checked / limits

Static reading, not a browser: please confirm the items in 3a on DEV with the browser's computed style. The canvas label weights come from the unpacked 1.21.709 source (D134: the live canvas may differ). Messages that have no canvas label (banners, toasts, new code-only messages) were not judged.

## 5. Status after the fixes (1 Dec 2026, CA-36)

**Update 2 Dec 2026: 3b (too light, canvas Semibold) is fixed too (CA-37, UT-ERRWEIGHT-010..017):** `CostField` gets an opt-in
`errorWeight="semibold"` and one `canvas.css` rule; Contracts (11 fields), OPEX (the whole panel), the Capex month errors, Planning's height
limitation and General Data's duplicate shareholder are semibold, and the labels that are regular in the same screens stay regular. Still
open: the two canvas-identity findings, and the colour of General Data's duplicate error.

**3a (bold, canvas regular) was fixed on 1 Dec 2026 (CA-36, commit `5951727`, on DEV since 02.12.2026 11:19):** rows 1 to 6 (General Data
both panels; Checklist; Admin Default Checklists; Admin Gates Approvals; Admin Cost DEVEX drawer; the Add Costs heading). Each place has a
three-class regular rule on the container that holds it, pinned by UT-ERRWEIGHT-001..007. The two canvas-identity findings are not changed.
Please confirm the places on DEV with the browser's computed style: this audit and the fixes are static.

## 6. Options to fix the rest

The options below were written before the 3a fixes; option 1 is what was done for 3a.

## 7. Options (original text)

1. **Per place:** add the missing 400 / 600 overrides for the 7 + 5 groups above (each with a test of the class, since jsdom cannot compute the cascade).
2. **Structural:** make 400 the shared default in `canvas.css` (203 of the canvas labels are regular) and opt in to semibold only where the canvas is semibold (Revenues, Land Lease, OPEX, Contracts, Admin CAPEX / Contract / Cost-period, Capex months, the Production cell errors, Grid voltage). Removes the portal and tie fragility, but touches many screens at once.
