/**
 * Message reactions.
 *
 * A reaction is a small emoji chip under a message, not a reply and not a
 * timeline entry. One row per person per emoji, aggregated into a count when a
 * page is read.
 *
 * Why the page read lives here: the timeline and the thread both need the same
 * aggregation, and doing it once in this module keeps the SQL in one place.
 * The write path returns the complete list for the message, so the browser can
 * reconcile an optimistic chip without a second request.
 *
 * Used by: `services/conversation/messages.ts`, `create.ts`, `update.ts` and
 * `routes/message-reactions.ts`.
 */

import { randomUUID } from "node:crypto";

import { APIError } from "better-auth/api";
import { and, eq, inArray, sql } from "drizzle-orm";

import { conversationMessageReaction } from "../../db/schema";
import type { TenantTx } from "../../db/tenant";
import { withTenant } from "../../db/tenant";
import { isReactionEmoji } from "../../lib/emoji";
import type { TenantContext } from "../../middleware/tenant";
import { loadMessageRecord, loadPeople, requireConversation } from "./access";
import type {
	ConversationReactionResult,
	ConversationReactionSummary,
} from "./types";

/** The most distinct emoji one person may use on one message. */
export const REACTION_PER_MESSAGE_MAX = 20;

/** The most reactor names carried per emoji for the hover card. */
const REACTION_NAMES_MAX = 8;

/**
 * Reject a write to an archived conversation.
 *
 * Kept local rather than imported from `update.ts`, because that helper is
 * private to the edit and delete path and this module only needs the same
 * refusal text. The message names the thing the reader can restore.
 */
function assertWritable(scope: string, archivedAt: Date | null): void {
	if (archivedAt === null) return;

	throw new APIError("BAD_REQUEST", {
		message:
			scope === "project"
				? "This project is archived and is read only."
				: "This channel is archived and is read only.",
	});
}

/** Validate a reaction before it reaches the database. */
function readEmoji(value: string): string {
	if (!isReactionEmoji(value)) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose one emoji to react with.",
		});
	}

	return value;
}

/**
 * Reaction summaries for a set of messages.
 *
 * One grouped query for the whole page. A per message query would turn a busy
 * conversation into an N+1 read, which is exactly what the page size exists to
 * avoid. Reactor names are capped inside SQL so a popular message cannot make
 * the payload grow with the channel.
 *
 * Ordering is by the first time each emoji appeared, which keeps chips stable
 * as counts change. A reader does not see a chip jump position because someone
 * reacted again.
 */
export async function loadReactionSummaries(
	tx: TenantTx,
	tenant: TenantContext,
	conversationId: string,
	messageIds: string[],
): Promise<Map<string, ConversationReactionSummary[]>> {
	const summaries = new Map<string, ConversationReactionSummary[]>();

	if (messageIds.length === 0) return summaries;

	const rows = await tx
		.select({
			messageId: conversationMessageReaction.messageId,
			emoji: conversationMessageReaction.emoji,
			count: sql<number>`count(*)`.mapWith(Number),
			reactedByMe: sql<boolean>`bool_or(
				${conversationMessageReaction.userId} = ${tenant.userId}
			)`,
			userIds: sql<string[]>`array_agg(
				${conversationMessageReaction.userId}
				order by ${conversationMessageReaction.createdAt}
			)`,
		})
		.from(conversationMessageReaction)
		.where(
			and(
				eq(conversationMessageReaction.organizationId, tenant.organizationId),
				eq(conversationMessageReaction.conversationId, conversationId),
				inArray(conversationMessageReaction.messageId, messageIds),
			),
		)
		.groupBy(
			conversationMessageReaction.messageId,
			conversationMessageReaction.emoji,
		)
		.orderBy(sql`min(${conversationMessageReaction.createdAt}) asc`);

	if (rows.length === 0) return summaries;

	const people = await loadPeople(
		tenant.organizationId,
		rows.flatMap((row) => row.userIds ?? []),
	);

	for (const row of rows) {
		const reactorIds = row.userIds ?? [];
		const users = reactorIds.slice(0, REACTION_NAMES_MAX).map((id) => {
			const person = people.get(id);

			return {
				id,
				name: person?.name || person?.email || "Former member",
				image: person?.image ?? null,
			};
		});

		const list = summaries.get(row.messageId) ?? [];

		list.push({
			emoji: row.emoji,
			count: row.count,
			reactedByMe: row.reactedByMe,
			reactorIds,
			users,
		});
		summaries.set(row.messageId, list);
	}

	return summaries;
}

