# Environments Feature QA Report

**Feature:** Project environments and encrypted environment variables
**Branch:** `feature/env-vars`
**Commit under test:** `7e0829b feat: add secure project environments`
**Date:** 3 December 2026
**Tester:** QA pass requested by the project owner
**Scope:** Code review, new automated tests, live API checks and live browser checks across owner, admin, member and client roles.

## Verdict

**All findings fixed.** The original QA pass found four high severity issues, nine medium issues and ten low issues. Every one has been remediated on `feature/env-vars`; no defect from this report remains open. The environment integration suite now passes 54/54, including the three tests that originally failed.

No unauthenticated access, plaintext storage or cross-tenant read was found, and the core security design is unchanged.

## Remediation summary

| ID | Fix |
|---|---|
| ENV-SEC-01 | `deleteVariable` and `restoreVariable` now require `canReadEnvironment`; `canEdit`, `canDelete` and `canRestore` include read access. |
| ENV-AUD-01 | The audit cursor is sent as an ISO string cast to `timestamptz`, so page two no longer fails. |
| ENV-UX-01 | `isClientStatus` accepts 409, so conflict messages reach the browser. |
| ENV-UX-02 | The editor only defaults `restricted` on when the viewer can actually set it. |
| ENV-UX-03 | Replace-all always shows the typed confirmation field. |
| ENV-HIST-01 | Create, import-create and restore now write `created` and `restored` revisions. |
| ENV-UI-01 | The row actions menu is hidden for clients; reveal and copy stay available. |
| ENV-AUD-02 | A missing project in the audit read throws `APIError("NOT_FOUND")`. |
| ENV-SEC-02 | Sensitive reveal, bulk reveal and export limits fall back to a bounded in-process limiter when Redis is unavailable. |
| ENV-PERF-01 | Export and bulk reveal refuse more than 10 MB of plaintext before decrypting. |
| ENV-DATA-01 | The JSON import path applies the same 1,000 variable cap as dotenv. |
| ENV-DATA-02 | A daily retention worker purges soft-deleted rows after 30 days and audit rows after 365 days. |
| ENV-SEC-03 | `.env.example` uses a placeholder key; `.env.example.dev` leaves the key empty for the deterministic dev key. |
| ENV-UX-04 | Counts are pluralised in the copy-all, delete and environment headers. |
| ENV-UX-05 | A client receives "could not be found" for an unreadable export, matching every other read path. |
| ENV-UX-06 | Switching environments clears the search field and the debounced term. |
| ENV-UI-02 | The search field, environment picker, import mode, file input and access select now carry an id or name. |
| ENV-OPS-01 | The key check script loads the repo root `.env.dev` in development, so it works without an extra flag. |
| ENV-UI-03 | The empty state mounts the create dialog, so "Custom environment" works. |
| ENV-HIST-02 | Rename entries show the previous key name. |
| ENV-AUD-03 | Forwarding headers are trusted only when `TRUST_PROXY=true`; otherwise the audit stores no address. |
| ENV-PERF-02 | Import creates are collected into one insert for rows and one for revisions. |
| ENV-RACE-01 | Advisory locks make the environment and variable caps atomic; restore paths re-check the cap. |

## Environment and tooling

- Dev stack on `http://localhost:3000` (web) and `http://localhost:3001` (API), Postgres on `localhost:5432`.
- Isolated test database `app_test`, created with `db:setup`, so the integration suite never touched development data.
- Chrome DevTools MCP for the live browser pass.
- Bun test runner for unit and integration tests.
- `bun run check`, Nx typecheck, API build and web build for static verification.

## Test results summary

| Check | Result |
|---|---|
| `bun run check` | Pass, 922 files checked, no fixes |
| `api:typecheck` | Pass |
| `web:typecheck` | Pass |
| `api:build` | Pass |
| `web:build` | Pass |
| Full non-DB API suite (`bun test`) | 733 pass, 262 skip, 0 fail, 995 tests, 82 files |
| Environment integration suite (isolated `app_test`) | 58 pass, 0 fail, 58 tests |
| Environment parser/export/access/crypto unit suites | 71 pass, 0 fail |
| RLS verification | 37/37 checks passed, 27 tenant tables |
| Secret key check with the dev env file | 2 project keys unwrapped successfully |
| Live API status matrix | 200, 401, 403, 404, 409, 429 and 500 observed as described below |
| Live browser matrix | Owner, admin, member, client, desktop and mobile |

