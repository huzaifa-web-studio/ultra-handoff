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
	canRevealVariable,
	canWriteVariables,
	loadEnvironmentRecord,
	lockEnvironmentVariableWrites,
	requireProjectAccess,
	roleAtLeast,
} from "./access";
import type { AuditRequestContext } from "./audit";
import { openVariableValue } from "./keyring";
import { ENV_KEY_PATTERN } from "./parse";
import type {
	CopyVariableResult,
	EnvironmentCompareCell,
	EnvironmentCompareResult,
	EnvironmentCompareStatus,
	MissingKey,
	MissingKeysResult,
	PlaceholderCreateResult,
} from "./types";
import {
	bumpEnvironmentVersion,
	createVariable,
	insertVariableRecord,
	updateVariable,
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
	id: string;
	environmentId: string;
	key: string;
	note: string | null;
	restricted: boolean;
	valueSet: boolean;
	valueLength: number;
	version: number;
	updatedAt: Date;
};

/** Load every live variable in a project, scoped by the tenant policy. */
async function loadProjectVariables(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
): Promise<ProjectVariable[]> {
	return tx
		.select({
			id: environmentVariable.id,
			environmentId: environmentVariable.environmentId,
			key: environmentVariable.key,
			note: environmentVariable.note,
			restricted: environmentVariable.restricted,
			valueSet: environmentVariable.valueSet,
			valueLength: environmentVariable.valueLength,
			version: environmentVariable.version,
			updatedAt: environmentVariable.updatedAt,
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
/**
 * Copy one variable value from another environment.
 *
 * Why server side: the value must never travel to the browser just to be
 * written back. This reads and decrypts the source inside one transaction,
 * validates both environments with the same access ladder as the table, then
 * delegates the write to the normal create or update path so encryption,
 * revision history, versioning and audit stay identical.
 *
 * Security:
 *   - the source must be readable and the value revealable by this viewer
 *   - the target must be readable and writable
 *   - a restricted source can only be copied by an admin, and stays restricted
 *     when it has to be created or when it overwrites an open target
 *   - copying into the same environment is refused
 *
 * Used by: routes/environments/variables.ts.
 */
export async function copyVariable(
	tenant: TenantContext,
	projectId: string,
	targetEnvironmentId: string,
	input: { sourceEnvironmentId: string; sourceVariableId: string },
	request?: AuditRequestContext,
): Promise<CopyVariableResult> {
	if (input.sourceEnvironmentId === targetEnvironmentId) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose a different environment to copy from.",
		});
	}

	const plan = await withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			assertWritableProject(access.row.archivedAt);

			const sourceEnvironment = await loadEnvironmentRecord(
				tx,
				tenant,
				projectId,
				input.sourceEnvironmentId,
			);
			const targetEnvironment = await loadEnvironmentRecord(
				tx,
				tenant,
				projectId,
				targetEnvironmentId,
			);

			if (!sourceEnvironment || !targetEnvironment) {
				throw new APIError("NOT_FOUND", {
					message: "That environment could not be found.",
				});
			}

			if (
				!canReadEnvironment(access.role, sourceEnvironment.minRevealRole) ||
				!canReadEnvironment(access.role, targetEnvironment.minRevealRole)
			) {
				throw new APIError(
					access.role === "client" ? "NOT_FOUND" : "FORBIDDEN",
					{
						message:
							access.role === "client"
								? "That environment could not be found."
								: "You do not have access to one of these environments.",
					},
				);
			}

			if (!canWriteVariables(access.role, targetEnvironment)) {
				throw new APIError("FORBIDDEN", {
					message: "You cannot edit variables in the target environment.",
				});
			}

			const [source] = await tx
				.select()
				.from(environmentVariable)
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.projectId, projectId),
						eq(environmentVariable.environmentId, input.sourceEnvironmentId),
						eq(environmentVariable.id, input.sourceVariableId),
						isNull(environmentVariable.deletedAt),
					),
				)
				.limit(1);

			if (!source) {
				throw new APIError("NOT_FOUND", {
					message: "That source variable could not be found.",
				});
			}

			if (!source.valueSet) {
				throw new APIError("BAD_REQUEST", {
					message: "The source variable has no value yet.",
				});
			}

			if (source.restricted && !roleAtLeast(access.role, "admin")) {
				throw new APIError("FORBIDDEN", {
					message:
						"Only project admins and owners can copy a restricted variable.",
				});
			}

			if (
				!canRevealVariable(access.role, sourceEnvironment, source.restricted)
			) {
				throw new APIError("FORBIDDEN", {
					message: "You cannot read the value of the source variable.",
				});
			}

			const [target] = await tx
				.select({
					id: environmentVariable.id,
					version: environmentVariable.version,
					restricted: environmentVariable.restricted,
				})
				.from(environmentVariable)
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.projectId, projectId),
						eq(environmentVariable.environmentId, targetEnvironmentId),
						sql`lower(${environmentVariable.key}) = lower(${source.key})`,
						isNull(environmentVariable.deletedAt),
					),
				)
				.limit(1);

			if (
				(source.restricted || target?.restricted) &&
				!roleAtLeast(access.role, "admin")
			) {
				throw new APIError("FORBIDDEN", {
					message:
						"Only project admins and owners can copy a restricted variable.",
				});
			}

			return {
				key: source.key,
				note: source.note,
				restricted: source.restricted,
				value: await openVariableValue(tx, tenant, source),
				target: target ?? null,
			};
		},
	);

	if (plan.target) {
		const variable = await updateVariable(
			tenant,
			projectId,
			targetEnvironmentId,
			plan.target.id,
			{
				value: plan.value,
				version: plan.target.version,
				// A restricted source must not become visible in an open target.
				...(plan.restricted ? { restricted: true } : {}),
			},
			request,
		);

		return { variable, created: false };
	}

	const variable = await createVariable(
		tenant,
		projectId,
		targetEnvironmentId,
		{
			key: plan.key,
			value: plan.value,
			note: plan.note,
			restricted: plan.restricted,
		},
		request,
	);

	return { variable, created: true };
}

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

			const archived = access.row.archivedAt !== null;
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
				{ key: string; cells: Record<string, EnvironmentCompareCell> }
			>();
			const environmentById = new Map(readable.map((row) => [row.id, row]));

			for (const variable of variables) {
				if (!visibleIds.has(variable.environmentId)) continue;

				const environment = environmentById.get(variable.environmentId);

				if (!environment) continue;

				const lower = variable.key.toLowerCase();
				const row = rows.get(lower) ?? {
					key: variable.key,
					cells: {},
				};

				const { status, canReveal } = compareCapabilities({
					role: access.role,
					environment,
					restricted: variable.restricted,
					valueSet: variable.valueSet,
					mayRevealRestricted,
				});

				row.cells[variable.environmentId] = {
					status,
					variableId: variable.id,
					version: variable.version,
					valueSet: variable.valueSet,
					restricted: variable.restricted,
					note: variable.note,
					valueLength: canReveal ? variable.valueLength : 0,
					canEdit:
						!archived &&
						canWriteVariables(access.role, environment) &&
						(!variable.restricted || mayRevealRestricted),
					canReveal,
					updatedAt: variable.updatedAt.toISOString(),
				};
				rows.set(lower, row);
			}

			return {
				environments: readable.map((row) => ({
					id: row.id,
					name: row.name,
					slug: row.slug,
					canWrite: !archived && canWriteVariables(access.role, row),
					canReveal: canReadEnvironment(access.role, row.minRevealRole),
					isProtected: row.isProtected,
				})),
				rows: [...rows.values()]
					.sort((left, right) => left.key.localeCompare(right.key))
					.slice(0, VARIABLE_MAX_PER_ENVIRONMENT),
				viewer: { projectRole: access.role },
			};
		},
	);
}

/**
 * The status and reveal capability of one cell.
 *
 * Why one helper: the matrix and the copy menu must agree on whether a value
 * is visible. A restricted row is "restricted" for a member even when it has a
 * value, and its length is never exposed.
 */
function compareCapabilities(input: {
	role: string;
	environment: { minRevealRole: string };
	restricted: boolean;
	valueSet: boolean;
	mayRevealRestricted: boolean;
}): { status: EnvironmentCompareStatus; canReveal: boolean } {
	const revealed =
		input.valueSet &&
		canRevealVariable(input.role, input.environment, input.restricted);

	return {
		status:
			input.restricted && !input.mayRevealRestricted
				? "restricted"
				: input.valueSet
					? "set"
					: "unset",
		canReveal: revealed,
	};
}
