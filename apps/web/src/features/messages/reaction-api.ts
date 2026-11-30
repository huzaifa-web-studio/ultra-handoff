/**
 * Typed Eden calls for message reactions.
 *
 * Why their own module: `api.ts` already covers the conversation and message
 * reads, and the reaction write is a small, isolated surface. Keeping it here
 * means the main API module does not keep growing, and the reaction types have
 * one home.
 *
 * Used by: `features/messages/reactions/`.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";
import type { ConversationMessage } from "./api";

/** One aggregated reaction as the server returns it. */
export type MessageReaction = ConversationMessage["reactions"][number];

/** The canonical state after one add or remove. */
export type ReactionMutationResponse = {
	messageId: string;
	added: boolean;
	reactions: MessageReaction[];
};

/** Add the viewer's reaction with one emoji. */
export async function addMessageReaction(
	orgSlug: string,
	conversationId: string,
	messageId: string,
	emoji: string,
): Promise<ReactionMutationResponse> {
	const response = await api
		.orgs({ orgSlug })
		.conversations({ conversationId })
		.messages({ messageId })
		.reactions.put({ emoji });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not add that reaction."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not add that reaction.", 0);
	}

	return response.data;
}

/** Remove the viewer's reaction with one emoji. */
export async function removeMessageReaction(
	orgSlug: string,
	conversationId: string,
	messageId: string,
	emoji: string,
): Promise<ReactionMutationResponse> {
	const response = await api
		.orgs({ orgSlug })
		.conversations({ conversationId })
		.messages({ messageId })
		.reactions.delete({}, { query: { emoji } });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not remove that reaction."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not remove that reaction.", 0);
	}

	return response.data;
}
