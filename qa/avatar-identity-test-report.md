# Avatar Identity QA Report

**Image, icon and emoji avatars for projects and channels**

**Feature:** Project and channel avatars with image, curated icon or single emoji, plus an optional background colour, and a single-avatar popover editor
**Branch:** `feature/icon-emoji-avatar`
**Commit under test:** `74ae9dc feat: add image, icon and emoji avatars`
**Date:** 2 December 2026
**Tester:** QA pass requested by the product owner
**Environment:** Dev Docker stack (`ultra-dev`), web `http://localhost:3000`, API `http://localhost:3001`, Postgres `app` database, Chrome 158
**Workspace:** `/home/huzaifa/Work/HWS/ultra handoff/ultra-handoff`

**No product code was changed during this pass.** The working tree was left clean at the commit above. The only artefacts are this report and the QA data listed at the end.

---

## 1. Verdict at time of audit

**Not ready to ship as is.**

The core model is right and most of the feature works: one avatar is rendered everywhere, the popover editor is usable, the three identity types persist independently, removal falls back correctly, and project, channel, sidebar, table, overview and mention picker all read the stored identity.

Four problems block a confident release:

1. The custom hex colour field cannot apply a typed colour, and merely focusing then blurring it can apply a colour the user never chose.
2. Ink on mid-light tiles fails WCAG contrast badly (as low as **1.94:1**), including the curated sage swatch.
3. Mention chips keep the write-time avatar, so changing a project (or person) avatar leaves old chips showing the old icon or image.
4. Closing channel settings without saving keeps the discarded draft, so a later Save can persist values the user thought they cancelled.

The rest are medium and low UX, accessibility and performance issues, detailed below.

All findings are now resolved. See section 1a for the fix commit and verification.

---

## 1a. Resolution

All findings were fixed on `feature/icon-emoji-avatar` in commits `83bbc97` and `1ef721e`. This report is kept as the QA snapshot at `74ae9dc`; the notes below record what changed and how each fix was verified.

| ID | Status | Verification |
|---|---|---|
| F-01 | Fixed | Typed `#ff0000` applies live, survives Enter, and persists as `#ff0000`. Focusing and blurring the hex field with no colour stored leaves `avatar_color` null. |
| F-02 | Fixed | Ink is chosen by comparing both brand inks. Sage now renders graphite at 6.01:1; mid-light custom tones are 4.99:1 or better. Added a unit test over every curated swatch. |
| F-03 | Fixed | Mention media and labels are refreshed on read for messages, comments, change requests, milestone scope and milestone descriptions. The old chip now shows the live palette identity while its stored body still says rocket, and the label follows a rename. Cached chips are patched on an appearance save too. |
| F-04 | Fixed | Superseded by the dedicated settings page: there is no dialog draft to discard. Leaving the page without Save keeps the stored name and avatar, and reopening starts from the saved values. |
| F-05 | Fixed | The avatar popover always opens below the trigger with a viewport cap. Rechecked on desktop and 500x844 in project settings, channel create and channel settings; it no longer covers the dialog title or tabs. |
| F-06 | Fixed | Search matches the key, label and aliases. `rocket` and `camera` both find their icons. The clear option is hidden while searching and the empty state sits inside the bordered grid. |
| F-07 | Fixed | Saving channel settings shows a `Channel settings saved.` toast. |
| F-08 | Fixed | An appearance-only save patches project and mention caches in place. Measured one PATCH and zero follow-up GETs per change. |
| F-09 | Fixed | Lighthouse accessibility is 100 with no failed accessibility audits. Sidebar timestamps use stronger tokens, links keep their content name when expanded, and group actions are 24x24. |
| F-10 | Fixed | Emoji scale is roughly 60 percent of the tile at every size (16, 20, 24 and 48px). |
| F-11 | Fixed | The emoji tab says `Stored emoji` when the active identity is an icon, and the image tab still exposes a stored colour for clearing. |
| F-12 | Fixed | Opening Custom scrolls the colour controls into view, and the identity tabs stay sticky at the top of the popover. |
| F-13 | Fixed | The hex field is named `Hex`. Avatar initials and other decorative avatar content are `aria-hidden`. |
| F-14 | Fixed | Upload feedback stays until the next action; verified still present more than 10 seconds later. |
| F-15 | Fixed | The settings button now says `Save details` with a line explaining that the avatar saves automatically. |
| CA-14 | Fixed | The channel header reads `1 member`. |
| New | Fixed | Mention chips no longer nest a block avatar element inside a paragraph, removing the hydration console error. |

