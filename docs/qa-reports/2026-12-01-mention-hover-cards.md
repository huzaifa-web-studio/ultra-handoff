# QA Report: Project and Milestone Mention Hover Cards (`feature/chips-message`)

**Date:** 1 December 2026
**Branch:** `feature/chips-message`
**Product commit tested:** `231f3c5 feat: add hover previews for project and milestone mentions`, plus the three QA fixes in this pass
**Environment:** local dev stack, `apps/web` on `localhost:3000`, `apps/api` on `localhost:3001`, Postgres 18.6, Redis, QA workspace `qa-rooms-1795772794`
**Browser:** Chrome via the DevTools protocol, 1280x800 desktop and 390x844 touch emulation, light and dark themes
**Code changes made:** three low severity fixes (D1, D2, D3). No schema or migration changes.

---

## 1. Verdict

**Ready to merge after the three QA fixes below.**

The project and milestone chips now open hover cards that match the existing person card: delayed hover, keyboard focus, touch long press, Escape, Tab into the card, loading skeleton, cached preview read, and a graceful unavailable state. The composer keeps plain chips. A covered or inert timeline renders the chips without a preview trigger.

Two low severity defects were found and fixed during the pass: the milestone due date tooltip rendered "Unknown date", and both error cards claimed a permission problem when the target had actually been deleted. A third low severity defect, the client side date revival that caused the tooltip failure, was fixed at the API client boundary.

No high or medium severity defects remain.

---

## 2. Code review

**Reviewed and acceptable**

- The project card reads `GET /projects/:projectId/access`, the same read the chip click already used for its access check. One response serves both, and the preview adds no query because `loadProjectAccess` already selects the fields.
- The milestone card reads `GET .../milestones/:milestoneId/preview`. The service reuses `requireProject`, `requireMilestoneRecord`, `toSummaries` and `toProjectSummary`, so the visibility rule and the summary mapping are identical to the list and detail reads.
- Both preview reads answer 404 for a project or milestone the caller cannot see, matching the click path. The API integration tests exercise the visibility rule for members, a sibling project, a hidden project and another organization.
- The cards mount only while the popover is open. The network panel confirms the preview request is made on hover, never while the page renders a chip.
- Query keys live under the existing project and milestone prefixes. `syncMilestone` and `applyMilestoneEvent` patch the preview summary, and delete removes it. No new invalidation wiring was needed.
- The suppression context was extracted to `hover-card-suppression.tsx` and is shared by the person, project and milestone previews. The covered timeline chip has no `aria-haspopup`, while the same chip inside the thread panel does. This was verified in the DOM.
- The composer branch in `mention-element.tsx` returns before the preview wrappers, so a chip being typed is a plain anchor. A hover on it produced no card.
- A milestone mention without a stored `projectId` returns the plain chip, so an older node cannot issue a request to the wrong project.
- The card tries to be an addition, not a replacement: the chip remains a real link, and the card's own link uses the current slug from the preview.
- No `any`, no direct colors, dates use the shared helpers, and every new file carries a header and logic comments.

---

## 3. Tests written and run

### 3.1 Automated tests added

- `tenant-boundary-projects.integration.test.ts`: the project access preview returns identity, current slug, status and member count for a member; it rejects a hidden project and another organization.
- `tenant-boundary-milestones.integration.test.ts`: the milestone preview returns the summary and parent project for a member; it rejects a hidden project, a sibling milestone id and another organization.

### 3.2 Commands

| Command | Result |
|---|---|
| `bun run format` | pass |
| `bun run check` | pass, 820 files |
| `bunx nx run-many -t typecheck` | pass, `ui`, `api`, `web` |
| `bunx nx run api:test` | 602 pass, 202 skipped, 0 fail |
| `bunx nx run api:test:db` | 768 pass, 0 fail |
| `VITE_API_URL=https://api.example.com bunx nx run web:build` | pass |

The integration run logs Redis connection warnings because the test environment has no reachable Redis host. The suite still passes; no test depends on a live Redis.

### 3.3 Manual browser scenarios

