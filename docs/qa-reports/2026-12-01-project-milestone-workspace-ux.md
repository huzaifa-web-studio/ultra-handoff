# QA Report: Project and Milestone Workspace UX (`feature/project-uxui`)

**Date:** 1 December 2026
**Branch:** `feature/project-uxui`
**Commit tested:** `1ca5549 feat: rework project and milestone workspace UX`
**Environment:** local dev stack, `apps/web` on `localhost:3000`, `apps/api` on `localhost:3001`, Postgres dev database
**Browser:** Chrome 158 through the DevTools protocol, 1920x1080, 1440x900, 1280x800, 1024x768, 768x1024 and 390x844 touch emulation, light and dark themes
**Test user:** Room QA Owner (owner role) in QA Rooms 1795772794
**Test project:** Room QA Project 1795772794, 10 milestones, 3 members
**Code changes made:** none. Testing only. Test data was restored after the pass (test milestone deleted, statuses and lock reverted, project unpinned, theme back to light).

---

## 1. Verdict

**The milestone feature is functionally sound. The shell layout interaction is a release blocker.**

The board, the filters, drag and drop, the reason dialogs, the realtime update and the caching all behave correctly. The three reported issues are addressed: the toolbar no longer stretches to the board content, the milestone detail Overview tab works, and the drag return animation is gone.

One critical shell defect remains. The board's wide content raises the app shell inset's automatic minimum width, so the project tab bar and the right side of the toolbar are covered or clipped at every desktop width. At 1280 the Overview tab becomes unclickable. That is the actual cause of the user's "Overview tab does not work" report, not the milestone tab memory.

| Severity | Count | Defects |
|---|---:|---|
| Critical (release blocker) | 1 | QA-01: board view widens the shell inset, covers the tab bar and clips the toolbar |
| High | 1 | QA-02: tablet portrait 768 overflows in list and board |
| Medium | 3 | QA-03: React Aria focus warning from assignee avatars; QA-04: drag handle is a pointer-only control with an action label; QA-05: mobile toolbar height |
| Low | 4 | QA-06: empty board repeats "No milestones" eight times; QA-07: hidden status filter in board view; QA-08: render-blocking Google Fonts; QA-09: forced reflow on mount |
| Observations | 2 | QA-10: board switch latency in dev; QA-11: coverage gaps |

**Automated:** web 200 pass, 0 fail. API 602 pass, 199 skipped (no test database), 0 fail. Typecheck, Biome and the production web build all pass.

**Manual:** 32 scenarios, 28 pass, 4 fail.

---

## 2. Defects

### QA-01 (Critical): Board view widens the shell inset, covers the project tab bar and clips the toolbar

**Impact:** The project tab bar is partly or fully covered by the sidebar, the Overview tab becomes unclickable at 1280, and the right side of the milestone toolbar, including the view switch, is clipped at 1024, 1280, 1440 and 1920. A user who lands in board view can lose the control needed to switch back to the list.

**Steps to reproduce:**

1. Sign in as Room QA Owner and open `Room QA Project 1795772794`.
2. Open the Milestones tab with the Board view active.
3. Look at the project tab bar and the right side of the toolbar.
4. At 1280, click the Overview project tab.

**Observed:**

- `[data-slot="sidebar-inset"]` measures 1280 px wide at a 1280 viewport instead of 1024 px.
- The sidebar spacer moves to `left: -224`, the project tab bar sits at `left: 64` under the sidebar, and `elementFromPoint` at the centre of the Overview link returns the sidebar, so the click never reaches the link.
- The inset is 256 px wider than the available space at every desktop width, so the toolbar's right side is clipped:
  - 1024: inset 1024, available 768, toolbar 960.
  - 1280: inset 1280, available 1024, toolbar 1216.
  - 1440: inset 1440, available 1184, toolbar 1376.
  - 1920: inset 1920, available 1664, toolbar 1856.
- Reloading the page restores the layout until the board renders again.

**Evidence:**

- Live metric after the board renders at 1280: `sidebar-inset` 1280, sidebar `left: -224`, nav `left: 64`, toolbar 1216, board 1216, board `scrollWidth` 2388.
- Live fix: setting `min-width: 0` on `[data-slot="sidebar-inset"]` gives inset 1024 and nav 288, and the tab bar and view switch become visible and clickable.

