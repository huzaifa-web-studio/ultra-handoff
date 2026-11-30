/**
 * Cache keys for the overview surfaces.
 *
 * Why a standalone module: the project and milestone mutation hooks refresh the
 * dashboard after a write, and the overview feature itself reads those keys. If
 * the keys lived in `hooks.ts`, importing them from another feature would pull
 * in React Query hooks and risk a cycle. This file imports nothing, so any
 * feature can name a key safely.
 *
 * Used by: `hooks.ts`, the project hooks, the milestone hooks and the change
 * request hooks.
 */

import type { QueryClient } from "@tanstack/react-query";

/** The workspace dashboard for one organization. */
export function workspaceOverviewKey(orgSlug: string) {
	return ["organization", orgSlug, "overview"] as const;
}

/** The Overview tab extras for one project. */
export function projectOverviewKey(orgSlug: string, projectId: string) {
	return ["organization", orgSlug, "projects", projectId, "overview"] as const;
}

/** Refresh the dashboard after a workspace level write. */
export function invalidateWorkspaceOverview(
	queryClient: QueryClient,
	orgSlug: string,
): Promise<void> {
	return queryClient.invalidateQueries({
		queryKey: workspaceOverviewKey(orgSlug),
	});
}

/** Refresh the project Overview tab after a project scoped write. */
export function invalidateProjectOverview(
	queryClient: QueryClient,
	orgSlug: string,
	projectId: string,
): Promise<void> {
	return queryClient.invalidateQueries({
		queryKey: projectOverviewKey(orgSlug, projectId),
	});
}
