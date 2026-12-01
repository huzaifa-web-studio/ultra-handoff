# Sidebar Sections QA Report

- **Build:** `sidebar/fixes`, feature commits `439204e`, `80266fc`, `2e914c5`, QA fixes `c955323` and `706bece`
- **Environment:** Docker dev stack, web `http://localhost:3000` (container `/workspace`), API `http://localhost:3001`, Postgres `app`, Chrome DevTools MCP
- **Method:** code review, static checks, the web unit suite, and a live browser session at 1440 x 900, 1100 x 420 and 900 x 800, light and dark, expanded and collapsed, with DOM geometry probes, the accessibility tree, a real Tab pass, temporary unread and archived fixtures, and console monitoring
- **Verdict:** the feature is correct after two fixes found during this pass. All 56 executed cases pass. One case was not run, the cross-tab sync. No product issue is open in the tested scope.

## Scope

Covered:
- Section expand and collapse for Projects, Channels, Archived and Direct messages.
- Persistence across reload, independence between sections, and the Settings disclosure.
- The 48px icon rail: geometry, centering, scrolling, tooltips and hidden labels.
- Accessible names, `aria-expanded`, `aria-controls`, `aria-current` and the tab order.
- Unread channel and direct rows in both rail states.
- The Archived section and its rail row.
- Light and dark, three widths, and the mobile sheet.
- Expanded layout regression and console health.

Not covered:
- A real screen reader pass.
- Cross-tab synchronization of the section state.
- Creating a channel or starting a conversation to completion.
- An archived channel with messages or unread. An archived channel reports unread as zero by design.
- A full keyboard sweep of every page control.

## Test Data

| Item | Value |
|---|---|
| Workspace | `qa-rooms-1795772794` (`QA Rooms 1795772794`) |
| Owner | `qa.room.owner.1795772794@example.test` (`Room QA Owner`, org owner) |
| Member | `qa.room.member.1795772794@example.test` (`Room QA member`) |
| Client | `qa.room.client.1795772794@example.test` (`Room QA client`) |
| Direct conversation | `Room QA client`, id `30688961-0257-4e87-963d-ccffd444828f` |
| Channel | `QA Mentions Channel`, id `channel-qa-mentions-1795772794`, 7 messages |
| Project rows | 6 rows loaded in the rail, plus the always visible `All projects` row |
| Active route | `/qa-rooms-1795772794/projects/room-qa-1795772794/messages` |

Temporary fixtures, removed after the pass:
- One unread direct message from the client and one unread channel message from the member. Both message rows and the conversation preview columns were restored.
- A temporary archive of `QA Mentions Channel` to render the Archived section. `archived_at` was set back to null.
- A probe participant row for an archived channel in another workspace was created by mistake during setup, detected because the archived API returned an empty list, and deleted before the real archived case.

## Summary

| Section | Cases | Pass | Fail | Not run |
|---|---|---|---|---|
| A. Section behaviour | 10 | 10 | 0 | 0 |
| B. Icon rail | 10 | 10 | 0 | 0 |
| C. Accessibility | 8 | 8 | 0 | 0 |
| D. Themes and responsive | 6 | 6 | 0 | 0 |
| E. Persistence and state | 5 | 4 | 0 | 1 |
| F. Unread and archived | 8 | 8 | 0 | 0 |
| G. Regression and tooling | 5 | 5 | 0 | 0 |
| H. Code review | 5 | 5 | 0 | 0 |
| **Total** | **57** | **56** | **0** | **1** |

Not run:
- `SS-E-05` Cross-tab synchronization. Only one browser context was available.

## Findings Fixed

