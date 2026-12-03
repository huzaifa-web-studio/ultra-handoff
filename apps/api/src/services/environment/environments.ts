/**
 * Environment lifecycle and the environments read.
 *
 * Why a service: the rail, the settings dialog and every variable write need
 * the same access decision and the same default environments. Creating them
 * lazily on first open means a project that never uses the feature has no rows,
 * and a project that opens it once always has the three expected rooms.
 *
 * Used by: routes/environments/index.ts and the other environment services.
 */

import { randomUUID } from "node:crypto";
import { APIError } from "better-auth/api";
import {
	and,
	asc,
	desc,
	eq,
	inArray,
	isNotNull,
	isNull,
	sql,
} from "drizzle-orm";

import type { ProjectRole } from "../../auth/project-permissions";
import { environmentVariable, projectEnvironment } from "../../db/schema";
import { type TenantTx, withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import {
	assertWritableProject,
	canDeleteEnvironment,
	canManageEnvironments,
	canReadEnvironment,
	canWriteVariables,
	type EnvironmentRecord,
	highestSettableRole,
	isEnvironmentRole,
	loadEnvironmentRecord,
	lockProjectEnvironmentCreates,
	requireProjectAccess,
	roleAtLeast,
} from "./access";
import { writeAudit } from "./audit";
import type {
	EnvironmentListResult,
	EnvironmentRole,
	EnvironmentSummary,
} from "./types";

/** A project may keep ten environments, which is plenty for real delivery. */
export const ENVIRONMENT_MAX_PER_PROJECT = 10;

/** Name and description limits, shared by the route validators. */
export const ENVIRONMENT_NAME_MAX = 60;
export const ENVIRONMENT_DESCRIPTION_MAX = 200;

/** The three environments every project starts with. */
const DEFAULT_ENVIRONMENTS: ReadonlyArray<{
	name: string;
	slug: string;
	minRevealRole: EnvironmentRole;
	isProtected: boolean;
	position: number;
	description: string;
}> = [
	{
		name: "Development",
		slug: "development",
		minRevealRole: "member",
		isProtected: false,
		position: 0,
		description: "Local and feature branch configuration.",
	},
	{
		name: "Staging",
		slug: "staging",
		minRevealRole: "member",
		isProtected: false,
		position: 1,
		description: "Pre-release verification.",
	},
	{
		name: "Production",
		slug: "production",
		minRevealRole: "admin",
		isProtected: true,
		position: 2,
		description: "Live customer configuration. Handle with care.",
	},
];

/** Validate and normalise an environment name. */
export function validateEnvironmentName(name: string): string {
	const value = name.trim();

	if (value.length === 0 || value.length > ENVIRONMENT_NAME_MAX) {
		throw new APIError("BAD_REQUEST", {
			message: `The environment name must be between 1 and ${ENVIRONMENT_NAME_MAX} characters.`,
		});
	}

	return value;
}

/** Validate an optional description. Empty becomes null. */
export function validateEnvironmentDescription(
	description: string | null | undefined,
): string | null {
	if (description == null) return null;

	const value = description.trim();

	if (value.length === 0) return null;

	if (value.length > ENVIRONMENT_DESCRIPTION_MAX) {
		throw new APIError("BAD_REQUEST", {
			message: `The description must be ${ENVIRONMENT_DESCRIPTION_MAX} characters or fewer.`,
		});
	}

	return value;
}

/** Build a URL safe slug from a display name. */
function slugify(name: string): string {
	const ascii = name
		.normalize("NFKD")
		.replace(/[^\x20-\x7e]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48);

	return ascii.length > 0 ? ascii : "environment";
}

/** True when the two names describe the same environment. */
function nameMatches(
	actual: string,
	confirmation: string | undefined,
): boolean {
	return (
		confirmation != null &&
		confirmation.trim().toLowerCase() === actual.trim().toLowerCase()
	);
}

/** Reject a confirmation that does not match, for destructive actions. */
function requireConfirmation(name: string, confirmation: string | undefined) {
	if (!nameMatches(name, confirmation)) {
		throw new APIError("BAD_REQUEST", {
			message: `Type "${name}" to confirm this change.`,
		});
	}
}

/** Capabilities for one environment, from the project role. */
function capabilitiesFor(role: string, environment: EnvironmentRecord) {
	const canRead = canReadEnvironment(role, environment.minRevealRole);

	return {
		canRead,
		canReveal: canRead,
		canWrite: canRead && canWriteVariables(role, environment),
		canManage: canManageEnvironments(role),
		canDelete: canDeleteEnvironment(role),
	};
}

/** Count live variables per environment, split by restricted. */
async function loadCounts(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	environmentIds: string[],
): Promise<Map<string, { total: number; restricted: number }>> {
	if (environmentIds.length === 0) return new Map();

	const rows = await tx
		.select({
			environmentId: environmentVariable.environmentId,
			total: sql<number>`count(*)`.mapWith(Number),
			restricted:
				sql<number>`count(*) filter (where ${environmentVariable.restricted})`.mapWith(
					Number,
				),
		})
		.from(environmentVariable)
		.where(
			and(
				eq(environmentVariable.organizationId, tenant.organizationId),
				eq(environmentVariable.projectId, projectId),
				isNull(environmentVariable.deletedAt),
				inArray(environmentVariable.environmentId, environmentIds),
			),
		)
		.groupBy(environmentVariable.environmentId);

	return new Map(
		rows.map((row) => [
			row.environmentId,
			{ total: row.total, restricted: row.restricted },
		]),
	);
}

/** Map one environment row with the viewer's capabilities and honest counts. */
function toSummary(
	role: string,
	environment: EnvironmentRecord,
	counts: { total: number; restricted: number } | undefined,
): EnvironmentSummary {
	const capabilities = capabilitiesFor(role, environment);

	// A client never learns that a restricted key exists, so the visible total
	// excludes it and the restricted count stays zero.
	const total = counts?.total ?? 0;
	const restricted = counts?.restricted ?? 0;
	const variableCount = role === "client" ? total - restricted : total;

	return {
		id: environment.id,
		name: environment.name,
		slug: environment.slug,
		description: environment.description,
		position: environment.position,
		minRevealRole: isEnvironmentRole(environment.minRevealRole)
			? environment.minRevealRole
			: "member",
		isProtected: environment.isProtected,
		variableCount,
		restrictedCount: role === "client" ? 0 : restricted,
		...capabilities,
		version: environment.version,
		deletedAt: environment.deletedAt?.toISOString() ?? null,
		createdAt: environment.createdAt.toISOString(),
		updatedAt: environment.updatedAt.toISOString(),
	};
}

/**
 * Create the three defaults the first time a staff member opens the tab.
 *
 * A client never triggers this, and the partial unique index makes two
 * simultaneous opens insert one set.
 */
async function ensureDefaultEnvironments(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
): Promise<void> {
	const [existing] = await tx
		.select({ id: projectEnvironment.id })
		.from(projectEnvironment)
		.where(
			and(
				eq(projectEnvironment.organizationId, tenant.organizationId),
				eq(projectEnvironment.projectId, projectId),
				isNull(projectEnvironment.deletedAt),
			),
		)
		.limit(1);

	if (existing) return;

	await tx
		.insert(projectEnvironment)
		.values(
			DEFAULT_ENVIRONMENTS.map((environment) => ({
				id: randomUUID(),
				organizationId: tenant.organizationId,
				projectId,
				name: environment.name,
				slug: environment.slug,
				description: environment.description,
				position: environment.position,
				minRevealRole: environment.minRevealRole,
				isProtected: environment.isProtected,
				createdBy: tenant.userId,
			})),
		)
		.onConflictDoNothing();
}

/** The environments rail read. */
export async function listEnvironments(
	tenant: TenantContext,
	projectId: string,
): Promise<EnvironmentListResult> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);
			const role = access.role;

			if (roleAtLeast(role, "member")) {
				await ensureDefaultEnvironments(tx, tenant, projectId);
			}

			const rows = await tx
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

			const visible = rows.filter((row) =>
				canReadEnvironment(role, row.minRevealRole),
			);
			const counts = await loadCounts(
				tx,
				tenant,
				projectId,
				visible.map((row) => row.id),
			);

			return {
				projectId,
				environments: visible.map((row) =>
					toSummary(role, row, counts.get(row.id)),
				),
				viewer: {
					projectRole: role as ProjectRole,
					clientAccessEnabled: rows.some(
						(row) => row.minRevealRole === "client",
					),
					canCreate: canManageEnvironments(role),
					canViewAudit: roleAtLeast(role, "admin"),
					isClient: role === "client",
				},
			};
		},
	);
}

