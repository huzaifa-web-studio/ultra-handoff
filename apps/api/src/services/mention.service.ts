/**
 * Mention business logic.
 *
 * Why a service instead of a few helpers in the comment service: a mention can
 * point at three different entities, and both the picker and the write path
 * have to agree on who may see each one. Keeping the search and the access
 * check together means a name offered by the picker is one the writer is
 * allowed to store, and a stored mention is one the reader can open.
 *
 * Rules:
 *   - comment people are scoped to the current project, so a client cannot be
 *     @mentioned by somebody who only shares another project. A conversation
 *     supplies its own participant list instead.
 *   - projects and milestones follow the same visibility rule as the project
 *     list, including archived projects, in every surface
 *   - Better Auth tables are read through `loadUserMap`, never joined into a
 *     tenant query
 *
 * Used by: src/routes/mentions.ts and src/services/comment/.
 */

import { APIError } from "better-auth/api";
import { and, asc, desc, eq, ilike, inArray } from "drizzle-orm";

import { milestone, project, projectMember } from "../db/schema";
import { type TenantTx, withTenant } from "../db/tenant";
import { collectMentionKeys } from "../lib/mentions";
import { escapeLike } from "../lib/query";
import type { TenantContext } from "../middleware/tenant";
import {
	assertEnvironmentMentions,
	type EnvironmentMentionVariable,
	searchEnvironmentMentionCandidatesInTx,
} from "./environment/mentions";
import { listOrganizationOwners } from "./organization.service";
import {
	loadProjectAccess,
	projectVisibility,
	searchUserProfiles,
} from "./project";

/** One person the writer may mention. */
export type MentionPerson = {
	userId: string;
	name: string;
	image: string | null;
};

/** One project the writer may mention. */
export type MentionProject = {
	id: string;
	name: string;
	slug: string;
	/** Project logo, shown on the chip and in the picker. */
	logo: string | null;
	avatarKind: string;
	avatarIcon: string | null;
	avatarEmoji: string | null;
	avatarColor: string | null;
};

/** One milestone the writer may mention, with the project it belongs to. */
export type MentionMilestone = {
	id: string;
	title: string;
	projectId: string;
	projectName: string;
	projectSlug: string;
	/** The parent project logo, shown on the chip and in the picker. */
	projectLogo: string | null;
	avatarKind: string;
	avatarIcon: string | null;
	avatarEmoji: string | null;
	avatarColor: string | null;
};

/** The grouped result the picker renders. */
export type MentionSearchResult = {
	users: MentionPerson[];
	projects: MentionProject[];
	milestones: MentionMilestone[];
	/** Environment variable keys, which only a project scoped surface offers. */
	envVariables: EnvironmentMentionVariable[];
	/** True when a group was cut at the limit, so the writer must narrow. */
	hasMore: {
		users: boolean;
		projects: boolean;
		milestones: boolean;
		envVariables: boolean;
	};
};

/** Normalised search input, already clamped by the route. */
export type MentionSearchQuery = {
	search: string;
	limit: number;
};

/** Hard cap on results per group. */
export const MENTION_RESULT_MAX = 10;

/** Default results per group. */
const MENTION_RESULT_DEFAULT = 6;

/** Search text longer than this is ignored beyond the limit. */
const MENTION_SEARCH_MAX = 100;

/**
 * The error a stale or forged mention produces.
 *
 * Why one wording for all three types: the caller should not be able to probe
 * whether a hidden project or milestone exists by comparing messages.
 */
function invalidMentionError(): APIError {
	return new APIError("BAD_REQUEST", {
		message:
			"One of the mentions is no longer available. Remove it and try again.",
	});
}

/** Load the current project or answer 404 for a project the caller cannot see. */
async function requireSearchProject(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
): Promise<void> {
	const access = await loadProjectAccess(tx, tenant, projectId);

	if (!access) {
		throw new APIError("NOT_FOUND", {
			message: "That project no longer exists.",
		});
	}
}

/** The project and milestone groups a mention picker can offer. */
export type MentionTargetGroups = {
	projects: MentionProject[];
	milestones: MentionMilestone[];
	hasMore: {
		projects: boolean;
		milestones: boolean;
	};
};

