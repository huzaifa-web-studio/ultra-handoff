/**
 * Optimistic reaction toggle.
 *
 * Why optimistic: a chip must answer the press immediately. Waiting for a round
 * trip makes the surface feel broken, and a reaction is a safe place to be
 * optimistic because the server returns the canonical list and the rollback is
 * exact.
 *
 * The previous list is captured in the mutation context, so a failed request
 * restores the exact state the person saw before the press instead of guessing
 * an inverse from a list someone else may have changed in the meantime.
 *
 * Used by: `message-reactions.tsx` and `reaction-quick-bar.tsx`.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
	addMessageReaction,
	type MessageReaction,
	removeMessageReaction,
} from "../reaction-api";
import { applyReactionToCaches, readMessageReactions } from "./cache";
import { type ReactionViewer, toggleReactionLocal } from "./optimistic";

/** One press on one chip. */
export type ToggleReactionInput = {
	messageId: string;
	/** The thread root for a reply, null for a root. */
	rootMessageId: string | null;
	emoji: string;
	/** True when the viewer had already reacted, so the press removes it. */
	wasActive: boolean;
	/** The list before the press, used as the rollback snapshot. */
	previous: MessageReaction[];
};

/** Toggle one reaction with an immediate cache patch. */
export function useToggleReaction(
	orgSlug: string,
	conversationId: string,
	viewer: ReactionViewer,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: ToggleReactionInput) =>
			input.wasActive
				? removeMessageReaction(
						orgSlug,
						conversationId,
						input.messageId,
						input.emoji,
					)
				: addMessageReaction(
						orgSlug,
						conversationId,
						input.messageId,
						input.emoji,
					),
		onMutate: (input) => {
			const previous =
				readMessageReactions(queryClient, {
					orgSlug,
					conversationId,
					messageId: input.messageId,
					rootMessageId: input.rootMessageId,
				}) ?? input.previous;

			const optimistic = toggleReactionLocal(
				previous,
				input.emoji,
				viewer,
				input.wasActive,
			);

			applyReactionToCaches(queryClient, {
				orgSlug,
				conversationId,
				messageId: input.messageId,
				rootMessageId: input.rootMessageId,
				reactions: optimistic,
			});

			return { previous };
		},
		onError: (error, input, context) => {
			if (context) {
				/*
				 * Revert the viewer's own toggle against the state the cache
				 * holds now. Replacing it with the captured snapshot could throw
				 * away a reaction somebody else added while this request was in
				 * flight.
				 */
				const current =
					readMessageReactions(queryClient, {
						orgSlug,
						conversationId,
						messageId: input.messageId,
						rootMessageId: input.rootMessageId,
					}) ?? context.previous;

				applyReactionToCaches(queryClient, {
					orgSlug,
					conversationId,
					messageId: input.messageId,
					rootMessageId: input.rootMessageId,
					reactions: toggleReactionLocal(
						current,
						input.emoji,
						viewer,
						!input.wasActive,
					),
				});
			}

			toast.error(
				error instanceof Error
					? error.message
					: "Could not save that reaction.",
			);
		},
		onSuccess: (data, input) => {
			// The server list is the truth. It also reconciles a reaction someone
			// else added while this request was in flight.
			applyReactionToCaches(queryClient, {
				orgSlug,
				conversationId,
				messageId: input.messageId,
				rootMessageId: input.rootMessageId,
				reactions: data.reactions,
			});
		},
	});
}
