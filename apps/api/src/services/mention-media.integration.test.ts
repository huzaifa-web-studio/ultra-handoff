/**
 * Mention media integration checks.
 *
 * Why a database test: the unit test proves the walk, but not that the stored
 * avatar or logo really is the one in the database, or that a hidden project is
 * left without media. These cases need tenant scoped reads and the real
 * visibility rule.
 *
 * Guarded like the notification suites: it only runs when the target database
 * name ends in `app_test`.
 */

import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq, inArray, sql } from "drizzle-orm";

import { adminDb } from "../db";
import { member, organization, user } from "../db/auth-schema";
import {
	changeRequest,
	comment,
	milestone,
	milestoneScopeEntry,
	project,
	projectMember,
} from "../db/schema";
import { withTenant } from "../db/tenant";
import type { TenantContext } from "../middleware/tenant";
import { createChangeRequest, updateChangeRequest } from "./change-request";
import { createMilestoneComment } from "./comment/create";
import { updateMilestoneComment } from "./comment/update";
import { resolveMentionMedia } from "./mention-media.service";
import { createMilestone, updateMilestone } from "./milestone";
import {
	createChangeScopeEntry,
	updateMilestoneScopeEntry,
} from "./milestone/scope";

const enabled =
	process.env.TEST_DATABASE === "1" &&
	(process.env.DATABASE_URL ?? "").includes("/app_test");

const suite = enabled ? describe : describe.skip;
const suffix = `${Date.now().toString(36)}-media`;

const ids = {
	org: `qa-media-org-${suffix}`,
	orgOther: `qa-media-org-other-${suffix}`,
	owner: `qa-media-user-owner-${suffix}`,
	dev: `qa-media-user-dev-${suffix}`,
	memberOwner: `qa-media-member-owner-${suffix}`,
	memberDev: `qa-media-member-dev-${suffix}`,
	projectMain: `qa-media-project-main-${suffix}`,
	projectNoLogo: `qa-media-project-nologo-${suffix}`,
	projectArchived: `qa-media-project-archived-${suffix}`,
	projectOther: `qa-media-project-other-${suffix}`,
	milestoneMain: `qa-media-milestone-main-${suffix}`,
	milestoneArchived: `qa-media-milestone-archived-${suffix}`,
	milestoneOther: `qa-media-milestone-other-${suffix}`,
	pmOwner: `qa-media-pm-owner-${suffix}`,
	pmDev: `qa-media-pm-dev-${suffix}`,
	pmArchivedDev: `qa-media-pm-archived-${suffix}`,
};

const slugs = {
	main: `qa-media-main-${suffix}`,
	noLogo: `qa-media-nologo-${suffix}`,
	archived: `qa-media-archived-${suffix}`,
	other: `qa-media-other-${suffix}`,
};

const logoMain = "/files/logos/media-main.png";
const logoArchived = "/files/logos/media-archived.png";
const avatarOwner = "/files/avatars/media-owner.png";

const memberCreatedAt = new Date("2020-01-01T00:00:00Z");

function tenant(userId: string, memberId: string, role: string): TenantContext {
	return {
		organizationId: ids.org,
		userId,
		memberId,
		memberCreatedAt,
		slug: `qa-media-org-${suffix}`,
		role,
		name: "QA Media Person",
	};
}

const tOwner = () => tenant(ids.owner, ids.memberOwner, "owner");
const tDev = () => tenant(ids.dev, ids.memberDev, "member");

/** One paragraph with one mention, in the shape the sanitizer accepts. */
function paragraphWithMention(node: Record<string, unknown>) {
	return [{ type: "p", children: [{ text: "Hi " }, node] }];
}

/** Pull the mention node back out of a stored body. */
function storedMention(body: unknown, index = 1): Record<string, unknown> {
	const first = (body as Array<{ children: Record<string, unknown>[] }>)[0];

	return first?.children[index] as Record<string, unknown>;
}

