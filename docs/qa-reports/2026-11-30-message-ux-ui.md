# QA Report: Messages, Reactions and Mentions (`feature/message-ux-ui`)

**Date:** 30 November 2026
**Branch:** `feature/message-ux-ui`
**Commit tested:** `7d7750f fix: keep the thread chip content width`
**Environment:** local dev stack, `apps/web` on `localhost:3000`, `apps/api` on `localhost:3001`, Postgres 18.6, Redis, QA workspace `qa-rooms-1795772794`
**Browser:** Chrome via DevTools protocol, 1440x900 and 390x844 touch emulation, light and dark themes
**Code changes made:** none, report only

---

## 1. Verdict

**Not ready to merge.**

The core UI work is solid: reaction chips, hover cards, picker behavior, comment and message parity, `@everyone` scoping and read-only enforcement all work. However, one high-severity realtime correctness bug and two medium functional gaps remain.

| Severity | Count | Defects |
|---|---:|---|
| High (merge blocker) | 1 | D1: realtime reaction payload leaks the actor's `reactedByMe` to every viewer |
| Medium | 2 | D2: mention chips in posted messages are inert; D3: project room picker offers non-participants that the server then rejects |
| Low | 6 | D4 to D9, plus warnings |
| Coverage gap | 1 | No repo tests for reaction services, reaction RLS, or cross-viewer realtime |

**Overall:** 143 checks executed, 132 pass, 5 fail, 6 warnings.

---

## 2. Defects

### D1 (High, blocker): Realtime reactions apply the actor's `reactedByMe` to every viewer

**Impact:** Other people's reactions appear as "yours" and your own reactions appear as not-yours after any realtime reaction event. Clicking a falsely-pressed chip sends a DELETE that does nothing, so the chip flickers. The same message can show different pressed states in the timeline and in a thread panel at the same time.

**Steps to reproduce:**

1. Sign in as Room QA Owner and Room QA client in two browser contexts.
2. Open the same milestone comment thread or DM.
3. Owner adds a reaction, or removes one.
4. Inspect the other client's chips.

**Observed evidence:**

- Client page after the owner reacted: `👍 1 reaction from Room QA Owner. Activate to remove your reaction.` with `aria-pressed=true`, even though the client never reacted.
- On the same client page, its own `🎉` reaction showed `Activate to react.` with `aria-pressed=false`.
- After the client clicked the falsely-pressed chip, the chip went count 1 to 0, then the server returned the canonical list and the chip reappeared with `aria-pressed=false`. Net effect for the user: nothing happened except a flicker.
- Owner page after the client added 👍: the owner's own `🥳` and `😂` chips flipped to `Activate to react.` even though they were the owner's. A freshly loaded thread panel for the same message still showed them pressed, proving cache divergence.

**Root cause:**

- `apps/api/src/services/conversation/reactions.ts` computes `reactedByMe` with the actor's `tenant.userId` (`bool_or(userId = tenant.userId)`), and the write returns that actor-specific list.
- `apps/api/src/routes/message-reactions.ts` publishes that exact list to every participant with `publishConversationToUsers`.
- `apps/web/src/features/messages/reactions/realtime.ts` applies `payload.reactions` unchanged.
- The comment path has the same shape: `services/comment/reactions.ts`, `routes/comment-reactions.ts`, `features/milestones/comments/reactions.ts`.
- The same leak also exists in edit payloads: `toRealtimeComment` and `toRealtimeConversationMessage` include `reactions`, so a comment edit, checklist toggle or message edit can also flip other viewers' pressed states.

**Recommended fix:**

- Make the wire data viewer-neutral. Add full `reactorIds` per emoji and derive `reactedByMe` on the client, or omit `reactedByMe` from realtime payloads and merge only counts and names while preserving the viewer's local state for each emoji.
- Keep `reactedByMe` in the direct mutation response, where it is correct for the actor.
- For edit and delete events, either strip `reactions` and preserve the cached reaction list (edits do not change reactions) or recompute it for the recipient.
- Add a regression test with two viewers: actor adds a reaction, the other viewer's cache must have `reactedByMe=false`, and the actor's cache must keep `true`.

