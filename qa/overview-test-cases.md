# Overview Pages Test Cases

**Feature:** Workspace dashboard and project overview bento
**Branch:** `feature/overveiw-uiux`
**Commit under test:** `46ccdc0` (`feat: add workspace dashboard and project overview`)
**Date:** 30 Nov 2026
**Author:** QA pass with OpenCode (`sqa-engineer` skill)
**Environment:** Live dev stack, web `http://localhost:3000`, API `http://localhost:3001`, Postgres `app`, Mailpit `http://localhost:8025`

## Scope

Covered:
- The personal dashboard at `/:orgSlug`.
- The project overview tab at `/:orgSlug/projects/:projectSlug`.
- Both new overview reads (`GET /orgs/:orgSlug/overview` and `GET /orgs/:orgSlug/projects/:projectId/overview`).
- The fixed row bento, card alignment, internal scrolling and empty, loading and error states.
- Owner and client roles, archived projects and a workspace with no projects.
- Responsive widths, light and dark themes, keyboard and screen-reader semantics.

Not covered:
- Email and push delivery.
- File uploads and attachments.
- Full history pagination on the milestone list.
- A complete screen-reader pass with a real assistive technology.
- Cross-device timezone changes during a session.

## Test data

| Item | Value |
|---|---|
| Workspace | `qa-rooms-1795772794` (`QA Rooms 1795772794`) |
| Owner | `qa.room.owner.1795772794@example.test` (`Room QA Owner`, org owner, project owner) |
| Member | `qa.room.member.1795772794@example.test` (`Room QA member`, org member, project member) |
| Client | `qa.room.client.1795772794@example.test` (`Room QA client`, org member, project client) |
| Main project | `Room QA Project 1795772794`, slug `room-qa-1795772794`, 3 members, 10 milestones |
| Empty project | `Room QA Retest Empty 1795772794`, slug `room-qa-retest-empty-1795772794`, no milestones |
| Archived project | `Room QA Retest Pre 1795772794`, slug `room-qa-retest-pre-1795772794` |
| Empty workspace | `QA Overview Empty 1795772794`, slug `qa-overview-empty-1795772794`, no projects |
| Seed milestones | 1 overdue, 1 due today, 1 blocked, 1 in testing, 1 ready, 2 in development, 2 in review, 1 done, 1 cancelled, 1 undated |
| Seed change request | `QA change request on ready milestone` on `QA Ready upcoming` |
| Seed comments | One on `QA Ready upcoming`, one on `QA Testing soon` with a long preview |

The QA workspace is a fixture. The milestones, change request, comments and empty workspace were created for this pass. No existing account, project or workspace was modified.