/** Find a slug that is free among the live environments of a project. */
async function availableSlug(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	name: string,
): Promise<string> {
	const base = slugify(name);

	const rows = await tx
		.select({ slug: projectEnvironment.slug })
		.from(projectEnvironment)
		.where(
			and(
				eq(projectEnvironment.organizationId, tenant.organizationId),
				eq(projectEnvironment.projectId, projectId),
				isNull(projectEnvironment.deletedAt),
			),
		);

	const taken = new Set(rows.map((row) => row.slug));

	if (!taken.has(base)) return base;

	for (let suffix = 2; suffix < 100; suffix += 1) {
		const candidate = `${base}-${suffix}`;

		if (!taken.has(candidate)) return candidate;
	}

	throw new APIError("BAD_REQUEST", {
		message: "There are too many environments with a similar name.",
	});
}

/** Create one environment. Admins and owners only. */
export async function createEnvironment(
	tenant: TenantContext,
	projectId: string,
	input: {
		name: string;
		description?: string | null;
		position?: number;
	},
): Promise<EnvironmentSummary> {
	const name = validateEnvironmentName(input.name);
	const description = validateEnvironmentDescription(input.description);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (!canManageEnvironments(access.role)) {
				throw new APIError("FORBIDDEN", {
					message: "Only project admins and owners can add environments.",
				});
			}

			assertWritableProject(access.row.archivedAt);

			// Serialise the count and the insert so two simultaneous creates
			// cannot both pass the ten environment cap.
			await lockProjectEnvironmentCreates(tx, projectId);

			const [countRow] = await tx
				.select({ total: sql<number>`count(*)`.mapWith(Number) })
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						isNull(projectEnvironment.deletedAt),
					),
				);

			if ((countRow?.total ?? 0) >= ENVIRONMENT_MAX_PER_PROJECT) {
				throw new APIError("BAD_REQUEST", {
					message: `A project can have at most ${ENVIRONMENT_MAX_PER_PROJECT} environments.`,
				});
			}

			const slug = await availableSlug(tx, tenant, projectId, name);

			const [maxRow] = await tx
				.select({
					position:
						sql<number>`coalesce(max(${projectEnvironment.position}), -1)`.mapWith(
							Number,
						),
				})
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						isNull(projectEnvironment.deletedAt),
					),
				);

			const [row] = await tx
				.insert(projectEnvironment)
				.values({
					id: randomUUID(),
					organizationId: tenant.organizationId,
					projectId,
					name,
					slug,
					description,
					position: input.position ?? (maxRow?.position ?? -1) + 1,
					minRevealRole: "member",
					isProtected: false,
					createdBy: tenant.userId,
				})
				.returning();

			if (!row) {
				throw new Error("Could not create the environment.");
			}

			await writeAudit(tx, tenant, {
				projectId,
				environmentId: row.id,
				action: "environment.created",
				metadata: { name, slug },
			});

			return toSummary(access.role, row, { total: 0, restricted: 0 });
		},
	);
}

