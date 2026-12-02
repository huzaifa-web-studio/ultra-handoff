/**
 * Initials for an avatar fallback.
 *
 * Why shared: people, projects and channels all fall back to initials when
 * there is no image, icon or emoji. Three copies of the same rule had already
 * drifted, so one helper keeps "Ada Lovelace" reading as "AL" everywhere.
 *
 * Used by: `components/user-avatar.tsx`, `components/identity/entity-avatar.tsx`
 * and the message surfaces.
 */

/** Up to two initials, with a stable fallback for an empty name. */
export function initialsFor(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);

	if (words.length === 0) return "?";
	if (words.length === 1) {
		return words[0]?.slice(0, 2).toUpperCase() ?? "?";
	}

	return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
}
