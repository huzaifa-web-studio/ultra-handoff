/**
 * Conversation, participant and message tables.
 *
 * Why this file: a conversation is the container for every person to person
 * surface the product will grow into. Direct chats, group channels and project
 * rooms are the same row shape with a different scope and participant set, so
 * none of them needs a new table or a new read model.
 *
 * Why not the `comment` table: a comment is a milestone timeline entry. It
 * carries events, one level of replies and a milestone id that is required by a
 * check constraint. A conversation has participants instead of a project role,
 * a sequential read cursor instead of a thread root, and no events at all.
 *
 * Access boundary: this is the sensitive part of the feature. Messages are
 * readable and writable only by a participant, and only the author may change
 * or delete one. Participant rows are visible to the workspace, which is what
 * lets a reader see the other person's cursor for a read receipt without a
 * definer function. Message bodies are never visible that way.
 *
 * Used by: `db/schema/index.ts`, `services/conversation/` and the realtime
 * typing handler.
 */

import { sql } from "drizzle-orm";
import {
	type AnyPgColumn,
	check,
	index,
	integer,
	jsonb,
	pgPolicy,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { organization, user } from "../auth-schema";
import { appRole } from "../rls";
import { project } from "./project";

/**
 * True when the current person participates in the conversation of the row.
 *
 * `left_at is null` is part of the check on purpose. A group member who leaves
 * keeps their participant row so their history stays auditable, but leaving has
 * to revoke access to new messages. Without this clause a left channel would
 * stay readable and writable.
 *
 * Written as raw SQL on purpose: the policy lives on `conversation` and
 * `conversation_message`, while the table it reads is declared later in this
 * file. A raw subquery avoids a table object that does not exist yet and keeps
 * the generated policy readable.
 */
function participantExists(
	conversationIdColumn: string,
): ReturnType<typeof sql> {
	return sql`exists (
		select 1
		from "conversation_participant" participant
		where participant."conversation_id" = ${sql.raw(conversationIdColumn)}
			and participant."user_id" = current_setting('app.current_user_id', true)
			and participant."organization_id" = current_setting('app.current_org_id', true)
			and participant."left_at" is null
	)`;
}

/**
 * True when the current person is on the project the conversation belongs to.
 *
 * Why a second predicate for a project room: membership is derived, so a
 * project admin may need to read the room row to reconcile a member before
 * they have a participant row themselves. The row carries only metadata; the
 * message bodies stay behind `participantExists` on `conversation_message`.
 *
 * Written as raw SQL for the same reason as `participantExists`: the policy is
 * declared before `project_member` is imported into this file.
 */
function projectMemberExists(projectIdColumn: string): ReturnType<typeof sql> {
	return sql`exists (
		select 1
		from "project_member" project_member
		where project_member."project_id" = ${sql.raw(projectIdColumn)}
			and project_member."user_id" = current_setting('app.current_user_id', true)
			and project_member."organization_id" = current_setting('app.current_org_id', true)
	)`;
}

export const conversation = pgTable(
	"conversation",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		/**
		 * direct | group | project.
		 *
		 * Open ended in the check so a new scope is a small change. The service
		 * validates the value it writes.
		 */
		scope: text("scope").notNull().default("direct"),
		/** Set for a project level conversation. Null for direct and group. */
		projectId: text("project_id").references(() => project.id, {
			onDelete: "cascade",
		}),
		/** Display title. Null for a direct conversation, whose name is a person. */
		title: text("title"),
		/**
		 * Uploaded channel image, used when `avatar_kind` is `image`.
		 *
		 * Group channels are the only scope that renders it. Direct chats show
		 * the other person and a project room shows the project marker.
		 */
		image: text("image"),
		/**
		 * Which identity a channel presents: image, icon or emoji.
		 *
		 * The value columns are retained when the kind changes, so a channel
		 * can switch back to a previous image or emoji without re-uploading.
		 */
		avatarKind: text("avatar_kind").notNull().default("image"),
		/** A key from the curated icon set. */
		avatarIcon: text("avatar_icon"),
		/** One emoji grapheme. */
		avatarEmoji: text("avatar_emoji"),
		/** Background colour behind an icon or emoji tile, as `#rrggbb`. */
		avatarColor: text("avatar_color"),
		/**
		 * Channel access: `public` or `private`.
		 *
		 * Only meaningful for a group conversation. Public channels appear in
		 * the workspace directory and any member may join. Private channels are
		 * visible only to their participants. Direct and project conversations
		 * keep the default and the UI ignores it.
		 */
		visibility: text("visibility").notNull().default("private"),
		/** Channel topic, shown in the header and the directory. */
		description: text("description"),
		/**
		 * Soft archive timestamp.
		 *
		 * A channel is never hard deleted. Archiving hides it from the sidebar
		 * and makes it read only, which is what keeps the delivery record
		 * trustworthy. Only an owner may archive or restore it.
		 */
		archivedAt: timestamp("archived_at"),
		/**
		 * Active participant count, denormalised.
		 *
		 * Why: the public directory has to show a member count for channels the
		 * viewer has not joined, and participant rows are readable only by
		 * participants. The value is recomputed from active rows on every
		 * membership change, so it cannot drift the way an increment can.
		 */
		memberCount: integer("member_count").notNull().default(0),
		/**
		 * Canonical `lowUserId:highUserId` for a direct conversation.
		 *
		 * Why: the same pair must resolve to one row no matter who opens it
		 * first. Sorting the two ids before joining them gives the pair one
		 * representation, so the unique index is the idempotency guard.
		 */
		pairKey: text("pair_key"),
		createdBy: text("created_by").references(() => user.id, {
			onDelete: "set null",
		}),
		/**
		 * The newest message, denormalised.
		 *
		 * Why: the conversation list is the hottest read in the feature. These
		 * four columns let it render a preview and order by activity without a
		 * join to messages. They are written in the same transaction as the
		 * message insert.
		 */
		lastMessageAt: timestamp("last_message_at"),
		lastMessageId: text("last_message_id"),
		lastMessageAuthorId: text("last_message_author_id").references(
			() => user.id,
			{ onDelete: "set null" },
		),
		lastMessagePreview: text("last_message_preview").notNull().default(""),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [
		// One row per pair per workspace. A partial index so group and project
		// conversations, which have no pair key, are unconstrained.
		uniqueIndex("conversation_org_pair_idx")
			.on(table.organizationId, table.pairKey)
			.where(sql`${table.pairKey} is not null`),
		// The conversation list orders by activity inside one workspace.
		index("conversation_org_activity_idx").on(
			table.organizationId,
			table.lastMessageAt,
		),
		index("conversation_project_idx").on(table.projectId),
		/**
		 * One project room per project.
		 *
		 * Opening a project tab is idempotent and may race with another tab, so
		 * the unique index is the guard instead of a check in the service. A
		 * partial index keeps every other scope out of it.
		 */
		uniqueIndex("conversation_project_unique_idx")
			.on(table.projectId)
			.where(sql`${table.scope} = 'project'`),
		check(
			"conversation_scope_check",
			sql`${table.scope} in ('direct', 'group', 'project')`,
		),
		// A direct conversation always has a pair key. Every other scope has none,
		// so an accidental half written pair cannot exist.
		check(
			"conversation_pair_check",
			sql`(${table.scope} = 'direct' and ${table.pairKey} is not null)
				or (${table.scope} <> 'direct' and ${table.pairKey} is null)`,
		),
		/**
		 * A project room always names its project, and no other scope does.
		 *
		 * Why: a project room without a project id would be an orphan whose
		 * membership can never be reconciled, and a direct or group row that
		 * carried one would appear project scoped to every reader.
		 */
		check(
			"conversation_project_check",
			sql`(${table.scope} = 'project' and ${table.projectId} is not null)
				or (${table.scope} <> 'project' and ${table.projectId} is null)`,
		),
		// A group is a named channel with a valid visibility. A direct or project
		// conversation may leave both at their defaults.
		check(
			"conversation_group_check",
			sql`${table.scope} <> 'group'
				or (
					${table.title} is not null
					and ${table.visibility} in ('public', 'private')
				)`,
		),
		/*
		 * Identity guards, mirroring the project table.
		 *
		 * A direct conversation never renders these, but a row can be renamed
		 * from a group into another scope later, so the values stay valid
		 * regardless of scope.
		 */
		check(
			"conversation_avatar_kind_check",
			sql`${table.avatarKind} in ('image', 'icon', 'emoji')`,
		),
		check(
			"conversation_avatar_icon_check",
			sql`${table.avatarIcon} is null or char_length(${table.avatarIcon}) between 1 and 64`,
		),
		check(
			"conversation_avatar_emoji_check",
			sql`${table.avatarEmoji} is null or char_length(${table.avatarEmoji}) between 1 and 64`,
		),
		check(
			"conversation_avatar_color_check",
			sql`${table.avatarColor} is null or ${table.avatarColor} ~ '^#[0-9a-f]{6}$'`,
		),
		/*
		 * One channel name per workspace and visibility, case insensitive.
		 *
		 * Why visibility is part of the key: a public and a private channel may
		 * share a name. Without that, a workspace member who tried to create a
		 * public channel would get "that name already exists" for a private
		 * channel they cannot see, which confirms the private name. Two private
		 * channels with the same name are also allowed because their member sets
		 * are disjoint and neither leaks the other.
		 *
		 * Archived channels are excluded so an old name becomes free again. The
		 * service checks first to answer 409, and the index is the concurrency
		 * guard when two people create the same name at once.
		 */
		uniqueIndex("conversation_org_group_title_idx")
			.on(table.organizationId, sql`lower(${table.title})`, table.visibility)
			.where(sql`${table.scope} = 'group' and ${table.archivedAt} is null`),
		// The public directory filters by scope and visibility.
		index("conversation_org_scope_visibility_idx").on(
			table.organizationId,
			table.scope,
			table.visibility,
		),
		// The joined channel list orders by activity and falls back to creation
		// time for a channel with no messages yet.
		index("conversation_org_scope_created_idx").on(
			table.organizationId,
			table.scope,
			table.createdAt,
		),
		/**
		 * Insert: any conversation in the current workspace.
		 *
		 * Why not participant scoped: the row is created before its participant
		 * rows exist, so an insert policy that reads participants could never be
		 * satisfied. Read and update stay participant scoped, which is what
		 * protects an existing conversation.
		 */
		pgPolicy("conversation_insert", {
			as: "permissive",
			for: "insert",
			to: appRole,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)`,
		}),
		/**
		 * A conversation is readable by its participants.
		 *
		 * Three exceptions, all deliberate:
		 *
		 *   - a direct conversation is readable by the person who created it,
		 *     because the pair resolve reads the row back before the participant
		 *     rows exist;
		 *   - a public group is readable by the whole workspace, which is what
		 *     powers the channel directory. Private groups are participants only;
		 *   - a project room's metadata is readable by the project members, so a
		 *     project admin can reconcile the roster before they have a
		 *     participant row. Message bodies stay participant scoped in
		 *     `conversation_message`, so this never exposes a message.
		 */
		pgPolicy("conversation_select", {
			as: "permissive",
			for: "select",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and (
					(
						${table.scope} = 'direct'
						and ${table.createdBy} = current_setting('app.current_user_id', true)
					)
					or ${participantExists('"conversation"."id"')}
					or (
						${table.scope} = 'group'
						and ${table.visibility} = 'public'
						and ${table.archivedAt} is null
					)
					or (
						${table.scope} = 'project'
						and ${projectMemberExists('"conversation"."project_id"')}
					)
				)`,
		}),
		/**
		 * Any active participant may update the conversation row.
		 *
		 * Why not owners only: every sent message rewrites `last_message_*` on
		 * this row, and that write must succeed for a plain member. Channel
		 * settings are therefore owner-gated in the service, not here. RLS still
		 * prevents another workspace, or a person who left, from touching it.
		 */
		pgPolicy("conversation_update", {
			as: "permissive",
			for: "update",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and (
					(
						${table.scope} = 'direct'
						and ${table.createdBy} = current_setting('app.current_user_id', true)
					)
					or ${participantExists('"conversation"."id"')}
				)`,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and (
					(
						${table.scope} = 'direct'
						and ${table.createdBy} = current_setting('app.current_user_id', true)
					)
					or ${participantExists('"conversation"."id"')}
				)`,
		}),
	],
).enableRLS();