---

### D2 (Medium): Mention chips in posted messages are inert

**Impact:** A mention in a channel, project message or DM renders correctly, but the chip does not open a profile for a person and does not navigate for a project or milestone. Milestone comments behave correctly, so the same mention looks and works differently depending on where it was posted.

**Evidence:**

- Posted DM message with `@Room QA client` renders `<span class="slate-mention">` with no `MemberProfileTrigger` wrapper.
- Hovering the chip opened no profile dialog.
- `apps/web/src/features/messages/message-item.tsx` wraps only the edit composer in `MentionProvider` (about line 275). The static body at about line 329 is outside it.
- `apps/web/src/features/milestones/comments/comment-tab.tsx` wraps the whole comment timeline in `MentionProvider` (about line 384), which is why comments work.
- `mention-element.tsx` returns a plain chip when `context === null`, so every message mention is inert by design of the current provider placement.

**Recommended fix:** wrap the message timeline and thread body in `MentionProvider` with `{ orgSlug, conversationId }`. Project and milestone chips only need `orgSlug` and the stored slug to become links, so one provider at the message list level fixes all three mention types.

**Note:** The mention notification itself still fires through the existing per-conversation message notification. This defect is about chip interaction, not delivery.

---

### D3 (Medium): Project room picker offers non-participants the server rejects

**Impact:** The picker suggests a project member who is not an active participant of the project room. Sending the message then fails with "One of the mentions is no longer available. Remove it and try again." The user is offered a choice that cannot succeed.

**Reproduction and evidence:**

1. Set `left_at` on the `Room QA member` participant row in the project room.
2. Search mentions as the owner in that room: the picker still returned `["Room QA client", "Room QA member"]`.
3. `assertConversationMentions` rejected the same mention with the stale mention error.
4. Restoring `left_at` returned the room to normal.
5. The rule is also inconsistent: if the same message also contains a project or milestone mention, `assertConversationMentions` delegates to `assertCommentMentions` and validates user mentions against project membership instead of room participation, which can allow the message and still not deliver it to that person.

**Root cause:**

- `searchConversationMentions` uses project-wide `searchMentionsInTx` for project rooms.
- `assertConversationMentions` validates pure user mentions against active conversation participants.

**Recommended fix:** filter the project-room user candidates to active participants of that conversation, and use one validation rule regardless of whether a project or milestone chip is also present.

---

### D4 (Low): Message composer has no mention button

The message and message-edit toolbars contain only `Insert content`, `Insert emoji`, `Link` and `Insert GIF`. Milestone comment toolbars also contain `Mention a person, project or milestone`.

Mentions still work by typing `@`, so this is discoverability and consistency, not a broken feature. `message-composer.tsx` and the message edit toolbar do not pass `mentionsEnabled` to `CompactToolbar`. The doc comments in `compact-toolbar.tsx` and `comment-editor.tsx` still say mention search is project scoped, which is now stale.

---

### D5 (Low): Emoji toolbar button anchors its popover to the plus button

The toolbar emoji button opens the picker with `triggerRef={plusRef}`. Measured on desktop: picker left `753px`, emoji button left `836px`. The picker opens left-aligned under the start of the toolbar rather than under the emoji button. It still fits and is usable, but the anchor is visually inconsistent. The same `openEmoji` is shared with the plus menu, which is why it uses the plus ref.

---

### D6 (Low): Removing the last reaction removes the add affordance

`ReactionChips` returns `null` when `reactions.length === 0`. The "Add a reaction" button lives inside that component, so after the last chip is removed the inline add button disappears. On desktop the hover action bar still provides reactions; on touch the always-visible "React" button does too. Minor discoverability issue only.

