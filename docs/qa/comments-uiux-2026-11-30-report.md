# QA Report: Milestone Comments UI UX

Date: 30 Nov 2026
Branch: `feature/comments-uiux`
Commit tested: `2f161cb feat: remember the open milestone and tab per project`
Environment: local dev stack, web on `localhost:3000`, API on `localhost:3001`,
Chrome DevTools MCP, owner session and an isolated client session
Viewports: 1440x900 and 600x800

## Verdict

Release ready for the tested flows. No blocking defect was found.

The comment surface now behaves like Messages: replies open in a resizable side
panel, comment rows are message style, and activity rows stay centered. The
milestone list returns to full width when the detail closes, and the per project
memory reopens the last milestone on its last tab.

Two minor UX and copy issues were found (QA-CMT-001 and QA-CMT-002). Neither
blocks the feature. The remaining findings are pre-existing accessibility
warnings in shared primitives and two product decisions worth confirming. No
product code was changed in this pass. This is a report only.

## Scope

Reviewed and exercised:

- Full width milestone list when no milestone is selected
- Detail X on desktop and in the mobile sheet
- Milestone and tab memory across leaving and returning to the tab
- Per milestone tab memory when switching between milestones
- Closing the detail clears the reopen marker but keeps the tab memory
- Comments empty state, root composer, and posting a root
- Reply action and reply chip opening the thread panel
- Thread panel composer, reply posting, reply count, unread dot, read marking
- Resizable thread split, minimum and maximum, persistence across reload
- Side by side layout on a wide pane and overlay layout on a narrow pane
- Overlay on the mobile sheet
- Discussion search, opening the panel at a reply hit, and highlight
- Reply draft survival after closing and reopening the panel
- Deep link to a valid root and to a missing root
- Activity rows staying centered
- Realtime reply append between two users
- Console messages and failed network requests

## Approach

1. Code review of the route, selection memory, milestone page, detail panel,
   detail hooks, comments tab, timeline, row, thread, panel, composer, search,
   chip, element width hook, and draft store.
2. Automated checks: typecheck, Biome, the full web unit suite, and a clean
   production build.
3. Browser testing through Chrome DevTools at 1440x900 and 600x800, as the
   project owner and as the client, using the existing QA project
   `room-qa-1795772794`.
4. DOM measurements for the split constraints, overlay behaviour, centered
   activity rows, focus, and the stored memory.
5. Console and network inspection after the flows.

## Automated checks

| Check | Result |
|---|---|
| `bunx tsc --noEmit -p apps/web/tsconfig.json` | pass |
| `bunx biome check apps/web/src` | pass, 389 files |
| `bun test` in `apps/web` | 158 pass, 0 fail, 319 expect calls, 18 files |
| `nx run web:build --skip-nx-cache` | pass |

The 158 tests include 8 `selection-memory` tests added with the feature. The
unit suite does not render React components, so the UI flows were covered by
the browser pass below.

## Browser test matrix

| ID | Scenario | Result | Evidence |
|---|---|---|---|
| CMT-01 | Milestones tab with no selection | Pass | List width 1120px of the 1120px content area, no detail region |
| CMT-02 | Open a milestone on desktop | Pass | Split appears, list 34%, detail 66% |
| CMT-03 | Close with the detail X | Pass | URL loses `milestone` and `milestoneTab`, detail removed, list full width |
| CMT-04 | Return after an explicit close | Pass | Detail does not auto reopen, list stays full width |
| CMT-05 | Leave and return without closing | Pass | Last milestone and last tab restored |
| CMT-06 | Switch milestones | Pass | Each milestone opens on its own remembered tab (Comments vs Scope) |
| CMT-07 | Comments empty state | Pass | "No comments yet" with the docked composer |
| CMT-08 | Post a root comment | Pass | Row appears, count updates, announcement "Comment posted." |
| CMT-09 | Reply action opens the panel | Pass | URL `milestoneTab=comment:<root>`, panel opens, composer focused |
| CMT-10 | Panel split at wide pane | Pass | Timeline and panel side by side, separator present |
| CMT-11 | Drag the split to its limits | Pass | Panel stops at 55% (timeline 45%) and at 250px (timeline 65.659%) |
| CMT-12 | Reload with the split set | Pass | Split persisted as `{"comments":65.659,"thread":34.341}` |
| CMT-13 | Post a reply | Pass | Reply appears, chip changes to "1 reply View thread" |
| CMT-14 | Close and reopen the panel | Pass | Draft "Draft reply that should survive" is still in the composer |
| CMT-15 | Escape with the aside focused | Pass | Panel closes, URL returns to `milestoneTab=comments` |
| CMT-16 | Escape with the composer focused | Fail | Panel stays open, editor only blurs (QA-CMT-001) |
| CMT-17 | Search a reply | Pass | Panel opens on the root, reply scrolled into view and highlighted |
| CMT-18 | Deep link to a valid root | Pass | Panel opens on reload and the thread is shown |
| CMT-19 | Deep link to a missing root | Pass | Panel opens, API 404, panel closes, URL becomes `milestoneTab=comments` |
| CMT-20 | Overlay when the pane is below 640px | Pass | Detail 619px, aside parent `position: absolute`, timeline `inert` and `visibility: hidden` |
| CMT-21 | Overlay returns to side by side above 640px | Pass | Detail 675px, two handles, aside parent `position: static` |
| CMT-22 | Mobile sheet and comments overlay | Pass | Sheet 600px, aside 597px, timeline inert and hidden |
| CMT-23 | Close the thread, then the sheet | Pass | Comments tab remains, then the list returns and the URL clears |
| CMT-24 | Activity rows centered | Pass | Three activity rows, equal left and right gaps (68/68, 59/59, 74/74) |
| CMT-25 | Client sees an unread reply | Pass | Chip shows "1 reply 1 unread reply View thread" with a dot |
| CMT-26 | Owner receives the client reply | Pass | Chip becomes "2 replies", dot shows "1 unread reply" |
| CMT-27 | Owner opens the thread | Pass | Unread dot clears after the panel marks the thread read |
| CMT-28 | Focus return on close | Pass | Root row is focused after the panel closes |
| CMT-29 | Console and network | Pass with expected 404 | Only the intentional bogus comment deep link produced a 404 |

