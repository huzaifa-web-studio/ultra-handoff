# Presence and last seen system test report

**Date:** 2 December 2026
**Branch:** `feature/online-status`
**Tested code:** `d86739b` (`feat: add online presence and last seen`)
**Scope:** The whole feature: schema and migration, Redis heartbeat, transition
policy, realtime `organization` scope, snapshot endpoint, web store and
provider, and every surface that renders a dot or a status line.
**Environment:** Chromium 158 via Chrome DevTools MCP (desktop 1440x900, mobile
500x844), dev API on port 3001, dev web on port 3000, Postgres 18, Redis.
**Verdict:** PASS with findings. The feature works as designed on the live
stack. One UX regression, one accessibility defect, one operational handoff
gap, and three low severity observations are recorded below. No code was
changed during this pass.

## 1. Summary

| Result | Count |
|---|---|
| Existing automated tests run | 1100 (893 pass, 207 skip, 0 fail) |
| New audit tests written and run | 17, all passing |
| Live API checks | 14, all passing |
| Browser surface checks | 15, 14 passing, 1 not reproducible |
| Performance measurements | 8, all as designed |
| Static checks and builds | 4, all passing |
| Findings recorded | 7 |
| Blocking defects | 0 |

Presence is fast and behaves correctly under the load and mutation tests that
matter for this design: one workspace request per page, one `HGETALL` per five
seconds per workspace, and one transition repainting exactly two DOM nodes.

## 2. Code review

Read in full: `services/presence/{touch,store,snapshot,repo,types,index}.ts`,
`routes/presence.ts`, `db/schema/user-presence.ts`, the migration,
`realtime/{protocol,bus,registry,events}.ts`, the gateway
`{open,message,connections,index}.ts`, `member.service.ts` removal path, the
organization leave route, and the web `features/presence/*`,
`components/presence-dot.tsx`, `user-avatar.tsx` and all seven surfaces.

### Assessment

- **Separation is right.** Live state is Redis with a freshness window, last
  seen is a row. The read path can never be tricked into showing a crashed
  instance as green, and a deploy does not blank the last seen history.
- **Write budget is honest.** Redis at most every 45 seconds, Postgres at most
  every 5 minutes plus one exact write on the last close, one frame per real
  transition. The throttle maps are updated before the await, so concurrent
  pings cannot queue duplicate writes.
- **Registry and Redis are both consulted before an offline decision**, which
  is the only way to survive multi tab and multi replica without flicker.
- **The transport is a genuine third scope,** not a widened user scope. Project
  sockets never subscribe to the workspace topic and the bus routes by
  `organizationId`, so a workspace frame cannot leak into project traffic.
- **The store's identity preservation is correct.** Unchanged people keep the
  same object across a snapshot, so a five minute refresh with no news causes
  zero repaints. Verified live in section 6.
- **Failure posture is right.** Every Redis and Postgres call in the presence
  path is caught, so a presence fault can never fail a socket frame, a member
  removal, or a page.

### Findings

See section 7 for the full list. The two worth reading first are the former
member DM header (D1) and the avatar link accessible name (D2).

## 3. Automated tests

### Existing suites, unchanged

| Suite | Command | Result |
|---|---|---|
| API | `bun test` in `apps/api` | 629 pass, 207 skip, 0 fail, 836 tests, 71 files |
| Web | `bun test` in `apps/web` | 264 pass, 0 fail, 31 files |

The 207 skips are the existing integration tests that need fixtures, not new
skips.

### New audit tests written for this pass

Written outside the repository in `/tmp/opencode/presence-audit`, run against
the real modules. They are not part of the branch.

| File | What it adds | Result |
|---|---|---|
| `store.extra.test.ts` | Adds an unknown person from a transition, clear emits once, snapshot removal emits, identity survives a growing snapshot, unsubscribe stops delivery, a `lastSeenAt` change while online is applied | 6 pass |
| `format.extra.test.ts` | "Active now" under a minute, future timestamp tolerance, hour rounding, unparseable timestamp behaviour, online title | 5 pass |
| `touch.integration.test.ts` | Real Redis, real publish channel, real tenant database: one online frame, no frame for a second tab, 45 second throttle holds, stays online while a tab remains, offline after the 20 second grace with last seen stored, `forgetPresence` clears the heartbeat | 6 pass |