---

### D7 (Low, accessibility): Read-only chips keep the action wording

On an archived project room the reaction chip was correctly `aria-disabled=true`, and the composer and action bar were absent, but its label still read `"👍 1 reaction from Room QA Owner. Activate to remove your reaction."` A disabled control should not tell the user to activate it. Prefer a neutral label when `readOnly` is true.

---

### D8 (Low): Comment mention picker offers the current user

In a milestone comment, typing `@` returned `Room QA Owner` (the signed-in user) first. Message pickers filter the current user out. This is harmless but inconsistent and creates a useless chip if chosen.

---

### D9 (Low, validation): Emoji validator accepts a trailing zero-width joiner

`isReactionEmoji("👍\u200d")` returns `true`. The value is one grapheme cluster and contains a pictograph, so the current rule passes it. Because the database unique index is on the raw string, `👍` and `👍\u200d` are separate reactions that render identically. A crafted client could create duplicate-looking chips and partially bypass the 20-reaction cap.

`apps/api/src/lib/emoji.ts` allows ZWJ anywhere in the sequence. The test file covers family, flags, skin tones and keycaps but not a trailing or repeated ZWJ.

**Recommended fix:** reject a value that starts or ends with ZWJ, or contains consecutive ZWJ, before the grapheme check. Add the case to `emoji.test.ts`.

---

### Warnings and observations

- **W1:** An inserted GIF or image is not removed by Backspace from the empty paragraph after it. Clicking the image and pressing Delete works. Standard Slate void-node behavior, but worth a remove control or a Backspace handler.
- **W2:** Emoji popover anchor, see D5.
- **W3:** Read-only chip label, see D7.
- **W4:** Missing message mention button, see D4.
- **W5:** Self offered in comment mentions, see D8.
- **W6:** `@everyone` is the first and pre-selected option in channel and project pickers. A quick `@` then Enter inserts a mass mention. Placing `everyone` after people, or requiring the typed word, reduces accidental mass mentions.
- **Notification behavior:** there is no separate mention notification row. A mentioned person is still notified by the existing per-conversation message notification. Verified: the channel `@everyone` message produced 1 unread and the bell count increased. This matches the current design, not a defect.
- **Dev-only overlap:** the circular "Open TanStack Devtools" button overlaps the Send and Post area in mobile screenshots. This is a development tool, not part of the product UI.

---

## 3. Code review notes

**Reviewed and acceptable**

- Reaction tables are separate from timeline entries, one row per person per emoji, with a unique index and a length check.
- Reaction aggregation is one grouped query per page, names capped at 8 in SQL, ordered by first appearance.
- Writes are explicit PUT add and DELETE remove, and both are idempotent.
- The 20-emoji cap per person per message and comment is enforced.
- Soft-deleted messages and comments hide chips and reject reactions.
- Archived conversations and archived project milestones reject writes.
- Mention parsing and access validation happen on the server, not only in the picker.
- `@everyone` is stored as `everyone:all` and rejected in direct conversations.
- RLS policies make reaction writes self-only, and both reaction tables are granted to `app_tenant`.
- `static.klipy.com` is the only trusted image host; the GIF API key stays server-side; Redis caching tolerates outages.
- The shared reaction UI, quick bar, picker and mention hook avoid duplicated logic between messages and comments.
- Thread chip is content-width in the shared component.
- Console: no errors or warnings on either browser page across preserved messages.
- API logs: no application errors during testing.

**Reviewed and needing attention**

- D1 realtime payload design.
- D2 mention provider placement.
- D3 picker and assertion mismatch.
- D9 emoji sequence validation.
- GIF cache key ignores `customer_id`. If Klipy personalizes the trending feed by customer, one user's feed can be served to others for the 10-minute cache window. The key is `gif:<mode>:<search>:<page>:<limit>`. This is a privacy and behavior observation, not a confirmed defect.
- `added` in the response is `mode === "add"`, not whether a row was actually inserted. A duplicate add reports `added: true` and broadcasts an event that changes nothing. Harmless but imprecise.
- On mutation error, rollback restores the captured `previous` list, which can overwrite a realtime change that arrived while the request was in flight. Low-probability race.