Regression run after the fixes: Biome 837 files clean, API and web TypeScript clean, API unit 618 pass / 203 skip, API integration 785 pass, web unit 252 pass (including 17 new contrast tests), production builds pass.

---

## 2. Scope and method

Three passes, in this order:

1. **Static review** of the identity components, API validation, upload policies, persistence paths and mention snapshot path.
2. **Automated tests:** existing suites plus a temporary probe suite for the identity value model and ink contrast. The probe suite was removed after the run.
3. **Hands-on browser testing** in Chrome at 1440x900 and 500x844, light and dark, covering project settings, project create, channel create, channel settings, sidebar, projects table, overview, mention picker, message chips, uploads, keyboard and empty/error states. Database state was checked after every write.

---

## 3. Findings summary

| ID | Severity | Area | Status | Finding |
|---|---|---|---|---|
| F-01 | High | Functional / UX | Confirmed | Custom hex colour cannot be applied; focus plus blur applies an unchosen colour |
| F-02 | High | Accessibility | Confirmed | Ink contrast on mid-light tiles fails WCAG, including the sage swatch (1.94:1) |
| F-03 | High | Data consistency | Confirmed | Mention chips keep the avatar snapshot from writing time |
| F-04 | Medium | UX / State | Confirmed | Closing channel settings without Save keeps the discarded draft |
| F-05 | Medium | UI layout | Confirmed | Avatar popover flips above and covers the dialog header, worst with the emoji tab |
| F-06 | Medium | UX | Confirmed | Icon search only matches curated labels, not common icon names |
| F-07 | Medium | UX | Confirmed | No save confirmation in channel settings |
| F-08 | Medium | Performance | Confirmed | Each appearance save causes 3 full project refetches |
| F-09 | Low | Accessibility | Confirmed | Lighthouse: label/content name mismatch, sidebar timestamp contrast, 20px group actions |
| F-10 | Low | Visual polish | Confirmed | Emoji glyphs look small at `sm` and `default` sizes |
| F-11 | Low | UX | Confirmed | Emoji tab says "Selected" for a stored emoji even when the active identity is an icon |
| F-12 | Low | UX | Confirmed | Expanded custom colour controls require inner scrolling and hide the hex field |
| F-13 | Low | A11y naming | Confirmed | Hex field accessible name is "Hex colour Hex"; entity initials are not `aria-hidden` |
| F-14 | Low | UX | Confirmed | Upload success copy auto-dismisses after 3 seconds |
| F-15 | Low | UX | Confirmed | Project settings shows "Save changes" while appearance saves automatically |

---

## 4. Detailed findings

### F-01 (High) Custom hex colour cannot be applied, and blur can apply an unchosen colour

**Area:** `apps/web/src/components/identity/color-picker.tsx`
**Type:** Functional, data integrity, negative path

**Reproduction A, typed colour ignored**

1. Open project settings, open the avatar popover, stay on the Icon tab.
2. Click `Custom` to expand the colour controls.
3. Select the hex field, select all, type `#ff0000`.
4. Press Enter, or Tab away.

**Expected:** the tile turns red and `avatar_color` becomes `#ff0000`.
**Actual:** the tile stays gold, the field snaps back to `#D8B65C`, and the database remains `#d8b65c`.