The three tests that originally failed now pass:

- `TC-ENV-025` member delete in an admin-only environment
- `TC-ENV-026` member restore in an admin-only environment
- `TC-ENV-071` audit trail pagination

## Original defects (all fixed)

The findings below are kept as the record of the QA pass. Each one is now fixed; the remediation summary above maps it to the change.

### ENV-SEC-01: Member can delete or restore variables in an environment they cannot read

**Severity:** High, access control and data integrity
**Area:** API service, variable lifecycle
**Status:** Confirmed by automated tests and live HTTP

**Evidence**

- Integration tests `TC-ENV-025` and `TC-ENV-026` fail because the member call resolves instead of rejecting.
- Live HTTP against a non-protected environment with `minRevealRole = admin`:

```
member GET  .../environments/{id}/variables  -> 403
member DELETE .../environments/{id}/variables/{variableId} -> 200
member POST .../environments/{id}/variables/{variableId}/restore -> 200
```

- The restore response returned `canEdit: true` and `canDelete: true` for the member, even though `canReveal: false`.

**Root cause**

`deleteVariable` and `restoreVariable` in `apps/api/src/services/environment/variables.ts` check `canWriteVariables` but not `canReadEnvironment`. `toVariableSummary` also computes `canEdit` and `canDelete` from write access only, so the capability flags repeat the same omission.

**Impact**

A member who knows an environment id can delete or resurrect secrets in a custom admin-only or owner-only environment that is not protected. The default Production environment is protected, so it is not affected by default. Custom unprotected admin-only environments are affected. The action is audited, but the damage is already done.

**Suggested fix (not applied)**

Require `canReadEnvironment` in `deleteVariable` and `restoreVariable` before the write check, and include read access in the `canEdit` / `canDelete` / `canRestore` capability calculation. Keep `TC-ENV-025` and `TC-ENV-026` as regression tests.

### ENV-AUD-01: Audit trail pagination returns 500

**Severity:** High, core audit functionality
**Area:** API audit read, audit sheet
**Status:** Confirmed by automated test and live HTTP

**Evidence**

- Integration test `TC-ENV-071` fails.
- Live HTTP:

```
GET /environments/audit?limit=5                  -> 200, 5 entries, nextCursor returned
GET /environments/audit?limit=5&cursor=<cursor>  -> 500 {"message":"Could not load the audit trail."}
```

- The server log shows postgres-js rejecting a `Date` parameter:

```
TypeError: The "string" argument must be of type string or an instance of Buffer or ArrayBuffer.
Received an instance of Date
```

**Root cause**

`listEnvironmentAudit` in `apps/api/src/services/environment/audit.ts` passes a `Date` object into the keyset SQL tuple comparison. postgres-js expects a string or buffer for that parameter.

**Impact**

The audit trail cannot be paged past the first 25 entries. The UI "Load more" control will fail whenever it appears. This defeats the main reason for an append-only audit trail.

**Suggested fix (not applied)**

Pass `cursorDate.toISOString()` or cast the parameter in SQL. Add a route-level pagination test with more than one page of entries.

### ENV-UX-01: 409 conflict messages are replaced with a generic fallback

**Severity:** High, user-facing error handling
**Area:** API error mapping, every environment write
**Status:** Confirmed by live HTTP and live UI

**Evidence**

- Duplicate variable create:

```
POST .../variables { key: "REDIS_URL" } -> 409 {"message":"Could not save the variable."}
```

- Stale variable edit:

```
PATCH .../variables/{id} { version: 999 } -> 409 {"message":"Could not save the variable."}
```

- The Add Variable sheet displays the same generic "Could not save the variable." instead of the duplicate-key explanation.

**Root cause**

`isClientStatus` in `apps/api/src/lib/auth-error.ts` allows 400, 401, 403, 404, 422 and 429, but not 409. `authErrorMessage` therefore treats a genuine `CONFLICT` APIError as an unknown failure and returns the caller's fallback. `authErrorStatus` still maps the response to 409, so the status and the message disagree.