**Root cause:**

The board's wide content raises the main inset's automatic minimum width. The inset is a flex item of the sidebar wrapper with `min-width: auto`, so it refuses to shrink below the board's min-content. The board scrolls internally, but the shell still overflows.

**Recommended fix:**

Add `min-w-0` to `SidebarInset` in `packages/ui/src/components/ui/sidebar.tsx`. Optionally add `contain: inline-size` to the board wrapper as a second guard. Re-run the 1024, 1280, 1440 and 1920 board checks.

**Note:** This is the actual cause of the user's "Overview tab does not work" report. The milestone detail tab memory fix is separate and verified (TC-08).

---

### QA-02 (High): Tablet portrait 768 overflows in both views

**Impact:** At 768x1024 the sidebar remains expanded because it is `md:block`, leaving 512 px. The toolbar's minimum content width is 556 px, so the list clips its right side by about 108 px, and the board clips 256 px.

**Steps to reproduce:**

1. Set the viewport to 768x1024.
2. Open the Milestones tab in list view, then board view.

**Observed:**

- List: inset 620, toolbar 556, available 512.
- Board: inset 768, available 512.
- The right-side controls and the right edge of the board are not reachable.

**Recommended fix:**

Collapse the sidebar below `lg` (1024), or move the secondary filters into a Filters sheet below `lg`, and apply the QA-01 inset fix. Verify at 768 and 820.

---

### QA-03 (Medium): React Aria focus warning from assignee avatars

**Impact:** The console warns that a `Focusable` child is not focusable. The hover card and profile link still work, but the trigger's focus wiring is not what React Aria expects, so keyboard behaviour should be verified on every avatar.

**Observed:**

- Warning repeated 9 times: `<Focusable> child must be focusable. Please ensure the tabIndex prop is passed through.`
- Stack: `member-hover-card.tsx` (MemberProfileTrigger) -> `milestone-assignee-stack.tsx` -> `board-card.tsx` / `milestone-list-item.tsx`.
- The trigger wraps a TanStack `Link`. The rendered anchor is focusable, but React Aria cannot see `tabIndex` through the custom component.

**Recommended fix:**

Pass `tabIndex` through the Link or use the trigger's render prop, then verify keyboard focus on every avatar in the list and the board.

---

### QA-04 (Medium): Drag handle is a pointer-only control with an action label

**Impact:** The board drag handle is a `<button tabIndex={-1} aria-label="Drag <title>">` with pointer listeners only. It is skipped in tab order, which is correct, but it remains in the accessibility tree with an action label a keyboard user cannot perform.

**Observed:**

- The move menu is a working alternative and was verified by keyboard: focus the move button, Enter, ArrowDown, Enter, and the status changes.
- The drag handle itself has no keyboard action.

**Recommended fix:**

Mark the handle `aria-hidden="true"` since the move menu is the accessible path, or implement keyboard dragging. Document the menu as the keyboard and touch alternative.

---

### QA-05 (Medium): Mobile toolbar consumes too much vertical space

**Impact:** At 390x844 the toolbar stacks search, view switch, assignee, Assigned to me, due date and lock state into about 260 px, leaving roughly 500 px for the board. Only one column and part of the next are visible.

**Recommended fix:**

Collapse the secondary filters into a Filters sheet below `sm`, keeping search and the view switch visible.

---

### QA-06 (Low): Empty board repeats "No milestones" eight times

**Impact:** A project with zero milestones shows eight identical "No milestones" columns. The New milestone plus is available, but the list view's "Create the first milestone" call to action is not shown on the board.

**Recommended fix:**

Render one board-level empty state with a create action when the filtered total is zero.

---

### QA-07 (Low): Hidden status filter remains active in board view

**Impact:** If the list status filter is not "Active", switching to board hides the status select but the "Clear filters" control stays visible. The board ignores the status filter by design, so the toolbar implies a filter that is not applied.

**Recommended fix:**

Show the active status as a removable chip in board view, or reset the status to Active when entering board view.

---

### QA-08 (Low): Render-blocking Google Fonts

**Impact:** The performance trace reports a render-blocking request to `fonts.googleapis.com` caused by the CSS `@import` in `global.css`. Locally it was 16 ms; on a cold or slow network it can delay first contentful paint.

**Recommended fix:**

