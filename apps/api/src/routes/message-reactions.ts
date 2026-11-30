/**
 * Message reaction routes.
 *
 * Why a separate file from `conversations.ts`: the reaction write is small but
 * it has its own validation and realtime payload. Keeping it separate stops the
 * conversation route file from growing, and the shared path schemas live in
 * `conversation-params.ts` so both files agree on the ids.
 *
 * Add and remove are explicit verbs instead of one toggle. The browser updates
 * a chip optimistically from the action it took, and a retried request is safe
 * because adding twice and removing twice are both no-ops.
 *
 * Used by: src/index.ts.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../lib/auth-error";
import { toViewerNeutralReactions } from "../lib/reaction-summary";
import { tenantPlugin } from "../middleware/tenant";
import type { ConversationReactionPayload } from "../realtime/events";
import {
	addConversationMessageReaction,
	removeConversationMessageReaction,
} from "../services/conversation";
import { publishConversationToUsers } from "../services/conversation/publish";
import { messageParams } from "./conversation-params";

/** Publish the canonical chip state to every participant. */
function publishReaction(
	tenant: { organizationId: string; userId: string },
	conversationId: string,
	result: {
		messageId: string;
		rootMessageId: string | null;
		added: boolean;
		reactions: ConversationReactionPayload["reactions"];
		participantIds: string[];
	},
): void {
	const payload: ConversationReactionPayload = {
		conversationId,
		messageId: result.messageId,
		rootMessageId: result.rootMessageId,
		reactions: toViewerNeutralReactions(result.reactions),
		userId: tenant.userId,
		added: result.added,
	};

	publishConversationToUsers(
		tenant.organizationId,
		result.participantIds,
		"conversation.message.reaction",
		payload,
	);
}

export const messageReactionRoutes = new Elysia({ name: "message-reactions" })
	.use(tenantPlugin)
	/** Add one emoji reaction for the current person. */
	.put(
		"/orgs/:orgSlug/conversations/:conversationId/messages/:messageId/reactions",
		async ({ tenant, status, params, body }) => {
			try {
				const result = await addConversationMessageReaction(
					tenant,
					params.conversationId,
					params.messageId,
					body.emoji,
				);

				publishReaction(tenant, params.conversationId, result);

				return {
					messageId: result.messageId,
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
			params: messageParams,
			body: t.Object({
				emoji: t.String({ minLength: 1, maxLength: 64 }),
			}),
		},
	)
	/** Remove one emoji reaction for the current person. Idempotent. */
	.delete(
		"/orgs/:orgSlug/conversations/:conversationId/messages/:messageId/reactions",
		async ({ tenant, status, params, query }) => {
			try {
				const result = await removeConversationMessageReaction(
					tenant,
					params.conversationId,
					params.messageId,
					query.emoji,
				);

				publishReaction(tenant, params.conversationId, result);

				return {
					messageId: result.messageId,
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
			params: messageParams,
			query: t.Object({
				emoji: t.String({ minLength: 1, maxLength: 64 }),
			}),
		},
	);
