# Overview Pages QA Report

- **Build:** `feature/overveiw-uiux`, feature commit `46ccdc0` (`feat: add workspace dashboard and project overview`)
- **Environment:** local dev stack, web `http://localhost:3000`, API `http://localhost:3001`, Postgres `app`, Mailpit `http://localhost:8025`
- **Method:** code review, API assertions through the live session, Chrome DevTools sessions as the owner and as the client, geometry measurements at five widths, light and dark themes, accessibility tree inspection
- **Verdict:** the fixed bento layout works as requested and the core data is correct. Four cases fail and several UX observations are open. No product code was changed in this pass.

## Scope

Covered:
- The personal dashboard at `/:orgSlug`.
- The project overview tab at `/:orgSlug/projects/:projectSlug`.
- The two new overview reads.
- Fixed row alignment, internal scrolling, empty, loading and error states.
- Owner and client roles, an archived project and a workspace with no projects.
- 1920, 1440, 1280, 820, 500 and 390 widths, light and dark.
- Card semantics, progress semantics, focusable actions and console health.

Not covered:
- Email and push delivery.
- A full keyboard-only and screen-reader pass.
- Cross-user realtime while the Overview tab is open.
- Removed-member and outsider requests in the browser.
- A complete pagination pass on the milestone list.

## Test Data

| Item | Value |
|---|---|
| Workspace | `qa-rooms-1795772794` (`QA Rooms 1795772794`) |
| Owner | `qa.room.owner.1795772794@example.test` (`Room QA Owner`, org owner, project owner) |
| Member | `qa.room.member.1795772794@example.test` (`Room QA member`, org member, project member) |
| Client | `qa.room.client.1795772794@example.test` (`Room QA client`, org member, project client) |
| Main project | `Room QA Project 1795772794`, slug `room-qa-1795772794`, 3 members, 10 milestones |
| Empty project | `Room QA Retest Empty 1795772794`, slug `room-qa-retest-empty-1795772794` |
| Archived project | `Room QA Retest Pre 1795772794`, slug `room-qa-retest-pre-1795772794` |
| Empty workspace | `QA Overview Empty 1795772794`, slug `qa-overview-empty-1795772794` |
| Seed milestones | Overdue 1, due today 1, blocked 1, in testing 1, ready 1, in development 2, in review 2, done 1, cancelled 1, undated 1 |
| Seed change request | `QA change request on ready milestone` on `QA Ready upcoming` |
| Seed comments | One on `QA Ready upcoming`, one on `QA Testing soon` with a long preview |

The milestones, change request, comments and empty workspace were created for this pass. No existing account, project or workspace was modified.

## Results Summary

| Section | Cases | Pass | Fail | Not run |
|---|---|---|---|---|
| A. Dashboard layout and cards | 24 | 19 | 0 | 5 |
| B. Project overview layout and cards | 20 | 18 | 0 | 2 |
| C. Responsive and themes | 6 | 6 | 0 | 0 |
| D. Accessibility | 8 | 6 | 0 | 2 |
| E. Permissions and edge cases | 14 | 12 | 0 | 2 |
| F. Data, cache and failure | 8 | 0 | 4 | 4 |
| G. Regression and console | 4 | 4 | 0 | 0 |
| **Total** | **84** | **65** | **4** | **15** |

Failed cases:
- `OV-F-02` Upcoming cap is not explained.
- `OV-F-03` Dashboard does not refresh after a milestone write.
- `OV-F-04` Dashboard does not refresh after a change request decision.
- `OV-F-06` Overview failure hides the independent cards.

The full case list is in `qa/overview-test-cases.md`.

## Layout Evidence

### Dashboard at 1440 x 900

| Card | x | y | width | height | bottom |
|---|---|---|---|---|---|
| My work | 288 | 188 | 735 | 592 | 780 |
| Needs attention | 1039 | 188 | 359 | 288 | 476 |
| Recent activity | 1039 | 492 | 359 | 288 | 780 |
| Your projects | 288 | 796 | 735 | 592 | 1388 |
| Upcoming | 1039 | 796 | 359 | 288 | 1084 |
| Messages | 1039 | 1100 | 359 | 288 | 1388 |

The grid row unit is 288px with a 16px gap. My work and Your projects each span two rows, so the two small cards beside each end on the same line. This is the requested AWS and ClickUp rhythm.

### Project overview at 1440 x 900

