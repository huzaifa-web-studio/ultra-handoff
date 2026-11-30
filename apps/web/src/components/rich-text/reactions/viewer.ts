/**
 * Viewer neutral reaction reconciliation.
 *
 * Why this exists: a realtime reaction payload is the same for every socket
 * subscriber. Its `reactedByMe` flag is therefore only correct for whoever
 * produced the event, not for the person reading it. The payload carries the
 * complete `reactorIds` list, so each client recomputes its own pressed state
 * from the signed in viewer id.
 *
 * Used by: the message and comment realtime cache patches, and the update
 * payloads that also carry a reaction list.
 */

import type { ReactionSummary } from "./types";

/**
 * Recompute `reactedByMe` for one viewer.
 *
 * Returns the original list when nothing changed, so a stream frame cannot
 * force a re-render for a viewer whose state was already correct.
 */
export function withViewerReactionState(
	reactions: ReactionSummary[],
	viewerId: string,
): ReactionSummary[] {
	let changed = false;

	const next = reactions.map((reaction) => {
		const reactedByMe = (reaction.reactorIds ?? []).includes(viewerId);

		if (reaction.reactedByMe === reactedByMe) return reaction;

		changed = true;

		return { ...reaction, reactedByMe };
	});

	return changed ? next : reactions;
}