Observed twice, in two separate sessions, on the same build.

**Reproduction B, focus plus blur applies a colour nobody chose**

1. Start with no background colour (`avatar_color = null`), identity icon.
2. Expand `Custom`.
3. Click into the hex field, then click away without editing anything.

**Expected:** nothing changes.
**Actual:** the avatar immediately becomes `#19382d` (the fallback colour) and the value is persisted by the autosave queue. Database verified as `#19382d` after the blur.

**Likely cause (code review):** the hex `Input` owns `onBlur` and `onKeyDown` handlers that call `onChangeEnd(value ?? current)`. `value` is the previous parent value, and `current` is `FALLBACK_COLOR` when the parent value is null. The call re-renders `ColorField` with the old colour, which discards the typed text. This explains both A and B.

**Impact:** the advertised custom colour path is effectively broken, and the fallback case silently changes user data.

**Suggested fix direction (not applied):** do not commit on blur or Enter; let `ColorField`'s own `onChange` flow through, and only persist when the picker actually reports a change, for example from `ColorArea`, `ColorSlider` or the picker's settled value. Track the live hex in a ref instead of the stale prop.

---

### F-02 (High) Ink contrast on mid-light tiles fails WCAG

**Area:** `apps/web/src/components/identity/contrast.ts` and `entity-avatar.tsx`
**Type:** Accessibility, visual

The ink is chosen with a luminance threshold of 0.45. The crossover where graphite and ivory have equal contrast is around 0.223 luminance, so colours between roughly 0.22 and 0.45 get ivory when graphite would be far more readable.

Measured contrast ratios for the curated swatches, using the implementation as shipped:

| Swatch | Chosen ink | Contrast |
|---|---|---|
| `#19382d` | ivory | 11.40:1 |
| `#315345` | ivory | 7.65:1 |
| `#d8b65c` | graphite | 6.69:1 |
| **`#a4b4a7` (sage)** | **ivory** | **1.94:1** |
| `#2f6b6b` | ivory | 5.46:1 |
| `#386b85` | ivory | 5.20:1 |
| `#2f7651` | ivory | 4.90:1 |
| `#946a16` | ivory | 4.33:1 |
| `#b84242` | ivory | 4.82:1 |
| `#5f5470` | ivory | 6.28:1 |
| `#29332f` | ivory | 11.66:1 |
| `#f5f2e9` | graphite | 11.66:1 |

Custom mid-light colours fail the same way:

| Custom colour | Contrast with chosen ink |
|---|---|
| `#a0a0a0` | 2.34:1 |
| `#b0b0b0` | 1.94:1 |
| `#b8b0a0` | 1.92:1 |

Visually confirmed with the sage swatch: a cream palette glyph on sage is almost invisible in the 80px editor tile and in the sidebar.

**Impact:** WCAG 1.4.3 (text) and 1.4.11 (non-text contrast) failure for a first-class curated choice. Low-vision users cannot read the icon.

**Suggested fix direction (not applied):** choose the ink by comparing the contrast of both brand inks and returning the higher one, rather than using a single luminance cut-off, and add a unit test over every curated swatch.

---

### F-03 (High) Mention chips keep the avatar snapshot from write time

**Area:** `apps/api/src/services/mention-media.service.ts` (write time only), `mention-element.tsx` / `mention-avatar.tsx` (render the stored fields)
**Type:** Data consistency, user-reported

`resolveMentionMedia` runs only on create and update. The stored mention node carries `image`, `avatarKind`, `avatarIcon`, `avatarEmoji`, `avatarColor` and is rendered directly. Changing the entity later does not rewrite old bodies.

**Confirmed end to end**

1. Set the project to icon rocket with a gold background.
2. In the project room, type `@room`, choose the project, send the message. The chip renders rocket on gold.
3. Go to settings and change the project icon to palette.
4. Return to messages and reload. The sidebar and the project overview show the palette. The message chip still shows the rocket.

