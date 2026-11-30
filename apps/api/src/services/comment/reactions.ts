/**
 * Comment reactions.
 *
 * A reaction is a chip under a comment, not a reply and not a timeline event.
 * The write and read paths mirror message reactions so the two discussions feel
 * the same, while the access check stays the comment one: milestone access is
 * proved before a reaction is read or written.
 *
 * Used by: `services/comment/list.ts`, `thread.ts`, `create.ts`, `update.ts`,
 * `checklist.ts` and `routes/comment-reactions.ts`.
 */

import { randomUUID } from "node:crypto";

import { APIError } from "better-auth/api";
import { and, eq, inArray, sql } from "drizzle-orm";

import { comment, commentReaction } from "../../db/schema";
import type { TenantTx } from "../../db/tenant";
import { withTenant } from "../../db/tenant";
import { isReactionEmoji } from "../../lib/emoji";
import type { ReactionSummary } from "../../lib/reaction-summary";
import type { TenantContext } from "../../middleware/tenant";
import { requireMilestoneAccess } from "../milestone";
import { loadUserMap } from "../project";
import { loadCommentRecord } from "./access";
import type { CommentReactionResult } from "./types";

/** The most distinct emoji one person may use on one comment. */
const REACTION_PER_COMMENT_MAX = 20;

/** The most reactor names carried per emoji for the hover card. */
const REACTION_NAMES_MAX = 8;

/** Validate a reaction before it reaches the database. */
function readEmoji(value: string): string {
	if (!isReactionEmoji(value)) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose one emoji to react with.",
		});
	}

	return value;
}

/** The refusal for a write to an archived milestone. */
function archivedError(): APIError {
	return new APIError("BAD_REQUEST", {
		message: "This milestone is archived and is read only.",
	});
}

/**
 * Reaction summaries for a set of comments.
 *
 * One grouped query for the whole page, joined back to `comment` so a reaction
 * cannot be read through a comment id from another milestone. Names are capped
 * in SQL, and the first eight reactors are enough for the hover card.
 */
export async function loadCommentReactionSummaries(
	tx: TenantTx,
	tenant: TenantContext,
	milestoneId: string,
	commentIds: string[],
): Promise<Map<string, ReactionSummary[]>> {
	const summaries = new Map<string, ReactionSummary[]>();

	if (commentIds.length === 0) return summaries;

	const rows = await tx
		.select({
			commentId: commentReaction.commentId,
			emoji: commentReaction.emoji,
			count: sql<number>`count(*)`.mapWith(Number),
			reactedByMe: sql<boolean>`bool_or(
				${commentReaction.userId} = ${tenant.userId}
			)`,
			userIds: sql<string[]>`array_agg(
				${commentReaction.userId}
				order by ${commentReaction.createdAt}
			)`,
		})
		.from(commentReaction)
		.innerJoin(comment, eq(commentReaction.commentId, comment.id))
		.where(
			and(
				eq(commentReaction.organizationId, tenant.organizationId),
				eq(comment.milestoneId, milestoneId),
				inArray(commentReaction.commentId, commentIds),
			),
		)
		.groupBy(commentReaction.commentId, commentReaction.emoji)
		.orderBy(sql`min(${commentReaction.createdAt}) asc`);

	if (rows.length === 0) return summaries;

	const people = await loadUserMap(rows.flatMap((row) => row.userIds ?? []));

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

		const list = summaries.get(row.commentId) ?? [];

		list.push({
			emoji: row.emoji,
			count: row.count,
			reactedByMe: row.reactedByMe,
			reactorIds,
			users,
		});
		summaries.set(row.commentId, list);
	}

	return summaries;
}

/** Load the complete reaction list for one comment. */
export async function loadCommentReactions(
	tx: TenantTx,
	tenant: TenantContext,
	milestoneId: string,
	commentId: string,
): Promise<ReactionSummary[]> {
	const summaries = await loadCommentReactionSummaries(
		tx,
		tenant,
		milestoneId,
		[commentId],
	);

	return summaries.get(commentId) ?? [];
}

/** Read and validate the comment a reaction targets. */
async function requireReactableComment(
	tx: TenantTx,
	tenant: TenantContext,
	milestoneId: string,
	commentId: string,
) {
	const record = await loadCommentRecord(tx, tenant, milestoneId, commentId);

	if (!record || record.kind !== "comment") {
		throw new APIError("NOT_FOUND", {
			message: "That comment no longer exists.",
		});
	}

	if (record.deletedAt !== null) {
		throw new APIError("BAD_REQUEST", {
			message: "You cannot react to a deleted comment.",
		});
	}

	return record;
}

/** The shared body of add and remove, so the rules cannot drift. */
async function mutateCommentReaction(
	tenant: TenantContext,
	projectId: string,
	milestoneId: string,
	commentId: string,
	rawEmoji: string,
	mode: "add" | "remove",
): Promise<CommentReactionResult> {
	const emoji = readEmoji(rawEmoji);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const { access } = await requireMilestoneAccess(
				tx,
				tenant,
				projectId,
				milestoneId,
			);

			if (access.row.archivedAt !== null) throw archivedError();

			const record = await requireReactableComment(
				tx,
				tenant,
				milestoneId,
				commentId,
			);

			let added = false;

			if (mode === "add") {
				const mine = await tx
					.select({ emoji: commentReaction.emoji })
					.from(commentReaction)
					.where(
						and(
							eq(commentReaction.organizationId, tenant.organizationId),
							eq(commentReaction.commentId, commentId),
							eq(commentReaction.userId, tenant.userId),
						),
					);

				const alreadyReacted = mine.some((row) => row.emoji === emoji);

				if (!alreadyReacted && mine.length >= REACTION_PER_COMMENT_MAX) {
					throw new APIError("BAD_REQUEST", {
						message:
							"You have used the maximum number of reactions on this comment.",
					});
				}

				const inserted = await tx
					.insert(commentReaction)
					.values({
						id: randomUUID(),
						organizationId: tenant.organizationId,
						commentId,
						userId: tenant.userId,
						emoji,
					})
					.onConflictDoNothing()
					.returning({ id: commentReaction.id });

				added = inserted.length > 0;
			} else {
				await tx
					.delete(commentReaction)
					.where(
						and(
							eq(commentReaction.organizationId, tenant.organizationId),
							eq(commentReaction.commentId, commentId),
							eq(commentReaction.userId, tenant.userId),
							eq(commentReaction.emoji, emoji),
						),
					);
			}

			return {
				commentId,
				rootCommentId: record.parentId,
				added,
				reactions: await loadCommentReactions(
					tx,
					tenant,
					milestoneId,
					commentId,
				),
			};
		},
	);
}

/** Add one emoji reaction for the current person. */
export function addCommentReaction(
	tenant: TenantContext,
	projectId: string,
	milestoneId: string,
	commentId: string,
	emoji: string,
): Promise<CommentReactionResult> {
	return mutateCommentReaction(
		tenant,
		projectId,
		milestoneId,
		commentId,
		emoji,
		"add",
	);
}

/** Remove one emoji reaction for the current person. Idempotent. */
export function removeCommentReaction(
	tenant: TenantContext,
	projectId: string,
	milestoneId: string,
	commentId: string,
	emoji: string,
): Promise<CommentReactionResult> {
	return mutateCommentReaction(
		tenant,
		projectId,
		milestoneId,
		commentId,
		emoji,
		"remove",
	);
}
