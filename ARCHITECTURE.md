# Architecture

This document describes the architecture of the Handoff monorepo. For coding rules, see `RULES.md`. For product context, see `PRODUCT.md`.

---

## Overview

Handoff is a full-stack TypeScript monorepo using Bun as the runtime and Nx as the orchestrator. The backend is an Elysia REST API that compiles to a standalone binary. The frontend is a TanStack Start SPA (client-side rendered, no SSR) that runs on Nitro.

**End-to-end type safety** is provided by Elysia's Eden Treaty — no code generation, no shared types package. The API exports `type App = typeof app`, and the frontend imports it as a type-only dependency.

---

## Directory Structure

```
ultra-handoff/
├── apps/
│   ├── api/                    # Backend (Elysia, Bun)
│   │   └── src/
│   │       ├── index.ts        # App entry, route registration, type export
│   │       ├── db/
│   │       │   ├── index.ts    # Drizzle client
│   │       │   └── schema.ts   # Database schema (single source of truth)
│   │       ├── routes/         # Route handlers (one file per resource)
│   │       ├── services/       # Business logic (no HTTP concerns)
│   │       ├── middleware/     # Auth, logging, error handling
│   │       └── lib/            # Shared utilities (validation, helpers)
│   └── web/                    # Frontend (TanStack Start, React 19)
│       └── src/
│           ├── routes/         # File-based routes (TanStack Router)
│           ├── components/     # Shared app-specific components (used by 2+ features)
│           ├── features/       # Feature modules: each owns its components, hooks, store, api calls
│           │   └── <feature>/
│           │       ├── api.ts       # Feature API calls (endpoints, fetch wrappers)
│           │       ├── store.ts     # Feature state (TanStack Store)
│           │       ├── hooks.ts     # Feature hooks
│           │       └── *.tsx        # Feature components
│           ├── hooks/          # Shared custom React hooks
│           ├── lib/
│           │   ├── api.ts      # Eden Treaty client (all API calls go here)
│           │   └── utils.ts    # Helpers
│           └── types/          # Web-specific types (extends API types)
├── packages/
│   ├── ui/                     # shadcn/ui component library
│   ├── biome-config/           # Shared Biome config
│   └── tsconfig/               # Shared TypeScript configs
├── compose.yaml                # Production Docker stack (project: ultra)
├── compose.dev.yaml            # Development Docker stack with watch (project: ultra-dev)
├── opencode.json               # MCP server config + permissions
├── RULES.md                    # All coding rules (25 rules)
├── PRODUCT.md                  # Product overview and vision
├── AGENTS.md                   # Architecture, tech stack, conventions
└── README.md                   # Project overview and quick start
```

---

## Tech Stack

| Layer | Technology | Version |
|---|---|---|
| Runtime | Bun | 1.4.3 (isolated linker) |
| Orchestration | Nx | 23.2 |
| Backend framework | Elysia | 1.4.30 |
| ORM | Drizzle ORM | 0.45.4 |
| Database | PostgreSQL | 18.6 |
| DB driver | postgres (postgres-js) | 3.4.9 |
| Frontend framework | TanStack Start | 1.169.3 |
| React | React | 19.3.1 |
| Build tool | Vite | 8.3.4 |
| Production server (web) | Nitro | 3.0.260903-beta |
| Styling | Tailwind CSS | 4.3.3 |
| UI library | shadcn/ui | aria-sera style |
| Linter/Formatter | Biome | 2.4.5 |
| TypeScript | TypeScript | 6.0.3 |
| Container base | oven/bun | 1.4.3-slim (Debian 13 trixie) |

---

## Type Safety — Eden Treaty

End-to-end type safety is provided by Elysia's Eden Treaty (`@elysia/eden`). No code generation, no shared types package.

### Backend (apps/api/src/index.ts)

```typescript
const app = new Elysia()
  .get("/", () => "Hello Elysia")
  .get("/health", () => ({ status: "ok" }))
  .get("/users", async () => db.select().from(users))
  .listen({ port, hostname });

export type App = typeof app;  // export the type for frontend consumption
```

### Frontend (apps/web/src/lib/api.ts)

```typescript
import { treaty } from "@elysia/eden";
import type { App } from "@org/api";  // type-only import, erased at compile time

export const api = treaty<App>("http://localhost:3001");
```

### Usage in components

```typescript
const { data, error } = await api.users.get();
// data: { id: number; name: string; email: string; createdAt: Date }[]
// error: typed by status code (400, 401, 404, etc.)
```

### How the type import works

