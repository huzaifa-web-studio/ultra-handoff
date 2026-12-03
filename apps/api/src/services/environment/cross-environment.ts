/**
 * Cross-environment variable helpers.
 *
 * Why a separate module: these actions reason about several environments at
 * once. Keeping them out of `variables.ts` means the single-environment write
 * path stays easy to read, and the project-wide reads have one home.
 *
 * Nothing here decrypts a value. The compare and missing-keys reads return key
 * names, presence and restriction only.
 *
 * Used by: routes/environments/.
 */

import { APIError } from "better-auth/api";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { environmentVariable, projectEnvironment } from "../../db/schema";
import { type TenantTx, withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import {
	assertWritableProject,
	canReadEnvironment,
	canWriteVariables,
	loadEnvironmentRecord,
	lockEnvironmentVariableWrites,
	requireProjectAccess,
	roleAtLeast,
} from "./access";
import type { AuditRequestContext } from "./audit";
import { ENV_KEY_PATTERN } from "./parse";
import type {
	EnvironmentCompareResult,
	EnvironmentCompareStatus,
	MissingKey,
	MissingKeysResult,
	PlaceholderCreateResult,
} from "./types";
import {
	bumpEnvironmentVersion,
	insertVariableRecord,
	VARIABLE_MAX_PER_ENVIRONMENT,
} from "./variables";

/** A key is a valid placeholder candidate when it matches the normal grammar. */
function validatePlaceholderKey(key: string): string {
	const value = key.trim();

	if (!ENV_KEY_PATTERN.test(value)) {
		throw new APIError("BAD_REQUEST", {
			message: `"${value || "(empty)"}" is not a valid variable name.`,
		});
	}

	return value;
}

/** Live variables in the project, grouped for the cross-environment reads. */
type ProjectVariable = {
	environmentId: string;
	key: string;
	restricted: boolean;
	valueSet: boolean;
};

/** Load every live variable in a project, scoped by the tenant policy. */
async function loadProjectVariables(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
): Promise<ProjectVariable[]> {
	return tx
		.select({
			environmentId: environmentVariable.environmentId,
			key: environmentVariable.key,
			restricted: environmentVariable.restricted,
			valueSet: environmentVariable.valueSet,
		})
		.from(environmentVariable)
		.where(
			and(
				eq(environmentVariable.organizationId, tenant.organizationId),
				eq(environmentVariable.projectId, projectId),
				isNull(environmentVariable.deletedAt),
			),
		)
		.orderBy(asc(sql`lower(${environmentVariable.key})`));
}

/**
 * Keys that exist in another readable environment but not in this one.
 *
 * Why: a team that adds a key in Development often wants the same key present
 * in Staging and Production as a placeholder. This read is the preview for
 * that action, so nothing is written until the person confirms.
 */
export async function listMissingKeys(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
): Promise<MissingKeysResult> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (!roleAtLeast(access.role, "member")) {
				throw new APIError("FORBIDDEN", {
					message: "Only project members can compare environments.",
				});
			}

			const environment = await loadEnvironmentRecord(
				tx,
				tenant,
				projectId,
				environmentId,
			);

			if (!environment) {
				throw new APIError("NOT_FOUND", {
					message: "That environment could not be found.",
				});
			}

			if (!canReadEnvironment(access.role, environment.minRevealRole)) {
				throw new APIError("FORBIDDEN", {
					message: "You do not have access to this environment.",
				});
			}

			const environments = await tx
				.select()
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						isNull(projectEnvironment.deletedAt),
					),
				)
				.orderBy(
					asc(projectEnvironment.position),
					asc(projectEnvironment.name),
				);

			const readable = environments.filter((row) =>
				canReadEnvironment(access.role, row.minRevealRole),
			);
			const nameById = new Map(readable.map((row) => [row.id, row.name]));
			const variables = await loadProjectVariables(tx, tenant, projectId);

			const currentKeys = new Set(
				variables
					.filter((row) => row.environmentId === environmentId)
					.map((row) => row.key.toLowerCase()),
			);

			const byKey = new Map<string, MissingKey>();

			for (const row of variables) {
				if (row.environmentId === environmentId) continue;

				const lower = row.key.toLowerCase();

				if (currentKeys.has(lower)) continue;
				if (!nameById.has(row.environmentId)) continue;

				const entry = byKey.get(lower) ?? {
					key: row.key,
					restricted: false,
					environments: [],
				};

				entry.restricted = entry.restricted || row.restricted;

				if (
					!entry.environments.some((target) => target.id === row.environmentId)
				) {
					entry.environments.push({
						id: row.environmentId,
						name: nameById.get(row.environmentId) ?? "Unknown environment",
					});
				}

				byKey.set(lower, entry);
			}

			return {
				keys: [...byKey.values()]
					.sort((left, right) => left.key.localeCompare(right.key))
					.slice(0, VARIABLE_MAX_PER_ENVIRONMENT),
			};
		},
	);
}

/**
 * Create "Not set" placeholders for a list of keys in one environment.
 *
 * The restriction flag is inherited from the same key in another environment,
 * so a sensitive key never becomes a visible placeholder by accident. A member
 * cannot create a restricted placeholder, so those keys are skipped with a
 * reason rather than failing the whole batch.
 */
