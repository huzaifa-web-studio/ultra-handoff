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
	/** True when the viewer is one of the people who reacted. */
	reactedByMe: boolean;
	/** The first few reactor names, for the hover card. */
	users: ReactionUser[];
};