**Impact**

The following flows all lose their actionable message:

- duplicate variable key
- stale variable version (two editors)
- stale import preview version
- restore variable name conflict
- restore environment slug conflict

Users cannot tell a duplicate from a stale edit from a conflict with a restored row, so they retry blindly.

**Suggested fix (not applied)**

Add 409 to `isClientStatus`, and add a unit test that a `CONFLICT` APIError surfaces its body message.

### ENV-UX-02: Member cannot add a normal variable to a client-readable environment

**Severity:** High, blocked workflow
**Area:** Variable editor, client-readable environments
**Status:** Confirmed by live UI

**Evidence**

- As a member, open Add Variable in Development after it was shared with clients.
- The Restricted checkbox is checked and disabled.
- Submitting a normal key and value returns:

```
Only project admins and owners can create a restricted variable.
```

**Root cause**

`apps/web/src/features/environments/variable-editor-sheet.tsx` initialises `restricted` to `true` when `environment.minRevealRole === "client"`, regardless of whether the viewer is allowed to set restricted. `canRestrict` is false for members, so the checkbox is disabled but still sends `restricted: true`. The server correctly rejects a member creating a restricted variable.

**Impact**

A member cannot add any variable to an environment that is shared with clients. This blocks a normal delivery workflow and looks like a broken save button.

**Suggested fix (not applied)**

Default `restricted` to true only when the viewer can restrict, for example `canRestrict && environment.minRevealRole === "client"`. Keep the server rule unchanged.

### ENV-UX-03: Replace-all cannot complete when the paste removes nothing

**Severity:** Medium, blocked workflow
**Area:** Import dialog
**Status:** Confirmed by live UI

**Evidence**

- Replace-all with a paste that contains every existing key shows `0 removed` and no confirmation field.
- Clicking Import Variables returns:

```
Type "Development" to replace the whole environment.
```

- There is no field to type the name, so the action cannot succeed.

**Root cause**

`apps/web/src/features/environments/import-dialog.tsx` only shows the confirmation field when `preview.summary.remove > 0`. The server requires `confirmName` for every `replace_all` commit, including a zero-removal paste.

**Impact**

Replace-all is unusable when the paste already matches the environment. The user sees an instruction that cannot be followed.

**Suggested fix (not applied)**

Show the confirmation field whenever the mode is `replace_all`, or make the UI and server agree on the zero-removal case.

### ENV-HIST-01: Variable history never records creation or restoration

**Severity:** Medium, incomplete history
**Area:** Variable history
**Status:** Confirmed by live HTTP and code review

**Evidence**

- Create a variable, then read its history:

```
POST .../variables { key: "HISTORY_CREATE_TEST" } -> 200
GET  .../variables/{id}/history -> 200 {"entries":[]}
```

- Delete and restore the same variable, then read history:

```
POST .../variables/{id}/restore -> 200
GET  .../variables/{id}/history -> 200 {"entries":[{"changeKind":"deleted"}]}
```

**Root cause**

`createVariable`, the create branch of `commitEnvironmentImport`, and `restoreVariable` never call `writeRevision`. The type union and the UI labels include `created` and `restored`, but no code writes those kinds.

**Impact**

The per-variable history is incomplete. Users cannot see when a key was first added or restored. The audit log is complete for these actions, so the two views disagree.

**Suggested fix (not applied)**

Write a `created` revision on create and import-create, and a `restored` revision on restore. Add a test that history contains those kinds.

### ENV-UI-01: Client sees an enabled History action that returns 404

**Severity:** Medium, confusing dead-end
**Area:** Variable table, client role
**Status:** Confirmed by live UI

**Evidence**

- As a client, open the row actions for a visible variable.
- Edit and Delete are disabled, but History is enabled.
- Clicking History opens the sheet with "That variable could not be found."

**Root cause**

`RowActions` in `apps/web/src/features/environments/variable-table.tsx` disables History only for restricted rows the viewer cannot reveal. It does not hide the action for clients, and `listVariableHistory` deliberately returns 404 for clients.

**Impact**

Clients are offered an action that always fails. It looks like a bug and gives a misleading error.

**Suggested fix (not applied)**