/**
 * Search the projects and milestones the caller may mention.
 *
 * Why separate from people: a comment scopes people to its project, while a
 * conversation scopes people to its participants. Both surfaces offer the same
 * visible projects and milestones, so that half lives here and cannot drift.
 * The visibility clause is the same one the project list uses, which is what
 * keeps a mention from pointing at a project the writer cannot open.
 */
export async function searchVisibleMentionTargetsInTx(
	tx: TenantTx,
	tenant: TenantContext,
	query: MentionSearchQuery,
): Promise<MentionTargetGroups> {
	const limit = Math.min(
		MENTION_RESULT_MAX,
		Math.max(1, query.limit || MENTION_RESULT_DEFAULT),
	);
	const search = query.search.trim().slice(0, MENTION_SEARCH_MAX);
	const pattern = search.length > 0 ? `%${escapeLike(search)}%` : null;

	// Projects: one extra row only answers "was there more", and is never sent
	// to the client.
	const projectRows = await tx
		.select({
			id: project.id,
			name: project.name,
			slug: project.slug,
			logo: project.logo,
			avatarKind: project.avatarKind,
			avatarIcon: project.avatarIcon,
			avatarEmoji: project.avatarEmoji,
			avatarColor: project.avatarColor,
		})
		.from(project)
		.where(
			and(
				eq(project.organizationId, tenant.organizationId),
				projectVisibility(tx, tenant),
				...(pattern ? [ilike(project.name, pattern)] : []),
			),
		)
		.orderBy(asc(project.name))
		.limit(limit + 1);

	// Milestones: every milestone whose project is visible. The join is on
	// business tables only, so no Better Auth row is pulled in.
	const milestoneRows = await tx
		.select({
			id: milestone.id,
			title: milestone.title,
			projectId: project.id,
			projectName: project.name,
			projectSlug: project.slug,
			projectLogo: project.logo,
			avatarKind: project.avatarKind,
			avatarIcon: project.avatarIcon,
			avatarEmoji: project.avatarEmoji,
			avatarColor: project.avatarColor,
		})
		.from(milestone)
		.innerJoin(project, eq(milestone.projectId, project.id))
		.where(
			and(
				eq(milestone.organizationId, tenant.organizationId),
				projectVisibility(tx, tenant),
				...(pattern ? [ilike(milestone.title, pattern)] : []),
			),
		)
		.orderBy(desc(milestone.updatedAt))
		.limit(limit + 1);

	return {
		projects: projectRows.slice(0, limit),
		milestones: milestoneRows.slice(0, limit),
		hasMore: {
			projects: projectRows.length > limit,
			milestones: milestoneRows.length > limit,
		},
	};
}

/**
 * Search mention candidates for one project inside an existing transaction.
 *
 * The project scopes people to its members and owners. Projects and milestones
 * are the same visible set every surface offers, supplied by the shared helper
 * below.
 */
export async function searchMentionsInTx(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	query: MentionSearchQuery,
): Promise<MentionSearchResult> {
	const limit = Math.min(
		MENTION_RESULT_MAX,
		Math.max(1, query.limit || MENTION_RESULT_DEFAULT),
	);
	const search = query.search.trim().slice(0, MENTION_SEARCH_MAX);

	await requireSearchProject(tx, tenant, projectId);

	// People: read the project membership ids, add the organization owners
	// (they are always project owners), then search names in SQL on the
	// privileged client. Only `limit + 1` profiles ever leave Postgres,
	// instead of every member name on every keystroke.
	const memberRows = await tx
		.select({ userId: projectMember.userId })
		.from(projectMember)
		.where(
			and(
				eq(projectMember.organizationId, tenant.organizationId),
				eq(projectMember.projectId, projectId),
			),
		)
		.orderBy(asc(projectMember.userId));

	const owners = await listOrganizationOwners(tenant.organizationId);
	const candidateIds = [
		...new Set([
			...memberRows.map((row) => row.userId),
			...owners.map((owner) => owner.userId),
		]),
	].filter((userId) => userId !== tenant.userId);

	const userRows = await searchUserProfiles(candidateIds, search, limit + 1);
	const userHasMore = userRows.length > limit;
	const users = userRows.slice(0, limit).map((person) => ({
		userId: person.id,
		name: person.name || person.email || "Former member",
		image: person.image,
	}));

	const targets = await searchVisibleMentionTargetsInTx(tx, tenant, {
		search,
		limit,
	});

	// The project has already been proven readable, so this can only answer
	// with the keys the writer may actually store.
	const env = await searchEnvironmentMentionCandidatesInTx(
		tx,
		tenant,
		projectId,
		{ search, limit },
	);

	return {
		users,
		projects: targets.projects,
		milestones: targets.milestones,
		envVariables: env?.variables ?? [],
		hasMore: {
			users: userHasMore,
			projects: targets.hasMore.projects,
			milestones: targets.hasMore.milestones,
			envVariables: env?.hasMore ?? false,
		},
	};
}

