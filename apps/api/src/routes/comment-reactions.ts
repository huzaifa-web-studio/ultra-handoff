/**
 * Comment reaction routes.
 *
 * Why a separate file: the reaction write is small but it owns its validation
 * and realtime payload. Keeping it apart stops the comment route file from
 * growing, and the shared path schema keeps both files on the same ids.
 *
 * Add and remove are explicit verbs, so a retried optimistic request cannot
 * flip the reaction twice.
 *
 * Used by: src/index.ts.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../lib/auth-error";
import { toViewerNeutralReactions } from "../lib/reaction-summary";
import { tenantPlugin } from "../middleware/tenant";
import { publishRealtimeEvent } from "../realtime";
import type { CommentReactionPayload } from "../realtime/events";
import { addCommentReaction, removeCommentReaction } from "../services/comment";
import { commentParams } from "./comment-params";

/** Publish the canonical chip state to the project socket. */
function publishReaction(
	projectId: string,
	payload: CommentReactionPayload,
): void {
	void publishRealtimeEvent(projectId, "comment.reaction", payload).catch(
		() => undefined,
	);
}

export const commentReactionRoutes = new Elysia({
	name: "comment-reactions",
})
	.use(tenantPlugin)
	/** Add one emoji reaction for the current person. */
	.put(
		"/orgs/:orgSlug/projects/:projectId/milestones/:milestoneId/comments/:commentId/reactions",
		async ({ tenant, status, params, body }) => {
			try {
				const result = await addCommentReaction(
					tenant,
					params.projectId,
					params.milestoneId,
					params.commentId,
					body.emoji,
				);

				publishReaction(params.projectId, {
					milestoneId: params.milestoneId,
					commentId: result.commentId,
					rootCommentId: result.rootCommentId,
					reactions: toViewerNeutralReactions(result.reactions),
					userId: tenant.userId,
					added: result.added,
				});

				return {
					commentId: result.commentId,
					added: result.added,
					reactions: result.reactions,
				};
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not add that reaction."),
				});
			}
		},
		{
			tenant: true,
			params: commentParams,
			body: t.Object({
				emoji: t.String({ minLength: 1, maxLength: 64 }),
			}),
		},
	)
	/** Remove one emoji reaction for the current person. Idempotent. */
	.delete(
		"/orgs/:orgSlug/projects/:projectId/milestones/:milestoneId/comments/:commentId/reactions",
		async ({ tenant, status, params, query }) => {
			try {
				const result = await removeCommentReaction(
					tenant,
					params.projectId,
					params.milestoneId,
					params.commentId,
					query.emoji,
				);

				publishReaction(params.projectId, {
					milestoneId: params.milestoneId,
					commentId: result.commentId,
					rootCommentId: result.rootCommentId,
					reactions: toViewerNeutralReactions(result.reactions),
					userId: tenant.userId,
					added: result.added,
				});

				return {
					commentId: result.commentId,
					added: result.added,
					reactions: result.reactions,
				};
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not remove that reaction."),
				});
			}
		},
		{
			tenant: true,
			params: commentParams,
			query: t.Object({
				emoji: t.String({ minLength: 1, maxLength: 64 }),
			}),
		},
	);
