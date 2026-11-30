# QA Report: Cross-Scope Mentions and Mention Media (`feature/message-ux-ui`)

**Date:** 1 December 2026
**Branch:** `feature/message-ux-ui`
**Product commit tested:** `83380a0 fix: show initials when a mention avatar or logo is missing`
**Environment:** local dev stack, `apps/web` on `localhost:3000`, `apps/api` on `localhost:3001`, Postgres 18.6, Redis, QA workspace `qa-rooms-1795772794`
**Browser:** Chrome via DevTools protocol, 1440x900 desktop and 390x844 touch emulation, light and dark themes
**Code changes made:** test code only (`apps/api/src/services/mention-media.integration.test.ts`, extra cases in `mention-media.service.test.ts`). No product code was changed.

---

## 1. Verdict

**At the time of the first pass: the conversation scope was ready, the full media rollout was not.**

Channels, direct messages and project rooms all offered the projects and milestones the writer could access. Mentions carried a user avatar or project logo when one existed, fell back to initials when one did not, and a reader without project access got a plain message instead of an error page. Those parts worked.

Two medium gaps remained on adjacent surfaces. The change request composer showed a mention button whose picker never resolved, and mention media was never stored for change requests, milestone descriptions or milestone scope entries. Four low defects affected image failure recovery, emoji initials, long-chip layout and modified clicks after a rename.

| Severity | Count | Defects |
|---|---:|---|
| High (merge blocker) | 0 | - |
| Medium | 2 | D1: change request mention picker is stuck on "Searching..."; D2: mention media is never resolved for change requests, milestone descriptions or scope entries |
| Low | 4 | D3: a failed avatar or logo never retries until a reload; D4: emoji names produce a broken initials tile; D5: long chips overflow and clip on mobile; D6: a modified click on a renamed project uses the stale URL |
| Observations | 8 | See section 4 |

**Overall:** 30 HTTP probes, 30 browser checks and 25 new automated cases. Six defects found: 2 medium and 4 low, plus 8 observations.

**Current status (after the fixes): all six defects are fixed and re-verified. See section 12.**

---

## 2. Defects

### D1 (Medium): The change request mention picker never resolves

**Impact:** Opening a change request, clicking the mention button or typing `@` in the details editor opens a picker that says "Searching..." forever and lists nothing. The mention button is visible, so the UI promises a feature it cannot deliver. This affects both the "New change request" dialog and the "Accept change request" dialog.

**Steps to reproduce:**

1. Sign in as Room QA Owner.
2. Open the QA project, milestone `QA Testing soon`, then the `CHANGES` tab.
3. Click `NEW REQUEST`.
4. Focus `DETAILS` and type `@`.

**Observed evidence:**

- The listbox opened with the text `Searching...` and `0` `role=option` rows.
- Repeated snapshots over several seconds kept the same state. It never reached "No matches".
- The dialog toolbar contained `Mention a person, project or milestone`, confirming the feature is offered.

**Root cause:**

- `ChangeRequestDialog` renders `CommentEditor` directly (`change-request-dialog.tsx:161`) with no surrounding `MentionProvider`. `ChangeRequestAcceptDialog` does the same (`change-request-accept-dialog.tsx:130`).
- `useMentionCandidates` therefore receives neither `projectId` nor `conversationId`, so both queries are disabled.
- The picker's loading flag is `candidates.isPending || candidates.isFetching` (`comment-editor.tsx:815`). A disabled React Query stays `pending` with no data, so the picker shows "Searching..." indefinitely instead of "No matches".

**Recommended fix:**

- Wrap the editor in the two dialogs with `MentionProvider value={{ orgSlug, projectId }}`.
- Treat a disabled query as idle in the picker, for example expose `enabled` from the hook and show "No matches" when no scope is available.

---

### D2 (Medium): Mention media is never stored on change requests, milestone descriptions or scope entries