| Card | x | y | width | height | bottom |
|---|---|---|---|---|---|
| Next up | 288 | 301 | 735 | 592 | 893 |
| Delivery progress | 1039 | 301 | 359 | 288 | 589 |
| My work here | 1039 | 605 | 359 | 288 | 893 |
| Recent comments | 288 | 909 | 735 | 592 | 1501 |
| Team | 1039 | 909 | 359 | 288 | 1197 |
| Project details | 1039 | 1213 | 359 | 288 | 1501 |

The same two block pattern holds on the project overview.

### Widths

| Width | Result |
|---|---|
| 1920 x 1080 | 12 column bento, cards aligned, no horizontal overflow |
| 1440 x 900 | 12 column bento, cards aligned, no horizontal overflow |
| 1280 x 800 | 12 column bento, cards aligned, no horizontal overflow |
| 820 x 1180 | 2 column tablet grid, big cards full width, small cards paired, no horizontal overflow |
| 500 x 844 | single column, cards size to content, no horizontal overflow |
| 390 x 844 | single column, cards size to content, no horizontal overflow |

## Findings

No product code was changed. Every finding is open.

### F-01 (High) Dashboard data goes stale after milestone and change request writes

- **Where:** `apps/web/src/features/milestones/hooks/sync.ts`, `apps/web/src/features/milestones/changes/hooks.ts`, `apps/web/src/features/overview/hooks.ts`.
- **Evidence:** `useInvalidateMilestones` and `useInvalidateMilestoneList` call `invalidateProjectOverview` only. The change request `useApplyWrite` also calls `invalidateProjectOverview` only. The workspace overview uses `staleTime: 15_000` with `placeholderData: keepPreviousData`.
- **Repro:** open the dashboard, open a project, create or edit a milestone, then return to the dashboard within 15 seconds. My work, Upcoming, Needs attention and the project progress can show the old data. The same applies after accepting or declining a change request.
- **Expected:** the dashboard cards include the change immediately.
- **Actual:** the workspace overview key is not invalidated. A fresh mount inside the stale window serves the cached payload, and an already open tab does not update until a focus refetch or a reload.
- **Recommendation:** call `invalidateWorkspaceOverview` from the milestone and change request invalidation paths.

### F-02 (Medium) Overview failure replaces the whole bento

- **Where:** `apps/web/src/features/overview/dashboard-page.tsx`.
- **Evidence:** when `query.isError && !data`, the page renders one error panel instead of the `BentoGrid`.
- **Repro:** fail `GET /orgs/:orgSlug/overview` (simulated with a fetch override) and load the dashboard.
- **Expected:** the overview dependent cards show the error, while Recent activity and Messages still render from their own queries.
- **Actual:** the page shows the header and one error panel. Recent activity and Messages data is not rendered and the rest of the page is empty.
- **Recommendation:** keep the bento mounted and give the overview dependent cards a shared error state. Render the activity and messages cards independently.

### F-03 (Medium) Attention labels and hints truncate at tablet and 1280

- **Where:** `apps/web/src/features/overview/stat-tile.tsx`.
- **Evidence:** `qa/evidence/overview-dashboard-820.png` shows "OVERD...", "BLOCK...", "IN REV...", "CHAN..." and "Assigned t...", "Waiting fo...", "Open chan...". `qa/evidence/overview-dashboard-1280.png` shows the labels but the hints "Waiting for a deci..." and "Open change req..." are truncated.
- **Cause:** `truncate` on both the label and the hint, plus the narrow 4 column card at md and the 4 column card at 1280.
- **Recommendation:** allow the label and hint to wrap, shorten the copy, or make the attention card full width at md.

### F-04 (Medium) Delivery progress content overflows the fixed height at 820 and 1280

- **Where:** `apps/web/src/features/overview/project-overview/progress-card.tsx`.
- **Evidence:** at 1280 the card body is 238px tall with 263px of content, so the change request row is cut off and the card scrolls. At 820 the body is 238px with 263px of content, so the legend and change request row are below the fold. At 1440 it fits exactly.
- **Cause:** the fixed 18rem row unit and the two column legend plus the change request row.
- **Recommendation:** make the progress card full width at md, use a one column legend with smaller type, or increase the row unit at md and the lower xl range.

### F-05 (Medium) The projects card is one column at tablet

- **Where:** `apps/web/src/features/overview/projects-card.tsx`.
- **Evidence:** the inner grid uses `xl:grid-cols-2`. At 820 the card is 490px wide, so six mini cards stack in one column inside a 592px card and the body scrolls. At 1280 the inner grid is two columns.
- **Recommendation:** use `md:grid-cols-2` or a container query so the tablet card uses its available width.

