/**
 * Overview service integration tests.
 *
 * Why this file: the dashboard and the project Overview tab are read models
 * that combine visibility, counts, caps and dates. A unit test cannot prove the
 * SQL scoping, so these cases run against the throwaway test database with an
 * owner, a member, a client, an archived project, a hidden project, an empty
 * project and a second organization.
 *
 * The suite is skipped unless `TEST_DATABASE=1` and the URL ends in
 * `/app_test`, exactly like the tenant boundary suites. Seed data is written
 * through the privileged client so RLS does not block setup.
 *
 * Used by: `bun run test:db` (apps/api).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";

import { adminDb } from "../db";
import { member, organization, user } from "../db/auth-schema";
import {
	changeRequest,
	comment,
	milestone,
	milestoneAssignee,
	project,
	projectMember,
} from "../db/schema";
import type { TenantContext } from "../middleware/tenant";
import { getProjectOverview, getWorkspaceOverview } from "./overview";

const enabled =
	process.env.TEST_DATABASE === "1" &&
	(process.env.DATABASE_URL ?? "").includes("/app_test");

const suite = enabled ? describe : describe.skip;

const suffix = Date.now().toString(36);

/** One organization under test. A second one proves the tenant boundary. */
const orgId = `qa-ov-org-${suffix}`;
const otherOrgId = `qa-ov-other-${suffix}`;
const emptyOrgId = `qa-ov-empty-${suffix}`;

const users = {
	owner: `qa-ov-owner-${suffix}`,
	member: `qa-ov-member-${suffix}`,
	client: `qa-ov-client-${suffix}`,
	otherOwner: `qa-ov-other-owner-${suffix}`,
	emptyOwner: `qa-ov-empty-owner-${suffix}`,
};

const memberRows = {
	owner: `qa-ov-m-owner-${suffix}`,
	member: `qa-ov-m-member-${suffix}`,
	client: `qa-ov-m-client-${suffix}`,
	otherOwner: `qa-ov-m-other-owner-${suffix}`,
	emptyOwner: `qa-ov-m-empty-owner-${suffix}`,
};

const projects = {
	active: `qa-ov-project-active-${suffix}`,
	archived: `qa-ov-project-archived-${suffix}`,
	hidden: `qa-ov-project-hidden-${suffix}`,
	empty: `qa-ov-project-empty-${suffix}`,
	other: `qa-ov-project-other-${suffix}`,
};

/** Project member rows, reused as milestone assignees. */
const projectMembers = {
	activeOwner: `qa-ov-pm-active-owner-${suffix}`,
	activeMember: `qa-ov-pm-active-member-${suffix}`,
	activeClient: `qa-ov-pm-active-client-${suffix}`,
	archivedOwner: `qa-ov-pm-archived-owner-${suffix}`,
	archivedMember: `qa-ov-pm-archived-member-${suffix}`,
	hiddenOwner: `qa-ov-pm-hidden-owner-${suffix}`,
	otherOwner: `qa-ov-pm-other-owner-${suffix}`,
};

/**
 * A day offset from the current UTC day.
 *
 * The service resolves the viewer's day from a missing timezone to UTC, so the
 * fixture uses the same calendar. A date only column keeps the comparison
 * stable.
 */
function day(offset: number): string {
	const value = new Date();
	value.setUTCDate(value.getUTCDate() + offset);

	return value.toISOString().slice(0, 10);
}

function tenant(
	organizationId: string,
	userId: string,
	memberId: string,
	role: string,
): TenantContext {
	return {
		organizationId,
		userId,
		memberId,
		memberCreatedAt: new Date("2026-01-01T00:00:00Z"),
		slug: "qa",
		role,
		name: "QA Person",
	};
}

const tenantOwner = () => tenant(orgId, users.owner, memberRows.owner, "owner");
const tenantMember = () =>
	tenant(orgId, users.member, memberRows.member, "member");
const tenantClient = () =>
	tenant(orgId, users.client, memberRows.client, "member");
const tenantOther = () =>
	tenant(otherOrgId, users.otherOwner, memberRows.otherOwner, "owner");
