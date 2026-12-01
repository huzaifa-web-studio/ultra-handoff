# QA Retest: Project and Milestone Workspace UX (`feature/project-uxui`)

**Date:** 1 December 2026
**Branch:** `feature/project-uxui`
**Fix commit:** `490391c fix: resolve workspace layout, filters and accessibility findings`
**Previous report:** `docs/qa-reports/2026-12-01-project-milestone-workspace-ux.md`
**Environment:** local dev stack, `apps/web` on `localhost:3000`, `apps/api` on `localhost:3001`, Postgres dev database
**Browser:** Chrome 158 through the DevTools protocol
**Viewports tested:** 1920x1080, 1440x900, 1280x800, 1024x768, 1000x800, 900x900, 820x1180, 768x1024, 700x900, 640x900, 390x844 touch emulation
**Themes:** light and dark
**Test user:** Room QA Owner (owner role) in QA Rooms 1795772794
**Test project:** Room QA Project 1795772794, 10 milestones, All 10, Active 8, Done 1
**Code changes made:** product code only, no test data created. All temporary browser state was reverted (statuses, theme, filters). No project is pinned.

---

## 1. Verdict

**All ten defects from the original report are resolved. No new defects were found.**

The critical shell defect is gone: the board no longer widens the app shell, the project tab bar is never covered, the Overview tab is clickable at every desktop width, and the toolbar keeps its full width. Tablet portrait now uses an off-canvas sidebar, so 768 no longer clips. The console is clean, the drag handle is out of the accessibility tree, the mobile toolbar is 108 px instead of about 260 px, and the empty board is a single state with a create action.

| Area | Result |
|---|---|
| Previously reported defects | 10 of 10 fixed |
| New defects found | 0 |
| Automated tests (web) | 200 pass, 0 fail |
| Automated tests (API) | 602 pass, 199 skipped, 0 fail |
| Typecheck (web + API) | Pass |
| Biome | 813 files, clean |
| Production web build | Pass |
| Manual regression scenarios | 19 pass, 0 fail, 3 not re-run (unchanged paths) |
| Layout matrix | 11 of 11 widths pass |
| Console | 0 warnings, 0 errors |
| Production board switch | 2 to 35 ms |
| Production list switch | 22 to 57 ms |
| CLS | 0.00 |
| Release recommendation | **Ready to ship.** |

---

## 2. Fixes and verification

### QA-01 (Critical): board view widened the shell inset

**Fix**

`SidebarInset` in `packages/ui/src/components/ui/sidebar.tsx` now carries `min-w-0`. A flex item defaults to `min-width: auto`, so the inset refused to shrink below the board's min-content width. The layout classes that depend on the sidebar peer state were moved from `md:` to `lg:` to match the new sidebar breakpoint.

**Verification**

The inset is now exactly the viewport minus the sidebar, and the toolbar fits inside the inset at every width:

| Viewport | Sidebar | Inset | Toolbar | Toolbar right | Page overflow |
|---:|---:|---:|---:|---:|---|
| 1920 | 256 | 1664 | 1600 | 1888 | No |
| 1440 | 256 | 1184 | 1120 | 1408 | No |
| 1280 | 256 | 1024 | 960 | 1248 | No |
| 1024 | 256 | 768 | 704 | 992 | No |
| 768 | sheet | 768 | 704 | 736 | No |
| 390 | sheet | 390 | 326 | 358 | No |

At 1280 the project tab bar sits at `left: 288`, and `elementFromPoint` at the centre of the Overview tab returns the tab link. Clicking it navigated to the project Overview route and rendered the identity card with the project name.

### QA-02 (High): tablet portrait 768 overflowed

**Fix**

The sidebar now collapses into the off-canvas sheet below `lg` (1024) instead of `md` (768). `MOBILE_BREAKPOINT` in `packages/ui/src/hooks/use-mobile.ts` is 1024, and `sidebar.tsx` uses `lg:block` and `lg:flex` so the CSS and the JavaScript agree. The toolbar also moves its secondary filters into a sheet below `sm` (640).

**Verification**

| Viewport | Sidebar visible | Inset | Toolbar | Page overflow |
|---:|---|---:|---:|---|
| 640 | No | 640 | 576 | No |
| 700 | No | 700 | 636 | No |
| 768 | No | 768 | 704 | No |
| 820 | No | 820 | 756 | No |
| 900 | No | 900 | 836 | No |
| 1000 | No | 1000 | 936 | No |
| 1024 | Yes | 768 | 704 | No |

At 768 the list and the board both stay inside 704 px. The sidebar trigger in the header opens the sheet.

### QA-03 (Medium): React Aria focus warning from assignee avatars

**Fix**