**Impact:** On these surfaces a mention chip always shows initials, even when the person has an avatar or the project has a logo. Server side enrichment only runs for comments and conversation messages, so media is never stored there. The same gap means a milestone mention never stores `projectId`, and a project mention keeps whatever slug the client sent, including a stale one.

**Evidence from a live write (temporary data, since removed):**

- Set an avatar on the signed in user and a logo on `Room QA Project`.
- Sent `PATCH /orgs/qa-rooms-1795772794/projects/<temp>/milestones/<temp>` with a description containing a user mention and a project mention. The body also contained a forged `image: https://evil.example/x.png` and `slug: "stale"`.
- The response and the row in Postgres stored:

```json
[
  {"key":"user:<owner>","type":"mention","value":"Room QA Owner"},
  {"key":"project:66f526c9-…","slug":"stale","type":"mention","value":"Room QA Project 1795772794"}
]
```

- Neither node had `image`. The project node had no `projectId`, and the stale client slug survived untouched.

**Root cause:**

- `resolveMentionMedia` is called from only four write paths: `comment/create.ts`, `comment/update.ts`, `conversation/create.ts`, `conversation/update.ts`.
- These write paths sanitize and validate mentions but never call the resolver:
  - `change-request/create.ts:74` and `change-request/update.ts:124`
  - `milestone/create.ts:98` and `milestone/update.ts:228`
  - `milestone/scope/create.ts:47` and `milestone/scope/update.ts:148`
- The sanitizer deliberately drops `image` and `projectId`, so without the resolver those fields can never reach the database.

**Recommended fix:** call `resolveMentionMedia(tx, tenant, body.value)` after `assertCommentMentions` in each of those six paths, and store the resolved body. Add `change-request` and milestone description cases to the media integration test.

---

### D3 (Low): A failed avatar or logo never retries until the component remounts

**Impact:** If an avatar or logo URL fails once, the chip stays on initials for the lifetime of the mounted message, even after the URL is fixed and the message is edited. A page reload fixes it. A temporary CDN error can therefore leave a message showing initials long after the image is available.

**Steps and evidence:**

1. Set `Room QA client.image` to `http://localhost:3000/missing-avatar.png`.
2. Sent a message mentioning the client. The chip first rendered an `<img>`, the request 404ed, and the chip fell back to `RC` initials, which is correct.
3. Set the image back to `http://localhost:3000/favicon.svg`.
4. Edited the same message through `PATCH`. The API returned `image: "http://localhost:3000/favicon.svg"`.
5. The chip in the open message list still showed `RC` initials with no `<img>`.
6. Reloading the page showed the image.

**Root cause:** `MentionAvatar` keeps `failed` in `useState(false)` (`mention-avatar.tsx:76`) and only guards rendering with `if (src && !failed)` (`:94`). The `<img>` is keyed by `src`, so it remounts, but the parent's `failed` state does not reset.

**Recommended fix:** reset the failure when `src` changes, for example `useEffect(() => setFailed(false), [src])`, or move the failure state into a keyed child component.

---

### D4 (Low): An emoji project or person name produces a broken initials tile

**Impact:** `initials()` takes `word[0]`, the first UTF-16 code unit. A name that starts with an astral character (most emoji) splits the surrogate pair and renders a replacement glyph.

**Evidence:**

- Created a temporary project named `👨‍👩‍👧 Family`.
- Opened the mention picker as the owner.
- The tile text was `\ud83dF` (a lone high surrogate followed by `F`), which renders as a replacement character plus `F` instead of an emoji or a clean initial.

**Root cause:** `mention-avatar.tsx:62` uses `${words[0]?.[0]}` and `${words.at(-1)?.[0]}`. String indexing is code units, not code points.

**Recommended fix:** take the first code point with `Array.from(word)[0]`, or use `Intl.Segmenter` and keep the grapheme. Add a unit test for an emoji name, a CJK name and a numeric-only name.

---

### D5 (Low): Long mention chips overflow and clip on mobile

**Impact:** A long project or milestone name produces a chip wider than the screen. The chip does not wrap or truncate, and the overflow is clipped rather than scrollable, so most of the name cannot be read and there is no tooltip to recover it.