/** Run the resolver as one tenant, the way the write services do. */
function resolveAs(who: TenantContext, body: unknown[]) {
	return withTenant(
		{ organizationId: who.organizationId, userId: who.userId },
		(tx) => resolveMentionMedia(tx, who, body),
	);
}

async function readCommentBody(commentId: string): Promise<unknown> {
	const [row] = await adminDb
		.select({ body: comment.body })
		.from(comment)
		.where(eq(comment.id, commentId));

	return row?.body;
}

async function seedFixture(): Promise<void> {
	const now = new Date();

	await adminDb.insert(organization).values([
		{
			id: ids.org,
			name: "QA Media Org",
			slug: `qa-media-org-${suffix}`,
			createdAt: now,
		},
		{
			id: ids.orgOther,
			name: "QA Media Other",
			slug: `qa-media-other-${suffix}`,
			createdAt: now,
		},
	]);

	await adminDb.insert(user).values([
		{
			id: ids.owner,
			name: "Media Owner",
			email: `${ids.owner}@example.test`,
			emailVerified: true,
			image: avatarOwner,
			createdAt: now,
			updatedAt: now,
		},
		{
			id: ids.dev,
			name: "Media Dev",
			email: `${ids.dev}@example.test`,
			emailVerified: true,
			image: null,
			createdAt: now,
			updatedAt: now,
		},
	]);

	await adminDb.insert(member).values([
		{
			id: ids.memberOwner,
			organizationId: ids.org,
			userId: ids.owner,
			role: "owner",
			createdAt: now,
		},
		{
			id: ids.memberDev,
			organizationId: ids.org,
			userId: ids.dev,
			role: "member",
			createdAt: now,
		},
	]);

	await adminDb.insert(project).values([
		{
			id: ids.projectMain,
			organizationId: ids.org,
			name: "Media Main",
			slug: slugs.main,
			logo: logoMain,
			createdBy: ids.owner,
		},
		{
			id: ids.projectNoLogo,
			organizationId: ids.org,
			name: "Media No Logo",
			slug: slugs.noLogo,
			logo: null,
			createdBy: ids.owner,
		},
		{
			id: ids.projectArchived,
			organizationId: ids.org,
			name: "Media Archived",
			slug: slugs.archived,
			logo: logoArchived,
			createdBy: ids.owner,
			archivedAt: now,
			archiveVisibleToClient: false,
		},
		{
			id: ids.projectOther,
			organizationId: ids.orgOther,
			name: "Media Other Project",
			slug: slugs.other,
			logo: "/files/logos/media-other.png",
			createdBy: ids.owner,
		},
	]);

	await adminDb.insert(projectMember).values([
		{
			id: ids.pmOwner,
			organizationId: ids.org,
			projectId: ids.projectMain,
			memberId: ids.memberOwner,
			userId: ids.owner,
			role: "owner",
		},
		{
			id: ids.pmDev,
			organizationId: ids.org,
			projectId: ids.projectMain,
			memberId: ids.memberDev,
			userId: ids.dev,
			role: "member",
		},
		{
			id: ids.pmArchivedDev,
			organizationId: ids.org,
			projectId: ids.projectArchived,
			memberId: ids.memberDev,
			userId: ids.dev,
			role: "member",
		},
	]);

	await adminDb.insert(milestone).values([
		{
			id: ids.milestoneMain,
			organizationId: ids.org,
			projectId: ids.projectMain,
			title: "Media Launch",
			status: "todo",
			createdBy: ids.owner,
			updatedBy: ids.owner,
		},
		{
			id: ids.milestoneArchived,
			organizationId: ids.org,
			projectId: ids.projectArchived,
			title: "Media Archived Milestone",
			status: "todo",
			createdBy: ids.owner,
			updatedBy: ids.owner,
		},
		{
			id: ids.milestoneOther,
			organizationId: ids.orgOther,
			projectId: ids.projectOther,
			title: "Media Other Milestone",
			status: "todo",
			createdBy: ids.owner,
			updatedBy: ids.owner,
		},
	]);
}

