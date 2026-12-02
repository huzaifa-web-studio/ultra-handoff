/**
 * Avatar identity validation tests.
 *
 * Why these tests: the icon allowlist and the colour shape are the boundary
 * between a stored value and an inline style or a rendered component. A gap
 * here either hides an avatar or lets an arbitrary value reach the browser.
 *
 * Used by: `bun test`.
 */

import { describe, expect, it } from "bun:test";

import {
	AVATAR_ICON_KEYS,
	isAvatarIconKey,
	normalizeAvatarColor,
	normalizeAvatarEmoji,
	normalizeAvatarIcon,
	normalizeAvatarKind,
	readAvatarKind,
} from "./identity";

describe("avatar kind", () => {
	it("accepts the three supported kinds", () => {
		expect(normalizeAvatarKind("image")).toBe("image");
		expect(normalizeAvatarKind("icon")).toBe("icon");
		expect(normalizeAvatarKind("emoji")).toBe("emoji");
	});

	it("rejects an unknown kind", () => {
		expect(() => normalizeAvatarKind("gif")).toThrow();
		expect(() => normalizeAvatarKind(null)).toThrow();
	});

	it("reads a stored kind defensively", () => {
		expect(readAvatarKind("emoji")).toBe("emoji");
		expect(readAvatarKind("gif")).toBe("image");
		expect(readAvatarKind(undefined)).toBe("image");
	});
});

describe("avatar icon", () => {
	it("has no duplicate keys", () => {
		expect(new Set(AVATAR_ICON_KEYS).size).toBe(AVATAR_ICON_KEYS.length);
	});

	it("accepts a curated key", () => {
		expect(normalizeAvatarIcon("rocket")).toBe("rocket");
		expect(isAvatarIconKey("palette")).toBe(true);
	});

	it("treats blank as no icon", () => {
		expect(normalizeAvatarIcon(null)).toBeNull();
		expect(normalizeAvatarIcon(undefined)).toBeNull();
		expect(normalizeAvatarIcon("   ")).toBeNull();
	});

	it("rejects a key the browser cannot render", () => {
		expect(() => normalizeAvatarIcon("skull-and-crossbones")).toThrow();
		expect(isAvatarIconKey("rocket; color: red")).toBe(false);
	});
});

describe("avatar emoji", () => {
	it("accepts one pictograph", () => {
		expect(normalizeAvatarEmoji("🚀")).toBe("🚀");
		// A family sequence is one grapheme, so it is one choice.
		expect(normalizeAvatarEmoji("👨‍👩‍👧")).toBe("👨‍👩‍👧");
	});

	it("rejects text and multiple emoji", () => {
		expect(() => normalizeAvatarEmoji("ab")).toThrow();
		expect(() => normalizeAvatarEmoji("🚀🚀")).toThrow();
		expect(() => normalizeAvatarEmoji("1")).toThrow();
	});

	it("treats blank as no emoji", () => {
		expect(normalizeAvatarEmoji("")).toBeNull();
		expect(normalizeAvatarEmoji(null)).toBeNull();
	});
});

describe("avatar colour", () => {
	it("normalises a six digit hex value", () => {
		expect(normalizeAvatarColor("#D8B65C")).toBe("#d8b65c");
		expect(normalizeAvatarColor(" #19382D ")).toBe("#19382d");
	});

	it("treats blank as the themed surface", () => {
		expect(normalizeAvatarColor("")).toBeNull();
		expect(normalizeAvatarColor(null)).toBeNull();
	});

	it("rejects anything that is not #rrggbb", () => {
		expect(() => normalizeAvatarColor("#fff")).toThrow();
		expect(() => normalizeAvatarColor("red")).toThrow();
		expect(() => normalizeAvatarColor("rgb(0,0,0)")).toThrow();
		expect(() => normalizeAvatarColor("#gggggg")).toThrow();
	});
});
