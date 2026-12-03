/**
 * Milestone read hooks.
 *
 * Why this file: the list, the detail and the mention preview are the only
 * reads, and they share the retry rule and the cache prefix. Keeping them
 * together means the surfaces cannot page or retry differently.
 *
 * Used by: the milestone list and detail components.
 */

import {
	keepPreviousData,
	useInfiniteQuery,
	useQuery,
} from "@tanstack/react-query";
import {
	fetchMilestone,
	fetchMilestoneBoard,
	fetchMilestoneFacets,
	fetchMilestonePreview,
	fetchMilestones,
} from "../api";
import {
	MILESTONE_BOARD_COLUMN_LIMIT,
	type MilestoneBoardFilters,
	type MilestoneFilters,
} from "../schema";
import { fetchProjectTags } from "../tags-api";
import {
	boardKey,
	listKey,
	milestoneDetailKey,
	milestoneFacetsKey,
	milestonePreviewKey,
	projectTagsKey,
	retryMilestoneQuery,
} from "./keys";

export function useMilestones(
	orgSlug: string,
	projectId: string,
	filters: MilestoneFilters,
	enabled = true,
) {
	return useInfiniteQuery({
		queryKey: listKey(orgSlug, projectId, filters),
		queryFn: ({ pageParam }) =>
			fetchMilestones(orgSlug, projectId, filters, pageParam),
		initialPageParam: 1,
		getNextPageParam: (lastPage) =>
			lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
		enabled: enabled && Boolean(orgSlug) && Boolean(projectId),
		// Keeps the current rows on screen while a filter or page change loads.
		placeholderData: keepPreviousData,
		staleTime: 15_000,
		retry: retryMilestoneQuery,
	});
}

/**
 * The board read.
 *
 * Why a separate query: the board is one request for every status column,
 * capped per column by the API. Sharing the infinite list would either page the
 * wrong shape or force the browser to filter a page it does not hold.
 */
export function useMilestoneBoard(
	orgSlug: string,
	projectId: string,
	filters: MilestoneBoardFilters,
	enabled = true,
) {
	return useQuery({
		queryKey: boardKey(orgSlug, projectId, filters),
		queryFn: () =>
			fetchMilestoneBoard(
				orgSlug,
				projectId,
				filters,
				MILESTONE_BOARD_COLUMN_LIMIT,
			),
		enabled: enabled && Boolean(orgSlug) && Boolean(projectId),
		// Switching a filter keeps the previous board visible while it loads,
		// so the columns never flash empty.
		placeholderData: keepPreviousData,
		staleTime: 15_000,
		retry: retryMilestoneQuery,
	});
}

/**
 * The distinct phase and version values for the toolbar.
 *
 * Cached longer than a page read: the list of versions in a project changes
 * only when someone edits a milestone, and every one of those invalidates the
 * milestone prefix, so the facets are refreshed with it.
 */
export function useMilestoneFacets(orgSlug: string, projectId: string) {
	return useQuery({
		queryKey: milestoneFacetsKey(orgSlug, projectId),
		queryFn: () => fetchMilestoneFacets(orgSlug, projectId),
		enabled: Boolean(orgSlug) && Boolean(projectId),
		staleTime: 60_000,
		retry: retryMilestoneQuery,
	});
}

/** The project tag catalog, shared by the filter and the picker. */
export function useProjectTags(orgSlug: string, projectId: string) {
	return useQuery({
		queryKey: projectTagsKey(orgSlug, projectId),
		queryFn: () => fetchProjectTags(orgSlug, projectId),
		enabled: Boolean(orgSlug) && Boolean(projectId),
		staleTime: 60_000,
		retry: retryMilestoneQuery,
	});
}

/** One milestone with the full editor document. */
export function useMilestoneDetail(
	orgSlug: string,
	projectId: string,
	milestoneId: string | null,
) {
	return useQuery({
		queryKey: milestoneDetailKey(orgSlug, projectId, milestoneId ?? ""),
		queryFn: () => fetchMilestone(orgSlug, projectId, milestoneId ?? ""),
		enabled: Boolean(orgSlug) && Boolean(projectId) && Boolean(milestoneId),
		staleTime: 10_000,
		retry: retryMilestoneQuery,
	});
}

/**
 * The light preview a milestone mention shows in its hover card.
 *
 * Mounted only while the card is open, so a chip nobody hovers costs no
 * request. The card gets the summary plus the parent project, not the editor
 * document.
 */
export function useMilestonePreview(
	orgSlug: string,
	projectId: string | null,
	milestoneId: string | null,
) {
	return useQuery({
		queryKey: milestonePreviewKey(orgSlug, projectId ?? "", milestoneId ?? ""),
		queryFn: () =>
			fetchMilestonePreview(orgSlug, projectId ?? "", milestoneId ?? ""),
		enabled: Boolean(orgSlug) && Boolean(projectId) && Boolean(milestoneId),
		staleTime: 30_000,
		retry: retryMilestoneQuery,
	});
}

/**
 * Write a detail response into the detail cache and the list rows.
 *
 * The list row is replaced with the detail minus the body. The type only
 * exposes the summary fields, so the extra `description` key the spread keeps
 * is invisible to every consumer.
 */
