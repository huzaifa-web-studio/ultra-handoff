/**
 * Milestone list and detail reads.
 *
 * Why this file: the list and the single detail read are the only read
 * endpoints on the milestone tab. They share the project visibility check, the
 * summary mapping and the viewer capabilities, so they live together.
 *
 * The status filter is applied to the rows and the total, while the counts are
 * computed over the search scope only. That keeps the chip numbers honest while
 * one status is selected, exactly like the projects page.
 *
 * Used by: `routes/milestones.ts`.
 */

import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { ACTIVE_MILESTONE_STATUSES } from "../../auth/milestone-permissions";
import { milestone } from "../../db/schema";
import { withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import { resolveOverviewToday } from "../overview/today";
import { requireProject, toViewer } from "./access";
import {
	EMPTY_MILESTONE_COUNTS,
	milestoneCountsSelect,
	STATUS_COUNT_KEYS,
} from "./counts";
import { milestoneFilterConditions } from "./filters";
import { loadDetail, toSummaries } from "./payload";
import type {
	MilestoneCounts,
	MilestoneDetailResult,
	MilestoneListQuery,
	MilestoneListResult,
} from "./types";

/**
 * The milestone list for one project.
 *
 * The status filter is applied to the rows and the total, while the counts are
 * computed over the search and toolbar scope only. That keeps the chip numbers
 * honest while one status is selected, exactly like the projects page.
 */
export async function listMilestones(
	tenant: TenantContext,
	projectId: string,
	query: MilestoneListQuery,
): Promise<MilestoneListResult> {
	/*
	 * The local day is only needed by a due window. Resolving it before the
	 * transaction keeps the timezone lookup out of the read, and keeps an
	 * ordinary list request free of the extra query.
	 */
	const today =
		query.due === "any" ? null : await resolveOverviewToday(tenant.userId);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProject(tx, tenant, projectId);

			const scope = milestoneFilterConditions(
				tx,
				tenant,
				projectId,
				query,
				today,
			);

			const [countsRow] = await tx
				.select(milestoneCountsSelect())
				.from(milestone)
				.where(and(...scope));

			const counts: MilestoneCounts = countsRow ?? {
				...EMPTY_MILESTONE_COUNTS,
			};

			const total =
				query.status === "all"
					? counts.all
					: query.status === "active"
						? counts.active
						: counts[STATUS_COUNT_KEYS[query.status]];

			const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
			const page = Math.min(Math.max(1, query.page), totalPages);

			const statusFilter =
				query.status === "all"
					? undefined
					: query.status === "active"
						? inArray(milestone.status, [...ACTIVE_MILESTONE_STATUSES])
						: eq(milestone.status, query.status);

			const records = await tx
				.select()
				.from(milestone)
				.where(and(...scope, ...(statusFilter ? [statusFilter] : [])))
				.orderBy(
					...buildOrderBy(query),
					// A stable tiebreaker means paging cannot show a row twice.
					asc(milestone.id),
				)
				.limit(query.pageSize)
				.offset((page - 1) * query.pageSize);

			return {
				organizationId: tenant.organizationId,
				projectId,
				milestones: await toSummaries(tx, tenant, records),
				viewer: toViewer(tenant, access),
				counts,
				page,
				pageSize: query.pageSize,
				total,
				totalPages,
			};
		},
	);
}

/**
 * Build the ordering clause.
 *
 * Due date always sorts nulls last, in both directions, because "no date" is
 * missing information, not the earliest possible date. The direction never
 * reaches SQL as raw user input: only the two parsed literals do.
 */
function buildOrderBy(query: MilestoneListQuery) {
	const direction = query.direction === "asc" ? "asc" : "desc";
	const dir = sql.raw(direction);

	if (query.sort === "dueDate") {
		return [sql`${milestone.dueDate} ${dir} nulls last`];
	}

	if (query.sort === "title") {
		return [sql`lower(${milestone.title}) ${dir}`];
	}

	return [sql`${milestone.createdAt} ${dir}`];
}

/** One milestone with the full editor document. */
export async function getMilestone(
	tenant: TenantContext,
	projectId: string,
	milestoneId: string,
): Promise<MilestoneDetailResult> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProject(tx, tenant, projectId);

			return loadDetail(tx, tenant, projectId, milestoneId, access);
		},
	);
}
