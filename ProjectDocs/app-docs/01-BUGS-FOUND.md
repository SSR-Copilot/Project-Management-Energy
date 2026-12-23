# Bugs and defects found — Project Costs

**Nothing here has been changed.** Each item says what it is, how I verified it, and what
happens if we carry it forward unchanged. Decide per item: *fix in the rebuild* / *keep
bug-for-bug* / *fix in the canvas app first*.

Severity: **A** = data loss or wrong money · **B** = user-visible wrong behaviour ·
**C** = correctness/maintenance · **D** = cosmetic or dead code.

---

## Part 1 — In the canvas Project Costs app

### A-1 · "Add Cost from Table" deletes contracts that have historical costs

`Src/Add Costs from Table.pa.yaml` → `tmr__CheckChanges_Add_Costs_To_Dataverse.OnTimerEnd`

The save path computes the contracts that must be protected:

```
locContractsWithPastCosts: Distinct(
    Filter('CAPEX Costs', Year < locCurrentYear, Not(IsBlank(Cost)),
           Contract.'CAPEX Project Contract' in locrows),
    Contract.'CAPEX Project Contract')
```

…and then never uses it, because the guard that consumed it is commented out:

```
ClearCollect(ColContractstoDelete,
    Filter(colCapexProjectContracts, 'CAPEX Project Contract' in locrows
    /*, IsBlank(LookUp(locContractsWithPastCosts, Value = 'CAPEX Project Contract')) */ ));
RemoveIf('CAPEX Project Contracts', 'CAPEX Project Contract' in ColContractstoDelete.'CAPEX Project Contract')
```

Any contract whose description a user clears in the spreadsheet is deleted outright, including
one with booked costs in prior years. `vsb_capexcosts` rows cascade or orphan with it.
The dead variable proves the guard was intended.

**Also in the same statement:** `in` is not delegable to Dataverse, and the app's
`DefaultConnectedDataSourceMaxGetRowsCount` is **2000**. On a project with more than 2000
`CAPEX Costs` rows (40 contracts × 15 years × 12 months = 7,200) the protection query would
have been evaluated against a truncated set anyway.

---

### A-2 · The app has a hard-coded test-project fallback in production

`App.OnStart` and `Capex Costs Screen.OnVisible`, both:

```
If(Not(IsBlank(Param("projectId"))),
   Set(gblSelectedProject, LookUp(Projects, Project = GUID(Param("projectId")))),
   Set(gblSelectedProject, LookUp(Projects, Project = GUID("33b9cc79-5b4f-f111-bec6-000d3a3855c2"))))
```

Open the Cost app without `projectId` — a bookmark, a refresh that drops the query string, a
user pasting the play URL — and it silently opens **one specific project** and lets you edit
its costs. There is no "no project selected" state. The second copy in `OnVisible` means even a
correct start can be re-pointed at the test project.

The skeleton already refuses to port this (`capex-costs/Screen.tsx` header, test UT-CAPEX-058).
Confirm the GUID is a throwaway test project and not a real one.

---

### B-1 · "Report a problem" reports nothing

`Src/Components/cmp_ReportErrorRightPanel.pa.yaml:400`

The Save button's `OnChange` is:

```
=/*
If(IsError(ReportDevOpsBug.Run(title, description, "1632")), Notify("Error: …"), Notify("… successfully reported"))
*/
Set(gblReportError, Blank());
Set(gblShowReportProblemPanel, false);
```

The flow call **and both notifications** are commented out. The panel closes, the user believes
a bug was filed, and nothing reaches DevOps. Used from all five Cost screens
(`cmp_ReportErrorRightPanel` is instanced 5×).

---

### B-2 · `fn_Percentage.IsPercentage` is `=true`

`Src/Components/fn_Percentage.pa.yaml`

```
IsPercentage: =true
```

The whole component. Every percentage input that calls it validates, including `"abc"` and
`""`. Two call sites in the Cost app.

> **Correction to the manager's spec, defect #8.** It also claims `fn_Numeric`'s regexes are
> unanchored so `"12.34abc"` validates. That part is **not** right: `IsMatch` defaults to
> `MatchOptions.Complete`, which anchors both ends, so the missing `$` is redundant, not a
> hole. `IsPercentage: =true` is real. There *is* a separate real inconsistency in `fn_Numeric`:
> `IsTwoDecimal` accepts a leading `-` (`^((\+|-?)?…`) while `IsOneDecimal` and
> `IsThreeDecimal` accept only `+` (`^((\+?)?…`) — so a negative number passes two-decimal
> validation and fails one- and three-decimal validation. Probably unintended; needs a
> business answer on whether negative costs are legal at all.

---

### B-3 · The app ships with one Power Fx formula that does not compile

`Properties.json` → `"ParserErrorCount": 1` (and `BindingErrorCount: 0`).

The export records exactly one formula that fails to parse. A published app can carry this; the
affected property simply does nothing when it runs. I could not pin it down from the YAML with
certainty — **please open the app in Studio and read App Checker → Formula errors**, it is a
two-minute check and it tells us whether a code path we are about to port is dead today.

The suspicious construct I did find, in the same `OnTimerEnd` as A-1, is a stray argument
separator after a statement chain:

```
Set(gblTimerAfterNavigation8, Text(Now(), "hh:mm:ss"));
,
UpdateContext({ locVisibleSubAccountsError: true, … });
```

Power Fx does tolerate a trailing `;`, so this may parse — which is exactly why the Studio
check matters rather than my guess.

---

### C-1 · Off-by-one in the year range that feeds the Capex summary grid

`Add Costs from Table` → `colReference`:

```
Sequence(Max(Year(gblSelectedProject.'End Date') - Year(gblSelectedProject.'Project Start Date'), 15),
         Year(gblSelectedProject.'Project Start Date'))
```

`Sequence(n, start)` yields `start … start+n-1`. A 2026–2041 project has a difference of 15, so
it produces **2026–2040 and drops 2041**. Projects shorter than ~15 years are saved by the `15`
floor; longer ones lose their final year from `colReference` → `colCapexContractCostGrouped_V1`
→ `colFinatCostDataOptimized`, the collection the summary grid binds to.

The Capex screen gets the same calculation right 20 000 lines away
(`Capex Costs Screen.pa.yaml:210`): `Sequence(Max(max - min + 1, 1), min, 1)`. The `+ 1` is the
difference.

---

### C-2 · Validation error messages can name the wrong account

Same `OnTimerEnd`. The duplicate-contract check builds its message with:

```
locRow: LookUp(colValidationPCFOutRow, Description = Current.Description)
```

Description alone. Two different sub-accounts holding a contract with the same description
return whichever row `LookUp` reaches first, so the error text can cite the wrong
`Name`/`Number`. The neighbouring `locMissingValues` check does it correctly
(`Description = … && Name = … && Number = …`).

---

### C-3 · A validation column is computed twice under two names

Same `OnTimerEnd`:

```
AddColumns(colPCFDataOut As Current,
    CostCountRows,       CountIf(colPCFDataOut, Name = Current.Name, CurrentYear = …, row_ID = …, Number = …, Description = …),
    SubaccountCountRows, CountIf(colPCFDataOut, Name = Current.Name, CurrentYear = …, row_ID = …, Number = …, Description = …))
```

Byte-identical expressions. `SubaccountCountRows` is never read. Presumably it was meant to
count per sub-account (without `Description`), which would be the duplicate-sub-account check —
so this may be a *missing* check rather than only dead work.

---

### C-4 · N+1 server round trips when recomputing contract totals

Same `OnTimerEnd`, and the same shape appears on the Capex screen:

```
Patch('CAPEX Project Contracts',
  ForAll(Filter(colCapexProjectContracts, …) As Item,
    { 'CAPEX Project Contract': Item.'CAPEX Project Contract',
      'Total Cost': Round(Sum(Filter('CAPEX Costs', Contract.'CAPEX Project Contract' = Item.'CAPEX Project Contract'), Cost), 0) }))
```

One `Filter` against the server per contract, inside a `ForAll`. This is the largest single
contributor to the "Please wait, saving costs…" wait. In the rebuild it is one grouped query.

---

### C-5 · 654 App Checker findings are baked into the export

`AppCheckerResult.sarif` inside the `.msapp`:

| Rule | Count | Level |
|---|---:|---|
| `acc-TabIndexShouldBeDefinedForInteractiveControl` | 275 | Medium |
| `acc-AccessibleLabelNeeded` | 239 | Medium |
| `app-CollectingReadOnlyTable` | 38 | Medium |
| `app-UnusedVariables` | 28 | Medium |
| `acc-FocusBorderShouldBeVisible` | 18 | Medium |
| `app-ForAllWithMutation` | 16 | Medium |
| `app-WarnInvalidTypeForVariableDefinition` | 12 | Medium |
| `app-SuggestRemoteExecutionHint` (delegation) | 10 + 1 | Medium |
| `app-InefficientDelayLoading` | 7 | Medium |
| `app-ScreenHasManyControls` | 4 | Medium |
| `app-DataSourceDefaultMaxRowsLimit` | 1 | Medium |
| `app-CollectDelegatableDataSource` | 1 | Medium |
| `app-CountRowsGalleryAllItems` | 1 | Medium |
| others | 3 | Low/Medium |

**532 of the 654 are accessibility.** The Cost app is not keyboard-navigable or
screen-reader-usable in any meaningful way today. Fluent v9 + real semantic HTML fixes most of
this for free in the rebuild — worth stating as a deliverable rather than letting it recur.

The 11 delegation hints all sit on `Capex Costs Screen` and land on `Lower()`, `Max()` and
`in`-style `Filter`s over `Devex/Capex Standard Assumptions` and `CAPEX Project Contracts`,
plus `Contracts Screen.OnVisible` doing `Collect` on a delegable source. Combined with the
2000-row cap these are silent-truncation risks, not just slowness.

---

### D-1 · Two orphaned developer scratch screens ship with the app

`Screen1` (15 controls, a `Table` bound to `CAPEX Costs`, a stray ComboBox, two TextInputs) and
`Screen2` (4 controls). Neither is referenced from anywhere except `_EditorState.pa.yaml`, so
they are unreachable — but `Screen1` does instance `cmp_Header` and `cmp_ReportErrorRightPanel`,
so it still costs load time. Do not port; consider deleting from the canvas app too.

---

### D-2 · `CollapseResetKey` is a shipped bug workaround

`vsb_Dev.DevexCapexSummaryPCF` manifest, verbatim:

> `description-key="Bug 13472: change this value (on tab switch / screen OnVisible) to collapse all accounts and subaccounts"`

A workaround promoted to public API. Before copying it into the React component, confirm what
13472 actually was — if the underlying cause is fixed, the rebuild should not inherit the prop.

---

### B-4 · App-wide errors are captured and then never mentioned

`Src/App.pa.yaml` → `App.OnError`

```
=Set(gblReportError, { User: …, ErrorScreen: …, ErrorSource: …, ErrorMessage: …, Timestamp: Now() });
/*
Notify("An error has occurred! If you encounter the issue, please report them via Help --> Report problem. …",
       NotificationType.Error);
*/
```

The capture works; the `Notify` that tells the user is commented out. Combined with B-1 — the
Report-a-problem panel whose flow call is also commented out — a Dataverse fault today produces
**no user-visible signal anywhere and no report**. The only trace is the red warning triangle
next to Help, which is easy to miss (it appears in screenshot r07 and not in r06).

---

### C-6 · The `Margin = No` branch adds the margin anyway

`Src/Contracts Screen.pa.yaml:7551` →
`but_Contracts_RightPanel_NewEdit_Buttons_Recalculate.OnSelect`

```
locSelectedContractTotalCostOfContract: If(
    rad_..._Margin.Selected.Value = 'Margin (BoP Projects Contracts)'.Yes,
    If(
        rad_..._MarginType.Selected.Value = 'Contract Margin Type'.Percentage,
        If(Or(<numeric checks>), Value(calculated) * (1 + Value(pct) / 100)),   <-- no else
        Sum(Value(calculated), Value(fixedValue))
    ),
    Sum(Value(calculated), Value(fixedValue))                                   <-- Margin = No
)
```

Two defects in one expression:

**C-6a — no margin still adds the fixed margin.** The `Margin = No` branch is byte-identical
to the fixed-value branch. It is masked while a user *toggles* the radio, because
`rad_..._Margin.OnChange` sets `locSelectedContractMarginFixedValues: 0` and resets the
control. It is **not** masked when:

- editing a stored contract that has `Margin = No` and a non-zero `Margin Fixed Value`, since
  `OnChange` never fires and the values load straight from the record; or
- creating a Development or Construction contract, where `cmd_Contracts_CommandBar.OnSelect`
  seeds `locSelectedContractMarginFixedValues` from the Fabric standard assumption's
  `marginvalue` and then immediately calls `Select(Recalculate)` — regardless of whether that
  assumption's `margin` flag is set.

**C-6b — a bad percentage wipes the total.** The percentage branch has no `else`, so Power Fx
returns `Blank()` and `'Total cost of contract [EUR]'` is written empty rather than left alone.

Both are pinned by tests in the rebuild (UT-CON-029, UT-CON-030) with the canvas behaviour
preserved as `totalCostOfContractCanvasParity`, so the choice is one line. See decision D3.

---

### D-3 · One validation message tests the wrong field, inverted

`Src/Contracts Screen.pa.yaml:4397` →
`lbl_Contracts_RightPanel_NewEdit_CostsUntilClosingDate_Plan_ErrorMessage.Text`

```
=If(
    Not(IsBlank(txt_..._CostsUntilClosingDate_Actual.Value)),   <-- the ACTUAL field, negated
    gblAppResx.InputBlank,
    …
)
```

Every sibling validator tests `IsBlank(Trim(<its own field>))`. Compare the identical control
440 lines later at `:4837`, which is correct. So this one shows "Input must not be blank" when
the *Actual* field has a value, and never when Plan itself is empty.

**Not a save blocker** — the matching `.Visible` property has its own, correct logic and the
Save gate reads `.Visible`, not `.Text`. The symptom is the wrong message in one state: Plan is
filled but invalid *and* Actual also has a value. Worth fixing because the next person to read
this pattern will copy it.

The two sibling error messages also disagree on number format: `"#,##0"` versus `"###,###"` —
the first renders a zero, the second renders blank.

---

### D-4 · A blank required field disables Save and says nothing

Every `*_ErrorMessage.Visible` on the Contracts panel requires `Not(IsBlank(field))`:

```
=And(Not(IsBlank(txt_..._Plan.Value)), Or(Not(IsInteger(…)), Not(InRange(…))))
```

…while `pcf_..._Buttons_Save.DisplayMode` requires `Not(IsBlank(Trim(txt_..._Plan.Value)))`.

So a required field left empty produces **no message** and a greyed-out Save. The user has no
way to know which of nine conditions is unmet. The same shape is on the payment-target panel.

The rebuild reports the blank (decision D4). Listed here because it is a usability defect in
the source, not only a rebuild divergence.

---

### D-5 · Delete is gated on Edit permission

`Src/Contracts Screen.pa.yaml:445` → `cmd_Contracts_CommandBar.Items`

```
{ ItemKey: "deleteContarct", ItemDisplayName: "Delete", ItemIconName: "Delete",
  ItemEnabled: And(Not(IsBlank(locSelectedContract)),
                   RecordInfo(locSelectedContract, RecordInfo.EditPermission)) }
```

`RecordInfo.DeletePermission` exists and is not used. A user who may edit a contract but not
delete it sees Delete enabled and gets a raw Dataverse 403 — which, per B-4, they are not told
about either.

---

### D-6 · The payment date is a date stored as text

`vsb_paymentdate` on `vsb_BoPContractsPaymentTargets` is **`nvarchar`**, and the canvas control
is a `TextInput` with an `MM/YYYY` placeholder rather than a date picker. The validator parses
it with a regex and reconstructs a comparison date by borrowing `Day()` from the project start.

Consequences: the column cannot be sorted, filtered or aggregated as a date, in the app or
downstream in Fabric, without parsing it every time. Changing the column type is a schema
decision with a migration behind it — flagged so somebody owns it, not proposed here.

Related, in the same validator: `varCompareDate` is bound in a `With` **before** the format
check runs, and `With` binds eagerly. For input that does not match `MM/YYYY` it evaluates
`DateValue("--15")`, which errors — and `App.OnError` then swallows it (B-4).

---

### N-4 · A deleted comment rewrites the stored name of comments nobody touched

`Capex Comments` has a client-assigned sequence number that is never stored in a column of its
own. Instead the Save patches it into the row's **primary name**:

```
Name: $"Comment - {_currentComment.SequenceNumber} - {User().FullName}"
```
(`CapexScreenCode.txt:10012`)

The sequence number is recomputed from scratch every time the panel opens — root comments
sorted by `Created On`, numbered 1..n (`CapexScreenCode.txt:7440-7464`). So deleting a thread
renumbers every thread after it, and because the Save loop patches **all** of `colCapexComments`
(`Filter(colCapexComments, IsButton <> true)`), the next save rewrites the `Name` of rows the
user never opened. The stored name also silently disagrees with reality any time two people are
in the same contract, since the number is a position in one client's list, not an identity.

Replies get it worse: their `SequenceNumber` is blanked (`UpdateIf(colCapexComments, IsRoot =
false, {SequenceNumber: Blank()})`) and then interpolated anyway, so every reply is saved as
`Comment -  - {name}`.

Reproduced, not fixed, per the source-parity rule: `commentName` still builds the name from the
sequence number, `renumberThreads` still renumbers after a delete, and `UT-CMT-037` pins the
behaviour. Marked `// SOURCE DEFECT: N-4` in `data/comments.ts` (`saveComment`) and in
`CommentsPanel.tsx` (`commit`). A real fix is a `vsb_sequencenumber` column plus a name that
does not encode position — a schema decision, so it is flagged rather than taken here.

---

### N-5 · Resolving one comment thread resolves every thread on the contract

The resolve and reopen handlers both scope their `UpdateIf` with this condition:

```
Not(IsBlank(_CurrentId) And ParentCommentID = GUID(_CurrentId))
```
(`CapexScreenCode.txt:9677-9690` for `img_Read_Comment_Check.OnSelect`, `:9824-9835` for
`img_Read_Comment_Reset.OnSelect`)

The `Not()` wraps the **whole** `And`, which is almost certainly not what was meant — the
intent reads as "this row, or a reply belonging to it". For any saved root `_CurrentId` is
populated, so `IsBlank(_CurrentId)` is `false`, the whole `And` short-circuits to `false`, and
`Not(false)` is **`true` for every row in the collection**. Ticking resolve on one thread
therefore resolves every comment on the contract, and Reset reopens all of them.

The damage is bounded — `Resolved` is a flag, nothing is deleted, and a user can reopen what
was wrongly closed — but it silently hides other people's open threads, and the grid's red dot
disappears with them (dots only count unresolved threads).

**Not reproduced**, and this is a deliberate divergence from the bug-for-bug rule: unlike the
other entries here, reproducing it would mean writing incorrect `vsb_resolved` values to rows
the user never selected, which is a data change rather than a behavioural quirk. Our
`resolveThread` / `reopenThread` (`features/capex-costs/comments.ts`) scope to the root and its
own replies, as the canvas plainly intended. Raised for the client to confirm; if they want
literal parity here it is a one-line change in those two functions.

---

### C-7 · A new equal-distribution contract never gets its Average Payment or cluster link

`Src/Capex Costs Screen.pa.yaml` → `btn_GeneratorData_RightPanel_Form_PvModuleType_Buttons_Save`
(control at L17506), at the very end of the Equal Distribution branch, after the cost rows have
been written:

```
Patch(
    'CAPEX Project Contracts',
    LookUp(
        colCapexProjectContracts,
        'CAPEX Project Contract' = locSelectedCostRow.vsb_capexaccountlistid
    ),
    {
        'Average Payment': RoundDown(txt_AddContract_RightPanel_TotalCost_1.Value / locNumPayments, 0),
        'Linked Cluster': If(drp_…_Link_to_Cluster.Selected.Name <> "None", drp_…_Link_to_Cluster.Selected, Blank())
    }
);
```

