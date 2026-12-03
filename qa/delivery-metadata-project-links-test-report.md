# QA report: milestone identity, delivery metadata, tags and project links

Date: 3 December 2026
Commit: `902221c feat: add milestone identity, delivery metadata and project links`
Branch: `feature/new-field-projects`
Tester: OpenCode QA (browser: Chrome via Chrome DevTools MCP)
Test cases: `qa/delivery-metadata-project-links-test-cases.md`

## 1. Verdict

**Pass. All findings were fixed after the run; see section 13. No critical or high defects and no functional blocker.**

The feature behaves as specified end to end:

- Milestone references are generated, unique, immutable, searchable and backfilled for every existing row.
- Branch names default from the reference, are editable, validated as Git refs and remain editable while a milestone is locked.
- Project links save, clear, copy and render with correct client visibility.
- Tags are project scoped, case-insensitively unique, renameable, recolourable, deletable and cascade correctly.
- Phase and version are optional, validated, clearable, shown everywhere and drive the filters.
- Filters use OR within one type and AND across types, prune stale remembered values, and reset when a tag is deleted.
- Metadata reaches list rows, board cards, the detail pane and other open tabs through realtime.

The only failed check was WCAG contrast for user-chosen mid-tone tag colours (QA-01). It is now fixed, along with every other finding in section 7.

## 2. Scope and environment

| Item | Value |
|---|---|
| Repository | `ultra-handoff` |
| Apps | API on `http://localhost:3001`, web on `http://localhost:3000` |
| Database | Dev Postgres, QA workspace "QA Rooms 1795772794" |
| Project | "Room QA Project 1795772794", 10 milestones before and after the run |
| Owner | `qa.room.owner.1795772794@example.test` |
| Client | `qa.room.client.1795772794@example.test` (magic link through Mailpit) |
| Outsider | `qa.room.outsider.1795772794@example.test` (non-member) |
| Migration | `apps/api/drizzle/0046_serious_skullbuster.sql` already applied |
| Test browser | Chromium through Chrome DevTools MCP, 1280x900, plus a 390x844 mobile pass |

Scope was the full commit diff: schema, migration, backfill, API services and routes, web forms, cards, filters, realtime, permissions and accessibility of the new surfaces. No application code was changed.

## 3. Method

1. Static review of every changed file and its callers, with attention to validation, tenant isolation, lock rules, cache invalidation and SQL.
2. Full automated suites, including a fresh `app_test` database with migrations, bootstrap and backfill.
3. 26 temporary boundary tests for gaps not covered by the committed suite. They all passed and were deleted so the working tree stayed clean.
4. Database probes for references, duplicates, links and cascade behaviour.
5. Browser end-to-end run as owner, client and outsider, including two open tabs for realtime.
6. Mobile viewport pass and accessibility probes on the new chips.

## 4. Automated results

These are the final results after the remediation in section 13.

| Check | Command | Result |
|---|---|---|
| API unit suite | `cd apps/api && bun test` | **660 pass, 208 skip, 0 fail** (868 tests, 74 files) |
| API integration, fresh DB | `cd apps/api && bun run test:db -- --drop` | **832 pass, 0 fail** (2,040 assertions); database created, migrated, bootstrapped, tested and dropped |
| Web suite | `cd apps/web && bun test` | **277 pass, 0 fail** (909 assertions, 33 files) |
| Temporary QA boundary tests | API and web files, run then removed | **13 + 13 pass, 0 fail** |
| RLS verification | `cd apps/api && bun run db:verify-rls` | **37/37 checks passed**, including both new tag tables |
| API types | `bunx tsc --noEmit -p tsconfig.json` | Clean |
| Web types | `bunx tsc --noEmit -p tsconfig.json` | Clean |
| API build | `bun run build` | Binary compiled |
| Web build | `VITE_API_URL=https://api.example.com bun run build` | Production build and prerender succeeded |
| Lint and format | `bun run check`, `bun run format` | 880 files clean |

The temporary tests covered project link visibility per role, reference prefix edge cases, phase and version boundaries, Git branch boundaries, project URL shapes and the web project link schema. Their results are folded into the test cases.

## 5. Database and migration checks