Total 17 new assertions across 3 files, 26 expectations, all passing. The
integration file takes 22.7 seconds because it waits out the real grace window
instead of mocking the clock.

### Static checks and builds

| Check | Result |
|---|---|
| `nx run-many -t typecheck -p api web` | Pass, both |
| `bunx biome check` over 853 files | Clean, no fixes applied |
| `nx run api:build` | Pass |
| `nx run web:build` with `VITE_API_URL` | Pass |

## 4. Live API verification

Authenticated against the dev stack as the QA workspace owner.

| Check | Result | Evidence |
|---|---|---|
| Snapshot returns 200 | Pass | `{"users":[{"userId":"...","online":false,"lastSeenAt":"2026-12-02T11:26:17.141Z"},{"userId":"...","online":true,...}]}` |
| Payload size | Pass | 212 bytes for 2 people, about 110 bytes per person |
| Cold read (DB plus Redis) | Pass | 5.1 ms |
| Warm read (Redis snapshot) | Pass | 2.9 ms, cache TTL observed at 4.94 s |
| 50 concurrent requests | Pass | 122 ms wall for all 50, no errors |
| Per request Redis cost | Pass | 10 sequential requests produced 1 `HGETALL` and 0 `HGET`, one cache rebuild in five seconds |
| Unauthenticated | Pass | 401 |
| Another workspace's org slug | Pass | 404 for all three tested slugs, indistinguishable from a missing workspace |
| Unknown org | Pass | 404 |
| Online person with no stored row | Pass | Owner appears online from the heartbeat alone, which exercises the merge fallback |
| Row written on connect | Pass | `user_presence` row created, keyed by org and person |
| Row updated on disconnect | Pass | `last_seen_at` moved to the settle time, `updated_at > created_at` |
| Write throttle in the wild | Pass | Two live sessions wrote at 11:31:46 and 11:31:56, then again at 11:37:04 and 11:37:07, a 5 minute 11 to 18 second gap |
| Transition clears the snapshot cache | Pass by inspection | `clearPresenceSnapshot` is called from `publishPresence`, only on transitions |

## 5. Browser UX and UI

Signed in as the QA workspace owner, with one other member and one client in
the workspace.

| Surface | Dot | Text | Result |
|---|---|---|---|
| DM sidebar row | Top right, `#8fd8ab`, 10 px, ring matches the rail | None | Pass, and the unread marker stays bottom right so the two cannot collide |
| DM header | Bottom right of the avatar, `#2f7651`, 10 px, plus a 6 px inline dot | `Offline`, then `Online` live, then `Active 12 minutes ago` | Pass |
| DM header title | N/A | `Last active 2 Dec 2026, 16:16` | Pass, day month year |
| Members table | 8 px dot inside the avatar, sr-only `Online` | Row text | Pass, and the account badge now reads `VERIFIED` |
| Profile header | 16 px dot on the extra large avatar | `Online` / `Offline`, title `Online now` / `Not active yet` | Pass |
| Channel member list | 10 px dot | None | Pass, see D2 |
| Milestone assignee stack | 8 px dots on five rows | sr-only `Assigned to ...` plus `Online` | Pass |
| Member hover card | Not triggered in this Chrome build | Code renders `PresenceStatus` next to the role chip | Reviewed, trigger present (`aria-haspopup="dialog"`), interaction not reproducible |

Live transition test without a second account: a `presence.changed` envelope was
published to the workspace topic on the realtime Redis channel, which is the
same frame the server sends. The browser went from `Offline` to `Online` with
all three dots appearing, then to `Active 12 minutes ago` with every dot
removed, with no reload and no extra fetch. This exercises the bus routing, the
personal socket subscription to the workspace topic, the envelope filter, the
store and all three indicators in one pass.

Theme and responsive checks:

