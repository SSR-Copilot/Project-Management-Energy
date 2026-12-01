# VSBCloud Code App: release notes

**Changes since:** the 18 Nov 2026 QA release (solution build `1.21.791`)
**Built from:** the `master` branch as of 24 Nov 2026 (the same code is on the Azure DevOps `develop` branch)
**Deployed to:** DEV (VSBCloud_Dev) on 24 Nov 2026. Not yet deployed to QA.
**Size of the release:** 37 pieces of work over 7 days (18 to 24 Nov): 219 source files and 204 test and support files changed (about 44,600 lines added and 14,300 removed).

## Highlights

- **Application Settings now looks and behaves like the Canvas app.** All six screens were compared control by control with the Canvas app and brought in line: dialogs, grids, panels, icons, colours, spacing, drag-and-drop reordering and the order of the tabs.
- **The Cost, Project Management and Application Settings screens do much less work behind the scenes.** Screens reload only what a save changed, share data they all need, and send independent saves together. The data, the totals and the messages are meant to stay exactly the same. Nothing was timed on DEV yet.
- **Safer data handling everywhere.** A failed delete is no longer reported as "deleted", a read that was cut short no longer returns a silently short list, and no row tied to a project can be created without its owning business unit.
- **Inactive projects, contracts and accounts are no longer hidden** where the Canvas app shows them. Totals on the Cost screens and the Project Overview now agree with the Canvas.
- **Revenues and Milestones seed the right standard price** (the price of the project's COD year).
- **The General Data map has the Canvas compass and tilt controls** and no longer shows the Azure Maps feedback link.

## New

- **Compass and tilt controls on the General Data map.** Rotate left and right, reset to north, tilt up and down and switch between 2D and 3D, beside the zoom buttons, as in the Canvas app.
- **Drag-and-drop reordering on Check List Settings,** as in the Canvas app. The Move up and Move down buttons stay for keyboard and touch use.
- **Add and Edit Contract Type panel on the Costs settings screen** laid out as in the Canvas app: disabled Description, Start Date and Currency, empty dropdowns, the Canvas widths and open lists.
- **Check List Settings tabs are sorted A to Z** and the screen opens on the first one, as in the live Canvas app.
- **Faster typing in Add Costs from Table.** Every year is always shown again, and typing, clicking and scrolling stay quick on large sheets.
- **Tools for the team (no change on screen):** the canvas check can now compare the code app with a freshly downloaded live Canvas app and report renamed or removed controls and changed labels.

## Improved

**Application Settings (all six screens)**
- Confirm and delete dialogs are the Canvas dialog: blue Confirm with a tick, the Canvas sizes and the Canvas backdrop. The red Confirm button and the bin icon, which the Canvas does not have, are gone.
- Panels follow the Canvas: semibold captions with the red star, the Canvas spacing, error labels and counters, and a disabled Save that looks like the Canvas disabled button.
- **Check List Settings:** the grid icons are blue again (they had turned grey), the Reorder panel looks like the Canvas, the delete text is the Canvas text, an empty cluster still shows its header band, and closing the task panel no longer flashes "Value cannot be blank".
- **Project Gates:** the Edit Approvers panel, the people pickers and the field heights follow the Canvas, the hierarchy lines are continuous, the headline and column header stay put while the rows scroll, and every cell is centred in its row. The country list starts collapsed.
- **CAPEX Accounts:** the Canvas icons, column widths and panel layout; the order panel shows names only; the account number prefix sits outside the number box.
- **Costs:** the comment icon shows a red dot when there is a comment; Edit and Delete buttons are placed as in the Canvas; "Add Contract Type" is one single-line command.
- **Contracts:** fixed blue italic on the Canvas fields, the Month Difference hint "Months", the category rows and the hover colour of the Add buttons.
- **Milestones:** blank cluster cells are empty instead of "-", and the header rule matches the Canvas.

**Project Overview and General Data**
- The sortable column headings can be used with the keyboard and announce their sort state.
- Three missing hover texts are shown. Croatian projects list View SharePoint Site and View Teams before Dashboard, as in the Canvas.
- A Project Manager filter that arrives through the address is shown as a chip with its name and a clear button.
- A failed read of the Country, Area, Status or Project Manager list shows a message (with Retry for the first three) instead of an empty list.
- A capacity that is not a number leaves the list as it was, with the red message, as in the Canvas; typing a capacity waits for a short pause.
- Changing the Country clears the Area at once.
- SharePoint, Teams and report links open only when the stored address is a web address.
- A failed check before "Simulate" now says so instead of showing a misleading message.
- General Data: the Custom Shareholder Entity counter, the error label sizes, the Start Cluster panel width and its information box match the Canvas. The manager search waits for a short pause in typing.

**Cost screens**
- **Add Costs from Table:** a new row starts with Cost Paid By empty (Depreciation and Apply VAT stay "Yes"), as in the Canvas; the read-only rows are drawn in black like the Canvas.
- **Cluster Checklist:** the Blocked and Abandon icons match the Canvas, and the page keeps the stepper and buttons in view while only the rows scroll.
- **Revenues:** when the page is locked (Draft), the card fields show the Canvas disabled look.
- **Finance:** the Financial Close date no longer shows the weekday ("September 1, 2033"); the Decommissioning message has room above the next caption.
- **Generators:** the type list rules are blue like the Canvas, the tags (Height Limitation, permission, Active) are in the Canvas order and size.
- **Header:** the environment colour band, name and version still show; the small (i) icon that did nothing was removed.

**Cluster Checklist, Generators, Revenues, Finance, Production, Team, Planning, Grid Operator (less waiting, same screens)**
- **Cluster Checklist:** typing in the comment box no longer rebuilds the screen; a person's mail is asked from Entra once and reused for 30 minutes; the gate settings are shared by all projects of the same country and technology; returning to the browser tab does not re-read them; completing a task or saving a date or comment reloads only the rows; copying a cluster's templates reads ahead and writes 16 at a time.
- **Generators:** a save reloads only what it changed; the first view waits only for what the list shows; the eight panels load when first opened; a type delete waits for fewer sequential reads; the project's country and currency come from the shared country list.
- **Revenues:** saving a contract sends its volume deletes and creates in groups; the reload after a save is lighter; the standard price follows one rule (see Fixed).
- **Production:** the first save sends the independent standard contracts together; the save writes 16 rows at a time.
- **Finance:** a visit reads less; a tranche save and delete write in groups; a toggle or panel save reloads only the inputs.
- **Team, Grid Operator, Planning, General Data:** a save reloads only what it wrote. The Team screen remembers each person's directory entry for 30 minutes, and the member search waits for a short pause in typing.
- **Project Management screens** open after reading the project row only, and a direct link to a Cost or Project Management screen starts loading the screen and the project together.
- **Costs and Application Settings:** the Cost screens read less (OPEX 4 requests instead of 10, the CAPEX Summary tab 1 request instead of 3); Land Lease save, delete and import and OPEX save, delete and import write independent rows together; the CAPEX grid, the OPEX and Land Lease cards and the panel validation do much less work per keystroke; the Project Gates screen reads and resolves names in parallel.

**Shared data**
- The ten Project States rows are read once and shared by the Project Overview, the Cost screens, the Project Gates screen and Check List Settings. They count as fresh for 30 minutes. The Cost screens no longer re-read the standard assumptions each time the browser tab is entered again.
- A short list of shared reads is reused: the CAPEX chart of accounts for 30 seconds and the currency table for 5 minutes. An account saved on the Application Settings screen shows on the Cost screens in the same session straight away.

## Fixed

**Data and saving**
- **Project Overview, Cost screens and Add Costs from Table hid inactive rows.** The Canvas app has no status filter, so an inactive project now opens and is listed (Total Rows and page count agree with the Canvas); an inactive contract and its costs count in the CAPEX grid and Summary, in the standard-contract check and in Add Costs from Table, where it is matched by name instead of being created again.
- **Contracts: the picker for Development costs left out inactive sub-accounts.** It now lists them as the Canvas does. The Contracts settings screen keeps its list of active accounts.
- **Revenues and Milestones: a new revenue contract got the wrong standard price.** In the QA case, a Germany Wind project with COD 2034 and a 2034 price of 60 showed 52.00. It now takes the price of the COD year's row, else the nearest year, and the same rule serves Revenues and Milestones.
- **A failed delete could be reported as "deleted".** A refusal such as "does not exist" about another object (a cascade or a plug-in) is now an error. Only "not found" means the row is already gone.
- **A read cut short returned a short list.** A read meant to be complete that reaches its 25,000-row limit now fails with a clear error instead of returning a shorter list that totals, comparisons or deletes would act on.
- **A row tied to a project could be saved without its owning business unit** and so become invisible to colleagues in other business units. The save is now refused before anything is sent.
- **Cluster Checklist: a copy of the templates that stopped part-way stayed incomplete.** The next visit completes the missing tasks, but only when nobody has worked on the cluster yet.
- **Add Costs from Table: opening the sheet could lose its last row** and show a blank "Yes / Yes" row in its place (seen in development builds).
- **Check List Settings: dragging in Firefox did nothing.** The drag now carries the row it moves.

**Messages and display**
- **Header: the "VSB Cloud InfoCenter" link** opens only a web address.
- **Cluster Checklist:** the Blocked icon was a slashed circle; it is the Canvas circle with a bar. The page scrolled the stepper and buttons away with the rows.
- **Add Costs from Table:** the header and grey account rows were light grey instead of black.
- **Finance:** the Financial Close date showed the weekday (bug 15290).
- **Header:** the (i) icon did nothing when clicked and was removed (bug 15341).
- **Project Gates:** the Draft gate's "Gate active" hint was removed; the toggle still shows ON, which is what Save writes.
- **General Data map:** the Azure Maps "Feedback" link is hidden. The © TomTom / Microsoft attribution stays, as the licence requires.

## Built but switched off

These exist and are tested, but are off in this build until they have been checked in a test environment: bulk and parallel saves for Generators, the bulk copy of Check List templates, the Finance bulk schedule save, the instant status toggle on Generators, and the Generators catalogue kept between sessions.

## Quality

- **Automated tests:** 406 test files with 7,405 tests pass (none fail), and the build is clean.
- **Reviews:** a code review of the whole code base produced the safety fixes above. A second review of the performance work found and fixed two ordering problems before release.
- **Functional test cases:** 614 cases were written for the changes made since the 18 Nov release, in small steps (one rule, one message or one boundary per case). **554 passed**, 60 still need a check on a screen, and none failed.
  - How a case passes: every automated test it points at ran and passed in the full test run, and an independent reviewer read each of those tests against the case. 245 of the cases with tests are fully covered by them. For the 309 passed cases that are covered only in part, the "Actual Result" and "Comments" columns say which step the tests do not check; that step needs a look on screen. Cases where the reviewer found the tests did not really check the rule were moved to "needs a check on a screen" instead of passing.
  - A pass here comes from automated tests with test data. It is not a sign-off in QA or DEV.
  - Two older cases were withdrawn because the behaviour they described has changed (the Contract Type panel's Description and Start Date, and the Milestones currency lookup). New cases replace them.
  - Cases by screen:

    | Screen | Cases | Passed | Of those, covered in part | Still to check on screen |
    |---|---|---|---|---|
    | Contracts | 9 | 6 | 5 | 3 |
    | CAPEX | 17 | 15 | 14 | 2 |
    | OPEX | 15 | 14 | 8 | 1 |
    | Land Lease | 10 | 10 | 7 | 0 |
    | Add Costs from Table | 35 | 29 | 16 | 6 |
    | Generators | 64 | 58 | 50 | 6 |
    | Cluster Checklist | 55 | 47 | 37 | 8 |
    | Milestones | 11 | 11 | 10 | 0 |
    | Finance | 28 | 24 | 13 | 4 |
    | Revenues | 40 | 39 | 26 | 1 |
    | Production | 26 | 25 | 16 | 1 |
    | Project Overview (Project Main) | 35 | 35 | 10 | 0 |
    | General Data | 20 | 15 | 5 | 5 |
    | Planning | 5 | 5 | 5 | 0 |
    | Team | 6 | 6 | 6 | 0 |
    | Grid Operator | 2 | 2 | 2 | 0 |
    | App Loading, header and platform | 69 | 64 | 25 | 5 |
    | Application Settings: CAPEX Accounts | 37 | 34 | 21 | 3 |
    | Application Settings: Costs | 26 | 17 | 4 | 9 |
    | Application Settings: Contracts | 24 | 23 | 4 | 1 |
    | Application Settings: Project Gates | 40 | 38 | 18 | 2 |
    | Application Settings: Milestones | 13 | 12 | 6 | 1 |
    | Application Settings: Check List Settings | 27 | 25 | 1 | 2 |
    | **Total** | **614** | **554** | **309** | **60** |

  - Files: `ProjectDocs/test-cases/Release-2026-11-24/FT-RELEASE-2026-11-24-Run-01.xlsx` (all 614 cases and the run log) and `FT-CONSOLIDATED-Release-2026-11-24.xlsx` (the 554 passed cases, same layout as the earlier consolidated files). They replace the files of the earlier 23 Nov snapshot, which stopped before the last seven pieces of work.
  - Still to check on screen (mostly look and feel): the General Data map controls, the Contract Type panel layout, the Add Costs from Table inactive-contract matching, and a number of Cluster Checklist and Generators items that are timing or layout only.

## How we got here

| Day | Work | What it contributed |
|---|---|---|
| 18 Nov | Bug-fix day on top of the 18 Nov release | Add Costs from Table payer default and read-only colours; Generators blue rules and tag order; Cluster Checklist icons and scrolling; Revenues locked-page look; Project Overview and General Data parity pass; the live-canvas drift check |
| 19 Nov | Speed pass 1 | Production first save, Revenues contract save, Finance visit and saves, Cluster Checklist keystrokes and Entra lookups, Add Costs from Table typing |
| 20 Nov | Speed pass 2 and bug fixes | Generators targeted reloads, parallel reads, lazy panels; wider write groups for Production, Revenues, Finance and Checklist; Financial Close without the weekday; the (i) icon removed; Contracts and spreadsheet fixes |
| 21 Nov | Application Settings sweep | All six screens compared with the Canvas; drag-and-drop reordering; tab order; Contracts settings tests |
| 23 Nov | Parity, safety and review | Standard price rule; more Application Settings fixes; checklist reference reads shared; the safety fixes from the code review; one Project States read; Contract Type panel; map feedback link, compass and tilt; inactive-rows and status-filter fixes |
| 24 Nov | Optimisation programme | Cost read path, write path and render path; Generators and Check List reads; Team, Planning and Grid Operator reloads; the project row-only load; Application Settings reads and rendering |

## Before and after deployment

- **Check on DEV after deployment** (nothing below has been checked on a screen yet):
  - Edit an account in Application Settings, then open a CAPEX tab, Contracts and Add Costs from Table in the same session: all show the edit at once.
  - OPEX: the O&M and Other OPEX cards, rows and currency names are unchanged. Add Standard Contract on O&M refreshes the device cards.
  - CAPEX: toggle Paid; clear a month that has a payment-date comment and confirm the comment dot stays; edit and resolve a comment.
  - Land Lease: save a contract with many turbines, delete it, and add a standard contract; the rows must match what was written before.
  - Project Overview: an inactive project is listed and opens; Total Rows includes it.
  - Revenues: a new contract on a project with a COD year shows the COD year's price.
  - General Data: the compass and tilt controls work and the feedback link is gone; search Bayern with an empty term and count the municipalities (about 2,000 is right; 500 would mean the list is cut short).
  - Type in the CAPEX Add panel: the grid must not flicker and must still update after Save.
- **Known open points:** several of these changes differ from the Canvas on purpose and still need the product owner's approval (the shared reads that can show a value up to 30 minutes old, and the 16-wide write groups). Listing inactive projects and contracts was decided on 23 Nov to match the Canvas. The functional test cases and the automated tests ran on test data; they are not a sign-off in QA or DEV.
- **Environment and connections:** nothing new compared with the 18 Nov release (the Application Insights connection string, the Azure Maps variables and the Content Security Policy entry stay as described there).
