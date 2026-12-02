/**
 * Ink colour for a user chosen background.
 *
 * Why not a fixed white icon: a channel or project may pick ivory, gold or a
 * pale custom colour. A fixed white glyph would disappear. Both brand inks are
 * measured against the chosen colour and the higher contrast one wins, so a
 * mid tone such as the sage swatch cannot land on the wrong ink.
 *
 * A single luminance threshold is not enough: graphite and ivory cross over at
 * about 0.223 luminance, so any cut-off above that gives pale ink to a colour
 * that graphite would read far better on. Comparing the two ratios removes the
 * guesswork and keeps every curated and custom colour above the WCAG minimum.
 *
 * The two returned values are CSS custom properties from `global.css`, not
 * literal colours, so the rule stays inside the design system.
 *
 * Used by: `components/identity/entity-avatar.tsx`.
 */

/** Brand graphite, the dark ink. Matches `--brand-graphite` in `global.css`. */
const GRAPHITE: [number, number, number] = [41, 51, 47];

/** Brand ivory, the light ink. Matches `--brand-ivory` in `global.css`. */
const IVORY: [number, number, number] = [245, 242, 233];

/** Parse `#rrggbb` into its three channels, or null for a malformed value. */
function readRgb(color: string): [number, number, number] | null {
	const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(
		color.trim(),
	);
	if (!match) return null;

	return [
		Number.parseInt(match[1] ?? "00", 16),
		Number.parseInt(match[2] ?? "00", 16),
		Number.parseInt(match[3] ?? "00", 16),
	];
}

/** One sRGB channel in linear light, the first step of relative luminance. */
function linearChannel(value: number): number {
	const channel = value / 255;

	return channel <= 0.04045
		? channel / 12.92
		: ((channel + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance as defined by WCAG. */
function luminance([red, green, blue]: [number, number, number]): number {
	return (
		0.2126 * linearChannel(red) +
		0.7152 * linearChannel(green) +
		0.0722 * linearChannel(blue)
	);
}

/** WCAG contrast ratio between two sRGB colours. */
function contrastRatio(
	first: [number, number, number],
	second: [number, number, number],
): number {
	const firstLuminance = luminance(first);
	const secondLuminance = luminance(second);
	const lighter = Math.max(firstLuminance, secondLuminance);
	const darker = Math.min(firstLuminance, secondLuminance);

	return (lighter + 0.05) / (darker + 0.05);
}

/**
 * The readable ink for a background.
 *
 * Returns the graphite or ivory brand token, whichever has the higher contrast
 * against the background. A malformed value falls back to the muted ink so a
 * bad stored colour cannot make a tile unreadable.
 */
export function readableInk(color: string | null | undefined): string {
	if (!color) return "var(--app-text-muted)";

	const rgb = readRgb(color);
	if (!rgb) return "var(--app-text-muted)";

	const graphiteContrast = contrastRatio(rgb, GRAPHITE);
	const ivoryContrast = contrastRatio(rgb, IVORY);

	return graphiteContrast >= ivoryContrast
		? "var(--brand-graphite)"
		: "var(--brand-ivory)";
}