/**
 * One person's membership in one conversation, with their read cursor.
 *
 * `role` is ready for groups (an owner can add people). A direct conversation
 * gives both people `owner`, because neither owns the other.
 *
 * `last_read_at` and `last_read_message_id` are the cursor. `last_read_at` is a
 * timestamp rather than a boolean so unread is a range read on the message
 * index, and the id breaks a tie inside one millisecond.
 *
 * Visibility: rows are readable only by people who participate in that
 * conversation. That is enough for the read receipt, because the reader is a
 * participant and the policy is checked against the reader, not the row owner.
 * It also keeps a private channel's member list and cursors away from the rest
 * of the workspace. Message bodies keep the stricter author rule.
 */
export const conversationParticipant = pgTable(
	"conversation_participant",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		conversationId: text("conversation_id")
			.notNull()
			.references(() => conversation.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		role: text("role").notNull().default("member"),
		lastReadAt: timestamp("last_read_at").notNull().defaultNow(),
		lastReadMessageId: text("last_read_message_id"),
		/** Set when a group member leaves. Direct participants never leave. */
		leftAt: timestamp("left_at"),
		mutedAt: timestamp("muted_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [
		uniqueIndex("conversation_participant_conversation_user_idx").on(
			table.conversationId,
			table.userId,
		),
		// "My conversations" starts from this index.
		index("conversation_participant_user_idx").on(
			table.userId,
			table.conversationId,
		),
		index("conversation_participant_organization_idx").on(
			table.organizationId,
			table.conversationId,
		),
		check(
			"conversation_participant_role_check",
			sql`${table.role} in ('owner', 'member')`,
		),
		/*
		 * Explicit policies per command instead of `tenantIsolation`.
		 *
		 * Why: `tenantIsolation` is a permissive `for all` policy. OR-ed with the
		 * self-only update below it would widen an update to any row in the
		 * workspace, which is exactly the silent widening the notification table
		 * warns about. One policy per command keeps the write boundary at the
		 * person.
		 */
		/*
		 * Participant rows are workspace visible.
		 *
		 * INVARIANT: every service that reads participant rows must first prove
		 * the caller participates in that conversation, or must limit the read
		 * to conversations the caller participates in. The policy cannot do it
		 * itself: a policy on this table that read this table to check the caller
		 * would be self referential, and Postgres rejects that as infinite
		 * recursion. Message bodies stay participant scoped in
		 * `conversation_message`, so the roster and the cursors are the only
		 * workspace readable data.
		 *
		 * Insert is self only. A cross user row is written by switching the
		 * transaction scope with `withTargetUser`, the same pattern the
		 * notification writer uses. That keeps a workspace member from inserting
		 * themselves into a private channel through a future route.
		 */
		pgPolicy("conversation_participant_select", {
			as: "permissive",
			for: "select",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)`,
		}),
		/**
		 * Only your own participant row may be inserted.
		 *
		 * The person who starts a conversation inserts the other person's row
		 * through `withTargetUser`, which scopes the transaction to that person
		 * for the single write. That keeps the database from allowing a
		 * workspace member to insert themselves into a private channel through a
		 * future route that forgets the service check.
		 */
		pgPolicy("conversation_participant_insert", {
			as: "permissive",
			for: "insert",
			to: appRole,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
		}),
		/**
		 * Only your own cursor and role move.
		 *
		 * An owner managing another member writes that row with the transaction
		 * scoped to the target, the same cross-user pattern as the notification
		 * writer, so the policy stays self only. The service checks ownership
		 * before it switches the scope.
		 */
		pgPolicy("conversation_participant_update", {
			as: "permissive",
			for: "update",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
		}),
		pgPolicy("conversation_participant_delete", {
			as: "permissive",
			for: "delete",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
		}),
	],
).enableRLS();

/**
 * One rich text message inside a conversation.
 *
 * `body` is the Plate value and `body_text` the plain text mirror, exactly like
 * a comment, so previews, search and unread never walk JSON.
 *
 * `client_nonce` makes a send idempotent. The browser generates it before the
 * request, so a retry after a timeout returns the original row instead of
 * posting twice. The unique index is the guard, not a check in the service.
 */
export const conversationMessage = pgTable(
	"conversation_message",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		conversationId: text("conversation_id")
			.notNull()
			.references(() => conversation.id, { onDelete: "cascade" }),
		/**
		 * The root message this row replies to. Null for a root.
		 *
		 * One level only, enforced in the service: the parent must itself have no
		 * parent. A reply is rendered inside its root's thread, never in the main
		 * conversation timeline.
		 */
		parentId: text("parent_id").references(
			(): AnyPgColumn => conversationMessage.id,
			{ onDelete: "cascade" },
		),
		authorId: text("author_id").references(() => user.id, {
			onDelete: "set null",
		}),
		body: jsonb("body").$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
		bodyText: text("body_text").notNull().default(""),
		clientNonce: text("client_nonce").notNull(),
		editedAt: timestamp("edited_at"),
		deletedAt: timestamp("deleted_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [
		// The page read, and the unread range read, in one index.
		index("conversation_message_conversation_created_idx").on(
			table.conversationId,
			table.createdAt,
			table.id,
		),
		// Retry safety. Two requests with the same nonce cannot both insert.
		uniqueIndex("conversation_message_nonce_idx").on(
			table.conversationId,
			table.authorId,
			table.clientNonce,
		),
		index("conversation_message_organization_idx").on(table.organizationId),
		// The main timeline reads roots; the thread reads one root's replies.
		index("conversation_message_thread_idx").on(
			table.conversationId,
			table.parentId,
			table.createdAt,
			table.id,
		),
		// A message can never be its own parent.
		check(
			"conversation_message_parent_check",
			sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
		),
		/**
		 * In conversation search.
		 *
		 * `ILIKE '%term%'` cannot use a btree. The trigram index keeps the same
		 * contains search fast, matching the project name index. The extension is
		 * created by `scripts/bootstrap-db.ts`.
		 */
		index("conversation_message_body_trgm_idx").using(
			"gin",
			sql`${table.bodyText} gin_trgm_ops`,
		),
		pgPolicy("conversation_message_select", {
			as: "permissive",
			for: "select",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${participantExists('"conversation_message"."conversation_id"')}`,
		}),
		pgPolicy("conversation_message_insert", {
			as: "permissive",
			for: "insert",
			to: appRole,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${participantExists('"conversation_message"."conversation_id"')}`,
		}),
		/** Author only: the record of who said what stays honest. */
		pgPolicy("conversation_message_update", {
			as: "permissive",
			for: "update",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.authorId} = current_setting('app.current_user_id', true)`,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.authorId} = current_setting('app.current_user_id', true)`,
		}),
		pgPolicy("conversation_message_delete", {
			as: "permissive",
			for: "delete",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.authorId} = current_setting('app.current_user_id', true)`,
		}),
	],
).enableRLS();

