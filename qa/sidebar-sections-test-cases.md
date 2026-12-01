# Sidebar Sections Test Cases

**Feature:** Collapsible Projects, Channels, Archived and Direct messages sections, and the icon rail
**Branch:** `sidebar/fixes`
**Commits under test:** `439204e` (`feat(sidebar): make projects, channels and direct messages collapsible`), `80266fc` (`fix(sidebar): keep channel and direct rows readable in the icon rail`), `2e914c5` (`fix(ui): stop clipping row icons in the collapsed sidebar rail`), with QA fixes `c955323` and `706bece`
**Date:** 1 Dec 2026
**Author:** QA pass with OpenCode (`sqa-engineer` skill)
**Environment:** Docker dev stack, web `http://localhost:3000` (container `/workspace`), API `http://localhost:3001`, Postgres `app`, Chrome DevTools MCP

## Scope

Covered:
- Section expand and collapse for Projects, Channels, Archived and Direct messages.
- Collapse persistence across reload, independence between sections, and the Settings disclosure.
- The 48px icon rail: row geometry, centering, scrolling, tooltips and hidden labels.
- Accessible names, `aria-expanded`, `aria-controls`, `aria-current` and the tab order.
- Unread channel and direct rows in both rail states, including the numeric chip and the dot.
- The Archived section and its rail row.
- Light and dark themes, 1440, 1100 and 900 widths, and the mobile sheet.
- Expanded layout regression and console health.

Not covered:
- A real screen reader pass.
- Cross-tab synchronization of the section state.
- Creating a channel or starting a conversation to completion.
- An archived channel that has messages or unread, because an archived channel reports unread as zero by design.
- A full keyboard sweep of every control on the page.

## Test data

| Item | Value |
|---|---|
| Workspace | `qa-rooms-1795772794` (`QA Rooms 1795772794`) |
| Owner | `qa.room.owner.1795772794@example.test` (`Room QA Owner`, org owner) |
| Member | `qa.room.member.1795772794@example.test` (`Room QA member`) |
| Client | `qa.room.client.1795772794@example.test` (`Room QA client`) |
| Direct conversation | `Room QA client`, id `30688961-0257-4e87-963d-ccffd444828f` |
| Channel | `QA Mentions Channel`, id `channel-qa-mentions-1795772794`, 7 messages |
| Project rows | 6 rows loaded in the rail, plus the always visible `All projects` row |
| Main project | `Room QA Project 1795772794`, the route used for the active state cases |

Temporary fixtures, all removed after the pass:
- One unread direct message from the client and one unread channel message from the member, written directly to the QA workspace and deleted afterwards.
- A temporary archive of `QA Mentions Channel` to render the Archived section, restored afterwards.

## A. Section behaviour in the expanded rail

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-A-01 | Section header is a toggle | 1440 x 900, expanded rail | Inspect a section header | It is a button with `aria-expanded` and an `aria-controls` that resolves to an existing panel | Critical | Accessibility |
| SS-A-02 | Projects collapses, All projects stays | Projects open | Click Projects | Project rows are hidden, `All projects` stays visible, the chevron points right | High | Functional |
| SS-A-03 | Projects expands again | Projects closed | Click Projects | Every project row returns and the chevron points down | High | Functional |
| SS-A-04 | Channels section collapses | Channels open | Click Channels | Channel rows are hidden, the create action stays in the header | High | Functional |
| SS-A-05 | Create action does not toggle | Channels open | Click the plus action | The Channels dialog opens and `aria-expanded` stays true | High | Functional |
| SS-A-06 | Direct messages collapses | Direct messages open | Click Direct messages | Conversation rows are hidden, the compose action stays in the header | High | Functional |
| SS-A-07 | Compose action does not toggle | Direct messages open | Click compose | The new message dialog opens and `aria-expanded` stays true | High | Functional |
| SS-A-08 | Keyboard toggles a section | A section toggle focused | Press Space twice | The section collapses then expands, and focus stays on the toggle | High | Accessibility |
| SS-A-09 | Focus ring is visible | Keyboard focus on a toggle | Tab to a section toggle | A 2px gold focus ring surrounds the header | High | Accessibility |
| SS-A-10 | Active route tints a closed section | A project route open | Collapse Projects | The Projects header uses the primary (gold) colour while closed | Medium | Visual |

