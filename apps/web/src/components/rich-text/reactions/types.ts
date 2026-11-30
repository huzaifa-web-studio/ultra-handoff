/**
 * Reaction shapes shared by messages and comments.
 *
 * The API returns the same aggregated chip data on both surfaces, so the UI
 * components here take these structural types and never need to know which
 * feature owns the row.
 *
 * Used by: `reaction-chips.tsx`, `reaction-quick-bar.tsx` and the two feature
 * reaction wrappers.
 */

/** One person who reacted. */
export type ReactionUser = {
	id: string;
	name: string;
	image: string | null;
};

/** One emoji reaction summary. */
export type ReactionSummary = {
	emoji: string;
	count: number;
	reactedByMe: boolean;
	users: ReactionUser[];
};

/** The viewer, as the optimistic chip needs them. */
export type ReactionViewer = ReactionUser;