/** Load one environment summary with current counts. */
export async function getEnvironment(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
): Promise<EnvironmentSummary> {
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
				throw new APIError(
					access.role === "client" ? "NOT_FOUND" : "FORBIDDEN",
					{
						message:
							access.role === "client"
								? "That environment could not be found."
								: "You do not have access to this environment.",
					},
				);
			}

			const counts = await loadCounts(tx, tenant, projectId, [environment.id]);

			return toSummary(access.role, environment, counts.get(environment.id));
		},
	);
}

/** Update the settings of one environment. */
export async function updateEnvironment(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	input: {
		name?: string;
		description?: string | null;
		position?: number;
		minRevealRole?: EnvironmentRole;
		isProtected?: boolean;
		/** Required when opening the environment to clients. */
		confirmName?: string;
	},
): Promise<EnvironmentSummary> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (!canManageEnvironments(access.role)) {
				throw new APIError("FORBIDDEN", {
					message: "Only project admins and owners can change an environment.",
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

			// An environment above the actor's own level is not theirs to
			// reconfigure, even when they can manage other environments.
			if (!canReadEnvironment(access.role, environment.minRevealRole)) {
				throw new APIError("FORBIDDEN", {
					message: "You do not have access to this environment.",
				});
			}

			assertWritableProject(access.row.archivedAt);

			const patch: Partial<typeof projectEnvironment.$inferInsert> = {};

			if (input.name !== undefined) {
				patch.name = validateEnvironmentName(input.name);
			}

			if (input.description !== undefined) {
				patch.description = validateEnvironmentDescription(input.description);
			}

			if (input.position !== undefined) {
				patch.position = Math.max(0, Math.trunc(input.position));
			}

			if (input.isProtected !== undefined) {
				// Sending the current value is not a change, so an admin saving
				// the form must not be rejected for a field they cannot edit.
				if (
					input.isProtected !== environment.isProtected &&
					!roleAtLeast(access.role, "owner")
				) {
					throw new APIError("FORBIDDEN", {
						message:
							"Only project owners can protect or unprotect an environment.",
					});
				}

				patch.isProtected = input.isProtected;
			}

			let accessChanged = false;

			if (input.minRevealRole !== undefined) {
				if (!isEnvironmentRole(input.minRevealRole)) {
					throw new APIError("BAD_REQUEST", {
						message: "Unknown access level.",
					});
				}

				const highest = highestSettableRole(access.role);

				// An actor can never raise the bar above their own role, which
				// would lock them out of an environment they can manage.
				if (!roleAtLeast(access.role, input.minRevealRole)) {
					throw new APIError("FORBIDDEN", {
						message: `You cannot set access above your own role (${highest}).`,
					});
				}

				if (input.minRevealRole !== environment.minRevealRole) {
					/*
					 * Opening an environment to clients is a deliberate, typed
					 * confirmation because it changes who can read real secrets.
					 * The team has to name the environment, not just click through.
					 */
					if (input.minRevealRole === "client") {
						// Confirm the name that will be stored, which matters when
						// the same save renames the environment.
						requireConfirmation(
							patch.name ?? environment.name,
							input.confirmName,
						);
					}

					patch.minRevealRole = input.minRevealRole;
					accessChanged = true;
				}
			}

			if (Object.keys(patch).length === 0) {
				const counts = await loadCounts(tx, tenant, projectId, [
					environment.id,
				]);

				return toSummary(access.role, environment, counts.get(environment.id));
			}

			const [updated] = await tx
				.update(projectEnvironment)
				.set(patch)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						eq(projectEnvironment.id, environmentId),
					),
				)
				.returning();

			if (!updated) {
				throw new Error("Could not update the environment.");
			}

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				action: accessChanged ? "access.changed" : "environment.updated",
				metadata: accessChanged
					? {
							previousRole: environment.minRevealRole,
							nextRole: updated.minRevealRole,
							confirmationRequired: updated.minRevealRole === "client",
						}
					: { fields: Object.keys(patch) },
			});

			const counts = await loadCounts(tx, tenant, projectId, [environment.id]);

			return toSummary(access.role, updated, counts.get(environment.id));
		},
	);
}

