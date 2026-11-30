"use client";

/**
 * Message reaction wrapper.
 *
 * The chips, hover card, overflow and picker live in the shared reaction UI.
 * This file owns only the message mutation, so the same presentation can be
 * reused by milestone comments without duplicating it.
 *
 * Used by: `message-item.tsx`.
 */

import { ReactionChips } from "#/components/rich-text/reactions/reaction-chips";
import type {
	ReactionSummary,
	ReactionViewer,
} from "#/components/rich-text/reactions/types";
import { useToggleReaction } from "./hooks";

export function MessageReactions({
	orgSlug,
	conversationId,
	messageId,
	rootMessageId,
	reactions,
	viewer,
	readOnly,
}: {
	orgSlug: string;
	conversationId: string;
	messageId: string;
	/** The thread root for a reply, null for a root. */
	rootMessageId: string | null;
	reactions: ReactionSummary[];
	viewer: ReactionViewer;
	readOnly: boolean;
}) {
	const toggle = useToggleReaction(orgSlug, conversationId, viewer);

	function mutate(emoji: string, wasActive: boolean) {
		toggle.mutate({
			messageId,
			rootMessageId,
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