### F-06 (Medium) The Upcoming badge is capped with no total or link

- **Where:** `apps/api/src/services/overview/dashboard.ts`, `apps/web/src/features/overview/upcoming-card.tsx`.
- **Evidence:** the API returns at most 5 upcoming milestones and no total. The seed data has 6 future non-overdue milestones. The card shows "Upcoming 5" and no more indicator, so the 12 Dec milestone is not reachable from the card.
- **Recommendation:** return a total, add a View all link, or remove the badge.

### F-07 (Medium) No automated coverage for the new reads and cards

- **Where:** `apps/api/src/services/overview/`, `apps/web/src/features/overview/`.
- **Evidence:** no overview test files exist in the API suite, and the new cards have no component tests. The existing suite covers tenant boundaries for other services.
- **Recommendation:** add an API integration test with owner, member, client, archived and empty fixtures, plus a unit test for the progress math.

### F-08 (Low) Recent activity shows two rows at 1440

- **Where:** `apps/web/src/features/overview/activity-card.tsx`.
- **Evidence:** `qa/evidence/overview-dashboard-1440-dark.png` shows two notification rows and a scroll. At 1920 it shows three. The rows carry a title, body and time.
- **Recommendation:** reduce the row padding or type, or use a compact dashboard variant.

### F-09 (Low) The Team card has large internal gaps

- **Where:** `apps/web/src/features/overview/project-overview/team-card.tsx`.
- **Evidence:** `qa/evidence/overview-project-1440-light-lower.png` shows the count and Manage at the top, the avatars in the middle, and the role summary at the bottom with large gaps.
- **Recommendation:** add member names and roles, or use `justify-start` with a consistent gap.

### F-10 (Low) The My work cap footnote is inside the scroll

- **Where:** `apps/web/src/features/overview/my-work-card.tsx`.
- **Evidence:** the "Showing your N most urgent assignments" paragraph sits after the list inside the scrollable body.
- **Recommendation:** move it to a fixed footer outside the scroll area.

### F-11 (Low) The stacked bar label omits cancelled

- **Where:** `apps/web/src/features/overview/project-overview/progress-card.tsx`.
- **Evidence:** the aria-label is built from `SEGMENTS`, which excludes cancelled, while the visible legend includes cancelled when it is non-zero.
- **Recommendation:** include cancelled in the aria-label.

### F-12 (Low) Two create actions on the empty workspace

- **Where:** `apps/web/src/features/overview/dashboard-page.tsx`, `getting-started-card.tsx`.
- **Evidence:** `qa/evidence/overview-dashboard-empty-owner.png` shows New project in the header and Create your first project in the card.
- **Recommendation:** hide the header action when the Getting Started card is shown.

### F-13 (Low) Project overview refetches on every comment event

- **Where:** `apps/web/src/features/overview/hooks.ts`.
- **Evidence:** `useProjectOverviewRealtime` treats `comment.*` as a refresh trigger, so a busy discussion on the Overview tab refetches the full overview payload.
- **Recommendation:** debounce the invalidation or only refresh when the comments card is visible.

### F-14 (Low) Project details overflows by 7px at 820

- **Where:** `apps/web/src/features/overview/project-overview/details-card.tsx`.
- **Evidence:** the 820 geometry is `scrollHeight 245` against `clientHeight 238`.
- **Recommendation:** reduce the row padding or let the card row span slightly more at md.

### F-15 (Low) Recent comments can be stale after a local comment

- **Where:** comment mutation hooks.
- **Evidence:** the comment write path does not invalidate `projectOverviewKey`. The realtime event normally covers it, but a reconnecting socket or a missed event leaves the card stale for up to 15 seconds.
- **Recommendation:** invalidate `projectOverviewKey` from the comment write path as a fallback.

## Passed Highlights

- The fixed row unit is correct: 288px rows, 16px gap, 12 columns at xl.
- A two row card is exactly as tall as two one row cards plus the gap, so the three cards end on the same line on both pages.
- No horizontal overflow at 390, 500, 820, 1280, 1440 or 1920.
- My work, Needs attention, Recent activity, Your projects, Upcoming and Messages all render with the seeded data.
- The owner sees all projects and the New project action. The client sees only the 2 client projects and no create action.
- The client sees no Manage action in Team and no While archived row in Project details.
- The archived project shows the banner, restore action, archived status and no Manage action.
- The empty project shows all six empty states, and the empty workspace shows the Getting Started panel.
- The progress math is correct: 10 milestones, 1 cancelled, 1 done, 11% and 1 of 9.
- The due today milestone reads "Due today", not overdue. The 3 day late milestone reads "Overdue by 3 days".
- The long comment preview clamps to two lines.
- Cards are named regions with level 2 headings. The project progress bar has `role=progressbar`, min 0, max 100 and a descriptive label.
- No console errors or warnings on the normal dashboard and project overview flows.
- Biome passed on 736 files, API and web typecheck passed, the API build passed, and the web build passed with a temporary `VITE_API_URL`.

