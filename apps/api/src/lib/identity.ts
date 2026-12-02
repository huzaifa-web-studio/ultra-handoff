/**
 * Shared avatar identity rules for projects and channels.
 *
 * Why this file: a project and a channel present the same three choices (an
 * uploaded image, a curated icon or one emoji) with an optional background
 * colour. Both surfaces must validate them identically, and the browser keeps a
 * matching icon key map, so the allowlist lives here as the single authority.
 *
 * Why an icon allowlist and not arbitrary text: the browser maps a key to a
 * Lucide component. Accepting an unknown key would store a value the renderer
 * cannot draw, so the server rejects it before it reaches the database.
 *
 * Used by: `services/project/payload.ts` and
 * `services/conversation/channels/validate.ts`.
 */

import { APIError } from "better-auth/api";

import { isSingleEmoji } from "./emoji";

/** The three identity types a project or channel may present. */
export const AVATAR_KINDS = ["image", "icon", "emoji"] as const;

export type AvatarKind = (typeof AVATAR_KINDS)[number];

/**
 * The curated icon set.
 *
 * Keys are kebab-case and stable, because they are stored. Changing a key is a
 * data migration, not a rename. The browser map in
 * `apps/web/src/components/identity/icon-set.ts` must list the same keys.
 */
export const AVATAR_ICON_KEYS = [
	"rocket",
	"palette",
	"code",
	"megaphone",
	"target",
	"chart",
	"briefcase",
	"building",
	"camera",
	"globe",
	"layers",
	"wrench",
	"lightbulb",
	"folder",
	"brush",
	"pen",
	"box",
	"users",
	"star",
	"heart",
	"flag",
	"compass",
	"map",
	"shield",
	"zap",
	"coffee",
	"music",
	"film",
	"image",
	"gamepad",
	"gift",
	"graduation-cap",
	"truck",
	"phone",
	"mail",
	"database",
	"server",
	"cpu",
	"terminal",
	"git-branch",
	"calendar",
	"book",
	"cart",
	"sparkles",
	"leaf",
	"crown",
	"award",
	"trophy",
	"puzzle",
	"plane",
	"flame",
	"snowflake",
	"sun",
	"moon",
	"cloud",
	"waves",
	"mountain",
	"anchor",
	"scissors",
	"feather",
] as const;

export type AvatarIconKey = (typeof AVATAR_ICON_KEYS)[number];

/** True when a stored or submitted value is one of the curated keys. */
export function isAvatarIconKey(value: unknown): value is AvatarIconKey {
	return (
		typeof value === "string" &&
		(AVATAR_ICON_KEYS as readonly string[]).includes(value)
	);
}

/**
 * Read a stored kind defensively.
 *
 * A row written before the column existed, or by a future version, must not
 * break the page. An unknown value falls back to the image identity, which is
 * what every legacy project and channel effectively had.
 */
export function readAvatarKind(value: unknown): AvatarKind {
	return typeof value === "string" &&
		(AVATAR_KINDS as readonly string[]).includes(value)
		? (value as AvatarKind)
		: "image";
}

/** Reject anything that is not one of the three kinds. */
export function normalizeAvatarKind(value: unknown): AvatarKind {
	if (
		typeof value === "string" &&
		(AVATAR_KINDS as readonly string[]).includes(value)
	) {
		return value as AvatarKind;
	}

	throw new APIError("BAD_REQUEST", {
		message: "Choose an image, an icon or an emoji.",
	});
}

/**
 * Normalise an icon key.
 *
 * Null, undefined and a blank string mean "no icon", which is a valid state:
 * the avatar falls back to initials or the channel hash.
 */
export function normalizeAvatarIcon(
	value: string | null | undefined,
): string | null {
	if (value === null || value === undefined) return null;

	const icon = value.trim();

	if (icon.length === 0) return null;

	if (!isAvatarIconKey(icon)) {
		throw new APIError("BAD_REQUEST", {
			message: "That icon is not available.",
		});
	}

	return icon;
}

/**
 * Normalise one emoji.
 *
 * Same grapheme rule a reaction uses, so a crafted request cannot store a
 * paragraph in the avatar column.
 */
export function normalizeAvatarEmoji(
	value: string | null | undefined,
): string | null {
	if (value === null || value === undefined) return null;

	const emoji = value.trim();

	if (emoji.length === 0) return null;

	if (!isSingleEmoji(emoji)) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose a single emoji.",
		});
	}

	return emoji;
}

/** Six digit hex, lowercased, or null for the themed surface. */
const AVATAR_COLOR_PATTERN = /^#[0-9a-f]{6}$/;

export function normalizeAvatarColor(
	value: string | null | undefined,
): string | null {
	if (value === null || value === undefined) return null;

	const color = value.trim().toLowerCase();

	if (color.length === 0) return null;

	if (!AVATAR_COLOR_PATTERN.test(color)) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose a valid colour.",
		});
	}

	return color;
}