const tenantEmpty = () =>
	tenant(emptyOrgId, users.emptyOwner, memberRows.emptyOwner, "owner");

async function seedUser(id: string, name: string): Promise<void> {
	const now = new Date();

	await adminDb.insert(user).values({
		id,
		name,
		email: `${id}@example.test`,
		emailVerified: true,
		createdAt: now,
		updatedAt: now,
	});
}

async function seedOrganization(
	id: string,
	name: string,
	members: Array<{ memberId: string; userId: string; role: string }>,
): Promise<void> {
	await adminDb.insert(organization).values({
		id,
		name,
		slug: `qa-ov-${name.toLowerCase().replace(/\s+/g, "-")}-${suffix}`,
		createdAt: new Date(),
	});

	await adminDb.insert(member).values(
		members.map((row) => ({
			id: row.memberId,
			organizationId: id,
			userId: row.userId,
			role: row.role,
			createdAt: new Date(),
		})),
	);
}

async function seedProject(input: {
	id: string;
	name: string;
	archived?: boolean;
	archiveVisibleToClient?: boolean;
	members: Array<{
		projectMemberId: string;
		memberId: string;
		userId: string;
		role: string;
	}>;
}): Promise<void> {
	await adminDb.insert(project).values({
		id: input.id,
		organizationId: orgId,
		name: input.name,
		slug: input.id,
		archivedAt: input.archived ? new Date() : null,
		archiveVisibleToClient: input.archiveVisibleToClient ?? false,
		createdBy: users.owner,
	});

	if (input.members.length > 0) {
		await adminDb.insert(projectMember).values(
			input.members.map((row) => ({
				id: row.projectMemberId,
				organizationId: orgId,
				projectId: input.id,
				memberId: row.memberId,
				userId: row.userId,
				role: row.role,
			})),
		);
	}
}

async function seedMilestone(input: {
	id: string;
	projectId: string;
	title: string;
	status: string;
	dueDate?: string | null;
	assigneeProjectMemberId?: string;
}): Promise<void> {
	await adminDb.insert(milestone).values({
		id: input.id,
		organizationId: orgId,
		projectId: input.projectId,
		title: input.title,
		status: input.status,
		dueDate: input.dueDate ?? null,
		createdBy: users.owner,
		updatedBy: users.owner,
	});

	if (input.assigneeProjectMemberId) {
		await adminDb.insert(milestoneAssignee).values({
			id: `qa-ov-assignee-${input.id}-${suffix}`,
			organizationId: orgId,
			milestoneId: input.id,
			projectMemberId: input.assigneeProjectMemberId,
		});
	}
}

const milestones = {
	done: `qa-ov-ms-done-${suffix}`,
	blocked: `qa-ov-ms-blocked-${suffix}`,
	review: `qa-ov-ms-review-${suffix}`,
	cancelled: `qa-ov-ms-cancelled-${suffix}`,
	undated: `qa-ov-ms-undated-${suffix}`,
	ready: `qa-ov-ms-ready-${suffix}`,
	memberWork: `qa-ov-ms-member-${suffix}`,
	ownerWork: `qa-ov-ms-owner-${suffix}`,
	readyTwo: `qa-ov-ms-ready-two-${suffix}`,
	readyThree: `qa-ov-ms-ready-three-${suffix}`,
	readyFour: `qa-ov-ms-ready-four-${suffix}`,
	archived: `qa-ov-ms-archived-${suffix}`,
	hidden: `qa-ov-ms-hidden-${suffix}`,
};

const changeRequests = {
	active: `qa-ov-cr-active-${suffix}`,
	archived: `qa-ov-cr-archived-${suffix}`,
};

const comments = {
	active: `qa-ov-comment-${suffix}`,
};