`locSelectedCostRow` is the row the grid had selected when the panel opened. On an **Edit** that is
the contract, so the `LookUp` finds it. On an **Add** it is the **sub-account** — the contract did
not exist yet — so `'CAPEX Project Contract' = <a sub-account id>` matches nothing and the `LookUp`
returns blank. `Patch` against a blank record writes nothing, silently.

So every equal-distribution contract created through this panel is left with an empty
`vsb_averagepayment`, and with no `vsb_linkedcluster` even when the user picked a milestone in the
dropdown before saving. The same two columns are written correctly the moment the contract is
edited and saved again, which is why the gap is easy to miss: it only shows on rows nobody has
re-opened. Note that the Individual Distribution branch has no equivalent statement at all, so it
is unaffected — this is specific to Equal Distribution.

**Not reproduced.** `saveCostLine` (`data/capexWrites.ts`) computes `vsb_averagepayment` from
`equalDistributionAmounts(...).averagePayment` in the contract payload itself, and binds
`vsb_LinkedCluster@odata.bind` on create as well as on update, so both land on the first save. That
is a silent divergence from the canvas and is being marked as such; whether to keep the fix or
revert to parity is question 4 of **D38 §9**.

---

### D-7 · The two entry paths into the screen select different tabs

`Src/Capex Costs Screen.pa.yaml`:

- `Screen.OnVisible` (L14-301), when the base collections are ready, selects the first **real**
  category — `First(SortByColumns(Filter(colCapexAccountCategoriesNew, !IsBlank('CAPEX Account
  List') && Not(Name = "Overleveraging")), "vsb_order", SortOrder.Ascending))` — and then runs the
  refresh subroutines.
- `tmr_Capex_Initial_Load` (control at L778), which fires when `OnVisible` found the base data
  *not* ready and had to defer, instead sets
  `locSelectedCapexAccountCategory: LookUp(colCapexAccountCategoriesNew, Name = "DEVEX/CAPEX
  Summary")` — the synthetic summary entry, whose `'CAPEX Account List'` is blank.

Both paths are reachable on an ordinary launch; which one wins depends on whether `App.OnStart` has
finished populating `colCapexAccountCategoriesNew` / `…AccountsNew` / `…SubaccountsNew` by the time
`OnVisible` runs — i.e. on timing, network latency and cache warmth, not on anything the user did.
A deep link into the screen therefore sometimes opens on the first CAPEX category and sometimes on
the DEVEX/CAPEX Summary, with no pattern a user can predict. Nothing is lost either way; it is a
consistency defect, and it also means a screenshot or a Tosca module recorded against one path can
fail against the other.

**Not reproduced.** The code app resolves the category from `?category=` on every entry
(`features/cost/capex-costs/Screen.tsx`, `resolveCategory`), defaulting to the Summary tab when the
parameter is absent or unusable, so the landing tab is deterministic and shareable. Recorded here
rather than fixed-and-forgotten; see **D38 §8**.

---

## Part 1c — In the OPEX screen (O&M and Other OPEX)

Found while porting `OpexCostScreenCode.txt` (8,932 lines) into
`features/periods/opexRules.ts` (now `features/cost/periods/opexRules.ts`, 26 Oct 2026). Line
references are into that file unless stated. Every one is
reproduced bug-for-bug with a `…CanvasParity` twin where our corrected behaviour differs, and
each is pinned by a `UT-OPEX-###` test.

| id | what the canvas does | where | our handling |
|---|---|---|---|
| **O-1** | The **O&M** command bar's Edit and Delete carry neither `Not(IsBlank(locSelectedOpexCost))` nor a `RecordInfo` permission check. With a card selected and no row, Edit renders enabled; a read-only row offers both. The Other-OPEX bar has both checks. | `:2867-2881`, `:2882-2922` | reproduced, parity twins |
| **O-2** | **Save is unreachable on Italian projects.** The Italy `Area` dropdown's container is `Visible: =false` — the real condition sits commented out directly above — yet the Save gate still requires a non-blank Area when an Italian project has both inflation toggles on. | `:7571-7576` vs `:8672-8676` | reproduced; `areaFieldVisibleIntended()` holds the corrected answer, unused pending sign-off |
| **O-3** | The delete dialog branches on `IsBlank(locSelectedOpexCost)` where `OnConfirm` branches on its `'Parent Cost'`, so the cascade warning is unreachable while the confirm cascades. The dead branch also interpolates a record it just asserted is blank, and omits the space before `"Cost"`. | `:8843-8847` vs `:8861-8874` | reproduced |
| **O-4** | The **O&M** card badge judges ONE row for a whole device card (`Last(Sort(Sort(cardCosts,'Start Date'),Description))`), so a second cost type on the same device is ignored; its "lands but not aligned" arm returns `""` where the sub-account badge returns `Duration Match`. | `:5222-5297` | reproduced as a separate `omDurationBadge` |
| **O-4b** | The O&M row warning icon never references `ThisItem` in its condition, so it renders on **every** row of a device card whenever the card's last row misaligns. | `:4682-4757` | reproduced |
| **O-5** | `locLastPeriod` sorts by `Name`, which is text — `… - 10` sorts before `… - 2`. From the tenth period onward, Add Period and Delete enable against the wrong row. | `:557-566`, `:2806-2821`, `:2905-2914` | corrected (start-date order) until 26 Oct 2026; **reproduced again** for the Add Period and Delete gates at the product owner's request ("code app must behave like canvas") — `lastPeriodByName` in `opexRules.ts`. The chain display and warning icon keep period order. *(26 Oct 2026: that remainder is an unmarked divergence, open in **D47** §4.)* |
| **O-6** | The start-date picker's device branch reads years off `varLastRelatedPeriod` but **months off `locSelectedOpexCostParent`** — a different record, blank in that branch's own precondition. The months are silently dropped. | `:5862-5864` | reproduced; `startDateDefault` returns `defectiveMonths` so the loss is visible |
| **O-7** | The two period-numbering formulas disagree. The row-select one anchors on the **first** `" - "` and loses the rest of the stem (`"A - B - 2"` → `"A - 3"`); the panel's version is correct. | `:4620-4641` vs `:5630-5663` | both reproduced separately |
| **O-8** | Other-OPEX *Add Period*'s duplicate guard compares `DeviceTypeInProject` on both sides, and both are blank in that mode — so `Blank() = Blank()` matches **every** Other-OPEX row in the project. The guard is project-wide rather than card-scoped. | `:456-466` | reproduced |
| **O-9** | The Inflation Profile cell's else-branch fires when inflation is simply **off**, rendering an empty string — "no inflation" and "inflation 0.0 %" are indistinguishable. | `:1829-1847`, `:4116-4134` | reproduced |
| **O-10** | The **O&M** standard loader chains period 3+ off `Last(Sort(collection, Description, Asc))` where the Other-OPEX loader uses `Period`. From ten periods on, O&M computes the start off the wrong row. | `:3184-3186` | reproduced |
| **O-11** | The Duration **years** dropdown labels test the 1-based `Sequence` index while the caption uses the 0-based value, so the list reads `"0 year", "1 years", "2 years"…`. The months list is correct. | `:6078-6084` | **Amended 26 Oct 2026 (the code wins).** "Reproduced" until `33c1a9d` (23 Oct). The canvas `Items` (`Opex Costs Screen.pa.yaml` L6085-6091) tests `Value-1 = 1`, so the list is correct, "0 years", "1 year". Only `DefaultSelectedItems` (L6066-6084) has the defect, as in Land Lease's LL-D2. The code now renders the correct list and does **not** reproduce the preselected-label quirk. Whether the canvas ever shows that label is open (**D48** §4). |
| **O-12** | The start-date error's `.Text` and `.Visible` are inverted with respect to each other — the label renders empty when a date *is* chosen and hides when it is missing. Cosmetic; the Save gate is independent. Also present in the skeleton. | `:5807-5812` | corrected + parity twin until 23 Oct 2026. Since `33c1a9d` the panel no longer renders `startDateError`, so the message is never shown, as in the canvas. The corrected function and its twin remain, unused by the screen (**D48** §2). |
| **O-13** | `locSelectedRecordTypeAddPeriod` keys off `Left(deviceRow.Name, 3) = "WTG"` rather than the resolved device type, so a generator row named anything else loses its `EUR/WTG` field. | `:2927-2934` | reproduced |

Lesser smells, recorded but not given ids: `colOtherOpexPeriods` is never cleared inside its own
`ForAll` (harmless only because the outer `OnSelect` clears it); the Threshold Individual error
label has a dead `"##"` else-branch; `'Is Standard Contract?'` is deliberately absent from the
hand-save payload.

---

## Part 1d — In the Land Lease screen

Found while porting `LandLeaseCostScreenCode.txt` (6,132 lines, cited `LL:`) into
`features/periods/landLeaseRules.ts` (now `features/cost/periods/landLeaseRules.ts`), diffed against the **newer** `Land Lease Costs Screen.pa.yaml`
export (cited `PA:`). Each is pinned by a `UT-LAND-###` test.

| id | what the canvas does | where | our handling |
|---|---|---|---|
| **LL-D1** | **Period-9 wrap.** The save `Switch` maps P1→P2 … P8→P9 then defaults to **Period 1**, so a tenth period silently becomes a second Period 1. `Add Period` has no cap at all. | `LL:5895`, `LL:388` | corrected; `nextPeriodCanvasParity` / `canvasParityPeriodWrap` twins |
| **LL-D2** | Duration-years `DefaultSelectedItems` compares `Value` where `Items` compares `Value - 1`, so the pre-selected label reads "0 year"/"1 years". | `LL:2619` vs `LL:2635` | reproduced |
| **LL-D3** | `Find` returns the *first* match, so `"A - 3 - 3"` → `"A - 4"`, losing a segment. | `LL:388` | reproduced |
| **LL-D4** | `Add Period` identifies the last period by **`Period`**; `Delete` identifies it by **`Name`**. On an oddly-named chain, Delete is offered on a middle row and refused on the real last one. | `LL:262` vs `LL:370` | both notions exposed; `UT-LAND-110` pins the disagreement |
| **LL-D5** | Deselecting a row clears the sub-account and period but **not** the cost, leaving a stale header. | `LL:1744` | corrected + parity twin |
| **LL-D6** | The blank-start-date error is **inverted**: `Visible: Not(IsBlank(date))` against `Text: If(IsBlank(date), …)`. The message can never be read and a blank start date is written silently. The Save gate never reads this label, so correcting it changes no save behaviour. | `LL:2318-2324` | corrected + parity twin |
| **LL-D7** | With the one-time-payment toggle on and no rate typed, Save requires **no duration, no aggregation, no frequency and no allocation** — writing a period row blank in every economic column. | `LL:5880` clause F | reproduced exactly (`UT-LAND-085`); refusing it would block a shape live data may already hold |
| **LL-D8** | Standard import chains period start dates while iterating assumptions sorted by **Description**, not Period. If the alphabetically-first row is not Period 1, the accumulator never resets and dates chain off the wrong predecessor. | `LL:388` | reproduced (`UT-LAND-120`); callers opt out by pre-sorting |
| **LL-D9** | The import's allocation `Name` uses `'Land Owner'`, which the import never sets, so every row leads with `-`. **Confirmed in live Dataverse**: `"-Standard LL Locations-WTG 111_1"`. | `LL:388` | reproduced |
| **LL-D10** | `% of Revenues` words an identical check differently from every sibling field. | `LL:3068` | reproduced |
| **LL-D11** | Payment amounts say "Value must be a number" where the same validator elsewhere says "Value must be a numeric with two decimal place." | `LL:4953` | reproduced |
| **LL-D12** | Fix Costs calls `fn_Numeric_CC` (the CAPEX instance); every other Land Lease field calls `fn_Numeric_LL`. Harmless until someone edits one instance. | `LL:2942` vs `LL:3071` | noted |
| **LL-D13** | The "Add One-Time payment" delete arm patches the **local collection** only, not Dataverse — the blanking persists only if the user then saves. | `LL:5093`, `LL:5449` | noted |

**LL-A1 (ambiguity, resolved by the client).** `Text(x, "###,###,###,##0.00 %")` — `%` is a ×100
scaling placeholder in .NET, but Power Fx's `Text` reference documents only `0 # . ,`. For the live
`vsb_ofrevenues = 20.00` the two readings give `"2,000.00 %"` and `"20.00 %"`. The client confirmed
against the running canvas app that it displays **`20.00 %`**, so the non-scaling reading ships;
`formatPercentOfRevenuesScaled` keeps the alternative reachable.

---

## Part 2 — In the manager's code-app skeleton

### S-1 · `npm run gates` fails on Windows — path separators

`scripts/check-ownership.mjs:436` and the label gate build baseline keys with
`relative(REPO_ROOT, file)`, which returns `src\features\cost\…` on Windows, while
`reference/ownership-baseline.json` and `reference/label-baseline.json` store
`src/features/cost/…`. Nothing normalises the separator.

Result on this machine:

- `G-OWN`: **16 new, 0 baselined, 16 stale** — every finding unmatched, every baseline stale
- `G-LABEL`: **51 new, 0 baselined, 67 stale** — same signature

The package was verified on Linux (`VSBCloud.md` names `/home/claude/vsb2`), so this was never
seen. Fix is one line per script: `relative(...).split(sep).join("/")`.
**Do not `--update-baseline` to make it green** — that would silently accept 16 real
owning-business-unit omissions.

Everything else passes: G-TYPE, G-LINT, G-IDS, G-MATRIX, G-UNIT (**1,727 tests, 41 files**),
G-BUILD (9.1 s).

---

### S-2 · 12 of the 20 Cost tables are not registered as data sources

`src/data/dataSources.ts` builds the map handed to `getClient()` from `Object.values(ES)` —
and `ES` is the *first*, hand-derived entity-set map in `entities.ts`. The corrected map for
this app is `ES_COST`, declared 700 lines later. Twelve of its tables never reach `getClient`:

```
vsb_capexcommentses            vsb_opexaccounts
vsb_devexcapexstandardassumptionses   vsb_opexsubaccounts
vsb_milestonesstandardassumptionses   vsb_landleasesubaccounts
vsb_spvdevcomappingcapexdevexes       vsb_bopprojectscontractses
vsb_assumptionsbopcontracts           vsb_bopcontractspaymenttargetses
vsb_countryinflationprofiles          vsb_bopcontractsdevcocostses
```

In `power` mode that is: no comments panel, no standard contracts, no DevCo/SPV defaults, no
OPEX accounts or sub-accounts, no Land Lease sub-accounts, no BoP contracts at all. Mock mode
hides it completely. (Counting all phases the shortfall is 46 entity sets across six `ES_*` maps.)

`ES` and `ES_COST` also **disagree** on three names, and `dataSources` uses the wrong one:

| | `ES` (used) | `ES_COST` (correct) |
|---|---|---|
| capexComments | `vsb_capexcomments` | `vsb_capexcommentses` |
| milestonesStandardAssumptions | `vsb_milestonesstandardassumptions` | `vsb_milestonesstandardassumptionses` |
| bopProjectsContracts | `vsb_bopprojectscontracts` | `vsb_bopprojectscontractses` |

`entities.ts:723` documents these three as wrong, in prose, right above the correct map. The
comment is accurate; the code that matters reads the wrong constant.

---

### S-3 · Derived primary keys are wrong for 22 entity sets (9 in the Cost app)

Same file:

```ts
primaryKey: PRIMARY_KEYS[entitySet] ?? `${entitySet.replace(/s$/, "")}id`
```

Strip one `s`, append `id`. That works for `vsb_capexcosts → vsb_capexcostid`. It does not work
for any set ending `-ses`, `-ies` or `-xes`:

| entity set | derived | actual |
|---|---|---|
| `vsb_bopprojectscontractses` | `vsb_bopprojectscontractseid` | `vsb_bopprojectscontractsid` |
| `vsb_capexcommentses` | `vsb_capexcommentseid` | `vsb_capexcommentsid` |
| `vsb_devexcapexstandardassumptionses` | `…assumptionseid` | `…assumptionsid` |
| `vsb_spvdevcomappingcapexdevexes` | `…devexeid` | `…devexid` |
| `transactioncurrencies` | `transactioncurrencieid` | `transactioncurrencyid` |

22 sets are wrong overall. Retrieve/update/delete by id fails on all of them.

**S-2 and S-3 both disappear the moment we run `pac code add-data-source` per table**, which is
the supported path — the file's own header says it is a placeholder. They are listed here
because they are exactly the class of bug that mock mode cannot show, and because 12 unregistered
tables would read as "the Cost app is broken" rather than "one generated file is missing."

---

### S-4 · The two PCF replacements do not exist

`src/components/` has 24 components; `YearGrid` and `SpreadsheetImport` — both named as required
in the manager's own spec — are not among them. The Capex screen header states:

> `vsb_Dev.DevexCapexSummaryPCF` is replaced by the shared `DataGrid` with twelve month columns

`DataGrid` is a flat virtualised list: sticky header, sortable columns, row select. It has no
parent/child expand-collapse, no sticky Grand Total row, no cluster timeline track and no
per-row action menu — the four things the PCF exists for, all visible in screenshot r06. This is
the single largest piece of work left, and the reason the Cost app is the right pilot: the
`DevexCapexSummaryPCF` source is dependency-free TypeScript with a fully commented stylesheet,
so it ports rather than gets reinvented.

---

### S-5 · 16 creates omit the owning business unit; 2 are on Cost screens

From the G-OWN run (the findings are real regardless of S-1):

- `src/features/cost/land-lease/Screen.tsx:227` → `vsb_landleaseallocationwtgs`
- `src/features/cost/contracts/Screen.tsx:243` → `vsb_bopcontractsdevcocostses`

Dataverse derives the owning BU from the caller, so a row created by a German user on a French
project becomes invisible to the French BU-scoped team. It never errors — the row just is not
there later. The other 14 are on PM screens and out of scope for this phase.

---

## Part 3 — In this code app

### CA-1 · Collapsed admin rail clipped its icons and kept the group chevrons (fixed 22 Oct 2026)

On the Application Settings screens, "Collapse Menu" narrowed the rail to 32 px
(`gblAppSizes.LeftNavigation.DecreasedWidth`) but kept the expanded tree. Every admin link is a child
of the "Project Gate" or "Standard Assumptions" group, so it kept the child indent
(`.canvas-rail > div a { padding-left: 20px }`), and its icon was cut off at the rail's edge. Both
group headers still showed their chevrons. Reported by the product owner with a screenshot of
Checklist settings. The PM rail was unaffected because its items are not grouped.

**Fix (`components/LeftNav.tsx`):** follow the live `pcf_Left_Navigation_Menu.Items` formula of
`cmp_Left_Navigation` (lines 100–119). When collapsed, it rebuilds each item without
`ItemParentKey` and with an empty `ItemDisplayName`, so the Nav renders a flat list. The collapsed
PM/admin rail is now that flat list: every screen link at the root as its icon alone, both groups'
links shown, and each group header (no `ItemIconName`) as an empty row of the same height. The
expanded rail and the Cost rail are unchanged. Test: `UT-RAIL-003`. Checked rendered in headless Edge.

### CA-2 · Project Overview never paged past page 1 — page 2 blank, Next then disabled (P-11, found 26 Oct 2026)

**A code-app defect, not a canvas defect.** The canvas never paged on the server — it
`ClearCollect`s a filtered set into `colFilteredProjects` and pages that local collection
(`ProjectDocs/_extracted/msapp/projectmanagement/Src/Project Main Screen.pa.yaml:1605`) — so there
is no canvas formula this diverges from. The defect is in paging machinery this app had to invent.

**Reported** by the product owner, running locally: on Project Overview, Next is enabled on page 1;
page 2 renders blank; on page 2, Next is disabled.