Hide the row actions menu for clients, or disable History for clients. Keep the server rule unchanged.

### ENV-AUD-02: Audit for a missing project returns 500 instead of 404

**Severity:** Medium, API consistency
**Area:** Audit route
**Status:** Confirmed by live HTTP

**Evidence**

```
GET /orgs/{org}/projects/00000000-0000-0000-0000-000000000000/environments/audit
-> 500 {"message":"Could not load the audit trail."}
```

A missing environment id on the same project correctly returns 404.

**Root cause**

`listEnvironmentAudit` calls `loadProjectAccess` and throws a plain `Error("Project not found.")` instead of an `APIError("NOT_FOUND")`. `authErrorStatus` maps a plain error to 500.

**Impact**

The API returns a server error for a normal not-found case, logs an unexpected failure and behaves differently from every other environment route.

**Suggested fix (not applied)**

Use `requireProjectAccess` or throw `APIError("NOT_FOUND", ...)`.

### ENV-SEC-02: Rate limits fail open when Redis is unavailable

**Severity:** Medium, security hardening
**Area:** Rate limiting for reveal, bulk reveal and export
**Status:** Code review

**Evidence**

`apps/api/src/lib/rate-limit.ts` catches every Redis error and returns `true` ("allowed"). The comment says this was designed for invitation email throttles. The same helper now protects secret reveals, bulk reveals and exports.

**Impact**

During a Redis outage, the bulk reveal and export throttles disappear. An authenticated account can exfiltrate more data than the intended limits allow. The audit log still records the actions, but after the fact.

**Suggested fix (not applied)**

Use a fail-closed or local fallback limiter for sensitive reads, or document the accepted risk explicitly.

### ENV-PERF-01: Export and bulk reveal have no total-size cap

**Severity:** Medium, performance and availability
**Area:** Export, bulk reveal, Copy all
**Status:** Code review

**Evidence**

An environment can hold 2,000 variables of up to 64 KB each. `exportEnvironment` and `revealEnvironment` read and decrypt every row and return the whole result in one JSON response. The browser then holds the content in memory for the clipboard.

**Impact**

A maximum-size environment can produce roughly 128 MB of plaintext in one response. That can freeze the tab, exhaust memory or hit a proxy limit. The import path has a 1 MB cap, but the export path does not.

**Suggested fix (not applied)**

Cap total export bytes, stream the response, or paginate. Show a clear error when the cap is exceeded.

### ENV-DATA-01: JSON import bypasses the 1,000-variable per-paste cap

**Severity:** Medium, consistency and abuse
**Area:** Dotenv parser
**Status:** Confirmed by live HTTP

**Evidence**

- A JSON object with 1,001 keys posted to the import preview returned:

```
status 200, rows 1001, create 1001, hasErrors false
```

- A dotenv paste of 1,001 lines correctly returns `too_many_variables`.

**Root cause**

`parseJsonObject` in `apps/api/src/services/environment/parse.ts` does not apply `ENV_MAX_VARIABLES`.

**Impact**

The documented per-paste limit is inconsistent between the two supported input formats. A JSON paste can create a much larger transaction than a dotenv paste.

**Suggested fix (not applied)**

Apply the same `ENV_MAX_VARIABLES` check in `parseJsonObject`.

### ENV-DATA-02: No retention or purge job for soft-deleted data and audit rows

**Severity:** Medium, data lifecycle
**Area:** Database lifecycle
**Status:** Code review

**Evidence**

- `project_environment` and `environment_variable` use soft deletes.
- The schema comment says "A purge job removes both after the retention window", but no purge job exists in the repository.
- `environment_audit_log` has no retention policy. It grows with every reveal and export.
- `environment_variable_revision` is capped at 25 per variable, which is good, but the audit table is unbounded.

**Impact**

Deleted secrets stay in the database indefinitely, and the audit table grows without limit. This is both a storage concern and a data-retention concern.

**Suggested fix (not applied)**

Add a documented retention policy and a scheduled purge job. Keep the audit retention decision explicit.

### ENV-SEC-03: `.env.example` ships a concrete master key

**Severity:** Medium, secret hygiene
**Area:** Deployment configuration
**Status:** Confirmed by file review

**Evidence**

`.env.example` contains:

