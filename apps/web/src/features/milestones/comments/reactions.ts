/**
 * Comment reaction toggles and cache patches.
 *
 * Why this file: a comment reaction has to patch the paged discussion and the
 * focused thread, and a realtime event has to do exactly the same. Keeping the
 * mutation and the stream handler on one patch function stops the two paths
 * from drifting.
 *
 * Used by: `comment-reactions.tsx` and `realtime.ts`.
 */

import type { CommentReactionPayload } from "@org/api";
import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";

import { toggleReactionLocal } from "#/components/rich-text/reactions/optimistic";
import type {
	ReactionSummary,
	ReactionViewer,
} from "#/components/rich-text/reactions/types";
import { withViewerReactionState } from "#/components/rich-text/reactions/viewer";
import {
	addCommentReaction,
	type CommentThreadResponse,
	removeCommentReaction,
} from "./api";
import {
	type CommentPages,
	replaceReactionsInPages,
	replaceReactionsInThread,
} from "./cache";
import { commentListKey, commentThreadKey } from "./hooks";

/** One press on one comment chip. */
export type ToggleCommentReactionInput = {
	commentId: string;
	/** The thread root for a reply, null for a root. */
	rootCommentId: string | null;
	emoji: string;
	/** True when the viewer had already reacted, so the press removes it. */
	wasActive: boolean;
	/** The list before the press, used as the rollback snapshot. */
	previous: ReactionSummary[];
};

/** Read the current reaction list from whichever cache holds the comment. */
function readReactions(
	queryClient: QueryClient,
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	input: { commentId: string; rootCommentId: string | null },
): ReactionSummary[] | null {
	const list = queryClient.getQueryData<CommentPages>(
		commentListKey(orgSlug, projectId, milestoneId),
	);

	for (const page of list?.pages ?? []) {
		for (const thread of page.threads) {
			if (thread.comment.id === input.commentId) {
				return thread.comment.reactions;
			}

			const reply = thread.replies.find((row) => row.id === input.commentId);

			if (reply) return reply.reactions;
		}
	}

	const thread = queryClient.getQueryData<CommentThreadResponse>(
		commentThreadKey(
			orgSlug,
			projectId,
			milestoneId,
			input.rootCommentId ?? input.commentId,
		),
	);

	if (!thread) return null;
	if (thread.thread.comment.id === input.commentId) {
		return thread.thread.comment.reactions;
	}

	return (
		thread.thread.replies.find((reply) => reply.id === input.commentId)
			?.reactions ?? null
	);
}

/** Apply one comment's reaction list to both caches. */
function applyCaches(
	queryClient: QueryClient,
	orgSlug: string,
	projectId: string,
	input: {
		milestoneId: string;
		commentId: string;
		rootCommentId: string | null;
		reactions: ReactionSummary[];
	},
): void {
	const { milestoneId, commentId, rootCommentId, reactions } = input;

	queryClient.setQueryData<CommentPages>(
		commentListKey(orgSlug, projectId, milestoneId),
		(current) =>
			current
				? replaceReactionsInPages(current, commentId, reactions)
				: current,
	);

	queryClient.setQueryData<CommentThreadResponse>(
		commentThreadKey(
			orgSlug,
			projectId,
			milestoneId,
			rootCommentId ?? commentId,
		),
		(current) =>
			current
				? replaceReactionsInThread(current, commentId, reactions)
				: current,
	);
}

/** Toggle one comment reaction with an immediate cache patch. */
export function useToggleCommentReaction(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	viewer: ReactionViewer,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: ToggleCommentReactionInput) =>
			input.wasActive
				? removeCommentReaction(
						orgSlug,
						projectId,
						milestoneId,
						input.commentId,
						input.emoji,
					)
				: addCommentReaction(
						orgSlug,
						projectId,
						milestoneId,
						input.commentId,
						input.emoji,
					),
		onMutate: (input) => {
			const previous =
				readReactions(queryClient, orgSlug, projectId, milestoneId, {
					commentId: input.commentId,
					rootCommentId: input.rootCommentId,
				}) ?? input.previous;

			const optimistic = toggleReactionLocal(
				previous,
				input.emoji,
				viewer,
				input.wasActive,
			);

			applyCaches(queryClient, orgSlug, projectId, {
				milestoneId,
				commentId: input.commentId,
				rootCommentId: input.rootCommentId,
				reactions: optimistic,
			});

			return { previous };
		},
		onError: (error, input, context) => {
			if (context) {
				// Revert only the viewer's toggle against the state the cache
				// holds now, so a reaction that arrived while this request was
				// in flight is not thrown away.
				const current =
					readReactions(queryClient, orgSlug, projectId, milestoneId, {
						commentId: input.commentId,
						rootCommentId: input.rootCommentId,
					}) ?? context.previous;

				applyCaches(queryClient, orgSlug, projectId, {
					milestoneId,
					commentId: input.commentId,
					rootCommentId: input.rootCommentId,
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
			applyCaches(queryClient, orgSlug, projectId, {
				milestoneId,
				commentId: input.commentId,
				rootCommentId: input.rootCommentId,
				reactions: data.reactions,
			});
		},
	});
}

/** Apply a realtime comment reaction to the caches. */
export function applyCommentReactionEvent(
	queryClient: QueryClient,
	orgSlug: string,
	projectId: string,
	viewerId: string,
	payload: CommentReactionPayload,
): void {
	applyCaches(queryClient, orgSlug, projectId, {
		milestoneId: payload.milestoneId,
		commentId: payload.commentId,
		rootCommentId: payload.rootCommentId,
		// The payload is shared by every viewer, so the actor's own pressed
		// state is not ours. Derive it from the complete reactor id list.
		reactions: withViewerReactionState(payload.reactions, viewerId),
	});
}
