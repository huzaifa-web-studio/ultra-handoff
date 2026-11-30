/**
 * Milestone status counts.
 *
 * Why this file: the milestone list and the project overview both need the same
 * per status totals. Keeping the select and the empty value here means a new
 * status only has to be added once, and the two surfaces cannot drift apart.
 *
 * The counts are always computed over a caller supplied scope, never over the
 * filtered rows, so a chip number stays honest while one status is selected.
 *
 * Used by: `list.ts` and `services/overview/project.ts`.
 */

import { sql } from "drizzle-orm";

import type { MilestoneStatus } from "../../auth/milestone-permissions";
import { ACTIVE_MILESTONE_STATUSES } from "../../auth/milestone-permissions";
import { milestone } from "../../db/schema";
import type { MilestoneCounts } from "./types";

/**
 * Which counts key each status maps to.
 *
 * Shared with the list so the total for one selected status is read from the
 * same map that produced the counts.
 */
export const STATUS_COUNT_KEYS: Record<MilestoneStatus, keyof MilestoneCounts> =
	{
		todo: "todo",
		in_development: "inDevelopment",
		in_testing: "inTesting",
		ready: "ready",
		in_review: "inReview",
		blocked: "blocked",
		done: "done",
		cancelled: "cancelled",
	};

/** The status list as a SQL literal list, built once from the allowlist. */
const ACTIVE_STATUS_SQL = ACTIVE_MILESTONE_STATUSES.map(
	(status) => `'${status}'`,
).join(", ");

/**
 * The count select for one milestone scope.
 *
 * Returned as an object so callers can spread it into their own select and
 * keep the scope and ordering clauses they already own.
 */
export function milestoneCountsSelect() {
	return {
		all: sql<number>`count(*)`.mapWith(Number),
		active:
			sql<number>`count(*) filter (where ${milestone.status} in (${sql.raw(ACTIVE_STATUS_SQL)}))`.mapWith(
				Number,
			),
		todo: sql<number>`count(*) filter (where ${milestone.status} = 'todo')`.mapWith(
			Number,
		),
		inDevelopment:
			sql<number>`count(*) filter (where ${milestone.status} = 'in_development')`.mapWith(
				Number,
			),
		inTesting:
			sql<number>`count(*) filter (where ${milestone.status} = 'in_testing')`.mapWith(
				Number,
			),
		ready:
			sql<number>`count(*) filter (where ${milestone.status} = 'ready')`.mapWith(
				Number,
			),
		inReview:
			sql<number>`count(*) filter (where ${milestone.status} = 'in_review')`.mapWith(
				Number,
			),
		blocked:
			sql<number>`count(*) filter (where ${milestone.status} = 'blocked')`.mapWith(
				Number,
			),
		done: sql<number>`count(*) filter (where ${milestone.status} = 'done')`.mapWith(
			Number,
		),
		cancelled:
			sql<number>`count(*) filter (where ${milestone.status} = 'cancelled')`.mapWith(
				Number,
			),
	};
}

/** The zero value used when a scope has no rows. */
export const EMPTY_MILESTONE_COUNTS: MilestoneCounts = {
	all: 0,
	active: 0,
	todo: 0,
	inDevelopment: 0,
	inTesting: 0,
	ready: 0,
	inReview: 0,
	blocked: 0,
	done: 0,
	cancelled: 0,
};
