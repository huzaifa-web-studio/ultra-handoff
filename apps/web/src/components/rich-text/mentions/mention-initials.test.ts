/**
 * Mention initials tests.
 *
 * The interesting inputs are the ones a name can actually take: a trailing id,
 * a single word, a numeric-only name, an emoji, a CJK name and punctuation.
 */

import { describe, expect, it } from "bun:test";

import { mentionInitials } from "./mention-initials";

describe("mentionInitials", () => {
	it("uses the first and last word", () => {
		expect(mentionInitials("Room QA Project 1795772794")).toBe("RP");
		expect(mentionInitials("Room QA client")).toBe("RC");
	});

	it("uses two letters for one word", () => {
		expect(mentionInitials("Launch")).toBe("LA");
		expect(mentionInitials("x")).toBe("X");
	});

	it("falls back to a hash for a numeric-only name", () => {
		expect(mentionInitials("123")).toBe("#");
		expect(mentionInitials("123 456")).toBe("#");
	});

	it("falls back to a hash for an empty name", () => {
		expect(mentionInitials("")).toBe("#");
		expect(mentionInitials("   ")).toBe("#");
	});

	it("skips an emoji instead of splitting a surrogate pair", () => {
		expect(mentionInitials("👨‍👩‍👧 Family")).toBe("FA");
		expect(mentionInitials("QA 👨‍👩‍👧 Family")).toBe("QF");
	});

	it("falls back to a hash when a name has no letters", () => {
		expect(mentionInitials("👨‍👩‍👧")).toBe("#");
		expect(mentionInitials("🎉")).toBe("#");
	});

	it("keeps CJK and accented letters", () => {
		expect(mentionInitials("张 伟")).toBe("张伟");
		expect(mentionInitials("Équipe de lancement")).toBe("ÉL");
	});

	it("ignores punctuation and numeric words", () => {
		expect(mentionInitials("A/B")).toBe("AB");
		expect(mentionInitials("Family 1795772794")).toBe("FA");
		expect(mentionInitials("QA 2")).toBe("QA");
	});

	it("trims the name before splitting", () => {
		expect(mentionInitials("  Launch  ")).toBe("LA");
	});
});
