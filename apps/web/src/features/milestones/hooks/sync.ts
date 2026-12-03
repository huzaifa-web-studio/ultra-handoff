/**
 * Milestone cache synchronisation.
 *
 * Why this file: a save, a realtime event and a mutation all have to write the
 * same detail and list cache entries. Keeping the patching rules together means
 * a remote event and a local save cannot drift.
 *
 * Used by: the mutation hooks and the realtime provider.
 */

import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import {
	invalidateProjectOverview,
	invalidateWorkspaceOverview,
} from "#/features/overview/keys";
import type {
	MilestoneDetail,
	MilestoneDetailResponse,
	MilestonePreviewResponse,
	MilestoneSummary,
	MilestoneViewer,
} from "../api";
import {
	type MilestoneBoardData,
	type MilestonePages,
	patchMilestoneRow,
	removeMilestoneFromBoard,
	removeMilestoneRow,
	upsertMilestoneInBoard,
} from "../cache";
import { normalizeDay } from "../schema";
import { milestoneDetailKey, milestonePreviewKey, milestonesKey } from "./keys";

export function syncMilestone(
	queryClient: QueryClient,
	orgSlug: string,
	projectId: string,
	detail: MilestoneDetail,
	viewer?: MilestoneViewer,
): void {
	// The cache invariant is "dates are day-only". Normalising at this boundary
	// means a response that ever carries a timestamp cannot poison the list row
	// or the detail form.
	const normalized: MilestoneDetail = {
		...detail,
		startDate: normalizeDay(detail.startDate),
		dueDate: normalizeDay(detail.dueDate),
	};
	const milestoneId = normalized.id;

	queryClient.setQueryData<MilestoneDetailResponse>(
		milestoneDetailKey(orgSlug, projectId, milestoneId),
		(current) => ({
			projectId,
			viewer: viewer ??
				current?.viewer ?? {
					userId: "",
					canWrite: true,
					canTickChecklist: true,
					canComment: true,
					canLock: true,
					canWriteTestScope: false,
					canWriteReviewScope: false,
					archived: false,
				},
			milestone: normalized,
		}),
	);

	const summary: MilestoneSummary = { ...normalized };

	/*
	 * A mention hover card can be open while the writer saves. The preview is a
	 * summary plus the parent project, so the summary fields merge in place and
	 * the project identity stays untouched.
	 */
	queryClient.setQueryData<MilestonePreviewResponse>(
		milestonePreviewKey(orgSlug, projectId, milestoneId),
		(current) =>
			current
				? { ...current, milestone: { ...current.milestone, ...summary } }
				: current,
	);

	queryClient.setQueriesData<MilestonePages>(
		{ queryKey: [...milestonesKey(orgSlug, projectId), "list"] },
		(data) => (data ? patchMilestoneRow(data, summary) : data),
	);

	// The board keeps the same rows in status columns. A save that changed the
	// status has to move the card and adjust the column totals, not just replace
	// it in place.
	queryClient.setQueriesData<MilestoneBoardData>(
		{ queryKey: [...milestonesKey(orgSlug, projectId), "board"] },
		(data) => (data ? upsertMilestoneInBoard(data, summary) : data),
	);
}

/** One realtime milestone change, as the client applies it. */
export type MilestoneRealtimeEvent =
	| { kind: "created"; milestone: MilestoneSummary }
	| { kind: "updated"; milestone: MilestoneSummary; changed: readonly string[] }
	| { kind: "deleted"; milestoneId: string };

/**
 * Apply one realtime milestone change.
 *
 * Why the list is refetched only on a status change: status decides filter
 * membership and the counts. A title, date, estimate or assignee edit is a row
 * patch, and refetching the page for every one of those would make the list
 * flicker while somebody types.
 */
