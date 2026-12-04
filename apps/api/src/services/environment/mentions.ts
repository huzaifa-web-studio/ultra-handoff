/**
 * Environment variable mentions.
 *
 * Why this module: a variable key is scoped to a project but stored once per
 * environment, so a mention cannot point at one row. The picker needs the keys
 * the writer may see, the chip needs a read only summary, and the write path
 * needs to prove the key still exists before it is stored. All three answers
 * must follow the same access ladder as the environments tab, which is what
 * this module owns.
 *
 * Rules:
 *   - only live environments and live variables are mentionable
 *   - an environment is visible when the viewer's project role is at or above
 *     its minimum reveal role
 *   - a client never learns that a restricted key exists
 *   - the key is matched case insensitively, because the database keeps keys
 *     unique per environment without regard to case
 *   - the value is never read here. Revealing stays a separate, rate limited
 *     call that the preview card makes one variable at a time
 *
 * Used by: services/mention.service.ts, services/conversation/mentions.ts and
 * routes/environments/.
 */

import { APIError } from "better-auth/api";
import { and, eq, ilike, inArray, isNull, sql } from "drizzle-orm";

import type { ProjectRole } from "../../auth/project-permissions";
import { environmentVariable, projectEnvironment } from "../../db/schema";
import { type TenantTx, withTenant } from "../../db/tenant";
import { collectMentionKeys } from "../../lib/mentions";
import { escapeLike } from "../../lib/query";
import type { TenantContext } from "../../middleware/tenant";
import { loadProjectAccess } from "../project";
import { canRevealVariable } from "./access";
import { ENV_KEY_PATTERN } from "./parse";

/** Hard cap on variable suggestions per picker request. */
export const ENV_MENTION_RESULT_MAX = 20;

/** Default suggestions, matching the other mention groups. */
const ENV_MENTION_RESULT_DEFAULT = 6;

/** One key, summarised across every readable environment. */
export type EnvironmentMentionCandidate = {
	key: string;
	/** How many readable environments contain the key. */
	environmentCount: number;
	/** True when at least one copy has a real value. */
	hasValue: boolean;
	/** True when at least one copy is a placeholder waiting for a value. */
	hasUnset: boolean;
	/** True when at least one copy is limited to admins. */
	restricted: boolean;
	/** The most recent note, so the picker can hint at the purpose. */
	note: string | null;
	/** Newest write across the environments, as an ISO string. */
	updatedAt: string;
};

/** A candidate plus the project a chip needs to build its link. */
export type EnvironmentMentionVariable = EnvironmentMentionCandidate & {
	projectId: string;
	projectSlug: string;
};

/** The picker answer for one project. */
export type EnvironmentMentionSearchResult = {
	projectId: string;
	projectSlug: string;
	variables: EnvironmentMentionVariable[];
	hasMore: boolean;
};

/** One environment that holds the mentioned key, as the card renders it. */
export type EnvironmentMentionRow = {
	environmentId: string;
	environmentName: string;
	environmentSlug: string;
	variableId: string;
	/** False for a placeholder, which has no value to reveal yet. */
	valueSet: boolean;
	restricted: boolean;
	note: string | null;
	/** Plaintext byte length, for a size hint without decrypting. */
	valueLength: number;
	/** True only when this viewer may reveal this row. */
	canReveal: boolean;
	updatedAt: string;
};

/** The read only card behind an environment variable chip. */
export type EnvironmentMentionPreview = {
	projectId: string;
	projectSlug: string;
	key: string;
	environments: EnvironmentMentionRow[];
};

/** The search input, already clamped by the route or caller. */
export type EnvironmentMentionQuery = {
	search: string;
	limit: number;
};

/** The refusal for a stale or forged mention, matching the other types. */
function invalidMentionError(): APIError {
	return new APIError("BAD_REQUEST", {
		message:
			"One of the mentions is no longer available. Remove it and try again.",
	});
}

/**
 * The minimum reveal roles this actor clears.
 *
 * An environment stores the lowest role that may read it, so a viewer may read
 * every threshold at or below their own rank. An unknown role clears none.
 */