**Evidence:**

- Created a milestone with a 158 character title, allowed because `MILESTONE_TITLE_MAX` is 160.
- Sent it in the QA channel and opened the channel at 390x844 touch.
- The chip measured `left 66`, `right 975`, `width 909`, `height 44`.
- `document.documentElement.scrollWidth` stayed `390`, so the text was clipped, not scrollable.
- Project names allow 80 characters, which also exceeds a phone width.

**Root cause:** `chipClass` (`mention-element.tsx:54`) and the inner name `<span>` have no maximum width, truncation or wrapping rule.

**Recommended fix:** cap the chip name with `max-w-[…] truncate`, keep the full value in `title` and in an `aria-label`, or allow the chip to wrap onto multiple lines on narrow screens.

---

### D6 (Low): A modified click on a renamed project chip opens the stale URL

**Impact:** A plain click checks access and navigates to the current slug. A cmd, ctrl, shift or middle click skips that check by design and uses the stored `href`, which still contains the slug from when the mention was written. After a project rename, a new tab opens the old URL and shows "You do not have access to this project." even though the reader does have access.

**Evidence:**

- Renamed a temporary project from `qa-rename-old-…` to `qa-rename-new-…`.
- The chip's rendered anchor was still `/qa-rooms-1795772794/projects/qa-rename-old-…`.
- A plain click resolved the current slug through `/projects/:projectId/access` and navigated to `qa-rename-new-…`. That part is correct.
- The code path confirms why: `handleProjectClick` returns early for modifier keys (`mention-element.tsx:193`), while the `Link` uses `mentionSlug` (`:278`).

**Recommended fix:** update stored mention slugs on project rename, or route project chips through a stable id URL that redirects to the current slug. At minimum, resolve the slug on `onAuxClick` and `onKeyDown` for modified activation.

---

## 3. What works

- Channel, direct message and project room pickers all offer visible projects and milestones.
- People remain scoped to active conversation participants in every scope, so a person mention always reaches somebody who reads the conversation.
- `@everyone` appears in channels and project rooms, never in direct messages. The server enforces the same rule.
- A mentioned project or milestone the reader cannot open shows `You do not have access to this project.` as a toast and does not navigate.
- The project page shows the same sentence for a 403 or 404 instead of a generic error.
- Chips render the avatar and logo with fixed 16px boxes and the correct shape: circle for people, square for projects and milestones.
- Missing media falls back to a deterministic initials tile. Numeric words are ignored, so `Room QA Project 1795772794` reads `RP`.
- A failed image falls back to initials.
- Keyboard activation and plain clicks both resolve the current slug after a rename.
- Project mentions resolve through the key id even when the stored node has no `projectId`, so older project chips survive a rename.
- Reaction chips still reconcile per viewer after the mention changes. No regression.

---

## 4. Observations and warnings

- **W1: Media is a write time snapshot.** Old mentions keep the avatar or logo they were saved with. After adding an avatar, an existing message chip still showed initials until the message was edited. This is the intended performance tradeoff, but users may report it as "the avatar did not update".
- **W2: Display names are snapshots too.** `applyMentionMedia` refreshes the slug, logo and project id, but never the stored `value`, so a renamed project or milestone keeps its old label on old chips. The link resolves, the text does not.
- **W3: Initials are not unique.** `Room QA Project 1795772794` and `Room QA PreArchived 1795772794` both read `RP`. `Room QA Archive` and `Room QA Retest Archive` both read `RA`. The name sits next to the tile, so this is cosmetic, but two rows in the picker can look alike.
- **W4: Initials text is 8.8px.** `text-[0.55rem]` is small, below usual body text guidance. It is aria-hidden and decorative, so this is not an accessibility failure, but it is hard to read.
- **W5: The server accepts a self mention.** The pickers filter the signed in user out, but `assertConversationMentions` accepts the viewer as a participant. A crafted body can mention the author. Harmless, slightly inconsistent.
- **W6: Everyone nodes can carry a slug.** The sanitizer keeps `slug` for any non-user mention, and `applyMentionMedia` does not remove it from `everyone`. The renderer ignores it. Harmless, but unnecessary untrusted data.
- **W7: The media resolver reads user avatars without an org filter.** `resolveMentionMedia` calls `loadUserMap` with whatever ids reach it, relying on the preceding mention assertion for scoping. Safe today because every caller asserts first, but a future caller that forgets the assertion would store a cross-org avatar. A comment or an explicit org guard would make this robust.
- **W8: Mention search costs a handful of queries per debounced keystroke.** In a project room, one search is a conversation access read, a participant profile search, and two visibility queries, after a 220ms debounce. Results are cached for 15 seconds with `keepPreviousData`. Acceptable, worth watching on large workspaces.

