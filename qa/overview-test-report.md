# Overview Pages QA Report

- **Build:** `feature/overveiw-uiux`, feature commit `46ccdc0`, QA documentation commit `6e475fc`, fixes applied in the working tree after the first report
- **Environment:** local dev stack, web `http://localhost:3000`, API `http://localhost:3001`, Postgres `app`, Mailpit `http://localhost:8025`
- **Method:** code review, API integration tests, web unit tests, live browser sessions as the owner and as the client in an isolated Chrome context, geometry measurements at six widths, light and dark themes, accessibility tree inspection, simulated request failures
- **Verdict:** every finding from the first pass is fixed and verified. The four failed cases now pass. No product issue is open in the retested scope.

## Scope

Covered:
- The personal dashboard at `/:orgSlug`.
- The project overview tab at `/:orgSlug/projects/:projectSlug`.
- The two overview reads.
- Fixed row alignment, internal scrolling, empty, loading and error states.
- Owner and client roles, an archived project and a workspace with no projects.
- 1920, 1440, 1280, 820 and 390 widths, light and dark.
- Card semantics, progress semantics, focusable actions and console health.
- Cache invalidation after a milestone write, a change request decision and a remote comment.
- The cap footnotes for projects, assignments and upcoming work.

Not covered:
- Email and push delivery.
- A complete keyboard-only and screen-reader pass.
- Unread direct messages and channels in the Messages card, because the fixtures had no unread conversations.
- A full keyboard scroll pass inside every card body.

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

A temporary edge workspace (`qa-edge-1795772794`) was created for the cap, all clear and empty state cases, then removed. It held 10 active projects, 21 undated assignments on one project and 10 dated milestones on a second project. A temporary replacement change request was created after the decision test so the open count stayed at 1.

## Retest Summary

| Section | Cases | Pass | Fail | Not run |
|---|---|---|---|---|
| A. Dashboard layout and cards | 24 | 23 | 0 | 1 |
| B. Project overview layout and cards | 20 | 20 | 0 | 0 |
| C. Responsive and themes | 6 | 6 | 0 | 0 |
| D. Accessibility | 8 | 7 | 0 | 1 |
| E. Permissions and edge cases | 14 | 14 | 0 | 0 |
| F. Data, cache and failure | 8 | 8 | 0 | 0 |
| G. Regression and console | 4 | 4 | 0 | 0 |
| **Total** | **84** | **82** | **0** | **2** |

Not run:
- `OV-D-19` Messages card with unread direct and channel messages. The fixtures had no unread conversations.
- `OV-A-04` A complete keyboard tab sweep. Five sidebar and page controls were tabbed and focused successfully.

## Findings Fixed

