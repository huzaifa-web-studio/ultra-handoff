/**
 * Variable history read.
 *
 * Why a separate module: history is metadata only and never decrypts a value.
 * Keeping it apart from the write path makes it obvious that restoring an old
 * value is not implemented by accident. The ciphertext is retained so a future
 * restore feature can be added without a migration.
 *
 * Used by: routes/environments/variables.ts.
 */

import { APIError } from "better-auth/api";
import { and, desc, eq } from "drizzle-orm";

import {
	environmentVariable,
	environmentVariableRevision,
} from "../../db/schema";
import { withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import { loadUserMap } from "../user.service";
import {
	canReadEnvironment,
	loadEnvironmentRecord,
	requireProjectAccess,
	roleAtLeast,
} from "./access";
import type { VariableHistoryEntry } from "./types";

/** Keep the history short enough to stay cheap and useful. */
export const VARIABLE_HISTORY_LIMIT = 25;

/**
 * Read the last changes to one variable.
 *
 * A client never receives history: the metadata alone would confirm restricted
 * keys and reveal who edits what. Members see history of non restricted rows,
 * admins see every row.
 */
export async function listVariableHistory(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	variableId: string,
): Promise<{ entries: VariableHistoryEntry[] }> {
	const rows = await withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (access.role === "client") {
				throw new APIError("NOT_FOUND", {
					message: "That variable could not be found.",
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

			const [variable] = await tx
				.select({
					id: environmentVariable.id,
					restricted: environmentVariable.restricted,
				})
				.from(environmentVariable)
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.projectId, projectId),
						eq(environmentVariable.environmentId, environmentId),
						eq(environmentVariable.id, variableId),
					),
				)
				.limit(1);

			if (!variable) {
				throw new APIError("NOT_FOUND", {
					message: "That variable could not be found.",
				});
			}

			if (variable.restricted && !roleAtLeast(access.role, "admin")) {
				throw new APIError("FORBIDDEN", {
					message: "Only project admins and owners can read this history.",
				});
			}

			return tx
				.select({
					id: environmentVariableRevision.id,
					key: environmentVariableRevision.key,
					changeKind: environmentVariableRevision.changeKind,
					restricted: environmentVariableRevision.restricted,
					valueSet: environmentVariableRevision.valueSet,
					changedBy: environmentVariableRevision.changedBy,
					createdAt: environmentVariableRevision.createdAt,
				})
				.from(environmentVariableRevision)
				.where(
					and(
						eq(
							environmentVariableRevision.organizationId,
							tenant.organizationId,
						),
						eq(environmentVariableRevision.projectId, projectId),
						eq(environmentVariableRevision.environmentId, environmentId),
						eq(environmentVariableRevision.variableId, variableId),
					),
				)
				.orderBy(desc(environmentVariableRevision.createdAt))
				.limit(VARIABLE_HISTORY_LIMIT);
		},
	);

	const users = await loadUserMap(
		rows
			.map((row) => row.changedBy)
			.filter((id): id is string => typeof id === "string"),
	);

	return {
		entries: rows.map((row) => ({
			id: row.id,
			key: row.key,
			changeKind: row.changeKind as VariableHistoryEntry["changeKind"],
			restricted: row.restricted,
			valueSet: row.valueSet,
			changedBy: row.changedBy
				? {
						id: row.changedBy,
						name: users.get(row.changedBy)?.name ?? "Former member",
						image: users.get(row.changedBy)?.image ?? null,
					}
				: null,
			createdAt: row.createdAt.toISOString(),
		})),
	};
}
