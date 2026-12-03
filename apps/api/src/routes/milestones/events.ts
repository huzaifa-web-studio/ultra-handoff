/**
 * Milestone realtime publishers.
 *
 * Why this file: every write handler broadcasts the same event shapes, so the
 * publishers and the list query parser live together.
 *
 * Used by: `routes/milestones/index.ts`.
 */

import {
	MILESTONE_ASSIGNEE_FILTER_MAX,
	MILESTONE_PHASE_FILTER_MAX,
	MILESTONE_PHASE_MAX,
	MILESTONE_PHASE_MIN,
	MILESTONE_TAG_FILTER_MAX,
	MILESTONE_VERSION_FILTER_MAX,
	MILESTONE_VERSION_MAX,
	MILESTONE_VERSION_PATTERN,
} from "../../auth/milestone-permissions";
import { publishRealtimeEvent } from "../../realtime";
import {
	type CommentRealtimePayload,
	type MilestoneChangedField,
	type MilestoneCreatedPayload,
	type MilestoneDeletedPayload,
	type MilestoneScopeChangedPayload,
	type MilestoneTagsChangedPayload,
	type MilestoneUpdatedPayload,
	toRealtimeMilestone,
} from "../../realtime/events";
import type {
	MilestoneBoardQuery,
	MilestoneDueFilter,
	MilestoneListQuery,
	MilestoneScopeFilters,
	MilestoneSummary,
	MilestoneTimelineComment,
} from "../../services/milestone";
import {
	MILESTONE_DUE_FILTERS,
	MILESTONE_FILTERS,
	MILESTONE_SORTS,
} from "./schemas";

/** The raw query fields the shared toolbar can send. */
type MilestoneFilterQuery = {
	search?: string;
	assignee?: string;
	mine?: string;
	due?: string;
	locked?: string;
	/** Comma separated delivery phase numbers. */
	phase?: string;
	/** Comma separated exact version labels. */
	version?: string;
	/** Comma separated project tag ids. */
	tag?: string;
};

/**
 * Parse the filters the list and the board share.
 *
 * Every value is clamped here instead of trusted, so a hand edited URL can
 * never widen a read or send an unbounded assignee list into SQL.
 */
function parseScopeFilters(query: MilestoneFilterQuery): MilestoneScopeFilters {
	const due = (MILESTONE_DUE_FILTERS as readonly string[]).includes(
		query.due ?? "",
	)
		? (query.due as MilestoneDueFilter)
		: "any";

	const assigneeUserIds = [
		...new Set(
			(query.assignee ?? "")
				.split(",")
				.map((id) => id.trim())
				.filter((id) => id.length > 0 && id.length <= 64),
		),
	].slice(0, MILESTONE_ASSIGNEE_FILTER_MAX);

	const locked =
		query.locked === "true" ? true : query.locked === "false" ? false : null;

	// Phase values are whole numbers in the product range. Anything else is
	// ignored instead of turning into a SQL cast error.
	const phaseNumbers = [
		...new Set(
			(query.phase ?? "")
				.split(",")
				.map((value) => value.trim())
				.filter((value) => /^\d+$/.test(value))
				.map((value) => Number.parseInt(value, 10))
				.filter(
					(value) =>
						Number.isInteger(value) &&
						value >= MILESTONE_PHASE_MIN &&
						value <= MILESTONE_PHASE_MAX,
				),
		),
	].slice(0, MILESTONE_PHASE_FILTER_MAX);

	// Versions are exact labels. The same shape the write validator accepts is
	// used here, so a hand edited URL cannot smuggle in an arbitrary string.
	const versions = [
		...new Set(
			(query.version ?? "")
				.split(",")
				.map((value) => value.trim())
				.filter(
					(value) =>
						value.length > 0 &&
						value.length <= MILESTONE_VERSION_MAX &&
						MILESTONE_VERSION_PATTERN.test(value),
				),
		),
	].slice(0, MILESTONE_VERSION_FILTER_MAX);

	const tagIds = [
		...new Set(
			(query.tag ?? "")
				.split(",")
				.map((id) => id.trim())
				.filter((id) => id.length > 0 && id.length <= 64),
		),
	].slice(0, MILESTONE_TAG_FILTER_MAX);

	return {
		search: (query.search ?? "").slice(0, 100),
		assigneeUserIds,
		mine: query.mine === "true",
		due,
		locked,
		phaseNumbers,
		versions,
		tagIds,
	};
}