function readableRevealRoles(role: string): ProjectRole[] {
	const order: ProjectRole[] = ["client", "member", "admin", "owner"];
	const rank = order.indexOf(role as ProjectRole);

	if (rank < 0) return [];

	return order.slice(0, rank + 1);
}

/**
 * The joins and predicates every mention read shares.
 *
 * Keeping them together is what stops the picker, the card and the write check
 * from disagreeing about which rows count as visible.
 */
function visibleVariableWhere(input: {
	organizationId: string;
	projectId: string;
	roles: ProjectRole[];
	role: string;
}) {
	return and(
		eq(environmentVariable.organizationId, input.organizationId),
		eq(environmentVariable.projectId, input.projectId),
		isNull(environmentVariable.deletedAt),
		isNull(projectEnvironment.deletedAt),
		inArray(projectEnvironment.minRevealRole, input.roles),
		input.role === "client"
			? eq(environmentVariable.restricted, false)
			: undefined,
	);
}

/**
 * Search the variable keys a writer may mention in one project.
 *
 * Returns null when the project cannot be read at all, so a caller can answer
 * not found instead of offering suggestions from a project it should not show.
 */
export async function searchEnvironmentMentionCandidatesInTx(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	query: EnvironmentMentionQuery,
): Promise<EnvironmentMentionSearchResult | null> {
	const access = await loadProjectAccess(tx, tenant, projectId);

	if (!access) return null;

	const roles = readableRevealRoles(access.role);
	const limit = Math.min(
		ENV_MENTION_RESULT_MAX,
		Math.max(1, query.limit || ENV_MENTION_RESULT_DEFAULT),
	);
	const search = query.search.trim().slice(0, 128);
	const pattern = search.length > 0 ? `%${escapeLike(search)}%` : null;

	// A project the actor can read but whose environments are all closed still
	// answers with an empty list rather than omitting the group.
	if (roles.length === 0) {
		return {
			projectId,
			projectSlug: access.row.slug,
			variables: [],
			hasMore: false,
		};
	}

	const rows = await tx
		.select({
			key: sql<string>`min(${environmentVariable.key})`,
			environmentCount: sql<number>`count(distinct ${environmentVariable.environmentId})::int`,
			hasValue: sql<boolean>`bool_or(${environmentVariable.valueSet})`,
			hasUnset: sql<boolean>`bool_or(not ${environmentVariable.valueSet})`,
			restricted: sql<boolean>`bool_or(${environmentVariable.restricted})`,
			note: sql<
				string | null
			>`(array_agg(${environmentVariable.note} order by ${environmentVariable.updatedAt} desc) filter (where ${environmentVariable.note} is not null))[1]`,
			updatedAt: sql<Date>`max(${environmentVariable.updatedAt})`,
		})
		.from(environmentVariable)
		.innerJoin(
			projectEnvironment,
			eq(projectEnvironment.id, environmentVariable.environmentId),
		)
		.where(
			and(
				visibleVariableWhere({
					organizationId: tenant.organizationId,
					projectId,
					roles,
					role: access.role,
				}),
				pattern ? ilike(environmentVariable.key, pattern) : undefined,
			),
		)
		.groupBy(sql`lower(${environmentVariable.key})`)
		.orderBy(sql`min(${environmentVariable.key})`)
		.limit(limit + 1);

	const variables = rows.slice(0, limit).map((row) => ({
		key: row.key,
		environmentCount: Number(row.environmentCount),
		hasValue: Boolean(row.hasValue),
		hasUnset: Boolean(row.hasUnset),
		restricted: Boolean(row.restricted),
		note: row.note,
		updatedAt: new Date(row.updatedAt).toISOString(),
		projectId,
		projectSlug: access.row.slug,
	}));

	return {
		projectId,
		projectSlug: access.row.slug,
		variables,
		hasMore: rows.length > limit,
	};
}

/** Search the mentionable variable keys in their own transaction. */
export async function searchEnvironmentMentionCandidates(
	tenant: TenantContext,
	projectId: string,
	query: EnvironmentMentionQuery,
): Promise<EnvironmentMentionSearchResult | null> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		(tx) =>
			searchEnvironmentMentionCandidatesInTx(tx, tenant, projectId, query),
	);
}