## A. Dashboard layout and cards

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| OV-D-01 | Bento row unit is fixed | 1440 x 900, owner | Open the dashboard, inspect the grid | `grid-auto-rows` is 288px, gap 16px, 12 columns at xl | High | Layout |
| OV-D-02 | Big card and two small cards share a bottom edge | Dashboard has at least 5 assignments | Measure My work, Needs attention and Recent activity | My work is 592px tall; the two small cards are 288px each and their bottoms equal My work's bottom | Critical | Layout |
| OV-D-03 | Second block shares a bottom edge | 6 active projects | Measure Projects, Upcoming and Messages | Projects is 592px; Upcoming and Messages are 288px each and all three end on the same line | Critical | Layout |
| OV-D-04 | My work lists the viewer's open milestones | Owner assigned to 5 milestones | Open the dashboard | Exactly the 5 owner-assigned open milestones appear, overdue first, then due date, then undated | Critical | Functional |
| OV-D-05 | My work excludes done, cancelled and other people's work | Seed data has done, cancelled and member assignments | Inspect My work | Done, cancelled and member-only milestones are absent | High | Functional |
| OV-D-06 | My work empty state | Client with no assignments | Open the dashboard as the client | Centered "Nothing assigned to you right now." with a Browse projects action | High | Empty state |
| OV-D-07 | My work scrolls beyond the visible rows | More than 8 assignments | Inspect the card body | The body scrolls, the header stays fixed, the page does not grow | Medium | Layout |
| OV-D-08 | Needs attention counts | Overdue 1, blocked 1, in review 2, changes 1 | Open the dashboard | Four tiles show 1, 1, 2, 1 with the correct hints | Critical | Functional |
| OV-D-09 | Needs attention all clear | No overdue, blocked, review or change requests | Open the dashboard | A success All clear state replaces the four tiles | Medium | Empty state |
| OV-D-10 | Recent activity rows | 4 unread notifications | Open the dashboard | Newest first, unread dot and unread screen-reader text, relative time, View all link | High | Functional |
| OV-D-11 | Recent activity empty | User with no notifications | Open the dashboard | "You are all caught up." empty state | Medium | Empty state |
| OV-D-12 | Project cards content | 6 active projects | Inspect Your projects | Each card shows logo or initials, name, role, progress, done count, member count, updated time | High | Functional |
| OV-D-13 | Project progress math | Main project has 10 milestones, 1 cancelled, 1 done | Inspect the main project card | "1 of 9 milestones done", 11%, cancelled excluded from the denominator | Critical | Data |
| OV-D-14 | Archived projects excluded | 2 archived projects exist | Inspect Your projects | Only active projects appear; the badge equals the active count | High | Functional |
| OV-D-15 | Project unread dot | A project has unread notifications | Inspect the card | Gold dot with an accessible unread count | Medium | Accessibility |
| OV-D-16 | Upcoming order | Due today, tomorrow, +2, +3, +9 | Inspect Upcoming | Sorted by due date, overdue and undated excluded, project name and due label shown | High | Functional |
| OV-D-17 | Upcoming empty | No future due dates | Open a workspace with no dated milestones | "Nothing due soon." empty state | Medium | Empty state |
| OV-D-18 | Messages summary | No direct or channel unread | Inspect Messages | "You are all caught up." with an Open messages action | Medium | Empty state |
| OV-D-19 | Messages unread summary | Unread direct and channel messages | Open the dashboard | Big total, Direct and Channels breakdown, Open link | Medium | Functional |
| OV-D-20 | Header identity | Owner signed in | Open the dashboard | Greeting with first name, workspace name, long date in day month year order | Medium | Functional |
| OV-D-21 | New project action | Owner or admin | Inspect the header | New project is present and opens the project dialog | High | Functional |
| OV-D-22 | No create action for a client | Client signed in | Inspect the header | No New project button | High | Permission |
| OV-D-23 | Getting started for an empty workspace | Owner in a workspace with no projects | Open the dashboard | Three steps and Create your first project replace the bento | High | Empty state |
| OV-D-24 | No horizontal overflow | 390, 820, 1280, 1440, 1920 | Inspect document scroll width | `scrollWidth` equals `clientWidth` at every width | High | Responsive |

