/**
 * Milestone filter conditions.
 *
 * Why this file: the list and the board read the same toolbar, so a search, an
 * assignee, a due window or a lock filter has to produce identical SQL on both.
 * Building the conditions once also keeps the counts honest, because the totals
 * are computed over exactly the same scope as the rows.
 *
 * Every filter is server side and index backed. In particular the assignee
 * filter is an `exists` subquery rather than a join, so the outer select still
 * returns plain milestone rows that `toSummaries` already knows how to map, and
 * so a milestone with several assignees is never duplicated.
 *
 * Used by: `list.ts` and `board.ts`.
 */

import {
	and,
	eq,
	exists,
	gte,
	ilike,
	inArray,
	isNotNull,
	isNull,
	lt,
	lte,
	or,
	sql,
} from "drizzle-orm";

import { ACTIVE_MILESTONE_STATUSES } from "../../auth/milestone-permissions";
import {
	milestone,
	milestoneAssignee,
	milestoneTagAssignment,
	projectMember,
} from "../../db/schema";
import type { TenantTx } from "../../db/tenant";
import { escapeLike } from "../../lib/query";
import type { TenantContext } from "../../middleware/tenant";
import type { MilestoneScopeFilters } from "./types";

/**
 * Add whole days to a `YYYY-MM-DD` day.
 *
 * Day arithmetic in UTC keeps the result independent of the server timezone.
 * The input has already been validated as a real day by the caller.
 */
function addDays(day: string, days: number): string {
	const date = new Date(`${day}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() + days);

	return date.toISOString().slice(0, 10);
}

/** A bound list of active statuses, built once from the allowlist. */
const ACTIVE_STATUSES = [...ACTIVE_MILESTONE_STATUSES];

/**
 * Build every condition the toolbar can add.
 *
 * `today` is the viewer's local day, resolved by the caller only when a due
 * filter is set, so an ordinary read never pays for the timezone lookup.
 */
export function milestoneFilterConditions(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	filters: MilestoneScopeFilters,
	today: string | null,
) {
	const conditions = [
		eq(milestone.organizationId, tenant.organizationId),
		eq(milestone.projectId, projectId),
	];

	const search = filters.search.trim();

	if (search.length > 0) {
		/*
		 * Title and reference. Descriptions are long, project scoped and not
		 * worth a trigram index for a list search, so they are not matched
		 * here. Matching the reference is what makes the short id useful: a
		 * pasted `HND-4KQ7M` finds its milestone immediately.
		 */
		const pattern = `%${escapeLike(search)}%`;
		const titleMatch = ilike(milestone.title, pattern);
		const referenceMatch = ilike(milestone.reference, pattern);

		conditions.push(or(titleMatch, referenceMatch) ?? titleMatch);
	}

	/*
	 * "Mine" is merged into the assignee set rather than sent by the browser,
	 * so the caller can never claim somebody else's id as their own. Selecting
	 * people and "Assigned to me" together means either, which is the only
	 * reading that does not silently ignore one of the two controls.
	 */
	const assigneeUserIds = [
		...new Set([
			...filters.assigneeUserIds,
			...(filters.mine ? [tenant.userId] : []),
		]),
	];

	if (assigneeUserIds.length > 0) {
		conditions.push(
			exists(
				tx
					.select({ one: sql`1` })
					.from(milestoneAssignee)
					.innerJoin(
						projectMember,
						eq(milestoneAssignee.projectMemberId, projectMember.id),
					)
					.where(
						and(
							eq(milestoneAssignee.organizationId, tenant.organizationId),
							eq(milestoneAssignee.milestoneId, milestone.id),
							inArray(projectMember.userId, assigneeUserIds),
						),
					),
			),
		);
	}

	if (filters.due !== "any" && today !== null) {
		if (filters.due === "none") {
			conditions.push(isNull(milestone.dueDate));
		} else if (filters.due === "overdue") {
			// Closed work is never overdue: the date stopped mattering when the
			// milestone was finished or abandoned.
			conditions.push(lt(milestone.dueDate, today));
			conditions.push(inArray(milestone.status, ACTIVE_STATUSES));
		} else if (filters.due === "today") {
			conditions.push(eq(milestone.dueDate, today));
		} else {
			const days = filters.due === "week" ? 7 : 30;
			conditions.push(gte(milestone.dueDate, today));
			conditions.push(lte(milestone.dueDate, addDays(today, days)));
		}
	}

	if (filters.locked === true) conditions.push(isNotNull(milestone.lockedAt));
	if (filters.locked === false) conditions.push(isNull(milestone.lockedAt));

	// One selected phase matches any of the selected numbers.
	if (filters.phaseNumbers.length > 0) {
		conditions.push(inArray(milestone.phaseNumber, filters.phaseNumbers));
	}

	// Versions are exact labels, chosen from the project facets.
	if (filters.versions.length > 0) {
		conditions.push(inArray(milestone.version, filters.versions));
	}

	// Tags use a correlated exists, exactly like assignees, so a milestone
	// with several matching tags is never duplicated in the outer select.
	if (filters.tagIds.length > 0) {
		conditions.push(
			exists(
				tx
					.select({ one: sql`1` })
					.from(milestoneTagAssignment)
					.where(
						and(
							eq(milestoneTagAssignment.organizationId, tenant.organizationId),
							eq(milestoneTagAssignment.milestoneId, milestone.id),
							inArray(milestoneTagAssignment.tagId, filters.tagIds),
						),
					),
			),
		);
	}

	return conditions;
}