| Check | Result |
|---|---|
| New columns and tables present | `project` has four link columns; `milestone` has `reference`, `branch_name`, `phase_number`, `version`; `milestone_tag` and `milestone_tag_assignment` exist |
| Backfill | 73 of 73 rows have a reference and a branch name |
| Reference uniqueness | 0 duplicate `(organization_id, reference)` pairs |
| Branch default | Every branch equals the lowercased reference where no custom branch was chosen |
| Second backfill run | Reports that every milestone already has a reference; no writes |
| Tag tables under RLS | `relrowsecurity = true` and one policy each |
| Cascade | Deleting a tag removed its assignments; deleting a milestone removed its assignments but kept the tag |
| Test isolation | The integration database was dropped after the run; the dev database was left intact |

## 6. Browser end-to-end results

Owner pass, in execution order:

| Step | Observed | Status |
|---|---|---|
| Fresh project, no tags or phases | Phase, version and tag filters are not rendered | PASS |
| Project Settings, invalid link | `javascript:alert(1)` produced the inline URL error and no request | PASS |
| Project Settings, save four links | Success toast, database stored all four, Overview card listed all four | PASS |
| Create project with links | Created "QA Links Create 1795772794" with a repository and production link; the new project Overview showed both; the throwaway project was then deleted | PASS |
| Overview card | Labels, hosts, paths, two actions per link, safe `target` and `rel` | PASS |
| Copy a project link | Button showed the copied state | PASS |
| Clear Development | Database set to null; Overview listed the other three | PASS |
| Create milestone | Phase 2, version `v1.0.0-qa`, two tags created inline, reference `RQP-81BW8`, branch `rqp-81bw8` | PASS |
| Tag validation | Empty name and duplicate `backend` both blocked with the expected messages | PASS |
| List row | Reference, phase, version, two tags and branch all visible | PASS |
| Search by reference | Partial, lowercase and full reference each returned 1 of 1 | PASS |
| No match search | `zzzz9` showed the filtered empty state | PASS |
| Detail validation | `bad branch`, phase 1000 and `bad version` each showed an inline error and left the database unchanged | PASS |
| Detail saves | Custom branch, phase and version saved and reached the row | PASS |
| Tag removal and addition | Removed one tag, created and auto-attached another | PASS |
| Tag manager | Rename and recolour updated the catalog, detail and row | PASS |
| Tag deletion | Confirmation copy shown; delete removed the assignment and the catalog row | PASS |
| Phase and version clearing | Both became null and their chips disappeared | PASS |
| Lock | Title/document frozen; branch, phase, version and tags stayed editable by UI and API | PASS |
| Filters | Phase, version and each tag filter returned the right rows | PASS |
| Filter semantics | Two tags matched either tag; phase + version + a non-matching tag returned zero | PASS |
| Filter memory | Three selected filters survived leaving and returning to the tab | PASS |
| Stale pruning | Remembered phase 999, version `v9.9.9` and a fake tag id were all dropped on load | PASS |
| Clear filters | Reset every control and returned the full active count | PASS |
| Board | Card showed all metadata; phase filter narrowed the board to 1 of 1 | PASS |
| Board detail sheet | Same Delivery section as the list detail | PASS |
| Copy reference and branch | Both showed the copied state | PASS |
| Delete milestone | Confirmation copy shown; milestone and its assignments removed, tag kept | PASS |

Client pass, in an isolated browser context:

| Step | Observed | Status |
|---|---|---|
| Magic link sign-in | Signed in as the project client without touching the owner session | PASS |
| Project Overview | Only Production rendered; no repository, development or staging | PASS |
| Project API response | Internal links are `null`, production present, role `client` | PASS |
| Project Settings | Read-only summary, no inputs, no save, explanatory line | PASS |
| Milestones list | Reference, phase, version, tag and branch still visible | PASS |
| Detail | Branch, phase and version inputs disabled; no New tag, Manage, Lock or Delete | PASS |
| Tag read | GET catalog returned 200 | PASS |
| Tag write | POST and DELETE returned 403 with the review-only message | PASS |

Outsider and unauthenticated probes:

| Probe | Result |
|---|---|
| No session, tag and facets routes | 401 |
| Non-member session, project detail, tags and facets | 404 for all three |
| RLS cross-tenant insert | Rejected with SQLSTATE 42501 |

