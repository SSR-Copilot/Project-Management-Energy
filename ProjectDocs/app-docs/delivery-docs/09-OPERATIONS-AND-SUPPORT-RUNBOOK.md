# Operations and support runbook

| | |
|---|---|
| **Document** | Handover document 09 |
| **Date / basis** | 30 Nov 2026. Read from the code on branch `RounakDev1` (`ProjectCosts-CodeApp/src`) and from decisions D72, D74, D122, D158, D160, D161, D162, D164, D165 in `ProjectDocs/app-docs/02-OPEN-DECISIONS.md`, plus `16-PM-FLOWS-IN-THE-CODE-APP.md` and `ProjectDocs/instructions/CONVENTIONS.md` rule 23. |
| **Audience** | A support engineer or developer on call who has never seen the app |
| **Related** | `10-SECURITY-AND-ACCESS-MODEL.md` (who may do what, security roles, flow identities) |
| **Not verified** | Nothing here was run against a live environment. Every statement is from code or from a decision record. Items marked "not verified" could not be confirmed from the repository. |

All paths below are under `ProjectCosts-CodeApp/` unless they start with `ProjectDocs/`.

---

## 1. Where to look first

The app is a browser app. It reads and writes Dataverse through the Power Apps host, which makes the HTTP calls and reports each one back to the app. Everything the app knows about itself is in four places.

```
User reports a problem
 |
 +-- Can you reproduce it in a NON-Production environment (Dev, QA, Hotfix...)?
 |     yes -> open DevTools > Console, filter "[VSB]"  (section 2). Start here.
 |
 +-- Only in Production?  The console is silent by design (section 3).
 |     1. Ask the user to open Help > Report Problem and send the copied report.
 |     2. Look in Application Insights (section 4).
 |     3. If a flow is involved, Power Automate run history (section 6).
 |
 +-- A save "worked" but data is missing or wrong?
 |     Dataverse audit / the row's modified-on and modified-by; then section 6 (flows, plug-ins).
 |
 +-- A screen shows "Something went wrong on this screen"?
       The message is the JavaScript error text. Console has a "[VSB] ERROR" line (non-Prod),
       Report Problem has it as "Last error" (all environments).
```

| Source | What it gives you | Works in Prod | Where |
|---|---|---|---|
| Browser console, `[VSB]` lines | Every request (status, ms), every load and save as one summary line, errors with root cause and request id | **No** (silent) | DevTools > Console |
| Network tab | Raw requests and responses, full Dataverse error body | Yes | DevTools > Network (see note below) |
| Report Problem panel | Last error plus the last 15 trace entries, app version, environment name, screen, project | Yes | Header menu Help > Report Problem |
| Application Insights | Traces, exceptions, dependencies (Dataverse calls), page views, one custom metric | Yes, if the connection string is set | Azure portal (section 4) |
| Power Automate run history | Status and inputs of each approval and permission flow run | Yes | make.powerapps.com > Solutions > the flow > Run history |
| Dataverse audit and row fields | Who changed a row and when | Yes | Dataverse; not part of the app |

Network tab note: the app runs inside the Power Apps player, so requests go to the Dataverse host from the player frame. Pick the frame or clear the frame filter if the list looks empty. Not verified in a Prod tenant.

### The Report Problem panel (what it contains)

Opened from the header: Help > Report Problem (`components/AppHeader.tsx`, `data-testid` `header-help-report-problem`). Code: `features/shared/report-problem/ReportProblemPanel.tsx`.

- The panel has a Title, a Description (both required), and a block "Technical details (included automatically)".
- The technical block is built when the panel opens, so it holds the error that made the user open it (D162, FE-SH-08). It contains: user principal name, screen path, project name and id, `App version: <vsb_AppVersion> (<vsb_EnvironmentName>)`, environment id, timestamp, `Last error: [severity] message` (or `none captured`), and `Recent trace:` the last 15 entries.
- The button is **Copy report**. It copies title, description and the technical block to the clipboard and shows "Report copied to the clipboard." It does **not** send anything anywhere. The canvas app's ReportDevOpsBug flow call was commented out, and this app deliberately does not pretend to file a bug (source defect B-1, comment at the top of the file).
- The header shows an error icon when an error has been traced (`app/useHasTracedError.ts`).
- The buffer behind it (`platform/telemetry.ts`) keeps the last 200 entries in memory only. A page reload empties it.
- This is the one in-browser diagnostic that works in Prod, because it is not console output (D164 decision 6).

---

## 2. Reading the `[VSB]` log

Source: `platform/requestLog.ts`, `data/saveLog.ts`, `app/queryLog.ts`. Policy: CONVENTIONS rule 23, D72, D74. Counts, names and timings only; never row values. Record ids are replaced by `<id>`.

Open DevTools > Console and type `[VSB]` in the filter. To see only trouble, filter `SLOW`, `FAILED`, `ERROR`, or `Application Insights`.

### 2.1 Line types

| Prefix | Meaning | Example shape |
|---|---|---|
| `[VSB] HTTP` | One request the host sent. A 4xx/5xx or a request of 3 s or more prints as a warning. | `[VSB] HTTP GET vsb_projects?$select=... → 200 · 312 ms · 14.2 kB [a7]` |
| `[VSB] DATA` | The data layer's view: all calls of one kind on one table, summed into one line | `[VSB] DATA delete vsb_costs: 40 rows, 40 calls, 3,100 ms in total (average 77 ms, slowest 300 ms) [a7]` |
| `[VSB] ACTION` | One page load, one save, or a free-text note (retries, bulk summaries, Application Insights state) | `[VSB] ACTION Write @ /project/generators: 640 ms, 4 requests, 14 rows — create vsb_x ×3 [a7]` |
| `[VSB] ERROR` | A traced error with its root cause | `[VSB] ERROR Could not save ... — HTTP 403: <Dataverse text> (request <id>) @ /costs/capex` |
| `· SLOW` | Suffix flag, not a prefix. Filter on it. | request >= 3,000 ms; action >= 5,000 ms; a DATA batch whose slowest call is >= 3,000 ms |

