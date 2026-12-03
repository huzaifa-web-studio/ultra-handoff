/**
 * Environment access rules.
 *
 * Why one module: the same ladder decides whether a tab renders, whether a
 * route answers 403 or 404, and whether a value is decrypted. Keeping it in one
 * place means the browser hint and the server rule cannot drift.
 *
 * The ladder is ordinal: client < member < admin < owner. An environment names
 * the lowest role that may read it, so opening an environment to clients is one
 * explicit setting rather than a second permission system.
 *
 * Used by: services/environment/, routes/environments/.
 */

import { APIError } from "better-auth/api";
import { and, eq, isNull, sql } from "drizzle-orm";
import { assertProjectActive } from "../../auth/project-permissions";
import { projectEnvironment } from "../../db/schema";
import type { TenantTx } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import { loadProjectAccess } from "../project";
import type { EnvironmentRole } from "./types";

/** Rank each role, so "at least" is a comparison rather than a switch. */
const ROLE_RANK: Record<EnvironmentRole, number> = {
	client: 0,
	member: 1,
	admin: 2,
	owner: 3,
};

/** True when a value is one of the four ladder positions. */
export function isEnvironmentRole(value: string): value is EnvironmentRole {
	return value in ROLE_RANK;
}

/** Ordinal comparison. Unknown roles rank below client. */
export function roleAtLeast(role: string, min: EnvironmentRole): boolean {
	const rank = ROLE_RANK[role as EnvironmentRole];

	return typeof rank === "number" && rank >= ROLE_RANK[min];
}

/** The highest threshold an actor may set, which is their own rank. */
export function highestSettableRole(role: string): EnvironmentRole {
	if (roleAtLeast(role, "owner")) return "owner";
	if (roleAtLeast(role, "admin")) return "admin";
	if (roleAtLeast(role, "member")) return "member";
	return "client";
}

/** True when the viewer may read the environment at all. */
export function canReadEnvironment(
	role: string,
	minRevealRole: string,
): boolean {
	return isEnvironmentRole(minRevealRole) && roleAtLeast(role, minRevealRole);
}

/**
 * True when the viewer may create or edit variables.
 *
 * A protected environment (production) raises the bar to admin even if it was
 * opened for reading to members, because editing production is a delivery
 * action rather than a review action.
 */
export function canWriteVariables(
	role: string,
	environment: { isProtected: boolean },
): boolean {
	return roleAtLeast(role, environment.isProtected ? "admin" : "member");
}

/** True when the viewer may reveal this particular variable. */
export function canRevealVariable(
	role: string,
	environment: { minRevealRole: string },
	restricted: boolean,
): boolean {
	if (!canReadEnvironment(role, environment.minRevealRole)) return false;

	return restricted ? roleAtLeast(role, "admin") : true;
}

/**
 * True when restricted rows are visible as locked rows.
 *
 * A client never sees that a restricted key exists. A member sees the key and
 * its note, which is what makes "ask an admin" actionable, but cannot reveal it.
 */
export function canSeeRestrictedKeys(role: string): boolean {
	return roleAtLeast(role, "member");
}

/** Environments and their access settings are managed by admins and owners. */
export function canManageEnvironments(role: string): boolean {
	return roleAtLeast(role, "admin");
}

/** Deleting an environment is owner only. */
export function canDeleteEnvironment(role: string): boolean {
	return roleAtLeast(role, "owner");
}

/** Reading the audit trail is admin and owner only. */
export function canViewAudit(role: string): boolean {
	return roleAtLeast(role, "admin");
}

/**
 * Load the project and the caller's effective role, or answer not found.
 *
 * Why not a plain comparison: an id from a request body is untrusted, so the
 * project has to be resolved through the same membership rule the rest of the
 * app uses before any environment query runs.
 */
export async function requireProjectAccess(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
) {
	const access = await loadProjectAccess(tx, tenant, projectId);

	if (!access) {
		throw new APIError("NOT_FOUND", {
			message: "That project could not be found.",
		});
	}

	return access;
}

/** The stored environment row, as read from Postgres. */
export type EnvironmentRecord = typeof projectEnvironment.$inferSelect;

/**
 * Load one environment inside one project, or answer not found.
 *
 * Every environment route carries both ids, so filtering by both means a valid
 * environment id from another project can never be reached through this path.
 */
export async function loadEnvironmentRecord(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	options: { includeDeleted?: boolean } = {},
): Promise<EnvironmentRecord | null> {
	const [row] = await tx
		.select()
		.from(projectEnvironment)
		.where(
			and(
				eq(projectEnvironment.organizationId, tenant.organizationId),
				eq(projectEnvironment.projectId, projectId),
				eq(projectEnvironment.id, environmentId),
				options.includeDeleted
					? undefined
					: isNull(projectEnvironment.deletedAt),
			),
		)
		.limit(1);

	return row ?? null;
}

/**
 * Read access for one environment.
 *
 * Clients answer 404 for an environment above their level, so the feature does
 * not confirm that a hidden environment exists. Staff answer 403 with a reason,
 * because they already know the project exists and a silent 404 would look like
 * a bug.
 */
export async function requireEnvironmentRead(
	tx: TenantTx,
	tenant: TenantContext,
	role: string,
	projectId: string,
	environmentId: string,
): Promise<EnvironmentRecord> {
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

	if (!canReadEnvironment(role, environment.minRevealRole)) {
		if (role === "client") {
			throw new APIError("NOT_FOUND", {
				message: "That environment could not be found.",
			});
		}

		throw new APIError("FORBIDDEN", {
			message: "You do not have access to this environment.",
		});
	}

	return environment;
}

/** Reject a write on an archived project, using the shared project rule. */
export function assertWritableProject(archivedAt: Date | null): void {
	assertProjectActive(archivedAt);
}

/**
 * Serialise environment creation inside one project.
 *
 * Why: the ten environment cap is a count followed by an insert. Two
 * simultaneous creates both read nine and both insert, which leaves eleven.
 * A transaction scoped advisory lock makes the count and the insert atomic
 * without a table level lock or a new constraint that would need a migration.
 */
export async function lockProjectEnvironmentCreates(
	tx: TenantTx,
	projectId: string,
): Promise<void> {
	await tx.execute(
		sql`select pg_advisory_xact_lock(hashtext(${`env:project:${projectId}`})::bigint)`,
	);
}

/**
 * Serialise variable writes inside one environment.
 *
 * Why: the two thousand variable cap is also a count followed by an insert,
 * and an import commits many rows at once. One lock per environment keeps the
 * cap exact and stops a single create from racing an import.
 */
export async function lockEnvironmentVariableWrites(
	tx: TenantTx,
	environmentId: string,
): Promise<void> {
	await tx.execute(
		sql`select pg_advisory_xact_lock(hashtext(${`env:variables:${environmentId}`})::bigint)`,
	);
}
