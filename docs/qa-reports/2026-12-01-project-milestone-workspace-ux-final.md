# QA Verification: Milestone List Cards, Status Tints and Project Overview

**Date:** 1 December 2026
**Branch:** `feature/project-uxui`
**Scope:** commits `382d4b4`, `69a9fa6`, `fa9b98b`, `ad951db`, `bee5c09`, `49f564b`, `3dbcfd5`, plus the fixes in `9303150`
**Fix commit:** `9303150 fix: raise tint contrast, badge target size and title clearance`
**Previous report:** `docs/qa-reports/2026-12-01-project-milestone-workspace-ux-retest.md`
**Environment:** local dev stack, `apps/web` on `localhost:3000`, `apps/api` on `localhost:3001`, Postgres dev database
**Browser:** Chrome through the DevTools protocol
**Viewports:** 1920x1080, 1440x900, 1280x800, 1024x768, 768x1024, 390x844 touch emulation, 320x640 reflow
**Themes:** light and dark
**Test user:** Room QA Owner (owner role) in QA Rooms 1795772794
**Test project:** Room QA Project 1795772794, 10 milestones, All 10, Active 8, Done 1, Cancelled 1
**Empty project:** Room QA Retest Empty 1795772794
**Data restored:** milestone statuses, filters (Active, due date, ascending, all else any), list view, light theme, no selection, no pinned project

---

## 1. Verdict

**All three findings are fixed and re-verified. No defects remain.**

The audit found one light-mode contrast regression from the new tint, one undersized status control and one latent title clearance issue. The fixes are one class each, and every fix was re-measured in the browser in both themes and at desktop and mobile widths.

| Area | Result |
|---|---|
| New defects found | 3 (all fixed in `9303150`) |
| Outstanding defects | 0 |
| Automated tests (web) | 226 pass, 0 fail (+26 new) |
| Automated tests (API) | 602 pass, 199 skipped, 0 fail |
| Typecheck (web + API) | Pass |
| Biome | 817 files, clean |
| Production web build | Pass |
| Manual scenarios | 30 of 30 pass |
| Layout matrix | 7 of 7 widths pass, no horizontal overflow from 320 to 1920 |
| Console | 0 warnings, 0 errors in list, board and overview |
| Release recommendation | **Ready to ship.** |

`Me` is still only a label change. The stored filter after a fresh load is `mine: false` and the button renders `aria-pressed="false"`.

---

## 2. Code review

| File | Change | Review |
|---|---|---|
| `features/milestones/milestone-list-item.tsx` | Card border, padding, `gap-2`, tinted background, mobile title padding `pr-16`, desktop `pr-40` | Sound. The tint is applied only when the row is not selected, so the gold selection state stays unambiguous. The reserved `pr-40` clears the widest badge by 16 px. |
| `features/milestones/milestone-list-panel.tsx` | `gap-2 p-3` card list, sticky header per status, `bg-app-panel-subtle` panel, API group counts | Sound. Headers are opaque, so rows scrolling underneath do not bleed through. |
| `features/milestones/milestone-groups.ts` (new) | Pure grouping and count-label helper, used by the panel | Sound. Removes the inline grouping from the component and makes the arithmetic testable. Returns canonical board order and drops empty groups. |
| `features/milestones/milestone-status-style.ts` | `MILESTONE_STATUS_SURFACE_CLASSES` at 8% of the status ink | Sound and token-driven. The 8% value is the contrast floor approved by this audit; the module documents why it is not 10%. |
| `features/milestones/milestone-status-select.tsx` | Status word hidden below `sm`, `min-h-6 min-w-6` on the badge trigger | Sound. Accessible name unchanged (`Status: In development. Change status`), and the trigger now meets the 24 px target minimum at every width. |
| `features/milestones/board/board-column.tsx` | Column and header background from the same surface map | Sound. Header tint layers over the column tint, so it reads stronger by design (measured below). |
| `features/milestones/board/board-view.tsx` | Removed CSS scroll snap, gentle dnd-kit auto-scroll | Sound. No snap classes remain, horizontal scrolling holds its position, and the pointer drag path is otherwise unchanged. |
| `features/milestones/cache.ts` | `STATUS_TO_COUNT_KEY` exported as `MILESTONE_STATUS_COUNT_KEYS` | Sound. Rename only, existing cache tests pass. |
| `features/overview/bento.tsx`, `spans.ts` | `rows="content"` row mode, no project row spans | Sound. Dashboard keeps the fixed rhythm; project cards size to content and stretch within a row. |
| `features/overview/project-overview/*` | `max-h-64` list bodies, `gap-3` stack, no `self-start` opt-out, skeleton matches | Sound. Empty-project skeleton and real cards use the same cap. |
| `features/projects/project-tabs.tsx` | Create milestone button `ghost` to `default` | Sound. Verified as the primary token in both themes. |
| `features/projects/project-workspace.tsx`, `routes/_app.tsx` | Project routes opt out of shell padding, workspace owns the gutter, error state restores `p-8` | Sound. The `/org/projects/<slug>` pattern matches every workspace route in `routes/_app/`, and neither `/org/projects` nor its index matches. Non-project pages keep `p-8`. |