---

## 4. Automated baseline

| ID | Check | Result |
|---|---|---|
| AR-01 | Biome, 790 files | PASS |
| AR-02 | Web TypeScript | PASS |
| AR-03 | API TypeScript | PASS |
| AR-04 | Web tests, 20 files | PASS, 172 pass, 0 fail |
| AR-05 | API tests, 66 files | PASS, 569 pass, 181 skip, 0 fail |
| AR-06 | Web production build | PASS |
| AR-07 | Database RLS verification | PASS, 37/37 checks |
| AR-08 | Completed API probe: message reactions | PASS, 14/14 |
| AR-09 | Completed API probe: comment reactions | PASS, 11/11 |
| AR-10 | Completed API probe: mentions | PASS, 20/20 |
| AR-11 | Direct RLS probe for both reaction tables | PASS, 8/8 |
| AR-12 | Emoji validation matrix, 18 cases | 17 pass, 1 fail (D9) |

**Important:** the reaction and mention probes were written and run outside the repository, in `/tmp`. They are not committed, so CI does not protect these paths yet.

---

## 5. Integration test results

### Message reactions

| ID | Scenario | Result |
|---|---|---|
| MR-01 | Add 👍 | PASS, count 1, `reactedByMe=true` |
| MR-02 | Add 👍 again | PASS, count stays 1 |
| MR-03 | Second user adds 👍 | PASS, count 2 |
| MR-04 | Two users add 🎉 | PASS, count 2 |
| MR-05 | Client removes 👍 | PASS, count 1 |
| MR-06 | Remove 👍 again | PASS, count stays 1 |
| MR-07 | Text as emoji (`ab`) | PASS, rejected `BAD_REQUEST` |
| MR-08 | Two emoji (`👍👍`) | PASS, rejected `BAD_REQUEST` |
| MR-09 | Family emoji | PASS, accepted |
| MR-10 | Deleted message | PASS, rejected `BAD_REQUEST` |
| MR-11 | Non-participant in a DM | PASS, `NOT_FOUND` |
| MR-12 | Archived conversation | PASS, rejected `BAD_REQUEST` |
| MR-13 | Reply returns root id | PASS, matches parent |
| MR-14 | 21st distinct emoji | PASS, rejected `BAD_REQUEST` |

### Comment reactions

| ID | Scenario | Result |
|---|---|---|
| CR-01 | Add 👍 | PASS |
| CR-02 | Duplicate add | PASS, count unchanged |
| CR-03 | Second user adds | PASS, count 2 |
| CR-04 | Remove | PASS, count 1 |
| CR-05 | Duplicate remove | PASS, count unchanged |
| CR-06 | Text as emoji | PASS, rejected |
| CR-07 | Deleted comment | PASS, rejected |
| CR-08 | Unknown comment | PASS, `NOT_FOUND` |
| CR-09 | Archived project milestone | PASS, rejected "milestone is archived" |
| CR-10 | 21st distinct emoji | PASS, rejected |
| CR-11 | `reactedByMe` per viewer | PASS, owner true, client false |

### Mentions