| ID | Severity | Status | Fix | Verified by |
|---|---|---|---|---|
| F-01 | High | Fixed | Milestone and change request writes call `invalidateWorkspaceOverview`; realtime milestone events do too | Created an assigned milestone, returned to the dashboard and saw My work change 5 to 6 and the project card change 1 of 9 to 1 of 10 |
| F-02 | Medium | Fixed | The dashboard keeps the bento mounted on an overview failure and renders the error inside the big card, while Activity and Messages keep their own queries | Forced `/overview` to fail in the empty workspace: Overview unavailable, Recent activity and Messages all rendered |
| F-03 | Medium | Fixed | Attention labels wrap, use a smaller type and tracking, and the hints are shorter | At 820 the tiles read OVERDUE, BLOCKED, IN REVIEW and CHANGES without truncation, mid-word breaks or tile overflow |
| F-04 | Medium | Fixed | The progress card uses a compact gap, a smaller percent, a tighter legend and `mt-auto` for the change row | At 820 and 1280 the card body scroll height equals its client height, and the change request row stays visible |
| F-05 | Medium | Fixed | The project mini card grid changes from `xl:grid-cols-2` to `md:grid-cols-2` | At 820 the card shows two 222px columns with six cards and no internal scroll |
| F-06 | Medium | Fixed | The API returns `upcoming` as a capped list with a real total; the card shows the total badge, a footer and an All projects link | Badge 6, footer "Showing the next 5 of 6 scheduled milestones", all six reachable from the projects page |
| F-07 | Medium | Fixed | Added `overview.integration.test.ts` (11 cases) and `progress.test.ts` (7 cases) | API suite 695 pass, web suite 145 pass |
| F-08 | Low | Fixed | The dashboard uses a compact notification row with the time on the title line and a one line preview | At 1440 the card shows four complete rows and part of the next instead of two |
| F-09 | Low | Fixed | The Team card lists names and roles instead of spreading an avatar stack across the height | At 1440 the card shows three people with names, roles and the role summary |
| F-10 | Low | Fixed | `BentoCard` gained a footer slot outside the scroll body | My work, My work here and Upcoming keep their cap footnote visible while the rows scroll |
| F-11 | Low | Fixed | The stacked bar text alternative now appends cancelled when it is non-zero | ARIA label reads "1 to do, 2 in development, 1 in testing, 1 ready, 2 in review, 1 blocked, 1 done, 1 cancelled" |
| F-12 | Low | Fixed | The header New project action is hidden while the Getting Started panel is shown | The empty workspace shows exactly one create action, "Create your first project" |
| F-13 | Low | Fixed | Comment realtime events are collected for 1.5 seconds before one refresh | A client comment reached the owner Overview tab within three seconds without a reload |
| F-14 | Low | Fixed | Project details rows use a tighter gap and padding | At 820 and 1440 the card body scroll height equals its client height |
| F-15 | Low | Fixed | Comment create, edit and delete also invalidate the project overview key | Code review plus the realtime comment refresh; the write path is the fallback for a missed event |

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

The grid row unit is 288px with a 16px gap. My work and Your projects each span two rows, so the two small cards beside each end on the same line. The temporary 10 project workspace produced the same bottoms: 780 and 1388.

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
| 390 x 844, mobile | Single column, cards size to content, no horizontal overflow |
| Light theme | Tokens render correctly on both pages |
| Dark theme | Tokens render correctly on both pages |

## Retest Notes

### Dashboard

- `OV-D-01`, `OV-D-02`, `OV-D-03`: measured 288px rows, 16px gap, 592px tall cards, shared bottom edges.
- `OV-D-04`, `OV-D-05`: five owner assignments, overdue first, done and cancelled absent, member-only work absent.
- `OV-D-06`: the client sees the centered My work empty state with Browse projects.
- `OV-D-07`: the edge workspace had 21 assignments. The card body measured 1366px of content in a 509px viewport and scrolled internally.
- `OV-D-08`: counts read 1 overdue, 1 blocked, 2 in review and 1 change.
- `OV-D-09`, `OV-E-09`: the edge workspace showed the All clear state.
- `OV-D-10`: six compact rows, newest first, unread text, relative time and View all.
- `OV-D-11`: the edge workspace showed "You are all caught up."
- `OV-D-12`, `OV-D-13`: project cards show logo or initials, name, role, progress, done count, members, updated time; the main project reads "1 of 9 milestones done" and 11%.
- `OV-D-14`, `OV-D-15`: archived projects are absent and the project unread dot has an accessible count.
- `OV-D-16`: Upcoming is due date order, overdue and undated work excluded.
- `OV-D-17`: the edge workspace showed "Nothing due soon."
- `OV-D-18`: Messages showed the empty state in the edge workspace.
- `OV-D-20`: greeting, workspace name and long date render correctly.
- `OV-D-21`, `OV-D-22`: the owner sees New project; the client does not.
- `OV-D-23`: the empty workspace shows the three Getting Started steps.
- `OV-D-24`: no horizontal overflow at any width.

### Project overview