---

## 3. Tests written and run

### 3.1 New automated tests (26)

| File | Tests | What is pinned |
|---|---|---|
| `apps/web/src/features/milestones/milestone-groups.test.ts` | 10 | Canonical group order, empty groups dropped, API order kept inside a group, every row lands in exactly one group, input not mutated, empty page, and the header label (`8`, `3 of 8`, `10 of 8`, `0`). |
| `apps/web/src/features/milestones/milestone-status-style.test.ts` | 10 | Every status present in every map, the surface tint is the ink at `/8` and not the badge pastel, tints unique, badge keeps the pastel token, icons pairwise distinct, filter map complete, aggregates do not borrow a status icon, aggregate text colour neutral, and both light and dark declare every ink and pastel token plus the Tailwind theme mapping. |
| `apps/web/src/features/overview/spans.test.ts` | 6 | No project row spans, every project and dashboard `xl` row sums to 12, `md` rows fill 2 or take a full width, no card exceeds the grid, and dashboard side cards match the tall card's row span. |

The `/8` assertion is deliberate. It pins the value the contrast audit approved, so a later "make the tint stronger" cannot silently push the overdue text back under 4.5:1. The stylesheet part of the same file exists because a missing or renamed `--color-milestone-*` token would make the class render no colour at all, silently.

### 3.2 Commands

| Command | Result |
|---|---|
| `bun test` (apps/web) | 226 pass, 0 fail, 27 files, 556 assertions |
| `bun test` (apps/api) | 602 pass, 199 skipped, 0 fail, 69 files, 1347 assertions |
| `bunx tsc --noEmit -p apps/web/tsconfig.json` | Pass |
| `bunx tsc --noEmit -p apps/api/tsconfig.json` | Pass |
| `bun run check` | 817 files, clean |
| `VITE_API_URL=http://localhost:3001 bunx nx run web:build --skip-nx-cache` | Pass |

The 199 skipped API tests are the database integration suites that require `TEST_DATABASE=1` and an `/app_test` database.

### 3.3 Manual scenarios