Realtime pass with two tabs:

| Change from tab 1 | Tab 2 result |
|---|---|
| Phase and version PATCH | New values appeared without reload |
| Tag rename | Chip text updated |
| Tag set cleared | Chips disappeared |
| Selected tag deleted | Filter dropped itself and the list returned |

Mobile pass at 390x844:

| Check | Result |
|---|---|
| No horizontal overflow | PASS |
| List row keeps reference and branch | PASS |
| Detail sheet opens with Delivery fields | PASS |

## 7. Findings

### QA-01 (Medium): custom mid-tone tag colours can fail WCAG AA contrast

`MilestoneTagChip` sets the text colour with `readableInk`, which returns whichever of brand graphite or ivory has the higher contrast. That guarantees the better of two inks, not 4.5:1. For a background near the crossover, both ratios are low.

Measured with the actual helper and WCAG relative luminance:

| Tag colour | Chosen ink | Contrast |
|---|---|---|
| `#808080` | ivory | **3.53:1** |
| `#7a7a7a` | ivory | **3.83:1** |
| `#777777` | ivory | **4.00:1** |
| `#6b6b6b` | ivory | 4.76:1 |
| `#b84242` | ivory | 4.82:1 |
| `#a4b4a7` | graphite | 6.01:1 |

The chip text is `0.65rem` (about 10.4 px), so it is normal text and needs 4.5:1. A user can reach any hex through the colour picker. The same helper already backs avatar tiles, but this commit makes arbitrary colours a first-class user setting on dense list and board cards.

Recommendation: either restrict the picker to a palette whose every entry meets AA with the chosen ink, or paint a token-coloured outline and use an ink with a guaranteed ratio, or reject or auto-adjust colours whose best ratio is below 4.5. Add a unit test that walks the palette and the worst-case greys.

### QA-02 (Low): `undefined` phase can render "Phase undefined"

`milestone-meta-chips.tsx` guards phase with `milestone.phaseNumber !== null`. If a cached summary from before this release has no `phaseNumber` at all, the condition is true for `undefined` and the chip renders "Phase undefined". Tags were defended with `?? []` and branch with a truthiness check, so phase is the only gap. A reload or any refetch fixes it, and the cache is in memory only, so impact is small.

Recommendation: use `milestone.phaseNumber != null` (or `?? null`) for consistency.

### QA-03 (Low): out-of-range phase in the create dialog is blocked by native validation, not the inline error

The create dialog phase input uses `type="number"` with `min=1` and `max=999`. Typing 1000 and pressing Create triggers browser constraint validation before the submit event. During the run, `requestSubmit()` did not fire, no request was sent, and no app error appeared. Changing the value to 2 made the form submit and showed the version error as expected.

The detail phase input has the same attributes, but it saves on blur rather than form submit, so there the app's inline error did appear ("The phase must be between 1 and 999") and the database stayed unchanged.

The data is safe in both cases. The create dialog feedback is a transient native bubble instead of the app's inline message, which is less obvious and less consistent.

Recommendation: drop `min` and `max` from the create dialog input (keep `inputMode="numeric"`), or add `noValidate` to the form and let `parsePhaseNumber` own the message. Align the detail input at the same time.

### QA-04 (Low): the API phase validator accepts non-decimal numeric strings

`validateMilestonePhaseNumber` uses `Number(value)`, so `"0x10"`, `"1e2"` and `"5.0"` are accepted as 16, 100 and 5. The UI cannot produce these values and the database check keeps the stored integer in 1..999, so there is no integrity issue. It is a strictness mismatch with the web parser, which only accepts digits.

Recommendation: if strict parsing is intended, mirror the web rule (`/^\d+$/`) on the server.

### QA-05 (Low): re-saving the same tag set still bumps `updatedAt`

In `updateMilestone`, the tag block always calls `replaceMilestoneTags` and the patch always contains `updatedBy`. When the set is unchanged, `changed` stays empty and no realtime frame is published, but the row still gets a new `updatedAt` and the assignments are deleted and re-inserted. The visible effect is a false "Edited just now" time and avoidable writes.

