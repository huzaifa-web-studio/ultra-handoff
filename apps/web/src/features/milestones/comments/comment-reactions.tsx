"use client";

/**
 * Comment reaction wrappers.
 *
 * The chips, hover card, quick bar and picker are shared with messages. These
 * wrappers own only the comment mutation, so a comment and a message always
 * look and behave the same.
 *
 * Used by: `comment-item.tsx`.
 */

import { ReactionChips } from "#/components/rich-text/reactions/reaction-chips";
import { ReactionQuickBar as SharedQuickBar } from "#/components/rich-text/reactions/reaction-quick-bar";
import type {
	ReactionSummary,
	ReactionViewer,
} from "#/components/rich-text/reactions/types";

import { useToggleCommentReaction } from "./reactions";

type CommentReactionProps = {
	orgSlug: string;
	projectId: string;
	milestoneId: string;
	commentId: string;
	/** The thread root for a reply, null for a root. */
	rootCommentId: string | null;
	reactions: ReactionSummary[];
	viewer: ReactionViewer;
	readOnly: boolean;
};

/** The chip row under one comment. */
export function CommentReactions({
	orgSlug,
	projectId,
	milestoneId,
	commentId,
	rootCommentId,
	reactions,
	viewer,
	readOnly,
}: CommentReactionProps) {
	const toggle = useToggleCommentReaction(
		orgSlug,
		projectId,
		milestoneId,
		viewer,
	);

	function mutate(emoji: string, wasActive: boolean) {
		toggle.mutate({
			commentId,
			rootCommentId,
			emoji,
			wasActive,
			previous: reactions,
		});
	}

	return (
		<ReactionChips
			orgSlug={orgSlug}
			reactions={reactions}
			viewer={viewer}
			readOnly={readOnly}
			disabledEmoji={toggle.isPending ? toggle.variables?.emoji : null}
			onToggle={mutate}
			onAdd={(emoji) => {
				const existing = reactions.find((reaction) => reaction.emoji === emoji);

				mutate(emoji, existing?.reactedByMe ?? false);
			}}
		/>
	);
}

/** The quick reaction bar in the comment action row. */
export function CommentReactionQuickBar({
	orgSlug,
	projectId,
	milestoneId,
	commentId,
	rootCommentId,
	reactions,
	viewer,
}: Omit<CommentReactionProps, "readOnly">) {
	const toggle = useToggleCommentReaction(
		orgSlug,
		projectId,
		milestoneId,
		viewer,
	);

	function react(emoji: string) {
		const existing = reactions.find((reaction) => reaction.emoji === emoji);

		toggle.mutate({
			commentId,
			rootCommentId,
			emoji,
			wasActive: existing?.reactedByMe ?? false,
			previous: reactions,
		});
	}

	return (
		<SharedQuickBar
			orgSlug={orgSlug}
			reactions={reactions}
			onReact={react}
			disabled={toggle.isPending}
		/>
	);
}