## B. Icon rail

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-B-01 | No row icon is clipped | Rail collapsed | Measure every visible row button and its first child | Each icon is fully inside its 32px button | Critical | Layout |
| SS-B-02 | Every row icon is centred | Rail collapsed | Compare the icon centre with the button centre | The delta is 0 for every row | Critical | Layout |
| SS-B-03 | No text leaks into the rail | Rail collapsed | Inspect each row for visible spans | No name, preview, time, state icon or count chip renders | High | Layout |
| SS-B-04 | The rail scrolls | 1100 x 420, rail collapsed | Measure the scroll height and scroll to the end | `scrollHeight` exceeds `clientHeight` and the last row is reachable | Critical | Layout |
| SS-B-05 | Settings is a link | Rail collapsed | Inspect the Settings row | It links to `/:orgSlug/settings` and does not toggle a hidden submenu | High | Functional |
| SS-B-06 | Section headers leave the rail | Rail collapsed | Inspect headers and the tab order | No header is visible or focusable | Critical | Accessibility |
| SS-B-07 | Tooltip names the row | Rail collapsed | Hover a row | A tooltip with the row name appears beside the rail | Medium | Functional |
| SS-B-08 | Closed sections still show icons | Projects closed, rail collapsed | Count the visible project rows | All project icons render in the rail | High | Functional |
| SS-B-09 | Header and footer avatars fit | Rail collapsed | Measure the org and user rows | Each shows a 32px avatar with no visible text | High | Layout |
| SS-B-10 | Rail state persists | Rail collapsed | Reload the page | The rail stays collapsed | Medium | Persistence |

## C. Accessibility

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-C-01 | Section toggles are named | Expanded rail | Inspect the accessibility tree | Each header is a button named by its title and `aria-expanded` | High | Accessibility |
| SS-C-02 | Unread count joins the header name | A section has unread rows | Inspect the header name | The name is `Channels 1 unread`, with a separator before the count | Medium | Accessibility |
| SS-C-03 | Channel and DM names carry state | A channel and a DM have unread | Inspect the row names | A channel reads `Name, channel, 1 unread message`; a DM reads `Name, 1 unread message` | High | Accessibility |
| SS-C-04 | No unnamed focusable in the rail | Rail collapsed | List visible focusables and their names | Every visible link or button has a name | Critical | Accessibility |
| SS-C-05 | Hidden headers are not tabbable | Rail collapsed | Tab through the rail | Focus never lands on a hidden section header | High | Accessibility |
| SS-C-06 | Panels are controlled correctly | Expanded rail | Read each `aria-controls` target | Each id exists and the panel is hidden when the section is closed | High | Accessibility |
| SS-C-07 | Active row reports the page | Inside a project | Inspect the project row | It has `aria-current="page"` | Medium | Accessibility |
| SS-C-08 | Settings exposes no hidden disclosure | Rail collapsed | Inspect the Settings row | It is a link, not an expandable button | High | Accessibility |

## D. Themes and responsive

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-D-01 | Expanded layout is unchanged | 1440 x 900, light | Open the sidebar | Platform, Projects, Channels and Direct messages render as before, with headers added | High | Visual |
| SS-D-02 | Light icon rail | Rail collapsed, light | Inspect the rail | Every icon is centred and fully visible | High | Visual |
| SS-D-03 | Dark icon rail | Rail collapsed, dark | Inspect the rail | Every icon is centred and fully visible | High | Visual |
| SS-D-04 | Mobile sheet renders sections | 900 x 800 | Open the sidebar sheet | Projects, Channels and Direct messages render and toggle in the sheet | High | Responsive |
| SS-D-05 | Narrow desktop rail | 1100 x 420, rail collapsed | Inspect the rail | Icons stay centred and the rail scrolls | High | Responsive |
| SS-D-06 | No horizontal overflow | Rail collapsed | Inspect the content overflow | `overflow-x` is hidden and no row widens the rail | High | Layout |