Thresholds are constants in `platform/requestLog.ts` (`SLOW_REQUEST_MS` 3000, `SLOW_ACTION_MS` 5000).

### 2.2 Fields

- **HTTP**: `METHOD path?query → status · duration ms · size`. The host name is removed and a long `$select` is cut at 180 characters. Flow calls appear as a DATA line `[VSB] DATA execute flow <name>` (plus the HTTP line of the request), with no payload (`data/flows.ts`).
- **DATA**: `<kind> <table>: <n> rows[, <p> pages], <time>`. Kinds: `read`, `create`, `update`, `delete`, `execute`. One call prints `<ms> ms`; several print `<n> calls, <wall> ms in total (average, slowest)`. A failure adds `, <k> FAILED (<short text, ids redacted>)`. Calls on one table are printed as one line after a quiet gap of 300 ms, or at the latest 2,000 ms after the first.
- **ACTION summary**: `<name>: <ms> ms, <n> requests[ (<k> failed)], <rows> rows[, FAILED][, <note>][ · SLOW][ — <operations>] [<id>]`. Up to 6 operations are listed, then `+N more`. A note of `cancelled` means TanStack Query abandoned the load; it is not an error (D162, FE-SH-07).
- **Action names**: a load is named by its query key (`Load ["land-lease-book","<id>"]`); a save by its route (`Write @ /project/generators`). Named exceptions: `Add Cost from Table save`, `Add Cost from Table load (category ...)`, `Cost write (<family>)` (`app/queryLog.ts`).
- **Action id `[a7]`**: every ACTION gets a sequence id. HTTP and DATA lines produced while it is open end with that id; overlapping actions list all open ids (`[a7,a8]`). Use it to follow one save through all its requests. Overlapping actions both claim the requests made meanwhile: the numbers are a trace, not an invoice.
- **ERROR**: `<message> — <cause> @ <route>`. The cause is `HTTP <status>: <Dataverse message> (request <requestId>)` from `rootCauseDetail` (`platform/errors.ts`); the request id is what Microsoft support asks for. A **critical** error (unhandled script error, unhandled promise rejection, React render crash) appends `· last actions: a → b → c` (the last 5 actions and whether each was ok or FAILED). A failed request's own entry is kept in the buffer but prints no second line: its HTTP line is the record.
- **Bulk-save reports** (Add Cost from Table, CAPEX, Land Lease, OPEX): one `[VSB] ACTION` summary line, then collapsed console groups with `console.table` detail, and a group "Raw error (for support)". Ids and names are not printed (`data/saveLog.ts`).

### 2.3 Retry and fallback lines (all `[VSB] ACTION`, level warn)

- `<label> (<kind>): try N of M failed (<class>, HTTP <status>); trying again in <ms> ms` (from `data/requestPolicy.ts`; `no HTTP status` when none).
- `delete try N of M failed (HTTP <status>); trying again in <ms> ms` (hardened deletes, `data/retry.ts`).
- `CreateMultiple answered 501 Not Implemented; <group> continues row by row. ...` (`bulk501WarningLine`, `data/bulkSend.ts`). See section 6.
- `<label>: no answer within <ms> ms` appears only if `REQUEST_DEADLINES` is switched on. It ships OFF (section 5.3).

### 2.4 Capturing a session and running the census

1. Reproduce in a non-Prod environment. Optional: Chrome DevTools > Settings > Console > "Show timestamps" (enables exact wave counting).
2. Right-click in the console > "Save as..." (or copy and paste into a text file). Keep the lines even if they carry a level or timestamp prefix; the parser starts at `[VSB] `.
3. Optional scenario markers inside the file: a line `# scenario: <name>` or `=== scenario: <name> ===`.
4. From `ProjectCosts-CodeApp/`:

```
node scripts/request-census.mjs <capture.txt> [--scenario name] [--json]
```

Plain Node, no dependencies, read-only. `--scenario` may be repeated; `--json` prints machine-readable output. A missing or extra file argument prints the usage line and exits 2.

Output is a markdown table per scenario: HTTP requests, by method, data-layer calls by kind (never added to the request count), duplicate HTTP and DATA requests (extra repeats), waves (sequential depth; exact only with timestamps, otherwise an estimate), total/average/P95/max ms, SLOW counts, 429 count, 5xx count, retry lines (a lower bound), ERROR lines. It keeps no row values.

Use it to answer "is this screen slow because of many requests (breadth), or a chain of requests (waves), or a retry storm (429 and retry lines)?" Per D165, no live baseline had been captured yet, so there is nothing to compare against except your own earlier capture.

---

## 3. Production silence (D164)

**Rule.** When the Dataverse environment variable `vsb_EnvironmentName` equals `Prod` (any letter case, surrounding spaces ignored), the app prints **nothing** to the browser console, on any screen, for any operation. `Production`, `Pre-Prod`, `Prod2`, empty or missing are **not** Prod and print normally.

Code: `platform/consoleGate.ts` (the one gate; no `console.*` call is allowed anywhere else in `src`, pinned by test UT-CONGATE-030).

### 3.1 The three states

| State | When | What happens to a line |
|---|---|---|
| `unknown` | From page start until `vsb_EnvironmentName` has been read | Held in memory (max 1,000, oldest dropped). Nothing printed. |
| `open` | Variable read, not `Prod` (or no value) | Held lines are printed once in original order; later lines print at once |
| `closed` | Variable read and is `Prod` | Held lines are discarded; every later line is dropped. Final for the page; a later read cannot reopen it. |

The gate is told by `loadEnvironmentVariables` (`data/project.ts`) and `SessionContext` (`app/SessionContext.tsx`).

### 3.2 Fail-closed behaviour

If the environment variables cannot be read (a failed request), the state stays `unknown` and **nothing is printed**, in any environment, until a read succeeds. Decision 5 of D164 records this as deliberate and flags it as an open question for the owner.

Practical consequence: **an empty console in a non-Prod environment is a symptom, not proof of health.** First check, in the Network tab, the reads of `environmentvariabledefinitions` and `environmentvariablevalues`. The usual cause is the signed-in user's security role lacking read on Environment Variable Definition and Environment Variable Value (the Application Insights OFF line names the same cause). See `10-SECURITY-AND-ACCESS-MODEL.md`.