/** Search mention candidates for one project in its own transaction. */
export async function searchMentions(
	tenant: TenantContext,
	projectId: string,
	query: MentionSearchQuery,
): Promise<MentionSearchResult> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		(tx) => searchMentionsInTx(tx, tenant, projectId, query),
	);
}

/**
 * Check project and milestone mentions against project visibility.
 *
 * Used by both comments and every conversation scope. A channel, a direct chat
 * and a project room all offer the same visible projects, so the visibility
 * rule must be identical everywhere.
 */
export async function assertVisibleTargetMentions(
	tx: TenantTx,
	tenant: TenantContext,
	body: unknown[],
): Promise<void> {
	const mentions = collectMentionKeys(body);

	if (mentions.length === 0) return;

	const projectIds = [
		...new Set(
			mentions.filter((mention) => mention.type === "project").map((m) => m.id),
		),
	];
	const milestoneIds = [
		...new Set(
			mentions
				.filter((mention) => mention.type === "milestone")
				.map((m) => m.id),
		),
	];

	if (projectIds.length > 0) {
		const rows = await tx
			.select({ id: project.id })
			.from(project)
			.where(
				and(
					eq(project.organizationId, tenant.organizationId),
					inArray(project.id, projectIds),
					projectVisibility(tx, tenant),
				),
			);

		if (rows.length !== projectIds.length) throw invalidMentionError();
	}

	if (milestoneIds.length > 0) {
		const rows = await tx
			.select({ id: milestone.id })
			.from(milestone)
			.innerJoin(project, eq(milestone.projectId, project.id))
			.where(
				and(
					eq(milestone.organizationId, tenant.organizationId),
					inArray(milestone.id, milestoneIds),
					projectVisibility(tx, tenant),
				),
			);

		if (rows.length !== milestoneIds.length) throw invalidMentionError();
	}
}

/**
 * Check every mention in a comment body against the database.
 *
 * Called inside the write transaction, after the author permission checks, so a
 * crafted request cannot store a chip pointing at a project, milestone or person
 * the author cannot see. The sanitizer has already removed malformed keys, so
 * this only has to answer "does each target still exist and is it visible".
 */
export async function assertCommentMentions(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	body: unknown[],
): Promise<void> {
	const mentions = collectMentionKeys(body);

	if (mentions.length === 0) return;

	const userIds = [
		...new Set(
			mentions.filter((mention) => mention.type === "user").map((m) => m.id),
		),
	];

	if (userIds.length > 0) {
		const rows = await tx
			.select({ userId: projectMember.userId })
			.from(projectMember)
			.where(
				and(
					eq(projectMember.organizationId, tenant.organizationId),
					eq(projectMember.projectId, projectId),
					inArray(projectMember.userId, userIds),
				),
			);

		const members = new Set(rows.map((row) => row.userId));
		const missing = userIds.filter((id) => !members.has(id));

		// Organization owners are always project owners even if their membership
		// row failed to sync, so they are valid targets without a project row.
		if (missing.length > 0) {
			const owners = await listOrganizationOwners(tenant.organizationId);
			const ownerIds = new Set(owners.map((owner) => owner.userId));

			if (!missing.every((id) => ownerIds.has(id))) {
				throw invalidMentionError();
			}
		}
	}

	await assertVisibleTargetMentions(tx, tenant, body);

	// A variable mention is project scoped, exactly like the surface it was
	// written in, so it is checked against this project's readable keys.
	await assertEnvironmentMentions(tx, tenant, projectId, body);
}
