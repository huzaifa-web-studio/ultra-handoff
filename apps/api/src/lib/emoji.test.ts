/**
 * Reaction emoji validation tests.
 *
 * The rule is one grapheme that actually renders as a picture. These cases pin
 * the difference between a real sequence and text that merely contains an
 * emoji-like code point.
 */

import { describe, expect, it } from "bun:test";

import { isReactionEmoji, REACTION_EMOJI_MAX_LENGTH } from "./emoji";

describe("isReactionEmoji", () => {
	it("accepts single emoji", () => {
		expect(isReactionEmoji("👍")).toBe(true);
		expect(isReactionEmoji("❤️")).toBe(true);
	});

	it("accepts skin tone variants", () => {
		expect(isReactionEmoji("👍🏽")).toBe(true);
	});

	it("accepts a joined family sequence", () => {
		expect(isReactionEmoji("👨‍👩‍👧‍👦")).toBe(true);
	});

	it("accepts a flag", () => {
		expect(isReactionEmoji("🇵🇰")).toBe(true);
	});

	it("accepts a keycap sequence", () => {
		expect(isReactionEmoji("1️⃣")).toBe(true);
	});

	it("rejects plain text", () => {
		expect(isReactionEmoji("hello")).toBe(false);
		expect(isReactionEmoji("1")).toBe(false);
		expect(isReactionEmoji("#")).toBe(false);
	});

	it("rejects two emoji in one reaction", () => {
		expect(isReactionEmoji("👍👍")).toBe(false);
		expect(isReactionEmoji("👍 ❤️")).toBe(false);
	});

	it("rejects a leading, trailing or doubled zero width joiner", () => {
		// These render like the bare emoji but are a different stored string,
		// which would allow duplicate looking chips and bypass the cap.
		expect(isReactionEmoji("\u200d👍")).toBe(false);
		expect(isReactionEmoji("👍\u200d")).toBe(false);
		expect(isReactionEmoji("👍\u200d\u200d❤️")).toBe(false);
	});

	it("rejects empty and oversized values", () => {
		expect(isReactionEmoji("")).toBe(false);
		expect(isReactionEmoji("👍".repeat(REACTION_EMOJI_MAX_LENGTH))).toBe(false);
	});

	it("rejects non strings", () => {
		expect(isReactionEmoji(null)).toBe(false);
		expect(isReactionEmoji(42)).toBe(false);
		expect(isReactionEmoji({ emoji: "👍" })).toBe(false);
	});
});
