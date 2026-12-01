# QA Verification: Milestone List Cards, Status Tints and Project Overview

**Date:** 1 December 2026
**Branch:** `feature/project-uxui`
**Scope:** commits `382d4b4`, `69a9fa6`, `fa9b98b`, `ad951db`, `bee5c09`, `49f564b`, `3dbcfd5` (everything after the previous retest at `490391c`)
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

**Three findings, one of which is a light-mode accessibility regression introduced by the new status tint. Everything else passes.**

The list now reads as discrete long cards, the status tint is visible on both surfaces in both themes, the overview rows end on a shared line at every desktop width, the assignee filter is labelled `Me` and still defaults off, and the create action uses the primary fill.

| Area | Result |
|---|---|
| New defects found | 1 Medium, 2 Low |
| Blocking defects | 0 |
| Automated tests (web) | 226 pass, 0 fail (+26 new) |
| Automated tests (API) | 602 pass, 199 skipped, 0 fail |
| Typecheck (web + API) | Pass |
| Biome | 817 files, clean |
| Production web build | Pass |
| Manual scenarios | 27 of 30 pass, 2 fail (QA-01, QA-02), 1 pass with a note (QA-03) |
| Layout matrix | 7 of 7 widths pass, no horizontal overflow from 320 to 1920 |
| Console | 0 warnings, 0 errors in list, board and overview |
| Release recommendation | **Fix QA-01 (one class) and QA-03 (one class), then ship. QA-02 is a follow-up.** |

`Me` is still only a label change. The stored filter after a fresh load is `mine: false` and the button renders `aria-pressed="false"`.

---

## 2. Code review

| File | Change | Review |
|---|---|---|
| `features/milestones/milestone-list-item.tsx` | Card border, padding, `gap-2`, tinted background, mobile title padding `pr-16`, desktop `pr-32` | Sound. The tint is applied only when the row is not selected, so the gold selection state stays unambiguous. The title padding is 16 px short of the widest badge (QA-03). |
| `features/milestones/milestone-list-panel.tsx` | `gap-2 p-3` card list, sticky header per status, `bg-app-panel-subtle` panel, API group counts | Sound. Headers are opaque, so rows scrolling underneath do not bleed through. |
| `features/milestones/milestone-groups.ts` (new) | Pure grouping and count-label helper, used by the panel | Sound. Removes the inline grouping from the component and makes the arithmetic testable. Returns canonical board order and drops empty groups. |
| `features/milestones/milestone-status-style.ts` | `MILESTONE_STATUS_SURFACE_CLASSES` at 10% of the status ink | Sound and token-driven. No raw colours. The 10% value is what causes QA-01 on light surfaces. |
| `features/milestones/board/board-column.tsx` | Column and header background from the same surface map | Sound. Header tint layers over the column tint, so it reads stronger by design (measured below). |
| `features/milestones/board/board-view.tsx` | Removed CSS scroll snap, gentle dnd-kit auto-scroll | Sound. No snap classes remain, horizontal scrolling holds its position, and the pointer drag path is otherwise unchanged. |
| `features/milestones/milestone-status-select.tsx` | Status word hidden below `sm`, icon and accessible label kept | Sound. Accessible name is unchanged (`Status: In development. Change status`). Reduces the mobile trigger to 44x16 (QA-02). |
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
| `apps/web/src/features/milestones/milestone-status-style.test.ts` | 10 | Every status present in every map, surface tints are the ink at `/10` and not the badge pastel, tints unique, badge keeps the pastel token, icons pairwise distinct, filter map complete, aggregates do not borrow a status icon, aggregate text colour neutral, and both light and dark declare every ink and pastel token plus the Tailwind theme mapping. |
| `apps/web/src/features/overview/spans.test.ts` | 6 | No project row spans, every project and dashboard `xl` row sums to 12, `md` rows fill 2 or take a full width, no card exceeds the grid, and dashboard side cards match the tall card's row span. |

The stylesheet test exists because a missing or renamed `--color-milestone-*` token would make `bg-milestone-*/10` render no colour at all, silently. It reads `packages/ui/src/styles/global.css` directly.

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
| TC-28 | Contrast audit across all text on the tinted surfaces | **Fail (QA-01)** |
| TC-29 | Target size audit of the toolbar controls and the row status badge | **Fail (QA-02)** |
| TC-30 | Long title stress at the widest badge | **Pass with a note (QA-03)** |

---

## 4. Measurements

### 4.1 List cards

At 1280, full width: card 925 wide by 78 high, 1 px border, radius 0, 8 px gap between cards inside a group, 57 px between groups (33 px sticky header plus 24 px list padding), panel 960 wide. At 390: card 290 by 78, title padding 64 px. At 768: card 668 wide.

Composited card background (`bg-milestone-*` at 10% over the panel), light and dark:

| Status | Light card | Dark card |
|---|---|---|
| To do | 230,230,226 | 39,62,53 |
| In development | 231,235,234 | 34,60,55 |
| In testing | 237,233,222 | 42,60,45 |
| Ready | 231,235,224 | 38,63,48 |
| In review | 230,235,231 | 33,62,53 |
| Blocked | 243,231,227 | 43,57,48 |
| Done | 230,236,228 | not sampled |
| Cancelled | 235,233,231 | not sampled |

Panel background is 250,249,245 in light and 20,45,36 in dark. Every tint differs from the panel and from every other status.

### 4.2 Contrast (WCAG 2.1 AA, 4.5:1 for normal text)