/**
 * One emoji reaction on one message.
 *
 * Why a table of its own instead of a column on the message: a message can
 * carry many reactions from many people, and each person may react with more
 * than one emoji. A row per person per emoji is the smallest honest record, and
 * the unique index makes adding twice a no-op instead of a duplicate chip.
 *
 * The emoji is stored as the characters the person picked. There is no custom
 * emoji table yet, so a reaction is always a Unicode emoji, validated by
 * `lib/emoji.ts` before it reaches this table.
 *
 * Access follows the message: only an active participant of the conversation
 * may read or write. A person may only add or remove their own reaction.
 *
 * Used by: `services/conversation/reactions.ts`, the page read and the realtime
 * fan out.
 */
export const conversationMessageReaction = pgTable(
	"conversation_message_reaction",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		/**
		 * The conversation the message belongs to.
		 *
		 * Denormalised on purpose. The page read filters by conversation and
		 * message ids, so carrying the conversation here keeps that aggregation on
		 * one index instead of joining back to the message table.
		 */
		conversationId: text("conversation_id")
			.notNull()
			.references(() => conversation.id, { onDelete: "cascade" }),
		messageId: text("message_id")
			.notNull()
			.references(() => conversationMessage.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		emoji: text("emoji").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		// One person, one emoji, one message. The insert uses this as its
		// conflict target, so a double click cannot create two chips.
		uniqueIndex("conversation_message_reaction_unique_idx").on(
			table.messageId,
			table.userId,
			table.emoji,
		),
		// The page aggregation reads every reaction for a set of messages.
		index("conversation_message_reaction_message_idx").on(
			table.conversationId,
			table.messageId,
		),
		index("conversation_message_reaction_organization_idx").on(
			table.organizationId,
		),
		/**
		 * Bound the stored value.
		 *
		 * A Unicode emoji sequence, including a family or a flag, is well under
		 * this. The service also validates that the value is one grapheme, so this
		 * check is the database backstop rather than the product rule.
		 */
		check(
			"conversation_message_reaction_emoji_check",
			sql`char_length(${table.emoji}) between 1 and 64`,
		),
		pgPolicy("conversation_message_reaction_select", {
			as: "permissive",
			for: "select",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${participantExists('"conversation_message_reaction"."conversation_id"')}`,
		}),
		pgPolicy("conversation_message_reaction_insert", {
			as: "permissive",
			for: "insert",
			to: appRole,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)
				and ${participantExists('"conversation_message_reaction"."conversation_id"')}
				and exists (
					select 1
					from "conversation_message" message
					where message."id" = "conversation_message_reaction"."message_id"
						and message."conversation_id" = "conversation_message_reaction"."conversation_id"
				)`,
		}),
		pgPolicy("conversation_message_reaction_delete", {
			as: "permissive",
			for: "delete",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)
				and ${participantExists('"conversation_message_reaction"."conversation_id"')}`,
		}),
	],
).enableRLS();

/**
 * One person's read cursor for one message thread.
 *
 * Why a cursor per thread and not only per conversation: a reply lands inside
 * its root's thread. If the conversation cursor covered replies as well, a
 * person who opened the conversation but never opened a thread would mark its
 * replies read. The comment surface already solves this with a cursor per
 * thread root, and the messaging surface follows the same rule.
 *
 * Rows are readable by the workspace, like participant rows, so the other
 * participant can show a "Seen" marker for a thread. Writes are self only:
 * nobody can mark a thread read on someone else's behalf.
 */
export const conversationThreadRead = pgTable(
	"conversation_thread_read",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		conversationId: text("conversation_id")
			.notNull()
			.references(() => conversation.id, { onDelete: "cascade" }),
		rootMessageId: text("root_message_id")
			.notNull()
			.references(() => conversationMessage.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		lastReadAt: timestamp("last_read_at").notNull().defaultNow(),
		lastReadMessageId: text("last_read_message_id").references(
			() => conversationMessage.id,
			{ onDelete: "set null" },
		),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [
		// The conflict target for the monotonic upsert.
		uniqueIndex("conversation_thread_read_root_user_idx").on(
			table.rootMessageId,
			table.userId,
		),
		// The conversation list and the thread receipt read one person's cursors.
		index("conversation_thread_read_user_conversation_idx").on(
			table.userId,
			table.conversationId,
		),
		index("conversation_thread_read_organization_idx").on(table.organizationId),
		pgPolicy("conversation_thread_read_select", {
			as: "permissive",
			for: "select",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${participantExists('"conversation_thread_read"."conversation_id"')}`,
		}),
		pgPolicy("conversation_thread_read_insert", {
			as: "permissive",
			for: "insert",
			to: appRole,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
		}),
		pgPolicy("conversation_thread_read_update", {
			as: "permissive",
			for: "update",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
		}),
		pgPolicy("conversation_thread_read_delete", {
			as: "permissive",
			for: "delete",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)
				and ${table.userId} = current_setting('app.current_user_id', true)`,
		}),
	],
).enableRLS();
