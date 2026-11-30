/**
 * Data and realtime wiring for the overview surfaces.
 *
 * Why react-query: the dashboard and the project Overview tab are read on every
 * visit, and a write elsewhere in the workspace must refresh them. Sharing the
 * keys in `keys.ts` lets the project and milestone hooks invalidate the same
 * queries without importing these hooks.
 *
 * Used by: the dashboard page, the project overview page and the project
 * mutation hooks.
 */

import {
	keepPreviousData,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { useRealtimeEvent } from "#/features/realtime/provider";
import { ApiRequestError } from "#/lib/api";
import { fetchProjectOverview, fetchWorkspaceOverview } from "./api";
import { projectOverviewKey, workspaceOverviewKey } from "./keys";

/**
 * A 403 or 404 is a permission or existence answer, not a transient failure.
 * Retrying only delays the access message.
 */
function retryOverviewQuery(failureCount: number, error: unknown): boolean {
	if (
		error instanceof ApiRequestError &&
		(error.status === 403 || error.status === 404)
	) {
		return false;
	}

	return failureCount < 2;
}

/** The personal dashboard. */
export function useWorkspaceOverview(orgSlug: string) {
	return useQuery({
		queryKey: workspaceOverviewKey(orgSlug),
		queryFn: () => fetchWorkspaceOverview(orgSlug),
		enabled: Boolean(orgSlug),
		staleTime: 15_000,
		// A focus refresh keeps the previous cards on screen instead of
		// flashing skeletons over data the reader is already using.
		placeholderData: keepPreviousData,
		retry: retryOverviewQuery,
	});
}

/** The project Overview tab extras, keyed by the project id from the layout. */
export function useProjectOverview(orgSlug: string, projectId: string | null) {
	return useQuery({
		queryKey: projectOverviewKey(orgSlug, projectId ?? ""),
		queryFn: () => fetchProjectOverview(orgSlug, projectId ?? ""),
		enabled: Boolean(orgSlug) && Boolean(projectId),
		staleTime: 15_000,
		placeholderData: keepPreviousData,
		retry: retryOverviewQuery,
	});
}

/** Events that change a count, a list or the comment preview on the tab. */
function affectsProjectOverview(type: string): boolean {
	return (
		type.startsWith("milestone.") ||
		type.startsWith("change_request.") ||
		type.startsWith("comment.")
	);
}

/**
 * How long comment events are collected before one refresh.
 *
 * A busy discussion emits a comment event for every message, and the Overview
 * tab does not need to reload its whole payload for each one. Trailing
 * debounce keeps the card correct while collapsing a burst into one request.
 */
const COMMENT_REFRESH_DELAY_MS = 1_500;

/**
 * Refresh the Overview tab when another person changes the project.
 *
 * The provider is mounted by the project workspace, so this hook is only used
 * inside a project. The listener is held by the provider, which means an inline
 * closure does not re-subscribe the socket on every render.
 */
export function useProjectOverviewRealtime(
	orgSlug: string,
	projectId: string | null,
) {
	const queryClient = useQueryClient();
	const commentTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

	// A tab can close while a burst is still being collected. Clearing the
	// timer avoids a refresh against a query nobody is reading.
	useEffect(
		() => () => {
			if (commentTimer.current) clearTimeout(commentTimer.current);
		},
		[],
	);

	useRealtimeEvent((event) => {
		if (!projectId) return;
		if (!affectsProjectOverview(event.type)) return;

		const activeProjectId = projectId;
		const invalidate = () => {
			void queryClient.invalidateQueries({
				queryKey: projectOverviewKey(orgSlug, activeProjectId),
			});
		};

		if (event.type.startsWith("comment.")) {
			if (commentTimer.current) clearTimeout(commentTimer.current);
			commentTimer.current = setTimeout(invalidate, COMMENT_REFRESH_DELAY_MS);
			return;
		}

		invalidate();
	});
}