- `OV-P-01`, `OV-P-02`: aligned blocks, overdue first, status badge, due label and milestone link.
- `OV-P-03`: the empty project and the edge project showed "No scheduled milestones."
- `OV-P-04`: the edge project had 10 dated milestones; Next up scrolled with 682px of content in a 542px body.
- `OV-P-05`, `OV-P-06`, `OV-P-07`: 11%, 1 of 9 done, every non-zero legend status plus cancelled, and one open change request.
- `OV-P-08`: the empty project showed "No active milestones yet."
- `OV-P-09`, `OV-P-10`: owner sees five project assignments; the client sees the empty state.
- `OV-P-11`, `OV-P-12`: two comments with a two line clamp and relative time; the empty project shows "No comments yet."
- `OV-P-13`, `OV-P-14`, `OV-P-15`, `OV-P-16`: team count and role summary; Manage only for a staff viewer on an active project.
- `OV-P-17`, `OV-P-18`: status, role, created, updated, members and the archive row; the archive row is hidden for the client.
- `OV-P-19`: project header, status, role, pin, tabs and Messages dot unchanged.
- `OV-P-20`: forced failure shows one error panel with Try again while Team and Project details remain.

### Responsive and themes

- No horizontal overflow at 1920, 1440, 1280, 820 or 390 on either page.
- Dark and light themes were captured at 1440 on both pages.
- The 390 capture used a mobile viewport emulation; the 820 capture used the real window width.

### Accessibility

- Every card is a `section` named by its `h2` heading.
- The dashboard project progress bar reports `role=progressbar`, min 0, max 100, value 11 and a descriptive label.
- The stacked status bar reports `role=img` and includes every visible status, including cancelled.
- Status badges and overdue labels use text and icons, not colour alone.
- Unread dots are decorative and paired with screen-reader counts.
- Empty states use real links or buttons.
- Five consecutive Tab presses moved focus through the workspace switcher, Dashboard, Settings, All projects and a project link.
- Focusing the last row of the My work here card at 820 scrolled the card body from 0 to 164 pixels, so keyboard focus reaches rows below the fold without trapping.

### Permissions and edge cases

- The client sees two projects, no New project, no Manage and no While archived row.
- The client receives "That project no longer exists." for the archived project they cannot open.
- The archived project as owner shows the banner, Restore, archived status and the While archived row, with no Manage.
- The empty project shows all six empty states and no zero percent bar.
- The empty workspace shows Getting Started and one create action.
- Due today reads "Due today"; the late milestone reads "Overdue by 3 days".
- A long comment preview clamps to two lines.

### Data, cache and failure

- `OV-F-01`: the edge workspace showed "Showing 8 of 10 active projects" and "Showing 20 of 21 most urgent assignments", with real totals in the badges.
- `OV-F-02`: Upcoming shows the total and "Showing the next 5 of 6 scheduled milestones."
- `OV-F-03`: a new assigned milestone changed the dashboard from 5 to 6 and the project from 1 of 9 to 1 of 10 without a reload.
- `OV-F-04`: declining the open change request changed the Changes tile from 1 to 0 on the next dashboard visit; a replacement request restored it to 1.
- `OV-F-05`: a client comment appeared in the owner Recent comments card within three seconds without a reload.
- `OV-F-06`: a forced overview failure kept Recent activity and Messages visible.
- `OV-F-07`: a forced refresh failure kept the last cards and showed the warning strip on both pages.
- `OV-F-08`: the client 404 showed a single not-found answer, and the overview query policy does not retry 403 or 404.

## Automated Coverage

`apps/api/src/services/overview.integration.test.ts` runs 11 cases against the throwaway test database:
- Owner, member, client and empty workspace totals.
- Hidden and archived project visibility.
- Upcoming cap with an honest total.
- Assignment cap totals.
- Project overview counts, next up order, my work and comment preview.
- Archived and empty project reads.
- Cross-project and cross-tenant 404 answers.

`apps/web/src/features/overview/progress.test.ts` runs 7 cases:
- Cancelled work excluded from the denominator.
- Project and overview count shapes.
- No planned work, only cancelled work, all done, rounding and a negative planned guard.

