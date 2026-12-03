/**
 * Project scoped milestone tags.
 *
 * Why this file: a tag catalog belongs to one project, and attaching tags to a
 * milestone must replace the whole set inside the milestone write transaction.
 * Keeping the catalog and the assignment code together means the two cannot
 * disagree about which project a tag came from.
 *
 * Access: every project member may read the catalog. Only someone who may write
 * milestones may create, rename, recolour, delete or assign a tag, and an
 * archived project refuses every write.
 *
 * Used by: `routes/projects/tags.ts`, milestone create and update, and the
 * milestone payload mapper.
 */

import { randomUUID } from "node:crypto";

import { APIError } from "better-auth/api";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import {
	MILESTONE_TAG_ASSIGNMENT_MAX,
	MILESTONE_TAG_MAX,
	normalizeMilestoneTagColor,
	validateMilestoneTagName,
} from "../../auth/milestone-permissions";
import { milestoneTag, milestoneTagAssignment } from "../../db/schema";
import { type TenantTx, withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import { isUniqueViolation } from "../project";
import { assertWritable, requireProject } from "./access";
import type { MilestoneTagRow } from "./types";

/** One tag record as the catalog returns it. */
export type MilestoneTag = {
	id: string;
	name: string;
	color: string;
	createdAt: string;
};

/** Normalise and de-duplicate a tag id set from a request. */
export function normalizeTagIds(tagIds: string[]): string[] {
	const unique = [
		...new Set(
			tagIds
				.map((id) => id.trim())
				.filter((id) => id.length > 0 && id.length <= 64),
		),
	];

	if (unique.length > MILESTONE_TAG_ASSIGNMENT_MAX) {
		throw new APIError("BAD_REQUEST", {
			message: `A milestone can have at most ${MILESTONE_TAG_ASSIGNMENT_MAX} tags.`,
		});
	}

	return unique;
}

/** Map a tag row to the wire shape. */
function toTag(row: {
	id: string;
	name: string;
	color: string;
	createdAt: Date;
}): MilestoneTag {
	return {
		id: row.id,
		name: row.name,
		color: row.color,
		createdAt: row.createdAt.toISOString(),
	};
}

/** Read the tag catalog for one project. Any member may read it. */
export async function listProjectTags(
	tenant: TenantContext,
	projectId: string,
): Promise<{ projectId: string; tags: MilestoneTag[] }> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			await requireProject(tx, tenant, projectId);

			const rows = await tx
				.select({
					id: milestoneTag.id,
					name: milestoneTag.name,
					color: milestoneTag.color,
					createdAt: milestoneTag.createdAt,
				})
				.from(milestoneTag)
				.where(
					and(
						eq(milestoneTag.organizationId, tenant.organizationId),
						eq(milestoneTag.projectId, projectId),
					),
				)
				.orderBy(asc(sql`lower(${milestoneTag.name})`));

			return { projectId, tags: rows.map(toTag) };
		},
	);
}

/** Create one tag inside a project. */
export async function createProjectTag(
	tenant: TenantContext,
	projectId: string,
	input: { name: string; color?: string | null },
): Promise<MilestoneTag> {
	const name = validateMilestoneTagName(input.name);
	const color = normalizeMilestoneTagColor(input.color);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProject(tx, tenant, projectId);
			assertWritable(tenant, access);

			const [countRow] = await tx
				.select({ count: sql<number>`count(*)`.mapWith(Number) })
				.from(milestoneTag)
				.where(
					and(
						eq(milestoneTag.organizationId, tenant.organizationId),
						eq(milestoneTag.projectId, projectId),
					),
				);

			if ((countRow?.count ?? 0) >= MILESTONE_TAG_MAX) {
				throw new APIError("BAD_REQUEST", {
					message: `This project already has ${MILESTONE_TAG_MAX} tags. Delete one before adding another.`,
				});
			}

			try {
				const [row] = await tx
					.insert(milestoneTag)
					.values({
						id: randomUUID(),
						organizationId: tenant.organizationId,
						projectId,
						name,
						color,
						createdBy: tenant.userId,
					})
					.returning({
						id: milestoneTag.id,
						name: milestoneTag.name,
						color: milestoneTag.color,
						createdAt: milestoneTag.createdAt,
					});

				if (!row) {
					throw new APIError("BAD_REQUEST", {
						message: "Could not create the tag.",
					});
				}

				return toTag(row);
			} catch (error) {
				if (isUniqueViolation(error, "milestone_tag_project_name_idx")) {
					throw new APIError("BAD_REQUEST", {
						message: "A tag with that name already exists in this project.",
					});
				}

				throw error;
			}
		},
	);
}