export function applyMilestoneEvent(
	queryClient: QueryClient,
	orgSlug: string,
	projectId: string,
	event: MilestoneRealtimeEvent,
): void {
	// The dashboard aggregates assignments, counts and upcoming dates across
	// projects, so a realtime milestone change invalidates it as well. The
	// query may not be mounted; marking it stale is enough for the next visit.
	void invalidateWorkspaceOverview(queryClient, orgSlug);

	const listQuery = {
		queryKey: [...milestonesKey(orgSlug, projectId), "list"],
	};
	const boardQuery = {
		queryKey: [...milestonesKey(orgSlug, projectId), "board"],
	};

	if (event.kind === "created") {
		// A new row has no known column position on the client, so both surfaces
		// refetch rather than guess where it belongs.
		void queryClient.invalidateQueries(listQuery);
		void queryClient.invalidateQueries(boardQuery);
		return;
	}

	if (event.kind === "deleted") {
		queryClient.setQueriesData<MilestonePages>(listQuery, (data) =>
			data ? removeMilestoneRow(data, event.milestoneId) : data,
		);
		queryClient.setQueriesData<MilestoneBoardData>(boardQuery, (data) =>
			data ? removeMilestoneFromBoard(data, event.milestoneId) : data,
		);

		queryClient.removeQueries({
			queryKey: milestoneDetailKey(orgSlug, projectId, event.milestoneId),
		});
		queryClient.removeQueries({
			queryKey: milestonePreviewKey(orgSlug, projectId, event.milestoneId),
		});

		void queryClient.invalidateQueries(listQuery);
		return;
	}

	const summary: MilestoneSummary = {
		...event.milestone,
		startDate: normalizeDay(event.milestone.startDate),
		dueDate: normalizeDay(event.milestone.dueDate),
	};

	queryClient.setQueriesData<MilestonePages>(listQuery, (data) =>
		data ? patchMilestoneRow(data, summary) : data,
	);

	// The board moves a card whose status changed and replaces it in place
	// otherwise, so a remote edit never flickers the whole board.
	queryClient.setQueriesData<MilestoneBoardData>(boardQuery, (data) =>
		data ? upsertMilestoneInBoard(data, summary) : data,
	);

	// The broadcast carries the summary, not the body, so merging keeps the
	// description the detail cache already holds.
	queryClient.setQueryData<MilestoneDetailResponse>(
		milestoneDetailKey(orgSlug, projectId, summary.id),
		(current) =>
			current
				? { ...current, milestone: { ...current.milestone, ...summary } }
				: current,
	);

	// Same merge for an open mention card. The parent project is unchanged.
	queryClient.setQueryData<MilestonePreviewResponse>(
		milestonePreviewKey(orgSlug, projectId, summary.id),
		(current) =>
			current
				? { ...current, milestone: { ...current.milestone, ...summary } }
				: current,
	);

	/*
	 * A status change moves a card between columns, which the board reducer
	 * already handles, so only the list refetches. Phase, version and tag
	 * changes can remove a card from a filtered board entirely, so both
	 * surfaces refetch.
	 */
	const filterFields = ["phaseNumber", "version", "tags"];
	if (event.changed.some((field) => filterFields.includes(field))) {
		void queryClient.invalidateQueries(listQuery);
		void queryClient.invalidateQueries(boardQuery);
	} else if (event.changed.includes("status")) {
		void queryClient.invalidateQueries(listQuery);
	}
}

/** Invalidate every milestone query in one project. */
export function useInvalidateMilestones(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return () =>
		Promise.all([
			queryClient.invalidateQueries({
				queryKey: milestonesKey(orgSlug, projectId),
			}),
			// The Overview tab aggregates the same milestones, so a write has
			// to refresh its counts and lists too. The workspace dashboard
			// aggregates them again across projects, so it is invalidated too.
			invalidateProjectOverview(queryClient, orgSlug, projectId),
			invalidateWorkspaceOverview(queryClient, orgSlug),
		]);
}

/** Invalidate only the list and board, used after a status change. */
export function useInvalidateMilestoneList(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return () =>
		Promise.all([
			queryClient.invalidateQueries({
				queryKey: [...milestonesKey(orgSlug, projectId), "list"],
			}),
			queryClient.invalidateQueries({
				queryKey: [...milestonesKey(orgSlug, projectId), "board"],
			}),
			invalidateProjectOverview(queryClient, orgSlug, projectId),
			invalidateWorkspaceOverview(queryClient, orgSlug),
		]);
}

/** Create a milestone. The new row and the counts both change. */