async function seedFixture(): Promise<void> {
	await seedUser(users.owner, "Overview Owner");
	await seedUser(users.member, "Overview Member");
	await seedUser(users.client, "Overview Client");
	await seedUser(users.otherOwner, "Other Owner");
	await seedUser(users.emptyOwner, "Empty Owner");

	await seedOrganization(orgId, "Overview QA", [
		{ memberId: memberRows.owner, userId: users.owner, role: "owner" },
		{ memberId: memberRows.member, userId: users.member, role: "member" },
		{ memberId: memberRows.client, userId: users.client, role: "member" },
	]);
	await seedOrganization(otherOrgId, "Overview Other", [
		{
			memberId: memberRows.otherOwner,
			userId: users.otherOwner,
			role: "owner",
		},
	]);
	await seedOrganization(emptyOrgId, "Overview Empty", [
		{
			memberId: memberRows.emptyOwner,
			userId: users.emptyOwner,
			role: "owner",
		},
	]);

	await seedProject({
		id: projects.active,
		name: "Active Project",
		members: [
			{
				projectMemberId: projectMembers.activeOwner,
				memberId: memberRows.owner,
				userId: users.owner,
				role: "owner",
			},
			{
				projectMemberId: projectMembers.activeMember,
				memberId: memberRows.member,
				userId: users.member,
				role: "member",
			},
			{
				projectMemberId: projectMembers.activeClient,
				memberId: memberRows.client,
				userId: users.client,
				role: "client",
			},
		],
	});

	await seedProject({
		id: projects.archived,
		name: "Archived Project",
		archived: true,
		members: [
			{
				projectMemberId: projectMembers.archivedOwner,
				memberId: memberRows.owner,
				userId: users.owner,
				role: "owner",
			},
			{
				// An admin project role survives archiving, so this proves the
				// archived count without giving the plain member rule a pass.
				projectMemberId: projectMembers.archivedMember,
				memberId: memberRows.member,
				userId: users.member,
				role: "admin",
			},
		],
	});

	await seedProject({
		id: projects.hidden,
		name: "Hidden Project",
		members: [
			{
				projectMemberId: projectMembers.hiddenOwner,
				memberId: memberRows.owner,
				userId: users.owner,
				role: "owner",
			},
		],
	});

	await seedProject({
		id: projects.empty,
		name: "Empty Project",
		members: [],
	});

	// The second organization exists only to prove cross tenant reads fail.
	await adminDb.insert(project).values({
		id: projects.other,
		organizationId: otherOrgId,
		name: "Other Project",
		slug: `qa-ov-other-project-${suffix}`,
		createdBy: users.otherOwner,
	});
	await adminDb.insert(projectMember).values({
		id: projectMembers.otherOwner,
		organizationId: otherOrgId,
		projectId: projects.other,
		memberId: memberRows.otherOwner,
		userId: users.otherOwner,
		role: "owner",
	});

	await seedMilestone({
		id: milestones.done,
		projectId: projects.active,
		title: "Done milestone",
		status: "done",
		dueDate: day(-3),
	});
	await seedMilestone({
		id: milestones.blocked,
		projectId: projects.active,
		title: "Blocked milestone",
		status: "blocked",
		dueDate: day(-1),
	});
	await seedMilestone({
		id: milestones.review,
		projectId: projects.active,
		title: "In review milestone",
		status: "in_review",
		dueDate: day(1),
	});
	await seedMilestone({
		id: milestones.cancelled,
		projectId: projects.active,
		title: "Cancelled milestone",
		status: "cancelled",
		dueDate: day(2),
	});
	await seedMilestone({
		id: milestones.undated,
		projectId: projects.active,
		title: "Undated milestone",
		status: "todo",
	});
	await seedMilestone({
		id: milestones.ready,
		projectId: projects.active,
		title: "Ready milestone",
		status: "ready",
		dueDate: day(2),
	});
	await seedMilestone({
		id: milestones.memberWork,
		projectId: projects.active,
		title: "Member assignment",
		status: "in_development",
		dueDate: day(3),
		assigneeProjectMemberId: projectMembers.activeMember,
	});
	await seedMilestone({
		id: milestones.ownerWork,
		projectId: projects.active,
		title: "Owner assignment",
		status: "todo",
		dueDate: day(4),
		assigneeProjectMemberId: projectMembers.activeOwner,
	});
	await seedMilestone({
		id: milestones.readyTwo,
		projectId: projects.active,
		title: "Ready milestone two",
		status: "ready",
		dueDate: day(6),
	});
	await seedMilestone({
		id: milestones.readyThree,
		projectId: projects.active,
		title: "Ready milestone three",
		status: "ready",
		dueDate: day(7),
	});
	await seedMilestone({
		id: milestones.readyFour,
		projectId: projects.active,
		title: "Ready milestone four",
		status: "ready",
		dueDate: day(8),
	});
	await seedMilestone({
		id: milestones.archived,
		projectId: projects.archived,
		title: "Archived milestone",
		status: "in_review",
		dueDate: day(5),
	});
	await seedMilestone({
		id: milestones.hidden,
		projectId: projects.hidden,
		title: "Hidden milestone",
		status: "done",
		dueDate: day(9),
	});

	await adminDb.insert(changeRequest).values([
		{
			id: changeRequests.active,
			organizationId: orgId,
			projectId: projects.active,
			milestoneId: milestones.ready,
			title: "Active change request",
			status: "open",
			requestedBy: users.member,
		},
		{
			id: changeRequests.archived,
			organizationId: orgId,
			projectId: projects.archived,
			milestoneId: milestones.archived,
			title: "Archived change request",
			status: "open",
			requestedBy: users.member,
		},
	]);

	await adminDb.insert(comment).values({
		id: comments.active,
		organizationId: orgId,
		milestoneId: milestones.ready,
		authorId: users.member,
		kind: "comment",
		bodyText: "Great progress on the hero section. One spacing note.",
	});
}