Stored body after the change:

```
{"key":"project:66f526c9-...","avatarKind":"icon","avatarIcon":"rocket","avatarColor":"#d8b65c","image":"/files/...png", ...}
```

**Additional observation:** the project mention hover card (which fetches live data) would show the new identity, so chip and card can disagree. In this pass the hover card did not open in the message timeline at all under automation, so the disagreement could not be captured visually; the data source difference is clear from the code.

**Same class of issue for people:** user mention chips store the person's image at write time as well. Renaming a project also leaves the old label in old chips, although the click resolves the current slug.

**Workarounds today:** editing the message re-runs `resolveMentionMedia` and refreshes its chip. That is not discoverable.

**Impact:** old conversations become visually wrong after a rebrand or avatar change, which is exactly the reported complaint. This is the main data-consistency gap in the feature.

**Fix options (not applied):**
- Resolve mention identity at read time for the returned page, batched per page (one query per entity kind), keeping the snapshot as a first-paint fallback.
- Or resolve live identity on the client from a small project identity map or cached project query, and keep the stored values as a placeholder.
- Keep `sameMentionBody` semantics in mind: a read-time rewrite must not be written back on unrelated edits.

---

### F-04 (Medium) Closing channel settings without Save keeps the discarded draft

**Area:** `apps/web/src/features/messages/channel-settings.tsx`
**Type:** UX, state safety

Reproduction:

1. Open a channel, open Channel settings.
2. Change the avatar to a different emoji, or edit the name.
3. Close the dialog with X without pressing Save settings.
4. Reopen Channel settings.

**Expected:** the dialog shows the saved channel values.
**Actual:** the discarded emoji and name are still in the dialog. The database is unchanged, but the stale draft is one Save away from being persisted. Observed with avatar and name: avatar `😀` and name `qa-avatar-channel-EDITED` survived close and reopen; the database stayed `😁` and `qa-avatar-channel`.

**Cause:** the dialog stays mounted and the reset effect only reacts to server fields changing. Closing does not reset local state.

**Impact:** accidental save of values the user cancelled. Also affects the channel image, topic and visibility.

---

### F-05 (Medium) Avatar popover flips above and covers the dialog header

**Where:** channel create dialog, channel settings dialog, project settings on mobile
**Type:** UI layout, responsive

- In the channel create dialog on desktop, selecting the Emoji tab grows the popover. It flips above the trigger, starts around y=0 to y=97, and covers the `Channels` title, the Create/Browse tabs and the channel name field. On mobile at 500px it covers the title and tabs and is visually detached from the avatar tile.
- In project settings at 500px the icon popover opens above the avatar and covers the top navigation and page title, even though there is room below in the viewport.
- With `Custom` expanded, the colour area is half visible and the hue slider and hex field are below the popover's internal scroll.

The popover stays within the viewport, so it is usable, but it obscures the context the user is editing and looks broken at the sizes audited.

**Likely cause:** the overlay is constrained by the dialog or scroll container rather than the viewport, so it flips up and overlaps the header.

---

### F-06 (Medium) Icon search only matches curated labels

**Area:** `icon-tab.tsx` filters on `definition.label`

Searching `rocket` returns "No icon matches that search." although the rocket icon is present and labelled "Launch". Searching `camera` fails although a camera icon exists and is labelled "Photo". Searching `launch` does find it. This is a discoverability problem: users search for what they see, not for the curated theme.

Also:
- The `None` option remains in the filtered grid, so a search result is always preceded by an unrelated option.
- The empty state is rendered below the bordered grid, not inside it.

**Suggested direction:** add aliases per icon, for example `rocket`, `launch`, `spaceship`, and match against key plus label plus synonyms.

---

### F-07 (Medium) No save confirmation in channel settings