## E. Persistence and state

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-E-01 | Section states survive a reload | Three sections closed | Reload | All three stay closed | Critical | Persistence |
| SS-E-02 | Sections are independent | All sections open | Expand Projects, close Channels, open Direct messages | Each toggle applies without reverting the others | Critical | Persistence |
| SS-E-03 | A closed section stays closed | Projects closed | Collapse the rail, then expand it | Projects stays closed after the rail expands | High | Persistence |
| SS-E-04 | Settings shares the store | Expanded rail | Open Settings, reload | Settings is expanded after the reload, with its submenu visible | High | Persistence |
| SS-E-05 | Cross-tab updates | Two tabs on the same workspace | Toggle a section in one tab | The other tab updates without a reload | Low | Persistence |

## F. Unread and archived states

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-F-01 | Channel unread in the expanded rail | One unread channel | Open the sidebar | The channel shows the dot and the numeric chip | High | Functional |
| SS-F-02 | Channel unread in the icon rail | One unread channel | Collapse the rail | The dot stays inside the icon, the numeric chip is hidden, the name carries the count | High | Functional |
| SS-F-03 | DM unread in the expanded rail | One unread DM | Open the sidebar | The DM shows the dot and the numeric chip | High | Functional |
| SS-F-04 | DM unread in the icon rail | One unread DM | Collapse the rail | The dot stays inside the avatar, the numeric chip is hidden | High | Functional |
| SS-F-05 | Section badge follows unread | One unread channel and DM | Inspect the headers | Channels and Direct messages carry a count badge | High | Functional |
| SS-F-06 | Archived section appears when needed | One archived channel | Reload | An Archived section appears, closed by default | High | Functional |
| SS-F-07 | Archived row and rail icon | Archived section closed | Collapse the rail | The archived channel icon renders in the rail | High | Functional |
| SS-F-08 | Fixtures cleaned up | After the unread and archived cases | Query the database | No probe messages or probe participant rows remain, and the channel is not archived | High | Data |

## G. Regression and tooling

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-G-01 | Notifications badge unaffected | 6 unread notifications | Open the sidebar | The bell row shows the gold count in the expanded rail | Medium | Regression |
| SS-G-02 | Pin actions hidden in the rail | Projects visible | Collapse the rail | No pin button is visible or focusable | Medium | Regression |
| SS-G-03 | Console is clean | Any state | Read the console | No errors or warnings beyond the Vite and React dev notices | High | Health |
| SS-G-04 | Browser and page chrome healthy | Any state | Inspect the header and breadcrumb | They are unchanged and the page still scrolls | Medium | Regression |
| SS-G-05 | Static checks and tests | Final commit | Run the checks | Biome, typecheck and the web test suite pass | Critical | Tooling |

## H. Code review

| ID | Title | Preconditions | Steps | Expected result | Priority | Type |
|---|---|---|---|---|---|---|
| SS-H-01 | One shared state source | Source review | Read `sidebar-sections.ts` | One module snapshot, per-key writes, and a storage event listener | Critical | Review |
| SS-H-02 | SSR and storage safety | Source review | Read the storage helpers | Reads guard `typeof window` and the server snapshot is stable | High | Review |
| SS-H-03 | File size limit | Source review | Count lines | Every touched file is under 500 lines | Medium | Review |
| SS-H-04 | House rules | Source review | Scan the diff | No `any`, no `console.log`, no raw colours and no em dashes | High | Review |
| SS-H-05 | Every rail row has one visible child | Source review | Inspect each `SidebarMenuButton` | Text and secondary glyphs hide in icon mode, leaving one centred child | Critical | Review |