async function cleanupFixture(): Promise<void> {
	try {
		await adminDb.execute(
			sql`delete from "organization" where id in (${ids.org}, ${ids.orgOther})`,
		);
		await adminDb.execute(
			sql`delete from "user" where id in (${ids.owner}, ${ids.dev})`,
		);
	} catch {
		// Cleanup must never hide a test result.
	}
}

/*
 * Hooks are registered only when the database is the test one. A top level
 * hook would still run for a skipped suite, which would touch the development
 * database during a plain `bun test`.
 */
if (enabled) {
	beforeAll(seedFixture);
	afterAll(cleanupFixture);
}

suite("resolveMentionMedia", () => {
	it("stores the project logo, current slug and id, not the client values", async () => {
		const body = await resolveAs(
			tOwner(),
			paragraphWithMention({
				type: "mention",
				key: `project:${ids.projectMain}`,
				value: "Media Main",
				slug: "stale-slug",
				image: "https://tracker.example/pixel.png",
			}),
		);

		expect(storedMention(body)).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});
	});

	it("uses the parent project logo for a milestone", async () => {
		const body = await resolveAs(
			tOwner(),
			paragraphWithMention({
				type: "mention",
				key: `milestone:${ids.milestoneMain}`,
				value: "Media Launch",
				slug: "stale-slug",
			}),
		);

		expect(storedMention(body)).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});
	});

	it("adds an avatar for a person who has one", async () => {
		const body = await resolveAs(
			tOwner(),
			paragraphWithMention({
				type: "mention",
				key: `user:${ids.owner}`,
				value: "Media Owner",
			}),
		);

		expect(storedMention(body).image).toBe(avatarOwner);
	});

	it("drops a stale avatar for a person who has none", async () => {
		const body = await resolveAs(
			tOwner(),
			paragraphWithMention({
				type: "mention",
				key: `user:${ids.dev}`,
				value: "Media Dev",
				image: "/files/avatars/removed.png",
			}),
		);

		expect("image" in storedMention(body)).toBe(false);
	});

	it("drops the logo when the project has none", async () => {
		const body = await resolveAs(
			tOwner(),
			paragraphWithMention({
				type: "mention",
				key: `project:${ids.projectNoLogo}`,
				value: "Media No Logo",
				slug: "client-slug",
				image: "/files/logos/old.png",
				projectId: "wrong-project",
			}),
		);

		expect(storedMention(body)).toMatchObject({
			slug: slugs.noLogo,
			projectId: ids.projectNoLogo,
		});
		expect("image" in storedMention(body)).toBe(false);
	});

	it("leaves a project the member cannot see without media", async () => {
		const body = await resolveAs(
			tDev(),
			paragraphWithMention({
				type: "mention",
				key: `project:${ids.projectArchived}`,
				value: "Media Archived",
				slug: slugs.archived,
				image: logoArchived,
			}),
		);

		const mention = storedMention(body);

		expect("image" in mention).toBe(false);
		expect("projectId" in mention).toBe(false);
	});

	it("gives an owner media for the same archived project", async () => {
		const body = await resolveAs(
			tOwner(),
			paragraphWithMention({
				type: "mention",
				key: `project:${ids.projectArchived}`,
				value: "Media Archived",
				slug: slugs.archived,
			}),
		);

		expect(storedMention(body).image).toBe(logoArchived);
	});

	it("never enriches a milestone from another workspace", async () => {
		const body = await resolveAs(
			tOwner(),
			paragraphWithMention({
				type: "mention",
				key: `milestone:${ids.milestoneOther}`,
				value: "Media Other Milestone",
				slug: slugs.other,
				image: "https://tracker.example/other.png",
			}),
		);

		const mention = storedMention(body);

		expect("image" in mention).toBe(false);
		expect("projectId" in mention).toBe(false);
	});

	it("walks nested blocks, not only top level paragraphs", async () => {
		const body = await resolveAs(tOwner(), [
			{
				type: "table",
				children: [
					{
						type: "tr",
						children: [
							{
								type: "td",
								children: [
									{
										type: "p",
										children: [
											{
												type: "mention",
												key: `project:${ids.projectMain}`,
												value: "Media Main",
											},
										],
									},
								],
							},
						],
					},
				],
			},
		]);

		const table = body[0] as {
			children: Array<{
				children: Array<{ children: Array<{ children: unknown[] }> }>;
			}>;
		};
		const mention = table.children[0]?.children[0]?.children[0]?.children[0] as
			| Record<string, unknown>
			| undefined;

		expect(mention?.image).toBe(logoMain);
	});

	it("returns the body untouched when it has no mentions", async () => {
		const body = [{ type: "p", children: [{ text: "plain" }] }];

		expect(await resolveAs(tOwner(), body)).toBe(body);
	});
});

