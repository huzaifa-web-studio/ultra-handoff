/**
 * Project overview read.
 *
 * Why one service: the Overview tab needs the milestone totals, the next due
 * work, the viewer's own assignments and a short comment preview. All four are
 * project scoped and share the same visibility check, so they belong together.
 *
 * Project identity, members and capabilities are not returned here. The
 * workspace layout already loads them, and the browser reuses that cached
 * response, so this payload stays focused on what the tab adds.
 *
 * Used by: `routes/overview.ts`.
 */

import {
	and,
	asc,
	desc,
	eq,
	exists,
	isNotNull,
	isNull,
	sql,
} from "drizzle-orm";

import { ACTIVE_MILESTONE_STATUSES } from "../../auth/milestone-permissions";
import {
	changeRequest,
	comment,
	milestone,
	milestoneAssignee,
	projectMember,
} from "../../db/schema";
import { withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import {
	EMPTY_MILESTONE_COUNTS,
	milestoneCountsSelect,
	requireProject,
	toSummaries,
} from "../milestone";
import { loadUserMap } from "../project";
import { resolveOverviewToday } from "./today";
import type { ProjectOverview, ProjectOverviewComment } from "./types";

/** Milestones the Next up card shows. */
const NEXT_LIMIT = 10;

/** The viewer's own milestones the card can expand to. */
const MY_LIMIT = 10;

/** Recent comments the card shows. */
const COMMENT_LIMIT = 8;

/** Longest comment preview kept in the payload. */
const PREVIEW_MAX = 180;

/**
 * The active statuses as a SQL literal.
 *
 * Built once from the allowlist, never from request input. Used in the
 * conditional filters where a Drizzle condition object cannot be passed.
 */
const ACTIVE_STATUS_SQL = sql.raw(
	ACTIVE_MILESTONE_STATUSES.map((status) => `'${status}'`).join(", "),
);

/** Collapse whitespace and cap the preview, so a long body stays one card row. */
function toPreview(text: string): string {
	const clean = text.replace(/\s+/g, " ").trim();

	if (clean.length <= PREVIEW_MAX) return clean;

	return `${clean.slice(0, PREVIEW_MAX).trimEnd()}...`;
}

/**
 * Build the Overview tab payload for one project.
 *
 * Visibility is proved by `requireProject`, so a caller who cannot open the
 * project gets a 404 instead of counts for work they should not see.
 */
export async function getProjectOverview(
	tenant: TenantContext,
	projectId: string,
): Promise<ProjectOverview> {
	const today = await resolveOverviewToday(tenant.userId);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			await requireProject(tx, tenant, projectId);

			const scope = [
				eq(milestone.organizationId, tenant.organizationId),
				eq(milestone.projectId, projectId),
			];

			const [countsRow] = await tx
				.select(milestoneCountsSelect())
				.from(milestone)
				.where(and(...scope));

			const [changeRequestCounts] = await tx
				.select({ open: sql<number>`count(*)`.mapWith(Number) })
				.from(changeRequest)
				.where(
					and(
						eq(changeRequest.organizationId, tenant.organizationId),
						eq(changeRequest.projectId, projectId),
						eq(changeRequest.status, "open"),
					),
				);

			/*
			 * "Assigned to me" is an exists subquery rather than a join, so the
			 * outer select still returns a plain milestone record that
			 * `toSummaries` already knows how to map.
			 */
			const assignedToMe = exists(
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
							eq(projectMember.userId, tenant.userId),
						),
					),
			);

			const [myCount] = await tx
				.select({ total: sql<number>`count(*)`.mapWith(Number) })
				.from(milestone)
				.where(and(...scope, inActiveStatuses(), assignedToMe));

			// Next up is the nearest scheduled work, so an undated milestone is
			// not a candidate. It still counts in the progress card.
			const nextRecords = await tx
				.select()
				.from(milestone)
				.where(and(...scope, inActiveStatuses(), isNotNull(milestone.dueDate)))
				.orderBy(asc(milestone.dueDate), asc(milestone.id))
				.limit(NEXT_LIMIT);

			const myRecords = await tx
				.select()
				.from(milestone)
				.where(and(...scope, inActiveStatuses(), assignedToMe))
				.orderBy(
					sql`${milestone.dueDate} asc nulls last`,
					desc(milestone.updatedAt),
					asc(milestone.id),
				)
				.limit(MY_LIMIT);

			// A comment is a person's message. System events stay on the
			// milestone timeline, where they have their own presentation.
			const commentRows = await tx
				.select({
					id: comment.id,
					bodyText: comment.bodyText,
					createdAt: comment.createdAt,
					authorId: comment.authorId,
					milestoneId: milestone.id,
					milestoneTitle: milestone.title,
				})
				.from(comment)
				.innerJoin(milestone, eq(comment.milestoneId, milestone.id))
				.where(
					and(
						eq(comment.organizationId, tenant.organizationId),
						eq(milestone.projectId, projectId),
						eq(comment.kind, "comment"),
						isNull(comment.deletedAt),
					),
				)
				.orderBy(desc(comment.createdAt), desc(comment.id))
				.limit(COMMENT_LIMIT);

			const authorIds = [
				...new Set(
					commentRows
						.map((row) => row.authorId)
						.filter((id): id is string => Boolean(id)),
				),
			];
			const people = await loadUserMap(authorIds);

			const recentComments: ProjectOverviewComment[] = commentRows.map(
				(row) => {
					const person = row.authorId ? people.get(row.authorId) : undefined;

					return {
						id: row.id,
						preview: toPreview(row.bodyText),
						createdAt: row.createdAt.toISOString(),
						author: row.authorId
							? {
									id: row.authorId,
									name: person?.name || person?.email || "Former member",
									image: person?.image ?? null,
								}
							: null,
						milestone: {
							id: row.milestoneId,
							title: row.milestoneTitle,
						},
					};
				},
			);

			const myTotal = myCount?.total ?? 0;

			return {
				today,
				counts: {
					milestones: countsRow ?? { ...EMPTY_MILESTONE_COUNTS },
					changeRequests: { open: changeRequestCounts?.open ?? 0 },
					mine: { open: myTotal },
				},
				nextMilestones: await toSummaries(tx, tenant, nextRecords),
				myMilestones: {
					items: await toSummaries(tx, tenant, myRecords),
					total: myTotal,
					hasMore: myTotal > myRecords.length,
				},
				recentComments,
			};
		},
	);
}

/**
 * The active status filter.
 *
 * A helper keeps the three read sites identical and makes the allowlist the
 * only source of truth.
 */
function inActiveStatuses() {
	return sql`${milestone.status} in (${ACTIVE_STATUS_SQL})`;
}
