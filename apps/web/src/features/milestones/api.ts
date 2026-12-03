/**
 * Typed Eden calls for the milestones feature.
 *
 * Why a feature API module: components never call `api` directly. The request
 * shape, the error conversion and the derived types live here, so a change to
 * a route only touches this file.
 *
 * Used by: features/milestones/hooks.ts.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";
import type {
	MilestoneBoardFilters,
	MilestoneFilters,
	MilestoneStatus,
} from "./schema";

/** Any subset of fields. This is what autosave sends. */
export type MilestonePatch = {
	title?: string;
	description?: unknown;
	status?: MilestoneStatus;
	/** Required when the status becomes blocked. */
	statusNote?: string | null;
	startDate?: string | null;
	dueDate?: string | null;
	estimateMinutes?: number | null;
	assigneeUserIds?: string[];
	branchName?: string;
	phaseNumber?: number | null;
	version?: string | null;
	/** Replaces the whole tag set on this milestone. */
	tagIds?: string[];
};

/** Distinct phase and version values for the filter controls. */
export type MilestoneFacets = {
	phases: number[];
	versions: string[];
	versionsTruncated: boolean;
};

/** Read the project facets used by the milestone toolbar. */
export async function fetchMilestoneFacets(
	orgSlug: string,
	projectId: string,
): Promise<MilestoneFacets> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones.facets.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the milestone filters."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the milestone filters.", 0);
	}

	return response.data;
}

/**
 * Turn the toolbar filters into the query the API accepts.
 *
 * Why one helper: the list and the board share four filters, and a difference
 * in how one serializes them would make the same toolbar show different work
 * per view. Empty and neutral values are omitted so an ordinary request stays
 * short.
 */
function filterQuery(filters: MilestoneBoardFilters) {
	return {
		...(filters.search ? { search: filters.search } : {}),
		...(filters.assigneeUserIds.length > 0
			? { assignee: filters.assigneeUserIds.join(",") }
			: {}),
		...(filters.mine ? { mine: "true" } : {}),
		...(filters.due !== "any" ? { due: filters.due } : {}),
		...(filters.locked !== "any"
			? { locked: filters.locked === "locked" ? "true" : "false" }
			: {}),
		...(filters.phaseNumbers.length > 0
			? { phase: filters.phaseNumbers.join(",") }
			: {}),
		...(filters.versions.length > 0
			? { version: filters.versions.join(",") }
			: {}),
		...(filters.tagIds.length > 0 ? { tag: filters.tagIds.join(",") } : {}),
	};
}

/** Read one page of milestones for a project. */
export async function fetchMilestones(
	orgSlug: string,
	projectId: string,
	filters: MilestoneFilters,
	page: number,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones.get({
			query: {
				...filterQuery(filters),
				status: filters.status,
				sort: filters.sort,
				direction: filters.direction,
				page: String(page),
				pageSize: String(filters.pageSize),
			},
		});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the milestones."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the milestones.", 0);
	}

	return response.data;
}

/** Read the board: every status column, each capped by the API. */
export async function fetchMilestoneBoard(
	orgSlug: string,
	projectId: string,
	filters: MilestoneBoardFilters,
	columnLimit: number,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones.board.get({
			query: {
				...filterQuery(filters),
				limit: String(columnLimit),
			},
		});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the board."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the board.", 0);
	}

	return response.data;
}

export type MilestonesResponse = Awaited<ReturnType<typeof fetchMilestones>>;
export type MilestoneSummary = MilestonesResponse["milestones"][number];
export type MilestoneCounts = MilestonesResponse["counts"];
export type MilestoneViewer = MilestonesResponse["viewer"];
export type MilestoneAssignee = MilestoneSummary["assignees"][number];

export type MilestoneBoardResponse = Awaited<
	ReturnType<typeof fetchMilestoneBoard>
>;
export type MilestoneBoardColumn = MilestoneBoardResponse["columns"][number];

/** One milestone with the full editor document. */
export async function fetchMilestone(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the milestone."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the milestone.", 0);
	}

	return response.data;
}