---

## 5. Code review notes

**Reviewed and acceptable**

- Mention media is resolved on the server after the access check, so a crafted body cannot store an arbitrary tracking image. The client `image` and `projectId` are stripped by the sanitizer and rewritten from the database.
- Media reads are batched: one user query, one project query and one milestone query, and only for the entity kinds present. A body with no mentions returns unchanged with zero queries.
- Project visibility is the same helper the project list uses, so the picker, the write check and the media lookup cannot drift.
- The access endpoint answers `{ slug }` only, returns the same 404 message for "missing" and "no access", and is validated to 64 characters.
- The click guard sets a ref before awaiting, so a double click cannot start two checks. Modified clicks keep the browser default.
- The access lookup warms the destination query cache with a 10 second stale time, so a successful check is not wasted.
- Initials use design tokens only, are deterministic per name, ignore numeric words, and use a circle for people and a square for projects.
- The picker is 320px wide at 390px viewport, left 39, right 359, and the document has no horizontal overflow.
- Dark theme initials measured 8.74:1 contrast (`#e8c67d` on `#33290f`).
- The shared `MentionAvatar` removed the duplicate image and icon logic from both the chip and the picker.
- Server asserts remain identical whether or not a project or milestone chip is present.
- The new integration test file is guarded by `TEST_DATABASE=1` and an `app_test` database name, and registers its hooks only when enabled, so a plain `bun test` never touches the development database.

**Reviewed and needing attention**

- D1 provider placement and the disabled query loading state.
- D2 missing resolver calls on six write paths.
- D3 missing failure reset.
- D4 code unit initials.
- D5 unconstrained chip width.
- D6 stale href on modified clicks.

---

## 6. Automated baseline

| ID | Check | Result |
|---|---|---|
| AR-01 | Biome, 797 files | PASS |
| AR-02 | API TypeScript | PASS |
| AR-03 | Web TypeScript | PASS |
| AR-04 | API tests, standard suite, 68 files | PASS, 585 pass, 193 skip, 0 fail |
| AR-05 | API tests with `app_test`, 68 files | PASS, 742 pass, 0 fail |
| AR-06 | Web tests, 21 files | PASS, 175 pass, 0 fail |
| AR-07 | Web production build (`VITE_API_URL` set) | PASS |
| AR-08 | New mention media tests | PASS, 25 tests |

**New test files and cases**

- `apps/api/src/services/mention-media.service.test.ts`: 6 added pure cases (stale image on `everyone`, missing person, hidden project keeps slug, nested table walk, independent mentions, unparsable key). 13 cases total.
- `apps/api/src/services/mention-media.integration.test.ts`: 12 database cases. User avatar added and removed, project logo and current slug, milestone parent logo, archived project hidden from a member but visible to an owner, cross-workspace milestone not enriched, nested walk, no mention body unchanged, end to end comment write ignores a forged image, and an edit refreshes a newly uploaded avatar.

---

## 7. HTTP probes

All probes ran against the local API from the signed in browser sessions.

### Mention search