| ID | Scenario | Result |
|---|---|---|
| TC-01 | List rows are bordered cards with an 8 px gap, not divider rows | Pass |
| TC-02 | Eight statuses produce eight distinct card tints (light) | Pass |
| TC-03 | Same tints still distinguishable in dark mode | Pass |
| TC-04 | Group header stays pinned while rows scroll (1280 and 390) | Pass |
| TC-05 | Group order follows the board order | Pass |
| TC-06 | Group counts match the API totals | Pass |
| TC-07 | Selecting a card shows the gold border and selected fill, and `aria-current` | Pass |
| TC-08 | Keyboard focus ring on the card, Enter selects, detail opens with the remembered tab | Pass |
| TC-09 | Status change moves the card to its new group, updates the tint, and survives a reload | Pass |
| TC-10 | Status menu is keyboard operable, current status is selected, Escape writes nothing | Pass |
| TC-11 | `Me` is the only label, defaults to off, filters 8 to 5, restores to 8, stored flag matches | Pass |
| TC-12 | Status filter Done shows one group and one card, Clear filters restores Active 8 | Pass |
| TC-13 | Sort direction reverses rows inside each group, group order unchanged | Pass |
| TC-14 | Search with no match shows the filtered empty state and the Clear filters hint | Pass |
| TC-15 | Empty project list shows `No milestones yet` and a primary create action | Pass |
| TC-16 | 390: icon-only status badge, no title overlap, 8 rows, no overflow | Pass |
| TC-17 | 768: off-canvas sidebar, list 704 wide, no overflow | Pass |
| TC-18 | 320: reflow with no horizontal page overflow | Pass |
| TC-19 | Board: eight tinted columns, stronger headers, counts correct | Pass |
| TC-20 | Board move menu: keyboard opens, current status disabled, Escape closes | Pass |
| TC-21 | Board scroll: no snap, 300 px scroll holds, 12 px gaps, overscroll contained | Pass |
| TC-22 | Overview rows end on a shared line at 1280, 1440 and 1920 | Pass |
| TC-23 | Overview at 1024 and 768 uses the intended span pattern, 390 is one column | Pass |
| TC-24 | Empty project overview is content sized, no reserved empty panels | Pass |
| TC-25 | Create milestone plus is primary in light and dark, opens the dialog, Escape closes | Pass |
| TC-26 | Header to tabs 0 px, tabs to content 17 px, gutter 32 px, non-project pages keep 32 px | Pass |
| TC-27 | Console clean in list, board and overview | Pass |
| TC-28 | Contrast audit across all text on the tinted surfaces (after fix) | Pass |
| TC-29 | Target size audit of the toolbar controls and the row status badge (after fix) | Pass |
| TC-30 | Long title stress at the widest badge (after fix) | Pass |

---

## 4. Measurements (after the fixes)

### 4.1 List cards

At 1280, full width: card 925 wide by 78 high, 1 px border, radius 0, 8 px gap between cards inside a group, 57 px between groups (33 px sticky header plus 24 px list padding), panel 960 wide. Title reserves 160 px on the right. At 390: card 290 by 78, title padding 64 px, badge 44 by 24. At 768: card 668 wide.

Composited card background (`bg-milestone-*` at 8% over the panel), light and dark:

| Status | Light card | Dark card |
|---|---|---|
| To do | 234,234,230 | 34,58,49 |
| In development | 234,237,236 | 30,57,50 |
| In testing | 240,236,227 | 36,57,43 |
| Ready | 235,237,229 | 33,60,45 |
| In review | 234,237,234 | 29,58,49 |
| Blocked | 244,234,231 | 37,54,45 |
| Done | 234,238,232 | 29,58,46 |
| Cancelled | 237,236,235 | 34,56,50 |

Panel background is 250,249,245 in light and 20,45,36 in dark. Every tint differs from the panel and from every other status.

### 4.2 Contrast (WCAG 2.1 AA, 4.5:1 for normal text)

| Text on tinted card | Light | Dark |
|---|---|---|
| Card title (`app-text`) | 10.62 to 10.88 | 10.78 to 11.33 |
| Meta line (`app-text-muted`) | 5.05 to 5.17 | 6.88 to 7.23 |
| Overdue marker (`danger`) | 4.59 | 6.17 to 6.19 |
| Group header label | 5.12 to 10.44 | 7.39 to 10.33 |
| Group count | 5.76 | not re-sampled (unchanged surface) |

The overdue marker is the tightest value at 4.59:1. It has 0.09 of headroom over AA, which is why the surface opacity is now pinned by a test.

