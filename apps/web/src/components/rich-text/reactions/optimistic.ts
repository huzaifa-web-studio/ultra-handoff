/**
 * Pure reaction reducer shared by messages and comments.
 *
 * Why pure: the optimistic chip, the mutation response and the realtime event
 * all produce the same list shape. Keeping the toggle here means the optimistic
 * result and the server result cannot drift, and the rule is testable without
 * React or a cache.
 *
 * Used by: the message and comment reaction hooks.
 */

import type { ReactionSummary, ReactionViewer } from "./types";

/**
 * Add or remove the viewer's reaction.
 *
 * `wasActive` is the state the chip was in when the person pressed it, not a
 * value read from the list, so a double press cannot compute the wrong
 * direction. Counts never go below zero, and an emoji whose last reactor leaves
 * disappears from the row.
 */
export function toggleReactionLocal(
	reactions: ReactionSummary[],
	emoji: string,
	viewer: ReactionViewer,
	wasActive: boolean,
): ReactionSummary[] {
	const existing = reactions.find((reaction) => reaction.emoji === emoji);

	if (wasActive) {
		if (!existing) return reactions;

		const nextCount = Math.max(0, existing.count - 1);

		if (nextCount === 0) {
			return reactions.filter((reaction) => reaction.emoji !== emoji);
		}

		return reactions.map((reaction) =>
			reaction.emoji === emoji
				? {
						...reaction,
						count: nextCount,
						reactedByMe: false,
						reactorIds: (reaction.reactorIds ?? []).filter(
							(id) => id !== viewer.id,
						),
						users: reaction.users.filter((user) => user.id !== viewer.id),
					}
				: reaction,
		);
	}

	if (existing) {
		if (existing.reactedByMe) return reactions;

		return reactions.map((reaction) =>
			reaction.emoji === emoji
				? {
						...reaction,
						count: reaction.count + 1,
						reactedByMe: true,
						reactorIds: [...(reaction.reactorIds ?? []), viewer.id],
						users: [...reaction.users, viewer].slice(0, 8),
					}
				: reaction,
		);
	}

	return [
		...reactions,
		{
			emoji,
			count: 1,
			reactedByMe: true,
			reactorIds: [viewer.id],
			users: [viewer],
		},
	];
}
