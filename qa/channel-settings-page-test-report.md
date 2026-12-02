# Channel settings page test report

**Date:** 2 December 2026
**Branch:** `feature/icon-emoji-avatar`
**Tested code:** `d7066ef` (`2333448` introduced the page, `d7066ef` hardened feedback)
**Scope:** The new `/$orgSlug/messages/$conversationId/settings` page, its route guard, permissions, save behaviour, member and lifecycle actions, cache updates, accessibility and responsive layout.
**Environment:** Chromium 158 via Chrome DevTools MCP, desktop 1440x900 and mobile 500x844, dev API on port 3001, dev web on port 3000, Postgres 18.
**Verdict:** PASS. Every planned check passed after five defects found during the pass were fixed. No open defects remain for this page.

## 1. Summary

| Result | Count |
|---|---|
| Checks executed | 41 |
| Passed after fixes | 40 |
| Observations | 1 |
| Defects found and fixed | 5 |
| Open defects | 0 |

The page is reachable, reloadable and linkable, enforces the owner and member split, survives save errors, updates the sidebar without a reload, and passes Lighthouse accessibility at 100 on desktop, mobile and dark mode.

## 2. What was tested

### P0, routing and permissions

| Check | Result | Evidence |
|---|---|---|
| Header gear opens the page | Pass | URL changed to `/messages/<id>/settings`, `h1` read `Channel settings` |
| Reload on the settings URL | Pass | Same page, same fields, no console errors |
| Browser back and forward | Pass | Back returned to the timeline, forward returned to settings with saved values |
| Direct chat URL | Pass | `Only channels have a settings page. Open this room from its own screen.` |
| Channel from another workspace | Pass | `That conversation no longer exists.` with retry, no name or member data leaked |
| Random or deleted channel id | Pass | Same error state with retry |
| Project room | Pass | No channel settings gear, project settings still own that surface |
| Direct message | Pass | No channel settings gear |
| Owner view | Pass | Editable details, add members, archive, restore and leave visible |
| Member view | Pass | Read-only details, no save, add, remove or archive controls, mute and leave visible |
| Member contacts request | Pass | No `/conversations/contacts` request was made for a member |

### P0, details and save

| Check | Result | Evidence |
|---|---|---|
| Name, topic and visibility save | Pass | Stored `qa-details-test`, topic `spaced topic`, visibility `private`; UI adopted all three |
| Name and topic normalisation | Pass | `#qa-normalize-test` stored as `qa-normalize-test`, field showed the stored value after save |
| Avatar, emoji and colour save | Pass | Stored `avatar_kind=emoji`, `avatar_emoji=😀`, `avatar_color=#d8b65c`, kept the stored icon |
| Save with no changes | Pass | Success toast, no error, data unchanged |
| Empty name | Pass | Friendly `Enter a channel name.` toast and banner, no PATCH sent, draft retained |
| Save failure | Pass | Toast and banner appeared, draft stayed in the field, database unchanged |
| Unsaved draft discarded | Pass | Left the page and returned; the saved name returned and the draft did not persist |

### P0, lifecycle and members

| Check | Result | Evidence |
|---|---|---|
| Last owner leaves | Pass | Server refusal shown as a toast and banner, button reset to `Leave channel`, stayed on the page |
| Archive | Pass | Toast, archived banner, read-only details, `Restore channel` replaced `Archive channel`, channel moved to the archived rail section |
| Restore | Pass | Toast, editable details returned, `archived_at` cleared, channel left the archived rail section |
| Member leaves | Pass | Two-step confirmation, toast, navigation to messages, `left_at` set |
| Add members | Pass | Added two people, heading changed from `Members (1)` to `Members (3)` |
| Promote and demote | Pass | Member became owner, then member again, database matched each step |
| Remove member | Pass | Both added people removed, heading returned to `Members (1)` |
| Mute and unmute | Pass | `muted_at` set and cleared, button label switched |

### P1, state and cache

| Check | Result | Evidence |
|---|---|---|
| Sidebar updates after save | Pass | Rail row changed to `qa-cache-test` and the header changed without a reload |
| PATCH count | Pass | Exactly one PATCH per save |
| Background refresh | Observation | The save also refreshed channels, archived channels, conversations, conversation detail and contacts, six GETs. No visible reload and no incorrect data |
| Read cursor on settings | Pass | No mark-read request during five seconds on the page |
| Member mute persisted | Pass | Reload kept the stored mute state |

### P2, layout and accessibility

| Check | Result | Evidence |
|---|---|---|
| Mobile 500x844 | Pass | All four cards visible, no horizontal overflow |
| Long name and topic | Pass | 65 character name and 216 character topic at 1440 and 500, no horizontal overflow |
| Keyboard order | Pass | Back, avatar, name, visibility, topic, save, add members, mute, archive, leave |
| Focus indicators | Pass | Buttons show a ring, the name field shows the gold focus underline |
| Escape on avatar popover | Pass | Popover closed and focus returned to `Change avatar` |
| Lighthouse desktop, light | Pass | Accessibility 100, Best Practices 100, SEO 100 |
| Lighthouse desktop, dark | Pass | Accessibility 100, Best Practices 100, SEO 100 |
| Lighthouse mobile | Pass | Accessibility 100, Best Practices 100, SEO 100 |
| Dark mode visual | Pass | Cards, helper text and controls readable, no contrast failures |
| Console | Pass | No errors or warnings on the settings page |

