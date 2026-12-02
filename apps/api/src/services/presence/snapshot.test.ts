/**
 * Presence snapshot merge tests.
 *
 * Why these matter: the merge is the one place that decides whether a person is
 * online, offline, or online but not yet persisted. A wrong union either hides
 * a fresh connection or leaves a departed one on screen.
 */

import { describe, expect, it } from "bun:test";

import { mergePresence } from "./snapshot";

describe("mergePresence", () => {
	it("marks a stored row offline when it has no fresh heartbeat", () => {
		const rows = [{ userId: "user-1", lastSeenAt: "2026-01-01T10:00:00.000Z" }];

		expect(mergePresence(rows, new Map())).toEqual([
			{
				userId: "user-1",
				online: false,
				lastSeenAt: "2026-01-01T10:00:00.000Z",
			},
		]);
	});

	it("marks a stored row online when it has a fresh heartbeat", () => {
		const rows = [{ userId: "user-1", lastSeenAt: "2026-01-01T10:00:00.000Z" }];
		const online = new Map([
			["user-1", Date.parse("2026-01-02T09:00:00.000Z")],
		]);

		const [entry] = mergePresence(rows, online);

		expect(entry?.online).toBe(true);
		// The stored last seen is the honest answer; the heartbeat is not a date.
		expect(entry?.lastSeenAt).toBe("2026-01-01T10:00:00.000Z");
	});

	it("includes a heartbeat that has no stored row yet", () => {
		const at = Date.parse("2026-01-02T09:00:00.000Z");

		expect(mergePresence([], new Map([["user-2", at]]))).toEqual([
			{
				userId: "user-2",
				online: true,
				lastSeenAt: "2026-01-02T09:00:00.000Z",
			},
		]);
	});

	it("never emits one person twice", () => {
		const rows = [
			{ userId: "user-1", lastSeenAt: "2026-01-01T10:00:00.000Z" },
			{ userId: "user-2", lastSeenAt: "2026-01-01T11:00:00.000Z" },
		];
		const online = new Map([
			["user-1", Date.parse("2026-01-02T09:00:00.000Z")],
		]);

		const users = mergePresence(rows, online);

		expect(users).toHaveLength(2);
		expect(new Set(users.map((user) => user.userId)).size).toBe(2);
	});
});