Pressing `Save settings` writes the values (database verified) but the button returns to its normal state, the dialog stays open, and no toast or inline confirmation appears. The avatar and sidebar behind the dialog update, but they are dimmed and mostly hidden. A user cannot tell whether the save succeeded, and may press it again.

The project settings page has the same gap in a different form: the appearance autosaves silently, but the page-level `Save changes` button still exists and does not save appearance.

---

### F-08 (Medium) Every appearance save causes three full refetches

Measured from browser resource timing on localhost:

**One icon change:**
- `PATCH /orgs/.../projects/<id>` about 21 to 30 ms
- `GET /orgs/.../projects/sidebar`
- `GET /orgs/.../projects?status=active&sort=name&direction=asc&page=1&pageSize=20`
- `GET /orgs/.../projects/by-slug/<slug>`

That is 4 requests per selection. Five sequential keyboard changes produced 20 requests. Five selections dispatched in one tick coalesced to 2 PATCHes plus 6 GETs, which shows the queue works, but the invalidation amplification remains.

The PATCH response already returns the full project detail (`project`, `members`, `viewer`, about 1.7 KB). Writing that response into the detail cache and updating the list and sidebar entries in place, or debouncing invalidation, would remove most of this traffic. On a real network each change costs four round trips instead of one.

Also observed: frequent background `GET /orgs/.../notifications/summary` calls during the session, unrelated to this feature but adding to the request noise.

---

### F-09 (Low) Lighthouse accessibility findings

Snapshot audit of project settings, desktop:

- Accessibility **93**
- Best Practices **100**
- SEO **100**
- Agentic Browsing **50** (`llms.txt` recommendation, unrelated)

Failed audits:

1. **color-contrast:** sidebar preview timestamps at 4.07:1 (`#87958b` on `#19382d`, 9.6px). Needs 4.5:1. Two nodes.
2. **label-content-name-mismatch:** 11 sidebar links. The accessible name is the project or channel name, while the visible text also contains avatar initials and the preview line. This is partly pre-existing sidebar behaviour, but the new initials/emoji fallbacks contribute.
3. **target-size:** the sidebar `Create or browse channels` and `New message` buttons are 20x20, below the 24x24 minimum, with 20px spacing. Pre-existing but visible near the new channel avatars.

The avatar popover itself passed naming and target-size checks: dialog named "Change avatar", pencil trigger 28x28.

---

### F-10 (Low) Emoji glyph sizes look undersized

- Sidebar (`sm`, 32px tile): 14px emoji.
- Channel header (`default`, 40px tile): 16px emoji.
- Editor (`xl`, 80px tile): 48px emoji.

The emoji reads as a small sticker in the centre of a large tile at the two smaller sizes, especially next to a 32px channel name. Consider a larger emoji scale per size, or a slightly smaller tile.

---

### F-11 (Low) "Selected" in the emoji tab can contradict the active identity

With the active identity set to an icon, the Emoji tab still shows `Selected: 😀` for the retained emoji and offers `Clear emoji`. This is technically true (the emoji is stored) but reads as though the emoji is the current avatar. The background colour row is also hidden in the Image tab while the colour is still stored, so a user cannot see or clear it without switching tabs.

Consider wording such as `Stored emoji: 😀` or a small "active" marker on the current tab.

---

### F-12 (Low) Expanded custom colour controls need inner scrolling

At desktop height the expanded area is only partly visible; the hue slider and hex field are reached by scrolling inside the popover. At mobile width the popover opens above the trigger and the same controls are clipped by the footer. The panel works but the expansion is not brought into view when opened.

---

### F-13 (Low) Small accessible naming issues

- The hex input's accessible name is `"Hex colour Hex"` because the `ColorField` has `aria-label="Hex colour"` and also renders a visible `Hex` label.
- In `entity-avatar.tsx`, the icon, hash and emoji content are `aria-hidden`, but the initials span is not. Inside a list link with an explicit `aria-label`, the visible initials become visible text that is not part of the accessible name, which is one source of the Lighthouse name mismatch.
- The popover dialog is named "Change avatar" from the trigger, which is correct.

