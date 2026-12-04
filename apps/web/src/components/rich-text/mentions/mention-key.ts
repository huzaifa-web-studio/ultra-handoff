/**
 * Mention keys and link building for the comment editor.
 *
 * Why a small module of its own: the editor, the read only renderer and the
 * picker all have to agree on how a stored mention turns into a prefix, an icon
 * and a URL. Restating that logic in three components is how a chip ends up
 * linking somewhere different from what the picker promised.
 *
 * The server sanitizer owns the real grammar. This file mirrors it for display
 * only, and still rejects a slug that is not a slug before it becomes a URL.
 *
 * Used by: mention-element.tsx, mention-input.tsx and comment-utils.ts.
 */

/** The entities a comment or message may mention. */
export type MentionType = "user" | "project" | "milestone" | "everyone" | "env";

/** The parsed form of a mention key. */
export type MentionTarget = {
	type: MentionType;
	id: string;
};

/** The stored fields of a mention node. */
export type MentionNode = {
	type: "mention";
	key: string;
	value: string;
	/** Project slug, present on project and milestone mentions. */
	slug?: string;
	/** Project id, present on project and milestone mentions. */
	projectId?: string;
	/** Avatar or logo stored when the mention was saved. */
	image?: string;
	/** Which project identity was active when the mention was saved. */
	avatarKind?: "image" | "icon" | "emoji";
	/** Curated icon key, present when the project used an icon. */
	avatarIcon?: string;
	/** One emoji, present when the project used an emoji. */
	avatarEmoji?: string;
	/** Tile colour stored with the project identity. */
	avatarColor?: string;
};

/** Key grammar. Matches the server allowlist. */
const MENTION_KEY_PATTERN =
	/^(?:(user|project|milestone|everyone):([A-Za-z0-9_-]{1,128})|env:([A-Za-z_][A-Za-z0-9_.-]{0,127}))$/;

/** An environment variable key, matching the server's env key grammar. */
const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;

/** A project slug is lowercase letters, numbers and single hyphens. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A stored id is the same shape the server key grammar accepts. */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** True when a stored id is safe to send to an access check. */
export function isSafeId(value: unknown): value is string {
	return typeof value === "string" && ID_PATTERN.test(value);
}

/** Read a mention key, or null for a value the server would not have stored. */
export function parseMentionKey(value: unknown): MentionTarget | null {
	if (typeof value !== "string") return null;

	const match = MENTION_KEY_PATTERN.exec(value);
	if (!match) return null;

	const type = (match[1] ?? "env") as MentionType;
	const id = match[1] ? match[2] : match[3];

	if (!id) return null;

	// Everyone is a singleton, so only the canonical id is accepted.
	if (type === "everyone" && id !== "all") return null;

	if (type === "env" && !ENV_KEY_PATTERN.test(id)) return null;

	return { type, id };
}

/** Build the canonical key for one mention. */
export function mentionKey(type: MentionType, id: string): string {
	return `${type}:${id}`;
}

/** True when a stored project slug is safe to place in a URL. */
export function isSafeSlug(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		value.length <= 64 &&
		SLUG_PATTERN.test(value)
	);
}

/** The visible prefix for one mention type. */
export function mentionPrefix(type: MentionType): string {
	if (type === "user" || type === "everyone") return "@";
	if (type === "env") return "$";

	return "#";
}

/** The readable label for one mention type, used in the picker groups. */
export function mentionTypeLabel(type: MentionType): string {
	if (type === "user") return "Person";
	if (type === "project") return "Project";
	if (type === "everyone") return "Everyone";
	if (type === "env") return "Variable";

	return "Milestone";
}
