"use client";

/**
 * Message quick reaction wrapper.
 *
 * The five buttons and the overflow picker are shared with comments. This file
 * only owns the message mutation.
 *
 * Used by: `message-item.tsx`.
 */

import { ReactionQuickBar as SharedQuickBar } from "#/components/rich-text/reactions/reaction-quick-bar";
import type {
	ReactionSummary,
	ReactionViewer,
} from "#/components/rich-text/reactions/types";
import { useToggleReaction } from "./hooks";

export function ReactionQuickBar({
	orgSlug,
	conversationId,
	messageId,
	rootMessageId,
	reactions,
	viewer,
}: {
	orgSlug: string;
	conversationId: string;
	messageId: string;
	/** The thread root for a reply, null for a root. */
	rootMessageId: string | null;
	reactions: ReactionSummary[];
	viewer: ReactionViewer;
}) {
	const toggle = useToggleReaction(orgSlug, conversationId, viewer);

	function react(emoji: string) {
		const existing = reactions.find((reaction) => reaction.emoji === emoji);

		toggle.mutate({
			messageId,
			rootMessageId,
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