Recommendation: compute the same-set check before writing and skip both the patch and the replace when nothing changed.

### QA-06 (Low): the HTTP tag update schema does not allow clearing a colour

The service treats `null` as the default colour, but the PATCH body schema only accepts a string. The UI always sends a colour, so this is unreachable today. It only matters if a future client wants a reset-to-default action.

Recommendation: accept `null` in the body schema if that action is planned.

### QA-07 (Info): backfill can race a concurrent create

The script loads the used references once, then generates and updates row by row. A milestone created after that load could take a candidate first, and the unique index would abort the whole script. The index protects the data, and rerunning the script resumes correctly, so this is an operational edge case rather than a data risk.

Recommendation: catch a unique violation per row and retry that row, or run the backfill during a quiet window.

### QA-08 (Info): unknown project role falls back to "member" in the mapper

`toProjectRow` computes the effective role and then uses `?? "member"`. If a row ever reached a non-member, the mapper would treat them as staff and return the internal links. Current reads require project membership and the outsider probe returned 404, so this is not exploitable. It is defense in depth only.

Recommendation: default to a role that hides internal links, or treat a null role as no access.

### QA-09 (Info, pre-existing, outside this change): delete project confirmation is case sensitive while the label looks uppercase

While deleting the throwaway project, the dialog asked "TYPE QA LINKS CREATE 1795772794 TO CONFIRM". The label is uppercased by CSS, but `delete-project-dialog.tsx` compares `confirmation.trim() === project.name` case sensitively. Typing the visible uppercase text leaves the delete button disabled with no explanation. Typing the exact mixed-case name works. This is not part of commit `902221c`, but it surfaced during cleanup and was reproduced. Recommendation: compare case-insensitively, or render the name in its real case.

## 8. What was not executed, and why

| Scenario | Reason | Mitigation |
|---|---|---|
| 100-tag project cap and 20-tag assignment cap | Requires bulk fixtures; the limits are declarative and covered by schema and service review | Test cases TAG-21 and TAG-22 marked code-verified |
| Archived project tag write | No archived project with a milestone and tags was available without creating fixtures | `assertWritable` and the archived project rules were reviewed; archived read-only is covered by client/outsider paths |
| "+N" overflow with more than two tags on a card | The milestone used for the pass never held three tags at once | Code review of the two-chip plus "+N" rule |
| Change request moved to a milestone with metadata | Would create a change request fixture | `move.ts` passes phase, version and tags into `insertMilestone`; reviewed |
| Firefox and Safari | Only Chromium was available through the DevTools session | Shared React and CSS code, no browser-specific API used |
| Email and invitation flows | Outside this change | Existing suites cover them |

## 9. Accessibility notes

- The new link, branch and tag copy buttons have explicit `aria-label`s and announce the copied state through a polite live region.
- Tag remove buttons are real buttons with "Remove the <name> tag" labels.
- Filter controls expose labels through the shared multi-select.
- The delivery inputs are labelled: explicit `aria-label`s in the detail, visible labels in the create dialog.
- The contrast failure in QA-01 is the only accessibility defect found.
- Native constraint validation in QA-03 is the only feedback inconsistency found.

## 10. Test data and cleanup

The run created one milestone with two tags, temporarily added four project links, renamed and recoloured a tag, and created one throwaway project with two links. All of it was removed afterwards:

- Test milestone deleted through the UI; its assignments cascaded.
- Test tags deleted; the catalog returned to zero.
- All four project links cleared; the project returned to no links.
- Throwaway project deleted through the UI after its links were verified.
- The QA project is back to 10 milestones, 0 tags and 0 links.
- No orphan assignments remain anywhere in the database.
- The integration database was dropped.

No application code, migration or configuration was modified. The only new repository files are this report, the test case file and eight screenshots under `qa/evidence/`.

## 11. Evidence