suite("mention media on a stored comment", () => {
	it("stores database media and never the client image", async () => {
		const result = await createMilestoneComment(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			{
				body: [
					{
						type: "p",
						children: [
							{ text: "Look at " },
							{
								type: "mention",
								key: `project:${ids.projectMain}`,
								value: "Media Main",
								slug: "stale-slug",
								image: "https://tracker.example/pixel.png",
								projectId: "wrong-project",
							},
							{ text: " and " },
							{
								type: "mention",
								key: `milestone:${ids.milestoneMain}`,
								value: "Media Launch",
							},
						],
					},
				],
			},
		);

		const stored = (await readCommentBody(result.comment.id)) as Array<{
			children: Record<string, unknown>[];
		}>;
		const children = stored[0]?.children ?? [];
		const projectMention = children[1];
		const milestoneMention = children[3];

		expect(projectMention).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});
		expect(milestoneMention).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});
		expect(JSON.stringify(stored)).not.toContain("tracker.example");
	});

	it("refreshes the avatar when the body is edited", async () => {
		const created = await createMilestoneComment(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			{
				body: paragraphWithMention({
					type: "mention",
					key: `user:${ids.dev}`,
					value: "Media Dev",
				}),
			},
		);

		const before = await readCommentBody(created.comment.id);

		expect("image" in storedMention(before)).toBe(false);

		// The person uploads an avatar, then the author edits the comment.
		await adminDb
			.update(user)
			.set({ image: "/files/avatars/media-dev.png" })
			.where(eq(user.id, ids.dev));

		await updateMilestoneComment(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			created.comment.id,
			{
				body: paragraphWithMention({
					type: "mention",
					key: `user:${ids.dev}`,
					value: "Media Dev",
				}),
			},
		);

		const after = await readCommentBody(created.comment.id);

		expect(storedMention(after).image).toBe("/files/avatars/media-dev.png");

		// Restore the fixture default so a later case sees "no avatar".
		await adminDb
			.update(user)
			.set({ image: null })
			.where(inArray(user.id, [ids.dev]));
	});
});

