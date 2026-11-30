/**
 * Realtime reaction events.
 *
 * Why the event carries the whole list: two people can react at the same
 * moment. A delta applied in a different order would leave a different count
 * in each tab. The canonical list replaces the row, so every browser converges
 * on the same chips.
 *
 * Used by: `features/messages/realtime.ts`.
 */

import type { ConversationReactionPayload, RealtimeEnvelope } from "@org/api";
import type { QueryClient } from "@tanstack/react-query";
import { withViewerReactionState } from "#/components/rich-text/reactions/viewer";
import { applyReactionToCaches } from "./cache";

/** Validate one reaction frame before it touches a cache. */
export function readReactionEvent(
	event: RealtimeEnvelope,
): ConversationReactionPayload | null {
	if (event.type !== "conversation.message.reaction") return null;

	const data = event.data;

	if (!data || typeof data !== "object" || Array.isArray(data)) return null;

	const record = data as Record<string, unknown>;

	if (typeof record.conversationId !== "string") return null;
	if (typeof record.messageId !== "string") return null;
	if (typeof record.userId !== "string") return null;
	if (typeof record.added !== "boolean") return null;
	if (!Array.isArray(record.reactions)) return null;

	if (
		record.rootMessageId !== null &&
		typeof record.rootMessageId !== "string"
	) {
		return null;
	}

	return data as ConversationReactionPayload;
}

/** Apply a validated reaction frame to the message caches. */
export function applyReactionEvent(
	queryClient: QueryClient,
	orgSlug: string,
	viewerId: string,
	payload: ConversationReactionPayload,
): void {
	applyReactionToCaches(queryClient, {
		orgSlug,
		conversationId: payload.conversationId,
		messageId: payload.messageId,
		rootMessageId: payload.rootMessageId,
		// The server list is viewer neutral apart from `reactedByMe`, which
		// belongs to the actor. Recompute it for this viewer.
		reactions: withViewerReactionState(payload.reactions, viewerId),
	});
}