1. `@org/api` is added to `apps/web/package.json` as a devDependency (`workspace:*`).
2. The API's `package.json` has `"types": "src/index.ts"` so TypeScript resolves the `App` type.
3. Bun's isolated linker creates the workspace symlink.
4. The import is `import type` — completely erased at compile time. The web bundle has zero runtime dependency on the API.

---

## Data Flow

```
Browser (React component)
  │
  ▼
apps/web/src/lib/api.ts  (Eden Treaty client)
  │  HTTP fetch to localhost:3001
  ▼
apps/api/src/index.ts    (Elysia app)
  │  route handler
  ▼
apps/api/src/services/   (business logic)
  │
  ▼
apps/api/src/db/         (Drizzle ORM)
  │
  ▼
PostgreSQL 18
```

### Request/Response Cycle

1. Component calls `api.users.get()` (typed by Eden Treaty).
2. Treaty serializes the request and sends an HTTP fetch to the API.
3. Elysia route handler receives the request, validates input.
4. Service layer executes business logic.
5. Drizzle ORM queries PostgreSQL.
6. Response flows back through the same chain, fully typed.

---

## Module Boundaries

| Concern | Location | Rule |
|---|---|---|
| Database schema | `apps/api/src/db/schema.ts` | Only place for DB table definitions |
| Business logic | `apps/api/src/services/` | No HTTP concerns (no request/response objects) |
| HTTP routes | `apps/api/src/routes/` | Thin handlers, delegate to services |
| Validation | `apps/api/src/lib/validation.ts` | Zod schemas for request validation |
| Shared UI components | `packages/ui/src/components/ui/` | Reusable across apps |
| Shared app-specific components | `apps/web/src/components/` | Used by 2+ features, web only |
| Feature modules | `apps/web/src/features/<feature>/` | Each feature owns its components, hooks, store, and API calls |
| Custom hooks (shared) | `apps/web/src/hooks/` | React hooks shared across features |
| API client | `apps/web/src/lib/api.ts` | All API calls go through here |
| Web-specific types | `apps/web/src/types/` | Extends API types if needed |

### Rules

- **No shared runtime code between apps.** Only types are shared via Eden Treaty. Apps never import from each other's source code.
- **Database is single source of truth.** Drizzle schema is the canonical data model. Types are derived via `$inferSelect` and `$inferInsert`.
- **No direct DB access from web.** All data flows through the API.

---

## Notifications, Reminders and Push

Notifications are workspace scoped and addressed to one person. The
`notification` table stores the recipient, the subject ids and a dedupe key.
The bell reads only that person's rows through a recipient-scoped RLS policy.
Writing is cross-user by nature, so the insert policy is workspace scoped while
reads, updates and deletes stay recipient scoped. The writer temporarily scopes
the transaction to the recipient for the insert so `RETURNING` can echo the new
row, then restores the actor before the rest of the transaction runs.

Message read state is a monotonic cursor per thread root in
`comment_thread_read`. The oldest unread message is derived from the cursor and
the person's project membership date, so joining a project with history does
not create a backlog.

Reminder sweeps run hourly. Each recipient's `user.timezone` decides their
local day and the 09:00 eligibility window. Overdue reminders fire on day 1, 7,
14 and 21.

Browser alerts use the page Notification API while the app is open and Web Push
with `apps/web/public/sw.js` when the tab is closed. Push subscriptions live in
`push_subscription`, which is personal data protected by a user-only policy and
`withUser`, not the tenant policy.

## Presence and Last Seen

Presence answers two different questions, and they are stored apart on purpose.

"Is this person in the app right now" lives in Redis, not in a row. Each
workspace has one hash, `presence:online:<organizationId>`, mapping a person to
the epoch ms of their last heartbeat. An entry counts as online while it is
inside a 120 second window, so a crashed instance or a killed tab disappears on
its own instead of leaving somebody green forever. The hash has a thirty minute
safety expiry, refreshed by every heartbeat.

"When was this person last around" lives in `user_presence`, one row per person
per workspace with a unique `(organization_id, user_id)` index. It survives a
restart and a deploy, which a Redis flush does not. The row is removed when the
membership is removed or the person leaves, so a former member cannot linger in
a snapshot.

Writing is deliberately coarse:

- opening a personal socket writes the heartbeat, upserts last seen and
  publishes an online transition
- the existing 20 second client `ping` is the heartbeat. It writes Redis at most
  once per 45 seconds and Postgres at most once per 5 minutes per person. Each
  write also proves the entry still exists, so a socket whose heartbeat was
  cleared (a flush, a failed connect write, or a replica that settled offline a
  moment too early) puts the person back online within 45 seconds