## B. Project overview layout and cards

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| OV-P-01 | Two bento blocks align | Main project at 1440 | Open the Overview tab, measure all six cards | Next up and Recent comments are 592px tall; the two small cards beside each are 288px each and share the same bottom edge | Critical | Layout |
| OV-P-02 | Next up rows | 7 scheduled open milestones | Inspect Next up | Overdue first, then nearest due date, status badge, due label, link to the milestone | High | Functional |
| OV-P-03 | Next up empty | Project with no milestones | Open the empty project | "No scheduled milestones." with an explanation | Medium | Empty state |
| OV-P-04 | Next up scroll | More than 8 scheduled milestones | Inspect the card body | Body scrolls, header stays fixed | Low | Layout |
| OV-P-05 | Delivery progress values | 10 milestones, 1 cancelled, 1 done | Inspect Delivery progress | 11%, "1 of 9 milestones done", legend counts match the seed data | Critical | Data |
| OV-P-06 | Progress legend | Mixed statuses | Inspect the legend | Only non-zero statuses plus cancelled; each has a colour dot, label and count | High | Functional |
| OV-P-07 | Progress change request row | 1 open change request | Inspect the bottom of the card | "1 open change request" and an Open milestones link | High | Functional |
| OV-P-08 | Progress empty | Project with no milestones | Open the empty project | "No active milestones yet." with Open milestones | Medium | Empty state |
| OV-P-09 | My work here rows | Owner assigned to 5 project milestones | Inspect My work here | The 5 project assignments appear, overdue first, with a Milestones header link | High | Functional |
| OV-P-10 | My work here empty | Client with no assignments | Open the main project as the client | "Nothing assigned to you here." centered | Medium | Empty state |
| OV-P-11 | Recent comments rows | 2 comments | Inspect Recent comments | Author, milestone, two-line preview clamp, relative time, link to the milestone | High | Functional |
| OV-P-12 | Recent comments empty | Project with no comments | Open the empty project | "No comments yet." | Medium | Empty state |
| OV-P-13 | Team roles | 3 members | Inspect Team | Count, avatar stack, role summary "1 owner, 1 member, 1 client" | High | Functional |
| OV-P-14 | Team manage action | Owner or admin on an active project | Inspect Team | Manage is present and opens the members dialog | High | Permission |
| OV-P-15 | Team manage hidden for a client | Client signed in | Inspect Team | No Manage action | High | Permission |
| OV-P-16 | Team manage hidden when archived | Archived project | Inspect Team | No Manage action | High | Permission |
| OV-P-17 | Project details fields | Active project, owner | Inspect Project details | Status, role, created, updated, members, archive visibility | High | Functional |
| OV-P-18 | Archive visibility hidden for a client | Client signed in | Inspect Project details | No While archived row | Medium | Permission |
| OV-P-19 | Project header and tabs unchanged | Any project | Inspect the workspace header and tabs | Identity, status, role, pin, tabs and Messages dot still render | Medium | Regression |
| OV-P-20 | Overview error state | Overview request fails | Force the request to fail | A single error panel with Try again; Team and details remain | Medium | Failure |

## C. Responsive and themes

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| OV-R-01 | 1920 wide | 1920 x 1080 | Open the dashboard and project overview | Cards remain aligned, content readable, no horizontal overflow | Medium | Responsive |
| OV-R-02 | 1280 wide | 1280 x 800 | Open both pages | 12 column bento, big and small cards aligned, no horizontal overflow | High | Responsive |
| OV-R-03 | 820 tablet | 820 x 1180 | Open both pages | 2 column grid, big card full width, small cards paired, no horizontal overflow | High | Responsive |
| OV-R-04 | 390 mobile | 390 x 844, touch | Open both pages | Single column, cards size to content, header and tabs usable, no horizontal overflow | High | Responsive |
| OV-R-05 | Light theme | System light | Open both pages | Tokens render correctly, text and status contrast hold | High | Visual |
| OV-R-06 | Dark theme | System dark | Open both pages | Tokens render correctly, no light surfaces or unreadable text | High | Visual |

## D. Accessibility

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| OV-A-01 | Card headings and regions | Dashboard open | Inspect the accessibility tree | Each card is a named region and its heading is level 2 | High | Accessibility |
| OV-A-02 | Project progress bar semantics | Dashboard open | Inspect the project progress bar | `role=progressbar`, min 0, max 100, current value and a descriptive label | High | Accessibility |
| OV-A-03 | Stacked status bar semantics | Project overview open | Inspect the status bar | `role=img` with a text summary of the status counts | High | Accessibility |
| OV-A-04 | Keyboard reachability | Dashboard and project overview | Tab through the page | Every card link, header action and row is reachable with a visible focus ring | High | Accessibility |
| OV-A-05 | Status is not colour only | Any card | Inspect status badges and overdue labels | Text plus icon communicates every state | High | Accessibility |
| OV-A-06 | Unread dot has text | Project card with unread | Inspect the dot | Decorative dot plus a screen-reader unread count | Medium | Accessibility |
| OV-A-07 | Empty states have an action | Empty card | Inspect the empty state | The action is a real link or button with a visible label | Medium | Accessibility |
| OV-A-08 | Scrollable bodies are usable | Card with overflow | Tab into the rows | Focus enters the rows and the container scrolls without trapping focus | Medium | Accessibility |

