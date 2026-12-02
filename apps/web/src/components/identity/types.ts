/**
 * The shared identity value for a project or a channel.
 *
 * Why one object instead of five props everywhere: the editor, the avatar and
 * the form all move the same five fields together. A single value keeps the
 * "keep every choice" rule honest, because switching the kind never drops the
 * image, icon or emoji that was picked earlier.
 *
 * Used by: `entity-avatar.tsx`, `identity-editor.tsx` and the project and
 * channel forms.
 */

/** The three identity types a project or channel may present. */
export type EntityAvatarKind = "image" | "icon" | "emoji";

export type EntityIdentity = {
	kind: EntityAvatarKind;
	/** The uploaded image or project logo. */
	image: string | null;
	/** A key from the curated icon set. */
	icon: string | null;
	/** One emoji. */
	emoji: string | null;
	/** Background colour behind an icon or emoji tile. */
	color: string | null;
};

/** Read a stored kind defensively, matching the API fallback. */
export function readEntityKind(value: unknown): EntityAvatarKind {
	return value === "icon" || value === "emoji" || value === "image"
		? value
		: "image";
}

/**
 * Build an identity from API fields.
 *
 * The property names differ between a project (`logo`) and a channel (`image`),
 * so callers pass the resolved image value once.
 */
export function toEntityIdentity(input: {
	kind?: unknown;
	image?: string | null;
	icon?: string | null;
	emoji?: string | null;
	color?: string | null;
}): EntityIdentity {
	return {
		kind: readEntityKind(input.kind),
		image: input.image ?? null,
		icon: input.icon ?? null,
		emoji: input.emoji ?? null,
		color: input.color ?? null,
	};
}

/** True when two identities would render and save the same thing. */
export function sameIdentity(
	first: EntityIdentity,
	second: EntityIdentity,
): boolean {
	return (
		first.kind === second.kind &&
		first.image === second.image &&
		first.icon === second.icon &&
		first.emoji === second.emoji &&
		first.color === second.color
	);
}

/**
 * The kind to show after clearing the active icon.
 *
 * Why this order: an uploaded image is the first thing the person chose to
 * represent the entity, so removing an icon they tried later brings that image
 * back instead of dropping to initials. An emoji is the second fallback.
 */
function kindAfterClearingIcon(identity: EntityIdentity): EntityAvatarKind {
	if (identity.image) return "image";
	if (identity.emoji) return "emoji";

	return "image";
}

function kindAfterClearingEmoji(identity: EntityIdentity): EntityAvatarKind {
	if (identity.image) return "image";
	if (identity.icon) return "icon";

	return "image";
}

/**
 * Remove the icon and fall back to whatever else is stored.
 *
 * This is what makes "remove the icon" restore the previous image without ever
 * rendering two avatars side by side.
 */
export function clearIcon(identity: EntityIdentity): EntityIdentity {
	return {
		...identity,
		icon: null,
		kind: kindAfterClearingIcon(identity),
	};
}

export function clearEmoji(identity: EntityIdentity): EntityIdentity {
	return {
		...identity,
		emoji: null,
		kind: kindAfterClearingEmoji(identity),
	};
}

/**
 * Remove the image.
 *
 * When the image was the active kind, an icon or emoji the person already
 * stored takes over. Otherwise the avatar falls back to initials.
 */
export function clearImage(identity: EntityIdentity): EntityIdentity {
	const next: EntityIdentity = { ...identity, image: null };

	if (identity.kind !== "image") return next;

	if (identity.icon) next.kind = "icon";
	else if (identity.emoji) next.kind = "emoji";

	return next;
}