- closing the last socket waits 20 seconds, then checks again. A reconnect
  cancels the timer, another local tab keeps the person online, and a newer
  Redis timestamp proves another replica is still holding a socket. The delete
  only fires when the heartbeat still holds the value that was read, so a
  refresh from another replica cannot be erased underneath it

So presence adds no client frames, no client timers and at most about twelve
Postgres writes per hour per active person, regardless of tab count.

Reading is one snapshot and then deltas. `GET /orgs/:orgSlug/presence` merges
the stored rows with the live Redis hash and caches the result for five seconds.
A real transition drops the cached snapshot, so somebody who just arrived cannot
be missing from a read served by the cache; a heartbeat never does, so the cache
stays warm. The browser fetches it on load, then refreshes every five minutes
while the tab is visible, on window focus and when the personal socket
reconnects. It is never requested per avatar, per hover or per profile open.

Transitions ride the personal socket through a third envelope scope,
`organization`. A personal socket subscribes to its user topic and its workspace
topic, so one publish reaches every member and a project socket never receives
workspace traffic. The envelope carries no recipient; the payload names whose
presence changed. The web store is an external `useSyncExternalStore` map with a
per-user selector, so one person going offline repaints only the avatars that
render that person.

The UI shows a dot on direct message rows, the direct message header, the member
hover card, the profile header, the members table, channel member lists and
milestone assignee stacks. Every text surface reads "Online" or
"Active 12 minutes ago", with the absolute day month year value in the hover
title. A Redis outage degrades to offline with the stored last seen still shown;
it never fails a socket frame or a page.

## Direct Messages

Conversations are workspace scoped, not project scoped, and they are stored
apart from milestone comments.

- `conversation` holds the scope (`direct` today, `group` and `project` later),
  an optional project, a title, the canonical `pair_key` for a direct pair, and
  the denormalised newest message.
- `conversation_participant` holds one row per person with their read cursor.
  The unique `(conversation_id, user_id)` index is the participation check.
- `conversation_message` holds the Plate body and its plain text mirror, plus a
  `client_nonce` with a unique index. A retried send returns the original row
  instead of posting twice.

Why not reuse `comment`: a comment is a milestone timeline entry. It carries
events, one level of replies and a required milestone id. A conversation has
participants, a sequential read cursor and no events. Sharing the table would
have forced a scope column, a relaxed target check and two index families on
the hottest discussion table.

Access is enforced by Postgres, not only by the service:

- `conversation` insert is workspace scoped; select and update require an
  existing participant row for the current user.
- `conversation_participant` select is workspace scoped so a reader can see the
  other person's cursor for the read receipt; update and delete are self only.
  Explicit policies per command are used instead of `tenantIsolation`, because
  a permissive `for all` policy OR-ed with the self rule would widen it.
- `conversation_message` select and insert require participation; update and
  delete require the author.

Unread is computed, never stored. A stored counter would have to be written by
the sender into the recipient's row, which the self-only participant update
policy forbids. The list does a capped count over the message index, prefixed by
`conversation.last_message_at > participant.last_read_at`, so a fully read chat
costs no message scan.

### Threads

A message with `conversation_message.parent_id` set is a reply. Replies are one
level deep and never appear in the main timeline; the timeline shows roots with
a reply count and an unread reply dot. The focused thread route
`/messages/:conversationId/threads/:rootId` renders the root and its replies,
and open threads are kept as tabs in local storage.

Read state uses two cursors. The conversation cursor covers roots. A thread
cursor in `conversation_thread_read` covers one root and its replies, so opening
the conversation never marks a thread read. Unread is the count of roots after
the conversation cursor plus replies after their thread cursor. Both writes copy
the message's exact `created_at` inside SQL, because a JavaScript `Date`
round-trip truncates microseconds and leaves a message unread forever.

Realtime rides the existing personal socket. `conversation.message.created`,
`.updated`, `.deleted` and `conversation.read` are published to every active
participant, so the author's other tabs stay in sync. Typing is ephemeral: an
inbound `dm.typing.start` is validated against participation and relayed to the
other participant, or to every other member of a channel. Milestone typing uses
the same event names on the project socket.

Notifications use one bell row per conversation per recipient, dedupe key
`dm:{conversationId}`. The writer scopes the transaction to the recipient for
the upsert, the same cross-user pattern the comment writer uses, and bumps
`created_at` so an active conversation rises in the bell. Reading the
conversation clears that row when the cursor covers the newest message. Push is
coalesced per conversation because the notification row id is stable across
refreshes.

Search uses a trigram GIN index on `body_text` for both conversations and
milestone comments. The message list supports `before`, `after` and `around`
cursors, so a search hit opens the page that contains it.

