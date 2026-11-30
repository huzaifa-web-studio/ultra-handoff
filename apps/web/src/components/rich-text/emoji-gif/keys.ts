/**
 * Query key for GIF search.
 *
 * Why local to the picker: the picker is now shared by messages and milestone
 * comments, so its cache key must not belong to one feature. Keeping the key
 * here also means a conversation invalidation cannot throw away a warm GIF
 * search by accident.
 *
 * Used by: `gif-picker.tsx`.
 */

/** One GIF search inside one workspace. */
export function gifSearchKey(orgSlug: string, search: string) {
	return ["organization", orgSlug, "gifs", search] as const;
}
