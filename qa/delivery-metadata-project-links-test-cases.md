# Test cases: milestone delivery metadata, identity and project links

Feature under test: commit `902221c` on `feature/new-field-projects`.
Related report: `qa/delivery-metadata-project-links-test-report.md`.

Legend for Result:

- PASS: executed and matched the expected result.
- PASS (code): verified by reading the implementation plus a unit or database check, not by a browser action.
- NOT RUN: intentionally out of scope for this pass, with the reason stated.
- FAIL: executed and did not match the expected result.

## A. Milestone reference

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| REF-01 | Multi word project prefix | Create a milestone in "Room QA Project 1795772794" | Prefix is `RQP` (first letter of up to three words) plus hyphen plus five characters | PASS |
| REF-02 | Single word project prefix | Unit: "Acme" | Prefix `ACM` | PASS |
| REF-03 | Accented Latin name | Unit: "Équipe Design" | Prefix starts `ED`, output matches the pattern | PASS |
| REF-04 | Non Latin name falls back to slug | Unit: "نور" with slug "noor" | Prefix `NOO` | PASS |
| REF-05 | No usable name or slug | Unit: "!!!" / "---" | Prefix `MS` | PASS |
| REF-06 | Four word name | Unit: "Alpha Beta Gamma Delta" | Prefix `ABG` (three initials only) | PASS |
| REF-07 | Confusable characters excluded | Generate 50 references | No `I`, `L`, `O` or `U` in the random part | PASS |
| REF-08 | Malformed references rejected | Unit pattern check for lowercase, I/L/O/U, one letter, four initials, four random characters | All rejected | PASS |
| REF-09 | Unique per workspace | SQL over 73 backfilled rows | Zero duplicate `(organization_id, reference)` pairs | PASS |
| REF-10 | Reference is immutable | UI and API review | No create/update field writes `reference` after insert | PASS (code) |
| REF-11 | Reference remains after rename | N/A | Reference is stored, not derived from the title | PASS (code) |
| REF-12 | Reference is copied | Click "Copy milestone reference" in the detail | Button shows a copied state | PASS |
| REF-13 | Reference is searchable | Search box: `81BW8`, `81bw8`, `RQP-81BW8` | Same single milestone found each time | PASS |

## B. Branch name

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| BR-01 | Default branch | Create a milestone | Branch equals the lowercased reference, for example `rqp-81bw8` | PASS |
| BR-02 | Backfill branch | SQL over backfilled rows | Every branch equals `lower(reference)` when no custom branch exists | PASS |
| BR-03 | Branch is editable | Change to `feature/rqp-81bw8-qa` and blur | Saved to the database and shown on the row | PASS |
| BR-04 | Nested and dotted branches | Unit: `release/1.2.0`, `feat/HND-4KQ7M.tests` | Accepted | PASS |
| BR-05 | Revision syntax rejected | Unit: `a..b`, `a//b`, `a@{b`, `a~b`, `a^b`, `a:b`, `a?b`, `a*b`, `a[b`, `a\b` | All rejected | PASS |
| BR-06 | Leading and trailing rules | Unit: `.hidden`, `ends.`, `ends/`, `/starts`, `-starts`, `@` | All rejected | PASS |
| BR-07 | Segment rules | Unit: `a/.hidden`, `a/b.lock` | Rejected | PASS |
| BR-08 | Whitespace and control characters | Unit: space, tab, newline | Rejected | PASS |
| BR-09 | Length boundary | Unit: 120 characters accepted, 121 rejected | Boundary holds | PASS |
| BR-10 | Empty branch rejected | Detail: clear the branch and blur | Inline error "A milestone needs a branch name"; database unchanged | PASS |
| BR-11 | Editable while locked | Lock the milestone, change the branch | Save succeeds | PASS |
| BR-12 | Copy branch | Click "Copy branch name" | Button shows a copied state | PASS |
| BR-13 | Invalid branch from the detail | Enter `bad branch` and blur | Inline error; database keeps the previous branch | PASS |