## Message Reactions and GIFs

A reaction is a chip on a message, never a timeline entry and never a thread
reply. `conversation_message_reaction` stores one row per person per emoji, with
a unique `(message_id, user_id, emoji)` index so adding twice is a no-op. The
row carries the conversation id as well, so a page read aggregates a whole
timeline in one grouped query instead of one query per message.

Access follows the message: select, insert and delete all require an active
participant, and insert and delete are additionally self only. A deleted message
hides its chips and refuses new reactions. Archived channels are read only.

The page read returns `reactions: { emoji, count, reactedByMe, users }[]` on
every message. `users` is capped at eight in SQL for the hover label, so a
popular message in a large channel cannot inflate the payload. Chips are ordered
by when each emoji first appeared, which keeps their position stable as counts
change.

The write is optimistic. `PUT .../reactions` adds and `DELETE .../reactions`
removes, with the emoji in the request, and both return the canonical list. The
realtime event `conversation.message.reaction` carries the full list plus the
root id, so a reply can patch the right thread cache without scanning. A
reaction never creates a notification, never changes unread and never reorders
the conversation.

GIF search is a server proxy over Klipy, whose key stays in `KLIPY_API_KEY`.
The picker asks `GET /orgs/:orgSlug/gifs`, the route caches results in Redis for
ten minutes and rate limits the person, and the browser receives small WebP
previews and a medium WebP for the message. A deployment without a key hides the
GIF tab and keeps emoji working. Images in a message body are normally restricted
to our own `/files/` storage; `static.klipy.com` is the single documented
exception in `safeImageUrl`, and it is https only.

## Group Channels

A channel is the same `conversation` row with `scope = 'group'`, so it reuses
the message, thread, search and read cursor code without a second model. It adds
four columns: `visibility` (`public` or `private`), `description` (the topic),
`archived_at` and `member_count`.

Membership is a `conversation_participant` row. The creator is an `owner`, the
people they add are `member`, and `left_at` marks a row that left the channel.
A left row keeps its read cursor, so a rejoin restores the same history position
instead of starting over or marking everything read.

Rules enforced by the service, with RLS as the backstop:

- Any workspace member may create a channel. Channel members are always current
  workspace members, never guests.
- A public channel is readable by the whole workspace for the directory and
  self joinable. A private channel is readable only by its participants and is
  joinable only by being added.
- The last active owner cannot leave or be removed. Archiving is the escape.
- Owners manage the name, topic, visibility, members and archive state. Authors
  alone edit or delete a message, in a channel and in a direct chat alike.
- An archived channel is read only and leaves the rail and browse. It stays
  listed under `/channels/archived` so an owner can find it again and restore
  it. It is never hard deleted, so the delivery record survives.
- A channel name is unique per workspace and visibility, case insensitive,
  among channels that are not archived. Visibility is part of the key so a
  public create cannot confirm that a private channel already uses a name. The
  partial unique index is the concurrency guard.
- Removing a person from the workspace detaches them from every group channel
  they were in, recomputes the counts, promotes the earliest remaining member
  when they were the last owner, and archives a room that nobody is left in.
  Direct conversations keep their row so the other person still sees the read
  only "no longer in this workspace" state.

The directory is three reads: `/channels` returns every joined channel
including one with no messages yet, `/channels/browse` returns public channels
with a member count and a joined flag, and `/channels/archived` returns the
channels the viewer still belongs to that an owner archived. Browse is paged
with a keyset cursor over member count, name and id, so a big workspace cannot
silently truncate. The direct message list stays on `/conversations`, which now
returns direct conversations only.

Realtime adds `conversation.updated` for metadata changes and
`conversation.member.changed` for an add or a removal. Message events still fan
out to every active participant on the personal socket, and typing is relayed
to every active participant except the sender.

Notifications use type `group_message` and dedupe key
`channel:{conversationId}`, one row per channel per recipient. A muted
participant still accrues unread but receives no bell or push. The copy and the
href read the channel title from the joined row, so a rename is reflected in an
old bell entry. A message notification is hidden from the list and from the
unread count once the recipient is no longer an active participant, so leaving
or being removed cannot strand an unread row that opens a 404.

Participant rows are workspace readable because a policy that read that table to
check the caller would recurse. The service is therefore the read boundary, and
the policy comments in `db/schema/conversation.ts` state it as an invariant.
Insert is self only: a cross user row is written by switching the transaction
user with `withTargetUser`, the same pattern the notification writer uses.