| ID | Scenario | Result |
|---|---|---|
| MS-01 | Channel search as owner | PASS, 2 participants, `everyone=true`, 8 projects, 10 milestones |
| MS-02 | DM search as owner | PASS, other participant only, `everyone=false` |
| MS-03 | DM search as client | PASS, owner only, 2 visible projects, `everyone=false` |
| MS-04 | Project room search | PASS, participants, `everyone=true` |
| MS-05 | Search `QA Testing` | PASS, 1 milestone |
| MS-06 | `limit=100` | PASS, clamped to 10 per group |
| MS-07 | Unknown conversation | PASS, 404 |
| MS-08 | Client opens a room they are not in | PASS, 404 |

### Mention writes

| ID | Scenario | Result |
|---|---|---|
| MW-01 | Channel mention of a non-participant | PASS, 400 invalid mention |
| MW-02 | DM `@everyone` | PASS, 400 invalid mention |
| MW-03 | Nonexistent project id | PASS, 400 invalid mention |
| MW-04 | Cross-workspace project id | PASS, 400 invalid mention |
| MW-05 | Archived project by an owner | PASS, 200, stored with slug and id |
| MW-06 | Hidden project by a client | PASS, 400 invalid mention |
| MW-07 | Client mentions the owner in a DM | PASS, 200, stored chip |
| MW-08 | Client mentions a visible project and milestone in a DM | PASS, 200, correct slug and project id |
| MW-09 | Owner mentions a project and milestone in the channel | PASS, 200, correct slug and project id |
| MW-10 | `@everyone` in a DM as client | PASS, 400 |

### Project access endpoint

| ID | Scenario | Result |
|---|---|---|
| AC-01 | Owner, visible project | PASS, 200 `{ slug }` |
| AC-02 | Client, visible project | PASS, 200 |
| AC-03 | Client, archived project | PASS, 404, `You do not have access to this project.` |
| AC-04 | Client, project they do not belong to | PASS, 404, same message |
| AC-05 | Owner, archived project | PASS, 200 |
| AC-06 | Unknown project id | PASS, 404, same message |
| AC-07 | Project id longer than 64 characters | PASS, 422 validation |
| AC-08 | No session cookie | PASS, 401 |

### Reactions regression

| ID | Scenario | Result |
|---|---|---|
| RC-01 | Client adds `👍` | PASS, count 1, `reactedByMe=true` in the actor response |
| RC-02 | Owner receives the realtime event | PASS, count 1, `aria-pressed=false` |
| RC-03 | Client receives its own event | PASS, count 1, `aria-pressed=true` |
| RC-04 | Client removes `👍` | PASS, 0 reactions, chip removed |

---

## 8. Browser and UX results

### Pickers

- Channel picker groups were `People`, `Everyone`, `Projects`, `Milestones` in that order, with `Room QA client` first and selected.
- DM picker groups were `People`, `Projects`, `Milestones`, with no `Everyone`.
- Project room picker groups were `People`, `Everyone`, `Projects`, `Milestones`.
- Picker tiles rendered `RC`, `RM`, `RA`, `RN`, `RP`, `QS` and so on before any media existed.
- With a temporary avatar and logo, the user row rendered a round 16px image and the project row a square 16px image. Milestones used the parent logo.
- 11 rows fit inside the mobile picker with no internal overflow.

### Chips

- Posted project and milestone chips were anchors with the expected hrefs and `target` absent (client side navigation).
- The user chip was a profile link with `aria-label="View profile for Room QA client"`.
- With media, user, project and milestone chips each rendered a 16px image, circle for the user and square for the project and milestone.
- Without media, chips rendered the initials tiles.
- An old chip kept its initials after the avatar was added to the database, which matches the write time snapshot design.
- A broken avatar URL first rendered an image, then fell back to `RC`.
- Editing the message after fixing the URL did not restore the image until a reload (D3).

### Navigation and access