```env
SECRETS_MASTER_KEYS={"1":"NIEwxsBsPoH2yv5qoKEk/Rwji3q+gAR4ctQcOSSZMlo="}
SECRETS_ACTIVE_MASTER_KEY_ID=1
```

**Impact**

If someone copies `.env.example` to `.env` for a production deployment, the application boots with a public, known key. That defeats the purpose of envelope encryption. The compose file requires the variable, but the example invites the unsafe copy.

**Suggested fix (not applied)**

Replace the value with a placeholder such as `{"1":"<base64 32-byte key>"}` and keep the `openssl rand -base64 32` instruction.

### Low-severity findings

| ID | Area | Finding | Evidence | Suggested fix |
|---|---|---|---|---|
| ENV-UX-04 | Copy | Toasts say "Copied 1 variables", "1 values were left out", "0 variables are kept" | Live UI | Pluralise counts |
| ENV-UX-05 | API copy | Client export of a hidden environment returns 404 status but the message "You do not have access to this environment." Other read paths say "could not be found" | Integration `TC-ENV-063` | Use the not-found message for clients |
| ENV-UX-06 | UX | Search text persists when switching environments, so a search from one environment can make another look empty | Code review, `environment-page.tsx` selection effect | Clear search on environment change |
| ENV-UI-02 | Accessibility | Chrome console reports 4 form fields without `id` or `name` | Live console | Add ids/names to the hidden selects and search input |
| ENV-OPS-01 | Operations | `bun run db:check-secrets` fails without `.env.dev` because the dev API uses key id `1` while the script falls back to the `dev` key. With `bun --env-file=../../.env.dev` it passes | Command output | Document the env file or load it in the script |
| ENV-UI-03 | UX | The empty state "Custom environment" button sets the dialog state, but the dialog is rendered only when an environment is selected, so the button does nothing. Staff normally get defaults recreated, so this is effectively unreachable | Code review | Render the create dialog in the empty state |
| ENV-HIST-02 | UX | Rename history entries say "Renamed" but do not show the old or new key name | Code review | Render `entry.key` |
| ENV-AUD-03 | Audit integrity | Audit IP is read from `x-forwarded-for` / `x-real-ip` without a trusted-proxy check | Code review, `shared.ts` | Trust only a configured proxy or use the socket address |
| ENV-PERF-02 | Performance | Import commit performs per-row encryption and queries; up to 1,000 variables in one transaction and one environment lock | Code review | Batch where safe, or cap the transaction size |
| ENV-RACE-01 | Limits | Environment and variable count caps are check-then-insert, so concurrent creates can exceed the cap by a few rows | Code review | Enforce with a constraint or advisory lock if the cap must be strict |

## Test inventory

### New integration suite

`apps/api/src/services/environment/environments.integration.test.ts` seeds its own organization, users, projects and memberships in `app_test`, runs every service through the tenant role so RLS applies, and removes everything it created.

| Suite | Tests | Focus |
|---|---|---|
| Defaults and visibility | 5 | default environments, idempotency, member versus client visibility, cross-project ids, non-members |
| Access ladder | 6 | restricted reveal, client opt-in, typed confirmation, client isolation, actor role cap, protection rules, management rules |
| Variable writes | 11 | validation, case-insensitive duplicates, stale versions, rename re-encryption, restricted writes, security delete/restore, reveal clock, pagination, search escaping, archived projects |
| Import | 11 | preview and commit, stale preview, parse errors, duplicates, restricted keys, replace-all confirmation, replace-all removal, member denial, JSON input, 1 MB cap |
| Export | 4 | dotenv, JSON and shell, restricted omission, bulk reveal omission, denied environments |
| Audit and history | 5 | action coverage, pagination, member and client denial, history kinds, 25-revision cap |
| Trash and lifecycle | 6 | variable delete/restore, name conflicts, double restore, environment delete/restore, slug conflicts, replacement slugs |
| Limits | 2 | 10 environments per project, 2,000 variables per environment |
| Security boundaries | 4 | plaintext at rest, ciphertext swap, cross-tenant reads, wrong environment id |

### New unit suites