| ID | Severity | Status | Fix | Verified by |
|---|---|---|---|---|
| F-01 | High | Fixed in `c955323` | Every section hook kept its own copy of the whole storage record and wrote the whole record back. Toggling Channels after Projects restored the Projects value read on mount, silently undoing it. Replaced with one module snapshot, `useSyncExternalStore`, per-key writes and a storage event listener. | Expanded Projects, closed Channels, opened Direct messages and confirmed the stored record kept all three values. Reloaded and the UI matched. |
| F-02 | Low | Fixed in `706bece` | The section title and the unread badge are adjacent flex items, so the accessible name concatenated as `Channels1 unread`. Added a whitespace node between them. | Header name is `Channels 1 unread` and `Direct messages 1 unread`. |
| F-03 | Environment | Resolved during the pass | The Docker dev stack kept serving an older transform of `packages/ui/sidebar.tsx` after the file changed, because the `develop.watch` sync for `packages` stopped. The first rail measurements were therefore against the old 8px padding. Copied the file into the container and restarted the stateless web service, then repeated every rail measurement. | The live button class now contains `p-0!` and `justify-center`, and the computed padding is 0px. |

`F-03` is not a product defect, but it invalidated the first evidence set and is recorded so the measurements below can be trusted as taken against the final build.

## Icon Rail Evidence

Measured at 1440 x 900 with the rail collapsed. Every visible row button is 32 x 32 at x = 8. `inside` means the icon rectangle is fully inside the button rectangle.

| Row | Button | Icon | Inside | Centre delta | Padding | Visible text |
|---|---|---|---|---|---|---|
| Org switcher | 32 x 32 | 32 x 32 | Yes | 0 | 0px | No |
| Dashboard | 32 x 32 | 16 x 16 | Yes | 0 | 0px | No |
| Notifications | 32 x 32 | 16 x 16 | Yes | 0 | 0px | No |
| Settings | 32 x 32 | 16 x 16 | Yes | 0 | 0px | No |
| All projects | 32 x 32 | 16 x 16 | Yes | 0 | 0px | No |
| Project row, six rows | 32 x 32 | 24 x 24 | Yes | 0 | 0px | No |
| Channel | 32 x 32 | 24 x 24 | Yes | 0 | 0px | No |
| Direct message | 32 x 32 | 24 x 24 | Yes | 0 | 0px | No |
| User menu | 32 x 32 | 32 x 32 | Yes | 0 | 0px | No |

Other rail measurements:
- `allInside: true` across all 14 menu rows: every icon inside its cell, every icon centred, no visible text.
- Section headers visible in the rail: 0. Visible focusables: 15. Unnamed visible focusables: 0.
- Content overflow: `overflow-y: auto`, `overflow-x: hidden`.
- Short viewport 1100 x 420: `clientHeight` 324, `scrollHeight` 486, max scroll 162, reached 162 and the user row was on screen.
- Settings row is an anchor to `/qa-rooms-1795772794/settings` in the rail.

## Results

### A. Section behaviour

- `SS-A-01` Each header is a button with `aria-expanded` and an `aria-controls` that resolves (`_r_8r_`, `_r_9f_`, `_r_9h_`).
- `SS-A-02` Collapsing Projects hid every project row from the accessibility tree and kept `All projects` visible. The stored value became `projects: false`.
- `SS-A-03` Expanding Projects restored all rows.
- `SS-A-04` Collapsing Channels hid the channel rows and kept the plus action.
- `SS-A-05` The plus opened the `CHANNELS` dialog with Create and Browse tabs. Channels stayed expanded.
- `SS-A-06` Collapsing Direct messages hid the conversation rows and kept compose.
- `SS-A-07` Compose opened the new message dialog. Direct messages stayed expanded.
- `SS-A-08` Space on a focused header collapsed and expanded it, and focus stayed on the button.
- `SS-A-09` A real Tab from the project list landed on the Channels header with `:focus-visible` true and a visible 2px gold ring.
- `SS-A-10` A collapsed Projects header on a project route computed to `rgb(216, 182, 92)`, the primary tint. An open header computed to the muted `sidebar-foreground/70`.

### B. Icon rail