/** Soft delete one environment. Owner only, never a protected one. */
export async function deleteEnvironment(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	confirmation: string | undefined,
): Promise<{ id: string; name: string }> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (!canDeleteEnvironment(access.role)) {
				throw new APIError("FORBIDDEN", {
					message: "Only a project owner can delete an environment.",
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

			if (environment.isProtected) {
				throw new APIError("BAD_REQUEST", {
					message:
						"This environment is protected. Unprotect it before deleting it.",
				});
			}

			assertWritableProject(access.row.archivedAt);
			requireConfirmation(environment.name, confirmation);

			await tx
				.update(projectEnvironment)
				.set({ deletedAt: new Date(), deletedBy: tenant.userId })
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						eq(projectEnvironment.id, environmentId),
					),
				);

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				action: "environment.deleted",
				metadata: { name: environment.name },
			});

			return { id: environment.id, name: environment.name };
		},
	);
}

/** Restore a soft deleted environment. Owner only. */
export async function restoreEnvironment(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
): Promise<EnvironmentSummary> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (!canDeleteEnvironment(access.role)) {
				throw new APIError("FORBIDDEN", {
					message: "Only a project owner can restore an environment.",
				});
			}

			const environment = await loadEnvironmentRecord(
				tx,
				tenant,
				projectId,
				environmentId,
				{ includeDeleted: true },
			);

			if (!environment) {
				throw new APIError("NOT_FOUND", {
					message: "That environment could not be found.",
				});
			}

			if (!environment.deletedAt) {
				throw new APIError("BAD_REQUEST", {
					message: "That environment is already live.",
				});
			}

			assertWritableProject(access.row.archivedAt);

			// Restoration is an insert from the cap's point of view, so take the
			// same project lock and re-check the live count.
			await lockProjectEnvironmentCreates(tx, projectId);

			const [liveCountRow] = await tx
				.select({ total: sql<number>`count(*)`.mapWith(Number) })
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						isNull(projectEnvironment.deletedAt),
					),
				);

			if ((liveCountRow?.total ?? 0) >= ENVIRONMENT_MAX_PER_PROJECT) {
				throw new APIError("BAD_REQUEST", {
					message: `A project can have at most ${ENVIRONMENT_MAX_PER_PROJECT} environments.`,
				});
			}

			const [conflict] = await tx
				.select({ id: projectEnvironment.id })
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						eq(projectEnvironment.slug, environment.slug),
						isNull(projectEnvironment.deletedAt),
					),
				)
				.limit(1);

			if (conflict) {
				throw new APIError("CONFLICT", {
					message:
						"Another live environment uses this name. Rename or delete it first.",
				});
			}

			const [restored] = await tx
				.update(projectEnvironment)
				.set({ deletedAt: null, deletedBy: null })
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						eq(projectEnvironment.id, environmentId),
					),
				)
				.returning();

			if (!restored) {
				throw new Error("Could not restore the environment.");
			}

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				action: "environment.restored",
				metadata: { name: restored.name },
			});

			const counts = await loadCounts(tx, tenant, projectId, [restored.id]);

			return toSummary(access.role, restored, counts.get(restored.id));
		},
	);
}

/**
 * The deleted environments an owner can restore.
 *
 * Why owner only: deletion and restoration are the same permission. A deleted
 * environment is read only here, because restoring it is the only action.
 */
export async function listDeletedEnvironments(
	tenant: TenantContext,
	projectId: string,
): Promise<{ environments: EnvironmentSummary[] }> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireProjectAccess(tx, tenant, projectId);

			if (!canDeleteEnvironment(access.role)) {
				throw new APIError("FORBIDDEN", {
					message: "Only a project owner can see deleted environments.",
				});
			}

			const rows = await tx
				.select()
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						isNotNull(projectEnvironment.deletedAt),
					),
				)
				.orderBy(desc(projectEnvironment.deletedAt));

			const counts = await loadCounts(
				tx,
				tenant,
				projectId,
				rows.map((row) => row.id),
			);

			return {
				environments: rows.map((row) => ({
					...toSummary(access.role, row, counts.get(row.id)),
					// A deleted environment can only be restored.
					canRead: true,
					canReveal: false,
					canWrite: false,
					canManage: false,
					canDelete: false,
				})),
			};
		},
	);
}