## C. Project links

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| LNK-01 | Create dialog fields | Open New project | Repository, Development, Staging and Production fields plus the client visibility note | PASS |
| LNK-01a | Create a project with links | Fill name, repository and production, submit | Project created; database stores both links; Overview card shows both; throwaway project deleted afterwards | PASS |
| LNK-02 | Settings fields | Open project Settings as owner | Same four fields, empty when no links exist | PASS |
| LNK-03 | Save all four links | Fill four https values and Save details | Success toast; database stores all four; Overview card lists all four | PASS |
| LNK-04 | Invalid scheme in the form | `javascript:alert(1)` and save | Inline error, nothing saved | PASS |
| LNK-05 | Server URL validation | Unit: javascript, data, ftp, credentials, relative, spaces, over 500 characters | All rejected | PASS |
| LNK-06 | Valid URL shapes | Unit: https, http localhost, uppercase scheme, unicode host | Accepted | PASS |
| LNK-07 | Whitespace trimming | Unit: `  https://example.com  ` | Stored as `https://example.com` | PASS |
| LNK-08 | Clear one link | Empty Development and save | Database sets it to null; Overview card lists the other three | PASS |
| LNK-09 | Clear all links | Empty all four and save | Database nulls all four; card returns to the add state | PASS |
| LNK-10 | Overview card | Open the project Overview | "Repository and deployments" card with label, host and path | PASS |
| LNK-11 | Link safety | Inspect the anchors | `target="_blank"`, `rel="noreferrer noopener"`, http(s) only | PASS |
| LNK-12 | Copy a link | Click the copy action on Production | Button shows a copied state | PASS |
| LNK-13 | Client sees production only | Sign in as the project client | Only Production is rendered, no repository, development or staging | PASS |
| LNK-14 | Client API payload | Fetch the project detail as the client | repository, development and staging are null; production is present | PASS |
| LNK-15 | Owner and member see all | Owner and member API payloads | All four links returned | PASS |
| LNK-16 | Org owner with client project role | Unit: `toProjectRow` | Org owner counts as staff and sees all four | PASS |
| LNK-17 | Client cannot edit | Client opens project Settings | No inputs, no save button, read-only summary and an explanatory line | PASS |
| LNK-18 | Archived project | Code review of `canEdit` and `assertWritable` | Links cannot be edited while archived | PASS (code) |
| LNK-19 | Link maximum length | Unit: exactly 500 accepted, 501 rejected | Boundary holds | PASS |

## D. Tags

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| TAG-01 | Create from the create dialog | New tag named "Backend" | Tag created, attached to the draft, success toast | PASS |
| TAG-02 | New tag auto-selects | Create "Frontend" while drafting | Tag is selected in the draft and in the created milestone | PASS |
| TAG-03 | Empty name | Submit the tag dialog with no name | Inline error "Give the tag a name." | PASS |
| TAG-04 | Duplicate name, different case | Create "backend" when "Backend" exists | Server error "A tag with that name already exists in this project." | PASS |
| TAG-05 | Name length | Unit: 1 and 40 accepted, 0 and 41 rejected | Boundary holds | PASS |
| TAG-06 | Whitespace collapse | Unit: "  Front   end  " | Stored as "Front end" | PASS |
| TAG-07 | Default colour | Create without choosing | Stored as `#19382d` | PASS |
| TAG-08 | Custom colour | Pick a palette swatch | Stored as its lowercase hex value | PASS |
| TAG-09 | Invalid colour | Unit: red, #fff, #gggggg | Rejected | PASS |
| TAG-10 | Rename | Manage tags, rename "Frontend" to "Frontend UI" | Database, picker, detail and list row all show the new name | PASS |
| TAG-11 | Recolour | Change the colour to a pale swatch | Database and chips use the new colour | PASS |
| TAG-12 | Delete confirmation | Click Delete on a tag | Confirmation copy names the tag and warns about every milestone | PASS |
| TAG-13 | Delete cascades | Confirm delete of a tag attached to a milestone | Catalog row and assignment rows removed; chip disappears | PASS |
| TAG-14 | Remove from milestone | Click the X on a tag chip | Assignment removed, tag stays in the catalog | PASS |
| TAG-15 | Add from the detail | Create "Design" from the detail picker | Tag is created and attached to the milestone | PASS |
| TAG-16 | Project scoped | Inspect the filter and picker catalogs | Only this project's tags appear | PASS |
| TAG-17 | Cross project tag rejected | Create a tag in another project, send its id to this milestone | 400 "One of those tags is not in this project." | PASS |
| TAG-18 | Unknown tag rejected | Send a random UUID | Same 400 message | PASS |
| TAG-19 | Client can read | Client fetches the tag catalog | 200 | PASS |
| TAG-20 | Client cannot write | Client POST and DELETE a tag | 403 "You can review milestones but not change them." | PASS |
| TAG-21 | Catalog cap | Code review: 100 tags per project | Create returns a clear error at the cap | PASS (code) |
| TAG-22 | Assignment cap | Code review: 20 tags per milestone | Schema and picker cap at 20 | PASS (code) |
| TAG-23 | Tag filter options after rename | Rename a tag while it is in the filter list | Filter menu shows the new name | PASS |
| TAG-24 | Tag filter options after delete | Delete a tag that is selected in the filter | Filter option disappears and the selection is pruned | PASS |
| TAG-25 | Chip text contrast | Measure contrast for custom colours | At least 4.5:1 for the small chip text | PASS (fixed; see report section 13) |
| TAG-26 | Chip overflow | Code review: long names | Name truncates, full value in the title attribute | PASS (code) |
| TAG-27 | Reset colour with null | PATCH a tag with `{"color": null}` | 200; the tag returns to the default `#19382d` | PASS (fixed; see report section 13) |