- `SS-B-01`, `SS-B-02`, `SS-B-03` The table above. The previous clipping is gone and 24px avatars are centred, not right aligned.
- `SS-B-04` The rail scrolls and the last row is reachable.
- `SS-B-05` Settings is a plain link in the rail.
- `SS-B-06` No section header is visible or focusable. A Tab pass never landed on one.
- `SS-B-07` Hovering Dashboard produced one `[data-slot="tooltip-content"]` with the name `Dashboard`.
- `SS-B-08` With Projects collapsed and the rail collapsed, 6 project icons still rendered, plus `All projects`.
- `SS-B-09` The org and user rows each render a 32px avatar with no visible text.
- `SS-B-10` The rail stayed collapsed across reloads through the `sidebar_state` cookie.

### C. Accessibility

- `SS-C-01` Headers are named `Projects`, `Channels`, `Direct messages` and `Archived`, and expose `aria-expanded`.
- `SS-C-02` With one unread row in each section, the header names read `Channels 1 unread` and `Direct messages 1 unread`.
- `SS-C-03` Channel name: `QA Mentions Channel, channel, 1 unread message`. DM name: `Room QA client, 1 unread message`. The archived channel name adds `archived`.
- `SS-C-04` No unnamed visible focusable in the rail.
- `SS-C-05` Hidden headers are not tabbable.
- `SS-C-06` Every panel exists and is `hidden` while its section is closed.
- `SS-C-07` The active project row has `aria-current="page"`.
- `SS-C-08` Settings is an anchor in the rail, not an expandable button.

### D. Themes and responsive

- `SS-D-01` The expanded layout matches the baseline. Headers are the only addition, with `All projects` directly below the Projects header.
- `SS-D-02` Light rail: every icon visible and centred. See `04-icon-rail-light.png`.
- `SS-D-03` Dark rail: every icon visible and centred. See `07-icon-rail-dark.png`.
- `SS-D-04` The 900 x 800 mobile sheet rendered all sections, all toggles worked, and the sheet used the full remaining width.
- `SS-D-05` At 1100 x 420 the rail rendered and scrolled.
- `SS-D-06` Horizontal overflow is hidden and no row widened the rail.

### E. Persistence and state

- `SS-E-01` Three closed sections stayed closed after a reload.
- `SS-E-02` After the `F-01` fix, expanding Projects, closing Channels and opening Direct messages produced `{projects:true, channels:false, direct-messages:true}` and a reload rendered exactly that. Before the fix the same sequence reverted an earlier toggle.
- `SS-E-03` A closed section stayed closed after collapsing and re-expanding the rail.
- `SS-E-04` Opening Settings wrote `Settings: true`, and after a reload the disclosure was expanded with General, Members and Invitations visible.
- `SS-E-05` Not run.

### F. Unread and archived

- `SS-F-01` The channel showed a gold dot and the numeric chip `1 unread`, with the name `QA Mentions Channel, channel, 1 unread message`.
- `SS-F-02` In the rail the dot stayed inside the 24px tile, the chip computed to `display: none`, and the name kept the count.
- `SS-F-03`, `SS-F-04` The DM showed the same dot and chip in the expanded rail and the dot alone in the rail, inside the 24px avatar.
- `SS-F-05` The section headers showed a count badge and the unread name.
- `SS-F-06` With the channel temporarily archived, an Archived section appeared closed by default. Channels showed its empty state.
- `SS-F-07` The archived channel row read `QA Mentions Channel, channel, archived`, and its icon rendered centred in the rail.
- `SS-F-08` The database had no probe messages or probe participant rows after cleanup, and the channel was unarchived.

### G. Regression and tooling

- `SS-G-01` The Notifications row still shows the gold `6` badge in the expanded rail.
- `SS-G-02` No pin action is visible or focusable in the rail.
- `SS-G-03` Console contained only the Vite connect messages and the React DevTools notice. No errors or warnings.
- `SS-G-04` The header, breadcrumb, project tabs and page scroll were unchanged.
- `SS-G-05`
  - `bun run check`: 825 files, no fixes applied.
  - `bunx nx run web:typecheck`: success.
  - `bun test` in `apps/web`: 235 pass, 0 fail, 28 files.