## E. Permissions and edge cases

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| OV-E-01 | Owner sees the whole workspace | Owner signed in | Open the dashboard | All visible projects and workspace counts are shown | Critical | Permission |
| OV-E-02 | Client sees only their projects | Client signed in | Open the dashboard | Only the 2 client projects appear; no create action | Critical | Permission |
| OV-E-03 | Client sees shared attention | Client signed in | Inspect Needs attention | In review 2 and Changes 1, own overdue and blocked 0 | High | Permission |
| OV-E-04 | Archived project is read only | Open an archived project as owner | Inspect the header and cards | Archived banner, restore action, no Manage, archived status, while archived row | High | Functional |
| OV-E-05 | Archived project excluded from dashboard | Archived projects exist | Open the dashboard | Archived projects absent from Your projects and active count | High | Functional |
| OV-E-06 | Project with no milestones | Open the empty project | Inspect all six cards | Every card shows its empty state, no zero percent bar | High | Empty state |
| OV-E-07 | Workspace with no projects | Open the empty workspace | Inspect the page | Getting started replaces the bento | High | Empty state |
| OV-E-08 | No assignments | Client or unassigned user | Open the dashboard | My work empty, attention and other cards still render | Medium | Empty state |
| OV-E-09 | All clear attention | No open attention items | Open the dashboard | All clear success state | Medium | Empty state |
| OV-E-10 | Due today is not overdue | Milestone due today | Inspect My work and Upcoming | "Due today", not "Overdue" | High | Edge case |
| OV-E-11 | Overdue copy and tone | Milestone 3 days late | Inspect My work and Next up | "Overdue by 3 days" in the danger tone | High | Edge case |
| OV-E-12 | Timezone day is consistent | Viewer timezone reported | Compare counts with row labels | The API `today` and the client labels agree | High | Data |
| OV-E-13 | Long text | Long project and milestone names, long comment | Inspect cards | Names truncate with a title; the comment clamps to two lines | Medium | Edge case |
| OV-E-14 | Removed member and outsider | Removed client or outsider | Open the project and overview routes | 404, no project or overview data | Critical | Security |

## F. Data, cache and failure states

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| OV-F-01 | Dashboard caps are honest | More than 8 projects, more than 20 assignments | Inspect counts and lists | Lists cap, totals remain real, footnotes or links explain the cap | Medium | Data |
| OV-F-02 | Upcoming cap is explained | More than 5 upcoming milestones | Inspect Upcoming | The badge or copy does not imply the list is complete | Low | Data |
| OV-F-03 | Dashboard refreshes after a milestone write | Dashboard open, then create a milestone | Return to the dashboard within 15 seconds | My work, Upcoming, attention and project progress include the new milestone | High | Cache |
| OV-F-04 | Dashboard refreshes after a change request decision | Dashboard open, then accept a request | Return to the dashboard within 15 seconds | Changes tile and project progress reflect the decision | High | Cache |
| OV-F-05 | Project overview refreshes on realtime | Overview tab open as owner | Change a milestone as another user | Counts, next up, my work and comments update without a reload | Medium | Realtime |
| OV-F-06 | Overview failure keeps independent cards | Overview request fails | Load the dashboard | Recent activity and Messages still render; only overview cards show the error | Medium | Failure |
| OV-F-07 | Stale refresh banner | Overview refresh fails after a success | Trigger a failed refetch | Last data stays visible with a warning strip | Medium | Failure |
| OV-F-08 | 403 and 404 do not retry | No access or missing project | Open the route | A single access or not-found answer, no retry loop | High | Failure |

## G. Regression and console

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| OV-G-01 | Existing project pages | Any project | Open Milestones, Messages and Settings | Pages still load and their tabs still work | High | Regression |
| OV-G-02 | Existing dashboard links | Dashboard open | Click a milestone, a project card and View all | Each navigates to the correct route | High | Regression |
| OV-G-03 | Console health | Normal dashboard and project overview use | Inspect the console | No React, runtime or network errors | Medium | Regression |
| OV-G-04 | Static checks | Clean checkout | Run Biome, typecheck and both builds | All pass | Medium | Regression |
