/**
 * Cache patches for reactions.
 *
 * Why dedicated reducers: a reaction appears in the main timeline, in a thread
 * panel as the root and as a reply, and in the dedicated thread route. All four
 * copies have to agree. The reducers return the original page when nothing
 * changed, so a reaction event cannot re-render a page that does not contain
 * the message.
 *
 * Used by: `use-toggle-reaction.ts`, `realtime.ts` and the tests.
 */

import type { QueryClient } from "@tanstack/react-query";
import type { MessagePages, ThreadPages } from "../cache";
import { conversationMessagesKey, conversationThreadKey } from "../keys";
import type { MessageReaction } from "../reaction-api";

/** Patch one row, reusing it when its reactions are already correct. */
function patchRow<T extends { id: string; reactions: MessageReaction[] }>(
	row: T,
	messageId: string,
	reactions: MessageReaction[],
): T {
	if (row.id !== messageId) return row;
	if (row.reactions === reactions) return row;

	return { ...row, reactions };
}

/** Patch the root timeline. */
export function patchTimelineReactions(
	pages: MessagePages | undefined,
	messageId: string,
	reactions: MessageReaction[],
): MessagePages | undefined {
	if (!pages) return pages;

	let changed = false;
	const nextPages = pages.pages.map((page) => {
		let pageChanged = false;
		const messages = page.messages.map((message) => {
			const next = patchRow(message, messageId, reactions);

			if (next !== message) pageChanged = true;

			return next;
		});

		if (!pageChanged) return page;

		changed = true;

		return { ...page, messages };
	});

	return changed ? { ...pages, pages: nextPages } : pages;
}

/** Patch a thread root and its replies. */
export function patchThreadReactions(
	pages: ThreadPages | undefined,
	messageId: string,
	reactions: MessageReaction[],
): ThreadPages | undefined {
	if (!pages) return pages;

	let changed = false;
	const nextPages = pages.pages.map((page) => {
		let pageChanged = false;
		const root = patchRow(page.root, messageId, reactions);

		if (root !== page.root) pageChanged = true;

		const replies = page.replies.map((reply) => {
			const next = patchRow(reply, messageId, reactions);

			if (next !== reply) pageChanged = true;

			return next;
		});

		if (!pageChanged) return page;

		changed = true;

		return { ...page, root, replies };
	});

	return changed ? { ...pages, pages: nextPages } : pages;
}

/**
 * Read the current reaction list for one message from whatever cache holds it.
 *
 * Why: two fast presses on different chips must not use the same stale prop as
 * their rollback snapshot. Reading the cache at press time gives the second
 * press the state the first press already wrote. The component prop remains the
 * fallback for a message that is not in a loaded page yet.
 */
export function readMessageReactions(
	queryClient: QueryClient,
	input: {
		orgSlug: string;
		conversationId: string;
		messageId: string;
		rootMessageId: string | null;
	},
): MessageReaction[] | null {
	const { orgSlug, conversationId, messageId, rootMessageId } = input;
	const timeline = queryClient.getQueryData<MessagePages>(
		conversationMessagesKey(orgSlug, conversationId),
	);

	for (const page of timeline?.pages ?? []) {
		const message = page.messages.find((row) => row.id === messageId);

		if (message) return message.reactions;
	}

	const thread = queryClient.getQueryData<ThreadPages>(
		conversationThreadKey(orgSlug, conversationId, rootMessageId ?? messageId),
	);

	for (const page of thread?.pages ?? []) {
		if (page.root.id === messageId) return page.root.reactions;

		const reply = page.replies.find((row) => row.id === messageId);

		if (reply) return reply.reactions;
	}

	return null;
}

/**
 * Apply one message's reaction list everywhere it is loaded.
 *
 * A root lives in the timeline and in its own thread cache. A reply lives in
 * its root's thread cache. `rootMessageId` is the message's parent id for a
 * reply and null for a root, which is exactly what the server sends.
 */
export function applyReactionToCaches(
	queryClient: QueryClient,
	input: {
		orgSlug: string;
		conversationId: string;
		messageId: string;
		rootMessageId: string | null;
		reactions: MessageReaction[];
	},
): void {
	const { orgSlug, conversationId, messageId, rootMessageId, reactions } =
		input;

	queryClient.setQueryData<MessagePages>(
		conversationMessagesKey(orgSlug, conversationId),
		(current) => patchTimelineReactions(current, messageId, reactions),
	);

	queryClient.setQueryData<ThreadPages>(
		conversationThreadKey(orgSlug, conversationId, rootMessageId ?? messageId),
		(current) => patchThreadReactions(current, messageId, reactions),
	);
}