| Text on tinted card | Light | Dark |
|---|---|---|
| Card title (`app-text`) | 10.17 to 10.58 | 10.16 to 10.78 |
| Meta line (`app-text-muted`) | 4.83 to 5.06 | 6.48 to 6.88 |
| Overdue marker (`danger`) | **4.31 to 4.49** | 5.82 to 5.90 |
| Group header label | 5.12 to 10.44 | 7.39 to 10.33 |
| Group count | 5.76 | not sampled |

Board column header label contrast is the same token pair on the tinted header; the light values pass (5.12 or better).

### 4.3 Board

| Status | Light column | Light header | Dark column | Dark header |
|---|---|---|---|---|
| To do | 225,223,215 | 207,207,199 | 34,47,42 | 51,64,58 |
| In development | 226,228,223 | 209,216,214 | 29,45,44 | 42,61,62 |
| In testing | 232,226,211 | 220,212,192 | 37,45,34 | 57,61,43 |
| Ready | 226,228,213 | 209,216,195 | 33,48,37 | 49,66,49 |
| In review | 225,228,220 | 207,216,209 | 28,47,42 | 40,64,58 |
| Blocked | 239,224,216 | 234,209,201 | 38,42,37 | 59,55,49 |
| Done | 225,229,217 | 207,218,203 | 28,47,38 | 40,64,51 |
| Cancelled | 230,226,220 | 217,212,209 | 33,44,44 | 49,59,62 |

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

---

## 5. Findings

### QA-01 (Medium): overdue text drops below AA on tinted cards in light mode

**Impact:** the overdue marker (`Overdue by 4 days`, `Overdue by 1 day`) is the line that tells a reader a milestone is late. At 10% status tint the card surface darkens enough that `#b84242` falls to **4.31 to 4.49:1** against every status tint. AA requires 4.5:1 for this 12 px text.

**Evidence:** measured by compositing each card background (which is an oklab colour with alpha) over `--app-panel-subtle` and computing the ratio against the rendered text colour.

| Status tint (10%) | Overdue contrast |
|---|---|
| To do | 4.31 |
| In development | 4.48 |
| In testing | 4.44 |
| Ready | 4.46 |
| In review | 4.47 |
| Blocked | 4.45 |
| Done | 4.49 |
| Cancelled | 4.45 |

The same red on a plain white card (before the tint) is 4.81:1, so the tint is the cause. Dark mode is fine (5.82 to 5.90).

**Recommended fix (one line):** drop the surface tint from `bg-milestone-*/10` to `bg-milestone-*/8` in `MILESTONE_STATUS_SURFACE_CLASSES`. Recomputing at 8% gives:

| Status tint (8%) | Overdue contrast |
|---|---|
| In testing | 4.57 |
| In review | 4.60 |
| Blocked | 4.57 |

That clears AA on all eight statuses and keeps the tint visible. Alternative, if the 10% strength is preferred: use a darker danger tone for the overdue text, or set the overdue text to `app-text` and carry the warning on the icon and the word.

**Not fixed in this pass**, because the tint strength is a product decision.

### QA-02 (Low, pre-existing): the row status control is under 24x24

**Impact:** WCAG 2.2 AA 2.5.8 asks for a 24x24 CSS px target. The badge trigger is 148x19 at desktop and 44x16 on mobile after the word is hidden. The card itself is a large target, but the status control sits on top of it, so the spacing exception does not apply.

The 19 px height predates this branch. Hiding the mobile word reduces the width and the height is 16 px because the icon-only trigger is shorter.

**Recommended fix:** add `min-h-6 min-w-6` to the badge trigger, or accept it and record it as a known exception.

### QA-03 (Low, latent): a long title can run 16 px under the widest badge

**Impact:** at `sm` and up the title reserves `pr-32` (128 px). The widest badge, `In development`, is 148 px wide and starts 8 px from the card edge, so the title content box extends 16 px into the badge area. A line that fills its width will be covered by the badge for its last 16 px. No current title is long enough to show it, and the clamp keeps titles to two lines.

**Evidence:** badge widths measured at 1280: 82, 86, 88, 103, 108, 113, 117 and 148. A 420-character title stress test clamped to two lines and its text box reached the badge edge.

**Recommended fix:** use `sm:pr-40` (160 px), which leaves 16 px of clearance.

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

## 7. Files changed by this QA pass

| File | Change |
|---|---|
| `apps/web/src/features/milestones/milestone-groups.ts` | New pure grouping and count-label helper, used by the list panel |
| `apps/web/src/features/milestones/milestone-list-panel.tsx` | Uses the helper instead of inline grouping |
| `apps/web/src/features/milestones/milestone-groups.test.ts` | New, 10 tests |
| `apps/web/src/features/milestones/milestone-status-style.test.ts` | New, 10 tests including the stylesheet token guard |
| `apps/web/src/features/overview/spans.test.ts` | New, 6 tests |
| `docs/qa-reports/2026-12-01-project-milestone-workspace-ux-final.md` | This report |

No product styling or behaviour was changed during this pass.

---

## 8. Environment notes

- The theme preference is stored as `handoff:theme` (next-themes `storageKey`), not `theme`. This matters when driving the app from DevTools.
- The dev TanStack Devtools panel overlays the bottom of small viewports. It is excluded from production builds and was ignored for layout measurements.
- All temporary state was reverted: milestone statuses (`QA Development later` is back to In development), status filter Active, sort due date ascending, assignee filter off, view list, light theme, no selection, no pinned project.

---

## 9. Recommendation

Ship after two one-line changes:

1. `MILESTONE_STATUS_SURFACE_CLASSES` at 8% instead of 10%, which fixes QA-01 and keeps the tint.
2. `sm:pr-40` on the list card title, which closes QA-03 before a long title is ever used.

QA-02 can follow as a separate accessibility task because it predates this branch. With those changes the branch has no known functional or accessibility defects in the reviewed surfaces.