| ID | Scenario | Surface | Result |
|---|---|---|---|
| HC-01 | Project chip card, name, status, member count, updated date, current link | Channel message, light | PASS |
| HC-02 | Milestone chip card, title, status, project, due, assignee, link | Channel message, light | PASS |
| HC-03 | Project card in dark theme | Channel message, dark | PASS |
| HC-04 | Milestone card in dark theme | Channel message, dark | PASS |
| HC-05 | Project chip card | Milestone comment | PASS |
| HC-06 | Milestone chip card | Milestone comment | PASS |
| HC-07 | Milestone chip card | Project room message | PASS |
| HC-08 | Project chip card inside a thread panel | Thread panel | PASS |
| HC-09 | Composer project chip opens no card | Channel composer | PASS |
| HC-10 | Keyboard focus opens the project card | Channel message | PASS |
| HC-11 | Tab enters the card, Escape closes it and restores focus | Channel message | PASS |
| HC-12 | Keyboard milestone card, Tab and Escape | Channel message | PASS |
| HC-13 | Touch long press opens the project card | 390x844 touch | PASS |
| HC-14 | Loading skeleton while the preview request is delayed | Channel message | PASS |
| HC-15 | Covered timeline chip has no trigger, panel chip does | Milestone comments | PASS |
| HC-16 | Renamed project: card shows the current name and the current slug link | Channel message | PASS |
| HC-17 | Deleted project: unavailable state, no link | Channel message | PASS |
| HC-18 | Deleted milestone: unavailable state, no link | Channel message | PASS |
| HC-19 | Archived project: ARCHIVED badge and link | Channel message | PASS |
| HC-20 | Person mention profile card still opens | DM message | PASS |
| HC-21 | `@everyone` chip has no card | Channel message | PASS |
| HC-22 | Preview request only on hover | Network panel | PASS |
| HC-23 | Project card with a description, clamped to two lines | Channel message | PASS |
| HC-24 | Due date tooltip shows the absolute day beside the relative label | Channel message | PASS after fix |
| HC-25 | Date surfaces after the client parse change: milestone list due labels, detail edited label, person card member since, milestone card tooltip | Milestones, DM, project room | PASS |

### 3.4 Evidence highlights

- The network panel shows `GET /projects/66f526c9.../access` and `GET /projects/.../milestones/1944049b.../preview` only after the first hover. No preview request is made while the page renders.
- The keyboard run focused the project chip, opened the card after the delay, moved focus to `Open project` on Tab, and returned focus to the chip on Escape. The milestone card behaved the same way.
- On touch, React Aria labelled the chips `Long press to open preview`. A 750 ms touch press opened the project card at 390x844.
- The delayed-fetch run showed `aria-busy="true"`, the stored logo and four skeletons, then the full card after the response.
- The covered timeline check found two copies of the chip: the inert timeline copy had no `aria-haspopup`; the thread panel copy had `aria-haspopup="dialog"` and opened a card.
- After renaming a temporary project, the chip label kept the old name, the card showed the new name, and the card's link carried the new slug.

---

## 4. Findings and fixes

### D1 (Low, fixed): the milestone due date tooltip rendered "Unknown date"

**Impact:** The visible label read "Due tomorrow", but the absolute date companion on the same element was "Unknown date". The card was still usable, but the tooltip contradicted the label and broke the day month year rule.

**Root cause:** Eden Treaty revives date shaped strings into `Date` objects. The API returns `dueDate: "2026-12-02"`, and the client receives a `Date`. The tooltip built `${milestone.dueDate}T00:00:00`, which is invalid for a `Date`, so `formatDate` returned its fallback.

**Fix:** Normalize the day with `normalizeDay` before formatting. The tooltip now reads `2 Dec 2026` for a milestone due tomorrow. The same helper already protected the visible label and the overdue check.

**Verified:** Hovered `QA Testing soon`, tooltip `2 Dec 2026`, label `Due tomorrow`.

### D2 (Low, fixed): the error card claimed a permission problem for a deleted target

**Impact:** A deleted project or milestone showed "You do not have access to this project" or "You do not have access to this milestone". The reader may have had access before the delete, so the copy blamed the wrong cause.

**Fix:** Both 404 states now read "This project is unavailable" and "This milestone is unavailable". The state is still distinguishable from a generic failure, and no link is offered.

**Verified:** Deleted a temporary project and a temporary milestone after posting mentions to them. Both cards showed the new copy with zero links.

### D3 (Low, fixed): the API client revived date strings into `Date` objects

**Impact:** Every date shaped string in an API response arrived as a `Date`, even though the generated response type says `string`. This latent mismatch caused D1 and can break any future code that treats a date field as text.