export async function createPlaceholders(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	input: { keys: string[] },
	request?: AuditRequestContext,
): Promise<PlaceholderCreateResult> {
	const keys = [
		...new Set(
			input.keys.map((key) => key.trim()).filter((key) => key.length > 0),
		),
	].map(validatePlaceholderKey);

	if (keys.length === 0) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose at least one key to add.",
		});
	}

	if (keys.length > VARIABLE_MAX_PER_ENVIRONMENT) {
		throw new APIError("BAD_REQUEST", {
			message: `A single action is limited to ${VARIABLE_MAX_PER_ENVIRONMENT} keys.`,
		});
	}

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);
			const environment = await loadEnvironmentRecord(
				tx,
				tenant,
				projectId,
				environmentId,
			);

			if (!environment) {
				throw new APIError("NOT_FOUND", {
					message: "That environment could not be found.",
				});
			}

			if (!canReadEnvironment(access.role, environment.minRevealRole)) {
				throw new APIError("FORBIDDEN", {
					message: "You do not have access to this environment.",
				});
			}

			assertWritableProject(access.row.archivedAt);

			if (!canWriteVariables(access.role, environment)) {
				throw new APIError("FORBIDDEN", {
					message: "You cannot add variables to this environment.",
				});
			}

			await lockEnvironmentVariableWrites(tx, environmentId);

			const variables = await loadProjectVariables(tx, tenant, projectId);
			const restrictedByKey = new Map<string, boolean>();

			for (const row of variables) {
				if (row.environmentId === environmentId) continue;

				const lower = row.key.toLowerCase();
				restrictedByKey.set(
					lower,
					(restrictedByKey.get(lower) ?? false) || row.restricted,
				);
			}

			const existing = new Set(
				variables
					.filter((row) => row.environmentId === environmentId)
					.map((row) => row.key.toLowerCase()),
			);

			const [countRow] = await tx
				.select({ total: sql<number>`count(*)`.mapWith(Number) })
				.from(environmentVariable)
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.projectId, projectId),
						eq(environmentVariable.environmentId, environmentId),
						isNull(environmentVariable.deletedAt),
					),
				);

			let liveCount = countRow?.total ?? 0;
			const created: string[] = [];
			const skipped: Array<{ key: string; reason: string }> = [];

			for (const key of keys) {
				const lower = key.toLowerCase();

				if (existing.has(lower)) {
					skipped.push({ key, reason: "This key already exists here." });
					continue;
				}

				const restricted = restrictedByKey.get(lower) ?? false;

				if (restricted && !roleAtLeast(access.role, "admin")) {
					skipped.push({
						key,
						reason:
							"This key is restricted elsewhere. Ask a project admin to add it.",
					});
					continue;
				}

				if (liveCount >= VARIABLE_MAX_PER_ENVIRONMENT) {
					skipped.push({
						key,
						reason: "This environment is at its variable limit.",
					});
					continue;
				}

				await insertVariableRecord(tx, tenant, {
					projectId,
					environmentId,
					key,
					value: "",
					note: null,
					restricted,
					valueSet: false,
					request,
					metadata: { restricted, placeholder: true },
					bumpVersion: false,
				});

				existing.add(lower);
				liveCount += 1;
				created.push(key);
			}

			if (created.length > 0) {
				await bumpEnvironmentVersion(tx, tenant, projectId, environmentId);
			}

			return { created, skipped };
		},
	);
}

/**
 * A key by environment matrix, metadata only.
 *
 * Why: before promoting or filling a key, a team needs to see where it exists
 * and where it still has no value. This read never decrypts, so it is safe to
 * show to every project member.
 */
export async function compareEnvironments(
	tenant: TenantContext,
	projectId: string,
): Promise<EnvironmentCompareResult> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (!roleAtLeast(access.role, "member")) {
				throw new APIError("FORBIDDEN", {
					message: "Only project members can compare environments.",
				});
			}

			const environments = await tx
				.select()
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						isNull(projectEnvironment.deletedAt),
					),
				)
				.orderBy(
					asc(projectEnvironment.position),
					asc(projectEnvironment.name),
				);

			const readable = environments.filter((row) =>
				canReadEnvironment(access.role, row.minRevealRole),
			);
			const visibleIds = new Set(readable.map((row) => row.id));
			const variables = await loadProjectVariables(tx, tenant, projectId);
			const mayRevealRestricted = roleAtLeast(access.role, "admin");

			const rows = new Map<
				string,
				{ key: string; cells: Record<string, EnvironmentCompareStatus> }
			>();

			for (const variable of variables) {
				if (!visibleIds.has(variable.environmentId)) continue;

				const lower = variable.key.toLowerCase();
				const row = rows.get(lower) ?? {
					key: variable.key,
					cells: {},
				};

				const status: EnvironmentCompareStatus =
					variable.restricted && !mayRevealRestricted
						? "restricted"
						: variable.valueSet
							? "set"
							: "unset";

				row.cells[variable.environmentId] = status;
				rows.set(lower, row);
			}

			return {
				environments: readable.map((row) => ({
					id: row.id,
					name: row.name,
					slug: row.slug,
				})),
				rows: [...rows.values()]
					.sort((left, right) => left.key.localeCompare(right.key))
					.slice(0, VARIABLE_MAX_PER_ENVIRONMENT),
			};
		},
	);
}