| ID | Scenario | Result |
|---|---|---|
| MN-01 | DM search | PASS, only the other participant, `everyone=false` |
| MN-02 | Channel search | PASS, active members only, `everyone=true` |
| MN-03 | Project search | PASS, people, 6 projects, 6 milestones, `everyone=true`, self filtered |
| MN-04 | Project milestone search | PASS |
| MN-05 | Limit clamp at 100 | PASS, capped at 10 |
| MN-06 | DM `@everyone` | PASS, rejected |
| MN-07 | DM user mention | PASS, allowed |
| MN-08 | DM non-participant | PASS, rejected |
| MN-09 | DM project mention | PASS, rejected |
| MN-10 | Channel `@everyone` | PASS, allowed |
| MN-11 | Channel project mention | PASS, rejected |
| MN-12 | Channel non-member | PASS, rejected |
| MN-13 | Project `@everyone` | PASS, allowed |
| MN-14 | Project mention | PASS, allowed |
| MN-15 | Milestone mention | PASS, allowed |
| MN-16 | Project user mention | PASS, allowed |
| MN-17 | `everyone:foo` key | PASS, dropped |
| MN-18 | Unknown mention type | PASS, dropped |
| MN-19 | Duplicate mentions | PASS, collapsed |
| MN-20 | Plain text `@everyone` | PASS, not treated as a mention |

### RLS for both reaction tables

| Check | Result |
|---|---|
| Within-org select | PASS, 4 message reactions, 3 comment reactions |
| Cross-org select | PASS, 0 rows |
| Insert with another user's id | PASS, rejected SQLSTATE 42501 |
| Delete another user's reaction | PASS, 0 rows affected |

---

## 6. Browser and UX results

**65 browser checks: 55 pass, 4 fail, 6 warnings.** The four failures map to D1 (reproduced on messages and comments), D2 and D3.

### Composer and pickers (all pass, two warnings)

- Toolbar is `+`, mention (comments only), emoji, link, GIF. Bold, italic, underline, strikethrough and inline code are not upfront.
- The `+` menu contains Table, Image, File, Link, Bulleted list, Numbered list, Checklist, Quote, Heading 2, Heading 3, Bold, Italic, Underline, Strikethrough, Inline code and Emoji.
- `Ctrl+B` applies bold in the editor.
- Emoji picker fills its card: 8 columns of 40px buttons spanning 330px of a 352px card, no dead space.
- Emoji search works and the empty state shows "No emoji found."
- Emoji selection inserts at the caret and returns focus to the composer.
- The GIF button opens directly on the GIF tab and is labelled `GIF`.
- GIF grid: 24 images, all loaded, scroller `clientHeight 200`, `scrollHeight 920`, `overflow-y auto`, zero horizontal overflow.
- GIF search and the "No GIFs found" empty state work.
- GIF selection inserts a `static.klipy.com` WebP and returns focus.
- Mobile emoji and reaction picker: 352px wide inside a 390px viewport, left 12px, no horizontal overflow.
- Warning W1: GIF removal by Backspace from the following paragraph does not work; clicking the image then Delete works.
- Warning W2: emoji popover anchors to the plus button.

### Message reactions

- Hovering a message reveals the action bar at `x=1103..1414`, `y=151..181`, within the viewport, with five quick emoji, more reactions, reply, open thread, edit and delete.
- Quick 👍 adds a pressed chip; clicking it removes the chip.
- Picker adds 👀; clicking the chip removes it.
- Hover card shows `👍`, `2 reactions`, `Reacted by`, `You`, `Room QA client`, width 256px.
- Reactions persist after reload.
- Reply reaction adds a chip inside the thread panel.
- Deleted message hides chips and actions.
- Archived project room: no composer, no action bar, no add-reaction button, chip `aria-disabled=true`.
- Mobile touch: action bars visible without hover, quick bar hidden, single "React" button visible, no horizontal page overflow.
- 13 distinct reactions render 12 chips plus `+1 more`; expanding shows all and removes the button.
- **FAIL:** cross-client realtime pressed state, see D1.

### Comment reactions