| Check | Result | Evidence |
|---|---|---|
| Light theme dot | Pass | `rgb(47, 118, 81)` on the panel, contrast about 5.4:1 |
| Dark theme dot | Pass | `rgb(143, 216, 171)`, switched by the token, not by a class hack |
| Sidebar dot on forest | Pass | `rgb(143, 216, 171)` against `#19382d`, contrast about 7.8:1 |
| Mobile 500x844 DM header | Pass | Status visible at 48x16 px, no horizontal overflow, `scrollWidth` equals `innerWidth` |
| Mobile members table | Pass | Table scrolls inside its own container, page does not overflow, dot still 8 px |
| Console | Pass | No errors, no React key warnings, no failed queries |

## 6. Performance verification

The design claim is that a transition repaints only the avatars for that
person. Measured, not assumed:

| Measurement | Result |
|---|---|
| Baseline mutations in the members table with no presence traffic | 0 |
| Mutations for one person going offline | Exactly 2 nodes removed: the dot span and its sr-only label |
| Mutations elsewhere in the table | 0 |
| Long tasks during the transition | 0 |
| Presence network requests per page load | 1, for the whole workspace |
| Presence requests per avatar, hover, DM open, profile open | 0 |
| Client frames added | 0, it rides the existing 20 second ping |
| Client timers added | 0, the provider reuses the query cache |

The only page level number that looks bad is the dev mode LCP of 4.78 seconds
on a cold, cache bypassed reload of the members page. That is the Vite dev
server shipping unbundled modules with HMR and the React development build. It
is not attributable to presence, which contributes one 212 byte request and one
small module. A production LCP number would need a built bundle and a cold CDN,
which this pass did not measure.

## 7. Findings

### D1, a former member's DM header lost "No longer in this workspace"

**Severity:** Medium, UX and trust.
**Where:** `conversation-view.tsx:371` passes `presenceUserId` whenever the
conversation is direct and nobody is typing. `conversation-identity.tsx:82`
then renders `PresenceStatus` in place of `status`.

The status line had a dedicated branch for `counterpart && !counterpart.isMember`
that said `No longer in this workspace`. That branch is now unreachable for a
direct chat, because presence wins first. A person who left the workspace will
read as `Offline` or `Not active yet`, which suggests they are simply away.

The state is reachable: `toParticipantView` always returns a `userId` and sets
`isMember: false` for a former member, and history stays readable by design.
The current dataset has no direct conversation with a non member participant,
so this was verified by code reading, not reproduced live.

Suggested direction: pass `presenceUserId` only when `counterpart.isMember`,
otherwise keep the existing `status` line.

### D2, the avatar link does not expose the online state, and two surfaces are colour only

**Severity:** Medium, accessibility.
**Where:** `presence-dot.tsx:50`, `user-avatar.tsx:69`,
`channel-settings-page.tsx:698`, `nav-direct-row.tsx:96`.

Lighthouse accessibility scores 100 on the members page, but the
`label-content-name-mismatch` audit fails on three avatar links, one of them the
online row:

- visible text label `RQ Online`
- accessible name `View profile for Room QA Owner`

The dot's sr-only `Online` sits inside a link that has an explicit `aria-label`,
so the label wins and the screen reader never hears `Online` from the link. The
same audit node also fails for rows without a dot, because the initials `RQ` are
inside the labelled link, so the mismatch is older than this feature. Presence
adds a third mismatch node and, more importantly, gains nothing from the
sr-only span in that position.

Separately, the channel member list and the DM sidebar render `PresenceDot`
without `label`, so those two surfaces convey presence by colour alone. That
contradicts the component's own header comment, which says colour is never the
only signal. The DM header, profile, members table and assignee stack all have
text or an sr-only label, so the gap is limited to those two rows.

Suggested direction: either make the dot decorative everywhere and put the state
into the row's accessible name, or include presence in the avatar link's
`aria-label` and add a sr-only status to the channel member list.

### D3, the migration alone leaves the table unusable

**Severity:** Medium, operational.
**Where:** `apps/api/drizzle/0045_charming_miek.sql`, `scripts/bootstrap-db.ts`.