A channel accepts at most 100 members. That cap is the notification fan out
boundary: the send transaction writes one bell upsert per notifiable recipient,
so raising the cap needs a batched writer first.

## Project Messages

A project room is the same `conversation` row with `scope = 'project'`, so it
reuses the message, thread, search, read cursor and realtime code. It adds one
rule: membership is derived from the project, never managed by hand.

- One room per project. The id is derived as `project-<projectId>` and a partial
  unique index on `project_id` where `scope = 'project'` is the concurrency
  guard. A project that never opens the tab has no room.
- The first open creates the room and reconciles the participant list. That list
  is the project Overview list: explicit `project_member` rows plus organization
  owners, who always own every project. Clients are included.
- Adding a project member adds or reactivates their participant row. Removing a
  project member sets `left_at`, so history stays but access is revoked. A
  reactivated row keeps its read cursor.
- An archived project mirrors `archived_at` onto its room. The room is read only
  until the project is restored. Deleting a project cascades the room and its
  messages.
- `GET /projects/:projectId/conversation` opens or ensures the room. It is
  idempotent, and the derived id means a concurrent open has no row to look up
  before the caller is a participant. `GET .../conversation/unread` returns the
  tab dot count without creating the room.
- Message access is still the participant row, with `requireConversation`
  re-checking project visibility for a project scope as a safety net against a
  missed sync. The room metadata is also readable by project members so a
  project admin can reconcile the roster before they hold a participant row.
  Message bodies stay participant only.
- Notifications use type `project_message` and dedupe key
  `project:{conversationId}`, one row per project per recipient. The row carries
  `project_id`, so project visibility hides it with the project, and its href
  opens the project Messages tab with `?thread=` for a reply.
- The room appears in the project tab only, not in the `/messages` inbox. The
  tab dot is read from the unread endpoint and refreshed by the personal socket.

## Milestone Comments

The milestone discussion is a flat timeline of root comments, with activity rows
(created automatically by status, date, estimate, assignee and lock changes)
kept centered between rules. A comment row reads like a message: avatar, author,
time, body, and a reply count chip.

Replies open in a thread panel instead of expanding inline:

- The panel is a resizable sibling of the timeline when the Comments tab is
  wide enough (640px of pane width) and covers the timeline below that. The
  split is remembered per browser, the timeline keeps at least 42%, and the
  panel keeps between 250px and 55% so neither side can be squeezed away. A
  covered timeline is `inert`, so the keyboard cannot reach content the reader
  cannot see.
- The panel reads the complete thread by id, so a deep link or a search hit for
  a root that is not on the loaded page still opens.
- The panel owns its composer and its draft. A half written reply survives
  closing the panel or switching milestone.
- Opening the panel marks the root and the newest reply read while the browser
  tab is visible. The timeline marks the newest page roots on open, and stops
  marking while the panel covers it.

The URL contract is one search value: `?milestone=<id>&milestoneTab=comment:<rootId>`.
Notification links already write it. The value means "Comments tab, with that
thread panel open", not a tab of its own, so it resolves to Comments and is not
rendered in the tab strip. Closing the panel writes `milestoneTab=comments`.
Switching milestones uses the target milestone's own remembered tab, so a
thread from the previous milestone is never requested.

The milestone list has no automatic first selection. `?milestone=` present means
the detail pane is open; absent means the list takes the full width, which is
the state the X in the detail header returns to. On a wide screen, selecting and
closing use `replace` so browsing rows does not flood history.

A per project memory in local storage makes the tab resumable. It stores the
milestone to reopen and the last tab of every milestone that was visited. On a
desktop entry with no selection, the remembered milestone is reopened on its
remembered tab. Closing the detail clears only the reopen marker, so the next
visit starts on the full width list, while opening that milestone again resumes
its tab. A 404 for a remembered milestone closes the pane instead of leaving a
dead card.

## Milestone Views, Filters and Board

The project identity block (logo, name, slug, description, status, role and
members) lives on the Overview tab, not above the tab bar. The shell keeps only
project wide state: the tab bar, the pin toggle, the New milestone action and
the archived banner. Every tab therefore starts at the tab bar and gets the full
height.

The milestone section has two views over the same work:

- List: the existing resizable split, rows on the left and the detail on the
  right, with the detail becoming a full screen sheet below `lg`.
- Board: one column per status in lifecycle order. Selecting a card opens the
  same detail in a right sheet (a `detail` size preset), so the board keeps its
  width.

Both views share one toolbar, rendered above the content: search, view switch,
status (list only, because the board columns are the statuses), assignee, the
"Assigned to me" toggle, a due date window, a lock filter, sort and direction
(list only), and Clear filters. Filters and the view are remembered per project
in local storage. The search text is not stored, so a page never returns
pre-filtered by a word typed days earlier.