## E. Phase and version

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| PV-01 | Create with phase and version | Phase 2, version `v1.0.0-qa` | Stored and shown on the row | PASS |
| PV-02 | Phase bounds | Unit: 1 and 999 accepted | Accepted | PASS |
| PV-03 | Phase outside bounds | Unit: 0, 1000, -1, 2.5 | Rejected | PASS |
| PV-04 | Empty phase | Unit and UI: empty string | Stored as null | PASS |
| PV-05 | Clear phase | Detail: clear phase and blur | Database null; phase chip disappears | PASS |
| PV-06 | Version shapes | Unit: `v1.2.0`, `MVP`, `2026.11`, `v1.2.0-rc.1+build.5` | Accepted, casing preserved | PASS |
| PV-07 | Version length | Unit: 32 accepted, 33 rejected | Boundary holds | PASS |
| PV-08 | Invalid version | Detail: `bad version` and blur | Inline error; database unchanged | PASS |
| PV-09 | Clear version | Detail: clear version and blur | Database null; version chip disappears | PASS |
| PV-10 | Version punctuation | Unit: unicode, spaces, leading dot | Rejected | PASS |
| PV-11 | Editable while locked | Lock, then change phase and version by UI and API | Saves succeed | PASS |
| PV-12 | Numeric coercion leniency | Unit: `0x10`, `1e2`, `5.0`, `+5`, `-5` | Rejected as non-decimal strings | PASS (fixed; see report section 13) |
| PV-13 | Phase facet refresh | Change phase from 2 to 3, then 5 | Old phase disappears from the filter; the current value appears | PASS |
| PV-14 | Version facet refresh | Change version from `v1.0.0-qa` to `v1.1.0-qa` | Old version disappears; the current value appears | PASS |
| PV-15 | Status history naming | Open the detail | The old "Time in phases" card is labelled "Status history" | PASS |
| PV-16 | Out of range in the create dialog | Type 1000 and click Create | Inline "The phase must be between 1 and 999." and no request | PASS (fixed; see report section 13) |

## F. Filters

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| FLT-01 | Phase filter | Select Phase 3 | Only milestones with that phase | PASS |
| FLT-02 | Version filter | Select `v1.1.0-qa` | Only milestones with that exact version | PASS |
| FLT-03 | Tag filter | Select "Design" | Only milestones carrying that tag | PASS |
| FLT-04 | OR within one type | Select "Backend" and "Design" | Milestones with either tag | PASS |
| FLT-05 | AND across types | Phase + version + tag that do not all match | Zero rows | PASS |
| FLT-06 | Empty state | The AND above | "No milestones match these filters" plus Clear filters | PASS |
| FLT-07 | Clear filters | Click Clear filters | Status, phase, version, tag, assignee, due and lock reset; full count returns | PASS |
| FLT-08 | Remembered filters | Select three filters, visit Overview, return | All three still selected | PASS |
| FLT-09 | Search not remembered | Type a search, navigate away and back | Search box is empty | PASS |
| FLT-10 | Stale phase pruned | Seed remembered phase 999, reload | Selection dropped; full list shown, no false empty state | PASS |
| FLT-11 | Stale version pruned | Seed remembered `v9.9.9`, reload | Selection dropped | PASS |
| FLT-12 | Stale tag pruned | Seed a random tag id, reload | Selection dropped | PASS |
| FLT-13 | Deleted tag prunes filter | Select a tag, delete it through the API | Filter resets automatically and the list returns | PASS |
| FLT-14 | Board filtering | Select Phase 3 on the board | One card and "1 of 1 shown" | PASS |
| FLT-15 | Case insensitive reference search | `81bw8` | Same result as uppercase | PASS |
| FLT-16 | No match search | `zzzz9` | "No milestones match" empty state | PASS |
| FLT-17 | Malformed query | Unit: `phase=abc,0,1000`, bad version, long ids | Ignored or clamped; no SQL error | PASS |
| FLT-18 | Query caps | Unit: 30 phases, 20 versions, 20 tags | Clamped to 20, 10, 10 | PASS |
| FLT-19 | Controls hidden with no data | Fresh project with no phases, versions or tags | The three metadata filters are not rendered | PASS |

