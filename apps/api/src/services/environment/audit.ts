/**
 * Append only audit writer and reader for environment activity.
 *
 * Why a dedicated module: every write and every reveal must leave the same
 * shape of record, and forgetting one is a silent hole. Services call
 * `writeAudit` inside the same transaction as the change, so a committed change
 * always has a committed audit entry.
 *
 * The table has no UPDATE or DELETE policy, so this module deliberately offers
 * no way to change or remove a record.
 *
 * Used by: services/environment/.
 */

import { randomUUID } from "node:crypto";
import { APIError } from "better-auth/api";
import { and, desc, eq, sql } from "drizzle-orm";

import { environmentAuditLog, projectEnvironment } from "../../db/schema";
import { type TenantTx, withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import { loadProjectAccess } from "../project";
import { loadUserMap } from "../user.service";
import { canViewAudit } from "./access";
import type { AuditEntry, AuditListResult } from "./types";

/** Every action the trail can record. */
export type AuditAction =
	| "environment.created"
	| "environment.updated"
	| "environment.deleted"
	| "environment.restored"
	| "access.changed"
	| "variable.created"
	| "variable.updated"
	| "variable.renamed"
	| "variable.deleted"
	| "variable.restored"
	| "variable.revealed"
	| "environment.revealed"
	| "variable.exported"
	| "variables.imported"
	| "key.rotated";

/** Request metadata stored on sensitive actions. */
export type AuditRequestContext = {
	ip: string | null;
	userAgent: string | null;
};

/** One audit insert. */
export type AuditInput = {
	projectId: string;
	action: AuditAction;
	environmentId?: string | null;
	variableId?: string | null;
	keyName?: string | null;
	metadata?: Record<string, unknown>;
	request?: AuditRequestContext;
};

/**
 * Record one action.
 *
 * Metadata must never include a value, a ciphertext or a key. Callers pass
 * counts, modes and previous/next access levels only.
 */
export async function writeAudit(
	tx: TenantTx,
	tenant: TenantContext,
	input: AuditInput,
): Promise<void> {
	await tx.insert(environmentAuditLog).values({
		id: randomUUID(),
		organizationId: tenant.organizationId,
		projectId: input.projectId,
		environmentId: input.environmentId ?? null,
		variableId: input.variableId ?? null,
		actorUserId: tenant.userId,
		action: input.action,
		keyName: input.keyName ?? null,
		metadata: input.metadata ?? {},
		ip: input.request?.ip ?? null,
		userAgent: input.request?.userAgent ?? null,
	});
}

/**
 * Read the audit trail for one project.
 *
 * Newest first, keyset paged by `(created_at, id)`. The environment name is
 * resolved from a left join so a renamed environment reads correctly, and a
 * deleted one still shows its last name because the row is soft deleted rather
 * than removed.
 */
export async function listEnvironmentAudit(
	tenant: TenantContext,
	projectId: string,
	options: { cursor?: string | null; limit?: number; environmentId?: string },
): Promise<AuditListResult> {
	const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);

	const rows = await withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await loadProjectAccess(tx, tenant, projectId);

			if (!access) {
				throw new Error("Project not found.");
			}

			if (!canViewAudit(access.role)) {
				throw new APIError("FORBIDDEN", {
					message: "Only project admins and owners can read the audit trail.",
				});
			}

			const conditions = [
				eq(environmentAuditLog.organizationId, tenant.organizationId),
				eq(environmentAuditLog.projectId, projectId),
			];

			if (options.environmentId) {
				conditions.push(
					eq(environmentAuditLog.environmentId, options.environmentId),
				);
			}

			if (options.cursor) {
				// The cursor is `createdAt|id`, so two entries written in the same
				// millisecond still page without a duplicate or a gap.
				const [datePart, idPart] = options.cursor.split("|");
				const cursorDate = datePart ? new Date(datePart) : null;

				if (
					cursorDate &&
					!Number.isNaN(cursorDate.getTime()) &&
					idPart &&
					idPart.length > 0
				) {
					conditions.push(
						sql`(${environmentAuditLog.createdAt}, ${environmentAuditLog.id}) < (${cursorDate}, ${idPart})`,
					);
				}
			}

			return tx
				.select({
					id: environmentAuditLog.id,
					action: environmentAuditLog.action,
					environmentId: environmentAuditLog.environmentId,
					environmentName: projectEnvironment.name,
					variableId: environmentAuditLog.variableId,
					keyName: environmentAuditLog.keyName,
					metadata: environmentAuditLog.metadata,
					actorUserId: environmentAuditLog.actorUserId,
					ip: environmentAuditLog.ip,
					createdAt: environmentAuditLog.createdAt,
				})
				.from(environmentAuditLog)
				.leftJoin(
					projectEnvironment,
					eq(projectEnvironment.id, environmentAuditLog.environmentId),
				)
				.where(and(...conditions))
				.orderBy(
					desc(environmentAuditLog.createdAt),
					desc(environmentAuditLog.id),
				)
				.limit(limit + 1);
		},
	);

	const page = rows.slice(0, limit);
	const actors = await loadUserMap(
		page
			.map((row) => row.actorUserId)
			.filter((id): id is string => typeof id === "string"),
	);

	const entries: AuditEntry[] = page.map((row) => {
		const actor = row.actorUserId ? actors.get(row.actorUserId) : undefined;

		return {
			id: row.id,
			action: row.action,
			environmentId: row.environmentId,
			environmentName: row.environmentName,
			variableId: row.variableId,
			keyName: row.keyName,
			metadata: row.metadata,
			actor: row.actorUserId
				? {
						id: row.actorUserId,
						name: actor?.name ?? "Former member",
						image: actor?.image ?? null,
					}
				: null,
			ip: row.ip,
			createdAt: row.createdAt.toISOString(),
		};
	});

	return {
		entries,
		nextCursor:
			rows.length > limit && page.at(-1)
				? `${page.at(-1)?.createdAt.toISOString()}|${page.at(-1)?.id}`
				: null,
	};
}
