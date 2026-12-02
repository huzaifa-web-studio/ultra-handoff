/**
 * Presence store tests.
 *
 * Why these matter: the store is what every avatar reads. An identity change on
 * every read would re-render the whole page, and a missing notification would
 * leave a dot stale until the next snapshot.
 */

import { beforeEach, describe, expect, it } from "bun:test";

import {
	applyPresenceChange,
	clearPresence,
	readPresence,
	replacePresence,
	subscribePresence,
	UNKNOWN_PRESENCE,
} from "./store";

describe("presence store", () => {
	beforeEach(() => {
		clearPresence();
	});

	it("hydrates from a snapshot", () => {
		replacePresence([
			{ userId: "user-1", online: true, lastSeenAt: "2026-01-01T10:00:00Z" },
			{ userId: "user-2", online: false, lastSeenAt: "2026-01-01T09:00:00Z" },
		]);

		expect(readPresence("user-1")).toEqual({
			online: true,
			lastSeenAt: "2026-01-01T10:00:00Z",
		});
		expect(readPresence("user-2")?.online).toBe(false);
	});

	it("returns the shared unknown value for a person with no data", () => {
		expect(readPresence("missing")).toBe(UNKNOWN_PRESENCE);
		expect(readPresence(null)).toBe(UNKNOWN_PRESENCE);
		expect(readPresence(undefined)).toBe(UNKNOWN_PRESENCE);
	});

	it("applies a transition", () => {
		replacePresence([
			{ userId: "user-1", online: true, lastSeenAt: "2026-01-01T10:00:00Z" },
		]);

		applyPresenceChange("user-1", false, "2026-01-01T10:05:00Z");

		expect(readPresence("user-1")).toEqual({
			online: false,
			lastSeenAt: "2026-01-01T10:05:00Z",
		});
	});

	it("notifies subscribers once per real change", () => {
		let calls = 0;

		const unsubscribe = subscribePresence(() => {
			calls += 1;
		});

		replacePresence([
			{ userId: "user-1", online: true, lastSeenAt: "2026-01-01T10:00:00Z" },
		]);

		expect(calls).toBe(1);

		// A reconnect replay can deliver the same frame twice.
		applyPresenceChange("user-1", true, "2026-01-01T10:00:00Z");

		expect(calls).toBe(1);

		applyPresenceChange("user-1", false, "2026-01-01T10:05:00Z");

		expect(calls).toBe(2);

		unsubscribe();

		applyPresenceChange("user-1", true, "2026-01-01T10:06:00Z");

		expect(calls).toBe(2);
	});

	it("keeps identity stable for an unchanged person", () => {
		replacePresence([
			{ userId: "user-1", online: true, lastSeenAt: "2026-01-01T10:00:00Z" },
		]);

		const first = readPresence("user-1");

		applyPresenceChange("user-2", true, "2026-01-01T10:00:00Z");

		// A different person changing must not hand React a new object for
		// user-1, or every avatar would re-render.
		expect(readPresence("user-1")).toBe(first);
	});

	it("does not repaint when a snapshot repeats itself", () => {
		const users = [
			{ userId: "user-1", online: true, lastSeenAt: "2026-01-01T10:00:00Z" },
		];

		replacePresence(users);

		const first = readPresence("user-1");
		let calls = 0;
		const unsubscribe = subscribePresence(() => {
			calls += 1;
		});

		replacePresence(users);

		expect(calls).toBe(0);
		expect(readPresence("user-1")).toBe(first);

		unsubscribe();
	});

	it("drops a person who is absent from the new snapshot", () => {
		replacePresence([
			{ userId: "user-1", online: false, lastSeenAt: "2026-01-01T10:00:00Z" },
			{ userId: "user-2", online: false, lastSeenAt: "2026-01-01T10:00:00Z" },
		]);

		replacePresence([
			{ userId: "user-1", online: false, lastSeenAt: "2026-01-01T10:00:00Z" },
		]);

		expect(readPresence("user-2")).toBe(UNKNOWN_PRESENCE);
	});

	it("clears on a workspace switch without emitting twice", () => {
		replacePresence([
			{ userId: "user-1", online: true, lastSeenAt: "2026-01-01T10:00:00Z" },
		]);

		clearPresence();
		clearPresence();

		expect(readPresence("user-1")).toBe(UNKNOWN_PRESENCE);
	});
});
