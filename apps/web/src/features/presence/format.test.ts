/**
 * Presence wording tests.
 *
 * Why these matter: the same sentence appears on four surfaces. The test pins
 * the online and offline words, and that a stored date always produces a
 * relative line plus an absolute title, never a bare "active".
 */

import { describe, expect, it } from "bun:test";

import { presenceLabel, presenceTitle } from "./format";

describe("presence wording", () => {
	it("says Online for a live heartbeat", () => {
		expect(presenceLabel({ online: true, lastSeenAt: null })).toBe("Online");
		expect(presenceTitle({ online: true, lastSeenAt: null })).toBe(
			"Online now",
		);
	});

	it("says Offline when nothing has ever been recorded", () => {
		expect(presenceLabel({ online: false, lastSeenAt: null })).toBe("Offline");
		expect(presenceTitle({ online: false, lastSeenAt: null })).toBe(
			"Not active yet",
		);
	});

	it("reads as Active plus elapsed time", () => {
		const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
		const label = presenceLabel({
			online: false,
			lastSeenAt: fiveMinutesAgo,
		});

		expect(label.startsWith("Active ")).toBe(true);
		expect(label).toContain("minute");
	});

	it("keeps the absolute date on the title", () => {
		const lastSeenAt = "2026-11-03T14:32:00.000Z";
		const title = presenceTitle({ online: false, lastSeenAt });

		expect(title.startsWith("Last active ")).toBe(true);
		// Day month year, never month day year (rule 24).
		expect(title).toContain("Nov");
		expect(title).not.toContain("11/");
	});
});