**Cause.** `countedPage` (`data/client.ts`) sent the page size as `top`, which the SDK writes as
`$top=200`; the SDK's `retrieveMultipleRecordsAsync` separately always sends
`Prefer: odata.maxpagesize=500`. In the Dataverse Web API `odata.maxpagesize` is the page size and
`$top` caps the **whole result set**, so no `@odata.nextLink` paging cookie comes back and the walk
never leaves page 1. `loadProjectPage` then treats page 2 as the start of its second segment and
serves the projects with no value in the sorted column. Full walk-through and citations: **D42**.

**Pre-existing.** The deployed build (`310c229`) issues the identical request, so the DEV app has
this bug as well. It was not introduced by the 26 Oct pagination wave.

**Why no test caught it.** Every test of this path drives a fake SDK that returns whatever
`skipToken` the test supplies; none modelled Dataverse's `$top` semantics.

**Not verified against live `VSBCloud_Dev`.** Status and fix: see D42.

### CA-3 · Project Overview showed "page N of N+1" with Next disabled (found 26 Oct 2026)

**A code-app defect, not a canvas defect (SOURCE DEFECT, code-app only).** The canvas pages a local
collection (`ProjectDocs/_extracted/msapp/projectmanagement/Src/Project Main Screen.pa.yaml:1605`),
so there is no canvas formula this diverges from.

**Reported** by the user, live in `VSBCloud_Dev`: the pager read **page 6 of 7** with Next
**disabled**, so the last page could not be reached.

**Cause.** The pager's two halves read different sources: `totalPages` comes from `@odata.count`
(`max(named.page, ceil(count / pageSize))`), while Next comes from the skip-token walk
(`named.hasNext || blank.totalRows > 0`). The walk returned fewer rows than the count. Likely root
cause: `$orderby` was the sort column alone (default `vsb_projectname`, not unique), and Microsoft
documents that a Dataverse paging cookie on a non-unique ordering can skip or repeat rows across
pages. Full record: **D44**.

**Fix (`data/projects.ts`, uncommitted).**
- (a) `vsb_projectid asc` is added as a unique tie-breaker on both segments; the visible order is
  unchanged.
- (b) Once a walk (the named segment, or the tail) has reached the end of the data, `totalPages` uses
  the walk's page count, so the pager cannot promise an unreachable page.

Tests: UT-PROJPAGE-032..039. UT-PROJPAGE-032 reproduces the exact symptom when the fix is reverted.

**Not confirmed:** whether the live data has duplicate names at page boundaries. The user should
confirm page 7 appears after restarting the local servers. Status: see D44. *(The expected page 7 is
superseded by CA-4 / D45: the canvas shows 6.)*

### CA-4 · Project Overview counted one page more than the canvas (found 26 Oct 2026)

**Status: code-app defect, not a canvas defect (SOURCE DEFECT, code-app only).**

**Reported** by the user, by comparing against the published canvas, which showed **6** pages. The
code app showed **7**.

**Cause.** The code app served projects with a sort value and those without one as two segments.
It rounded each segment up separately, `ceil(N/200) + ceil(B/200)`, and started the second segment
on a fresh page. The canvas pages one collection: `RoundUp(TotalRows / 200)`
(`Project Main Screen.pa.yaml:1605`).

**Fix (`data/projects.ts`, uncommitted).** Pages are now one continuous run of 200 over
`named ++ blank`, and the page count is the canvas formula.

**Tests:** UT-PROJPAGE-040..054.

**Also found, not fixed:** the code app hides inactive projects (`statecode eq 0`), while the
canvas lists them. That makes the code app's count lower; it needs a product decision. Full record:
**D45**.

### CA-5 · OPEX O&M merged two devices that share a name (fixed 26 Oct 2026, `4fc8cff`)

**A code-app defect, not a canvas defect.** The canvas filters a card's rows with
`DeviceTypeInProject = ThisItem`, which matches by device **row**.
- **The code app keyed on the name.** It keyed O&M cards, row filtering and saves on the
  device's `vsb_name`, which is not unique.
- **What happened.** On project "0 Test Lucas", two "Dummy-Siemens Gamesa 5-7" cards each showed
  both devices' periods. A save or Add Standard Contract from the second card bound to the first
  device, because `resolveDeviceType` resolves by name.

**Fix.**
- `CostPeriod.deviceId` is read from `_vsb_devicetypeinproject_value` (`data/costBook.ts`).
- Cards are keyed on the device row id (`OpexScreen.tsx`).
- `saveOpexPeriod` and `addOpexStandardContract` bind to the card's id when it has one
  (`data/periodWrites.ts`).
- A period that has not been read back falls back to the one device carrying its name. A name
  shared by two devices resolves to neither, so the period stays on an orphan card.

**Tests:** UT-OPEXUI-027b, UT-OPEXUI-027c. **Not verified** against live data.

### CA-6 · DEVEX/CAPEX opened on the project's start year, not the canvas year (fixed 26 Oct 2026, `4fc8cff`)

**A code-app defect.** The code app had no equivalent of the `App.OnStart` seed of
`gblSelectedProjectYear` (`App.pa.yaml` L205). It therefore opened on the cost-allowed start year,
so a 2015 project opened on 2015 and showed different costs from the canvas, which opens on this
year or on a future start year. A screen test pinned the wrong year.

**Fix:** `panelRules.ts` `onStartSelectedYear`. **Tests:** the `onStartSelectedYear` block in
`panelRules.test.ts` (no `UT-` ids) and the updated `Screen.test.tsx` case. Record: **D50**.

### CA-7 · Land Lease "Allocate to all WTGs" off refilled from every contract (fixed 26 Oct 2026, `5c64900`)

**A code-app defect.**
- **The canvas.** Switching the toggle off falls back to the contract's own stored allocations,
  `colAllocatedWtgsInSelectedLandLeaseCost` (`cmb_…_AllocationWtg_1.DefaultSelectedItems`, LL:3905).
- **The code app.** It passed **every** contract's allocation rows. So a brand-new contract was
  refilled with every generator allocated anywhere in the project.
- **The fix.** The rows are now filtered to `panel.cost.id` (`LandLeaseScreen.tsx`).

**No test pins it.** Record: **D49** §2.

### CA-8 · Land Lease Start Date was disabled on later periods (fixed 26 Oct 2026, `5c64900`)

**A code-app defect.** `dte_…_StartDate_1` sets no `DisplayMode` (LL:2336), so the canvas keeps a
later period's Start Date editable. The code app had locked it with the header fields that
`headerEditable` locks.

**Test:** UT-LLUI-009, inverted to `not.toBeDisabled()`. Record: **D49** §2.

### CA-9 · Add Cost from Table left some contract totals stale (fixed 27 Oct 2026, committed `5d50e2b`, on DEV in `2c7e6aa`)

**A code-app defect in the legacy save path.**
- **What happened.** `saveAddCostSheet` recomputed `vsb_totalcost` only for the contracts named by
  `contractUpserts`. Where a group's rows pointed at different contracts, one contract's total was
  not recomputed and went stale.
- **The fix.** The bulk planner (`savePlan.ts` `buildSavePlan`) computes totals from the final
  state (existing rows, then upserts, minus deletes) for every touched surviving contract. On a
  partial failure, `executeSavePlan` re-reads and rewrites the totals that differ.
- **Scope.** The fix is on the bulk path (`BULK_SAVE = true`). Setting the flag to `false` brings
  the legacy behaviour back.

**Tests:** UT-ACSAVE-006, UT-ACSAVE-019. **Not verified** against live data. Record: **D51** §7.

### CA-10 · Add Cost from Table deletes could fail silently (rule 14) (fixed 27 Oct 2026, committed `5d50e2b`, on DEV in `2c7e6aa`)

**A code-app defect.** `saveAddCostSheet` deleted cost and contract rows through the raw generated
`delete()` (`data/addCostSheet.ts`, formerly lines 255, 327 and 329). That method discards the
`IOperationResult`, so a Dataverse refusal (403, a cascade restriction) looked like success
(CONVENTIONS rule 14).

**Fix:** the legacy path now uses `deleteRecord` (`data/client.ts`). The bulk path's phases 3 and 4
use it too, attempt every id, and report the failed ids.

**Correction (second fix wave, 27 Oct 2026, uncommitted).** The first fix did not cover every
legacy write failure. The legacy path's per-contract `vsb_totalcost` update called
`Vsb_capexprojectcontractsService.update` without `unwrap` (rule 3), so a refused total update
resolved like success and left a stale total. It now goes through `unwrap`.

**Tests:** UT-ACSHEET-LEGACY-001…003 (refused deletes, `addCostSheet.test.ts`);
UT-ACSHEET-BULK-022, 023 (refused and accepted total update, `addCostSheet.bulk.test.ts`).

**Not fixed:** `deleteComment` in `data/comments.ts` still uses the raw `delete()` (CG-051,
`ProjectDocs/Capex Cost Screen/15-GAP-ANALYSIS.md`). Record: **D51** §1.

### CA-11 · Add Cost from Table reported almost every row as changed (fixed 27 Oct 2026, committed `5d50e2b`, on DEV in `2c7e6aa`)

**A code-app defect.**
- **What happened.** `diffRows` (`features/cost/add-costs-from-table/rules.ts`) paired each sheet
  row with its pre-edit self through a map keyed on `rowId`. `Row_ID` is positional, and every
  contract row under one sub-account shares one `Row_ID`, for every year. So each row was compared
  with whichever row of its sub-account came last, and nearly every row counted as changed. On the
  15,000-row bench (`prepare.bench.test.ts`) it reported **14,416 of 14,650** rows; **3,487** really
  differ.
- **What it cost.** Final data was never wrong: the planner (`savePlan.ts` `buildSavePlan`)
  compares every cell with the stored cost rows, so unchanged cells were skipped as no-ops. But
  every falsely "changed" row made its contract a write target, which inflated the contract writes
  of every Save, an unedited one included.
- **The fix.** `diffRows` pairs rows by identity (`rowIdentity`: the contract and year, or account
  number, account name, description and year for a row without a contract), through
  `IdentityIndex`. An identity that two current rows, or two original rows, share cannot be paired
  safely, so every current row carrying it is reported as changed (the ambiguity fallback: at most
  a redundant write, never a lost edit). `prepareSheetSave` (`spreadsheet/adapter.ts`) calls it.

**Tests:** UT-ADDCOST-074…078 (`rules.test.ts`, 078 a property test), UT-ADDCOST-079…083
(`adapter.test.ts`, through a real grid round trip), UT-ADDPERF-001 (the 3,487 count). **Not
verified** against live data. Record: **D51** §11.12.

### CA-12 · Two new same-named contracts under one sub-account pass validation (found 27 Oct 2026, fixed 27 Oct 2026, committed `5d50e2b`, on DEV in `2c7e6aa`)

**A code-app divergence from the canvas, not marked in the code.** Found while fixing CA-11.
- **The canvas.** `tmr__CheckChanges_Add_Costs_To_Dataverse.OnTimerEnd`
  (`Add Costs from Table.pa.yaml`, line 30) counts, per row, the rows that share **all** of `Name`,
  `CurrentYear`, `row_ID`, `Number` and `Description` (`CostCountRows`). `locDuplication` flags
  every row with `CostCountRows > 1`, with " :- There cannot be two contracts with the same name
  under the same sub-account." So two rows with the same name under one sub-account in one year,
  which share a `row_ID`, are refused.
- **The code app.** `validateDuplicateContracts` (`rules.ts`) groups by account name, account
  number, description and year, and flags a group only when it holds **more than one distinct**
  `rowId`. That is the reverse condition. Because every contract row under one sub-account shares
  one `Row_ID`, two such rows are never flagged, and Save stays enabled (UT-ADDCOST-077 pins this).
  The condition fires only when one sub-account appears at two places in the grid, which
  `validateDuplicateSubaccounts` reports anyway. The doc comment marks only the year in the key as
  a deviation, and the canvas key has the year too.
- **What happens on Save.** Both rows resolve to one (sub-account, name) group, so the planner
  makes one new contract.
  - Where both rows have a value in the same month, `buildSavePlan` throws `SheetConflictError`
    ("… has more than one row for <year>") and nothing is written.
  - Where their months do not overlap, nothing stops the save: both rows' cells are written to the
    one new contract. This is from reading the code; no test covers it.

**Status: fixed (canvas parity), uncommitted.**
- **The fix.** `validateDuplicateContracts` now ports the canvas `CostCountRows` rule exactly: it
  flags every row that shares Name, year, `rowId`, Number and Description with another row. The
  message is unchanged: `ADDCOST_MSG.duplicateContract`.
- **Nothing the old condition caught is lost.** The old one-name, two-Row_IDs case is still refused
  by `validateDuplicateSubaccounts`, as the canvas `locDuplicateSubaccounts` refuses it.
- **Tests:** UT-ADDCOST-007, 069, 077 and 084–088.
- **Product impact, to confirm.** A project that already holds two stored contracts with the same
  name under one sub-account, with costs in the same year, now opens with Save disabled. The canvas
  refuses it too.
- **Not ported:** the canvas message prefix (`UniqueID & " : "`). That gap predates this fix.

Record: **D51** §11.12–§11.13.

### CA-13 · After an Add Cost from Table Save, DEVEX/CAPEX showed the pre-save data, then deleted rows came back (found 27 Oct 2026, fixed 27 Oct 2026, committed `94eb07d`, on DEV, D53)

**A code-app defect.**
- **What happened.** A successful Save (`add-costs-from-table/Screen.tsx` `doSave`) navigates
  straight back to `/costs/capex`. Two things then showed the wrong state:
  - **Stale book (1–3 s).** `useSaveAddCostSheet` (`costing/useCostBook.ts`) invalidated the CAPEX
    keys with the default `refetchType: "active"`. The CAPEX screen was unmounted at that moment,
    so its queries were inactive: they were only marked stale, nothing was fetched. On mount the
    screen rendered the cached PRE-save book and refetched in the background.
  - **Deleted rows reappeared (5–20 s on DEV).** With `DEFER_CONTRACT_DELETES` /
    `DEFER_COST_DELETES` (D51 §11.14–§11.16) the deletes were still running when that mount
    refetch read, so removed contracts and cleared cells came back until `followBackgroundDeletes`
    invalidated again after the background settled.
- **The fix (D51 §11.19).**
  - `src/data/pendingDeletes.ts`: a registry of the deferred contract and cost ids, filled when
    the Save resolves and released when the background settles (success or failure). The CAPEX
    book, the Summary totals and the sheet reload leave those rows out.
  - `features/cost/costing/savedSheetPatch.ts` `applySavedSheetToBook`: the cached book is patched
    with what the Save applied (`SavedSheetChanges`, returned by `saveAddCostSheetBulk` as
    `applied`) in `onSuccess`, before `mutateAsync` resolves, so before `back()`.
  - The CAPEX book and totals are invalidated with `refetchType: "all"`, so the confirming read
    starts at save time.
- **Scope.** Bulk path only for the patch; the legacy path (`BULK_SAVE = false`) returns `{}` and
  is only refetched. The Contracts screen's DevCo queries are not filtered.