The root cause was invalid nesting, not a missing `tabIndex`. The list row and the board card render the assignee stack inside their selection button, and the stack rendered a profile link, so a link lived inside a button. `MilestoneAssigneeStack` now takes `interactive` (default `true`). The list row and the board card pass `interactive={false}`, which renders plain `UserAvatar`s. The detail pane keeps the interactive avatars and profile previews.

**Verification**

- Reloaded the milestone list with 8 rows: zero console warnings and zero errors.
- The board with 10 cards: zero console warnings and zero errors.
- No `Focusable` warning appears in either view.

### QA-04 (Medium): drag handle was a pointer-only control with an action label

**Fix**

The drag handle is now a `<span aria-hidden="true">` instead of a focusable `<button>`. It keeps the pointer listeners and `touch-action: none`, but it is no longer in the accessibility tree and is not focusable. The Move menu remains the keyboard and touch alternative.

**Verification**

- 10 drag handles rendered, 0 with `tabIndex >= 0`.
- The accessibility snapshot contains no "Drag" label.
- 10 "Move" buttons are present.
- Keyboard: focus a Move button, press Enter, the menu opens with the current status disabled and focus on the next status; Escape closes.

### QA-05 (Medium): mobile toolbar consumed too much vertical space

**Fix**

Below `sm` the toolbar keeps search, the view switch and the status filter inline, and moves assignee, Assigned to me, due date, lock state, sort and direction into a Filters sheet. The trigger shows a count of the active secondary filters.

**Verification**

- 390x844: toolbar height is 108 px, down from about 260 px.
- The Filters sheet opens at 292 px wide and contains assignee, Assigned to me, due date, lock state, sort and the direction toggle in list view.
- Selecting "Room QA member" inside the sheet filtered 8 rows to 3, the trigger showed `Filters` with a count of 1, and Clear filters restored 8 rows.
- No page horizontal overflow at 390.

### QA-06 (Low): empty board repeated "No milestones" eight times

**Fix**

When the filtered board total is zero, the board renders one empty state instead of eight empty columns. It offers Create the first milestone when no filters are active, and Clear filters when a filter is narrowing the board.

**Verification**

On `Room QA Retest Empty 1795772794` the board rendered 0 columns, 0 "No milestones" paragraphs, one empty state, and a "Create the first milestone" button. The create action opens the shared create dialog.

### QA-07 (Low): hidden status filter stayed active in board view

**Fix**

The toolbar and the board empty state now judge active filters without the status when the board is shown, because the board is the status axis and ignores the list status filter. The chosen status is preserved for the list.

**Verification**

- List view with status Done: "Clear filters" is visible.
- Switch to board: "Clear filters" disappears when status is the only filter.
- Switch back to list: the status is still Done and "Clear filters" returns.

### QA-08 (Low): render-blocking Google Fonts

**Fix**

The `@import url("https://fonts.googleapis.com/...")` was removed from `packages/ui/src/styles/global.css`. The font stylesheet is now declared in the root route head with `display=swap`, and two `preconnect` hints are emitted in the document shell.

**Verification**

- `global.css` contains no `fonts.googleapis.com` reference.
- The document head contains the font stylesheet and both preconnects.
- Computed body font is Outfit and heading font is Oxanium.
- CLS remained 0.00 in the production trace.

### QA-09 (Low): forced reflow on mount

**Finding**

The 27 ms figure in the original report came from the TanStack devtools panel (`edgePadding` and `viewportWidth` in `@tanstack/devtools`), which is excluded from production builds. A production trace still reports a 13 ms reflow with **estimated savings: none**, inside the minified React/overlay commit path, not in milestone code. The editor caret and mention measurement only runs on selection, not on mount.

**Verification**

- Production trace: 13 ms total reflow, estimated savings none.
- No application-level `getBoundingClientRect` or layout read runs on detail mount.
- CLS 0.00.

**Resolution**

No product change was warranted. The dev-only contributor is gone from production and the remaining library layout read has no measurable saving. This is recorded as a covered observation rather than an open defect.

### QA-10 (Observation): board switch latency in dev

**Verification on a production build**

| Run | Board switch | List switch |
|---:|---:|---:|
| 1 | 2 ms | 22 ms |
| 2 | 32 ms | 43 ms |
| 3 | 26 ms | 44 ms |
| 4 | 25 ms | 47 ms |
| 5 | 35 ms | 57 ms |

The dev build was slow because of dev-mode React and the shell reflow that QA-01 caused. On the production build the switch is immediate and no memoization is needed.

### QA-11 (Observation): coverage gaps

- Client-role browser session: still not exercised, no credentials. Server permissions and the existing API tests cover the read-only path.
- A column with more than 50 cards: still not seeded. The API contract (`hasMore`, per-column limit and the "View all N" action) is unchanged and unit tested.
- Cross-browser testing: Chrome only.
- Concurrent drags and network-failure rollback: covered by unit tests, not re-run in the browser.