Self-host the two fonts or add `preconnect` and `preload` links in the HTML head and avoid the CSS `@import` in production.

---

### QA-09 (Low): Forced reflow on mount

**Impact:** The trace reports 27 ms of forced reflow from `edgePadding` and `viewportWidth` (floating UI and editor measurement) when the milestone detail mounts. No estimated savings, but it is avoidable layout work.

**Recommended fix:**

Defer the editor measurement until the pane is visible, or reuse measured rects.

---

### QA-10 (Observation): Board switch latency in dev

**Measured API:**

- Board: 17-20 ms, 7.5 KB.
- List: 14-17 ms, 5.9 KB.
- Board with `mine=true`: 17-18 ms, 4.3 KB.
- SQL: `EXPLAIN ANALYZE` 0.5 ms, 15 shared buffers, window run condition applied.

**Measured client:**

View switches in the dev build varied from about 0.4 s to 2.5 s across runs. The server is not the bottleneck. The variance is likely dev-mode React and the shell reflow from QA-01. Re-measure on a production build before treating it as a regression, and memoize board cards if the production number is high.

---

### QA-11 (Observation): Coverage gaps

- Client-role browser session (no credentials available). Server permissions and existing tests cover the read-only path.
- A column with more than 50 cards, so the "View all N" cap was not exercised in the browser. The API returns `hasMore`, and the SQL was verified with the window query.
- Concurrent drags and network-failure rollback in the browser. The optimistic reducer and rollback are unit tested.
- Infinite list "Load more" (the project has fewer than 25 active rows).
- Cross-browser testing (Chrome only).

---

## 3. Automated tests

| Command | Result |
|---|---|
| `bun test` (apps/web) | 200 pass, 0 fail, 24 files |
| `bun test` (apps/api) | 602 pass, 199 skipped, 0 fail, 69 files |
| `bunx tsc --noEmit` (web) | Pass |
| `bunx tsc --noEmit` (api) | Pass |
| `bun run check` | 813 files, clean |
| `VITE_API_URL=http://localhost:3001 bunx nx run web:build` | Pass |

The 199 skipped API tests are the database integration suites. They require `TEST_DATABASE=1` and a database URL containing `/app_test`. No test database was available, so they were skipped rather than failed.

**New and relevant tests:**

- `apps/web/src/features/milestones/board/board-cache.test.ts`: move, upsert, remove, counts, capped columns, no-op cases.
- `apps/web/src/features/milestones/milestone-filter-memory.test.ts`: round trip, search not stored, project isolation, malformed storage, invalid values.
- `apps/web/src/features/milestones/selection-memory.test.ts`: explicit Overview beats the remembered tab (regression for the reported tab issue).
- `apps/web/src/features/milestones/tabs.test.ts`: Overview is a valid URL value and is written explicitly.
- `apps/api/src/routes/milestones/events.test.ts`: parser clamps for assignee, mine, due, locked, status, sort, paging and board limit.

---

## 4. Manual browser test cases