suite("mention media on adjacent surfaces", () => {
	it("stores media when a milestone is created with a description", async () => {
		const created = await createMilestone(tOwner(), ids.projectMain, {
			title: "Media created milestone",
			description: paragraphWithMention({
				type: "mention",
				key: `milestone:${ids.milestoneMain}`,
				value: "Media Launch",
				slug: "stale-slug",
				image: "https://tracker.example/create.png",
			}),
		});

		const [row] = await adminDb
			.select({ description: milestone.description })
			.from(milestone)
			.where(eq(milestone.id, created.milestone.id));

		expect(storedMention(row?.description)).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});
	});

	it("stores media on a milestone description", async () => {
		const description = paragraphWithMention({
			type: "mention",
			key: `project:${ids.projectMain}`,
			value: "Media Main",
			slug: "stale-slug",
			image: "https://tracker.example/description.png",
		});

		await updateMilestone(tOwner(), ids.projectMain, ids.milestoneMain, {
			description,
		});

		const [row] = await adminDb
			.select({ description: milestone.description })
			.from(milestone)
			.where(eq(milestone.id, ids.milestoneMain));

		expect(storedMention(row?.description)).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});

		// A second identical save must not look like a text change just because
		// the stored body now carries media.
		const repeat = await updateMilestone(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			{ description },
		);

		expect(repeat.changed).not.toContain("description");
	});

	it("stores media on a new change request", async () => {
		const created = await createChangeRequest(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			{
				title: "Media change request",
				body: paragraphWithMention({
					type: "mention",
					key: `milestone:${ids.milestoneMain}`,
					value: "Media Launch",
					slug: "stale-slug",
				}),
			},
		);

		const [row] = await adminDb
			.select({ body: changeRequest.body })
			.from(changeRequest)
			.where(eq(changeRequest.id, created.changeRequest.id));

		expect(storedMention(row?.body)).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});
	});

	it("refreshes media when a change request is edited", async () => {
		const created = await createChangeRequest(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			{
				title: "Media edit request",
				body: paragraphWithMention({
					type: "mention",
					key: `project:${ids.projectMain}`,
					value: "Media Main",
					slug: "stale-slug",
				}),
			},
		);

		await updateChangeRequest(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			created.changeRequest.id,
			{
				body: paragraphWithMention({
					type: "mention",
					key: `user:${ids.owner}`,
					value: "Media Owner",
					image: "https://tracker.example/edit.png",
				}),
			},
		);

		const [row] = await adminDb
			.select({ body: changeRequest.body })
			.from(changeRequest)
			.where(eq(changeRequest.id, created.changeRequest.id));

		expect(storedMention(row?.body).image).toBe(avatarOwner);
	});

	it("stores media on a new scope section", async () => {
		const created = await createChangeRequest(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			{
				title: "Media scope source",
				body: [{ type: "p", children: [{ text: "scope source" }] }],
			},
		);

		const entry = await withTenant(
			{ organizationId: ids.org, userId: ids.owner },
			(tx) =>
				createChangeScopeEntry(tx, tOwner(), {
					projectId: ids.projectMain,
					milestoneId: ids.milestoneMain,
					changeRequestId: created.changeRequest.id,
					title: "Media scope",
					body: paragraphWithMention({
						type: "mention",
						key: `project:${ids.projectMain}`,
						value: "Media Main",
						slug: "stale-slug",
					}),
				}),
		);

		const [row] = await adminDb
			.select({ body: milestoneScopeEntry.body })
			.from(milestoneScopeEntry)
			.where(eq(milestoneScopeEntry.id, entry.id));

		expect(storedMention(row?.body)).toMatchObject({
			image: logoMain,
			slug: slugs.main,
			projectId: ids.projectMain,
		});
	});

	it("refreshes media when a scope section is edited", async () => {
		const created = await createChangeRequest(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			{
				title: "Media scope edit source",
				body: [{ type: "p", children: [{ text: "scope source" }] }],
			},
		);

		const entry = await withTenant(
			{ organizationId: ids.org, userId: ids.owner },
			(tx) =>
				createChangeScopeEntry(tx, tOwner(), {
					projectId: ids.projectMain,
					milestoneId: ids.milestoneMain,
					changeRequestId: created.changeRequest.id,
					title: "Media scope edit",
					body: [{ type: "p", children: [{ text: "scope source" }] }],
				}),
		);

		await adminDb
			.update(user)
			.set({ image: "/files/avatars/media-scope-dev.png" })
			.where(eq(user.id, ids.dev));

		const body = paragraphWithMention({
			type: "mention",
			key: `user:${ids.dev}`,
			value: "Media Dev",
			image: "https://tracker.example/scope.png",
		});

		await updateMilestoneScopeEntry(
			tOwner(),
			ids.projectMain,
			ids.milestoneMain,
			entry.id,
			{ body },
		);

		const [row] = await adminDb
			.select({ body: milestoneScopeEntry.body })
			.from(milestoneScopeEntry)
			.where(eq(milestoneScopeEntry.id, entry.id));

		expect(storedMention(row?.body).image).toBe(
			"/files/avatars/media-scope-dev.png",
		);

		await adminDb.update(user).set({ image: null }).where(eq(user.id, ids.dev));
	});
});