- Clicking an inaccessible project chip showed the toast and kept the URL.
- Clicking an accessible project chip navigated to the project page.
- Clicking a milestone chip navigated to `?milestone=<id>`.
- Clicking the user chip navigated to the person page.
- Pressing Enter on a focused project chip navigated correctly, and the accessible name was `#QA Testing soon` with the initials hidden.
- Directly opening a project the client cannot access showed `You do not have access to this project.` with `TRY AGAIN` and `ALL PROJECTS`.
- After renaming a project, the chip's href was stale but a plain click resolved the new slug and navigated to `qa-rename-new-…`. A project node with no `projectId` also resolved, because a project key carries its id.
- Typing `@` in a change request showed a permanently loading picker (D1).

### Responsive and visual

- Mobile 390x844: picker 320px wide, left 39, right 359, no horizontal document overflow.
- Mobile chips wrapped to multiple lines and stayed inside the message column.
- A 158 character milestone chip measured 909px and was clipped at the viewport edge (D5).
- Dark theme: initials tile `#e8c67d` on `#33290f`, 8.74:1 contrast.
- Emoji project name produced `\ud83dF` on the tile (D4).
- Single word `Launch` produced `LA`, numeric-only `123` produced `#`.

### Console

- No console errors or warnings on the channel or DM pages across the mention and reaction checks. The only console entries were the expected 4xx network logs from the deliberate rejection probes.
- No console errors on the change request dialog while the picker was stuck.

---

## 9. Requirement coverage

| Requirement | Status | Evidence |
|---|---|---|
| Members may mention any project or milestone they can access in channels | PASS | MS-01, MW-05, browser picker and navigation |
| The same works in direct messages | PASS | MS-02, MS-03, MW-07, MW-08 |
| The same works in project rooms | PASS | MS-04, project room picker |
| A person mention reaches somebody who reads the conversation | PASS | People scoped to active participants, non-participant rejected |
| `@everyone` only in groups and project rooms | PASS | MW-02, MW-10, picker groups |
| Mention chips show the user avatar and project logo | PARTIAL | PASS in conversations and comments. FAIL in change requests, milestone descriptions and scope entries (D2) |
| Missing media shows initials | PASS | Picker and chips, all scopes |
| A reader without access sees a simple message, not an error page | PASS | Toast on chip, access message on the project page |
| Performance and edge cases handled | PARTIAL | Read path pays nothing, writes pay at most three queries, search is debounced and cached. Long chip layout (D5) and image retry (D3) are not handled |
| Old data degrades gracefully | PASS | Old chips show initials, legacy project nodes resolve by key id, edited bodies refresh media |
| Change request mentions usable from the UI | FAIL | D1 |

---

## 10. Test data added (dev database only)

- Temporary `Room QA client` avatar and `Room QA Project` logo, set to `http://localhost:3000/favicon.svg` and then to a missing URL, used to verify images, the broken image fallback and the failure reset. Both reverted to their original null values.
- Four temporary projects used for initials: emoji, single word, numeric and CJK. Deleted.
- One temporary project used for the rename check (old and new slug). Deleted.
- One temporary milestone with a 158 character title used for the mobile overflow check. Deleted.
- One temporary project and milestone used for the milestone description media check. Deleted.
- Probe messages in the QA channel and the QA direct message, plus the probe notifications. Hard deleted, conversation last message restored to the original row.
- No production workspace data was touched. A pre-existing soft deleted direct message from the previous QA pass was left untouched.

---

## 11. Recommended next steps

1. **Fix D1.** Wrap the two change request editors in `MentionProvider` with `{ orgSlug, projectId }`, and make the picker show "No matches" when no scope is available.
2. **Fix D2.** Call `resolveMentionMedia` in change request create and update, milestone create and update, and scope entry create and update. Add those cases to the integration test.
3. **Fix D3.** Reset the avatar failure state when the source changes.
4. **Fix D4.** Build initials from code points, not code units, and cover emoji and CJK names.
5. **Fix D5.** Constrain the chip name width with truncation and a full-name tooltip.
6. **Fix D6.** Keep project chips on a stable id URL, or refresh stored slugs on rename, and handle modified clicks.
7. **Decide on backfill.** If old mentions should show current avatars and logos, add a one time rewrite of stored bodies. Otherwise document the snapshot behavior in the product notes.

