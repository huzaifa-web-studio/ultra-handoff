/**
 * Project query cache keys.
 *
 * Why a shared module: the project page, the dialogs and a mention click all
 * read the same project records. A mention click checks access before it
 * navigates and warms the same cache entry, so the destination renders without
 * a second request.
 *
 * Used by: `features/projects/hooks.ts` and the mention chip.
 */

import type { QueryKey } from "@tanstack/react-query";

/** Prefix shared by every project query in one workspace. */
export function projectsCachePrefix(orgSlug: string): QueryKey {
	return ["organization", orgSlug, "projects"];
}

/** One project addressed by its immutable id. */
export function projectDetailCacheKey(
	orgSlug: string,
	projectId: string,
): QueryKey {
	return [...projectsCachePrefix(orgSlug), "detail", projectId];
}

/** One project addressed by the readable slug in the URL. */
export function projectBySlugCacheKey(
	orgSlug: string,
	projectSlug: string,
): QueryKey {
	return [...projectsCachePrefix(orgSlug), "detail-by-slug", projectSlug];
}

/** The lightweight access answer for one project. */
export function projectAccessCacheKey(
	orgSlug: string,
	projectId: string,
): QueryKey {
	return [...projectsCachePrefix(orgSlug), "access", projectId];
}