---

### F-14 (Low) Upload success copy disappears quickly

After a valid upload the tab shows the new image and Replace/Remove, but the success sentence ("Image updated." or "Image uploaded. Save to apply it.") auto-dismisses after 3 seconds. In the channel flow the "Save to apply it" reminder is easy to miss, and a user may leave the dialog believing the image was already saved.

---

### F-15 (Low) Conflicting save affordances in project settings

The avatar saves automatically, while the page still shows a `Save changes` button for name, description and slug. There is a small "Saves automatically" note inside the popover, but outside it the page suggests one save action. Consider a section-level "Appearance saves automatically" hint or moving the avatar into its own section.

---

## 5. Test cases executed

Legend: PASS, FAIL, PARTIAL (works with a caveat), N/A (not reachable in this environment).

### Project avatar

| ID | Case | Result |
|---|---|---|
| PA-01 | Settings shows exactly one avatar, 80px, with a pencil badge | PASS |
| PA-02 | Pencil badge target is at least 24x24 (measured 28x28) | PASS |
| PA-03 | Popover opens by mouse and by keyboard (focus plus Enter) | PASS |
| PA-04 | Popover has Image, Icon, Emoji tabs and the active kind is preselected | PASS |
| PA-05 | Popover footer says "Saves automatically" for project settings | PASS |
| PA-06 | Icon grid renders the curated set, selected icon highlighted | PASS |
| PA-07 | Icon search filters by curated label (`launch`) | PASS |
| PA-08 | Icon search finds common names (`rocket`, `camera`) | FAIL (F-06) |
| PA-09 | Selecting an icon updates the avatar, sidebar, table and overview live | PASS |
| PA-10 | Icon change persists to the database | PASS |
| PA-11 | Keyboard arrow in the icon radio group selects and persists | PASS |
| PA-12 | Colour swatch updates the tile live and persists | PASS |
| PA-13 | `Default` clears the colour and restores the themed tile | PASS |
| PA-14 | Curated sage tile keeps the icon readable | FAIL (F-02, 1.94:1) |
| PA-15 | Custom area drag updates the tile live and persists on release | PASS |
| PA-16 | Typing a hex and pressing Enter applies it | FAIL (F-01) |
| PA-17 | Focusing then blurring the hex field with no edit changes nothing | FAIL (F-01, applies `#19382d`) |
| PA-18 | Upload a valid PNG, see progress and the new image | PASS |
| PA-19 | Upload a GIF, see a clear rejection and no database change | PASS |
| PA-20 | Upload an oversized file (39 MB), see a clear rejection | PASS |
| PA-21 | Remove image asks for confirmation, Cancel keeps it | PASS |
| PA-22 | Remove image and confirm: falls back to the stored icon or emoji, else initials | PASS |
| PA-23 | Select an emoji: tile, sidebar and database update | PASS |
| PA-24 | Clear the emoji with an image stored: the image returns | PASS |
| PA-25 | Clear the icon with an image stored: the image returns | PASS |
| PA-26 | Retained image is not rendered alongside the icon or emoji | PASS |
| PA-27 | Escape closes the popover and returns focus to the pencil | PASS |
| PA-28 | Tab is trapped in the popover and returns to the trigger | PASS |
| PA-29 | Popover fits the viewport at 500x844 | PASS (but opens above and covers the header) |
| PA-30 | Popover is legible in dark mode | PASS |
| PA-31 | Old project image object is deleted after replacement (404) | PASS |
| PA-32 | Current project image is publicly readable without a session (200) | PASS |

### Channel avatar