**Release recommendation: HOLD for the full media rollout.** The conversation requirement is met and can ship. The two medium gaps should be fixed, or explicitly scoped out, before mention media is described as working everywhere.

---

## 12. Fix status (1 December 2026)

All six defects are fixed on `feature/message-ux-ui`. The original findings above are kept for the record.

| Item | Fix | Verification |
|---|---|---|
| D1 | Both change request dialogs now wrap the editor in `MentionProvider` with `{ orgSlug, projectId }`. The picker only reads a query as loading when a scope is actually available, so a missing scope shows "No matches" instead of a spinner. | The new change request dialog listed `People`, `Projects` and `Milestones` with real options, and no `Everyone`, which is correct for a project scoped comment. |
| D2 | `resolveMentionMedia` now runs in change request create and update, milestone create and update, and scope entry create and update, including a trusted body copied from an earlier surface. | A change request created through the API stored both chips with the database avatar and logo, the current slug and `projectId`. The new integration cases cover milestone create, the milestone description, change request create, change request edit, scope create and scope edit. The expanded change request rendered a round user image and a square project image. |
| D2 follow-up | A no-op save of a description or scope body no longer looks like a text change. The comparison ignores media, slug and Postgres jsonb key order. | Re-saving the same description returns no `description` change, and the repeat-save integration assertion passes. |
| D3 | The avatar tracks the failed source instead of a boolean, so a new image is attempted as soon as the source changes. | A broken avatar showed `RC`; after fixing the avatar and editing the message, the chip switched to the image without a reload. |
| D4 | Initials moved to a pure `mention-initials.ts` module. It walks code points, skips emoji and punctuation, keeps letters and numbers in any script, and uses the first two letters of a single word. | The `👨‍👩‍👧 Family` project tile rendered `FA`. Nine unit cases cover emoji, CJK, accents, numbers, punctuation and empty names. |
| D5 | The chip is capped at the column width, the name truncates with an ellipsis and carries the full value in `title`. | A 158 character milestone produced a 310px chip inside a 390px viewport, right edge 376. The name measured 280px visible against 1000px of text, so it truncated, and the document had no horizontal overflow. |
| D6 | Modified and middle clicks open an empty tab inside the gesture, resolve access, then point that tab at the current slug. If the tab is blocked, the current tab navigates instead. A closed tab is left alone. | A ctrl click on a renamed project's chip opened a new tab at `qa-rename-2-new-…`, not the stale `qa-rename-2-old-…` URL. A plain click navigated the current tab to the new slug. |
| W6 | The sanitizer stores a slug only for project and milestone mentions, and the resolver drops a slug from user and everyone nodes. | New pure cases pass for both the sanitizer and the resolver. |

### Verification after the fixes

| Check | Result |
|---|---|
| Biome, 799 files | PASS |
| API TypeScript | PASS |
| Web TypeScript | PASS |
| API tests, standard suite | PASS, 591 pass, 0 fail, 789 total |
| API tests with `app_test` | PASS, 754 pass, 0 fail, 68 files |
| Web tests, 22 files | PASS, 184 pass, 0 fail |
| Web production build | PASS |
| Browser re-check, D1 to D6 | PASS, 8 checks |
| Console after the fixes | PASS, no errors or warnings |

**Tests added in the fix pass:** 5 API unit cases, 1 sanitizer case, 6 API integration cases and 9 web unit cases. Mention media now has 36 API cases across the pure and database suites, plus 9 web initials cases.

**Temporary data:** the avatar, logo, temp projects, long milestone and change request used for the re-check were removed, and the channel last message was restored to the original row.

**Release recommendation after the fixes: READY.** The conversation requirement and the adjacent surfaces now behave the same way. The remaining observations in section 4 are design tradeoffs or polish, not defects: media is a write time snapshot, stored display names are not refreshed on rename, initials are not unique, and old mentions can be backfilled later if live avatars are wanted.