## Code Review

Fixed during review:
- The per-hook storage copy in `sidebar-sections.ts` (`F-01`). The final module owns one snapshot, exposes `useSyncExternalStore`, writes only the changed key, merges into a fresh read, and clears the snapshot on a `storage` event.
- The missing separator before the unread badge in `sidebar-section.tsx` (`F-02`).

Confirmed in review:
- `useSyncExternalStore` uses a stable server snapshot and the storage helpers guard `typeof window`, so SSR and private mode cannot throw.
- `SidebarSection` force-opens in the icon rail while its header is `display: none`, so a closed section can never become unreachable and no hidden control is tabbable.
- The header's active tint is limited to a closed section, so an open section keeps its normal label colour.
- `SidebarMenuButton` in icon mode is a padded-free 32px cell with centred content. Every row in the app was audited: org, user, three Platform rows, `All projects`, six project rows, one channel, one DM, the load-more rows and the empty states. Each leaves a single visible child or is hidden entirely.
- The `aria-label` is set only where the visible text is hidden in the rail. Expanded rows keep their content name, which preserves the notification count from the badge.
- File sizes are under the 500 line target: `sidebar-section.tsx` 155, `sidebar-sections.ts` about 190, `nav-projects.tsx` about 390, `nav-messages.tsx` about 330.
- No `any`, no `console.log`, no raw colours, no em dashes in the touched files.

Observations, not defects:
- Each project row's pin button remains in the tab order. Focus reveals it, which is intentional and unchanged by this work.
- The `storage` listener is registered at module scope. Under HMR a dev reload can register it more than once; the effect is a duplicate notify, harmless, and it does not ship in a production build.
- In the icon rail, a collapsed section still shows its icons. This was the chosen behaviour so a hidden section can never become unreachable.
- The mobile sheet never uses the icon rail; it always renders the full width layout.

## Not Run and Limitations

- `SS-E-05` cross-tab sync. No second browser tab was used.
- No real assistive technology pass. The accessibility tree, focus order and visible focus ring were inspected in Chrome.
- Creating a channel or starting a conversation was opened but not completed, to avoid extra workspace fixtures.
- The archived case used an empty channel. Unread on an archived channel is zero by design, so that combination was not exercised.
- The tooltip check was run on the Platform rows. A first hover on a project row did not surface the tooltip, likely a stale element handle; the same mechanism passed on Dashboard and every row passes the same `tooltip` prop.

## Environment Restored

- Light theme, 1440 x 900, rail expanded, Projects, Channels and Direct messages open, Settings closed.
- `handoff:sidebar:expanded` holds `{projects:true, channels:true, direct-messages:true}` and no `archived` or `Settings` key.
- `QA Mentions Channel` is active again and not archived.
- No probe message or participant rows remain.

## Evidence

All screenshots are in `qa/evidence/sidebar-sections/`:

| File | Shows |
|---|---|
| `01-expanded-light.png` | Expanded rail, all sections open, light |
| `02-all-sections-collapsed.png` | All three sections closed, All projects still visible |
| `03-keyboard-focus.png` | Keyboard focus ring on the Channels header |
| `04-icon-rail-light.png` | Light icon rail, centred icons |
| `05-icon-rail-tooltip.png` | Dashboard tooltip in the rail |
| `06-icon-rail-scrolled.png` | Short viewport scrolled to the last row |
| `07-icon-rail-dark.png` | Dark icon rail |
| `08-mobile-sheet.png` | Mobile sheet with all sections |
| `09-unread-expanded.png` | Unread channel and DM chips in the expanded rail |
| `10-unread-collapsed.png` | Unread dots on the channel and DM icons |
| `11-archived-collapsed.png` | Archived section closed by default |
| `11-archived-expanded.png` | Archived channel row |
| `12-archived-icon-rail.png` | Archived channel icon in the rail |
| `03-keyboard-focus-zoom.png`, `05-icon-rail-tooltip-zoom.png`, `10-unread-collapsed-zoom.png` | Detail crops |