Also note: the first lines of a page load appear a moment late outside Prod, because they were held until the variable was read. Order and text are unchanged.

### 3.3 What a developer sees instead, and how to diagnose Prod

| Need | Prod-safe source |
|---|---|
| The last error the user hit | Report Problem panel (works in Prod, section 1) |
| Exceptions, traces, slow or failing Dataverse calls | Application Insights, if the connection string is set (section 4) |
| A flow or approval problem | Power Automate run history (section 6) |
| The exact request and response | Network tab (the browser prints these itself; the app cannot suppress them) |
| A reproduction | Reproduce on QA or Dev, where the `[VSB]` log is open. Or temporarily copy the Prod row set to a test environment whose `vsb_EnvironmentName` is not `Prod`. |

Not covered by the gate (D164 decision 7): anything the browser, the Power Apps player or a third-party library prints on its own. The Application Insights SDK is the one library the app controls: its console level is `2` when the console is open and `0` otherwise (`loggingLevelConsole: consoleIsOpen() ? 2 : 0` in `appInsights/appInsights.ts`). Because it is decided when the SDK starts, in Prod the SDK stays silent for the whole page.

Do not ask a user to "check the console" in Prod. There is nothing there from the app.

---

## 4. Application Insights

Code: `appInsights/appInsights.ts`, `diagnostics.ts`, `sanitize.ts`, `screenNames.ts`. Decisions: D122 (delivery diagnostics, CSP), D161 (dependencies and metric), D164 (console only).

### 4.1 Switch and variable

- Environment variable **`vsb_ApplicationInsightsConnectionString`**, read from Dataverse after the session loads (`ENV_VAR_NAMES` in `data/project.ts`). Each environment can point at its own Azure resource.
- Empty or missing = telemetry **off**. The app then prints (non-Prod only) `[VSB] ACTION Application Insights OFF: the environment variable vsb_ApplicationInsightsConnectionString is empty or missing in this environment (...)`.
- If the read **failed**, the line is `... could not be read (<cause>). Check that the signed-in user's security role can read Environment Variable Definition and Environment Variable Value.` A later successful read starts telemetry (the first failed answer does not stick).
- Before the answer arrives, items wait in a queue of at most 100 (`MAX_PENDING`); on "off" they are dropped.
- The Azure SDK is a separate chunk, downloaded only when telemetry is on (D119). If the chunk cannot be fetched, the OFF line says `the SDK chunk could not be downloaded (...)`.

### 4.2 What is sent

| Item | Azure table | Source |
|---|---|---|
| Each Dataverse request the host reports (`networkRequest`) | `dependencies` | name `METHOD /path` with ids folded to `:id`, `data` = URL without its query, `target` = host, `type` HTTP, `success` false only on 4xx/5xx; a status the host did not send counts as code 0 and success |
| Each `trace()` entry (info, warning) | `traces` | `platform/telemetry.ts` sink |
| Each error or critical entry that carries an `Error` | `exceptions` | same sink |
| Page views on each hash-route change, named after the screen, e.g. `Project - Milestones`, `Costs - Add Cost from Table` | `pageViews` | `screenNames.ts`; id in the path becomes `:id` |
| `sessionLoadSummary` from the host | `customEvents` (name `sessionLoadSummary`) | |
| Its `timeToAppInteractive` | `customMetrics`, metric name `timeToAppInteractive`, dimension `appLoadResult` | D161 |