These are scope notes, not defects.

---

## 3. Regression tests re-run

| ID | Scenario | Result |
|---|---|---|
| RC-01 | Project Overview tab clickable at 1280 from board view | Pass |
| RC-02 | Overview identity card renders the project name | Pass |
| RC-03 | Pointer drag moves a card between columns and persists in the DB | Pass |
| RC-04 | Move menu changes status back and persists in the DB | Pass |
| RC-05 | Reason dialog opens on a status that needs a note and Cancel leaves the status unchanged | Pass |
| RC-06 | Filters: status, assignee, mine, due, lock, clear | Pass |
| RC-07 | Mobile Filters sheet: assignee selection and clear | Pass |
| RC-08 | Mobile list detail opens as a full-width sheet (389 of 390) | Pass |
| RC-09 | Mobile board scrolls inside the viewport | Pass |
| RC-10 | Empty board single state and create action | Pass |
| RC-11 | Archived project: banner, Restore, hidden create, disabled Pin to sidebar | Pass |
| RC-12 | Dark mode across toolbar, columns and cards | Pass |
| RC-13 | Console clean in list and board | Pass |
| RC-14 | Keyboard Move menu | Pass |
| RC-15 | Drag handle absent from the accessibility tree | Pass |
| RC-16 | No page horizontal overflow at 1920, 1440, 1280, 1024, 1000, 900, 820, 768, 700, 640, 390 | Pass |
| RC-17 | Polling and realtime status changes still update the card | Not re-run (unchanged code path) |
| RC-18 | Pin and New milestone tab actions | Not re-run (unchanged code path) |
| RC-19 | Milestone detail Comments then Overview tab memory | Not re-run (unchanged code path) |
| RC-20 | Tablets 640 to 1000 use the off-canvas sidebar and keep the toolbar inline | Pass |
| RC-21 | Production board and list switch under 60 ms | Pass |
| RC-22 | Font stylesheet and preconnects present, no CSS import | Pass |

---

## 4. Automated checks

| Command | Result |
|---|---|
| `bun test` (apps/web) | 200 pass, 0 fail, 24 files, 404 assertions |
| `bun test` (apps/api) | 602 pass, 199 skipped, 0 fail, 69 files, 1347 assertions |
| `bunx tsc --noEmit` (web) | Pass |
| `bunx tsc --noEmit` (api) | Pass |
| `bun run check` | 813 files, clean |
| `VITE_API_URL=http://localhost:3001 bunx nx run web:build --skip-nx-cache` | Pass |

The 199 skipped API tests are the database integration suites that require `TEST_DATABASE=1` and a `/app_test` database.

---

## 5. Files changed

| File | Change |
|---|---|
| `packages/ui/src/components/ui/sidebar.tsx` | `min-w-0` on the inset, `lg:` layout classes, explanatory comment |
| `packages/ui/src/hooks/use-mobile.ts` | off-canvas breakpoint moved to 1024 |
| `packages/ui/src/styles/global.css` | removed the Google Fonts `@import` |
| `apps/web/src/routes/__root.tsx` | font stylesheet plus preconnect hints |
| `apps/web/src/features/milestones/milestone-toolbar.tsx` | mobile Filters sheet, board-aware filter state |
| `apps/web/src/features/milestones/milestone-page.tsx` | single board empty state with create and clear actions |
| `apps/web/src/features/milestones/milestone-assignee-stack.tsx` | `interactive` prop for avatars inside buttons |
| `apps/web/src/features/milestones/milestone-list-item.tsx` | non-interactive assignees inside the row button |
| `apps/web/src/features/milestones/board/board-card.tsx` | non-interactive assignees, hidden drag handle |

---

## 6. Environment notes

- Docker Compose watch synced the changed `packages/ui` files into the container, but Vite did not invalidate the module graph for that package until the `web` service was restarted once. After the restart, the new sidebar classes were served. This is a local dev tooling detail, not a product issue.
- The production server used for the timing and trace runs was started from `apps/web/.output/server/index.mjs` on port 3000 with the same API and S3 origins as the dev stack, then stopped.
- Test data was restored: `QA Development later` is back to `in_development`, `QA Testing soon` is still `in_testing`, the Cancelled reason dialog was dismissed without a change, the theme is light, no project is pinned, and the toolbar filters are cleared.

---

## 7. Recommendation

Ship it. The shell layout, tablet layout, mobile toolbar, empty board, filter state, accessibility labelling and font loading are all corrected, the automated suite is green, and the production interaction timings are well inside budget. The only remaining items are the documented coverage gaps in QA-11 (client-role browser session, a column over 50 cards, cross-browser), which do not represent known defects.