- **Review fixes (D51 §11.19).** The save's own retry re-read and reconcile read now honour the
  registry too (the reconcile keeps this Save's own deletes); a first book or totals load in flight
  is cancelled before the post-save invalidation; a created contract is patched in only under a
  sub-account of the book's own category.

**Tests:** UT-PENDDEL-001…005, 010…012, 020…022, 030, 031; UT-SHEETPATCH-001…016; UT-ACSAVE-040…044;
UT-ACSHEET-BULK-069…075; UT-ACSHEET-QUERY-009…017; UT-ACSHEET-CACHE-001; UT-BOOK-075, 076. **Not verified** against live
data. Record: **D51** §11.19.

### CA-14 · CAPEX Comments panel: the Year dropdown and its "Required" message were out of line with Type and Month (found 28 Oct 2026, fixed 28 Oct 2026, committed `30061f1`, on DEV)

**A code-app defect** (layout). The canvas has no "Required" text here; it is this app's own
message for an unset payment-date year. *(The message itself was removed on 1 Dec 2026, CA-32.)*
- **What happened.** On a "Comments to payment date" comment with no year, the Type, Year and
  Month dropdowns were not on one line. Type and Month sat lower and were taller than Year, and
  "Required" looked detached from its field. The user reported it with a screenshot on 28 Oct.
- **Root cause.** The three boxes are Fluent `Field`s in one CSS grid row (`typeRow` in
  `features/cost/capex-costs/CommentsPanel.tsx`). That grid kept the default
  `align-items: stretch`, and a vertical Fluent `Field` is itself a grid of `auto` rows. The
  "Required" message gives Year an extra row, so it was the tallest cell. Stretch then grew Type
  and Month to the same height and shared the extra space between their label and control rows,
  which pushed their dropdowns down.
- **The fix.** `alignItems: "start"` on `typeRow`. Each field keeps its natural height, the three
  dropdowns share one line, and "Required" sits directly under Year without moving anything else.
- **Tests.** None automated: jsdom does no layout, so a unit test cannot see the alignment. The
  fix needs a visual check in the running app.

### CA-15 · Cost module: leaving a screen mid-write loses the write's error, and the write guard reads open on return (found 29 Oct 2026, **fixed 29 Oct 2026, uncommitted**)

**A code-app defect, introduced by D58** (the spinners removed).
- **What happens.**
  - The `LoadingOverlay` scrim used to cover the rail and the header as well. Without it, the user
    can navigate away while a CAPEX, OPEX, Land Lease, Contracts or Comments write is still
    running.
  - The write still finishes, but its error banner belongs to the screen that was left, so a
    failure is shown nowhere.
  - A screen re-opened while that write is still running gets a fresh mutation observer. Its
    `writeCommandsDisabled` guard therefore reads "no write pending", so a second write can start
    on the same rows.
- **Severity.** Medium. The non-transactional multi-writes (Land Lease header → allocations →
  period, the OPEX child cascade) can interleave.
- **Fix (planned).** A per-project "write in flight" flag that outlives the screen, plus a
  global error toast for writes whose screen is gone. Record: **D58 §3 item 2**.
- **Fixed (29 Oct 2026, uncommitted, `feature/FixCostBugs`).**
  - *The flag.* Every Cost write hook carries the TanStack `mutationKey`
    `costWriteKey(projectId, family)` (`domain/writeGuard.ts`): CAPEX, comments, O&M / Other OPEX
    (book save, Add Standard Contract), Land Lease, Contracts (4 hooks) and Add Cost from Table.
    `useCostWriteInFlight(projectId)` (`features/cost/costing/useCostWriteFlight.ts`) is
    `useIsMutating` over the project prefix, so it counts a write whose screen has unmounted. It
    feeds `writeCommandsDisabled` (new `writeInFlight` input) on CAPEX, the Comments panel, O&M /
    Other OPEX, Land Lease and Contracts, and Add Cost from Table's `saveButtonDisabled`. Every
    family blocks every other one, as the canvas scrim did.
  - *The status line.* A screen with no write of its own, while a write started elsewhere runs,
    shows `COST_WRITE_MSG.writeRunningElsewhere`, "Please wait, a change started on another screen
    is still being saved..." (**NEW text**, no canvas source; `costWriteStatusLabel`).
  - *The error.* `useWriteFailureReport(screen)` sends the screen's own error text to its banner
    while the screen is mounted, and to the app-wide error toast once it is gone
    (`writeFailureSurface`, `leftScreenFailureToast`). Toast title "A change on the <screen> screen
    could not be saved." (**NEW**); detail: the text the banner would have shown. CAPEX reports
    through a new hook-level `onWriteError` option on `useCapexWrites` (TanStack drops per-call
    `mutate` callbacks after unmount). OPEX's delete and Add Standard Contract moved from
    `mutate(…, { onError })` to `mutateAsync().catch()` for the same reason.
  - *Comments* (also closes the CA-18 follow-up below). The comments Save closes its panel before
    writing and had no error display at all (its rejection was unhandled). A refused save or delete
    now shows `commentsSaveFailed` (**NEW**, "Error: the comments could not be saved completely.
    <cause>") on the CAPEX error banner (`onSaveError`), or the toast once CAPEX is gone, and the
    threads are refetched.
  - *Tests.* UT-WGUARD-FLIGHT-001…010, UT-COSTFLIGHT-001…017, UT-CAPEX-FLIGHT-001…004, 010, 011,
    UT-OPEX-FLIGHT-001…003, UT-LEASE-FLIGHT-001, 002, UT-CONTRACTS-FLIGHT-001, UT-CMT-FAIL-001…003.
    UT-OPEX-NOSPIN-007 and 008 now drive `mutateAsync`.
  - *Known limit.* Between two mutations of one comments commit the in-flight count is briefly 0.
    The CAPEX screen still holds its own `commentsSaving` flag, but a CAPEX screen re-opened at that
    instant could read open for a moment.
  - *Known limit (independent review, 29 Oct).* Add Cost from Table's DEFERRED background deletes
    (`followBackgroundDeletes`, D51 §11.14) are not covered: their mutation settles before they
    finish, so `writeInFlight` is false while they run. This is the existing D51 §11.14 window, not
    a regression.
  - *Review fix.* The CAPEX comments error banner was never cleared, so it stayed up after a
    successful retry. `CommentsPanel` now calls `onSaveStart` before its first write, and CAPEX
    clears its banner there (UT-CMT-FAIL-004; removing the call fails it).

### CA-16 · CAPEX PCF grid: write actions look enabled during a write (found 29 Oct 2026, **fixed 29 Oct 2026, uncommitted**)

**A code-app defect, D58.** While a write runs, the grid's Add, Edit, Delete, Add Standard, Paid
and Comment actions are ignored by the React callback (`gridActionAllowed`). The vendored DOM menus
(`pcf/ui/GridRenderer.js`) still look enabled, so a click silently does nothing. Severity: low (no
wrong data). Fix: pass the pending flag into the renderer and grey the items. Check their
identities by hand, because the label gate does not cover that file. Record: **D58 §3 item 3**.

**Fixed (29 Oct 2026, uncommitted, `feature/FixCostBugs`).** The CAPEX screen passes its
`writesDisabled` to `PcfGrid` as `writeActionsDisabled`, which reaches the renderer as the new
`WriteActionsDisabled` parameter (this app's port only; the vendor control has none). While it
holds, Add New Cost, Add Standard Contract and its submenu entries, Set as paid/unpaid, Comments,
and the row menu's Edit / Comments / Delete are `disabled` with `aria-disabled="true"`. They are
greyed by the vendored stylesheet's own rules (`.pcf-add-dropdown-item:disabled`,
`.pcf-dropdown-item-disabled`); the stylesheet is unchanged, so `pcfCascade.test.ts` still holds.
Each item's click handler also returns early when disabled; `gridActionAllowed` stays as the second
line. The shared helper is `setWriteItemDisabled` (`pcf/ui/ActionDropdown.js`). Identities checked
by hand: these items carry no `data-testid` or `aria-label` (they never did), their captions are
unchanged and pinned by the new test, and the grid ids listed in
`09-tosca-automation-conventions.md` (`capex-month-cell-…`, `capex-comment-…`) are untouched.
Tests: UT-CAPEXPCF-WRITE-001…005 (`capex-costs/pcfWriteActions.test.ts`), UT-CAPEX-FLIGHT-003.

### CA-17 · Land Lease and Contracts: a selection made during a write is cleared when the write ends (found 29 Oct 2026, **fixed 29 Oct 2026, uncommitted**)

**A code-app defect, made reachable by D58.** The success paths clear the selection, as they always
did. Before D58 the scrim made selecting during a write impossible; now selection stays enabled
(decision 2b), so a row picked mid-write is dropped when the write finishes. Severity: low. Fix: keep
the selection unless it pointed at the deleted row. Record: **D58 §3 item 4**.

**Fixed (29 Oct 2026, uncommitted, `feature/FixCostBugs`), marked `DIVERGENCE (D58, CA-17)`.**
- *Land Lease* (`leaseSelectionAfterWrite`, `landLeaseRules.ts`). The save, the standard import
  and the delete capture the selection they started with. On success that same selection is
  still cleared, as on the canvas (LL:5895). A row picked mid-write is kept, unless the delete
  removed its period or its contract.
- *Contracts* (`contractSelectionAfterDelete`, `contracts/rules.ts`). Only what still points at a
  deleted row is cleared: the contract and its target when the contract is gone, the target when
  that target is gone. The screen reads the latest selection through a ref when the delete settles.
- *Tests.* UT-LEASE-SEL-001…005, 010…012; UT-CONTRACTS-SEL-001, 002, 010…013.

### CA-18 · `deleteComment` swallows a refused delete (rule 14) (found 29 Oct 2026, **fixed 29 Oct 2026, uncommitted**)

**A code-app defect, recorded in D56 §7 and never logged here.**
- **What happens.** `deleteComment` (`data/comments.ts`) calls the raw generated `delete()`, which
  discards the `IOperationResult`. The SDK never throws, so a Dataverse refusal (403, a cascade
  restriction) resolves like success.
- **Who calls it.**
  - the CAPEX panel Delete, which removes comments first (both the bulk and the per-row path);
  - the relink reset in the panel Save;
  - the Comments panel.
- **Effect.** The next phase runs anyway: the cost rows and the contract are deleted while a
  comment silently remains. The panel logs show the step as done.
- **Fix.** Route it through `deleteRecord` (`data/client.ts`), as every other delete path does
  (CONVENTIONS rule 14, KNOWN-RISKS "Several delete paths discard the SDK's failure result
  silently"). Then add a test with a refusing fake.
- **Fixed (29 Oct 2026, uncommitted).** `deleteComment` now calls
  `deleteRecord("delete CAPEX comment", "vsb_capexcommentses", id)`. No caller needed a code
  change: each already awaits it inside its `SaveLog` step, so the throw stops the next phase.
  - The bulk Delete's `deleteMany` attempts every comment, then throws; no cost row and no
    contract delete is sent.
  - The per-row Delete stops at the first refusal.
  - The relink reset (bulk and per-row) fails the Save, and no month delete is sent.
  - In each case the log marks the comment step FAILED and lists the later steps as "Not sent".
  - The Add Cost from Table legacy delete (`addCostSheet.ts`) also benefits.
  - The Comments panel now stops its later saves at a refused delete. It still shows no error
    text, the same as for a refused `saveComment` (a gap that predates this fix, left alone).
  - Comments panel now shows the error (fixed with CA-15): a refused delete or save shows
    `commentsSaveFailed` on the CAPEX banner, or the toast once CAPEX is gone (UT-CMT-FAIL-001…003).
  - No new user text.
  - Tests: UT-CMTDEL-001…004 (`data/capexWrites.bulk.test.ts`, refusing fake) and
    UT-CMTDEL-005, 006 (`data/comments.test.ts`, refusing SDK client).
  - The fakes in `costBook.test.ts`, `addCostSheet.test.ts` and `capexWrites.bulk.test.ts` now
    route `vsb_capexcommentses` deletes through `deleteRecord`. The raw generated comment
    `delete()` either throws there or discards a refusal, as the real one does.
  - Mutation check: going back to the raw `delete()` turns UT-CMTDEL-001…004 red. The file was
    restored byte-identically (hash checked).
  - **Behaviour change (independent review, 29 Oct).** `deleteRecord` rejects a **404**, where the raw
    delete "succeeded" silently. So if another user already deleted a comment, these now fail part
    way:
    - the next CAPEX panel Delete (comments phase);
    - the relink paid reset;
    - a comments Save.

    The contract update and the paid reset may already have landed; a retry after a reload works.
    This is correct under rule 14. Add Cost from Table's bulk path instead treats a 404 as "already
    gone" (D51 §11.12); aligning the panel with that is a product choice, not done here.

### CA-19 · Test reliability: UT-ADGATE-910 fails intermittently under the full suite (seen repeatedly since 27 Oct 2026, **fixed 29 Oct 2026, uncommitted**)

**A test defect, not an app defect.**
- **What happens.** `features/admin/admin-gates-approvals/Screen.test.tsx` UT-ADGATE-910 ("Reset
  Gate asks for confirmation first, then issues one reset") fails under a full `npm run verify`.
  It takes about 7 s, and the file passes 33/33 when run alone.
- **Seen in:**
  - the D51 §11.11 run;
  - the E5 run;
  - the D55 run;
  - the 29 Oct runs on `8dc4553`;
  - the `feature/ReadableBulkSaveLogs` verify.
- **Cost.** Each occurrence aborts `verify` before the build, so every gate run needs a manual
  re-run. UT-ADGATE-915 had the same shape and was fixed on 27 Oct by waiting for
  `aria-expanded="true"`, a race on a still-mounted listbox.
- **Fix.** Find the equivalent race in 910 (probably the confirm dialog's async open) and wait on
  the right condition. Do not raise the timeout. Record: TESTING-AND-HARNESS.md ("known timing
  flake").
- **Root cause (traced 29 Oct 2026).** This is not a short `aria-hidden` flicker. In jsdom, which
  has no layout, tabster finds no visible focusable control in a freshly opened Fluent dialog.
  1. Fluent therefore focuses the dialog surface itself.
  2. Tabster registers the surface's modalizer only after that focus. It never activates a
     modalizer whose own element has focus, so no modalizer is active, for the drawer or for the
     alert dialog.
  3. With none active, tabster's deferred `_hiddenUpdate` (a 250 ms timer) marks every modalizer
     `aria-hidden="true"`, the open alert dialog included, and that never reverts.
  4. A default role query therefore works only within those 250 ms. Under load, the
     `within(dialog).findByRole("button", …)` ran later and waited out its 5 s, which is where the
     7 s came from.

  Reproduced: three concurrent heavy runs failed 2 of 2; an added 600 ms wait made it fail
  even alone. Not an app defect: in a browser the dialog's first button is focusable, so the
  modalizer activates.
- **Fixed (29 Oct 2026, uncommitted, test only).** UT-ADGATE-910 queries the panel button, the
  alert dialog and its confirm button with `{ hidden: true }`. The test pins behaviour, so it
  waits for the controls to exist rather than for tabster's a11y state. Other tests in the file
  already do the same (905, 915, 916). UT-ADGATE-906 and 914 open the same dialog and got the
  same change. No timeout was raised and no app code changed.
  - With the 600 ms wait added, the fixed test passes.
  - The file alone: 5 of 5 runs, 33/33 each.
  - Three concurrent `npx vitest run src/features/admin src/features/cost/capex-costs/Screen.test.tsx
    src/features/pm/project-main/Screen.test.tsx` runs, twice: 6 of 6 green, 826/826 each.

### CA-20 · Cost module: no visible busy state after D58 removed the spinners (found 29 Oct 2026, fixed 29 Oct 2026, uncommitted)

**A code-app defect, introduced by D58.** D58 removed the Cost module's loading spinners as canvas
overhead, replacing them with a quiet status line and empty placeholders. In use that left the
screens looking idle while they were busy.
- **What happened.**
  - **Saves.** After Save, Delete and the other writes, only a line of text showed. The grid and
    every command stayed clickable.
  - **CAPEX tab change.** The tab strip sat over an empty body: nothing loaded, nothing moving.
  - **Add Cost from Table.** The click opened a blank screen, through the lazy chunk download, the
    sheet fetch and the grid build.
  - **Effect.** Users clicked twice or clicked anywhere, and could start work on a screen that had
    not finished loading (a double submit on the non-transactional multi-writes).
- **Root causes.**
  - `WriteStatus` drew only a text span.
  - The load placeholders were empty `<div>`s on CAPEX, the Summary tab, Contracts and Add Costs from
    Table.
  - The Cost route's `Suspense` fallback and `CostProjectGate` were empty.
  - OPEX and Land Lease rendered empty card lists, and the Comments panel an empty thread list.
- **The fix (D60).**
  - **Writes.** `WriteStatus` shows the blocking `LoadingOverlay` (spinner and scrim, with the verbatim
    canvas text) until the write has finished and the screen has refreshed, on success and on
    failure.
  - **Loads.** Inline spinners with the original texts replace every empty placeholder.
  - **Unchanged.** The write guard from D58 stays.
- **Tests.** The D58 `UT-*-NOSPIN-*` tests were flipped to pin the spinners (ids kept), and
  `UT-WSTATUS-001…004`, `UT-SHELL-NOSPIN-001/007` were rewritten. New tests are `UT-*-BUSY-NNN`.
  **Not verified** in a browser: the first live check on DEV is owed.
- **Record:** **D60**.

### CA-21 · The project name in the Cost header was smaller and greyer than in the Edit Project header (found 29 Oct 2026, fixed 29 Oct 2026, uncommitted)

**A code-app defect** (typography parity). Reported by the user: on every Cost screen the header's
project name did not match the one on the Edit Project (Project Management) screens.
- **Canvas ground truth.** Both apps' `cmp_Header` render the name with the same control,
  `con_cmp_Header_HeaderText`: `Text@0.0.51`, `Size: =20`, `Weight: Semibold`
  (`projectcosts/Src/Components/cmp_Header.pa.yaml:324-332`, `projectmanagement/…:446-458`). So the
  canvas shows 20 px Semibold in both, and the Edit Project header was right.
- **What differed.**

  | | Cost header (before) | Edit Project header |
  |---|---|---|
  | Element | Fluent `<Text>` plus a Griffel style | plain `<span>` |
  | Font size | 16 px (`fontSizeBase400`) | 20 px |
  | Line height | Fluent default | 28 px |
  | Colour | Fluent text grey | black |
  | Width | capped at 28 characters | no cap, ellipsis on overflow |

- **Root cause.** `components/AppHeader.tsx` rendered the Cost name as a Fluent `Text` carrying a
  Griffel `pageTitle` style (16 px, `maxWidth: 28ch`) next to the `.canvas-project-title` class. A rule
  for 20 px / 28 px existed in `styles/canvas.css`, but it is a plain single-class rule, and the Griffel
  rules (injected at runtime, after the stylesheet) won the cascade. The PM name, a plain `<span>`
  with no Griffel class, received the 20 px rule. The same trap had already been worked around for
  the "Cloud" title (see the doubled-class comment in `canvas.css`).
- **The fix.**
  - **Cost name.** It is now the same kind of element as the PM name: a plain `<span
    class="canvas-project-title">`. The Griffel `pageTitle` style was removed.
  - **One shared rule.** The typography (20 px, 28 px line, 600, `#000`, single line with ellipsis,
    `min-width: 0`, no 28-character cap) now lives only in `.canvas-project-title`. The PM-only
    `.canvas-pm-project-title` keeps just `padding: 0`, so the two headers cannot drift apart again.
  - **Unchanged.** The horizontal spacing and vertical centring of the Cost name, and the PM header
    (it resolves to the same values as before).
- **Visible effect.** On every Cost screen the project name grows from 16 px to 20 px and turns black.
  A long name is no longer cut at 28 characters; it ellipsises at the header's free width, as on the
  PM screens.
- **Tests.**
  - UT-HEADER-010 pins the Cost name as a plain span with only the shared class and no Fluent `Text`
    or Griffel class. UT-HEADER-011 pins the PM name's classes, and UT-HEADER-012 the long-name case.
  - UT-HEADER-013 loads the real stylesheet and checks both headers resolve to the same font (20 px,
    600).
  - UT-HEADERCSS-001..003 pin the shared rule, forbid the PM rule from restating typography, and
    forbid any other rule from restyling the title's font.
  - Mutation checks: restoring a Fluent `Text` fails UT-HEADER-010; 16 px in the shared rule fails
    UT-HEADERCSS-001; a typography override in the PM rule fails UT-HEADERCSS-002.
  - **Limit.** jsdom does not model a browser's cascade between Fluent's runtime rules and a
    stylesheet, so UT-HEADER-013 alone would not have caught the original bug. The structural tests
    are what guard against it.
- **Not verified** in a browser; the first look on DEV is owed.

### CA-22 · Contracts, DevCo Costs: the checkboxes were two different sizes (found 29 Oct 2026, fixed 29 Oct 2026, uncommitted)

**A code-app defect** (UI). Reported by the user: in the Add/Edit Contract panel's DevCo Costs picker
some checkboxes looked big and some small.
- **What differed.** The picker has two levels, and each drew its own box:

  | Level | Control | Box before |
  |---|---|---|
  | Main gallery (the account row) | a drawn SVG in a 32 px button (the canvas `img_Contracts_DevCoCosts_ParentCheckbox`) | about 18.3 px (20 px element, box 22/24 of it) |
  | Nested gallery (the leaf rows) | a native `<input type="checkbox">` (the canvas `chb_…_CostssRow`) | 16 px |

- **Root cause.** The two sizes were set in two unrelated places (an SVG `width="20"` attribute and
  a `width: 16px` rule), so nothing tied them together. The canvas itself had the same split: an
  image with its own padding for the parent, the modern CheckBox control for the leaf.
- **The fix.** One variable, `--devco-check: 18px`, on `.canvas-devco` (`styles/canvas.css`). The
  leaf takes `width` and `height` from it; the parent's SVG is `24/22` of it, so the drawn box is
  exactly that size. The leaf's right margin is `56px - box / 2`, so both columns still centre
  56 px from the row's right edge, as they did.
- **Not changed.** The look: the parent stays the drawn glyph (blue, tick, dash, locked grey) and the
  leaf the native checkbox. Only the size is unified; making the leaf draw the same glyph would be a
  separate, visual decision.
- **Tests.** UT-CONCHECK-001…005 (`contracts/devcoCheckboxStyle.test.ts`) read the stylesheet: one
  variable; the leaf and the SVG both derive from it and nothing else sets either size; the SVG's
  drawn box equals the variable; the column centres match at 56 px. Reintroducing the 16 px leaf, the
  20 px SVG or the fixed 48 px margin each fails them.
- **Not verified** in a browser; the first look on DEV is owed.

### CA-23 · Contracts panel: errors showed under fields the user had not touched (found 29 Oct 2026, fixed 29 Oct 2026, uncommitted)

**A code-app defect** (UX). Reported by the user: the validation messages in the Add/Edit Contract
panel should appear only for fields the user has touched, and a required field left empty should not
show an error until then.
- **What happened.** The panel held ONE flag, `panelTouched`, and every field's error was gated by
  it. The first change to anything in the panel, even ticking a DevCo account, or the screen
  recalculating, set it, and then every empty required field showed "Input must not be blank" at
  once, including fields the user had never visited.
- **Root cause.** The granularity of the flag. Divergence D-4 (blank required fields now report why;
  the canvas showed nothing) made every blank field an error, and the single flag turned them all on
  together. The Payment Target panel and the Rights panel shared the flag.
- **The fix (D61).** A per-field set of touched fields replaces the flag (`TouchedFields`,
  `touchFields`, `visibleFieldError` in `contracts/rules.ts`). A field counts as touched when the
  user edits it or visits it and leaves it (a new optional `onBlur` on the shared `CostField`). A
  recalculation, a radio choice, or the reset of the margin boxes touches nothing. The DevCo
  account error shows once the user has ticked or unticked an account. Opening a panel starts clean.
  The validation itself and the Save gate are unchanged (the Rights panel's Save now reads whether a
  field is invalid, not whether its error is on screen).
- **Consequence to know.** Save stays disabled while any required field is invalid, but a field the
  user has not touched shows no message, so a greyed Save can have no visible reason. See D61 §4.
- **Tests.** UT-CONTOUCH-001…007 (the rules, including the old behaviour kept as a twin) and
  UT-CONPANEL-001…010 (the screen: a fresh panel shows nothing; ticking an account shows nothing;
  clearing a field shows only that field; leaving it empty touches it; a radio touches nothing;
  Margin Yes touches nothing; unticking the last account shows its error; reopening resets; the
  Add Period panel follows the same rule). Five mutations (one flag again, no blur, the margin
  radio touching its resets, the account toggle not touching, no blur on the period percentage)
  each fail them.
- **Not verified** in a browser; the first look on DEV is owed.

### CA-24 · Add Cost from Table: a split contract group that partly landed left its new contracts' totals unrepaired (found 2 Nov 2026, fixed 2 Nov 2026, local branch `feature/AddCostSavePerf`)

**A code-app defect** (data integrity), found by the independent review of the D75 wave.
- **What happened.** `upsertMultiple` splits a group into parallel chunks; each chunk is one
  all-or-nothing request. When some chunks landed and others did not, it threw
  `BulkPartialWriteError`, which deliberately carries no prefix count. For the contract step (1),
  `reconcileScope` then read "count unknown" and marked every NEW contract `unverified`, so it never
  rewrote their totals. Stage (2b) is skipped when (1) fails, so the new contracts that did land kept
  `vsb_totalcost` = the plan's total with zero cost rows, and `SavePlanError` said
  `reconciled: false`. Nothing repaired them unless the user retried from the same sheet.
- **Why now.** Before D75 a group split only from 50 rows. The WS-A tuning (minChunk 10) splits from
  20, so a creates-only group of 20–49 new contracts (for example a copied table) entered the window.
  The same gap existed before for 50+ rows, and for the two-group case (new and existing contracts in
  one step), whose error carried no counts either.
- **The fix (D75 §2.5).** `BulkPartialWriteError.landedIds`: every row of each fulfilled chunk (a set,
  not a prefix). `upsertRowsByAction`'s two-group error (`GroupsWriteError`, still a `DataError`, no
  counts) carries the create group's `landedIds` when they are exact: the whole group when it
  succeeded, the `landedIds` of a partial split, the `rowsCommitted` prefix of a `BulkWriteError`.
  `reconcileScope` compares the landed new contracts and leaves the others out (an upsert of an id
  that does not exist would create a bare contract). An error with neither counts nor ids still
  leaves them `unverified`, as before.
- **Assumption, as before.** A refused chunk is taken as not landed (the same assumption
  `BulkWriteError.rowsCommitted` makes of its failed chunk). A timeout after a server-side commit
  would break it; that is not new.
- **Tests.** UT-ACREV-001…007; 6 mutations, each killed.
- **Not verified live.**

### CA-25 · Add Cost from Table: a sheet opened while a CAPEX write or a Save runs keeps a snapshot read mid-write (found 2 Nov 2026, open)

**A code-app defect** (stale data), found while building D77. Existing behaviour, not caused by it.
- `useCapexWrites`' `invalidate()` does not include the `add-cost-sheet` query key. A sheet opened
  while a CAPEX panel write runs keeps a snapshot read mid-write, and its Save is re-enabled when that
  write ends (it is greyed only while `writeInFlight`).
- Likewise with `BACKGROUND_SAVE` off: if the user leaves the sheet through the rail mid-Save and
  comes back, the Save's success invalidation of the sheet is `refetchType: 'none'`, so the reopened
  sheet is not re-read.
- D77's `'active'` re-read closes this only for background Saves. Suggested fix: invalidate the
  `add-cost-sheet` key (with `'active'`) from every Cost write that changes CAPEX costs or contracts.
- **Not fixed.** Needs a decision on scope; it touches `useCapexWrites`.

### CA-26 · Bulk saves: `existingIds` reads are not gated and can pass Dataverse's 52 requests per user (found 2 Nov 2026, open)

**A code-app risk** (throttling), found by the D75 review.
- `existingIds` sends one read per 40 ids all at once (`Promise.all`): phase 0's verify, the 404
  read-back, the per-row guard and the deep-insert read-back. Writes pass the shared gate
  (`SAVE_REQUEST_LIMIT`, 24 with the D75 tuning, 16 before); reads do not.
- Worst case found: a skipped-verify save whose 1,000-row update group answered 501 reads 25
  batches at once beside 24 writes and 8 deferred deletes, 57 in flight (49 with the legacy gate). A
  429 on a write is not retried. On a retry of a 3,500-row save the phase-0 verify alone is about 90
  reads at once.
- Needs a 501 flag or a large retry to bite. Options: a small read gate (about 8–16) around
  `existingIds`' batches, or a write gate sized against the worst read fan-out. Either changes the
  verify timing, so measure first (`17-ADDCOST-SAVE-PERF-PLAN.md`).
- **Not fixed.** The `TUNED_BULK_TUNING` comment now states the worst case.

### CA-27 · Land Lease (and OPEX, Contracts): deletes go through the generated `delete()`, so a refused delete looks like success (found 2 Nov 2026, fixed 3 Nov 2026, uncommitted)

**Fixed (3 Nov 2026, D79, branch `feature/LandLeaseParity2`, uncommitted).** Every delete in `data/landLease.ts`,
`data/periodWrites.ts` and `data/contracts.ts` now goes through `deleteRecord` (`data/client.ts`), which
checks the result, names the operation and prints its `[VSB]` DATA / ERROR line. No raw
`Service.delete(` call is left in the three files. Tests: UT-PWRITE-032 and UT-LLDATA-014 (a refused delete
rejects); the mocks route every delete through `deleteRecord`. The original finding follows.

**A code-app defect** against CONVENTIONS rule 14, found by the Land Lease parity rule map (row F9,
`ProjectDocs/app-docs/e2e/RULEMAP-land-lease.md`) and confirmed in the source.
- `data/landLease.ts:466-483`: the `remove` arm of every Land Lease writer (project cost, period, WTG
  allocation) is `Vsb_…Service.delete(id)`. The generated method returns `Promise<void>` and discards
  the `IOperationResult`, and the SDK never throws, so a 403 or a cascade refusal resolves as success.
  `applyLeaseWrites` then reports the delete as done and the screen drops the row until a reload.
- The same pattern is in `data/periodWrites.ts` (lines 462-463 OPEX periods, 744, 821, 842-845 Land
  Lease) and `data/contracts.ts` (455, 484, 535).
- The canvas has no `IfError` on these `Remove` / `RemoveIf` calls either (App `OnError` records the
  error, its `Notify` is commented out), so the canvas is equally silent; the code app's rule 14 asks
  for more than parity here.
- Fix: route each through `deleteRecord` in `data/client.ts` (which checks the result), as the CAPEX,
  Add Cost from Table and admin paths already do. **Not fixed**: the parity setup reports app defects and
  does not change app code (E2E-PARITY-PROMPT.md ground rule 4). E2E-LANDLEASE-047 covers the happy path.

### CA-28 · Request log: no `[VSB] HTTP` line is printed under `pac code run` (found 3 Nov 2026; explained and closed 3 Nov 2026)

**Explained, not an app defect (3 Nov 2026, D79).** The HTTP lines are printed; they arrive LATE.
- The SDK (`@microsoft/power-apps` 1.3.1, `telemetry/LoggerManager.js`) gets the `networkRequest` metrics from the
  host through the `PowerApps.AppMonitorReceiver` message receiver, in batches. A read-only probe on the
  same project saw `[VSB] HTTP GET` lines some seconds after the screen's `ACTION Load` line.
- E2E-LANDLEASE-002 looked for an HTTP line straight after the first ACTION line, so it never waited for
  them. It now polls for up to 30 s, and passes.
- With that check reachable, the test found a real rule-23 gap behind it. A query key that has no readable name
  was printed raw, project GUID included (`[VSB] ACTION Load ["land-lease-book","<guid>"]`).
  `app/queryLog.ts` `keyText` now passes the key through the shared `redactIds`, so it prints `<id>`.
  Test: UT-REQLOG-023. This affects every screen's load lines, not only Land Lease.
- Still true: an ACTION Load line counts "0 requests" when the batch of metrics comes after the action has closed
  (D72: "a trace, not an invoice").

The original finding follows.

**A code-app gap** against D72 / CONVENTIONS rule 23, found by E2E-LANDLEASE-002 on the Land Lease parity run.
- Opening Land Lease through the local play URL prints `[VSB] ACTION Load …` and `[VSB] DATA read …` lines, but **no
  `[VSB] HTTP …` line at all**. D72 says every SDK request prints one, fed by the SDK's `networkRequest` metric
  (`platform/powerClient.ts` → `logHttp`).
- Likely cause, unverified: the SDK does not emit the `networkRequest` metric in a locally played app, or the logger
  registration in `powerClient.ts` is not reached there. The deployed app (DEV) has not been checked.
- Effect: the per-request method, path, status, duration and `SLOW` flag are missing from the console, so a slow or failing
  request is visible only through its DATA / ERROR line.
- Next: open the deployed app on DEV and look for `[VSB] HTTP` lines; then decide whether the local case needs a fix. **Not
  fixed.** Report: `E2E-PARITY-REPORT-LANDLEASE-2026-11-03.md`.

### CA-29 · Land Lease: card and some control test ids are built from names, not ids (found 3 Nov 2026, recorded, not changed)

**A code-app gap** against CONVENTIONS rule 16, found by E2E-LANDLEASE-004.
- The nine sub-account cards are `leasecard-<card name>` (e.g. `leasecard-Permanent Access Routes & Crane Pads`). Rule 16
  asks for a stable row id in a repeated control's test id, never a display value.
- Several panel controls carry their own `lease-*` ids (`lease-currency`, `lease-otp`, `lease-years`, `lease-months`,
  `lease-frequency`, …) where the canvas control name exists.
- **Left as they are, on the user's decision (3 Nov 2026):** rule 16 also says "never change an existing value", and tests
  and the parity suite key on these ids. The suite maps them explicitly. If Tosca modules are recorded against the canvas
  names, a later change can add the canvas names; record it then (D79 §5).

### CA-30 · Shared `DateInput`: the calendar button has no `data-testid` (found 3 Nov 2026, fixed 4 Nov 2026, uncommitted)

**A code-app gap** against CONVENTIONS rule 16, found by the D80 parity harness. Its visual lane records the unlabelled
controls of EVERY state, not only the rest state that E2E-LANDLEASE-003 checked.
- `components/DateField.tsx` `DateInput` renders a Fluent `DatePicker` (`@fluentui/react-datepicker-compat`) with
  `aria-label` and `data-testid` on the picker. The picker's own calendar button, a `span` with `role="button"` after the
  input, gets neither the test id nor a caption of its own. Its accessible name comes from `aria-labelledby`, which points at
  the input's generated id (`datePicker-input_r_2o_`).
- Seen in every Land Lease panel with a Start Date: `new-contract-panel`, `-otp-on`, `-inflation-on`, `-allwtg-toggled`,
  `new-period-panel` and `edit-panel` (live run 2, 3 Nov 2026). The component is shared, so every screen with a date field has it.
- **Fixed (4 Nov 2026, on the user's go-ahead "Proceed for fixes in the Code Apps for the LandLeaseScreen"):** the
  calendar button gets `data-testid="<field test id>-calendar"` and the `aria-label` "Open calendar" through the
  DatePicker's `contentAfter` slot; the compat picker's own `aria-labelledby` (the input) is dropped there, because it
  would have won over the caption. A new id only: no existing value changes, and a `DisplayMode.View` field, which draws
  the icon without a button, is unchanged. The component is shared, so every date field in the app gains the id. Pinned
  by UT-DATEFIELD-005. Confirmed live in parity run 16 (4 Nov 2026): no unlabelled control in any of the 11 Land Lease states.

### CA-31 · Add Cost from Table drops unsaved edits when the session project refetches (found and fixed 25 Nov 2026, D162, uncommitted)

**A code-app defect (silent data loss)**, found by the D162 frontend audit (FE-C1-02).

**Cause.**
- The sheet's `loaded` memo (`add-costs-from-table/Screen.tsx`) depended on the identity of the session `project`.
- `ProjectContext` holds `Date`s. TanStack Query's structural sharing never keeps a `Date`, so every refetch of an
  unchanged project handed the screen a new object. That happened on returning to the browser tab once the project was
  5 minutes stale, and after any `qk.project` invalidation.
- The memo then rebuilt the sheet from the server snapshot. The grid re-seeded itself (`SpreadSheet.tsx`, `seededFrom`)
  and `currentRows` was reset.
- The user's unsaved edits were gone. A following Save sent `changedRows: []`, so it reported success and saved nothing.

The sheet query's own `NO_FOCUS_REFETCH` had been added to prevent exactly this, but the project query bypassed it.

**Fixed (25 Nov 2026), in two layers:**
1. The memo keys on `Boolean(project)`. The only project facts the sheet uses, its first and last year, were already keys.
2. App-wide, the `QueryClient`'s structural sharing now keeps equal `Date`s (`app/queryStructuralSharing.ts`, D162 FE-SH-01),
   so an unchanged refetch no longer produces a new object at all.

Pinned by UT-ACIDENT-001…003 (reproduced first: before the fix the grid re-seeded and Save sent no changed rows) and
UT-QSHARE-001…007.

### CA-32 · CAPEX Comments panel: "Required" appeared under Year as soon as "Comments to payment date" was chosen (found 1 Dec 2026, fixed 1 Dec 2026, uncommitted)

**A code-app defect** (a message the canvas does not have). Reported with a screenshot on 1 Dec 2026: add a comment, set
Type to "Comments to payment date", and the empty Year dropdown shows a red "Required" at once.

**Cause.**
- The "Required" text is this app's own (CA-14 already says the canvas has none). `drp_Draft_Edit_Year_Value`
  (`Capex Costs Screen.pa.yaml:9213-9263`) has no validation label, and the canvas Save reads blank comment text only
  (`tgl_Root_IsInvalid`, `:10058-10067`).
- `CommentsPanel.tsx` set the Year field's error state from `paymentDateComplete`, which is false while no month is chosen.
  Choosing the type blanks Year and Month (as the canvas does), so the error showed before the user had touched Year.
- The text was also misleading: D90 made Save follow the canvas, so an empty Year never blocked Save (UT-CMT-045).

**Fixed (1 Dec 2026).** The Year `Field` carries no validation state or message. `missingPaymentDate` stays a rule input
for `canSaveComments`, which ignores it (UT-CMT-045), so Save behaviour is unchanged. The `incomplete` set and the
`DraftCard` prop that only fed the message are removed.
Pinned by UT-CMT-056 and UT-CMT-074 (now assert no "Required" text and no `aria-invalid` on Year).
Not changed: the Year / Month lists, the empty start, Save gating, the `alignItems: start` guard from CA-14.

### CA-33 · CAPEX Comments: after a Save the grid kept a deleted comment's red dot while the "Saving comments..." status had already ended (found 1 Dec 2026, fixed 1 Dec 2026, uncommitted)

**A code-app defect** (the save status ended before the screen was current). Reported 1 Dec 2026: delete a comment, Save, and the
DEVEX/CAPEX grid still shows its red dot for a while after the status has gone; the whole Save feels slow.

**Cause.**
- `CommentsPanel.commit()` ran the writes, then called `writes.invalidate()` and went straight to `finally { setSaving(false) }`.
  `invalidate()` was `void client.invalidateQueries(...)`: it STARTS the re-read of `["capex-comments"]` (the grid's category query,
  one `vsb_capexcomments` read per 40 contracts of the open category) and does not wait for it.
- So the "Saving comments..." status and the greyed controls ended when the re-read began. The grid recomputes its dots from that
  query's data, so the dot of a comment that was already deleted in Dataverse stayed until the re-read landed, with nothing on
  screen saying the grid was not current. The delay is the delete round trip, then the re-read round trip, in sequence.
- The canvas does not do this: its Save runs `Select(btn_Capex_Cost_Refresh_Capex_Cost_Code)` and only then clears the spinner
  (`Capex Costs Screen.pa.yaml:10216-10222`).
- Checked and NOT the cause: `loadComments` has no memo (a re-read always asks Dataverse), the dots are recomputed from the query
  data (`Screen.tsx:446`), and `PcfGrid` repaints on a change of the flags (`PcfGrid.tsx:85-99`). The user's reading of the symptom
  (status ends early, grid stale) was right; the delay itself is not a defect in the data path, it is two sequential requests.

**Fixed (1 Dec 2026).**
1. `useCommentWrites().invalidate()` now RETURNS the promise of `invalidateQueries`, and `commit()` awaits it (success and failure
   paths) before it clears the saving state. The status, the greyed write controls and the grid's own refresh now end together.
   A failed re-read never throws out of the commit; the grid's own query shows its error state.
2. `useCommentWrites().remove` drops a deleted row from every cached `["capex-comments", …]` list in `onSuccess` (a resolved
   `deleteComment` has landed, CA-18), so the red dot goes the moment the delete returns, not when the re-read ends. A list that never
   held the row keeps its identity; a refused delete changes nothing.

Pinned by UT-CMT-GRIDSYNC-001/002/003 and UT-CAPEXINV-OPT-107/108 (001, 002, 107 and 108 fail on the old code).
Not changed: the write order, the 4-wide delete overlap (CA-15), the panel closing first (decision 7a), the re-read itself.
Needs a look in the running app: delete a comment on a contract that has only that one comment, Save, and watch the red dot and the
status line.

### CA-34 · Add Costs from Table: pasting a table again with one contract changed cuts the table off at the changed row (found 1 Dec 2026 by the business stakeholders, fixed 1 Dec 2026, uncommitted)

**A canvas / PCF defect, reproduced by the port** (`SOURCE DEFECT`, D166). Reported: *copy a table from Excel into the sheet and
save; change one contract and copy it again; the table is cut off at the line where the change was made.*

**Steps.** Open Add Costs from Table, select the whole worksheet (the corner cell), paste the 25-line table of
`Example Cost Data Load CAPEX & DEVEX 1.xlsx` (two accounts of 10 contracts), Save. Select the whole worksheet again and paste
that workbook's `Sheet1`: the same table with contract 6 of account 80000 changed. The sheet ends after contract 6.

**Cause.**
- `SpreadSheet.tsx` `handleChange`, whole-worksheet branch (a port of the PCF's `CASE_1_CLEAR_UNCHANGED_ROWS_AND_TRIM`). A paste over
  the whole worksheet is meant to REPLACE the sheet, so the rows after the pasted table are removed.
- It works out the pasted length from the rows that DIFFER from the sheet before the paste (`lastChangedRow`) and keeps
  `slice(0, lastChangedRow + 1)`. A pasted row equal to what the sheet already held is taken for "not pasted".
- So re-pasting a table with one changed contract keeps rows only up to that contract, and every unchanged row after it (the rest
  of the account and the whole next account) is dropped. Changing contract 1 leaves 4 rows, contract 6 leaves 9, contract 10 or
  an unrelated table leaves them all, which is why the bug looked intermittent.
- A first paste is not affected when its last line differs from what the sheet held (an empty or different sheet).
- It is data-losing, not cosmetic: the next Save deletes the dropped contracts with their cost history (`CANVAS_PARITY_DELETION`).

**Fixed (1 Dec 2026), D166.**
1. `useTrimmedGridPaste` reports the number of lines the library receives (`pastedLineCount`). The sheet takes that reading for the
   change the paste causes and keeps `startRow + lines` rows (`wholeSheetKeepRows`). The reading has no time limit (a first version
   dropped it after 2 s, which brought the cut-off back for a big table that the library needs seconds to rebuild, 1 Dec 2026, second
   pass); the user's next mouse or key press in the grid drops one the library never answered. A changed row is never dropped, the sheet
   never grows, a non-paste edit keeps the canvas rule.
2. Unchanged on purpose: a whole-worksheet paste still replaces the sheet (a shorter table removes the rows after it), an identical
   paste leaves the sheet alone, the header stays, the cell rules are untouched.
3. The canvas rule stays as `wholeSheetKeepRowsCanvasParity`; `WHOLE_SHEET_PASTE_EXTENT = false` brings it back.

Pinned by UT-ADDCOST-PASTE-010..015 (the real sheet; 010, 011, 012 failed before the fix, 014 failed against the 2 s window) and
UT-ADDCOST-PASTE-020..026.
Needs a look in the running app with the stakeholders' workbook: first paste and Save, then `Sheet1` and Save, and confirm that all
25 rows stay and only contract 6 changes.

### CA-35 · Add Costs from Table: pasting a table with a wrong entry (for example Apply VAT) copies it only down to the row with the error (found 1 Dec 2026 by the business stakeholders, fixed 1 Dec 2026 with CA-34, uncommitted)

**The same defect as CA-34, reached by a wrong entry instead of a changed number** (`SOURCE DEFECT`, D166). Reported: *copy a table
from Excel with a missing or wrong input (for example "Apply VAT"); it should copy the whole table and show the validation error;
instead it only copies down to the line of the validation error.*

**Steps.** Open Add Costs from Table with the table already on the sheet (pasted before, or loaded from a Save), select the whole
worksheet (the corner cell) and paste the same table with one wrong entry (Apply VAT "Maybe", or a Cost Paid By or Depreciation that
is not in the list, or a text where a month figure belongs). The sheet ends at that row.

**Cause.**
- Each cell rule cleans a wrong entry to blank (Cost Paid By DevCo or SPV, Depreciation and Apply VAT Yes or No, months whole
  figures), and the validation then reports the blank (`validateMissingMetadata`: "Depreciation, ApplyVAT or CostPaidBy missing").
  Both parts work and are not the cause.
- The cut-off is the CA-34 rule: the whole-worksheet paste kept the table only down to the last row that DIFFERS from the sheet.
  The row with the wrong entry is the one row that differs from what the sheet already held, so it was taken for the end of the
  pasted table and every unchanged row after it was dropped. Wrong entry in contract 6 left 9 rows, in contract 3 left 6, in the first
  contract left 4; in the last contract nothing was cut, which made it look intermittent.
- A first paste into a sheet whose later rows differ (an empty or different sheet) is not cut, as for CA-34.
- It is data-losing: the next Save deletes the dropped contracts with their cost history (`CANVAS_PARITY_DELETION`).

**Fixed (1 Dec 2026).** By the CA-34 fix (D166): the paste's own length, read from the clipboard, decides how many rows stay, so the
row with the error no longer ends the table. The wrong entry is still cleaned to blank and the validation still reports it, as the
canvas does. Nothing was added for this bug beyond tests.

Pinned by UT-ADDCOST-PASTE-030..034 (the real sheet and the read-back and validation the screen runs; 030, 031, 032, 033 fail with
the canvas rule: 9, 6, 4 and 10 rows instead of 25). Needs a look in the running app: paste the stakeholders' table, put "Maybe" in
Apply VAT of one contract in Excel, paste it again, and confirm that all rows stay, that cell is empty and the validation message
appears.

### CA-36 · Error messages drawn bold where the canvas draws them regular (bug 15434, second pass; found 1 Dec 2026 by the application-wide audit, fixed 1 Dec 2026, uncommitted)

**A code-app defect** (typography). The 1 Dec fix for bug 15434 (Tanya Amera, `3a829a1`) made the messages regular on the screens she
touched. An audit of every screen (`ERROR-MESSAGE-WEIGHT-AUDIT-2026-12-01.md`, static: canvas source against the code, 312 canvas error
labels: 203 regular, 105 Semibold, 4 Bold) found seven places that still drew bold where the canvas label sets no `FontWeight`.

**Cause.** `canvas.css` draws every Fluent `Field` validation message 600 (`.fui-Field .fui-Field__validationMessage`, 0,2,0), so a
message is regular only where a rule of at least that strength reaches it. Two ways it did not:
- **Portal.** A `FormPanel` drawer renders outside the page, so a rule on the page body does not reach it (General Data's shareholding
  and cluster-change panels).
- **Too weak.** `errorClassName` / `validationMessage.className` carry a single class (0,1,0) and lose to the shared 0,2,0 rule, even when
  the class names a weight (Checklist's Comment error, Admin Default Checklists, Admin Gates Approvals, Admin Cost's DEVEX drawer).

**Fixed (1 Dec 2026), each with a three-class descendant rule (`& .fui-Field .fui-Field__validationMessage`, regular):**
1. General Data: both side panels (custom shareholder name and percentage; the eight cluster-change chain-date errors), through a
   `panelClassName` (`panelMessages`) on the drawer.
2. Checklist: the change-cluster panel's Comment error (the weight only; its size and spacing are as they rendered).
3. Admin Default Checklists: the task Description error.
4. Admin Gates Approvals: the Gate and Check List dropdown errors and the four people pickers.
5. Admin Cost: the DEVEX drawer's Subaccount, Unit and Cost errors (`devexMessages`); the contract / period drawer stays semibold, as its
   canvas labels are.
6. Add Costs from Table: the "N validation error(s):" heading was a `<strong>` (700); the canvas validation text sets no weight. Text unchanged.

Pinned by UT-ERRWEIGHT-001..006 (the source: the rule is on the right class and the panel gets the class) and UT-ERRWEIGHT-007 (the CSS
Griffel really injects for the DEVEX class); all seven fail on the old code.
**Not changed (the other direction):** about 35 messages the canvas draws Semibold are regular here (OPEX, Contracts, the Capex month errors,
Planning's height limitation, General Data's duplicate shareholder), and Tanya's two canvas-identity findings. Needs a look in the running app
(computed style of each place above): the audit could not render the screens. *(The semibold half was fixed afterwards: CA-37.)*

### CA-37 · Error messages drawn regular where the canvas draws them Semibold (bug 15434, the other direction; found 1 Dec 2026 by the application-wide audit, fixed 2 Dec 2026, uncommitted)

**A code-app defect** (typography, the opposite of CA-36). The audit found about 35 messages whose canvas `*_ErrorMessage` label sets
`FontWeight.Semibold` but which the code drew regular (400). In the canvas the labels are measured from the YAML (Contracts 14 of 16,
OPEX 11 of 11, Capex 12 of 24, Planning 1 of 4, General Data 1 of 23).

**Cause.** The Cost screens draw their field errors with the shared `CostField` / `CostSelect` span, `.canvas-field-error`, which
`canvas.css` makes 400 for every caller; only Land Lease had added its own semibold rule. A rule per screen would have been wrong, because
inside one screen some canvas labels are regular (the Contracts closing dates, the three Capex errors of Description, Total Costs and dates).
Planning's height limitation lost to the page's blanket 400 (CA-36 side effect, the one semibold label of that screen).

**Fixed (2 Dec 2026), field by field.**
- `CostField` has an opt-in `errorWeight="semibold"`: the error span carries `data-error-weight` and ONE `canvas.css` rule
  (`.canvas-field-error[data-error-weight="semibold"] { font-weight: 600 }`, 0,2,0) draws it 600. Everything else stays 400.
- **Contracts** (11 fields): Description (contract and rights), Total Costs overwrite (contract and rights), Margin % and fixed, the three
  payment-target fields (description, payment date, total) and the Plan / Actual figures before and after the closing date. The two
  closing-date errors, the Notes field and the DevCo costs line stay regular (the canvas label is regular, or there is none).
- **OPEX** (all of the panel): the five numeric boxes, Description, Inflation start year, Individual threshold, and the two `Text`
  errors (inflation profile, threshold type) through their shared class.
- **Capex**: the twelve month-box errors only (one raw span, `data-error-weight`).
- **Planning**: the height limitation error, with a (0,4,0) rule on its wrapper.
- **General Data**: the duplicate-shareholder error (`lbl_ShareholderEntity_Error_GeneralTab`).

Pinned by UT-ERRWEIGHT-010..017. **Not changed:** the colour of the General Data duplicate error (the canvas uses RGBA(189,49,51), this app
`akzent5`), the OPEX and Land Lease StartDate errors the code never renders (O-12, LL-D6), Tanya's two canvas-identity findings. Needs a look
in the running app: the computed weight of each field above (600), and of the regular ones that must stay 400.

### CA-38 · Add Costs from Table: Cost Paid By does not follow the sub-account after Add Row or a paste, and is not checked against the DevCo/SPV mapping (reported 2 Dec 2026, fixed the same day, uncommitted until approved)

**Reported by the business stakeholders.** In the CAPEX/DEVEX Add Costs from Table sheet, adding a row does not give the right Cost Paid By for the sub-account, although the Dataverse table `SPVDevCo Mapping Capex Devex` holds the exact mapping; and a row (or rows) pasted from elsewhere is not validated for Cost Paid By in real time, before Save.

**What the live mapping holds (VSBCloud_Dev, read through the active pac profile on 2 Dec 2026).** 42 rows, one per sub-account: `vsb_namesubaccount` (lookup) and `vsb_devcospv` (DevCo 952850001, SPV 952850002), no duplicates. Four mapped sub-accounts (80000_0, 81000_0, 81000_1, 85002_0) are inactive in the chart, so the sheet never loads them; the active 83000_0 has no mapping row.

**Causes (three code-app defects and one rule the canvas never had).**
1. **Add Row forgot its place.** `SpreadSheet.tsx` cleared the remembered selection after the first Add Row (PCF behaviour). A second Add Row with no click in between went to the END of the sheet, under the LAST sub-account, with that sub-account's mapping (reproduced with a probe before the fix).
2. **A pasted row was never seeded.** Only Add Row (bug 15410) took the mapping. A pasted contract row with a blank Cost Paid By stayed blank.
3. **The check said nothing useful.** A blank Cost Paid By was part of the canvas's one generic line, "<number - name> : Please fill out the missing cost information.", which names neither the field nor the contract, and one line covers every row of a sub-account. A pasted value that is not DevCo or SPV (for example "Dev Co") was turned blank without a word.
4. **A value was never compared with the mapping.** The canvas does not do it either: it hands the mapping to the PCF for Add Row only. Pasting DevCo under an SPV-mapped sub-account saved silently (the stakeholders' example workbook does this for 80000_0 and 80001_0, 20 rows per sheet).

**Why the mismatch is a notice, not an error (product owner, option (a)).** In DEV, 2,870 of the 5,623 stored contracts with a Cost Type (51 %) differ from the mapping; the canvas lets a user switch Cost Paid By after a confirmation. A blocking rule would stop most projects from saving.

**Fixed (2 Dec 2026), D167.**
- Add Row leaves the new row selected, so the next Add Row (or Delete Row) acts next to it, under the same sub-account (`ADD_ROW_FOLLOWS_NEW_ROW`, UT-ADDCOST-CPB-010).
- A contract row a PASTE brings in with a blank Cost Paid By takes the default of its sub-account (`seedPastedCostPaidBy`, UT-ADDCOST-CPB-020..022). A pasted DevCo or SPV is never replaced; a value that is not DevCo or SPV is not replaced either, it stays blank so the check names it.
- A blank Cost Paid By has its own validation line per row, in the validation list: "<number - name> - <contract> : Cost Paid By is missing or is not DevCo or SPV. Please select DevCo or SPV." It blocks Save, as every validation does (`validateCostPaidBy`, UT-ADDCOST-CPB-001, 002). Depreciation and Apply VAT keep the canvas line.
- A notice, never an error, for a row the user added or whose Cost Paid By the user changed against the stored contract when it differs from the mapping (`warnCostPaidByDiffers`, UT-ADDCOST-CPB-003..006). Stored contracts the user did not touch give none.

**Not changed:** the canvas default of DevCo for a stored contract with no Cost Type; the mapping table itself (nothing writes it); an inactive mapped sub-account. **Needs a look in the running app:** two Add Rows in a row, a paste with blank, valid and invalid Cost Paid By, and the notice list.

### CA-39 · Add Costs from Table: a row without a Cost Description is neither reported nor saved (reported 3 Dec 2026, fixed the same day, uncommitted)

**Reported by the product owner.** In the Excel-like sheet, when a row is added, or an existing row has no Description, nothing is validated in real time. A message "Cost description required" was asked for, in the style of the other validation messages.

**Cause (a canvas / PCF defect the code app inherited).** The sheet keeps a row only when its description is filled: `sanitizeSpreadsheetData` (the PCF's fill-down step, `SpreadSheet.tsx`) pushes a row only when `col2.value !== ""`, and `outputRowsToSheetRows` drops `Description.trim() === ""` again. A row without a description therefore never becomes a `SheetRow`, so none of the six validations can see it. Add Row inserts such a row on purpose (Depreciation and Apply VAT "Yes", Cost Paid By seeded, no description), so a freshly added row sat in the sheet, valid-looking and ignored.
**A second effect worth knowing:** an EXISTING contract whose description was cleared also left the read-back, which every deletion planner reads as "the user removed this row": the next Save deleted the contract and its cost history (`CANVAS_PARITY_DELETION`, D51). It is refused now until a description is typed or the row is deleted.

**Fixed (3 Dec 2026), D168.** `validateCostDescription(grid)` in `rules.ts` reads the GRID (the one place the row still exists) after every settled edit and again on Save:
- a contract row (Account Number and Account Name both blank) with a blank description (spaces count as blank) and anything else in the row is reported as `<number - name> : Cost description required.`, the same shape as the other lines, once per sub-account (named after the nearest label row above, the one Add Row reads). A row with every cell empty is a blank line and is not reported.
- it shows in the same "N validation error(s):" list and blocks Save like every validation. A fresh load shows none.
- Tests: UT-ADDCOST-DESC-001..007 (the rule) and UT-ADDCOST-DESC-010..014 (the real screen: clear a description, Save straight after, type it back, an Add Row row, a fresh load; 010-013 fail with the check switched off).

**Not changed:** the six canvas validations and their texts; a row with every cell empty (still a blank line); what Save sends. **Needs a look in the running app:** Add Row then look at the list; clear an existing description; type it back.

### CA-40 · Add Costs from Table: a pasted sub-account the sheet does not hold is reported as "Cost entered below Account instead of Sub-Account" (reported 3 Dec 2026, fixed the same day, uncommitted)

**Reported by the product owner, with a screenshot and the messages.** Pasting the stakeholders' two-account table (80000 and 80001, ten contracts each, all Cost Paid By DevCo) gave one validation error, "80000_0 - Turbine / PV Supply Agreement: Cost entered below Account instead of Sub-Account.", and ten notices, all for 80001_0 and none for 80000_0.

**Cause (a canvas message defect the code app inherited; the data makes it visible).** The rows of `80000_0` ARE under a sub-account. But `80000_0` is **inactive in VSBCloud_Dev** (so are `80000`, `81000_0`, `81000_1`, `85002_0`; read 2 Dec 2026), and the sheet loads the ACTIVE sub-accounts of its category only (`loadCapexChartRows`, `filter: ACTIVE`). The paste's rows match no loaded sub-account, so `subAccountId` is null. The canvas treats every such row alike (`colNonExistingSubaccountsPCF` = `IsBlank(SubAccountID)`, `Add Costs from Table.pa.yaml` line 30) and gives it the one text "Cost entered below Account instead of Sub-Account.", which is right for a cost under an ACCOUNT row (`80000`) and wrong for a row under a sub-account the sheet does not hold: an inactive one, an unknown one, or one of another category.
**The missing notices are the same cause:** the Cost Paid By mapping is read per loaded sub-account (`payerDefaultsByNumber`), so `80000_0` has none; its rows cannot be saved anyway. The ten notices for `80001_0` are correct (mapped SPV, pasted DevCo; CA-38).

**Fixed (3 Dec 2026), D169.** `validateCostOnAccount` tells the two apart by the number's shape (a sub-account number is `digits_digits`, an account number has no `_`): a sub-account the sheet does not hold now says `80000_0 - Turbine / PV Supply Agreement : Sub-account not found in this category or inactive. Please remove its rows.` (once per sub-account, in the validation list, blocks Save as before); an account number keeps the canvas text. `UNAVAILABLE_SUBACCOUNT_OWN_MESSAGE` (`rules.ts`, `true`) is the way back to the canvas text. Tests UT-ADDCOST-SUBUNAVAIL-001..003 and 010 (the stakeholders' paste end to end: one error and ten notices, none about "below Account"); UT-ADDCOST-006 now uses an account number (it had used a sub-account number).

**Not changed:** whether the sheet should accept inactive sub-accounts at all (DEV holds 392 contracts under the inactive `80000_0`, which the sheet does not show); the canvas rows cannot say which of the three reasons applies, and neither can this app (it only reads active rows). **Needs a look in the running app:** paste the table again and read the validation list.

### CA-41 · Add Costs from Table: Ctrl+A does not select the worksheet, so a pasted table lands at the last clicked cell (reported 3 Dec 2026 as "only the rows up to the last change are pasted"; fixed the same day, uncommitted)

**Reported by the product owner on DEV.** Excel copy of the sheet's data, a change in Excel, copy of the complete rows, paste into the sheet: before any Save, not all rows are there, only those up to the last change. The user pressed **Ctrl+A** before pasting.

**What was and was not reproduced (real Chromium, the real grid component on the Vite dev server, a real clipboard and Ctrl+V; 25-row and 141-row tables, 36 and 180 months, Excel line breaks and Copy Table line breaks, the change at the start, middle and end, a click or key press during a slow paste).** The CA-34 cut-off itself did NOT reproduce: every paste made through the corner cell kept every row (CA-34's fix is in the deployed history: `2d4c98c` is an ancestor of `cf75445`). What DID reproduce is the Ctrl+A path.

**Cause (a PCF limitation the code app inherited).** react-spreadsheet 0.9.5 has no Ctrl+A / Cmd+A shortcut (its meta-key handler table is empty; "select the whole worksheet" exists only as a click on the corner cell). In the sheet Ctrl+A therefore changes nothing, and the library writes a paste at its ACTIVE cell. Only the corner selection sets the active cell to A1, which is what makes a paste replace the sheet from its first row (CA-34's whole-worksheet path). After a click anywhere else, then Ctrl+A, then paste, the table started at the clicked cell:
- clicked the header cell: correct (the active cell is A1);
- clicked the first label row: 26 rows, 21 rows differ from what was pasted; a contract row: 29 rows, 23 differ; a month cell: 33 rows, 23 differ, the account number and name written into month columns;
- label rows are read-only, so they keep their old values while the pasted rows move around them: a table that looks cut or scrambled around the point where the user clicked.
The effect depends on where the user clicked last, which is why it looks like "up to the last change". It is the closest real defect to the report found; the exact reported count of rows was not seen.

**Fixed (3 Dec 2026), D170.** Ctrl+A / Cmd+A in the grid presses the corner cell (`selectAllOnShortcut`, `SpreadSheet.tsx`): the whole worksheet is selected, the active cell is A1, and the next paste replaces the sheet from its first row. Not while a cell is being edited (an input keeps its own select-all), not with Shift or Alt, and the "a" never reaches the library (it would have started editing the active cell). `SELECT_ALL_SHORTCUT` (`true`) is the way back. Real Chromium, eight Ctrl+A scenarios (click on the header, a label row, a contract description, a month cell, the corner; Excel copy with stray rows; changes in either account): 0 rows differ in all eight (4 of them differed before). Tests UT-ADDCOST-SELALL-001..004 (001 and 002 fail with the switch off).

**Second part (found by the end-to-end test of 3 Dec 2026, see below).** A table copied WITH its header row and pasted after a click on a data cell, or with the row numbers selected from the first DATA row, started at that cell too (the same cause, without Ctrl+A). It now selects the whole worksheet first when the pasted text starts with the sheet's own first three header cells (`startsWithTableHeader`, `HEADER_LED_PASTE_SELECTS_WORKSHEET`); rows pasted WITHOUT a header still go to the clicked cell (UT-ADDCOST-PASTE-040..042, UT-ADDCOST-SELALL-005, 006).

**Not changed:** a paste of rows WITHOUT a header made with a plain click still lands at the clicked cell, as in the PCF and in every spreadsheet; a paste that equals the first rows of the sheet but is shorter leaves the sheet alone (D166 Q2), while a shorter paste that changes a row replaces it (D166 Q1). **Needs a look on DEV:** click a cell, Ctrl+A, paste the table.

### CA-42 · Add Costs from Table: a row without a description makes the sheet say "<sub-account> is duplicated" (found 3 Dec 2026 by the Excel round-trip test, fixed the same day, uncommitted)

**Found by the end-to-end test, not reported.** After "Cost description required" (CA-39) was in place, an Excel round trip that cleared one description, or added a row without one, gave TWO validation lines: `<sub-account> is duplicated. Please ensure it is unique.` and `<sub-account> : Cost description required.` The first is false.

**Cause (a PCF defect, `sanitizeSpreadsheetData`).** It bumps its `Row_ID` group counter at an account row, a sub-account row, AND at every row with an empty description (`col2.value.length === 0`), then drops that row. The contracts after it get a different `Row_ID` than those before it, so one sub-account (one uniqueId and year) looks like it sits at two places and `validateDuplicateSubaccounts` reports it. Any blank line inside a sub-account's block did this, in the canvas too (an Add Row row, a blank line pasted from Excel).

**Fixed (3 Dec 2026), D171.** Only an account or sub-account row starts a group (`BLANK_ROW_STARTS_NEW_GROUP`, `SpreadSheet.tsx`, `false`; `true` is the PCF). A sub-account that really sits at two places is still reported (UT-ADDCOST-ROWGROUP-004). Tests UT-ADDCOST-ROWGROUP-001..004 (001..003 fail with the switch on). Real Excel: the two CA-39 scenarios give one line each.

### CA-43 · Add Costs from Table: a row that differs from the DevCo/SPV mapping gave no notice when it was already stored that way (reported 3 Dec 2026, fixed the same day, uncommitted)

**Reported by the product owner (DEV, project "Revenue Individual Hedge Volume").** The Wind Turbine table (sub-account `80001_0`, mapped SPV) was pasted with 6 of its 8 contracts on DevCo, and the sheet showed no validation line from the mapping. The product owner expects every such row to be flagged.

**Cross-check against Dataverse (read 3 Dec 2026).** `vsb_spvdevcomappingcapexdevex`: `80001_0` = SPV, active. `vsb_capexprojectcontract.vsb_costtype` of the project's 8 contracts under `80001_0`: DevCo for 1, 4, 5, 7, 72, 9 and 91, SPV for 8. The paste had contract 1 changed to SPV and the other seven as stored. Replayed through the real rules with these stored values: 0 errors and 0 notices.

**Cause (a rule of the code app, CA-38 / D167 option (a), not a defect of the canvas).** The notice was built to fire only for a new row, or a row whose Cost Paid By the user CHANGED against the stored contract, because about half of the contracts in DEV differ from the mapping and a sheet could open with many lines. Contracts 4, 5, 7, 72, 9 and 91 were stored DevCo and pasted unchanged, and contract 1 was changed TO the mapped value, so none qualified. The product owner confirmed (3 Dec 2026) that every row disagreeing with the mapping must be flagged.

**Fixed (3 Dec 2026), D172.** `warnCostPaidByDiffers` notices every row whose Cost Paid By is DevCo or SPV and differs from the mapping of its sub-account, stored and unchanged ones too, as the sheet opens and as it changes. Still a notice, never an error: Save stays enabled. One line per row in the same wording ("<number - name> - <contract> : Cost Paid By is DevCo, but the DevCo/SPV mapping of this sub-account says SPV. This will influence the liquidity planning and BoP."). A blank or invalid value is still `validateCostPaidBy`'s, and a sub-account without a mapping gives none. `COST_PAID_BY_NOTICE_ONLY_FOR_CHANGES` (`rules.ts`, `false`; `true` is the first rule) is the way back. Tests UT-ADDCOST-CPB-005 (rewritten), 007 (the project's table: 6 lines) and, through the real screen, UT-ADDCOST-CPB-010, 011 (005 and 010 fail with the switch on).

**Consequence to know:** a project whose stored contracts differ from the mapping now opens with one line per such contract in the "notice(s)" block (non-blocking, it scrolls). In DEV about half of the contracts do (2,870 of 5,623 with a Cost Type, read 2 Dec 2026).

**Second part, CA-44 (same day): it is a WARNING, drawn and worded as one.** The product owner stated the rule: a Cost Paid By that differs from the DevCo/SPV mapping (for example a contract created from the Add/Edit Cost right panel with another payer than the mapping) must be a warning that never blocks Save, whereas a missing Cost Description is a mandatory validation, an error, that blocks Save. The code already did exactly that (Save is disabled only by `canSave`, which reads the validation errors; the mapping lines are not among them, UT-ADDCOST-CPB-010), but the lines sat in the same red box as the errors under the heading "notice(s)", so they read as errors. They now have their own box: amber `canvas-warning` style with a warning icon, role "status" (the errors are role "alert"), heading "N warning(s) (they do not block Save):". The line texts are unchanged. UT-ADDCOST-CPB-012 pins both rules together on the real screen: the mismatch alone leaves Save enabled; clearing the description (an error) disables it; restoring it enables it again with the warning back (it fails if warnings are counted as errors).

### CA-47 · Add Costs from Table: the blank-field errors were worded and built in four different ways (reported 4 Dec 2026, fixed the same day, uncommitted)

**Reported by the product owner.** For one CAPEX contract the validation box showed `80001_0 - Additional WTG / PV Costs : Please fill out the missing cost information.` (no contract, no field; one line for a blank Depreciation OR a blank Apply VAT), `80001_0 - Additional WTG / PV Costs - test : Cost Paid By is missing or is not DevCo or SPV. Please select DevCo or SPV.` and `80001_0 - Additional WTG / PV Costs : Cost description required.`, next to `test : Each cost item must be assigned a cost.`. Each blank field must have its own message in one shared format; only the empty-cost line stays as it is.

**Cause.** Four rules grew at different times: the canvas text for Depreciation / Apply VAT (`locMissingValues`, one line per sub-account), CA-38's Cost Paid By line, CA-39's Cost Description line, and the canvas empty-cost line. The shapes differed in wording ("is missing" / "required") and in what the prefix named.

**Fixed (4 Dec 2026), D175.** One shape for the four blank-field errors, `<sub-account>[ - <contract>] : <Field> is missing. Please <select|enter> …`: `Cost Description is missing. Please enter a description.`, `Cost Paid By is missing or is not DevCo or SPV. Please select DevCo or SPV.` (unchanged), `Depreciation is missing. Please select Yes or No.`, `Apply VAT is missing. Please select Yes or No.`. A blank Depreciation and a blank Apply VAT are now separate lines, per row, naming the contract like the Cost Paid By line. A blank Cost Description has no contract name to show, so its line names the sub-account (once per sub-account). "Each cost item must be assigned a cost." is untouched. `DEPRECIATION_VAT_OWN_MESSAGES` (`rules.ts`, `true`; `false` is the canvas line) is the way back for the Depreciation / Apply VAT split. Tests UT-ADDCOST-META-001, 002, 008, CPB-002, DESC-001..006, PASTE-030.

### CA-48 · Milestones (and General Data's cluster panel): the save sends a date that carries a time to a date-only column, and Dataverse refuses the whole save (reported 4 Dec 2026 for the project "Acuried", fixed the same day, uncommitted)

**Reported (4 Dec 2026).** Saving the Milestones screen of the project "Acuried" failed: `Project could not be saved … "Save the milestones" failed … Cannot convert the literal '2026-12-10T00:00:00Z' to the expected type 'Edm.Date'` (code `0x80048d19`, entity `vsb_projects`). Nothing was stored: the project update is the first write of the save.

**What is proven.** (1) The error text: the column is Date Only (`Edm.Date`) and the request carried a date-time. (2) `solution 1.21.709` `customizations.xml`, `vsb_Project`: 15 columns have Format `date`: `vsb_acquisitiondate`, `vsb_applicationsubmitted`, `vsb_construction`, `vsb_enddate`, `vsb_feasibilitystudies`, `vsb_finalinvestmentdecision`, `vsb_legallybindingpermits`, `vsb_operationsstartdatecod`, `vsb_projectdevelopmentstarted`, `vsb_projectstartdate`, `vsb_salescompleted`, `vsb_salesstartdate`, `vsb_startdate`, `vsb_startsales`, and the system column `overriddencreatedon`; only `createdon` and `modifiedon` are date-and-time. (3) `planSaveMilestones` and `clearSkippedMilestones` / `clusterPanelPatch` / the acquisition date of General Data wrote the form's date text to those columns UNCHANGED. The date picker (`DateField`) always emits `yyyy-mm-dd` and the app's own calculations use `dateOnly` (rule 18), but a date that is only LOADED is kept as read (`loadMilestoneProject`: `str(r[col])`), and `initialDates` seeds the start cluster's own milestone from the stored Acquisition Date when the End Date is blank, again as read. Such a value goes to Dataverse exactly as it was read.

**Root cause, confirmed on the reported project (4 Dec 2026).** The project the product owner identified (VSBCloud_Dev, Project ID 10007457, "Test Acquired Project Test Functionality") is an ACQUIRED project: Start Cluster 4, Acquisition Date 10.12.2026, End Date blank, and every milestone date column blank (read with `pac org fetch`; the "Acuried" name in the first report is not in DEV). That is the one path that fills a milestone the user never touched: `initialDates` seeds the start cluster's own milestone (Cluster 4: Legally Binding Permits) from the stored Acquisition Date when the End Date is blank (the canvas `OnVisible` rule), and the Acquisition Date is kept exactly as the SDK returned it, `"2026-12-10T00:00:00Z"` (`loadMilestoneProject`: `str(r[col])`). Save then wrote that text to `vsb_legallybindingpermits` (via `clearSkippedMilestones`, which keeps cluster 4 for start cluster 4), a Date Only column. The date in the error is the Acquisition Date, and no other date exists on the row. Reproduced by UT-MSTONE-DATECOL-004 (it fails without the fix with `expected '2026-12-10T00:00:00Z' to be '2026-12-10'`, and passes with it).

**Why it needs an Acquired project.** The date picker and every calculation produce `yyyy-mm-dd`; the only dates that reach the save without passing through them are dates read from the row. For a project whose milestone dates are all filled in, those come back as stored; the Acquired project with a blank End Date is the one whose untouched start-cluster date is filled from the Acquisition Date. Whether the SDK returns EVERY date-only column with a time is not known (some repo fixtures hold both shapes); the fix does not depend on it, because it covers every date written.

**Canvas comparison (`Project General Milestones Screen.pa.yaml`, read 4 Dec 2026).** The canvas has the SAME seeding and does not fail, because it never handles dates as text. (a) `OnVisible` (lines 143-190): `locProjectCluster4Date: If(locSelectedStartClusterNo = 4 && IsBlank(gblRecordSelectedProject.'End Date'), Coalesce(gblRecordSelectedProject.'4-Legally binding permits', gblRecordSelectedProject.'Acquisition date'), gblRecordSelectedProject.'4-Legally binding permits')`, and the same for clusters 1 to 6. These are Power Fx `Date` values straight from the Dataverse connector. (b) `dtp_…_Cluster4.SelectedDate` is `locProjectCluster4Date` (line 2181), a typed date. (c) `btn_Project_Milestone_Save.OnSelect` (lines 276-425) patches `'4-Legally binding permits': If(locSelectedStartClusterNo >= 5, Blank(), dtp_…_Cluster4.SelectedDate)` and the other ten dates the same way, always the picker's `SelectedDate`. The connector serialises a `Date` according to the column (`2026-12-10` for a Date Only column), so the canvas cannot send a time. The seeding rule, the clearing rule and the set of columns written are identical in the code app. The only difference is the carrier: the canvas holds a typed date, the code app held the text it read. So this is a defect of the port, not of the canvas, and the fix restores the canvas result (a date with no time on the wire); it adds no new behaviour.

**Fixed (4 Dec 2026), D176.** One helper, `dateColumn` (`data/odata.ts`, beside `dateOnlyOf`, rule 17): blank → `null`, text that starts with `yyyy-mm-dd` → those ten characters, any other text unchanged (Dataverse still reports it). Every write of a date-only project column goes through it: the six milestone columns in `planSaveMilestones`, the five cluster columns in `clearSkippedMilestones` (shared by the Milestones save) and `clusterPanelPatch` (General Data's cluster panel), and `vsb_acquisitiondate` in General Data's project patch. Tests UT-MSTONE-DATECOL-001..003, UT-GDATA-040b. Not written by the app, so not at risk today: `vsb_startdate`, `vsb_startsales`, `overriddencreatedon`.

### CA-49 · Edit Cost, DEVEX CAPEX Add/Edit Cost panel: "Recalculate Allocated Cost" button removed; Save rounds the months itself (8 Dec 2026, uncommitted)

**What it was.** For an Individual distribution the panel footer had a button that rounded every month to a whole number and rewrote the total. The canvas Save formula runs the same pass, so the button was optional there too; pressing it only changed what the user saw before Save.
**Fixed (8 Dec 2026), D177.** The button and its helpers are deleted. Save rounds an Individual / Absolute month (`roundedAbsoluteMonths`) and checks the rounded sum (`individualSaveError`), so the stored rows are what the canvas stores. **DIVERGENCE** from the canvas (no button), no change to stored data. Tests UT-CAPEXR-210..214, UT-CAPEXRECALC-001..005, UT-PANELBTN-003. The test id `btn_Right_Panel_Add_Contract_Calculate_Allocated_Cost` no longer exists.

### CA-50 · Cluster Check List, stage bar: the clusters skipped by a later start cluster stay faded after the move out of Draft (reported 8 Dec 2026, fixed the same day, uncommitted)

**Reported.** For a project that starts at Cluster 3, before the move Draft is full green and Cluster 1 and 2 are faded; after the move, Cluster 1 and 2 stay faded, and should look like Draft.
**Root cause.** `ProjectStates.tsx` fades a card (`opacity: 0.55`) whenever its step has `skipped`, and `Screen.tsx` set `skipped` from `isSkippedDisplayOnly` alone. That flag depends only on the start cluster, so it never turns off. The canvas never reads that flag for the look; the fade is an addition of the reference build.
**Fixed (8 Dec 2026), D178.** `skippedStepIsMuted` (`checklist/rules.ts`): faded only while Draft is not Completed. After the move Cluster 1 and 2 are full Completed green like Draft. Not affected: projects that start at Greenfield or Cluster 1 (Owned) have no skipped step at all; Draft, the start cluster and later clusters are never faded. Tests UT-CHKLST-012b, UT-CHKLST-012c.

### CA-51 · Production, Add/Edit Production PV panel: the space between Description and Irradiation is still tighter than the canvas (Azure bug 15418, reported 27 Nov 2026, "Not done" 7 Dec 2026, fixed 8 Dec 2026, uncommitted)

**Reported.** "Spacing between Description and Irradiation [kWh/kWp]. Please increase it in project app." Two screenshots (code app and canvas) differ in one place: the gap from the "Input Gross Yield" radio to the Irradiation caption, about 33 px against 51 px.
**Earlier fix.** `500eff6` (30 Nov 2026) added 16 px above the Irradiation row. QA wrote "Not done" on 7 Dec.
**Measured (8 Dec 2026).** The open panel was rendered in Chromium (real components and CSS from a jsdom dump) and compared with the canvas. The canvas stacks the containers Description 70, gap 2, Allocation 95, gap 2, so the Description caption is 169 px above the Irradiation caption. The code app had 165: still 4 px short (3 above the two radios, 1 below them).
**Fixed (8 Dec 2026).** `features/pm/production/Screen.tsx`: the Irradiation row's top margin 16 -> 17 px (`s.info`), and a 3 px top margin around the PV allocation radios (`s.allocationRadios`). Measured after: 169 px caption to caption, 51 px radio to Irradiation caption, as the canvas. The WTG panel is unchanged. Not seen in the deployed app yet.
### CA-52 · Project Management: after the Milestones (or General Data) save, the Generators page stays locked for up to 30 s (Azure bug 15497, reported 7 Dec 2026, fixed 8 Dec 2026, uncommitted)

**Reported (QA).** After saving Milestones, the next page stays locked for 5 to 22 s ("This page is locked… • Milestones" on Generators). Every time on Acquisition projects (5 to 6 tries), about 1 in 4 to 5 on own-development projects. Not on the Cluster Check List.
**Root cause.** (1) `app/generatorsWarmup.ts` reads the Generators project into the cache 1.5 s after any Project Management screen opens, so before the save: blank End Date and Project Start Date. (2) The Milestones save refreshed the Milestones, General Data and session project and the revenue keys, never `["generators", id, …]`; General Data's reload list had the same gap. (3) The app's `staleTime` is 30 s (`app/Providers.tsx`), so a Generators page opened inside 30 s of that read reused the pre-save copy; `isPageLocked` / `pageLock` saw a blank date and showed the banner. (4) It unlocks when the copy is 30 s old and the next mount re-reads it, so the wait is the cache's age, not a slow server: save 8 to 25 s after the warm-up gives 5 to 22 s.
**Why the pattern.** An Acquired project needs few milestone dates, so it is saved soon after the warm-up (inside the 30 s); an own-development project needs many, so it is usually saved after the copy has expired. The Check List is not warmed early, so it reads fresh.
**Reproduced (8 Dec 2026)** with the app's cache settings and the real hook: warm-up read, the save's refresh keys, then opening Generators: one read only, End Date still blank. With the Generators key in the refresh, the page re-reads and shows the saved dates. UT-GENLOCK-001 keeps the old behaviour as the "before" case.
**Fixed (8 Dec 2026), D179.** `milestoneReloadKeys` (new) and `generalDataReloadKeys` carry `qk.generatorsAll(id)`: the cached Generators reads are marked stale; a mounted screen re-reads, a closed one costs no request. Tests UT-GENLOCK-001..005, UT-GDATA-OPT-101/102. Not fixed here: the Check List, Team, Planning and Grid Operator project reads that a deep-link boot prefetches have the same exposure with lower likelihood (D179 item 6). Not timed in the real QA app.
### CA-53 · Add Costs from Table: a cost typed under an Account gets three error lines, QA wants only one (Azure PBI 15445, created 30 Nov 2026, "Not done" 7 Dec 2026, implemented 8 Dec 2026, uncommitted)

**Request.** "If cost is added under an Account this should be the only error message. The other two do not make sense to keep." The screenshot: a row "Test" under the Account row 81002 gives "Cost entered below Account instead of Sub-Account.", "Please fill out the missing cost information." and "Each cost item must be assigned a cost."
**Analysis (8 Dec 2026).** The canvas shows all three: it unions seven error lists without filtering rows that have no sub-account (`Add Costs from Table.pa.yaml` line 30). So this is an improvement over the canvas, not a defect of the port. The code app (checked with the real validators) gave three lines too; the second now reads "81002 - Studies and Reports - Test : Cost Paid By is missing or is not DevCo or SPV…" (CA-38), and a blank description added a fourth (CA-39). Each pass ran on every row, although a row with no sub-account is refused and never saved.
**Fixed (8 Dec 2026), D180 (DIVERGENCE, `ACCOUNT_ROW_ERROR_ONLY`).** A row with no sub-account (under an Account, or under a sub-account the sheet does not hold) keeps only its own line; the other checks, including the grid's Cost Description check, run again once the row sits under a sub-account. Save stays blocked either way. Tests UT-ADDCOST-ACCTONLY-001..010. Scope decisions to confirm are in D180 item 3.
---

## Verification notes

Everything in Part 1 was read out of the unpacked `.msapp` at
`ProjectDocs/_extracted/msapp/projectcosts/`. Everything in Part 2 was reproduced by running the skeleton's
own gates after `npm install` (Node 24.20.0, npm 11.19.0, `pac` 2.8.1, Windows 11).

Two items are **not** independently confirmed and are marked as such: the identity of the single
parser error (B-3, needs Studio) and whether Bug 13472 is closed (D-2, needs the tracker).

### CA-54 · Project Management: after a Generators save the Production page can stay locked ("• Generator") for up to 30 s (Azure bug 15497, second half; found 8 Dec 2026, fixed 8 Dec 2026, uncommitted)

**Reported (QA, 15497).** The long wait after Milestones → Generators (CA-52) was also seen from Generators, after saving a WTG, to Production.
**Root cause.** Production reads the project through its own cache key, `["production", id, "project"]` (`production/queries.ts`, `loadProductionProject`, which holds `vsb_totalcapacity`). That read is filled before a Generators save by a visit to Production, or by the deep-link boot prefetch (`app/pmScreenPrefetch.ts`, `BOOT_PREFETCH_PM_EXTRA_SCREENS`). `useGeneratorWrites` and the targeted `familyKeys("project")` refreshed the Generators reads and three project copies (session, Milestones, General Data), never this fourth one. With the app's 30 s `staleTime` (`app/Providers.tsx`), opening Production within 30 s of that read reused the pre-save copy: Total Capacity 0, banner "• Generator", Production commands disabled (`production/rules.ts` `pageLock`, `commandBarState`).
**Scope, said plainly.** The stale copy needs a Production read less than 30 s old when the Generators save lands (a Production visit or a Production deep link just before). A normal Milestones → Generators → Production walk does not put Production in the cache, so the rest of any delay there is the save and its reload, and Production's own loads (project, yields, Fabric assumptions); those are not changed here and not measured.
**Reproduced (8 Dec 2026)** with the app's cache settings and the real hook: Production read, the Generators save's refresh keys, then opening Production: one read only, capacity still 0, lock banner shown (UT-PRODLOCK-001 keeps this "before").
**Fixed (8 Dec 2026), D181.** `qk.production(id, "project")` is added to the hook's default refresh list and to the project family of every targeted kind (it is also marked stale-only, like the other project copies). A closed Production screen costs no request. Tests UT-PRODLOCK-001..005; the pinned key lists of the Generators suite were updated (UT-GENHOOK-001..003, UT-GENPERF-006/013/031/048, UT-GENLAT-080, UT-TURBONCE-002, UT-GEN-1270).

### CA-55 · Edit Costs, CAPEX: the Years dropdown beside "Show All Cost" lists different years than the Add/Edit panel's year gallery (Azure PBI 15442; found 8 Dec 2026, fixed 8 Dec 2026, deployed to DEV)

**Reported (PBI 15442, "Cost input sheets years"; and the product owner, 8 Dec 2026).** The PBI says the input sheet lets a user pick years up to the Project End Date while costs may only be added up to COD + 5. The product owner narrowed it: it is the Edit Costs → CAPEX screen; the Years dropdown beside the "Show All Cost / DevCo / SPV" filter lists years that do not match the Add/Edit Cost panel's expandable year list, which is the correct logic.
**Canvas check (8 Dec 2026).** The canvas has no "COD + 5" rule anywhere on the CAPEX screen (nor in the Add Costs from Table sheet, which is COD + 3). It builds the two lists with two different formulas (`Capex Costs Screen.pa.yaml`):
- the panel's gallery, `colNewEditPanelCost` (`tmr_Load_Contract_Gallery_Warmup`, lines ~19600-19640): `Year(start)` to `Year(Coalesce(COD, End Date, 5-Construction, Today())) + 3`;
- the dropdown, `colProjectPeriods` (`OnVisible`, lines ~130-230): `locNavigationMinYear` (the earliest of the acquisition year, the cluster starts and the allowed start) to `locNavigationMaxYear` (the LATEST of the COD year, the End Date year, the cluster ends and the selected year).
**Root cause.** The code app transcribed both faithfully (`navigationWindow` and `panelYears`, `capex-costs/clusters.ts`), so the disagreement is a canvas inconsistency that was carried over, not a transcription error. For a normal project (COD years before its End Date) the dropdown offered every year to the End Date while the panel stopped at COD year + 3, and for an acquired project it also reached back before the allowed start. A user could therefore pick a year in which the panel cannot hold a cost.
**Fixed (8 Dec 2026), D182.** `dropdownYearWindow` (new) returns the panel's own list; the dropdown, the previous/next arrows and the default-year clamp use it. A year that already carries a payment (any payment of the tab's contracts) stays listed, as in the panel. The canvas twin `navigationWindow` is unchanged and still feeds the cluster-band fallback; `DROPDOWN_YEARS_FOLLOW_PANEL = false` restores the canvas dropdown. Tests UT-CLU-031..037 and UT-CAPEX-YEARS-001 (the rendered dropdown equals the panel's year rows); UT-CAPEX-NOSPIN-010 and the "opens on today's year" test were updated to the shorter list. Not changed: the PBI's "COD + 5" (the canvas and the panel use COD + 3), the Add Costs from Table sheet (already COD + 3), and OPEX / Land Lease year lists.

### CA-56 · Project Management: a save that lifts a page lock can leave OTHER screens locked for up to 30 s (Azure bug 15497, all screens; found 8 Dec 2026, fixed 8 Dec 2026, deployed to DEV)

**Reported (product owner, 8 Dec 2026).** After the Milestones save the Generators page unlocked at once (CA-52); the same must hold for every remaining screen: a lock whose condition is already met must not show.
**Analysis.** Every PM screen decides its page lock from its OWN cached copy of the project row: General Data `["generalDataProject"]`, Milestones `["milestoneProject"]`, Generators `["generators", id, "project"]`, Production `["production", id, "project"]`, Check List `["pmChecklist", id, "project"]`, Team `["pmTeam", id, "project"]`, Planning and Grid Operator `["pmPlanning", id, "project"]` (shared while PB-10 is on), Revenues `["pmRevenues", id, "project"]`, Finance `["pmFinance", id, "project"]`, and the session project `["project", id]`. The lock inputs are: Project ID (General Data), the milestone dates (Milestones, General Data), Total Capacity (Generators), Net Yield p50 (Production) and the cluster state, Draft (Check List). Only five saves can change them; each refreshed its own copy and a few others (CA-52 added Generators for Milestones and General Data; CA-54 added Production for Generators). Left stale: Check List, Team, Planning, Grid Operator, Revenues and Finance for every one of the five (e.g. a Check List cluster move out of Draft left Team, Planning, Grid Operator and Revenues locked for up to 30 s if they had been read just before; a Production save left Check List's "• Production" bullet; a Generators save left Check List, Team, Planning, Grid Operator and Revenues on "• Generator"). The copies are filled by a visit, by `app/pmScreenPrefetch.ts` / `bootPrefetch.ts` at a deep-link boot, or by `generatorsWarmup.ts`; the app's `staleTime` is 30 s (`app/Providers.tsx`).
**Not affected:** Team, Planning, Grid Operator, Revenues and Finance saves write no lock input (Team members, planning / permit / acquisition rows, grid operator, revenue and balancing rows, Financing Options); the Cost screens read the session project, which every one of the five saves already marked (Production's did not; now it does).
**Fixed (8 Dec 2026), D183.** One list, `data/pmProjectCopies.ts` (`pmProjectCopyKeys`), and one `usePlanWrite` option, `projectCopiesOf`, which marks every listed copy the job does not already refresh as stale (no fetch). The five saves pass it (`general-data`, `milestones`, `generators`, `production`, `checklist` hooks). A mounted screen re-reads, a closed one reads fresh when it opens, and a save costs no extra request. Tests UT-PMCOPIES-001..014, 02x (four saves), 029, UT-PRODHOOK-006.

### CA-57 · Milestones: "Sales Start Date" has no validation message under the field (Azure PBI 15566; found 9 Dec 2026, fixed 9 Dec 2026, uncommitted)

**Reported (Azure PBI 15566, "Improvement validation message sales start date").** On the Milestones screen, "Sales Start Date" is missing its validation message.
**Analysis.** Every other date on the screen shows a red line under its box when it is invalid (`MILESTONE_FIELD_ERROR`, from the canvas `lbl_…_ErrorMessage` labels). Sales Start Date shows none, for three reasons that stack:
1. The canvas has no `lbl_…_Sales_Start_Date_ErrorMessage` (only `…_Sales_Start_Date_Requered`, the red asterisk). Its sibling `lbl_…_Sales_Completion_Date_ErrorMessage` exists and says "The date needs to be later than sales starts date." So the screen was ported faithfully, with no message, and a comment saying so (`rules.ts`: "Sales Start has no error label").
2. The field is nevertheless validated: `validateMilestones` marks `SalesStartDate` invalid when it is blank, when Sales Completion Date is blank, or when it is not strictly before Sales Completion Date (canvas `colMilestonesFormValidation`, rule `Valid: And(Not(IsBlank(start)), start < completion)`). An invalid row lists "Check input for Sales Start Date." in the Required fields tooltip and disables Save.
3. `isMilestoneFieldErrorVisible("SalesStartDate", …)` returned a hard `false`, so the field was red-flagged in the tooltip and the Save button but silent where the user looks.
Result: a user who types a Sales Start after the Sales Completion, or clears it, sees Save grey out and no sign on which field or why, except the tooltip on the Required fields icon. The Sales Completion field does show a message in the first case, but it only appears while Completion itself is not later than Start, so for a Completion left blank nothing at all points at the problem.
**Fixed (9 Dec 2026), D184 (a DIVERGENCE).** `salesStartErrorVisible(dates, follow = SALES_START_ERROR_LABEL)` follows the validation row exactly (blank, Completion blank or not strictly after it), `MILESTONE_FIELD_ERROR.SalesStartDate = "The date needs to be earlier than Sales Completion Date."`, rendered by the existing `DateField` `error`. No new control (rule 16 unaffected). `SALES_START_ERROR_LABEL = false` restores the canvas (no message). Tests UT-MSTONE-085 (the rule against the validation row for seven cases, and at start cluster 5), 086 (the canvas twin), 087 (the copy), 912 (the rendered screen: appears, clears, reappears on blank); UT-MSTONE-062 and 068 were updated from "no message" to the new behaviour. Wording is NEW, not canvas copy: confirm it with the product owner.

### CA-58 · Add Costs from Table: a Standard contract whose costs lie after COD + 3 reads as "missing costs" and blocks the Save (Azure bug 15568; found 9 Dec 2026, fixed 9 Dec 2026, uncommitted)

**Reported (Azure bug 15568, "Standard contract is missing costs", Severity 3).** A screenshot of the Development Expenses sheet of the QA project "Test Bug 15404 CodeApp" shows two errors, "Standard Internal planning costs (DEVEX) - Int. Planungsaufwand - CL4 : Each cost item must be assigned a cost." and "Standard Wind Studies - Windgutachten : Each cost item must be assigned a cost.", and Save is blocked.
**Analysis (read-only queries on VSBCloud_QA, 9 Dec 2026).** The data is fine: both contracts hold five non-zero monthly rows (CL4: 230,000, Windgutachten: 20,000), the same as on the canvas twin project "Test Bug 15404 PowerApp". The project's COD is 25 Mar 2027 and its allowed start year is 2019, so the sheet's year columns ended at COD year + 3 = 2030 (`sheetYearRange`, a port of the canvas `locEndingYear`, `Capex Costs Screen.pa.yaml:2796-2806`). Both contracts have ALL their costs in 2031 and 2032, outside the grid; the grid drops anything outside its range, the contract read back with no month, and validation 6 (`validateContractHasCost`, the canvas rule) refused the sheet. They are the only two Development Expenses contracts whose first cost year is after 2030, which is exactly the two errors. The costs sit after COD + 3 because the milestones were moved earlier after the contracts were created (contracts 02:00, project modified 02:19 on 9 Dec 2026); that is an inference from the timestamps. Several other contracts (CL3, Permits, "Pauschale für sonstige DEVEX", "KBF-Vergütung pre-FID") run past 2030 as well: their later months were off the grid too.
**Not the cause:** zero amounts or no capacity (the first guess; the capacity is 20 MW and every amount is non-zero).
**Fixed (9 Dec 2026), D185 (a DIVERGENCE from the canvas range).** `sheetYears` (new, `rules.ts`) returns exactly the Add / Edit panel's list, `panelYears` (D182): `Year(allowed start)` to `Year(Coalesce(COD, End Date, 5-Construction, Today())) + 3`, widened to every year of the loaded cost rows; the Years dropdown beside Show All Cost uses the same list. The screen passes the loaded costs' years in (`Screen.tsx`). The canvas range stays as `sheetYearRange`, the twin; `SHEET_YEARS_FOLLOW_PANEL = false` restores it. Effect for a project without a COD: the end is the End Date's year + 3 (or Construction's, or today's), no longer 2050. Tests UT-ADDYEARS-001..004 (the list against `panelYears` in six cases, the dropdown, booked years at both ends, the twin), 010 (the canvas range reproduces the error through the real grid), 011 (the panel's range: no error, every amount read back).

### CA-59 · Header user badge: the picture stays the template silhouette although the user has a Microsoft 365 profile photo (found 9 Dec 2026, fixed 9 Dec 2026, uncommitted)

**Reported (product owner, 9 Dec 2026).** The picture in the user badge is the template image even when the signed-in user has set a profile picture on the Microsoft 365 account. The badge must show the image Microsoft uses for the user: the photo if one is set, Microsoft's template image if not.
**Analysis.** The canvas badge is `img_cmp_In_Header_UserImage.Image = User().Image`, and `User().Image` is the user's Microsoft 365 profile photo (the player takes it from Microsoft 365, with a grey person bitmap when there is none). The code app read `systemuser.entityimage` instead (`data/currentUser.ts`, `readUserRow`): the picture of the Dataverse user record, which is a separate field that Dataverse does not fill from the Microsoft 365 photo by itself and which is empty for most users. So for those users `photo` was undefined and `AppHeader` drew its silhouette (`<PersonFilled />`). The `aaduser` virtual table (already read for the company name) has no photo column, and the SDK host context carries no photo, so there was no source for it in the app.
**Fixed (9 Dec 2026), D186.** The Office 365 Users connector is registered (`pa app add data-source --connector shared_office365users`: `power.config.json`, `.power/`, `src/generated/`; `check:power` now reports 97 sources) and `loadCurrentUser` asks it for the photo (`UserPhoto_V2`, by the Entra object id) beside the other badge reads. `photoDataUrl` turns the base64 answer into an image (type read from its bytes) and refuses text that is not an image. Without a Microsoft photo, or if the call fails, it falls back to the Dataverse image, then to the silhouette, as before; the call can never remove the name, mail or other badge rows. A `[VSB]` read line traces it. Tests UT-CU-110..114 (the id asked for, parallel start, fallbacks, a throwing call, no id) and 120..123 (the image conversion).
**Not verified:** the photo itself has not been seen on screen: it needs the signed-in user's own Office 365 Users connection (see D186 on the first-use prompt).

### CA-60 · New Project: the map asks for ~300 tiles and cancels 90 % of them, and the Generators screen's reads start for a project that has no generator data (found 9 Dec 2026, fixed 9 Dec 2026, uncommitted)

**Found by** a temporary Playwright session (not part of the E2E parity setup) that created one project on General Data on DEV and recorded the console and the network (529 requests, 704 kB).
**Map.** 322 of the 529 requests went to the Azure Maps host: 295 tile requests, 272 of them cancelled (124 while the form opened, 148 after Latitude / Longitude were typed). Cause: with no coordinates the pin is the default point in Saxony (`MAP_DEFAULT`, the canvas `Coalesce`); the map is created there, then the device location answers and the pin moves to it, then the typed coordinates move it again. Each time the pin leaves the view, `ProjectMap` eased the camera to it over 600 ms (this app's own behaviour, D25; the canvas map has none). An ease renders every frame and requests the tiles of each position it passes, across a distance of thousands of kilometres, and the SDK cancels them as the next frame replaces them.
**Generators prefetch.** 3 s after the new project opened, `useGeneratorsWarmup` started 10 reads (0.76 s): eight family reads that answer with nothing for a project that has no generator data yet, and the 184-row PV module catalogue (31 kB), for a screen the person may never open.
**Fixed (9 Dec 2026), D187.** (1) `mapCameraMove` (`general-data/rules.ts`): a pin within 2 view widths or heights of the view's centre is still followed with the ease; a farther one with a jump, so the map asks for the tiles of its final view only (`GD_MAP_FAR_JUMP`, `gdPerfFlags.ts`; `false` = always ease, the twin). (2) `data/freshProjects.ts` remembers a project this page load has created (`runCreate`), and the warm-up still loads the Generators chunk but starts no reads for it, with one `[VSB] ACTION Generators prefetch skipped` line (`GENERATORS_WARMUP_SKIP_NEW`, `bootDvoptFlags.ts`; `false` = read as before). Tests UT-GDMAP-001..007, 010..013, UT-GENWARM-FRESH-001, 010, 020..023, UT-GDATA-909 (the created project is marked).
**Not changed:** the global `GENERATORS_WARMUP_LAZY` (intent-based prefetch for every project) stays OFF; that is the owner's decision (D187 item 5). **Not measured after the fix:** a second capture on DEV is needed to confirm the tile count.


### CA-61 · Check List: the clock alarm on a waiting approval shows no "Pending" hint (Azure DevOps bug 15632; reported 16 Dec 2026, fixed 17 Dec 2026, uncommitted)

**Reported** by Alexander Pilevski with a canvas screenshot: hovering the clock alarm under a cluster card whose approval is waiting shows "Pending: Portfolio Manager: … Approvers: …" in the canvas; in the code app "nothing happens".
**A code-app defect** (a control that was never ported). The code app draws the clock (`btn_clockAlarm_Icon`, `stepClockVisible`) but the canvas puts a second control over it, `circ_State_Card_Gate_Approval_ToolTip_1` (`Components/cmp_Project_States.pa.yaml`), whose `Tooltip` is the hint. That overlay had no counterpart, and the clock span had `pointer-events: none`, so no hover could reach anything. The persona tooltip on the gate icon beside it (`circ_State_Card_Gate_Approval_ToolTip`, bug 15435) was ported; this sibling was not.
**What the hint says (the live canvas formula):** for any gate mode except Only Notifications, `Pending:`, a blank line, then (only while the tracking's step is Portfolio Manager) `Portfolio Manager:` and the Portfolio Manager's mail, a blank line, then `Approvers:` and the approvers of the last-triggered snapshot who have NOT answered yet. Who has answered comes from `Approval Responses` (`msdyn_flow_approvalresponse`, filtered by the tracking's `FlowApprovalId`, matched on the responder's primary mail). The code app had no read of that table.
**Fixed (17 Dec 2026), D191.** `pendingApprovalTooltip` (`pm/checklist/rules.ts`, pure) builds the text; `listApprovalResponderMails` (`data/checklist.ts`) reads the responses and their owners' mails (two server-filtered reads); `useApprovalResponders` (`pm/checklist/hooks.ts`) reads them once per waiting approval and only while a clock shows; `ProjectStates.tsx` makes the clock the hover target (`data-testid` `cmp_CheckList_Project_States-clock-<step id>`). The same text is added to the card's hidden description for people who cannot hover. A click on the clock still selects the cluster (it bubbles to the card). The table `msdyn_flow_approvalresponse` was registered as a data source. Tests UT-CHKLST-093..098, 946..949, UT-CHKLST-RESP-001..005.
**Not changed:** the gate icon's own tooltip, the clock's visibility rule, the Cancel Approval flow. **Not verified on DEV yet:** the hint text against a project that really has a waiting approval (the read of `Approval Responses` needs the users' read privilege on that table, which the canvas already needs).

### CA-62 · Generators: an inactive WTG type cannot be deleted when its capacity equals the Total (Azure DevOps bug 15647; reported PROD, fixed 23 Dec 2026, uncommitted)

**Reported** in PROD: with two generators in the project, one of them could not be deleted ("There are no O&M costs associated.").
**Cause (a canvas defect the code app reproduced).** The delete is refused when `Total Capacity - <type capacity> = 0`. The Total counts only active WTG types (`vsb_totalcapacity` = WTG + PV + storage + substation + hydrogen roll-ups; the WTG roll-up keeps only Active and approved types), but the check subtracted the capacity of the type being deleted even when it is deactivated. A active 35 MW + B deactivated 35 MW: Total 35, 35 - 35 = 0, delete of B refused. The same arithmetic wrongly refuses an active type that is waiting for approval, and a zero-capacity type on a project whose Total is 0.
**Fixed (23 Dec 2026), D194.** The last-capacity test is skipped for a WTG type that is not Active (`CAPACITY_GUARD_SKIPS_INACTIVE_WTG`, `capacityGuardReasonCanvasParity` is the twin). Tests UT-GEN-062A..062E.
**Not changed:** the approval-waiting case, the zero-capacity case, the other families, and the canvas itself. **Not verified on DEV yet:** A on 35 + B off 35, delete B opens the confirmation; delete A stays blocked.