### 4.3 Board

| Status | Light column | Light header | Dark column | Dark header |
|---|---|---|---|---|
| To do | 230,228,219 | 216,215,206 | 29,43,37 | 43,56,50 |
| In development | 230,231,225 | 216,221,217 | 25,42,38 | 35,55,52 |
| In testing | 236,230,216 | 227,219,200 | 31,42,31 | 47,55,39 |
| Ready | 231,231,218 | 218,221,204 | 28,44,33 | 41,58,43 |
| In review | 230,231,223 | 216,221,213 | 24,43,37 | 33,56,50 |
| Blocked | 240,228,220 | 235,215,208 | 32,39,33 | 48,49,43 |
| Done | 230,232,221 | 216,223,209 | 24,43,34 | 33,56,45 |
| Cancelled | 233,230,224 | 221,219,215 | 29,40,38 | 43,51,52 |

Cards are opaque (`bg-app-panel`), so the column tint shows in the header, the 8 px gutter and the empty area below the cards. Header tint composites over the column tint, which is why it reads roughly twice as strong. At 390 the board scrolls 2388 px inside 326 px with no page overflow.

### 4.4 Project overview alignment

| Viewport | Rows (bottom edges) |
|---|---|
| 1920 | 571/571, 893/893, 1155/1155 |
| 1440 | 571/571, 893/893, 1155/1155 |
| 1280 | 598/598, 920/920, 1182/1182 |
| 1024 | Next up full width, 952/952, comments full width, 1536/1536 |
| 768 | same as 1024 |
| 390 | one card per row, all aligned |

Empty project at 1280: 270/270, 222/222, 214/214. The rows shrink with content instead of reserving a fixed two-row panel.

### 4.5 Create milestone button

| Theme | Background | Icon | Height |
|---|---|---|---|
| Light | `#19382d` (primary) | white | 36 |
| Dark | `#f5f2e9` (primary) | `#14201a` | 36 |

Opens the `New milestone` dialog with focus in the title field; Escape closes it without a write.

### 4.6 Status control target size

| Viewport | Badge size | Minimum target |
|---|---|---|
| 1280 (word visible) | 86 to 148 by 24 | 24 by 24 pass |
| 390 (icon only) | 44 by 24 | 24 by 24 pass |

Every toolbar control stays at 36 px high at 320, 390 and 1280.

---

## 5. Findings and fixes

### QA-01 (Medium, fixed): overdue text dropped below AA on tinted cards in light mode

**Finding:** at 10% status tint the card surface darkened enough that `#b84242` fell to **4.31 to 4.49:1** against every status tint, below the 4.5:1 AA floor for the 12 px overdue marker. The same red on a plain white card was 4.81:1, so the tint was the cause. Dark mode passed at 10% (5.82 to 5.90).

**Fix:** `MILESTONE_STATUS_SURFACE_CLASSES` now tints at **8%** instead of 10%, with the reason documented in the module. The stylesheet and class test now asserts `/8`, so the value cannot silently drift back.

**Verification after fix:**

| | Light | Dark |
|---|---|---|
| Overdue marker | 4.59 | 6.17 to 6.19 |
| Meta line | 5.05 to 5.17 | 6.88 to 7.23 |
| Title | 10.62 to 10.88 | 10.78 to 11.33 |

All eight statuses pass. The tint remains visible on both the list cards and the board columns (section 4.1 and 4.3).

### QA-02 (Low, fixed): the row status control was under 24x24

**Finding:** WCAG 2.2 AA 2.5.8 asks for a 24 by 24 CSS px target. The badge trigger was 148 by 19 at desktop and 44 by 16 on mobile. The 19 px height predated this branch, but hiding the mobile word made the mobile control shorter still.

**Fix:** the badge trigger now carries `min-h-6 min-w-6`, a 24 px floor in both directions, while keeping the compact badge look and the focus ring.