| ID | Scenario | Result |
|---|---|---|
| TC-01 | Project page opens with no identity block above the tabs | Pass |
| TC-02 | Overview identity card shows logo, name, slug, status, role, description and members | Pass |
| TC-03 | Details card no longer repeats status and role | Pass |
| TC-04 | Tab bar pin toggles and persists (DB pin row created and removed) | Pass |
| TC-05 | Tab bar plus opens the create milestone dialog | Pass |
| TC-06 | Create from the plus navigates to Milestones and opens the new detail | Pass |
| TC-07 | Delete milestone confirmation removes the row and closes the detail | Pass |
| TC-08 | Milestone detail Comments then Overview switches back (regression) | Pass |
| TC-09 | Status filter and counts (Active 9, All 11, Done 1) | Pass |
| TC-10 | Assignee multi select filters to the member's 4 milestones | Pass |
| TC-11 | Assigned to me filters to the owner's 5 milestones | Pass |
| TC-12 | Due date Overdue returns 2, Due today returns 1, No due date returns 2 | Pass |
| TC-13 | Lock filter returns the empty state when no milestone is locked | Pass |
| TC-14 | Search in board view filters to one card | Pass |
| TC-15 | Clear filters resets status, assignee, mine, due and lock | Pass |
| TC-16 | List row status change persists | Pass |
| TC-17 | Drag between board columns persists the status (DB verified) | Pass |
| TC-18 | Drop on Blocked opens the required reason dialog, disabled until a reason is typed, note saved | Pass |
| TC-19 | Drop on Cancelled accepts an optional reason, note saved | Pass |
| TC-20 | Move menu works by keyboard (focus, Enter, ArrowDown, Enter) | Pass |
| TC-21 | Locked milestone still changes status by drag and keeps its lock | Pass |
| TC-22 | Realtime: a status change in one tab moves the card in a second tab without refresh | Pass |
| TC-23 | Toolbar and board stay within the page width at 1280 | Fail (QA-01) |
| TC-24 | Board at 1920, 1440 and 1024 stays within the available width | Fail (QA-01) |
| TC-25 | Tablet portrait 768 layout | Fail (QA-02) |
| TC-26 | Mobile 390 board, list, toolbar and scrolling | Pass |
| TC-27 | Mobile detail opens as a full-screen sheet | Pass |
| TC-28 | Mobile Overview identity card | Pass |
| TC-29 | Dark mode across Overview, list and board | Pass |
| TC-30 | Archived project banner, disabled pin, hidden plus, read-only milestones | Pass |
| TC-31 | Empty active project board shows eight columns and the plus | Pass |
| TC-32 | No console errors; one repeated React Aria warning | Pass with warning (QA-03) |

---

## 5. Screen-size matrix

| Width | List view | Board view | Notes |
|---|---|---|---|
| 1920 | Pass | Fail | Inset 1920 vs available 1664, 256 px clipped |
| 1440 | Pass | Fail | Inset 1440 vs available 1184, 256 px clipped |
| 1280 | Pass | Fail | Inset 1280 vs 1024, tab bar covered, Overview unclickable |
| 1024 | Pass | Fail | Inset 1024 vs 768, toolbar right side clipped |
| 768 | Fail | Fail | Sidebar expanded, list overflow 108 px, board overflow 256 px |
| 390 | Pass | Pass | No page overflow, board scrolls internally |

---

## 6. Performance results

| Metric | Result |
|---|---|
| Board API | 17-20 ms, 7.5 KB, 200 |
| List API | 14-17 ms, 5.9 KB, 200 |
| Board with `mine=true` | 17-18 ms, 4.3 KB, 200 |
| Board SQL | 0.5 ms, 15 buffers, window run condition applied |
| Board payload | 11 cards, 8 columns, no N+1 (assignees, names and change requests batched) |
| FCP (dev, localhost) | 120 ms |
| DOMContentLoaded / load | 77 ms / 109 ms |
| CLS | 0.00 |
| Forced reflow | 27 ms on detail mount |
| Render-blocking | App CSS and Google Fonts CSS (dev cache disabled) |

The server is fast and the board payload is small. The client-side board switch cost is the area to profile on a production build, together with the shell reflow from QA-01.

---

## 7. UX and accessibility notes

- The identity card works in light and dark mode and at 390, 768 and 1280.
- The tab bar icons are clear, and the pin and plus have tooltips and accessible names.
- Filters are consistent between list and board, with the status filter correctly omitted from the board.
- The board cards show the status accent, due date with overdue colour, estimate, lock, open change requests and assignees.
- The move menu is a working keyboard and touch alternative to dragging.
- The drag handle's label is misleading for keyboard users (QA-04).
- The assignee avatars produce a React Aria focus warning (QA-03).
- The mobile toolbar is tall (QA-05).
- The empty board is repetitive (QA-06).
- The hidden status filter in board view is slightly confusing (QA-07).

---

## 8. Recommendation

1. Fix **QA-01** before release. Add `min-w-0` to `SidebarInset` and re-run the 1280, 1024, 1440 and 1920 board checks. This also resolves the user's Overview tab report.
2. Fix **QA-02** for tablet portrait, either by collapsing the sidebar below `lg` or by moving the secondary filters into a sheet.
3. Address **QA-03** and **QA-04** in the accessibility pass.
4. Consider **QA-05** to **QA-08** as polish.
5. Re-measure the board switch on a production build before deciding whether memoization is needed.

The milestone feature itself (filters, board, drag and drop, reason dialogs, realtime, caching) is functionally sound and well covered by automated tests. The release blocker is the shell layout interaction, not the milestone logic.