Filtering is server side on both reads. The list query accepts `assignee` (a
comma separated list of user ids, capped at ten), `mine`, `due` and `locked`.
`mine` is resolved to the caller's user id on the server, never trusted from the
request. The assignee filter is a correlated `exists` over `milestone_assignee`
joined to `project_member`, so a milestone with several assignees is never
duplicated and the outer select still returns plain milestone rows. Existing
indexes cover it, so no new index is required. Counts are always computed over
the same filtered scope as the rows, which keeps the status chip numbers honest.

The board is one request, `GET /orgs/:orgSlug/projects/:projectId/milestones/board`,
served by two queries: the same per status counts and one ranked read using
`row_number() over (partition by status order by due_date nulls last, id)`
filtered to the first `columnLimit` rows of each partition. A project with
thousands of milestones costs the same as a small one. Each column reports its
exact `total` and a `hasMore` flag. A capped column shows "View all N", which
switches to the list filtered by that status, so nothing is truncated silently.

Dragging uses dnd-kit. Plate's editor drag and drop keeps react-dnd, and the two
libraries coexist because each owns its own provider and surface. A drag only
changes status; manual ordering inside a column is not persisted, so the column
is the drop target and the card re-sorts by the active sort after it lands. The
move is optimistic with a rollback and a toast on failure. Blocked and Cancelled
open the reason dialog first and write nothing until it is confirmed. A locked
milestone can still change status, matching the API rule that the lock freezes
the document but not the status. Every card also has a "Move to" menu, which is
the single pointer and keyboard alternative to dragging required by WCAG 2.2.

Board query keys sit under the milestone prefix, so one invalidation reaches the
list, the board and the detail. A realtime update patches a card in place, or
moves it when its status changed. A successful drag does not invalidate the
board: the card already sits in its column with the counts adjusted, so
refetching every column after every drop would only cause flicker.

## Milestone Identity, Delivery Metadata and Tags

Every milestone carries a short human reference such as `HND-4KQ7M`. The prefix
comes from the project name (or the slug when the name has no Latin letters),
and the five character suffix is Crockford Base32, which omits `I`, `L`, `O`
and `U`. The reference is generated once, is unique per workspace and never
changes. The UUID stays the internal id used by routes and joins, so copyable
identity and database identity are separate concerns.

`branch_name` defaults to the lowercased reference and can be edited
independently. It is validated against the Git ref rules and stays editable
while the milestone is locked, because it describes how the work is delivered
rather than changing the agreed scope. `phase_number` is an optional integer
grouping and `version` is an optional free text release label. Both are
operational metadata for the same reason.

Tags are project scoped records with a name and a `#rrggbb` colour. The
`milestone_tag` catalog is unique per project by lowercased name, and
`milestone_tag_assignment` is a many to many join with a unique pair and
cascading deletes. A tag created anywhere in a project is immediately
selectable on every milestone in that project. Assignment is a replace set
inside the milestone write transaction, and every id is checked against the
same project before it is written.

Projects carry four optional links: repository, development, staging and
production. They accept `http` and `https` only, reject embedded credentials
and are never fetched by the server. Clients receive the production link only;
the repository and the two internal environments are staff information. The
filtering happens in the project row mapper, so a hidden link never reaches the
browser.

The milestone toolbar filters by tags, phase numbers and exact version values.
Values come from `GET /milestones/facets` and the tag catalog, so a reader
picks a value that exists instead of typing a version with a typo. Tags and
phases are OR within their own filter and AND across filter types. A remembered
filter value that no longer exists is pruned when the options load. Changing a
phase, version or tag can move a row out of a filtered list or board, so those
edits invalidate both surfaces instead of patching a row in place.

## Mention Chips and Previews

A mention chip stores a snapshot: the display name, the project slug, the
project id on a project or milestone chip, and the avatar or logo at write time.
The server rewrites those fields after the mention access check, so a crafted
body cannot store an arbitrary image or id. A chip renders without a request, and
a rename leaves the stored label alone.

A click re-checks access through `GET /orgs/:orgSlug/projects/:projectId/access`,
which answers 404 for a project the reader cannot see. That read also returns the
preview fields (name, logo, description, lifecycle status, member count and
timestamps), so the card and the click share one cache entry. The member rows are
deliberately left out.

A posted project or milestone chip opens a hover card through React Aria's
`PreviewTrigger`: 400 ms open, 150 ms close, keyboard focus and long press
included, Escape to close. It is disabled inside a covered or inert pane through
`HoverCardSuppressor`, and it never appears in the composer, where it would
compete with the mention picker.