async function cleanupFixture(): Promise<void> {
	try {
		await adminDb.execute(
			sql`delete from "organization" where id in (${orgId}, ${otherOrgId}, ${emptyOrgId})`,
		);
		await adminDb.execute(
			sql`delete from "user" where id in (${users.owner}, ${users.member}, ${users.client}, ${users.otherOwner}, ${users.emptyOwner})`,
		);
	} catch {
		// A failed cleanup must not hide the test result.
	}
}

suite("overview services", () => {
	beforeAll(seedFixture);
	afterAll(cleanupFixture);

	describe("workspace overview", () => {
		test("an owner sees every project and workspace totals", async () => {
			const overview = await getWorkspaceOverview(tenantOwner());

			expect(overview.viewer).toEqual({
				organizationRole: "owner",
				canCreateProject: true,
			});
			expect(overview.counts.projects).toEqual({
				total: 4,
				active: 3,
				archived: 1,
			});
			expect(overview.projects).toHaveLength(3);
			expect(
				overview.projects.some((row) => row.id === projects.archived),
			).toBe(false);
			expect(overview.counts.milestones).toEqual({
				total: 12,
				open: 9,
				done: 2,
				overdue: 1,
				inReview: 1,
				blocked: 1,
			});
			expect(overview.counts.mine).toEqual({
				open: 1,
				overdue: 0,
				blocked: 0,
			});
			expect(overview.counts.changeRequests).toEqual({ open: 1 });
		});

		test("the upcoming list is capped but reports the real total", async () => {
			const overview = await getWorkspaceOverview(tenantOwner());

			expect(overview.upcoming.total).toBe(7);
			expect(overview.upcoming.items).toHaveLength(5);
			expect(overview.upcoming.hasMore).toBe(true);
			expect(overview.upcoming.items.map((row) => row.id)).toEqual([
				milestones.review,
				milestones.ready,
				milestones.memberWork,
				milestones.ownerWork,
				milestones.readyTwo,
			]);
		});

		test("the assignments list reports its own total", async () => {
			const overview = await getWorkspaceOverview(tenantOwner());

			expect(overview.assignments.total).toBe(1);
			expect(overview.assignments.items).toHaveLength(1);
			expect(overview.assignments.items[0]?.id).toBe(milestones.ownerWork);
		});

		test("a member sees only their projects and their own work", async () => {
			const overview = await getWorkspaceOverview(tenantMember());

			expect(overview.viewer.canCreateProject).toBe(false);
			// The admin project role survives archiving, so the archived
			// project still counts for this person.
			expect(overview.counts.projects).toEqual({
				total: 2,
				active: 1,
				archived: 1,
			});
			expect(overview.projects.map((row) => row.id)).toEqual([projects.active]);
			expect(overview.counts.milestones.total).toBe(11);
			expect(overview.assignments.items[0]?.id).toBe(milestones.memberWork);
			expect(overview.counts.changeRequests.open).toBe(1);
		});

		test("a client sees only the project they belong to and cannot create", async () => {
			const overview = await getWorkspaceOverview(tenantClient());

			expect(overview.viewer.canCreateProject).toBe(false);
			expect(overview.counts.projects).toEqual({
				total: 1,
				active: 1,
				archived: 0,
			});
			expect(overview.projects.map((row) => row.id)).toEqual([projects.active]);
			expect(overview.assignments.total).toBe(0);
			expect(overview.counts.mine.open).toBe(0);
		});

		test("an owner with no projects gets empty lists and zero counts", async () => {
			const overview = await getWorkspaceOverview(tenantEmpty());

			expect(overview.counts.projects).toEqual({
				total: 0,
				active: 0,
				archived: 0,
			});
			expect(overview.projects).toHaveLength(0);
			expect(overview.counts.milestones.total).toBe(0);
			expect(overview.assignments.total).toBe(0);
			expect(overview.upcoming.total).toBe(0);
			expect(overview.upcoming.items).toHaveLength(0);
		});
	});

	describe("project overview", () => {
		test("counts, next up, my work and comments are project scoped", async () => {
			const overview = await getProjectOverview(
				tenantMember(),
				projects.active,
			);

			expect(overview.counts.milestones).toEqual({
				all: 11,
				active: 9,
				todo: 2,
				inDevelopment: 1,
				inTesting: 0,
				ready: 4,
				inReview: 1,
				blocked: 1,
				done: 1,
				cancelled: 1,
			});
			expect(overview.counts.changeRequests.open).toBe(1);
			expect(overview.counts.mine.open).toBe(1);
			expect(overview.nextMilestones.map((row) => row.id)).toEqual([
				milestones.blocked,
				milestones.review,
				milestones.ready,
				milestones.memberWork,
				milestones.ownerWork,
				milestones.readyTwo,
				milestones.readyThree,
				milestones.readyFour,
			]);
			expect(overview.myMilestones.total).toBe(1);
			expect(overview.myMilestones.items[0]?.id).toBe(milestones.memberWork);
			expect(overview.recentComments).toHaveLength(1);
			expect(overview.recentComments[0]?.preview).toContain("hero section");
			expect(overview.recentComments[0]?.milestone.id).toBe(milestones.ready);
		});

		test("an archived project is readable and keeps its own counts", async () => {
			const overview = await getProjectOverview(
				tenantOwner(),
				projects.archived,
			);

			expect(overview.counts.milestones.all).toBe(1);
			expect(overview.counts.milestones.inReview).toBe(1);
			expect(overview.counts.changeRequests.open).toBe(1);
			expect(overview.nextMilestones.map((row) => row.id)).toEqual([
				milestones.archived,
			]);
			expect(overview.recentComments).toHaveLength(0);
		});

		test("a project with no milestones returns empty lists and zero counts", async () => {
			const overview = await getProjectOverview(tenantOwner(), projects.empty);

			expect(overview.counts.milestones.all).toBe(0);
			expect(overview.counts.changeRequests.open).toBe(0);
			expect(overview.counts.mine.open).toBe(0);
			expect(overview.nextMilestones).toHaveLength(0);
			expect(overview.myMilestones.items).toHaveLength(0);
			expect(overview.myMilestones.hasMore).toBe(false);
			expect(overview.recentComments).toHaveLength(0);
		});

		test("a client cannot read a project they do not belong to", async () => {
			await expect(
				getProjectOverview(tenantClient(), projects.hidden),
			).rejects.toThrow(/no longer exists/);
		});

		test("another organization cannot read the project", async () => {
			await expect(
				getProjectOverview(tenantOther(), projects.active),
			).rejects.toThrow(/no longer exists/);
		});
	});
});
