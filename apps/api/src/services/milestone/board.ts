/**
 * The milestone board read.
 *
 * Why its own module: the board needs every status at once, while the list
 * pages one status at a time. Keeping the ranked read separate means the list
 * query stays a simple keyset page and the board can cap each column without
 * fetching a project's whole history.
 *
 * Two queries serve the whole board:
 *
 * 1. the same per status counts the list uses, over the filtered scope;
 * 2. one ranked read that numbers each status partition and keeps the first
 *    `columnLimit` rows.
 *
 * The ranked read is what makes the board safe at any size. A project with
 * thousands of milestones costs the same as one with a few, because the window
 * is bounded per partition and the scan uses the
 * `(project_id, status, due_date)` index.
 *
 * Used by: `routes/milestones/index.ts`.
 */

import { and, asc, getTableColumns, lte, sql } from "drizzle-orm";
import type { MilestoneStatus } from "../../auth/milestone-permissions";
import { MILESTONE_STATUSES } from "../../auth/milestone-permissions";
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
import { toSummaries } from "./payload";
import type {
	MilestoneBoardColumn,
	MilestoneBoardQuery,
	MilestoneBoardResult,
	MilestoneCounts,
	MilestoneRecord,
} from "./types";

/** The board for one project, grouped into one column per status. */
export async function listMilestoneBoard(
	tenant: TenantContext,
	projectId: string,
	query: MilestoneBoardQuery,
): Promise<MilestoneBoardResult> {
	// Only a due window needs the viewer's local day, so an ordinary board read
	// never pays for the timezone lookup.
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

			/*
			 * The window numbers rows inside each status, ordered the same way a
			 * column reads: nearest due date first, undated work last, and the id
			 * as a stable tiebreaker. The outer filter keeps the first
			 * `columnLimit` rows of every partition in one round trip.
			 */
			const ranked = tx
				.select({
					...getTableColumns(milestone),
					rank: sql<number>`row_number() over (
						partition by ${milestone.status}
						order by ${milestone.dueDate} asc nulls last, ${milestone.id} asc
					)`.as("rank"),
				})
				.from(milestone)
				.where(and(...scope))
				.as("ranked_milestones");

			const rows = await tx
				.select()
				.from(ranked)
				.where(lte(ranked.rank, query.columnLimit))
				.orderBy(
					asc(ranked.status),
					sql`${ranked.dueDate} asc nulls last`,
					asc(ranked.id),
				);

			// Strip the ranking helper and group by status. Order is preserved
			// because the outer query already ordered every partition.
			const byStatus = new Map<MilestoneStatus, MilestoneRecord[]>();

			for (const row of rows) {
				const { rank: _rank, ...record } = row;
				const status = record.status as MilestoneStatus;
				const list = byStatus.get(status) ?? [];

				list.push(record);
				byStatus.set(status, list);
			}

			const records = [...byStatus.values()].flat();
			const summaries = await toSummaries(tx, tenant, records);
			const byId = new Map(summaries.map((summary) => [summary.id, summary]));

			const columns: MilestoneBoardColumn[] = MILESTONE_STATUSES.map(
				(status) => {
					const items = (byStatus.get(status) ?? [])
						.map((record) => byId.get(record.id))
						.filter((summary) => summary !== undefined);
					const total = counts[STATUS_COUNT_KEYS[status]];

					return {
						status,
						total,
						// The column is capped, never silently truncated.
						hasMore: total > items.length,
						items,
					};
				},
			);

			return {
				organizationId: tenant.organizationId,
				projectId,
				viewer: toViewer(tenant, access),
				counts,
				columns,
				columnLimit: query.columnLimit,
			};
		},
	);
}