- Floating action bar appears on hover at the top right of the comment, not clipped.
- Quick 👍 adds a chip; the hover card shows "1 reaction, Reacted by You".
- "More reactions" opens the emoji picker with no GIF tab, as intended for reaction mode.
- Selecting ❤️ adds a second chip.
- Clicking a chip removes it.
- Reactions persist after reload.
- Keyboard focus on a chip opens the hover card after the hover delay.
- Reply reaction works inside the milestone thread panel and is removed correctly.
- Thread chip measured 157px inside a 322px content column.
- Enter submits a comment and clears the composer; Shift+Enter inserts a newline.
- **FAIL:** cross-client realtime pressed state, see D1.
- Warning W3: disabled chip label still says "Activate to remove".

### Mentions

- DM picker: only `Room QA client`, no `@everyone`.
- DM `@every` shows "No matches".
- Channel picker: `everyone` plus two active members, no projects or milestones.
- Project picker: `everyone`, people, projects and milestones.
- Selecting `@everyone` inserts a chip; sending renders `@everyone` and stores `everyone:all`.
- Project mention chip renders `#Room QA Project 1795772794` with the correct href and `target=_blank`.
- Milestone mention chip renders `#QA Testing soon` with the correct milestone href.
- Mentions work in the message composer, message edit composer, thread reply composer and milestone comment composer.
- Mobile mention picker is 320px wide, left 39px, right 359px, inside the 390px viewport.
- **FAIL (D2):** posted user mention has no profile hover or click target; project and milestone mentions in messages are likewise not linkable because the timeline has no `MentionProvider`.
- **FAIL (D3):** project room picker offered a non-participant that the server rejected.
- Warning W4: no mention button in the message toolbar.
- Warning W5: comment picker offers the signed-in user.
- Warning W6: `@everyone` is first and pre-selected.

### Visual and responsive

- Desktop 1440x900: message, comment, reaction and mention layouts are aligned; thread chip content-width; no layout shift observed.
- Mobile 390x844 touch: action bars visible, toolbar fits at 195px, picker fits, no horizontal overflow.
- Dark theme: sidebar, canvas, borders, text, chips and toolbar are coherent; no contrast defect observed. The GIF content is intentionally bright.
- The only mobile overlap seen was the TanStack DevTools launcher, a dev-only tool.

---

## 7. Requirement coverage

| Requirement | Status | Evidence |
|---|---|---|
| Reactions are chips under a message or comment, never timeline entries or thread replies | PASS | Separate tables, chips rendered under the body |
| Reaction hover card names reactors, not a native tooltip | PASS | React Aria hover card, "Reacted by" list, 256px card |
| Emoji picker fills its card width | PASS | 8 columns, 330px used of 342px row |
| GIF popover scrolls inside its card | PASS | 200px viewport over 920px content, `overflow-y auto` |
| GIF toolbar uses a clear label or icon | PASS | `GIF` text button |
| Milestone comments match message UI, floating action bar | PASS | Same shared components, verified on hover and touch |
| Thread chip is content-width in milestone comments | PASS | 157px in a 322px column |
| Milestone comments submit on Enter, Shift+Enter newline | PASS | Verified in browser |
| Bold, underline, strike, code and emoji moved out of the upfront row | PASS | Only in the `+` menu and shortcuts |
| Italic replaced by an emoji button | PASS | Emoji button present, italic in the `+` menu |
| Mentions work in channels, project messages and DMs | PARTIAL | Compose and send pass; posted chips are inert (D2) |
| `@everyone` in channels and project rooms, not DMs | PASS | UI and server assertions |
| Reactions on milestone comments | PASS | CRUD, persistence and realtime |
| All conversation scopes support mentions | PASS | DM, channel, project, edit, thread reply |
| Cross-viewer realtime correctness | FAIL | D1 |

---

## 8. Test data added (dev database only)

- Channel `channel-qa-mentions-1795772794` ("QA Mentions Channel") with the three QA members.
- Project room message: `@everyone project mention test`.
- Channel message: `@everyone channel mention test`.
- Comment `cc75c9dd...` ("QA enter submit check 2026") with ❤️ and 🎉 from the owner and 👍 from the client.
- DM first message now carries 13 distinct reactions to exercise the 12-chip overflow and `+1 more`.
- Archived project room message "archived reaction test" with one 👍.
- DM message "user mention test" was soft-deleted to exercise the delete flow.
- All temporary probe rows were removed. One stray client reaction added during exploration was removed.
- No production data was touched.