## Evidence

| File | What it shows |
|---|---|
| `qa/evidence/fixed-dashboard-1440.png` | Dashboard at 1440, dark, first block |
| `qa/evidence/fixed-dashboard-1440-lower.png` | Dashboard at 1440, dark, projects, upcoming footer and messages |
| `qa/evidence/fixed-dashboard-1440-light.png` | Dashboard at 1440, light |
| `qa/evidence/fixed-dashboard-1920.png` | Dashboard at 1920 |
| `qa/evidence/fixed-dashboard-1280.png` | Dashboard at 1280 |
| `qa/evidence/fixed-dashboard-820.png` | Dashboard at 820, attention labels and project grid |
| `qa/evidence/fixed-dashboard-390.png` | Dashboard at 390, single column |
| `qa/evidence/fixed-dashboard-client-1280.png` | Client dashboard, no create action |
| `qa/evidence/fixed-dashboard-empty-owner.png` | Empty workspace, one create action |
| `qa/evidence/fixed-dashboard-error-independent.png` | Overview failure with activity and messages still rendered |
| `qa/evidence/fixed-dashboard-stale-banner.png` | Dashboard stale refresh banner |
| `qa/evidence/fixed-dashboard-edge-caps.png` | Edge workspace: caps, all clear, empty activity, upcoming and messages |
| `qa/evidence/fixed-project-1440.png` | Project overview at 1440, first block |
| `qa/evidence/fixed-project-1440-lower.png` | Project overview at 1440, comments, team and details |
| `qa/evidence/fixed-project-1440-light.png` | Project overview at 1440, light |
| `qa/evidence/fixed-project-1920.png` | Project overview at 1920 |
| `qa/evidence/fixed-project-1280.png` | Project overview at 1280, progress fits |
| `qa/evidence/fixed-project-820.png` | Project overview at 820, progress, team and details fit |
| `qa/evidence/fixed-project-390.png` | Project overview at 390 |
| `qa/evidence/fixed-project-client-1440.png` | Client project overview, no Manage and no archive row |
| `qa/evidence/fixed-project-archived-owner-1440.png` | Archived project as owner |
| `qa/evidence/fixed-project-archived-client-404.png` | Client 404 for a hidden archived project |
| `qa/evidence/fixed-project-empty-client-1440.png` | Empty project, all six empty states |
| `qa/evidence/fixed-project-error.png` | Project overview failure with Team and details remaining |
| `qa/evidence/fixed-project-stale-banner.png` | Project overview stale refresh banner |
| `qa/evidence/fixed-project-nextup-scroll.png` | Next up with 10 milestones, internal scroll |
| `qa/evidence/fixed-project-edge-caps.png` | Edge project: empty next up and comments, capped my work |

The first pass evidence remains in `qa/evidence/overview-*.png` for comparison.

## Verification

- `bun run check`: 739 files, no diagnostics.
- `bunx nx run-many -t typecheck -p api,web`: both pass.
- `bunx nx run-many -t build -p api,web` with `VITE_API_URL=https://api.example.com`: both pass.
- API suite: 695 pass, 0 fail, 1694 expect calls.
- Web suite: 145 pass, 0 fail, 282 expect calls.
- Owner and client browser console: no errors or warnings on normal dashboard and project overview flows after a fresh session.

A stale 400 from a deleted temporary organization appeared once during the edge workspace teardown. It came from the test session still pointing at the deleted organization, not from the overview code, and disappeared after a fresh session.

## Conclusion

The fixed bento works as requested and every finding from the first pass is closed. The big card and the two small cards beside it share a bottom edge on both pages, at desktop and tablet. The attention tiles no longer truncate, the progress card fits its fixed row at 820 and 1280, the projects card uses two columns at tablet, and every capped list now states its real total.

The dashboard refreshes after a milestone write, a change request decision and a remote comment. The overview read models are covered by integration and unit tests. No product issue remains open in the retested scope.