The migration creates `user_presence` and its RLS policy but no grants, because
drizzle-kit does not emit them and the bootstrap script owns them. After
`bun run db:migrate` alone, `app_tenant` had no `SELECT` or `INSERT` on the new
table. The result is worse than a clean failure: reads from the snapshot throw,
and every `writeLastSeen` is swallowed by its `catch`, so the feature looks
installed while writing nothing.

Confirmed on the dev database: `has_table_privilege` was false for both before
`db:bootstrap`, true after, and only then did rows appear.

`compose.yaml` and `compose.dev.yaml` both run `db:setup`, which is bootstrap,
migrate, bootstrap, so the compose flows are correct. Only a manual
`db:migrate` is affected. The handoff note for this branch said to run
`db:migrate`, which is incomplete. It should say `bun run db:setup`, or
`db:migrate` followed by `db:bootstrap`.

### D4, a closing replica can call somebody offline while another replica still holds them

**Severity:** Low, multi replica only.
**Where:** `touch.ts:247` to `touch.ts:271`.

`settleOffline` compares the Redis heartbeat with the timestamp this process
last wrote. If the other replica's last heartbeat is older than ours, for
example it pinged 10 seconds before we connected, the value is not greater, so
we clear the heartbeat and publish `offline` while that replica still has an
open socket.

Nothing corrects it by push: `presenceHeartbeat` only writes Redis and never
re-publishes `online`, so clients keep the wrong state until the five minute
snapshot, a focus refetch or a reconnect. The dot recovers, but the transition
frame was wrong.

The single replica dev stack cannot hit this. The fix direction is to treat a
live local socket as the only reason to stay online, or to publish an `online`
frame when a heartbeat arrives while the person is not marked online.

### D5, two documentation drifts

**Severity:** Low.
**Where:** `snapshot.ts:16`, `presence-dot.tsx:73`.

- `snapshot.ts` still says the cache is "deliberately not invalidated on write"
  and warns that heartbeats would keep it cold. The code now clears the cache on
  every transition (`touch.ts:121`), and heartbeats never touch it. The comment
  describes the previous design.
- `PresenceStatus` has a `hideWhenUnknown` prop that no caller uses.

### D6, dot size is inconsistent between sibling and child placement

**Severity:** Low, visual.
**Where:** `presence-dot.tsx:53`, `channel-settings-page.tsx:692`,
`conversation-identity.tsx:68`, `nav-direct-row.tsx:85`.

The size variants are `group-data-[size=sm]/avatar:*`, which only match when the
dot is a descendant of the avatar root. Inside `UserAvatar` it is, so a small
avatar gets an 8 px dot. Where the dot is a sibling of `<Avatar>` the variant
never matches, so the same small avatar gets the default 10 px dot. The members
table and the channel member list therefore draw the same avatar at two dot
sizes.

### D7, "online" can be published before the heartbeat exists

**Severity:** Low, transient.
**Where:** `touch.ts:160` to `touch.ts:170`.

`presenceConnected` publishes `online` without checking that the Redis write
succeeded. If the shared Redis client is not ready yet, the write is swallowed
and the frame still goes out, so clients show online while the snapshot, which
reads Redis, would say offline. It self heals at the next heartbeat, at most 45
seconds. In practice the session read during the socket upgrade has already
warmed the client, so the window is small.

## 8. Observations

- **Online means a tab is open.** A background tab left open overnight stays
  online. There is no idle or activity signal, which is documented.
- **Never seen reads as Offline.** A person who has never opened the app shows
  `Offline` and `Not active yet`. That is a deliberate wording choice, but it is
  slightly different information from "was here and left".
- **The members table badge changed from `Active` to `Verified`.** Correct to
  avoid a collision with presence, but it is a user visible copy change that
  ships with this feature and deserves a line in the release note.

## 9. Not covered by this pass

- A real multi account offline transition through the gateway. The service
  layer is covered by the integration test, and the transport is covered by the
  synthetic frame, but no second signed in browser was used.
- Multi replica behaviour. The dev stack runs one API instance, so D4 rests on
  code reading.
- Redis outage fault injection. The `catch` paths were reviewed, not exercised.
- The member hover card interaction. This Chrome build would not open the
  popover from MCP hover or programmatic focus. The trigger attributes and the
  card's `PresenceStatus` were confirmed in code and in the accessibility tree.
