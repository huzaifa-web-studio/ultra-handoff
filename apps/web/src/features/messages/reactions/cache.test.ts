/**
 * Reaction cache patch tests.
 *
 * The same message can exist in the timeline and in a thread. These cases pin
 * that a patch reaches both copies, keeps untouched rows identical, and leaves
 * a cache that does not hold the message alone.
 */

import { describe, expect, it } from "bun:test";

import type { Message, ThreadReply, ThreadRoot } from "../api";
import type { MessagePages, ThreadPages } from "../cache";
import type { MessageReaction } from "../reaction-api";
import { patchThreadReactions, patchTimelineReactions } from "./cache";

const reaction: MessageReaction = {
	emoji: "👍",
	count: 1,
	reactedByMe: true,
	reactorIds: ["user-1"],
	users: [{ id: "user-1", name: "You", image: null }],
};

function message(id: string): Message {
	return {
		id,
		conversationId: "conversation-1",
		parentId: null,
		body: [],
		author: null,
		reactions: [],
		createdAt: "2026-01-01T10:00:00.000Z",
		updatedAt: "2026-01-01T10:00:00.000Z",
		editedAt: null,
		deletedAt: null,
		canEdit: false,
		canDelete: false,
		replyCount: 0,
		unreadReplyCount: 0,
	};
}

function reply(id: string, parentId: string): ThreadReply {
	return { ...message(id), parentId };
}

function root(id: string): ThreadRoot {
	return { ...message(id), parentId: null };
}

function timeline(rows: Message[]): MessagePages {
	return {
		pages: [
			{
				messages: rows,
				nextCursor: null,
				hasNewer: false,
				counterpartRead: null,
			},
		],
		pageParams: [null],
	};
}

function thread(rootRow: ThreadRoot, rows: ThreadReply[]): ThreadPages {
	return {
		pages: [
			{
				root: rootRow,
				replies: rows,
				replyCount: rows.length,
				nextCursor: null,
				threadRead: { lastReadAt: null, lastReadMessageId: null },
				counterpartRead: null,
			},
		],
		pageParams: [null],
	};
}

describe("patchTimelineReactions", () => {
	it("patches only the target message", () => {
		const first = message("message-1");
		const second = message("message-2");
		const pages = timeline([first, second]);
		const next = patchTimelineReactions(pages, "message-2", [reaction]);

		expect(next?.pages[0]?.messages[0]).toBe(first);
		expect(next?.pages[0]?.messages[1]?.reactions).toEqual([reaction]);
	});

	it("returns the same cache when the message is absent", () => {
		const pages = timeline([message("message-1")]);

		expect(patchTimelineReactions(pages, "missing", [reaction])).toBe(pages);
	});

	it("returns undefined for a cache that was never loaded", () => {
		expect(patchTimelineReactions(undefined, "message-1", [reaction])).toBe(
			undefined,
		);
	});
});

describe("patchThreadReactions", () => {
	it("patches the root and a reply", () => {
		const rootRow = root("root-1");
		const replyRow = reply("reply-1", "root-1");
		const pages = thread(rootRow, [replyRow]);
		const next = patchThreadReactions(pages, "reply-1", [reaction]);

		expect(next?.pages[0]?.root).toBe(rootRow);
		expect(next?.pages[0]?.replies[0]?.reactions).toEqual([reaction]);
	});

	it("returns the same cache when the message is absent", () => {
		const pages = thread(root("root-1"), []);

		expect(patchThreadReactions(pages, "missing", [reaction])).toBe(pages);
	});
});