/**
 * Resolve one key into the card the chip opens.
 *
 * Only readable environments are returned. The value is deliberately absent:
 * revealing is a separate call, so loading a card never decrypts anything.
 */
export async function resolveEnvironmentMention(
	tenant: TenantContext,
	projectId: string,
	key: string,
): Promise<EnvironmentMentionPreview | null> {
	const trimmed = key.trim();

	if (trimmed.length > 128 || !ENV_KEY_PATTERN.test(trimmed)) return null;

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await loadProjectAccess(tx, tenant, projectId);

			if (!access) return null;

			const roles = readableRevealRoles(access.role);
			const base = {
				projectId,
				projectSlug: access.row.slug,
				key: trimmed,
			};

			if (roles.length === 0) {
				return { ...base, environments: [] };
			}

			const rows = await tx
				.select({
					environmentId: projectEnvironment.id,
					environmentName: projectEnvironment.name,
					environmentSlug: projectEnvironment.slug,
					minRevealRole: projectEnvironment.minRevealRole,
					variableId: environmentVariable.id,
					valueSet: environmentVariable.valueSet,
					restricted: environmentVariable.restricted,
					note: environmentVariable.note,
					valueLength: environmentVariable.valueLength,
					updatedAt: environmentVariable.updatedAt,
				})
				.from(environmentVariable)
				.innerJoin(
					projectEnvironment,
					eq(projectEnvironment.id, environmentVariable.environmentId),
				)
				.where(
					and(
						visibleVariableWhere({
							organizationId: tenant.organizationId,
							projectId,
							roles,
							role: access.role,
						}),
						sql`lower(${environmentVariable.key}) = lower(${trimmed})`,
					),
				)
				.orderBy(projectEnvironment.position, projectEnvironment.name);

			return {
				projectId,
				projectSlug: access.row.slug,
				// Mirror the chip. The key is matched case insensitively, so the
				// card must not silently rename what the writer sees on the chip.
				key: trimmed,
				environments: rows.map((row) => ({
					environmentId: row.environmentId,
					environmentName: row.environmentName,
					environmentSlug: row.environmentSlug,
					variableId: row.variableId,
					valueSet: row.valueSet,
					restricted: row.restricted,
					note: row.note,
					valueLength: row.valueLength,
					canReveal: canRevealVariable(
						access.role,
						{
							minRevealRole: row.minRevealRole,
						},
						row.restricted,
					),
					updatedAt: row.updatedAt.toISOString(),
				})),
			};
		},
	);
}

/**
 * Prove every env mention in a body still resolves for this writer.
 *
 * Called inside the write transaction after the surface permission checks, so
 * a crafted request cannot store a chip pointing at a key the author cannot
 * see. Matching is case insensitive, exactly like the picker.
 */
export async function assertEnvironmentMentions(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	body: unknown[],
): Promise<void> {
	const keys = [
		...new Set(
			collectMentionKeys(body)
				.filter((mention) => mention.type === "env")
				.map((mention) => mention.id.toLowerCase()),
		),
	];

	if (keys.length === 0) return;

	const access = await loadProjectAccess(tx, tenant, projectId);

	if (!access) throw invalidMentionError();

	const roles = readableRevealRoles(access.role);

	if (roles.length === 0) throw invalidMentionError();

	const rows = await tx
		.select({ key: sql<string>`lower(${environmentVariable.key})` })
		.from(environmentVariable)
		.innerJoin(
			projectEnvironment,
			eq(projectEnvironment.id, environmentVariable.environmentId),
		)
		.where(
			and(
				visibleVariableWhere({
					organizationId: tenant.organizationId,
					projectId,
					roles,
					role: access.role,
				}),
				inArray(sql<string>`lower(${environmentVariable.key})`, keys),
			),
		)
		.groupBy(sql`lower(${environmentVariable.key})`);

	const found = new Set(rows.map((row) => row.key));

	if (!keys.every((key) => found.has(key))) throw invalidMentionError();
}