## Findings

### QA-CMT-001 (Minor, UX): Escape does not close the panel from the composer

When focus is in the thread composer and the reader presses Escape, the editor
loses focus but the panel stays open. With the aside itself focused, Escape
closes the panel correctly.

Evidence: after Escape from the composer, `panel: true` and
`document.activeElement` was `BODY`. After focusing the aside and pressing
Escape, `panel: false` and the URL returned to `milestoneTab=comments`.

Impact: a keyboard reader expects Escape to dismiss the panel from anywhere
inside it. The X and the chip still work, so this is not blocking.

Suggested fix: handle Escape in the editor, or capture it on the aside with
`onKeyDownCapture` and close when no mention popup is open.

### QA-CMT-002 (Minor, copy): "1 comments" pluralization

The discussion header renders `1 comments` when there is one root comment. The
string in `comment-search.tsx` is `{total} comments`. It should read
`1 comment` for a total of one. This copy existed in the old tab header, so it
is not a regression, but it is visible on the new surface.

### QA-CMT-003 (Minor, code hygiene): unused production export

`rememberMilestoneTab` in `selection-memory.ts` is only used by its unit test.
The production path uses `rememberOpenMilestone`, which updates both the marker
and the tab. This is dead production code, not a user-facing bug.

### QA-CMT-004 (Product decision): auto reopen is desktop only

The memory restores the last milestone on a desktop entry with no selection. On
a narrow screen it does not, because it would auto open the full screen sheet
and hide the list the reader just returned to. Tapping a milestone still resumes
its remembered tab. Confirm this is the intended split.

### QA-CMT-005 (Product decision): a direct milestone link resets the tab memory

A link such as `?milestone=<id>` with no `milestoneTab` opens Overview and writes
Overview into that milestone's remembered tab. The row click and notification
paths use or keep the remembered tab, so this only affects links that omit the
tab, such as the project overview recent comments card. Confirm that resetting
to Overview is acceptable for those links.

### QA-CMT-006 (Existing, accessibility): focusable tooltip warnings

The console shows 26 warnings of the form `<Focusable> child must be focusable`
on the owner page. They come from `TooltipTrigger` wrapping toolbar buttons in
`editor-toolbar-primitives.tsx` (the comment toolbar) and `sidebar.tsx`, not
from the new comments code. The shared toolbar primitive does not forward
`tabIndex`. This is pre-existing and affects every composer that uses the
toolbar.

### QA-CMT-007 (Existing, accessibility): form fields without id or name

The console reports 13 form fields without an `id` or `name` on the owner page.
This is a broad existing pattern in the app, not introduced by this feature.

### QA-CMT-008 (Existing, accessibility): unnamed mobile milestone sheet

Opening the milestone detail as a sheet produced the warning `A dialog must
have a title for accessibility`. The sheet's content has the milestone title,
but the dialog element itself has no `aria-label` or `aria-labelledby`. This is
a shell issue, not a comments issue, but it affects the mobile detail.

### QA-CMT-009 (Expected): one 404 console error

The bogus comment deep link test intentionally requested a missing thread. The
404 is the expected answer and the panel closed correctly. No other network
failure was recorded.

## Code review notes

- No `any`, `console.log`, em dash, standalone CSS, or direct color was found in
  the changed files.
- Every changed file is under the 500 line target.
- The URL contract is unchanged: `?milestoneTab=comment:<rootId>` still works
  for existing notification links.
- No API, schema, migration, or notification change was made.
- The resizable panel constraints are enforced by the library and verified in
  the browser: timeline minimum 42%, panel minimum 250px, panel maximum 55%.
- The overlay path sets the timeline to `inert` and `visibility: hidden`, so
  the keyboard cannot reach the covered content.
- The memory key is per organization and project:
  `handoff:milestone-memory:<orgSlug>:<projectSlug>`.
- A 404 for a remembered milestone closes the pane through the detail panel,
  which also clears the reopen marker.

## Not exercised

- Archived project comments. The archived QA projects have no milestones, so
  the read only notice and the hidden reply actions were verified by code review
  only.
- A role that can read but not comment. The QA setup has an owner, a member and a
  client, and the client can comment.
- A deleted root that still has replies. The code keeps the reply chip on a
  deleted root and the panel shows the deleted notice; this was verified by
  reading the code, not by deleting the test root.
- A status change activity row specifically. The pass saw change request
  activity rows, which use the same centered component.
- The search error state and the comments load error state under a forced
  network failure.

## Test data created

The browser pass created the following rows in the QA project
`room-qa-1795772794`, milestone `QA Due today review`:

- Root comment: "QA comment for thread panel test"
- Owner reply: "Draft reply that should survive"
- Client reply: "Client reply for unread dot test"

These are test rows in the QA workspace. They were left in place for the
follow-up pass.

## Recommendation

Ship the feature after the two minor follow-ups:

1. Make Escape close the panel from the composer (QA-CMT-001).
2. Fix the "1 comments" pluralization (QA-CMT-002).

The pre-existing accessibility warnings (QA-CMT-006 to QA-CMT-008) should be
handled in a separate shell and toolbar pass, not in this feature. Confirm the
two product decisions (QA-CMT-004 and QA-CMT-005) before the next release.
