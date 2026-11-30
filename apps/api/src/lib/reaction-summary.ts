/**
 * Reaction wire shapes shared by every surface.
 *
 * Why a shared module: a message and a comment now carry the same chip data, so
 * the conversation and comment services must not grow two shapes that drift.
 *
 * Used by: `services/conversation/types.ts`, `services/comment/types.ts` and the
 * web app through the API type export.
 */

/** One person who reacted, as the chip hover card names them. */
export type ReactionUser = {
	id: string;
	name: string;
	image: string | null;
};

/**
 * One emoji reaction summary.
 *
 * The count is the full number of people, while `users` is capped by the
 * service for the hover card. A caller can therefore show "and N others"
 * without pretending the named list is complete.
 */
export type ReactionSummary = {
	emoji: string;
	count: number;
	/**
	 * True when the viewer is one of the people who reacted.
	 *
	 * Correct only for the request that produced the list (the actor's own
	 * write). A realtime broadcast is viewer neutral: the client recomputes
	 * this field from `reactorIds` for its own viewer.
	 */
	reactedByMe: boolean;
	/** Every person who reacted, so a client can derive its own state. */
	reactorIds: string[];
	/** The first few reactor names, for the hover card. */
	users: ReactionUser[];
};

/**
 * Strip the actor specific pressed state before a broadcast.
 *
 * Why: a reaction list computed for one writer would otherwise tell every
 * reader that somebody else's chips are theirs. `reactorIds` is enough for a
 * client to derive the right state for its viewer.
 */
export function toViewerNeutralReactions(
	reactions: ReactionSummary[],
): ReactionSummary[] {
	let changed = false;

	const next = reactions.map((reaction) => {
		if (!reaction.reactedByMe) return reaction;

		changed = true;

		return { ...reaction, reactedByMe: false };
	});

	return changed ? next : reactions;
}