## Evidence

| File | What it shows |
|---|---|
| `qa/evidence/overview-dashboard-1440-dark.png` | Dashboard at 1440, dark, first block |
| `qa/evidence/overview-dashboard-1440-light.png` | Dashboard at 1440, light, first block |
| `qa/evidence/overview-dashboard-1440-dark-lower.png` | Dashboard at 1440, dark, second block |
| `qa/evidence/overview-dashboard-1920.png` | Dashboard at 1920 |
| `qa/evidence/overview-dashboard-1280.png` | Dashboard at 1280, hint truncation |
| `qa/evidence/overview-dashboard-820.png` | Dashboard at 820, label truncation |
| `qa/evidence/overview-dashboard-390-dark.png` | Dashboard at 390, single column |
| `qa/evidence/overview-dashboard-500-dark.png` | Dashboard at 500, single column |
| `qa/evidence/overview-dashboard-client-1280.png` | Client dashboard, no create action |
| `qa/evidence/overview-dashboard-empty-owner.png` | Empty workspace, Getting Started |
| `qa/evidence/overview-dashboard-error.png` | Overview failure state |
| `qa/evidence/overview-dashboard-loading-slow3g.png` | Route loading state under Slow 3G |
| `qa/evidence/overview-project-1440-light.png` | Project overview at 1440, light, first block |
| `qa/evidence/overview-project-1440-light-lower.png` | Project overview at 1440, light, second block |
| `qa/evidence/overview-project-1280.png` | Project overview at 1280, progress overflow |
| `qa/evidence/overview-project-820.png` | Project overview at 820, tablet layout |
| `qa/evidence/overview-project-390-dark.png` | Project overview at 390 |
| `qa/evidence/overview-project-client-1280.png` | Client project overview |
| `qa/evidence/overview-project-empty-client-1280.png` | Empty project, client view |
| `qa/evidence/overview-project-archived-owner-1280.png` | Archived project, owner view |

## Not Run

- `OV-D-07` More than 8 assignments in My work. Only 5 existed.
- `OV-D-09` Needs attention all clear. No workspace with zero attention items.
- `OV-D-11` Recent activity with no notifications.
- `OV-D-17` Dashboard Upcoming empty. The empty project page was tested instead.
- `OV-D-19` Messages with unread direct and channel messages. The owner had none.
- `OV-P-04` Next up scroll with more than 8 scheduled milestones. Seven fit.
- `OV-P-20` Project overview error state. The dashboard error state was forced.
- `OV-A-04` Full keyboard tab order. The accessibility tree was inspected instead.
- `OV-A-08` Keyboard scrolling inside a card body.
- `OV-E-09` All clear attention, same data gap as OV-D-09.
- `OV-E-14` Removed member and outsider in the browser. Existing tenant boundary tests and code review cover it.
- `OV-F-01` The project and assignment caps. Six projects and five assignments did not hit them.
- `OV-F-05` Cross-user realtime while the Overview tab is open.
- `OV-F-07` The stale refresh banner after a failed refetch.
- `OV-F-08` 403 and 404 handling in the browser.

## Verification

- `bun run check`: 736 files, no diagnostics.
- `bunx nx run-many -t typecheck -p api,web`: both pass.
- `bunx nx run api:build`: pass.
- `VITE_API_URL=https://api.example.com bunx nx run web:build`: pass. The value was supplied only for the build check.
- Normal dashboard and project overview console: no errors or warnings.

## Conclusion

The fixed bento works as requested. The big card and the two small cards beside it share a bottom edge on both pages, at desktop and tablet, with no horizontal overflow. The data on the cards is correct for the seeded owner, client, archived, empty and error states.

The blocking issues for a merge are the stale dashboard after a milestone or change request write (`F-01`) and the missing automated coverage for the new reads (`F-07`). The tablet truncation and the progress card overflow (`F-03`, `F-04`) should be fixed before the overview is considered polished. The remaining observations are low severity.

No product code was changed in this pass. The four failed cases and all findings are open.