| ID | Case | Result |
|---|---|---|
| CA-01 | Channel create shows one avatar with initials fallback | PASS |
| CA-02 | Channel create popover says "Applies when you save" | PASS |
| CA-03 | Create a channel with an emoji and a colour | PASS |
| CA-04 | Emoji and colour appear in the sidebar and channel header | PASS |
| CA-05 | Channel settings shows the saved identity | PASS |
| CA-06 | Changing the identity and pressing Save persists it | PASS |
| CA-07 | Closing without Save leaves the database unchanged | PASS |
| CA-08 | Reopening after close shows the saved values | FAIL (F-04, stale draft kept) |
| CA-09 | Save shows a confirmation | FAIL (F-07) |
| CA-10 | Channel image upload shows progress and saves with Save settings | PASS |
| CA-11 | Channel image is readable from the public `/files` route | PASS |
| CA-12 | Channel create emoji popover does not cover the dialog title | FAIL (F-05) |
| CA-13 | Channel create popover usable at 500x844 | PARTIAL, covers title and tabs |
| CA-14 | Header member count reads "1 member" | FAIL (copy shows "1 members") |

### Mentions

| ID | Case | Result |
|---|---|---|
| ME-01 | Mention picker shows the project's current icon and colour | PASS |
| ME-02 | Sending a message stores the identity snapshot with the chip | PASS |
| ME-03 | Chip renders the stored icon and colour | PASS |
| ME-04 | After changing the project avatar, the old chip updates | FAIL (F-03, stays on the old icon) |
| ME-05 | After a reload, the old chip updates | FAIL (F-03) |
| ME-06 | Chip hover card agrees with the chip | N/A, hover card did not open under automation |
| ME-07 | User mention chips follow a later avatar change | FAIL by design (same snapshot path) |

### Cross-surface and non-functional

| ID | Case | Result |
|---|---|---|
| XS-01 | Sidebar, projects table, overview card and picker all read live identity | PASS |
| XS-02 | Icon on an uncoloured sidebar tile inherits the sidebar ink | PASS |
| XS-03 | Uncoloured and coloured tiles render in dark mode | PASS |
| XS-04 | Rapid selection changes coalesce writes | PARTIAL, 5 in one tick produced 2 PATCHes |
| XS-05 | Autosave failure restores the last persisted value | N/A, loopback could not be isolated with offline emulation |
| XS-06 | Lighthouse accessibility snapshot | 93, findings in F-09 |

---

## 6. Automated tests

| Suite | Command | Result |
|---|---|---|
| Biome | `bun run check` | 836 files, no fixes |
| TypeScript API | `bunx tsc -p apps/api/tsconfig.json --noEmit` | clean |
| TypeScript web | `bunx tsc -p apps/web/tsconfig.json --noEmit` | clean |
| API unit | `cd apps/api && bun test` | 618 pass, 203 skip, 0 fail |
| API integration | `TEST_DATABASE=1` with `app_test` | 785 pass, 0 fail |
| Web unit | `cd apps/web && bun test` | 235 pass, 0 fail |
| Production web build | `VITE_API_URL=... bunx nx run web:build` | pass |
| QA probe suite (temporary) | identity value model, removal fallbacks, icon parity, normalisers, ink contrast | 24 pass, 0 fail |

The probe suite encoded the fallback rules and reported the contrast measurements above. It was removed after the run, so it is not part of the branch.

---

## 7. Performance observations

| Measurement | Value |
|---|---|
| Appearance PATCH (localhost) | 21 to 30 ms |
| Follow-up GETs (sidebar, list, detail) | 7 to 16 ms each |
| Requests per single change | 4 (1 PATCH, 3 GET) |
| 5 sequential keyboard changes | 20 requests |
| 5 changes dispatched in one tick | 8 requests (2 PATCH, 6 GET) |
| `identity-editor` chunk | 118.8 KB raw, 34.5 KB gzip |
| Lazy emoji picker chunk | 32.3 KB raw, 11.1 KB gzip |
| Main entry chunk | 565.7 KB raw |
| Upload flow | `POST /uploads` 201, S3 PUT, `POST /complete` 202 then 200 (documented poll) |