export function parseMilestoneQuery(
	query: MilestoneFilterQuery & {
		status?: string;
		sort?: string;
		direction?: string;
		page?: string;
		pageSize?: string;
	},
): MilestoneListQuery {
	const status = (MILESTONE_FILTERS as readonly string[]).includes(
		query.status ?? "",
	)
		? (query.status as MilestoneListQuery["status"])
		: "active";

	const sort = (MILESTONE_SORTS as readonly string[]).includes(query.sort ?? "")
		? (query.sort as MilestoneListQuery["sort"])
		: "dueDate";

	const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
	const pageSize = Math.min(
		50,
		Math.max(10, Number.parseInt(query.pageSize ?? "25", 10) || 25),
	);

	return {
		...parseScopeFilters(query),
		status,
		sort,
		direction: query.direction === "desc" ? "desc" : "asc",
		page,
		pageSize,
	};
}

/**
 * Parse the board query.
 *
 * The board always reads every status, so the status filter is absent on
 * purpose: the columns are the statuses. The column cap is clamped so a single
 * request can never pull an unbounded project history.
 */
export function parseMilestoneBoardQuery(
	query: MilestoneFilterQuery & { limit?: string },
): MilestoneBoardQuery {
	const columnLimit = Math.min(
		100,
		Math.max(10, Number.parseInt(query.limit ?? "50", 10) || 50),
	);

	return {
		...parseScopeFilters(query),
		columnLimit,
	};
}

/**
 * Publish a milestone change.
 *
 * Why the routes and not the service: each helper needs the project id from the
 * URL, and a realtime failure must never turn a successful save into an error.
 * `publishRealtimeEvent` never rejects, so these are fire and forget.
 */
export function publishMilestoneCreated(
	projectId: string,
	milestone: MilestoneSummary,
): void {
	const payload: MilestoneCreatedPayload = {
		milestone: toRealtimeMilestone(milestone),
	};

	void publishRealtimeEvent(projectId, "milestone.created", payload).catch(
		() => undefined,
	);
}

export function publishMilestoneUpdated(
	projectId: string,
	milestone: MilestoneSummary,
	changed: MilestoneChangedField[],
	timeline: MilestoneTimelineComment[],
): void {
	const payload: MilestoneUpdatedPayload = {
		milestone: toRealtimeMilestone(milestone),
		changed,
	};

	void publishRealtimeEvent(projectId, "milestone.updated", payload).catch(
		() => undefined,
	);

	// Activity rows ride the comment channel, so the discussion shows the status
	// and date changes without a refetch. An event is not a message, so the
	// visible comment count is left alone.
	for (const comment of timeline) {
		const commentPayload: CommentRealtimePayload = {
			milestoneId: milestone.id,
			comment: { ...comment, reactions: [] },
			total: null,
		};

		void publishRealtimeEvent(
			projectId,
			"comment.created",
			commentPayload,
		).catch(() => undefined);
	}
}

export function publishMilestoneDeleted(
	projectId: string,
	milestoneId: string,
): void {
	const payload: MilestoneDeletedPayload = { milestoneId };

	void publishRealtimeEvent(projectId, "milestone.deleted", payload).catch(
		() => undefined,
	);
}

/**
 * Tell open milestone surfaces that the project tag catalog changed.
 *
 * Deliberately one project scoped frame with no tag payload: the client
 * refetches the catalog and the milestone rows, so a rename, recolour and
 * delete all converge on the canonical state.
 */
export function publishMilestoneTagsChanged(projectId: string): void {
	const payload: MilestoneTagsChangedPayload = { projectId };

	void publishRealtimeEvent(projectId, "milestone.tags.changed", payload).catch(
		() => undefined,
	);
}

/**
 * Tell open panes that one scope section changed.
 *
 * Deliberately lighter than a milestone update: the payload carries ids only,
 * so a reader fetches the one body it is looking at instead of the whole
 * detail. The section body never travels on the realtime channel.
 */
export function publishScopeChanged(
	projectId: string,
	milestoneId: string,
	entryId: string,
	updatedBy: string,
): void {
	const payload: MilestoneScopeChangedPayload = {
		milestoneId,
		entryId,
		updatedBy,
	};

	void publishRealtimeEvent(
		projectId,
		"milestone.scope.changed",
		payload,
	).catch(() => undefined);
}