The milestone card reads
`GET .../milestones/:milestoneId/preview`, which returns the list summary plus
the parent project identity. The full detail read carries the editor document,
scope entries and phase, none of which a card renders. A milestone chip with no
stored `projectId` (an older mention) has no card, because there is nothing to
query.

Both previews are cached under their feature prefixes, so a project edit, a
milestone save or a realtime event refreshes an open card. The card's own link
uses the current slug returned by the preview, so a renamed project still opens
correctly even though the chip text keeps the old label.

## Project Environments

A project has an Environments tab for the values its deployments need. It is a
secure store and a review surface, not a deployment integration: it never
injects a value into a build. Machine access through scoped API tokens is a
later phase.

### Encryption

Three levels, standard envelope encryption:

1. A master key (KEK) comes from `SECRETS_MASTER_KEYS`, a JSON map of key id to
   32 byte base64. It is never stored in Postgres.
2. One random data key (DEK) per project is stored wrapped by the KEK in
   `project_environment_key`. Rotating the master key rewraps a handful of DEKs
   instead of every value.
3. Every value is AES-256-GCM ciphertext under the project DEK. The additional
   authenticated data binds the organization, project, environment, variable
   id, key name and key version, so a row cannot be moved, renamed or swapped
   by a database attacker.

Values decrypt only for a reveal, a copy or an export. A list never decrypts
anything. The unwrapped DEK is cached in process for five minutes, bounded in
size; plaintext is never cached. Production boot fails when the master key is
missing or malformed, and `bun run db:check-secrets` proves every stored DEK can
still be unwrapped.

The honest limit is the same as any server readable secret store: a compromised
API process can read values. What the design removes is a plaintext database, a
plaintext backup and a plaintext log. A lost master key makes stored values
unrecoverable, so the key is backed up apart from the database.

### Schema

- `project_environment`: name, stable slug, description, position,
  `min_reveal_role`, `is_protected`, `version`, soft delete.
- `environment_variable`: key, ciphertext, IV, tag, plaintext length, key and
  crypto version, `restricted`, note, per row version, soft delete. The unique
  index is on `(environment_id, lower(key))` among live rows.
- `environment_variable_revision`: encrypted snapshots for updated, renamed,
  deleted and restored values. History in the UI is metadata only.
- `project_environment_key`: wrapped project data keys by version.
- `environment_audit_log`: append only. The tenant role has SELECT and INSERT
  policies and no UPDATE or DELETE policy.

Every table carries `organization_id`, a tenant index and `tenantIsolation`,
and is listed in `scripts/tenant-tables.ts`.

### Access

One ladder: `client < member < admin < owner`. An environment names the lowest
role that may read it. Production starts at `admin`; Development and Staging
start at `member`. Opening an environment to clients requires typing its name
and writes `access.changed`.

`restricted` is independent of the ladder: only admins and owners can reveal,
copy or edit a restricted value. Members see a locked row. Clients never see a
restricted row at all and their counts exclude it. Clients are read only.

Roles are checked on every request through the same project access read the
rest of the app uses. Clients answer 404 for an environment above their level;
staff answer 403.

### Writes and import

Every mutation runs in one `withTenant` transaction: encrypt, bump the
environment version, snapshot the previous value, write the audit row. A
variable edit sends the version it loaded, and the version is part of the
`UPDATE` predicate, so a concurrent editor gets a conflict instead of a lost
write.

Bulk paste is parsed by one server module used by both preview and commit.
Comments, blank lines, `export`, single and double quotes, escapes and multi
line double quoted values are supported. Duplicate keys are reported and the
last one wins. A paste is limited to 1 MB, 1000 variables and 64 KB per value.
Replace all is admin only, requires typing the environment name, and soft
deletes every key the paste omits.

### Export and trash

Export builds `.env`, JSON or a shell script on the server and marks the
response `no-store`. Restricted values are omitted with a count. Deleted
environments and variables are soft deleted and restorable; the toast offers an
immediate Undo, and owners also get a trash dialog for environments.

### Performance

The tab open is two reads with no crypto: the environment list with grouped
counts and one indexed page of keys. Reveal decrypts one row with a cached DEK.
Export decrypts only the values the viewer may see. Searching matches key names
with a trigram index and never touches a value.

## Authentication Flow (Planned)

When authentication is added:

1. Better Auth will be integrated into the Elysia API (`apps/api`).
2. The web app will use Better Auth's client SDK for session management.
3. Protected routes in TanStack Start will check auth state before rendering.
4. API routes will use middleware to verify auth tokens.