export type MilestoneDetailResponse = Awaited<
	ReturnType<typeof fetchMilestone>
>;
export type MilestoneDetail = MilestoneDetailResponse["milestone"];

/**
 * The light preview a milestone mention shows in its hover card.
 *
 * Why not the detail read: a card renders the summary and the parent project,
 * not the editor document, scope entries or phase. The response shares the
 * milestone cache prefix, so a save or a realtime event refreshes it.
 */
export async function fetchMilestonePreview(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.preview.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the milestone."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the milestone.", 0);
	}

	return response.data;
}

export type MilestonePreviewResponse = Awaited<
	ReturnType<typeof fetchMilestonePreview>
>;
export type MilestonePreview = MilestonePreviewResponse["milestone"];

/** One named addition under the initial scope, without its body. */
export type MilestoneScopeEntrySummary =
	MilestoneDetail["scopeEntries"][number];
export type MilestoneScopeKind = MilestoneScopeEntrySummary["kind"];

/** Every recorded phase period and the derived durations. */
export type MilestonePhase = MilestoneDetail["phase"];

/** Create a milestone. The list invalidates, this call returns the detail. */
export async function createMilestone(
	orgSlug: string,
	projectId: string,
	input: { title: string } & MilestonePatch,
): Promise<MilestoneDetailResponse> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones.post(input);

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not create the milestone."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not create the milestone.", 0);
	}

	return response.data;
}

/** Save any subset of fields. Field level, so autosave cannot clobber a body. */
export async function updateMilestone(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	patch: MilestonePatch,
): Promise<MilestoneDetailResponse> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.patch(patch);

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not save the milestone."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not save the milestone.", 0);
	}

	return response.data;
}

/**
 * Replace the assignee set.
 *
 * A PUT with the full selection, so the call is idempotent and a stale picker
 * cannot leave a half applied set behind.
 */
export async function setMilestoneAssignees(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	userIds: string[],
): Promise<MilestoneDetailResponse> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.assignees.put({ userIds });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not update the assignees."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not update the assignees.", 0);
	}

	return response.data;
}

/** Permanently delete a milestone. */
export async function deleteMilestone(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
): Promise<{ status: "ok" }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.delete();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not delete the milestone."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not delete the milestone.", 0);
	}

	return response.data;
}

/** Lock the milestone. Owner or admin only. */
export async function lockMilestone(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	reason?: string | null,
): Promise<MilestoneDetailResponse> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.lock.post(reason ? { reason } : {});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not lock the milestone."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not lock the milestone.", 0);
	}

	return response.data;
}

/** Unlock the milestone. Owner or admin only. */
export async function unlockMilestone(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	reason?: string | null,
): Promise<MilestoneDetailResponse> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.unlock.post(reason ? { reason } : {});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not unlock the milestone."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not unlock the milestone.", 0);
	}

	return response.data;
}

/**
 * Tick one scope checklist item.
 *
 * Its own endpoint because it is the one milestone write that survives the
 * lock. Returns the updated detail, so the caller can replace its cache.
 */
export async function toggleMilestoneChecklist(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	itemId: string,
	checked: boolean,
): Promise<MilestoneDetailResponse> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.checklist.patch({ itemId, checked });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not update the checklist."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not update the checklist.", 0);
	}

	return response.data;
}

/** One scope section, including its full editor document. */
export async function fetchMilestoneScopeEntry(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	entryId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.scope({ entryId })
		.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the scope section."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the scope section.", 0);
	}

	return response.data;
}

export type MilestoneScopeEntry = Awaited<
	ReturnType<typeof fetchMilestoneScopeEntry>
>;

/** Save the active test or review round, or correct an accepted section. */
export async function updateMilestoneScopeEntry(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	entryId: string,
	input: { title?: string; body?: unknown },
): Promise<MilestoneScopeEntry> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.milestones({ milestoneId })
		.scope({ entryId })
		.patch(input);

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not save the scope section."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not save the scope section.", 0);
	}

	return response.data.scopeEntry;
}