**Verification after fix:** the trigger is 86 to 148 by 24 at 1280 and 44 by 24 at 390. The hit area is 24 px tall at every width, and the control still opens the status menu with the keyboard and writes nothing on Escape.

### QA-03 (Low, fixed): a long title could run under the widest badge

**Finding:** the title reserved `pr-32` (128 px) at `sm` and up, while the widest badge (`In development`) is 148 px wide and starts 8 px from the card edge. The title content box therefore extended 16 px into the badge area, so a full line could be covered for its last 16 px. No current title was long enough to show it.

**Fix:** the title now reserves `sm:pr-40` (160 px), which leaves 16 px of clearance. The comment records the measured badge width and the reason.

**Verification after fix:** with a 420-character title on the 148 px badge card, the text clamps to two lines, the card stays 78 px high, the text ends 29 px before the badge, and the content box clearance is 16 px. At 390 the icon-only badge leaves 62 to 114 px of clearance.

### Observations

- A selected card replaces its status tint with the gold selected fill. The status is still readable from the badge and the group header. This is a deliberate hierarchy and looked correct.
- The list is grouped by status, so the chosen sort applies inside each group, not across the whole page. The group order always follows the board.
- On a densely packed board column the tint is mostly visible in the header and an 8 px gutter, because cards are opaque. The status-coloured header text carries the cue in that case.
- The `A to Z` direction control changes rows inside groups and leaves the group order fixed, which is the desired behaviour for a grouped list.

---

## 6. Not re-run

| Item | Reason |
|---|---|
| Pointer drag of a board card | dnd-kit requires trusted pointer events; synthetic events did not activate the sensor, and neither the drag handler nor the drop target changed in this range. The only changes are the auto-scroll constants and the removal of CSS snap, both verified (no snap, 300 px scroll holds, 12 px gaps, overscroll contained, 8 columns). |
| Client-role browser session | No client credentials. Server permissions and the API suite cover the read-only path. |
| A group that needs `N of M` in the browser | The QA project has 10 milestones on one page. The label and grouping are unit tested. |
| Reason dialog for Blocked and Cancelled | Unchanged code path, previously verified. |
| Realtime and polling | Unchanged code path, previously verified. |
| Cross-browser | Chrome only. |

---

## 7. Files changed

| File | Change |
|---|---|
| `apps/web/src/features/milestones/milestone-groups.ts` | New pure grouping and count-label helper, used by the list panel |
| `apps/web/src/features/milestones/milestone-list-panel.tsx` | Uses the helper instead of inline grouping |
| `apps/web/src/features/milestones/milestone-status-style.ts` | Surface tint at 8%, with the contrast reason documented |
| `apps/web/src/features/milestones/milestone-status-select.tsx` | `min-h-6 min-w-6` on the badge trigger |
| `apps/web/src/features/milestones/milestone-list-item.tsx` | Title reserves `sm:pr-40` |
| `apps/web/src/features/milestones/milestone-groups.test.ts` | New, 10 tests |
| `apps/web/src/features/milestones/milestone-status-style.test.ts` | New, 10 tests including the `/8` and stylesheet token guards |
| `apps/web/src/features/overview/spans.test.ts` | New, 6 tests |
| `docs/qa-reports/2026-12-01-project-milestone-workspace-ux-final.md` | This report |

---

## 8. Environment notes

- The theme preference is stored as `handoff:theme` (next-themes `storageKey`), not `theme`. This matters when driving the app from DevTools.
- The dev TanStack Devtools panel overlays the bottom of small viewports. It is excluded from production builds and was ignored for layout measurements.
- All temporary state was reverted: milestone statuses (`QA Development later` is back to In development), status filter Active, sort due date ascending, assignee filter off, view list, light theme, no selection, no pinned project.

---

## 9. Recommendation

Ship it. The three findings are fixed, the fixes are measured in both themes and at mobile width, the automated suite is green, and the production build passes. The `/8` tint and the 24 px badge floor are both covered by tests or by the recorded measurements so they cannot regress silently.