---

## 9. Recommended next steps

1. **Fix D1 first.** Make realtime reaction data viewer-neutral and add a two-viewer regression test. Strip or recompute `reactions` in message and comment update events.
2. **Fix D2.** Wrap the message timeline and thread body in `MentionProvider` with `{ orgSlug, conversationId }`.
3. **Fix D3.** Filter project-room mention users to active participants, and make the validation rule independent of whether a project or milestone chip is present.
4. **Add coverage before merge.** Commit reaction service tests, route tests, RLS negative tests, cross-viewer realtime tests and the trailing-ZWJ emoji case.
5. **Low polish.** Add the mention button to the message composer, anchor the emoji picker to the emoji button, keep the add-reaction affordance after the last chip, neutralize read-only chip labels, filter the current user from comment mentions, and consider placing `@everyone` after people.

**Release recommendation: HOLD** until D1 is fixed, with D2 and D3 fixed in the same pass or explicitly accepted as follow-ups.

---

## 10. Fix status (30 November 2026)

All defects and warnings in this report were fixed on branch `feature/message-ux-ui` in commit `6701940`.

| Item | Fix | Verification |
|---|---|---|
| D1 | Reaction payloads now carry complete `reactorIds`; broadcasts clear the actor's `reactedByMe`, and each client derives its own pressed state. Message and comment update payloads are neutral too. | Two browser contexts on the same project room: owner's own 👍 stayed pressed while the client saw it unpressed, and the client's ❤️ stayed pressed for the client while the owner saw it unpressed. |
| D2 | The posted message body now sits inside `MentionProvider`, so people, project and milestone chips open correctly. | A new DM mention rendered as a link to `/people/...` with the profile label. |
| D3 | Project room mention search reads people from active participants, and user mentions are validated against participation even when a project or milestone chip is also present. | Code review and typecheck; validation now uses one rule. |
| D4 | `mentionsEnabled` is passed to the message composer and the message edit toolbar. | The composer showed "Mention a person, project or milestone" in the browser. |
| D5 | The emoji popover is anchored to the emoji button, not the plus button. | Emoji button left `362px`, popover left `362px`. |
| D6 | An editable reaction row keeps its add button when no chips remain. | A new message with zero reactions showed "Add a reaction". |
| D7 | A read-only chip uses a neutral label with no "Activate" wording. | Archived room chip read "👍 1 reaction from Room QA Owner." and was disabled. |
| D8 | Project mention search excludes the signed-in user. | Comment picker no longer offered `Room QA Owner`; `Room QA client` was first. |
| D9 | Reaction emoji rejects a leading, trailing or doubled zero-width joiner. | New `emoji.test.ts` cases pass. |
| W1 | Backspace on the empty line below an image or GIF removes the void block. | Typechecked implementation in the shared comment editor. |
| W6 | People are listed before `@everyone` in the mention picker. | Comment picker showed people first. |
| GIF cache | The cache key includes the viewer, so a personalized feed is not shared. | Code review. |
| `added` flag | Reports `true` only when a reaction row was actually inserted. | Code review. |
| Rollback race | A failed toggle now reverts only the viewer's emoji against the current cache. | Code review and typecheck. |

**Checks after the fix:** Biome 792 files, web TypeScript, API TypeScript, web 175 tests, API 572 tests, and the web production build all pass.

**Release recommendation after the fix:** the D1 blocker and the D2 and D3 functional gaps are resolved. The remaining coverage gap is the absence of committed database integration tests for reaction services and RLS; the unit tests now cover viewer reconciliation and the emoji edge case.