- `apps/api/src/services/environment/parse.edge.test.ts`: variable count limit, key length, value size, CR-only lines, single-quote multiline, blank input, export prefix with a tab, JSON array/nested/invalid key/invalid JSON.
- `apps/api/src/services/environment/export.edge.test.ts`: carriage return, dollar sign and hash quoting, equals and slash, backslash followed by a quote, empty shell value, embedded single quote, newline in shell.

### Existing suites exercised

- `parse.test.ts`, `export.test.ts`, `access.test.ts`, `crypto.test.ts`, `keys.test.ts`, `validate-env.test.ts`.

## Live browser matrix

The live pass used a temporary QA workspace with one owner, one admin, one member and one client, then removed it.

| Role | Scenarios exercised | Result |
|---|---|---|
| Owner | Defaults, Add Variable sheet, create, reveal, copy, Escape hide, edit and rename without replacing the value, search, empty search, paste import with duplicate warning, replace-all with removals, access change to clients with typed confirmation, protected toggle, audit sheet, environment delete, deleted environments dialog, restore, mobile picker, `/` and `n` shortcuts | Pass, except the defects above |
| Admin | Production visibility, restricted reveal, environment settings, audit trail, absence of delete and protect controls, member menu differences | Pass |
| Member | Development and Staging visibility, Production hidden, restricted key locked, restricted row actions disabled, add-variable defect, delete and restore a normal variable, trash view, copy-all omission | Pass, except ENV-UX-02 |
| Client | Environments tab hidden when nothing is shared, tab visible when shared, restricted key absent, copy-all omission, history dead-end, direct URL empty state | Pass, except ENV-UI-01 |
| Anonymous | API request without a session | 401 as expected |

Additional browser checks:

- The Add Variable sheet now renders its form. The earlier empty-sheet bug is fixed.
- The mobile layout replaces the rail with an environment picker and the table scrolls horizontally.
- Escape hides a revealed value.
- The audit sheet renders action labels, actors, timestamps, key names, access changes, import counts and "Sensitive" badges.
- The delete environment dialog requires the exact name and offers Undo.
- The deleted environments dialog lists soft-deleted environments and restores them.
- The client sees "No environment has been shared with clients on this project" on a direct URL to a project with no shared environment.

## Live API and security checks

| Check | Result |
|---|---|
| Anonymous list request | 401 |
| List environments | 200, `cache-control: no-store`, `pragma: no-cache` |
| List variables | 200, `cache-control: no-store` |
| Reveal one value | 200, `cache-control: no-store` |
| Export | 200, `cache-control: no-store` |
| Import preview | 200 or 403, `cache-control: no-store` |
| Audit | 200 or 403, `cache-control: no-store` |
| Bulk reveal limit | 20 requests returned 200, the 21st returned 429 |
| Member read of an admin-only environment | 403 |
| Member delete in that environment | 200, defect ENV-SEC-01 |
| Member restore in that environment | 200, defect ENV-SEC-01 |
| Duplicate key | 409 with generic message, defect ENV-UX-01 |
| Stale version | 409 with generic message, defect ENV-UX-01 |
| Audit second page | 500, defect ENV-AUD-01 |
| Audit for a missing project | 500, defect ENV-AUD-02 |
| Missing environment | 404 with "That environment could not be found." |
| Plaintext scan of `value_ciphertext` | 0 matches for known secrets |
| Ciphertext swap between two rows | Decryption fails with "could not be decrypted" |
| Cross-tenant read | Not found |
| Audit table as `app_tenant` | `UPDATE 0`, `DELETE 0`, append-only confirmed |
| Cross-tenant audit and environment rows | 0 rows |
| Key check with `.env.dev` | 2 project keys unwrapped |

## Coverage gaps

These were not exercised in this pass and should be covered before or shortly after release:

- Import dialog file upload (`input type=file`) was not automated.
- The 30-second reveal auto-hide timer was not waited out; Escape and the visibility handlers were reviewed and Escape was tested live.
- The `visibilitychange` and bfcache auto-hide paths were not simulated.
- The variable table "Load more" with more than 100 rows was not exercised in the browser; the API cursor was exercised at the service level.
- The audit "Load more" with more than 25 entries was not reached in the browser, but the underlying second-page request was confirmed to return 500.
- The full `test:db` run across unrelated database suites was not executed; only the environment integration suite was run against `app_test`.
- Production boot with a real master key was not performed; key parsing, base64 validation and production validation are covered by unit tests.
- Key rotation, machine/CI tokens, realtime refresh and file download are intentionally deferred features and were not tested.