Privacy rules (`sanitize.ts`): every query string is dropped from URLs and from trace text, so `$filter` values, project names and mails do not leave the browser; no user identity is attached (users appear only through the SDK's anonymous id); the SDK's own fetch/XHR tracking is off because the host makes the calls and reports them back.

### 4.3 Checking ingestion

In a non-Prod environment, console filter `Application Insights`, read the lines in order:

| Line | Meaning | Next step |
|---|---|---|
| `connection string in use (environment variable ...): <value>` and `sends to <host> · app id ... · if a Content Security Policy is enforced, add <host> to connect-src ...` | Telemetry starting. The full connection string is printed on the product owner's request. | Compare it with the resource you expect. |
| `connection string problem: ...` | Quotes around the value, missing or non-GUID InstrumentationKey, non-https IngestionEndpoint | Fix the variable value |
| `ON: SDK started, N item(s) queued ...` | SDK running | |
| `SENT (not confirmed): the SDK handed the first N item(s) ... to the browser` | Handed over, **not** delivered. Absence of a later FAILED or BLOCKED line plus data in the portal confirms delivery. | |
| `FAILED: N item(s) not delivered ... (status S): <meaning>` (max 3 lines then one note) | S=0: blocked by CSP, firewall, ad blocker or offline. 400: bad key or resource. 401/403: resource has Local Authentication disabled. 404: wrong IngestionEndpoint. | See below |
| `BLOCKED by the Content Security Policy (...)` | The browser refused the ingestion host | Add the host to the CSP |

**CSP requirement (D122).** Code apps get a per-environment Content Security Policy. Its default `connect-src` is `'none'`; the ingestion host must be allowed. Set at: Power Platform admin center > Environments > the environment > Settings > Product > Privacy + Security > Content security policy > App. A change can take a few minutes. The app itself avoids a second host by blocking the SDK's remote-config download (`blkCdnCfg`), so only the ingestion endpoint needs allowing. The DEV record (D122 section 7) showed the policy then in force allowed only the Azure Maps hosts, which is why nothing arrived.

**Checking in the Azure portal** (D161 section 4, not done at the time): after using a few screens and waiting about five minutes, in Logs run
`union pageViews, customEvents, dependencies, customMetrics | where timestamp > ago(1h) | summarize count() by itemType`.
Expect `pageView`, `dependency`, `customMetric` and `trace` rows. Performance > Dependencies lists `GET /api/data/v9.2/<entity set>`; Failures > Dependencies the 4xx/5xx.

### 4.4 Known gaps (D161 section 5, D122 section 6)

- Not checked against a real ingestion endpoint for the D161 change; the host's `statusCode` being undefined on DEV is unexplained (such rows show as code 0 successes).
- `browserTimings` (page load time) was not checked inside the Power Apps player.
- The old `networkRequest` custom event is gone; a saved query or workbook that reads it must switch to `dependencies`.
- No user identity is attached, so "Users" counts stay anonymous.
- Whether QA's CSP, Local Authentication setting and testers' roles are correct was never read (D122 section 6).

---

## 5. Error catalogue

Sources: `platform/errors.ts`, `platform/userMessage.ts`, `platform/privileges.ts`, `data/bulkWrites.ts`, `data/addCostSheetBulk.ts`, `data/executePlan.ts`, `data/adminRowWrites.ts`, `data/ownerBindGuard.ts`, `features/cost/add-costs-from-table/rules.ts`, `components/ErrorBoundary.tsx`.

How a message is built: `userErrorText(error, action, options)` returns `<lead> <hint>`, where the default lead is `Could not <action>.` and a screen may pass its own canvas wording. Loads use `<what> could not be loaded. <hint>`. Every failure is traced, so it prints a `[VSB] ERROR` line and fills Report Problem. The SDK never throws for a failed call; `unwrap` turns `success: false` into a `DataError` carrying the HTTP status.

### 5.1 By HTTP class

| Class (`classifyError`) | Shown to the user (exact text) | Meaning | First check | Fix or escalate |
|---|---|---|---|---|
| 401 or 403, `auth` / `permission` | `You do not have permission to <action>. Ask your administrator if you believe you should.` | Dataverse refused: missing table privilege or the row is outside the user's business-unit scope. Not retried. | `[VSB] HTTP ... → 403` line and its request id; the user's roles | Role or business-unit change by an administrator. See `10-SECURITY-AND-ACCESS-MODEL.md`. A 403 on a read of an optional lookup is treated as "no access" and yields an empty result (`unwrapOrForbidden`). |
| 404, `notFound` (or code `0x80040217`) | `Could not <action>. The record no longer exists. Refresh and try again.` | Row deleted by someone else, a stale list, or a double click. A **delete** answering 404 or `0x80040217` counts as done. | Refresh the screen | If it persists after refresh, check the id is for the right table |
| `RecordGoneError` (guarded update, status 404) | `This record was deleted by someone else, so your change was not saved. Refresh the screen and try again.` | The existence read, or the PATCH, found no row. Nothing was changed. | Refresh | Reopen the record from the list |
| 412 | `Could not <action>. Someone else changed this record. Refresh and try again.` | Precondition failed | Refresh | Only 412 gets this text. A **409** (class `conflict` in the retry policy) has no special text and shows the default `Please try again.` |
| 429, `throttled` | `Could not <action>. The service is busy. Wait a moment and try again.` | Dataverse service protection (52 concurrent requests per user and web server, plus execution-time limits). Retried automatically first (5.3). | Count 429s with the census; look for several parallel saves | Wait and retry; if recurring, lower concurrency (the pools are in `data/concurrency.ts`; risks in `KNOWN-RISKS-AND-DECISIONS.md`). |
| 500, 502, 503, 504, 408, `transient` | `Could not <action>. The service had a problem. Please try again.` (any status of 500 or above gets this text) | Server fault, or a proxy dropped the reply; the write may or may not have landed | Request id from the ERROR line to Microsoft; check Dataverse service health | Retry; for a create or bulk write verify first (a retry of a create is never automatic after a 5xx) |
| No status, a fetch `TypeError` | `Could not <action>. Check your connection and try again.` | The request never reached the server | Network tab, VPN, proxy | |
| No status, not a fetch error | `Could not <action>. Please try again.` | Unknown; may be a code error | The `[VSB] ERROR` line and Report Problem | Escalate to the screen owner (section 8) |
| 400, `validation` | `Could not <action>. Please try again.` (the server's reason is added only where a screen opts in, if it is short plain text) | Bad payload or a plug-in or business-rule refusal | ERROR line: `HTTP 400: <Dataverse message>` carries the reason | Fix the data; if a plug-in message, route to the plug-in owner |
| 501 | Per row fallback, no error shown (5.4) | The bulk action is not supported by the host | Section 6 | Section 6 |
| Load failure on a Cost screen | `Cost data is unavailable` (EmptyState title) | The read failed; never shown as "no rows" (CONVENTIONS rule 19) | `[VSB] ERROR` and HTTP line of the failed read | As the class above |
| Render crash | `Something went wrong on this screen` plus the JavaScript message, button `Try again` | React error boundary; traced as critical | Console ERROR with `last actions`; Report Problem | Screen owner (section 8) |
| Unhandled script error or promise | No UI; traced as critical (`Unhandled error: ...`, `Unhandled promise rejection: ...`) | `platform/globalErrors.ts` | Header error icon, Report Problem | Screen owner |

### 5.2 By error class thrown by the data layer

| Class | User text | Meaning | Check | Fix |
|---|---|---|---|---|
| `PlanRefusedError` (`data/executePlan.ts`) | The refusal reason itself, written for users by the plan (same text the older plain `Error` carried). **Nothing was sent.** | The plan refused itself before any request: a business rule or a guard | The text itself | Fix the cause it names |
| Owner-bind refusal (`data/ownerBindGuard.ts`, D158 #4, switch `OWNER_BIND_GUARD.refuseCreateWithoutOwner`) | `Nothing was saved: "<reason>" would create a row without an owning business unit, and colleagues in other business units would not see it. This project has no business unit on record; ask an administrator to check it.` | The project row carries no owning business unit, so a create would be invisible to colleagues. Thrown as a `PlanRefusedError`. | Open the project row in Dataverse: is Owning Business Unit empty? Did the screen's project read omit `_owningbusinessunit_value`? | Administrator sets the business unit on the project. If the project is fine, a screen's `$select` dropped the column: developer fix. |
| `PlanShapeError` | Programmer error, not user text | A malformed plan, found before anything was sent (`PLAN_SHAPE_CHECKS`) | ERROR line | Developer |
| `CreatedIdMissingError` | `<label>: the create returned no id` | A create succeeded but returned no id, so dependent writes could not run | Check the row exists | Developer; do not retry blindly |
| `RowWriteError` (`data/adminRowWrites.ts`) | `Only part of the change was saved. Reopen and save again.` when `partial`, else `Nothing was saved. Please try again.` | A multi-row admin write failed part-way | Reopen the screen to see what landed | Save again |
| `SavePlanError` (`data/addCostSheetBulk.ts`) | See 5.5 (Add Cost from Table) | Bulk save stopped part-way at phase 1 to 4 | The `failures` list in the console report | See 5.5 |
| `RowsGoneError` | See 5.5 | Rows of the sheet were deleted by someone else after it loaded; no upsert was sent | | Reload |
| `BulkWriteError` / `BulkPartialWriteError` / `BulkDeleteError` / `BulkValidationError` (`data/bulkWrites.ts`) | Not shown raw. Messages like `<label>: request N on <table> failed after K request(s) / R row(s) were saved. <detail>` appear in the console report only. | One chunk of up to 500 rows is all-or-nothing; the error says how many landed. `BulkValidationError` means the input was refused before any request (duplicate or empty id, bad chunk size). | The "Raw error (for support)" console group | Screens map these to their own save text |
| `UnknownOutcomeError` | `The save did not answer in time. It may or may not have been saved. Refresh the screen to check before you try again.` | A write exceeded its deadline. **Cannot occur today**: `REQUEST_DEADLINES` ships OFF. | | |
| CAPEX delete refused (`DeleteBlockedError`), OPEX rule (`OpexRuleError`) | Their own `.message`, written for users | Business rules | | |

### 5.3 Retry behaviour (`RETRY_POLICY_V2`, ON; `data/retry.ts`, `data/requestPolicy.ts`, `data/requestFlags.ts`)

The SDK exposes no response headers, so `Retry-After` can never be read; the policy works from the HTTP status only (OR-01). It lives only in write paths and in-write reads; query reads are retried by TanStack Query. Flow calls are **never** retried (a flow can send a real approval or mail).

| Item | Value (from the code) |
|---|---|
| Transient (500, 502, 503, 504, 408, no status) | 3 tries in all (first plus 2 retries). Wait is **full jitter**: random between 0 and `min(15 s, 1 s x 2^(try-1))` |
| Throttled (429) | 4 tries in all (first plus 3 retries). Wait is **equal jitter** on a 2 s base: between `c/2` and `c` where `c = min(15 s, 2 s x 2^(try-1))`, so about 1 to 2 s, then 2 to 4 s, then 4 to 8 s (7 to 14 s in total) |
| No HTTP status | At most one retry (2 tries) |
| Longest single wait | 30 s (`MAX_RETRY_WAIT_MS`); backoff cap 15 s |
| Never retried | 400, 401, 403, 404, 409, 412, deterministic failures (such as the page-cap error of `fetchAll`), and every status not listed (including 501) |
| TanStack reads | 2 retries, only for `isRetryable` errors (no status, 429, or 500 and above; never 401/403 or deterministic); same jittered delay. Mutations: no retry. |
| Retry matrix | Reads: retry on 429 and transient. Deletes and absolute PATCH: same. **Creates**: 429 only (a create after a 5xx may have landed). **Bulk requests**: 429 only (a repeated `CreateMultiple` of ids that landed fails; a repeated `UpdateMultiple` can overwrite a newer edit). A bare 503 on a bulk request is retried only if a `Retry-After` is present, which the SDK never provides. |
| Deadlines | `REQUEST_DEADLINES` = OFF, and the SDK has no timeout either: **a hung request hangs until the browser gives up**. Symptom: a spinner that never ends and no `[VSB] HTTP` line. |
| Global request gate | `GLOBAL_GATE` = OFF (ceiling 40, write lane 24, not wired). Per-pool limits are active: writes 8 at a time (`WRITE_CONCURRENCY`), wide groups 16, deletes 16, cascade deletes 4. |
| Rollback | Each switch in `data/requestFlags.ts` is one constant. `RETRY_POLICY_V2 = false` restores the legacy rules (429 waits 1 s x attempt, three tries). |

To see retries in a capture: filter `trying again`. The census counts them as "retry lines".

### 5.4 Add Cost from Table save, user texts (`features/cost/add-costs-from-table/rules.ts`)

Always starts with the canvas text (`ADDCOST_MSG.saveFailed`): `Something went wrong saving the Capex data. Please refresh the page and verify your changes were saved correctly.` followed by one of these (NEW, no canvas equivalent):

| Situation | Appended text | Meaning and action |
|---|---|---|
| Stopped in a phase | `The save stopped at step N of 4 (saving contracts / saving costs / deleting costs / deleting contracts).` then either `The changes written before it were saved. Press Save again to finish the save without duplicating anything.` (reconciled, something already landed) or `Contract totals may not match the saved costs: reload the screen before saving again.` (totals could not be reconciled) | New rows keep their ids across a retry, so Save again does not duplicate. If totals may be stale, reload first. |
| Rows deleted by someone else, nothing written | `Nothing was saved: N contract(s) and M cost row(s) were deleted by someone else after this sheet was loaded. Reload the screen and try again.` | `RowsGoneError`; nothing was upserted |
| The same, after writes had landed | `... deleted by someone else after this sheet was loaded. Some of your changes were already saved: reload the screen before saving again.` | Reload and re-check |
| Sheet conflict | `Nothing was saved: "<description>" under account "<account>" has more than one row for <year>.` (and two similar texts for duplicate sub-account groups and for two groups pointing at one saved item) | User edits the sheet |
| Other | the canvas text only | Read the console report: `SavePlanError.failures` lists every failed operation |

---

## 6. Known failure patterns

### 6.1 Fabric SQL read fails or returns empty (D54)

- **What uses it.** Five Fabric SQL tables, read-only, through the `shared_sql` connector: `AssumptionsBanks`, `AssumptionsRevenue`, `AssumptionsKfWTranche`, `AssumptionsDebt`, `AssumptionsBoPContracts`. Read by `data/finance.ts` (operations `read the debt assumptions (Fabric SQL)`, `read the banks (Fabric SQL)`, `read the KfW tranches (Fabric SQL)`), `data/milestones.ts` and `data/production.ts` (revenue assumptions). The Contracts screen reads the BoP margin from **Dataverse**, not Fabric (DIVERGENCE note in `data/contracts.ts`; which source is intended is open decision D2 and the documents contradict each other).
- **Configuration.** Connection reference `vsb_VSBCloudFabricSQL`; environment variables `vsb_FabricSQLServer`, `vsb_FabricSQLDatabase` (Data Source variables that supply `server,database`) and one table variable per table (`vsb_AssumptionsBanksSQL`, `vsb_AssumptionsRevenuesSQL`, `vsb_AssumptionsKfWTrancheSQL`, `vsb_AssumptionsDebtSQL`, `vsb_AssumptionsBoPContracts`). `power.config.json` carries `datasetOverride.environmentVariableName = "vsb_FabricSQLServer,vsb_FabricSQLDatabase"`, which the CLI does not write and which was added by hand (D54). These variables are not in the app's own `ENV_VAR_NAMES` list; the host resolves them.
- **Symptoms.** A `[VSB] ERROR` naming one of the operations above, with `HTTP <status>` and a request id; or an empty assumptions list (empty dropdowns, missing standard values).
- **First checks.**
  1. Is the connection reference bound to a **Connected** connection in this environment? (Connections list; in DEV it was a service-account connection.)
  2. Do the server and database variables hold this environment's values (not DEV's)?
  3. Is the table variable value right, for example `[dbo].[AssumptionsDebt]`?
  4. Can the connection's account still reach the Fabric warehouse?
  5. Empty but no error: a country-name spelling difference between Fabric and Dataverse drops rows (the exact match was loosened in D109, `data/finance.ts`). Compare the country spelling in both.
- **Fix.** Re-bind the connection reference, correct the variable values, re-authenticate the connection. Not verified for QA or Prod: only DEV was read.

### 6.2 Bulk action answers 501

- **Symptom.** `[VSB] ACTION CreateMultiple answered 501 Not Implemented; <group> continues row by row. ...` Saves become slow (one PATCH or POST per row). The flag is kept per action in `sessionStorage` for the tab (`vsb.addCostSheet.createMultiple501`, `vsb.addCostSheet.updateMultiple501`), so a reload does not retry bulk; closing the tab does.
- **Cause.** CONVENTIONS rule 9: the generated actions `CreateMultiple`, `UpdateMultiple`, `UpsertMultiple` need the binding entry `"environment_<id>": { "entitySetName": "Environment", ... }` in `power.config.json`. The host routes the bound operation through it. Removing it by hand was followed by HTTP 501 (D51 section 11.2).
- **Check.** `npm run check:power` (accepts `environment_*` entries). Confirm the entry exists in the deployed `power.config.json`.
- **Fix.** Restore the entry, re-run `check:power`, redeploy. Do not remove the entry "because it is not a table". Rollback of the whole bulk path is `BULK_SAVE = false` in `data/addCostSheet.ts` (a live product decision, see `KNOWN-RISKS-AND-DECISIONS.md`).

### 6.3 Check List or Gate approval flow fails with `UnexpectedError`

- **Symptom.** A toast or error naming the flow, for example `Perform Common Request of Gate Approval failed: UnexpectedError` (seen on QA, 26 Nov, moving Cluster 5 to 6).
- **Probable cause** (`ProjectDocs/app-docs/delivery-docs/decisions/18-HIGH-PRIORITY-DECISIONS-REPORT-2026-11-30.md`, `CLUSTER-CHECKLIST-ANALYSIS-2026-11-17.md`): the child flow *Compose Checklist Items* fails at a read outside its Try scope when a cluster has **zero gate-relevant tasks** and it builds an oversized `IN` filter. Germany Wind Cluster 5 has all five tasks marked not gate-relevant. The exact failing action is **unconfirmed**. A fix exists in DEV, was not run, and is not in QA.
- **First checks.** Power Automate run history of the parent flow, open the failed run, find the first red action. Check the template data of that country, technology and cluster in Check List Settings: any cluster with no gate-relevant task is a candidate.
- **Fix.** Correct the template data or apply the flow fix; escalate to the flow owner. The app calls the flow through `data/flows.ts` and reports the failure; it does not retry a flow.
- **Note.** The canvas writes before and after a flow with no transaction, and the code app keeps that order, so a failed flow can leave a half-applied state (D81 section 7). Check the project's approval fields after a failure.

### 6.4 Approval or permission flows not running

- **Calls.** Six flows are callable (Check List approval, Gate approval, Gate cancellation, Check List cancellation, Request Module Permission, Request permission cancellation) through `data/flows.ts`; the console shows `[VSB] DATA execute flow <name>`, with no payload. Ids and the add commands are in `16-PM-FLOWS-IN-THE-CODE-APP.md` section 6.
- **First checks.** (1) Does the console show the flow call and a run id, or a `success: false`? (2) Open the flow's run history. (3) In the solution, are all connection references **Active and bound to a Connected connection**? The 13 references and their DEV bindings are listed in `16-...` section 3c and `10-SECURITY-AND-ACCESS-MODEL.md`; one (Power Automate Management) was in Error but is used by no flow the app calls. (4) Is each flow's *Run only users* setting "Use this connection (connection reference)" (`embedded`) and not "Provided by run-only user" (`invoker`)? `invoker` flows cannot be added to a code app and the two Generators flows were blocked on that (D81 section 3b). (5) Can the user start the flow (Dataverse rights such as App Opener)?
- **First open of the deployed app** may ask each user to consent to the Power Automate connection.
- **After a solution import** into another environment, the connection-reference bindings and the embedded setting must be set per environment.
- **Safety.** These flows send real mail, Teams cards and approvals. Never test on a real project without the test plan in `16-...` section 7.
- **Not verified:** whether the six flows ran live at all. D81 recorded that they had not been run live when written.

### 6.5 Permission refusal

Symptom: the exact 403 text in 5.1. The app does not pre-check rights (design decision D1: commands stay enabled, Dataverse refuses, the refusal becomes this message). Go to `10-SECURITY-AND-ACCESS-MODEL.md` for roles, business units and the role-to-table matrix. Check: the HTTP line's table, the user's role, and the owning business unit of the row. Menu rows that are hidden are UI shaping only, not security.

### 6.6 Stale data windows

| What | How long it can be old | Clears on |
|---|---|---|
| Any query | 30 s fresh (`staleTime` in `app/Providers.tsx`); refetch on window focus is ON, so returning to the tab re-reads anything older than 30 s | Switching back to the tab, or the screen's Refresh |
| The session project row | 5 minutes (D162) | Tab return after 5 minutes, or a project invalidation |
| Reference lists: project states, countries, Entra person lookups | up to **30 minutes** (D160; `PERSON_CACHE_MS` = 30 minutes in `data/personCache.ts`). Description lists and currency lookups at save time: up to 5 minutes; catalogue ids 30 minutes (D160). Check List templates: 30 s. | A page reload or the screen's Refresh (the Check List Refresh also clears the shared person cache) |
| Check List and gate people names or mails changed in Entra | up to 30 minutes | Refresh or reload |
| An admin renaming or re-ordering a project state | up to 30 minutes to show on Cost and Revenue screens | Reload |

If a user says "I changed it but still see the old value", ask them to press Refresh, then reload; if the value is still old, it is not a cache (check the row in Dataverse). These windows are documented DIVERGENCES (D160 and D162), not defects.

### 6.7 Deferred-delete window in Add Cost from Table (D51 section 11.14, 11.16; D165)

- **What happens.** After a successful save the contract and cost deletes finish **in the background** (`DEFER_CONTRACT_DELETES`, `DEFER_COST_DELETES`, both ON). While they run, the browser asks for confirmation before the tab is closed or reloaded (`HOLD_TAB_FOR_DEFERRED_DELETES`), because closing the tab would stop the deletes and skip the totals reconcile.
- **Symptoms.** (a) A deleted contract or cell still visible for a few seconds from another tab or user. (b) After a tab was closed in the window, rows that should be gone remain, and contract totals may not match the costs. (c) **Resurrection:** a CAPEX Edit Cost save (a PATCH without `If-Match`) of a contract whose background delete is still pending re-creates it. In the tab that saved, the registry hides pending rows so this cannot be triggered from there; another tab or user whose data was loaded before the save still can.
- **Check.** Console in a non-Prod environment: `[VSB] ACTION Add Cost from Table background deletes started: ...` and later a `background deletes: ...` line (missing only while a deferred request has not answered).
- **Fix.** Re-open the sheet and delete again; reload and check totals. Orphaned contract: a contract created by a failed attempt and then removed from the sheet before the retry is left behind (documented gap).

### 6.8 A project with no owning business unit

Creates on every project-scoped table are refused with the text in 5.2. Before D158 the rows were saved and silently hidden from colleagues in other business units. Fix the project's business unit, not the screen.

---

## 7. Routine operational tasks

### 7.1 Confirm the deployed version

- **In the app:** the header menu shows `Version <vsb_AppVersion>`; Dev adds ` (Dev)`, and the environment badge reads Hotfix, Nightly, Budgeting or `Quality Assurance` (`components/AppHeader.tsx`). Report Problem prints `App version: <value> (<environment name>)`. These come from the environment variables `vsb_AppVersion` and `vsb_EnvironmentName`: they say what an administrator **typed**, not what is deployed.
- **What is deployed:** the publish time of the app row. From any folder, with the right `pac` profile active (`pac auth list`; `pac org who`):

```
pac org fetch --xml "<fetch><entity name='canvasapp'><attribute name='name'/><attribute name='lastpublishtime'/><filter><condition attribute='canvasappid' operator='eq' value='<app id from power.config.json>'/></filter></entity></fetch>"
```

(`pac org fetch` takes `--xml` or `--xmlFile`, plus `--environment`; confirmed from `pac org fetch` usage.) The app id and environment id are in `power.config.json`. D164 section 7 records an example check of `lastpublishtime` after a push. Compare it with the time of the push you expect and the commit it came from.

### 7.2 Rotate a connection

- **Cloud-flow, SQL, Dataverse connections** are solution **connection references**. Rotate by editing the connection (or creating a new one) in Power Apps > Connections, then re-bind the reference in the solution (Solutions > Connection references > select the reference > choose the connection). Nothing in the code app binds them; no redeploy of the app is needed (`16-...` section 3c).
- Verify with `pac connection list` and the flow's next run. After a rotation, check each flow's *Run only users* setting is still `embedded`.
- The Fabric SQL reference is `vsb_VSBCloudFabricSQL`. No credentials are stored in the repository.
- Application Insights is not a connection: change `vsb_ApplicationInsightsConnectionString` and reload the app.
- Not verified: whether a rotated service account needs the app re-published.

### 7.3 Re-publish (deploy)

Full checklist: CONVENTIONS "Before pushing to DEV" (clean install, `npm run check:power`, `npm run verify`, knip hygiene, local smoke test, confirm environment, push). Key points for support:

1. Both CLIs deploy to the **active** `pac` profile. Run `pac auth list` and `pac org who` first and read the environment id.
2. Push with `npx -y @microsoft/power-apps-cli@1.3.0 app push --non-interactive` (D55, D83). Afterwards `git diff --ignore-cr-at-eol -- power.config.json`, then `git checkout -- power.config.json` (the CLI rewrites it with LF endings).
3. Open the deployed app and repeat the smoke test. Never push from a tree where `verify` was skipped.
4. No commit, merge or push without the owner's explicit approval (AGENT-GUIDE).

### 7.4 Clear caches

There is no admin "clear cache" button. What clears what:

| Action | Clears |
|---|---|
| The screen's Refresh button (command bar; Check List, Revenues, Land Lease, OPEX have their own) | Re-reads that screen's data; Check List Refresh also clears the shared person cache |
| Switching away and back to the tab after 30 s | Re-reads stale queries |
| A browser reload (F5) | Everything in memory (query cache, person cache, trace buffer, `[VSB]` held lines) |
| Closing the tab | Also the `sessionStorage` 501 flags (section 6.2) |
| A persisted catalogue cache | Present but OFF; keyed by environment and user when on (D165). Not verified. |

### 7.5 Sweep test rows left by the parity suite

The parity harness writes rows prefixed `PW-` to DEV during write runs and deletes them afterwards; a failed cleanup can leave some (TESTING-AND-HARNESS.md, "One-hour parity harness"). From `ProjectCosts-CodeApp/`:

```
$env:PARITY_SCREEN = "<screen slug>"        # for example land-lease
$env:PARITY_SWEEP_TAG = "PW-<runId>"         # the run tag(s) to delete
$env:PARITY_WRITE = "1"
$env:PARITY_SWEEP_DRY = "1"                  # first: only LIST the run tags it would delete
npm run parity:sweep
```

Check the dry-run list, then unset `PARITY_SWEEP_DRY` and run it again. Needs the saved sessions (`npm run e2e:auth:codeapp`, `npm run e2e:auth:canvas`) and a running app (`pa app run` or `npm run dev` plus `pac code run --appUrl http://localhost:3000`). Run one Playwright command at a time; each empties `e2e/results/`. Project ids go in environment variables only, never into a file.

---

## 8. Escalation map by area

Each screen lives in `src/features/<area>/<slug>/`. Open `rules.ts` for business rules and user texts (the `MSG` objects, each citing its canvas control), `hooks.ts` for queries, mutations and cache keys, `Screen.tsx` for layout. Data access is in `src/data/<module>.ts`. Shared platform code: `src/platform/` (errors, logging, telemetry), `src/app/` (session, providers, navigation), `src/components/` (shared UI).

| Area | Screen | Folder | Data module (`src/data/`) |
|---|---|---|---|
| Admin | CAPEX Accounts | `features/admin/admin-capex-accounts` | `adminCapexAccounts.ts` |
| Admin | Contract | `features/admin/admin-contract` | `adminContract.ts` |
| Admin | Cost | `features/admin/admin-cost` | `adminCost.ts` |
| Admin | Default Check Lists | `features/admin/admin-default-checklists` | `adminDefaultChecklists.ts`, `adminChecklistTables.ts` |
| Admin | Gates and Approvals | `features/admin/admin-gates-approvals` | `adminGatesApprovals.ts` |
| Admin | Milestones | `features/admin/admin-milestones` | `adminMilestones.ts` |
| Project | Project Overview | `features/pm/project-main` | `projects.ts` |
| Project | General Data (and New Project) | `features/pm/general-data` | `generalData.ts` |
| Project | Milestones | `features/pm/milestones` | `milestones.ts` (Fabric revenue assumptions) |
| Project | Generators | `features/pm/generators` | `generators.ts`, `generatorsBulk.ts` |
| Project | Production | `features/pm/production` | `production.ts` (Fabric revenue assumptions) |
| Project | Check List | `features/pm/checklist` | `checklist.ts`, `checklistBulk.ts`, `flows.ts` |
| Project | Team | `features/pm/team` | `team.ts`, `personCache.ts` |
| Project | Planning | `features/pm/planning` | `planning.ts` |
| Project | Grid Operator | `features/pm/grid-operator` | `gridOperator.ts` |
| Project | Revenues | `features/pm/revenues` | `revenues.ts` |
| Project | Finance | `features/pm/finance` | `finance.ts` (Fabric debt, banks, KfW) |
| Cost | CAPEX / DEVEX | `features/cost/capex-costs` (grid in `pcf/`) | `capexWrites.ts`, `adminRowWrites.ts` |
| Cost | Add Cost from Table | `features/cost/add-costs-from-table` | `addCostSheet.ts`, `addCostSheetBulk.ts`, `bulkWrites.ts`, `bulkSend.ts`, `pendingDeletes.ts` |
| Cost | Contracts | `features/cost/contracts` | `contracts.ts` |
| Cost | Land Lease | `features/cost/land-lease`, `features/cost/periods/LandLeaseScreen.tsx` | `landLease.ts`, `periodWrites.ts` |
| Cost | OPEX | `features/cost/opex-costs`, `features/cost/periods/OpexScreen.tsx` | `periodWrites.ts` |
| Cost (shared) | Cost book, save hooks, cache keys | `features/cost/costing/` (`useCostBook.ts`, `costQueries.ts`, `backgroundSave.ts`) | |
| Shared | Report Problem panel | `features/shared/report-problem/` | |

Cross-cutting owners:

| Symptom | Start in |
|---|---|
| Retry, backoff, 429 handling | `src/data/retry.ts`, `src/data/requestPolicy.ts`, `src/data/requestFlags.ts` |
| Concurrency pools and write limits | `src/data/concurrency.ts` |
| Bulk writes and 501 fallback | `src/data/bulkWrites.ts`, `src/data/bulkSend.ts`, `src/data/bulkBackend.ts` |
| Plan engine refusal, owner-bind guard | `src/data/executePlan.ts`, `src/data/ownerBindGuard.ts` |
| Error texts | `src/platform/userMessage.ts`, `src/platform/errors.ts`, `src/platform/privileges.ts` |
| Console lines and the Prod gate | `src/platform/requestLog.ts`, `src/platform/consoleGate.ts`, `src/data/saveLog.ts`, `src/app/queryLog.ts` |
| Telemetry | `src/appInsights/`, `src/platform/telemetry.ts` |
| Environment variables, session | `src/data/project.ts`, `src/app/SessionContext.tsx` |
| Flows | `src/data/flows.ts`, `ProjectDocs/app-docs/16-PM-FLOWS-IN-THE-CODE-APP.md` |
| Bulk actions, data-source registration | `power.config.json`, `.power/` (never hand-edit), `npm run check:power` |

When filing an escalation, include: the Report Problem text (or the console lines filtered to the relevant action id), the app version and environment name, the screen route, the HTTP request id from the ERROR line, and the time (UTC) so the flow run or Application Insights record can be found.

Where to read more: `ProjectDocs/app-docs/02-OPEN-DECISIONS.md` (decisions), `ProjectDocs/app-docs/01-BUGS-FOUND.md` (bug register), `ProjectDocs/instructions/KNOWN-RISKS-AND-DECISIONS.md` (standing risks, read before touching Cost save or delete paths), `ProjectDocs/instructions/CONVENTIONS.md` (rules).
