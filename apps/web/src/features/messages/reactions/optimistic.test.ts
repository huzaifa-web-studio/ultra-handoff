/**
 * Optimistic reaction reducer tests.
 *
 * A chip must answer the press immediately and must never produce a negative
 * count or a duplicate viewer. These cases pin both.
 */

import { describe, expect, it } from "bun:test";

import type { MessageReaction } from "../reaction-api";
import { toggleReactionLocal } from "./optimistic";

const viewer = { id: "user-1", name: "You", image: null };

function reaction(overrides: Partial<MessageReaction> = {}): MessageReaction {
	return {
		emoji: "👍",
		count: 2,
		reactedByMe: false,
		reactorIds: ["user-2", "user-3"],
		users: [
			{ id: "user-2", name: "Ayesha", image: null },
			{ id: "user-3", name: "Bilal", image: null },
		],
		...overrides,
	};
}

describe("toggleReactionLocal", () => {
	it("adds a new emoji", () => {
		const next = toggleReactionLocal([], "🎉", viewer, false);

		expect(next).toHaveLength(1);
		expect(next[0]).toEqual({
			emoji: "🎉",
			count: 1,
			reactedByMe: true,
			reactorIds: [viewer.id],
			users: [viewer],
		});
	});

	it("adds the viewer to an existing emoji", () => {
		const next = toggleReactionLocal([reaction()], "👍", viewer, false);

		expect(next[0]?.count).toBe(3);
		expect(next[0]?.reactedByMe).toBe(true);
		expect(next[0]?.users.at(-1)).toEqual(viewer);
	});

	it("does not add the viewer twice", () => {
		const current = reaction({ reactedByMe: true, count: 1, users: [viewer] });
		const next = toggleReactionLocal([current], "👍", viewer, false);

		expect(next[0]?.count).toBe(1);
		expect(next[0]?.users).toHaveLength(1);
	});

	it("removes the viewer from an emoji", () => {
		const current = reaction({
			reactedByMe: true,
			count: 2,
			users: [viewer, { id: "user-2", name: "Ayesha", image: null }],
		});
		const next = toggleReactionLocal([current], "👍", viewer, true);

		expect(next[0]?.count).toBe(1);
		expect(next[0]?.reactedByMe).toBe(false);
		expect(next[0]?.users.map((user) => user.id)).toEqual(["user-2"]);
	});

	it("drops an emoji whose last reactor leaves", () => {
		const current = reaction({
			reactedByMe: true,
			count: 1,
			users: [viewer],
		});
		const next = toggleReactionLocal([current], "👍", viewer, true);

		expect(next).toHaveLength(0);
	});

	it("never removes below zero", () => {
		const current = reaction({ reactedByMe: true, count: 0, users: [] });
		const next = toggleReactionLocal([current], "👍", viewer, true);

		expect(next).toHaveLength(0);
	});
});