/** Rename or recolour one tag. */
export async function updateProjectTag(
	tenant: TenantContext,
	projectId: string,
	tagId: string,
	input: { name?: string; color?: string | null },
): Promise<MilestoneTag> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProject(tx, tenant, projectId);
			assertWritable(tenant, access);

			const [existing] = await tx
				.select({ id: milestoneTag.id })
				.from(milestoneTag)
				.where(
					and(
						eq(milestoneTag.organizationId, tenant.organizationId),
						eq(milestoneTag.projectId, projectId),
						eq(milestoneTag.id, tagId),
					),
				)
				.limit(1);

			if (!existing) {
				throw new APIError("NOT_FOUND", {
					message: "That tag no longer exists.",
				});
			}

			const patch: { name?: string; color?: string } = {};

			if (input.name !== undefined) {
				patch.name = validateMilestoneTagName(input.name);
			}

			if (input.color !== undefined) {
				patch.color = normalizeMilestoneTagColor(input.color);
			}

			if (Object.keys(patch).length === 0) {
				throw new APIError("BAD_REQUEST", {
					message: "There is nothing to update.",
				});
			}

			try {
				const [row] = await tx
					.update(milestoneTag)
					.set(patch)
					.where(
						and(
							eq(milestoneTag.organizationId, tenant.organizationId),
							eq(milestoneTag.projectId, projectId),
							eq(milestoneTag.id, tagId),
						),
					)
					.returning({
						id: milestoneTag.id,
						name: milestoneTag.name,
						color: milestoneTag.color,
						createdAt: milestoneTag.createdAt,
					});

				if (!row) {
					throw new APIError("NOT_FOUND", {
						message: "That tag no longer exists.",
					});
				}

				return toTag(row);
			} catch (error) {
				if (isUniqueViolation(error, "milestone_tag_project_name_idx")) {
					throw new APIError("BAD_REQUEST", {
						message: "A tag with that name already exists in this project.",
					});
				}

				throw error;
			}
		},
	);
}

/** Delete one tag. Its assignments cascade. */
export async function deleteProjectTag(
	tenant: TenantContext,
	projectId: string,
	tagId: string,
): Promise<{ status: "ok" }> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProject(tx, tenant, projectId);
			assertWritable(tenant, access);

			const [deleted] = await tx
				.delete(milestoneTag)
				.where(
					and(
						eq(milestoneTag.organizationId, tenant.organizationId),
						eq(milestoneTag.projectId, projectId),
						eq(milestoneTag.id, tagId),
					),
				)
				.returning({ id: milestoneTag.id });

			if (!deleted) {
				throw new APIError("NOT_FOUND", {
					message: "That tag no longer exists.",
				});
			}

			return { status: "ok" };
		},
	);
}

/**
 * Load the tags for a set of milestones in one query.
 *
 * Batched by page, never one query per row. Tags are ordered by name so an
 * unchanged set keeps the same chip order everywhere.
 */
export async function loadMilestoneTags(
	tx: TenantTx,
	tenant: TenantContext,
	milestoneIds: string[],
): Promise<Map<string, MilestoneTagRow[]>> {
	const result = new Map<string, MilestoneTagRow[]>();

	if (milestoneIds.length === 0) return result;

	const rows = await tx
		.select({
			milestoneId: milestoneTagAssignment.milestoneId,
			id: milestoneTag.id,
			name: milestoneTag.name,
			color: milestoneTag.color,
		})
		.from(milestoneTagAssignment)
		.innerJoin(milestoneTag, eq(milestoneTag.id, milestoneTagAssignment.tagId))
		.where(
			and(
				eq(milestoneTagAssignment.organizationId, tenant.organizationId),
				inArray(milestoneTagAssignment.milestoneId, milestoneIds),
			),
		)
		.orderBy(asc(sql`lower(${milestoneTag.name})`));

	for (const row of rows) {
		const list = result.get(row.milestoneId) ?? [];
		list.push({ id: row.id, name: row.name, color: row.color });
		result.set(row.milestoneId, list);
	}

	return result;
}

/**
 * Replace the tag set on one milestone inside the caller's transaction.
 *
 * The tag ids are checked against the same project before anything is written,
 * so a crafted request cannot attach another project's tag. An empty set clears
 * every tag.
 */
export async function replaceMilestoneTags(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	milestoneId: string,
	tagIds: string[],
): Promise<void> {
	const unique = normalizeTagIds(tagIds);

	await tx
		.delete(milestoneTagAssignment)
		.where(
			and(
				eq(milestoneTagAssignment.organizationId, tenant.organizationId),
				eq(milestoneTagAssignment.milestoneId, milestoneId),
			),
		);

	if (unique.length === 0) return;

	const allowed = await tx
		.select({ id: milestoneTag.id })
		.from(milestoneTag)
		.where(
			and(
				eq(milestoneTag.organizationId, tenant.organizationId),
				eq(milestoneTag.projectId, projectId),
				inArray(milestoneTag.id, unique),
			),
		);

	if (allowed.length !== unique.length) {
		throw new APIError("BAD_REQUEST", {
			message: "One of those tags is not in this project.",
		});
	}

	await tx.insert(milestoneTagAssignment).values(
		unique.map((tagId) => ({
			id: randomUUID(),
			organizationId: tenant.organizationId,
			milestoneId,
			tagId,
		})),
	);
}