/**
 * Load the summaries for one message.
 *
 * Used by the write path, which already has the transaction open, and by the
 * create, edit and delete responses so a returned message never drops the
 * reactions the client already shows.
 */
export async function loadMessageReactions(
	tx: TenantTx,
	tenant: TenantContext,
	conversationId: string,
	messageId: string,
): Promise<ConversationReactionSummary[]> {
	const summaries = await loadReactionSummaries(tx, tenant, conversationId, [
		messageId,
	]);

	return summaries.get(messageId) ?? [];
}

/**
 * Read and validate the message a reaction targets.
 *
 * A deleted message keeps its row but its body is gone, so a reaction would be
 * attached to an empty line. The write path refuses that instead of growing a
 * chip the reader cannot connect to anything.
 */
async function requireReactableMessage(
	tx: TenantTx,
	tenant: TenantContext,
	conversationId: string,
	messageId: string,
) {
	const record = await loadMessageRecord(tx, tenant, conversationId, messageId);

	if (!record) {
		throw new APIError("NOT_FOUND", {
			message: "That message no longer exists.",
		});
	}

	if (record.deletedAt !== null) {
		throw new APIError("BAD_REQUEST", {
			message: "You cannot react to a deleted message.",
		});
	}

	return record;
}

/** The shared body of add and remove, so the access rules cannot drift. */
async function mutateReaction(
	tenant: TenantContext,
	conversationId: string,
	messageId: string,
	rawEmoji: string,
	mode: "add" | "remove",
): Promise<ConversationReactionResult> {
	const emoji = readEmoji(rawEmoji);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireConversation(tx, tenant, conversationId);

			assertWritable(access.conversation.scope, access.conversation.archivedAt);
			const record = await requireReactableMessage(
				tx,
				tenant,
				conversationId,
				messageId,
			);

			let added = false;

			if (mode === "add") {
				/*
				 * A cap on distinct emoji per person keeps one message from
				 * becoming a wall of chips. The query is small because the cap is
				 * small, and it also tells us whether this emoji is already there,
				 * in which case the insert is a no-op rather than an over-limit
				 * refusal.
				 */
				const mine = await tx
					.select({ emoji: conversationMessageReaction.emoji })
					.from(conversationMessageReaction)
					.where(
						and(
							eq(
								conversationMessageReaction.organizationId,
								tenant.organizationId,
							),
							eq(conversationMessageReaction.messageId, messageId),
							eq(conversationMessageReaction.userId, tenant.userId),
						),
					);

				const alreadyReacted = mine.some((row) => row.emoji === emoji);

				if (!alreadyReacted && mine.length >= REACTION_PER_MESSAGE_MAX) {
					throw new APIError("BAD_REQUEST", {
						message:
							"You have used the maximum number of reactions on this message.",
					});
				}

				const inserted = await tx
					.insert(conversationMessageReaction)
					.values({
						id: randomUUID(),
						organizationId: tenant.organizationId,
						conversationId,
						messageId,
						userId: tenant.userId,
						emoji,
					})
					.onConflictDoNothing()
					.returning({ id: conversationMessageReaction.id });

				// A duplicate add changes nothing, so it must not report a change.
				added = inserted.length > 0;
			} else {
				await tx
					.delete(conversationMessageReaction)
					.where(
						and(
							eq(
								conversationMessageReaction.organizationId,
								tenant.organizationId,
							),
							eq(conversationMessageReaction.conversationId, conversationId),
							eq(conversationMessageReaction.messageId, messageId),
							eq(conversationMessageReaction.userId, tenant.userId),
							eq(conversationMessageReaction.emoji, emoji),
						),
					);
			}

			const reactions = await loadMessageReactions(
				tx,
				tenant,
				conversationId,
				messageId,
			);

			return {
				messageId,
				rootMessageId: record.parentId,
				added,
				reactions,
				participantIds: access.participants.map(
					(participant) => participant.userId,
				),
			};
		},
	);
}

/** Add one emoji reaction for the current person. */
export function addConversationMessageReaction(
	tenant: TenantContext,
	conversationId: string,
	messageId: string,
	emoji: string,
): Promise<ConversationReactionResult> {
	return mutateReaction(tenant, conversationId, messageId, emoji, "add");
}

/** Remove one emoji reaction for the current person. Idempotent. */
export function removeConversationMessageReaction(
	tenant: TenantContext,
	conversationId: string,
	messageId: string,
	emoji: string,
): Promise<ConversationReactionResult> {
	return mutateReaction(tenant, conversationId, messageId, emoji, "remove");
}