**Root cause:** Eden Treaty revives ISO looking values during `JSON.parse` unless `parseDate` is disabled.

**Fix:** The shared treaty client in `apps/web/src/lib/api.ts` now sets `parseDate: false`, so the runtime matches the declared types. The shared date helpers already accept both forms, and the milestone card still normalizes the day defensively.

**Verified:** Reloaded the app and checked the milestone list due labels (`9 Dec 2026`, `Due tomorrow`, `Overdue by 4 days`), the detail `Edited yesterday`, the person card `Member since 27 Nov 2026`, and the milestone card tooltip `2 Dec 2026`. The web build and typecheck pass afterwards.

---

## 5. Observations and warnings

- **W1: Rename snapshots remain by design.** A chip keeps the name and slug captured when the mention was written. The card now shows the current name and its link uses the current slug, so the stale label no longer hides the current state.
- **W2: Placement near the bottom edge.** When a chip sits close to the composer, the popover opens over the composer rather than the transcript. It stays inside the viewport and closes on pointer leave. This is consistent with the person card and not a defect.
- **W3: The milestone card shows the relative due label only.** The absolute day is in the `title`, following the rule that a relative label is a companion. The visible label keeps the product's existing list behavior.
- **W4: Test data uses the app's soft delete.** The temporary messages and the temporary comment were deleted through the app, so the QA channel shows "This message was deleted" rows. This is the app's delete semantics, not a leftover published message.
- **W5: The archived project named "Room QA Archive" is active.** Its name is historical. The archived state was verified with `Room QA PreArchived`, which is genuinely archived.
- **W6: The milestone locked line was not exercised in the browser.** It is a simple conditional on `lockedAt`; the surrounding card and the locked state are covered by existing milestone tests.

---

## 6. Not re-run

- No live second user without project access was used. The unavailable state was verified through deletion, and the access rule itself is covered by the tenant boundary integration tests.
- No notification, email or push assertion. This feature does not write notifications.
- The full workspace regression suite was not repeated. The affected API integration files and the typechecked, built web app were run.

---

## 7. Files changed

**API**

- `apps/api/src/services/project/types.ts`, `detail.ts`, `index.ts`, `routes/projects/index.ts`
- `apps/api/src/services/milestone/types.ts`, `list.ts`, `index.ts`, `routes/milestones/index.ts`
- `apps/api/src/services/tenant-boundary-projects.integration.test.ts`
- `apps/api/src/services/tenant-boundary-milestones.integration.test.ts`

**Web**

- `apps/web/src/components/hover-card-suppression.tsx` (new)
- `apps/web/src/components/rich-text/mentions/project-mention-hover-card.tsx` (new)
- `apps/web/src/components/rich-text/mentions/milestone-mention-hover-card.tsx` (new)
- `apps/web/src/components/rich-text/mentions/mention-element.tsx`
- `apps/web/src/components/member-hover-card.tsx`
- `apps/web/src/features/projects/api.ts`, `hooks.ts`
- `apps/web/src/features/milestones/api.ts`, `hooks/keys.ts`, `hooks/reads.ts`, `hooks/sync.ts`, `hooks/index.ts`
- `apps/web/src/features/milestones/milestone-page.tsx`, `comments/comment-tab.tsx` (imports only)
- `apps/web/src/lib/api.ts` (the shared treaty client)

**Docs**

- `ARCHITECTURE.md`
- this report

---

## 8. Environment notes

- The development stack ran through `bun run docker:dev`. The first reload during the pass hit transient `ERR_CONNECTION_RESET` responses from the Vite dev server while it recompiled; a reload recovered.
- The production web build requires `VITE_API_URL`. The pass used a placeholder origin only to validate that the build compiles.
- QA data used: workspace `qa-rooms-1795772794`, project `room-qa-1795772794`, channel `channel-qa-mentions-1795772794`, milestone `QA Testing soon`, DM with `Room QA client`, and three temporary projects and two temporary milestones created through the API for the rename, archived and unavailable checks. The temporary projects and milestones were deleted, and the test messages and comment were soft-deleted through the app.

---

## 9. Recommendation

Merge. The feature is complete for the surfaces that render mention chips, and the date type mismatch is now fixed at the shared API client. The remaining observations are intentional product behavior, QA fixture naming or test coverage notes, not defects.