The only Lighthouse failure is the site-wide `llms-txt` agentic browsing audit, which is not caused by this page and was out of scope.

## 3. Defects found and fixed

### CS-01, Fields showed the raw value after a normalising save

**Severity:** Medium
**Symptom:** Saving `#qa-normalize-test` stored `qa-normalize-test`, but the Name field kept the hash until reload. A topic of `  spaced   topic  ` stored `spaced topic`, but the textarea kept the raw spacing.
**Cause:** The page sent a local draft and never adopted the server response. The list was patched, the form was not.
**Fix:** The save handler now reads `result.conversation` and sets name, topic, visibility and identity from it.
**Verification:** The field showed `qa-normalize-test` and `spaced topic` immediately after save.

### CS-02, Danger zone failures were invisible and the button stuck

**Severity:** High
**Symptom:** As the last owner, pressing `Leave channel` twice showed nothing at the bottom of the page. The error banner rendered at the top of the scroll container, out of view, and the button stayed on `Click again to leave`.
**Cause:** Errors only rendered in a page-level banner, and the leave handler did not reset the two-step state on failure.
**Fix:** Every failed action now also raises an error toast. A failed leave resets the confirmation state.
**Verification:** The toast `You are the last owner. Promote another owner or archive the channel first.` appeared over the danger zone, the banner was present, and the button read `Leave channel` again.

### CS-03, Read-only member copy promised owner actions

**Severity:** Low
**Symptom:** A member saw `Add people, promote an owner, or remove a member.` above a member list they could not change, and a danger zone that offered archiving.
**Cause:** Card descriptions were static.
**Fix:** Member and danger descriptions now depend on `canManage` and archived state.
**Verification:** A member view reads `People who can read and post in this channel.` and `Leave this channel when you no longer want it in your sidebar.`

### CS-04, Member picker accessible name did not match its visible text

**Severity:** Medium
**Symptom:** Lighthouse `label-content-name-mismatch` flagged the member picker. The visible text was `Add people` while the accessible name was `Add members`.
**Cause:** `aria-label` replaced the visible content.
**Fix:** The shared `MultiSelect` now contributes an sr-only label and keeps the visible text in the accessible name. This also fixes the project member pickers.
**Verification:** The accessible name became `Add members: Add people`, and the accessibility audit has no failures.

### CS-05, Empty name leaked a raw validation message

**Severity:** Medium
**Symptom:** Saving a name of three spaces showed `Expected string length greater or equal to 1`.
**Cause:** The page relied on the route schema for the empty check.
**Fix:** The page checks the trimmed name first and shows `Enter a channel name.` without sending a request.
**Verification:** The friendly message appeared and the fetch log showed no PATCH.

## 4. Automated coverage added

Four integration tests were added to `apps/api/src/services/conversation/channels/channels.integration.test.ts`:

- A channel member cannot update settings.
- An archived channel cannot be updated until restored.
- The last owner cannot leave.
- The last owner cannot demote themselves.

The suite now has 789 passing integration tests.

There is no Playwright or DOM test setup in the repository, so the page-level checks above were run in a real browser rather than as component tests.

## 5. Verification commands

| Command | Result |
|---|---|
| `bun run check` | 838 files, no fixes |
| `bunx tsc -p apps/web/tsconfig.json --noEmit` | Clean |
| `bunx tsc -p apps/api/tsconfig.json --noEmit` | Clean |
| `cd apps/api && bun test` | 618 pass, 207 skip, 0 fail |
| `cd apps/api && bun run test:db` | 789 pass, 0 fail |
| `cd apps/web && bun test` | 252 pass, 0 fail |
| `VITE_API_URL=http://localhost:3001 bunx nx run-many -t build -p web api` | Both builds pass |

## 6. Residual risks

- Realtime unread was not exercised with a second authenticated session. The page was verified to make no mark-read request while open, which is the important read-cursor rule.
- Member counts above three were not tested. The API member cap has validation tests, but the page was not exercised at the cap.
- 320 CSS pixel reflow could not be tested because this Chrome build enforces a 500 pixel minimum viewport. Mobile checks used 500x844.
- Only Chromium was tested. Firefox and Safari were not part of this pass.
- The save path refreshes several channel and conversation queries in the background. It is correct but could be narrowed if the extra requests become a concern.

## 7. Data and cleanup

Test changes were restored:

- Channel `avatar-ux-test` returned to name `avatar-ux-test`, no topic, public visibility, icon `palette`, no emoji, no colour, not archived, one member.
- The viewer's channel role was restored to owner.
- Mute cleared.
- Added test participants removed.
- No test channel names remain (`qa-cache-test`, `qa-normalize-test`, `member-was-here`, long name).
- Theme returned to light.

## 8. Final state

All planned P0, P1 and P2 checks passed. The five defects found during the pass are fixed and verified. The page is ready to merge.