---

## Organization Switch Safety

> **IMPORTANT:** Every change of the active organization must go through `useSwitchOrganization` in `apps/web/src/features/organization/switch.ts`. Never call `authClient.organization.setActive` directly. Long running organization work must be wrapped with `beginOrganizationOperation`.

Better Auth stores `activeOrganizationId` on the shared session, not per tab. Two tabs therefore share one active organization, and a long operation in one tab can be interrupted when the user switches organization in another tab.

### Operation registry

`apps/web/src/features/organization/switch-guard.ts` records long running operations in localStorage:

- One key per operation, never one shared registry key, so two tabs starting at the same time cannot overwrite each other.
- Every entry carries `organizationId`, a user facing `reason`, `startedAt` and `expiresAt`.
- A heartbeat refreshes `expiresAt` while the operation runs.
- Expired entries are pruned on read, so a crashed or closed tab stops blocking after the TTL.
- The block is scoped to the organization that owns the operation. An operation in one workspace never blocks a switch between two other workspaces.
- Only leaving the busy workspace is blocked. Entering it from another workspace is not dangerous for the operation.

### Guarded flows

- The organization switcher.
- Creating an organization, specifically the switch that follows it.
- Leaving an organization.
- Deleting an organization.
- Logo upload and removal.

The guard is evaluated when the user acts. The switcher and create flow call `useSwitchOrganization`; leaving and deleting call `getBlockingOperation` first. A blocked action opens `SwitchBlockedDialog` with the operation's reason instead of proceeding.

### Rules for new features

Wrap any long running organization operation:

```ts
const operation = beginOrganizationOperation({
  organizationId,
  organizationSlug,
  reason: "Sending invitations to 12 people",
});

try {
  await doWork();
} finally {
  operation.end();
}
```

- Use `useSwitchOrganization` for every active organization change, including accepting an invitation.
- Always pass an explicit `organizationId` to organization scoped mutations. The guard is a UX safety net, not the data correctness mechanism.
- Move bulk work to a server job when it must survive a tab reload, a crash, or another device. localStorage is local to one browser profile.
- Keep the `reason` user facing. It is shown in the blocked dialog.

### Limits

- The registry is browser local, not cross device.
- It does not replace server side authorization.
- A switch that bypasses the helper bypasses the guard.

---

## Deployment Architecture

```
┌─────────────────────────────────────────────────┐
│  Docker Compose (project: ultra)                │
│                                                 │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐  │
│  │ postgres │  │ migrate  │  │    api        │  │
│  │ (18.6)   │  │ (one-shot│  │ (compiled    │  │
│  │          │  │  job)     │  │  binary)     │  │
│  └────┬─────┘  └────┬─────┘  └──────┬───────┘  │
│       │             │               │          │
│       └─────────────┴───────────────┘          │
│                     │                          │
│              ┌──────┴──────┐                   │
│              │     web     │                   │
│              │  (Nitro)    │                   │
│              └─────────────┘                   │
└─────────────────────────────────────────────────┘
```

- **API:** Single compiled binary (~96 MB), no node_modules, runs as non-root `bun` user.
- **Web:** Nitro bundle (`.output/`), no node_modules, serves SPA shell + static assets.
- **Postgres:** Official `postgres:18.6-alpine3.24` image with named volume.
- **Migrate:** One-shot job using the `dev` stage (needs drizzle-kit), runs before API starts.

---

## Development Workflow

1. `bun run docker:dev` — starts all services with hot reload.
2. Edit source files → Compose `develop.watch` syncs changes into containers.
3. Edit `package.json` or `bun.lock` → triggers image rebuild (deps layer cached).
4. `bun run db:generate` — generate migration from schema changes.
5. `bun run db:migrate`: apply migrations and grant new tables to `app_tenant`
   (runs automatically in dev compose through `db:setup`).
6. `bun run db:studio` — open Drizzle Studio for visual DB browsing.

### Local development (without Docker)

```bash
bun install
cd apps/api && bun run dev    # port 3001
cd apps/web && bun run dev    # port 3000
```

---

## Conventions

- **SPA mode** — no SSR. All rendering on client. Server functions are thin proxies.
- **Conventional commits** — `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `style:`
- **Import order** — external → internal (`@org/*`) → relative
- **No em dashes** in any text
- **Comment everything** — file headers + logic blocks
- **Never commit to `main`** — always use a feature branch
- **Biome** handles formatting, linting, import sorting
- **Nx** for task running: `bunx nx run-many -t build`, `bunx nx run api:build`
- **Eden Treaty** for type safety — no shared types package, no code generation
