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
 * guesswork.
 *
 * Neither brand ink can reach 4.5:1 on every possible custom colour, though.
 * Around the crossover both ratios sit below AA, which is exactly what QA found
 * on mid greys such as `#808080`. The brand ink is therefore used only when it
 * already clears 4.5:1; otherwise the ink falls back to pure black or white.
 * Those two always include a choice of at least 4.58:1, so no valid hex can
 * produce unreadable chip text.
 *
 * The returned values are CSS custom properties from `global.css`, not literal
 * colours, so the rule stays inside the design system.
 *
 * Used by: `components/identity/entity-avatar.tsx`,
 * `features/milestones/milestone-tag-chip.tsx` and the mention avatar.
 */

/** Brand graphite, the dark ink. Matches `--brand-graphite` in `global.css`. */
const GRAPHITE: [number, number, number] = [41, 51, 47];

/** Brand ivory, the light ink. Matches `--brand-ivory` in `global.css`. */
const IVORY: [number, number, number] = [245, 242, 233];

/** Pure black, the last resort ink for a mid-tone background. */
const BLACK: [number, number, number] = [0, 0, 0];

/** Pure white, the last resort ink for a mid-tone background. */
const WHITE: [number, number, number] = [255, 255, 255];

/** WCAG AA threshold for normal sized text. */
const NORMAL_TEXT_CONTRAST = 4.5;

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
 * Returns the graphite or ivory brand token when that token already clears
 * 4.5:1 against the background. Mid tones where neither brand ink is readable
 * fall back to pure black or white, whichever is stronger, so every valid hex
 * clears WCAG AA. A malformed value falls back to the muted ink so a bad stored
 * colour cannot make a tile unreadable.
 */
export function readableInk(color: string | null | undefined): string {
	if (!color) return "var(--app-text-muted)";

	const rgb = readRgb(color);
	if (!rgb) return "var(--app-text-muted)";

	const graphiteContrast = contrastRatio(rgb, GRAPHITE);
	const ivoryContrast = contrastRatio(rgb, IVORY);

	// Prefer the brand inks because they match the rest of the UI.
	if (graphiteContrast >= NORMAL_TEXT_CONTRAST) {
		return "var(--brand-graphite)";
	}

	if (ivoryContrast >= NORMAL_TEXT_CONTRAST) {
		return "var(--brand-ivory)";
	}

	// Neither brand ink is readable here. Black and white always include a
	// choice of at least 4.58:1, so this branch is safe for any valid hex.
	return contrastRatio(rgb, BLACK) >= contrastRatio(rgb, WHITE)
		? "var(--contrast-ink-dark)"
		: "var(--contrast-ink-light)";
}