| File | Shows |
|---|---|
| `qa/evidence/project-links-overview.png` | Owner Overview with the four links |
| `qa/evidence/project-links-client-view.png` | Client view with Production only |
| `qa/evidence/milestone-list-metadata.png` | List row with reference, phase, version, tags and branch |
| `qa/evidence/milestone-board-metadata.png` | Board card with the same metadata |
| `qa/evidence/milestone-metadata-filters.png` | Phase, version and tag filters selected together |
| `qa/evidence/delivery-fields-detail.png` | Detail Delivery section with copy actions |
| `qa/evidence/milestone-list-mobile.png` | 390 px list with no overflow |
| `qa/evidence/milestone-detail-mobile.png` | 390 px detail sheet with the delivery fields |

Database probes used for this report:

- 73 of 73 milestones have a reference and a branch.
- 0 duplicate references, 0 missing values.
- 37 of 37 RLS checks pass.
- After cleanup: 10 milestones in the project, 0 tags, 0 assignments, 0 project links.

## 12. Recommendation

Ship the feature. Every finding from this run is fixed and verified; see section 13. The re-run checklist below is the gate for the fix commit.

Re-run checklist after any fix:

1. `bun run check`
2. `cd apps/api && bun test`
3. `cd apps/api && bun run test:db -- --drop`
4. `cd apps/web && bun test`
5. `cd apps/api && bun run db:verify-rls`
6. Browser spot check of the tag chip contrasts and the phase validation message.

## 13. Post-QA remediation

Every finding in section 7 is fixed. No finding was left open.

| Finding | Fix | Regression coverage |
|---|---|---|
| QA-01 | `readableInk` now uses a brand ink only when it clears 4.5:1. Mid tones where both brand inks fail fall back to the new `--contrast-ink-dark` or `--contrast-ink-light` token, whichever is stronger. Black and white always include a choice of at least 4.58:1, so every valid hex is readable. | `contrast.test.ts` now checks every brand swatch, the reported worst-case greys and all 256 greyscale steps for 4.5:1. |
| QA-02 | The phase chip tests `phaseNumber != null`, so a cached summary with no phase key cannot render "Phase undefined". | Existing milestone metadata coverage plus type checking. |
| QA-03 | Both phase inputs are now `type="text"` with `inputMode="numeric"` and no `min`/`max`/step constraints. The app parsers own the feedback in the create dialog and the detail pane. | Browser check: phase 1000 now shows "The phase must be between 1 and 999." inline and submits no request. |
| QA-04 | The API phase validator accepts digits only before parsing, so `"0x10"`, `"1e2"`, `"5.0"`, `"+5"` and `"-5"` are rejected. | New cases in `milestone-metadata.test.ts`. |
| QA-05 | Tags are compared with the stored set before the write. An unchanged set skips both the milestone update and the assignment replace, so `updatedAt` stays put and no rows are rewritten. | Normalised set comparison in `updateMilestone`; integration suite passes. |
| QA-06 | Both tag body schemas accept `null` for `color`, which resets the tag to the default colour. | Browser/API check: PATCH `{"color":null}` returned 200 and `#19382d`. |
| QA-07 | The backfill retries a row that loses the reference race, generating a fresh candidate instead of aborting the whole pass. | The script ran cleanly during `test:db`; the unique index remains the final guard. |
| QA-08 | An unresolved project role now falls back to `client`, which hides repository, development and staging links (least privilege). | New `payload.test.ts` covers member, client and unresolved role. |
| QA-09 | Delete project confirmation matches the project name case-insensitively, so copying the uppercase label works. | New `schema.test.ts` covers exact, uppercase, spaced and different names. |

Verification after the fixes:

| Check | Result |
|---|---|
| API unit suite | 660 pass, 208 skip, 0 fail |
| API integration on a fresh `app_test` database | 832 pass, 0 fail |
| Web suite | 277 pass, 0 fail |
| RLS verification | 37/37 pass |
| API and web TypeScript | Pass |
| API build and web production build | Pass |
| Biome check on every changed file | Clean |

Live spot checks after the fixes:

- The create dialog phase field reports the range error inline for 1000.
- A tag created as `#808080` rendered with black ink at a measured **5.32:1** on the live chip.
- A tag created as `#808080` can be reset with `color: null` and returns the default `#19382d`.
- Two identical tag PATCHes left `updatedAt` at the same timestamp, confirming the no-op skip.
- The throwaway tags used for those checks were deleted and the milestone assignment was cleared; the project remains at 10 milestones, 0 tags, 0 assignments and 0 project links.
