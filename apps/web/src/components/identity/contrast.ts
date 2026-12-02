/**
 * Ink colour for a user chosen background.
 *
 * Why not a fixed white icon: a channel or project may pick ivory, gold or a
 * pale custom colour. A fixed white glyph would disappear. The luminance of the
 * chosen colour decides between the two brand inks, so every combination keeps
 * a readable contrast without hardcoding a hex in a Tailwind class.
 *
 * The two returned values are CSS custom properties from `global.css`, not
 * literal colours, so the rule stays inside the design system.
 *
 * Used by: `components/identity/entity-avatar.tsx`.
 */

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

/**
 * The readable ink for a background.
 *
 * Returns the graphite or ivory brand token. A malformed value falls back to
 * the muted ink so a bad stored colour cannot make a tile unreadable.
 */
export function readableInk(color: string | null | undefined): string {
	if (!color) return "var(--app-text-muted)";

	const rgb = readRgb(color);
	if (!rgb) return "var(--app-text-muted)";

	return luminance(rgb) > 0.45 ? "var(--brand-graphite)" : "var(--brand-ivory)";
}
