/**
 * Ink contrast regression tests.
 *
 * Why: the first implementation chose ink with a single luminance threshold,
 * which gave the sage swatch cream ink at 1.94:1. The avatar still looked
 * styled in a screenshot, so only a measured assertion catches this class of
 * bug. Every curated swatch is checked, plus the mid-light custom tones that
 * failed during QA.
 */

import { describe, expect, test } from "bun:test";
import { readableInk } from "./contrast";

/** Every ink `readableInk` may return, matching `global.css`. */
const INKS: Record<string, [number, number, number]> = {
	"var(--brand-graphite)": [41, 51, 47],
	"var(--brand-ivory)": [245, 242, 233],
	"var(--contrast-ink-dark)": [0, 0, 0],
	"var(--contrast-ink-light)": [255, 255, 255],
};

/** The curated swatches in `color-picker.tsx`. */
const BRAND_SWATCHES = [
	"#19382d",
	"#315345",
	"#d8b65c",
	"#a4b4a7",
	"#2f6b6b",
	"#386b85",
	"#2f7651",
	"#946a16",
	"#b84242",
	"#5f5470",
	"#29332f",
	"#f5f2e9",
] as const;

function linearChannel(value: number): number {
	const channel = value / 255;

	return channel <= 0.04045
		? channel / 12.92
		: ((channel + 0.055) / 1.055) ** 2.4;
}

function luminance([red, green, blue]: [number, number, number]): number {
	return (
		0.2126 * linearChannel(red) +
		0.7152 * linearChannel(green) +
		0.0722 * linearChannel(blue)
	);
}

function contrastRatio(
	first: [number, number, number],
	second: [number, number, number],
): number {
	const lighter = Math.max(luminance(first), luminance(second));
	const darker = Math.min(luminance(first), luminance(second));

	return (lighter + 0.05) / (darker + 0.05);
}

function readRgb(color: string): [number, number, number] {
	return [
		Number.parseInt(color.slice(1, 3), 16),
		Number.parseInt(color.slice(3, 5), 16),
		Number.parseInt(color.slice(5, 7), 16),
	];
}

describe("readableInk", () => {
	test.each(
		BRAND_SWATCHES,
	)("keeps %s at or above the 4.5:1 text minimum", (swatch) => {
		const ink = INKS[readableInk(swatch)];

		expect(ink).toBeDefined();
		expect(
			contrastRatio(readRgb(swatch), ink as [number, number, number]),
		).toBeGreaterThanOrEqual(4.5);
	});

	test("chooses graphite for the sage swatch", () => {
		expect(readableInk("#a4b4a7")).toBe("var(--brand-graphite)");
	});

	test.each([
		"#808080",
		"#7a7a7a",
		"#777777",
		"#a0a0a0",
		"#b0b0b0",
		"#b8b0a0",
	])("keeps mid-tone custom colour %s above 4.5:1", (color) => {
		const ink = INKS[readableInk(color)];

		expect(
			contrastRatio(readRgb(color), ink as [number, number, number]),
		).toBeGreaterThanOrEqual(4.5);
	});

	test("uses the fallback ink when both brand inks fail", () => {
		expect(readableInk("#808080")).toBe("var(--contrast-ink-dark)");
	});

	test("every greyscale step clears 4.5:1", () => {
		for (let channel = 0; channel <= 255; channel += 1) {
			const color = `#${channel.toString(16).padStart(2, "0").repeat(3)}`;
			const ink = INKS[readableInk(color)];

			expect(
				contrastRatio(readRgb(color), ink as [number, number, number]),
			).toBeGreaterThanOrEqual(4.5);
		}
	});

	test("falls back to the muted ink for a malformed value", () => {
		expect(readableInk("not-a-colour")).toBe("var(--app-text-muted)");
		expect(readableInk(null)).toBe("var(--app-text-muted)");
	});
});