## Reproduction

Set up the isolated database once:

```bash
cd "/home/huzaifa/Work/HWS/ultra handoff/ultra-handoff/apps/api"
psql -h localhost -U app -d postgres -c "create database app_test owner app"
NODE_ENV=development \
DATABASE_URL='postgres://app:app@localhost:5432/app_test' \
DATABASE_APP_URL='postgres://app_tenant:tenant@localhost:5432/app_test' \
bun run db:setup
```

Run the environment integration suite:

```bash
cd "/home/huzaifa/Work/HWS/ultra handoff/ultra-handoff/apps/api"
TEST_DATABASE=1 NODE_ENV=development \
DATABASE_URL='postgres://app:app@localhost:5432/app_test' \
DATABASE_APP_URL='postgres://app_tenant:tenant@localhost:5432/app_test' \
bun test src/services/environment/environments.integration.test.ts
```

Expected result: 54 pass, 0 fail.

Run the new unit suites and the full non-DB suite:

```bash
cd "/home/huzaifa/Work/HWS/ultra handoff/ultra-handoff/apps/api"
bun test src/services/environment/parse.edge.test.ts \
  src/services/environment/export.edge.test.ts \
  src/services/environment/parse.test.ts \
  src/services/environment/export.test.ts \
  src/services/environment/access.test.ts \
  src/lib/secrets
bun test
```

Run the static and build checks:

```bash
cd "/home/huzaifa/Work/HWS/ultra handoff/ultra-handoff"
bun run check
bunx nx run-many -t typecheck -p api,web
bunx nx run api:build --skip-nx-cache
VITE_API_URL='http://localhost:3001' bunx nx run web:build --skip-nx-cache
```

## Post-QA feature additions

After the defect pass, the environments feature gained a cross-environment workflow:

- **Create in several environments** from the Add Variable sheet. The current environment stores the value; each selected target receives a distinct "Not set" placeholder.
- **Not set state** through `environment_variable.value_set` and the matching revision column. Reveal, copy and export skip a placeholder and report how many were skipped.
- **Set value** on a placeholder from the row menu or the value cell. The editor opens with the value field enabled.
- **Add missing keys** lists keys that exist in another readable environment and creates the selected placeholders. Restricted keys are inherited and skipped for members.
- **Compare environments** shows a metadata only matrix of Set, Not set, Missing and Restricted cells. No value is decrypted.
- A selected environment the viewer cannot write to is skipped with a reason and reported in the toast.

The integration suite now has 58 tests, including `TC-ENV-090` to `TC-ENV-093` for the cross-environment paths.

## Files added or changed

The QA pass added the test suites and this report. The remediation pass changed the environment services, routes, web feature and deployment examples listed in the remediation summary, and added `apps/api/src/queues/environment-retention.ts` for the retention sweep. The post-QA feature pass added `apps/api/src/services/environment/cross-environment.ts`, the missing-keys and compare dialogs, and migration `0048_simple_hitman.sql` for the `value_set` columns.

## Release recommendation

All findings are fixed, so the feature is ready for a final review and deployment. Before production:

1. Set `SECRETS_MASTER_KEYS` and `SECRETS_ACTIVE_MASTER_KEY_ID` to real values. `.env.example` now ships a placeholder, and `.env.example.dev` leaves the key empty so the deterministic development key is used locally.
2. Set `TRUST_PROXY=true` only when a reverse proxy in front of the API overwrites `x-forwarded-for`. Otherwise the audit trail stores no client address.
3. Run `db:check-secrets` against the production database after setting the keys. In development it now loads the repo root `.env.dev` on its own.
4. Let the daily retention worker run, or trigger one sweep manually, to apply the documented 30 day soft delete and 365 day audit windows.

The core security design held up: values are encrypted at rest, the AAD binding rejects swapped or renamed rows, tenant isolation is enforced, the audit table is append-only for the tenant role, and the reveal, copy, import and export paths behaved correctly for the roles that should use them.