The identity editor chunk includes the 60 icon Lucide imports, React Aria colour components, tabs and popover. The colour picker and icon grid are only needed once the popover opens, so they could be split further if this chunk is on a hot path (project settings and channel dialogs only).

---

## 8. Verified working (regression evidence)

- One avatar tile in every editor. No second preview anywhere, including the Image tab.
- Values are stored independently: selecting an icon after an emoji keeps the emoji, and vice versa; the image stays stored through both.
- Removal fallback order works: emoji cleared with image, image; icon cleared with image, image; image cleared with icon, icon; nothing left, initials.
- Project appearance autosaves through a serialized queue and survives a refresh.
- Channel appearance saves only with the Save button.
- API validation rejects an unknown icon key, prose instead of one emoji, a 3-digit hex, CSS injection strings, and an image URL outside the organization prefix.
- Database checks for kind, icon length, emoji length and six-digit colour exist and the migration is applied.
- Upload validation rejects wrong MIME types and files over 5 MB with clear, user-facing copy.
- Replaced project images are cleaned up (old object 404, new object 200).
- Dark mode, the mobile layout, keyboard open/close, focus return and the radio group arrow behaviour work.
- Mention picker chips show the live identity, so the picker is consistent even though posted chips are not.

---

## 9. Coverage gaps

- **Autosave failure path:** Chrome network emulation did not isolate the loopback API, so the offline test proved nothing. The PATCH was eventually delivered when the network was restored. Verify the revert and error copy against a stopped API or a fault-injection proxy.
- **Mention hover card:** it did not open in the message timeline during automation, despite the anchor carrying the preview trigger props. Verify manually with a real pointer, and verify it shows the new identity while the chip shows the old one.
- **Cross-tenant and role checks:** covered by integration tests, not re-run through the UI in this pass.
- **Screen reader pass:** only automated accessibility trees and Lighthouse were used, no NVDA or VoiceOver session.
- **Large organization sidebar:** 60 plus projects were not isolated; the initial list is paginated in code but the performance numbers above are from a small workspace.

---

## 10. QA data left behind

These were created or changed by the test pass:

- Channel `qa-avatar-channel` (id `b7d42951-938b-4a46-aeed-0a60af67af16`): image is a blue 512px test PNG, icon `rocket`, emoji `😁`, colour `#d8b65c`, kind `image`.
- Channel `avatar-ux-test`: icon `palette`, no colour.
- Project `Room QA Project 1795772794`: image replaced with the blue test PNG, kind `icon`, icon `rocket`, emoji `😁`, colour `#d8b65c`.
- Message in that project room today at 13:20 containing a project mention chip whose stored snapshot is `rocket` on gold.
- Temporary test PNGs under `/tmp/opencode/qa`.

The database was not restored to its pre-test values. Tell me if you want this data reverted.

---

## 11. Recommended priority

1. Fix the hex field and the blur commit (F-01). Small, contained, stops silent data change.
2. Fix ink selection by choosing the higher contrast ink (F-02), and add a test over every curated swatch.
3. Decide the mention identity strategy and make chips live or refresh them (F-03). This is the reported complaint.
4. Reset channel settings drafts on close (F-04).
5. Fix popover placement inside dialogs and on mobile (F-05).
6. Add icon aliases for search (F-06).
7. Add save confirmation and keep the upload save-reminder visible (F-07, F-14).
8. Reduce invalidation amplification, ideally by writing the PATCH response into the caches (F-08).
9. Address the Lighthouse findings that belong to this feature area, mainly initials naming and sidebar target sizes (F-09, F-13).

---

*No code changes were made. Findings are based on commit `74ae9dc`, the dev database, and Chrome 158 at 1440x900 and 500x844.*