## G. Cards and detail

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| CARD-01 | List row chips | List view | Reference, phase, version, tags and branch on the row | PASS |
| CARD-02 | Board card chips | Board view | Same metadata on the card | PASS |
| CARD-03 | More than two tags | Code review | Two chips plus "+N" | PASS (code) |
| CARD-04 | Long branch | Code review | Truncates with the full value in the title | PASS (code) |
| CARD-05 | Detail Delivery section | Open a milestone | Reference, branch, phase, version and tags with a copy action on reference and branch | PASS |
| CARD-06 | Detail edits reach the list | Change phase, version, tags on the detail | Row updates without a reload | PASS |
| CARD-07 | Board detail sheet | Open a card from the board | The same detail sheet shows the delivery fields | PASS |
| CARD-08 | Locked detail | Lock the milestone | Title and document frozen; branch, phase, version, tags still editable | PASS |
| CARD-09 | Mobile detail | 390 px viewport, open a row | Detail sheet opens with all delivery fields, no horizontal overflow | PASS |
| CARD-10 | Mobile list | 390 px viewport | Reference and branch render without horizontal overflow | PASS |

## H. Permissions and security

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| SEC-01 | Unauthenticated tag and facet routes | curl with no cookie | 401 | PASS |
| SEC-02 | Outsider tenant probe | Sign in as a non-member and fetch project, tags and facets | 404 for all three | PASS |
| SEC-03 | Client milestone writes | Client PATCH, tag create and tag delete | 403 with the review-only message | PASS |
| SEC-04 | Client project settings | Client opens Settings | Read-only; no inputs or save | PASS |
| SEC-05 | Link leakage over the wire | Client project response | Internal links are null, not merely hidden | PASS |
| SEC-06 | New tables under RLS | `bun run db:verify-rls` | 37/37 checks pass, including both tag tables | PASS |
| SEC-07 | Cross tenant tag write | RLS suite | Rejected with SQLSTATE 42501 | PASS |
| SEC-08 | Unsafe link schemes | Unit and renderer guard | javascript and data never render as anchors | PASS |
| SEC-09 | URL credentials | Unit and renderer guard | Rejected and not rendered | PASS |

## I. Realtime

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| RT-01 | Phase and version across tabs | PATCH from tab 1, inspect tab 2 | Tab 2 shows the new phase and version without reload | PASS |
| RT-02 | Tag rename across tabs | Rename a tag from tab 1 | Tab 2 chip updates | PASS |
| RT-03 | Tag removal across tabs | Clear the tag set from tab 1 | Tab 2 chips disappear | PASS |
| RT-04 | Tag delete prunes a filter | Select a tag, delete it elsewhere | Open tab drops the filter and reloads the list | PASS |
| RT-05 | Metadata invalidates both surfaces | Change phase while a filter is active | List and board refetch so a row cannot stay in a filter it no longer matches | PASS |

## J. Data, migration and regression

| ID | Scenario | Input / steps | Expected | Result |
|---|---|---|---|---|
| REG-01 | Migration applies cleanly | `bun run test:db` on a fresh `app_test` | Migrations, bootstrap and backfill succeed | PASS |
| REG-02 | Backfill completeness | SQL over the dev database | 73 of 73 rows have reference and branch | PASS |
| REG-03 | Backfill idempotence | Run the script again | "every milestone already has a reference", no writes | PASS |
| REG-04 | Reference uniqueness in the database | Unique partial index | Insert collision is rejected | PASS (code + index) |
| REG-05 | API unit suite | `bun test` in `apps/api` | 660 pass, 208 skipped, 0 fail | PASS |
| REG-06 | API integration suite | `bun run test:db -- --drop` | 832 pass, 0 fail | PASS |
| REG-07 | Web suite | `bun test` in `apps/web` | 277 pass, 0 fail | PASS |
| REG-08 | Types and builds | tsc, API compile, web production build | All pass | PASS |
| REG-09 | Lint and format | `bun run check`, `bun run format` | Clean | PASS |
| REG-10 | Change request to milestone | Code review of `move.ts` | Phase, version and tags are carried into the new milestone | PASS (code) |
| REG-11 | Project create with links | Browser: create a project with a repository and production link | Stored and rendered; same validator as edit | PASS |
| REG-12 | Archived project writes | Code review of `assertWritable` | Tag and milestone writes rejected while archived | PASS (code) |
| REG-13 | Delete confirmation case | Unit: exact, uppercase and spaced project names | Matches case-insensitively; a different name is rejected | PASS (fixed; see report section 13) |
| REG-13 | Existing milestone behaviour | Full suites plus browser pass | No regression in status, dates, assignees, comments or lock | PASS |
