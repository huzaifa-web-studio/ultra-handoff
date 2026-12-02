/**
 * Workspace dashboard read.
 *
 * Why one service: the dashboard is a personal view of the workspace. It needs
 * the caller's visible projects, their open assignments, and a few honest
 * counts, all scoped by the same visibility rule the project list uses. Doing
 * it here keeps the route thin and stops the browser from re-implementing
 * access rules.
 *
 * Every list is capped in SQL and paired with a real total, so a card can say
 * "showing 8 of 23" instead of pretending a truncated list is complete.
 *
 * Used by: `routes/overview.ts`.
 */

import {
	and,
	asc,
	desc,
	eq,
	gte,
	inArray,
	isNotNull,
	isNull,
	sql,
} from "drizzle-orm";

import { ACTIVE_MILESTONE_STATUSES } from "../../auth/milestone-permissions";
import {
	canCreateProject,
	effectiveProjectRole,
} from "../../auth/project-permissions";
import {
	changeRequest,
	milestone,
	milestoneAssignee,
	project,
	projectMember,
} from "../../db/schema";
import { withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import {
	myProjectRoleSql,
	pinnedProjectSql,
	projectVisibility,
} from "../project";
import { resolveOverviewToday } from "./today";
import type {
	OverviewAssignment,
	OverviewProject,
	OverviewProjectMilestones,
	OverviewUpcoming,
	WorkspaceOverview,
} from "./types";

/** Projects the dashboard shows before the "All projects" link takes over. */
const PROJECT_LIMIT = 8;

/** Open assignments the dashboard returns. The card expands in place. */
const ASSIGNMENT_LIMIT = 20;

/** Upcoming milestones the dashboard shows in the small card. */
const UPCOMING_LIMIT = 5;

/** The active statuses as a bound list, built once from the allowlist. */
const ACTIVE_STATUSES = [...ACTIVE_MILESTONE_STATUSES];

/**
 * The same list as a SQL literal.
 *
 * Why a literal instead of `inArray`: the filter clauses below are conditional
 * aggregates (`count(*) filter (where ...)`), which cannot take a Drizzle
 * condition object. The values come from the allowlist constant, never from a
 * request.
 */
const ACTIVE_STATUS_SQL = sql.raw(
	ACTIVE_STATUSES.map((status) => `'${status}'`).join(", "),
);

/** Empty milestone totals for a project with no rows. */
function emptyProjectMilestones(): OverviewProjectMilestones {
	return {
		total: 0,
		done: 0,
		open: 0,
		overdue: 0,
		blocked: 0,
		cancelled: 0,
	};
}

/**
 * Build the workspace dashboard for the current caller.
 *
 * Visibility comes from `projectVisibility`, so an organization owner sees
 * every project and everyone else sees the projects they belong to. The counts
 * are computed over that same scope, never over the capped page.
 */
export async function getWorkspaceOverview(
	tenant: TenantContext,
): Promise<WorkspaceOverview> {
	const today = await resolveOverviewToday(tenant.userId);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const visibility = projectVisibility(tx, tenant);
			const projectScope = [
				eq(project.organizationId, tenant.organizationId),
				visibility,
			];

			// Project totals include archived work, because the page still
			// links to it. The card itself only lists active projects.
			const [projectCounts] = await tx
				.select({
					all: sql<number>`count(*)`.mapWith(Number),
					active:
						sql<number>`count(*) filter (where ${project.archivedAt} is null)`.mapWith(
							Number,
						),
					archived:
						sql<number>`count(*) filter (where ${project.archivedAt} is not null)`.mapWith(
							Number,
						),
				})
				.from(project)
				.where(and(...projectScope));

			const memberCount = sql<number>`(select count(*) from project_member pm
				where pm.project_id = "project"."id")`.mapWith(Number);

			const rows = await tx
				.select({
					id: project.id,
					name: project.name,
					slug: project.slug,
					logo: project.logo,
					avatarKind: project.avatarKind,
					avatarIcon: project.avatarIcon,
					avatarEmoji: project.avatarEmoji,
					avatarColor: project.avatarColor,
					updatedAt: project.updatedAt,
					myRole: myProjectRoleSql(tenant),
					memberCount,
					pinned: pinnedProjectSql(tenant),
				})
				.from(project)
				.where(and(...projectScope, isNull(project.archivedAt)))
				// A pin is an explicit choice, so pinned work leads. Updated
				// order then keeps the most recently touched projects close.
				.orderBy(
					desc(pinnedProjectSql(tenant)),
					desc(project.updatedAt),
					asc(project.id),
				)
				.limit(PROJECT_LIMIT);

			const projectIds = rows.map((row) => row.id);

			// One grouped read for every project card, instead of one query per
			// project. A card with no milestones simply has no row here.
			const milestoneRows = projectIds.length
				? await tx
						.select({
							projectId: milestone.projectId,
							total: sql<number>`count(*)`.mapWith(Number),
							done: sql<number>`count(*) filter (where ${milestone.status} = 'done')`.mapWith(
								Number,
							),
							open: sql<number>`count(*) filter (where ${milestone.status} in (${ACTIVE_STATUS_SQL}))`.mapWith(
								Number,
							),
							overdue:
								sql<number>`count(*) filter (where ${milestone.status} in (${ACTIVE_STATUS_SQL}) and ${milestone.dueDate} is not null and ${milestone.dueDate} < ${today})`.mapWith(
									Number,
								),
							blocked:
								sql<number>`count(*) filter (where ${milestone.status} = 'blocked')`.mapWith(
									Number,
								),
							cancelled:
								sql<number>`count(*) filter (where ${milestone.status} = 'cancelled')`.mapWith(
									Number,
								),
						})
						.from(milestone)
						.where(
							and(
								eq(milestone.organizationId, tenant.organizationId),
								inArray(milestone.projectId, projectIds),
							),
						)
						.groupBy(milestone.projectId)
				: [];

			const milestoneByProject = new Map(
				milestoneRows.map((row) => [row.projectId, row]),
			);

			const projects: OverviewProject[] = rows.map((row) => {
				const totals = milestoneByProject.get(row.id);

				return {
					id: row.id,
					name: row.name,
					slug: row.slug,
					logo: row.logo,
					avatarKind: row.avatarKind,
					avatarIcon: row.avatarIcon,
					avatarEmoji: row.avatarEmoji,
					avatarColor: row.avatarColor,
					myRole: effectiveProjectRole(tenant.role, row.myRole) ?? "member",
					memberCount: Number(row.memberCount ?? 0),
					pinned: Boolean(row.pinned),
					updatedAt: row.updatedAt.toISOString(),
					milestones: totals
						? {
								total: totals.total,
								done: totals.done,
								open: totals.open,
								overdue: totals.overdue,
								blocked: totals.blocked,
								cancelled: totals.cancelled,
							}
						: emptyProjectMilestones(),
				};
			});

			/*
			 * "My work" is the milestones assigned to the caller, through their
			 * project membership row. An organization owner without a
			 * membership row is not assignable, which is why the join is on
			 * `project_member` rather than a user id.
			 */
			const assignedToMe = and(
				eq(milestoneAssignee.organizationId, tenant.organizationId),
				eq(projectMember.userId, tenant.userId),
				eq(milestone.organizationId, tenant.organizationId),
				inArray(milestone.status, ACTIVE_STATUSES),
				isNull(project.archivedAt),
				visibility,
			);

			const [assignmentCounts] = await tx
				.select({
					total: sql<number>`count(*)`.mapWith(Number),
					overdue:
						sql<number>`count(*) filter (where ${milestone.status} in (${ACTIVE_STATUS_SQL}) and ${milestone.dueDate} is not null and ${milestone.dueDate} < ${today})`.mapWith(
							Number,
						),
					blocked:
						sql<number>`count(*) filter (where ${milestone.status} = 'blocked')`.mapWith(
							Number,
						),
				})
				.from(milestoneAssignee)
				.innerJoin(
					projectMember,
					eq(milestoneAssignee.projectMemberId, projectMember.id),
				)
				.innerJoin(milestone, eq(milestoneAssignee.milestoneId, milestone.id))
				.innerJoin(project, eq(milestone.projectId, project.id))
				.where(assignedToMe);

			const assignmentRows = await tx
				.select({
					id: milestone.id,
					title: milestone.title,
					status: milestone.status,
					dueDate: milestone.dueDate,
					projectId: project.id,
					projectName: project.name,
					projectSlug: project.slug,
				})
				.from(milestoneAssignee)
				.innerJoin(
					projectMember,
					eq(milestoneAssignee.projectMemberId, projectMember.id),
				)
				.innerJoin(milestone, eq(milestoneAssignee.milestoneId, milestone.id))
				.innerJoin(project, eq(milestone.projectId, project.id))
				.where(assignedToMe)
				// Overdue first, then the nearest due date, then undated work.
				.orderBy(
					desc(
						sql`(${milestone.dueDate} is not null and ${milestone.dueDate} < ${today})`,
					),
					sql`${milestone.dueDate} asc nulls last`,
					desc(milestone.updatedAt),
					asc(milestone.id),
				)
				.limit(ASSIGNMENT_LIMIT);

			const assignments: OverviewAssignment[] = assignmentRows.map((row) => ({
				id: row.id,
				title: row.title,
				status: row.status as OverviewAssignment["status"],
				dueDate: row.dueDate,
				projectId: row.projectId,
				projectName: row.projectName,
				projectSlug: row.projectSlug,
			}));

			/*
			 * Upcoming work across every visible active project, not only the
			 * caller's own assignments. This is the "what is landing soon"
			 * answer, so it starts at today and ignores anything undated.
			 */
			const upcomingWhere = and(
				eq(milestone.organizationId, tenant.organizationId),
				inArray(milestone.status, ACTIVE_STATUSES),
				isNotNull(milestone.dueDate),
				gte(milestone.dueDate, today),
				isNull(project.archivedAt),
				visibility,
			);

			const upcomingRows = await tx
				.select({
					id: milestone.id,
					title: milestone.title,
					status: milestone.status,
					dueDate: milestone.dueDate,
					projectName: project.name,
					projectSlug: project.slug,
				})
				.from(milestone)
				.innerJoin(project, eq(milestone.projectId, project.id))
				.where(upcomingWhere)
				.orderBy(asc(milestone.dueDate), asc(milestone.id))
				.limit(UPCOMING_LIMIT);

			// The card shows a capped list, so it needs the real total. Without
			// it the badge would claim the visible rows are all the work.
			const [upcomingCount] = await tx
				.select({ total: sql<number>`count(*)`.mapWith(Number) })
				.from(milestone)
				.innerJoin(project, eq(milestone.projectId, project.id))
				.where(upcomingWhere);

			const upcomingTotal = upcomingCount?.total ?? 0;

			const upcoming: OverviewUpcoming[] = upcomingRows.map((row) => ({
				id: row.id,
				title: row.title,
				status: row.status as OverviewUpcoming["status"],
				dueDate: row.dueDate,
				projectName: row.projectName,
				projectSlug: row.projectSlug,
			}));

			// Workspace wide counts over every visible active project. Archived
			// work is read only, so it is not part of "what needs attention".
			const [milestoneCounts] = await tx
				.select({
					total: sql<number>`count(*)`.mapWith(Number),
					open: sql<number>`count(*) filter (where ${milestone.status} in (${ACTIVE_STATUS_SQL}))`.mapWith(
						Number,
					),
					done: sql<number>`count(*) filter (where ${milestone.status} = 'done')`.mapWith(
						Number,
					),
					overdue:
						sql<number>`count(*) filter (where ${milestone.status} in (${ACTIVE_STATUS_SQL}) and ${milestone.dueDate} is not null and ${milestone.dueDate} < ${today})`.mapWith(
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
				})
				.from(milestone)
				.innerJoin(project, eq(milestone.projectId, project.id))
				.where(
					and(
						eq(milestone.organizationId, tenant.organizationId),
						isNull(project.archivedAt),
						visibility,
					),
				);

			const [changeRequestCounts] = await tx
				.select({ open: sql<number>`count(*)`.mapWith(Number) })
				.from(changeRequest)
				.innerJoin(project, eq(changeRequest.projectId, project.id))
				.where(
					and(
						eq(changeRequest.organizationId, tenant.organizationId),
						eq(changeRequest.status, "open"),
						isNull(project.archivedAt),
						visibility,
					),
				);

			const totalAssignments = assignmentCounts?.total ?? 0;

			return {
				today,
				viewer: {
					organizationRole: tenant.role,
					canCreateProject: canCreateProject(tenant.role),
				},
				counts: {
					projects: {
						total: projectCounts?.all ?? 0,
						active: projectCounts?.active ?? 0,
						archived: projectCounts?.archived ?? 0,
					},
					milestones: milestoneCounts ?? {
						total: 0,
						open: 0,
						done: 0,
						overdue: 0,
						inReview: 0,
						blocked: 0,
					},
					mine: {
						open: totalAssignments,
						overdue: assignmentCounts?.overdue ?? 0,
						blocked: assignmentCounts?.blocked ?? 0,
					},
					changeRequests: {
						open: changeRequestCounts?.open ?? 0,
					},
				},
				projects,
				assignments: {
					items: assignments,
					total: totalAssignments,
					hasMore: totalAssignments > assignments.length,
				},
				upcoming: {
					items: upcoming,
					total: upcomingTotal,
					hasMore: upcomingTotal > upcoming.length,
				},
			};
		},
	);
}