- Production build performance. The dev server LCP is not a shippable number.

## 10. Data and cleanup

- Migration `0045_charming_miek` and the tenant grants were applied to the dev
  database so the feature could be exercised.
- The audit's own `user_presence` row was deleted afterwards. The two remaining
  rows belong to live signed in sessions.
- Synthetic `presence.changed` frames were published only to the QA workspace
  that this browser had open. No other workspace was touched.
- The test pass itself changed no repository file: `git status` was clean at
  `d86739b` when it finished. The fixes in section 12 were made afterwards, in
  their own commit. The audit tests live in `/tmp/opencode/presence-audit` and
  the Lighthouse reports in `/tmp/opencode/presence-audit/lighthouse*`.

## 11. Final state

The feature is sound and fast. The design choices that matter held up under
measurement: one request per page, one cache rebuild per five seconds per
workspace, two DOM nodes per transition, zero long tasks, and a correct offline
decision across tabs and the 20 second grace.

Before shipping, fix D1 and D2, and correct the migration instruction in D3 so
nobody installs the table without its grants. D4 to D7 are improvements, not
blockers.

## 12. Resolution

All seven findings were fixed after this report and re-verified. Nothing is
left open.

| Finding | Status | What changed |
|---|---|---|
| D1 | Fixed | `conversation-view.tsx` passes `presenceUserId` only when `counterpart.isMember`. A former member keeps `No longer in this workspace` instead of reading as merely away. |
| D2 | Fixed | The avatar link's accessible name now carries the state (`View profile for X, avatar RQ, online`). The channel member list and the DM sidebar render a clipped `PresenceStatus`, and the collapsed rail label includes the state. `MemberAvatar` hides the avatar from assistive tech so the name is stated once. |
| D3 | Fixed | `db:migrate` now runs the bootstrap grant step after migrating, and `db:setup` reuses it, so a new tenant table can never be installed without `app_tenant` access. README, API README, ARCHITECTURE and the workflow note were corrected. |
| D4 | Fixed | The offline settle deletes the heartbeat only if it still holds the value that was read, in one Lua call. A live socket also re-asserts `online` whenever its heartbeat is missing or stale, so the wrong state survives at most one heartbeat interval instead of five minutes. |
| D5 | Fixed | The snapshot cache comment now describes invalidation on transition, and the unused `hideWhenUnknown` prop was removed. |
| D6 | Fixed | `PresenceDot` takes an explicit `size`, so a small avatar draws an 8 px dot whether the dot is a child or a sibling. |
| D7 | Fixed | The heartbeat re-assert covers a connect write that failed, so the frame and Redis converge within 45 seconds. |

### Additional fix found while re-verifying

The channel settings member picker had `aria-label="Add members"` with the
visible text `Add people`, which failed `label-content-name-mismatch`. The label
now matches the visible text.

### Accessibility after the fixes

| Page | Accessibility | label-content-name-mismatch |
|---|---|---|
| Members | 100 | Pass |
| Channel settings | 100 | Pass |

The only remaining Lighthouse failure on both pages is `llms-txt` under agentic
browsing, which is unrelated to this feature.

One unrelated issue surfaced on the profile page: the `BLOCKED` milestone badge
measures 4.46:1 contrast against its background, just under the 4.5:1 threshold
for its 10 px text. It is a shared milestone status token, not presence, and was
left alone.

### Re-verification

| Check | Result |
|---|---|
| Audit tests (3 files, 18 cases, real Redis and Postgres) | Pass, including a new re-assert case |
| API suite | 629 pass, 207 skip, 0 fail |
| Web suite | 264 pass, 0 fail |
| `api:typecheck`, `web:typecheck` | Pass |
| Biome over 853 files | Clean |
| `api:build`, `web:build` | Pass |
| `db:migrate` on the dev database | Applied migrations and granted `user_presence` to `app_tenant` |
| Live UI | Dots render at 8 px on small avatars and 16 px on the profile, the DM header still switches Online to Active 12 minutes ago, and the sidebar dot keeps the brighter sidebar tone |

