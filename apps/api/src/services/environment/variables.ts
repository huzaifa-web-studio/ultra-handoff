/**
 * Environment variable reads and writes.
 *
 * Why a service: every operation needs the same three checks in the same order
 * (project access, environment access, variable level restriction), and every
 * write needs the same transaction shape (encrypt, bump the environment
 * version, snapshot the old value, audit). Putting them here means a route can
 * never skip one.
 *
 * Values are decrypted only for an explicit reveal, an export or a revision
 * snapshot. A list never decrypts anything.
 *
 * Used by: routes/environments/.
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
import {
	environmentVariable,
	environmentVariableRevision,
	projectEnvironment,
} from "../../db/schema";
import { type TenantTx, withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import { isUniqueViolation } from "../project";
import { loadUserMap } from "../user.service";
import {
	assertWritableProject,
	canReadEnvironment,
	canRevealVariable,
	canViewAudit,
	canWriteVariables,
	loadEnvironmentRecord,
	lockEnvironmentVariableWrites,
	requireProjectAccess,
	roleAtLeast,
} from "./access";
import { type AuditRequestContext, writeAudit } from "./audit";
import { VARIABLE_HISTORY_LIMIT } from "./history";
import {
	openVariableValue,
	sealRevisionValue,
	sealVariableValue,
} from "./keyring";
import {
	ENV_KEY_PATTERN,
	ENV_MAX_TRANSFER_BYTES,
	ENV_MAX_VALUE_BYTES,
} from "./parse";
import type {
	CreateVariableResult,
	EnvironmentTarget,
	EnvironmentTargetSkip,
	RevealedVariable,
	VariableListResult,
	VariableSummary,
} from "./types";

/** A project environment may hold this many live variables. */
export const VARIABLE_MAX_PER_ENVIRONMENT = 2_000;

/** Note length shown under a key. */
export const VARIABLE_NOTE_MAX = 500;

/** Default page size for the variable table. */
const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 200;

/** One variable row as stored. */
type VariableRecord = typeof environmentVariable.$inferSelect;

/**
 * The columns a revision snapshot needs.
 *
 * Narrower than a full row so a create can build the revision before the
 * insert returns its generated columns.
 */
type RevisionSource = Pick<
	VariableRecord,
	| "projectId"
	| "environmentId"
	| "id"
	| "key"
	| "keyVersion"
	| "cryptoVersion"
	| "restricted"
	| "note"
	| "valueSet"
>;

/** One environment row as stored. */
type EnvironmentRecord = typeof projectEnvironment.$inferSelect;

/** Validate and normalise a variable key. */
export function validateVariableKey(key: string): string {
	const value = key.trim();

	if (!ENV_KEY_PATTERN.test(value)) {
		throw new APIError("BAD_REQUEST", {
			message:
				"A variable name must start with a letter or underscore and contain only letters, numbers, dots, dashes and underscores.",
		});
	}

	return value;
}

/** Validate an optional note. */
export function validateVariableNote(
	note: string | null | undefined,
): string | null {
	if (note == null) return null;

	const value = note.trim();

	if (value.length === 0) return null;

	if (value.length > VARIABLE_NOTE_MAX) {
		throw new APIError("BAD_REQUEST", {
			message: `The note must be ${VARIABLE_NOTE_MAX} characters or fewer.`,
		});
	}

	return value;
}

/** Validate a plaintext value before it is encrypted. */
export function validateVariableValue(value: string): string {
	if (Buffer.byteLength(value, "utf8") > ENV_MAX_VALUE_BYTES) {
		throw new APIError("BAD_REQUEST", {
			message: "A value must be 64 KB or smaller.",
		});
	}

	return value;
}

/** Escape a search term for a LIKE pattern. */
function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Translate the one expected unique violation into a readable conflict.
 *
 * The partial unique index on `(environment_id, lower(key))` is the concurrency
 * guard, and a direct API caller can hit it before the service check does.
 */
export function rethrowDuplicateKey(error: unknown): never {
	if (isUniqueViolation(error)) {
		throw new APIError("CONFLICT", {
			message: "A variable with this name already exists in this environment.",
		});
	}

	throw error;
}

/** Map a stored row with the viewer's per row capabilities. */
function toVariableSummary(
	role: string,
	environment: { isProtected: boolean; minRevealRole: string },
	row: VariableRecord,
	users: Map<string, { name: string; image: string | null }>,
): VariableSummary {
	const reader = canReadEnvironment(role, environment.minRevealRole);
	const writer = canWriteVariables(role, environment);
	const restrictedEditor = !row.restricted || roleAtLeast(role, "admin");

	const live = row.deletedAt === null;
	const revealable =
		live &&
		row.valueSet &&
		canRevealVariable(role, environment, row.restricted);

	return {
		id: row.id,
		key: row.key,
		note: row.note,
		restricted: row.restricted,
		valueSet: row.valueSet,
		// The size is metadata, and a member must not learn it for a value they
		// cannot reveal.
		valueLength: revealable ? row.valueLength : 0,
		version: row.version,
		lastRevealedAt: row.lastRevealedAt?.toISOString() ?? null,
		canReveal:
			live &&
			row.valueSet &&
			canRevealVariable(role, environment, row.restricted),
		/*
		 * Read access is part of every write capability. Without it a member
		 * could delete or restore a row in an admin only environment they
		 * cannot even list, which is the exact hole the QA pass found.
		 */
		canEdit: live && reader && writer && restrictedEditor,
		canDelete: live && reader && writer && restrictedEditor,
		canRestore: !live && reader && writer && restrictedEditor,
		deletedAt: row.deletedAt?.toISOString() ?? null,
		createdBy: row.createdBy
			? {
					id: row.createdBy,
					name: users.get(row.createdBy)?.name ?? "Former member",
					image: users.get(row.createdBy)?.image ?? null,
				}
			: null,
		updatedBy: row.updatedBy
			? {
					id: row.updatedBy,
					name: users.get(row.updatedBy)?.name ?? "Former member",
					image: users.get(row.updatedBy)?.image ?? null,
				}
			: null,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

/** Collect the user ids a page of rows references. */
function userIdsOf(rows: VariableRecord[]): string[] {
	const ids = new Set<string>();

	for (const row of rows) {
		if (row.createdBy) ids.add(row.createdBy);
		if (row.updatedBy) ids.add(row.updatedBy);
	}

	return [...ids];
}

/** Load one live variable inside one environment, or answer not found. */
async function loadVariable(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	variableId: string,
): Promise<VariableRecord | null> {
	const [row] = await tx
		.select()
		.from(environmentVariable)
		.where(
			and(
				eq(environmentVariable.organizationId, tenant.organizationId),
				eq(environmentVariable.projectId, projectId),
				eq(environmentVariable.environmentId, environmentId),
				eq(environmentVariable.id, variableId),
				isNull(environmentVariable.deletedAt),
			),
		)
		.limit(1);

	return row ?? null;
}

/** Increment the environment version so a reviewed import cannot go stale. */
export async function bumpEnvironmentVersion(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
): Promise<void> {
	await tx
		.update(projectEnvironment)
		.set({ version: sql`${projectEnvironment.version} + 1` })
		.where(
			and(
				eq(projectEnvironment.organizationId, tenant.organizationId),
				eq(projectEnvironment.projectId, projectId),
				eq(projectEnvironment.id, environmentId),
			),
		);
}

/**
 * Build one encrypted revision row.
 *
 * Why separate from the insert: a create already holds the plaintext, so it
 * can seal a revision without decrypting the row it just wrote. Import can
 * also collect many revision rows and insert them in one statement, which
 * keeps a large paste from turning into a query per key.
 */
export async function buildRevisionRow(
	tx: TenantTx,
	tenant: TenantContext,
	input: {
		variable: RevisionSource;
		changeKind: "created" | "updated" | "renamed" | "deleted" | "restored";
		plaintext: string;
	},
): Promise<typeof environmentVariableRevision.$inferInsert> {
	const revisionId = randomUUID();
	const sealed = await sealRevisionValue(tx, tenant, {
		projectId: input.variable.projectId,
		environmentId: input.variable.environmentId,
		variableId: input.variable.id,
		revisionId,
		key: input.variable.key,
		value: input.plaintext,
		keyVersion: input.variable.keyVersion,
	});

	return {
		id: revisionId,
		organizationId: tenant.organizationId,
		projectId: input.variable.projectId,
		environmentId: input.variable.environmentId,
		variableId: input.variable.id,
		key: input.variable.key,
		valueCiphertext: sealed.ciphertext,
		valueIv: sealed.iv,
		valueTag: sealed.tag,
		valueSet: input.variable.valueSet,
		keyVersion: input.variable.keyVersion,
		cryptoVersion: input.variable.cryptoVersion,
		restricted: input.variable.restricted,
		note: input.variable.note,
		changeKind: input.changeKind,
		changedBy: tenant.userId,
	};
}

/**
 * Snapshot the current value before it changes.
 *
 * The snapshot is re-encrypted with an AAD that includes the revision id, so a
 * revision cannot be swapped for the live row or vice versa.
 */
export async function writeRevision(
	tx: TenantTx,
	tenant: TenantContext,
	input: {
		environment: EnvironmentRecord;
		variable: VariableRecord;
		changeKind: "created" | "updated" | "renamed" | "deleted" | "restored";
	},
): Promise<void> {
	const plaintext = await openVariableValue(tx, tenant, input.variable);
	const revision = await buildRevisionRow(tx, tenant, {
		variable: input.variable,
		changeKind: input.changeKind,
		plaintext,
	});

	await tx.insert(environmentVariableRevision).values(revision);

	/*
	 * Keep a bounded history. Without this, a frequently edited 64 KB value
	 * would grow forever. The subquery keeps the newest 25 rows and is scoped
	 * to the same variable, so another variable's history is untouched.
	 */
	const staleIds = tx
		.select({ id: environmentVariableRevision.id })
		.from(environmentVariableRevision)
		.where(
			and(
				eq(environmentVariableRevision.organizationId, tenant.organizationId),
				eq(environmentVariableRevision.variableId, input.variable.id),
			),
		)
		.orderBy(
			desc(environmentVariableRevision.createdAt),
			desc(environmentVariableRevision.id),
		)
		.offset(VARIABLE_HISTORY_LIMIT);

	await tx
		.delete(environmentVariableRevision)
		.where(
			and(
				eq(environmentVariableRevision.organizationId, tenant.organizationId),
				inArray(environmentVariableRevision.id, staleIds),
			),
		);
}

/**
 * Record the first revision for a brand new variable.
 *
 * A new variable has no older value to snapshot, so the caller already holds
 * the plaintext and no pruning is needed.
 */
export async function writeCreatedRevision(
	tx: TenantTx,
	tenant: TenantContext,
	input: { variable: VariableRecord; plaintext: string },
): Promise<void> {
	const revision = await buildRevisionRow(tx, tenant, {
		variable: input.variable,
		changeKind: "created",
		plaintext: input.plaintext,
	});

	await tx.insert(environmentVariableRevision).values(revision);
}

/**
 * The variable table read for one environment.
 *
 * Restricted rows are hidden from clients entirely and shown as locked to
 * members. The search only looks at key names, because indexing plaintext
 * values would defeat encryption.
 */
export async function listVariables(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	options: {
		search?: string;
		cursor?: string | null;
		limit?: number;
		/** Read the trash instead of the live table. */
		deleted?: boolean;
	} = {},
): Promise<VariableListResult> {
	const limit = Math.min(
		Math.max(options.limit ?? DEFAULT_PAGE_SIZE, 1),
		MAX_PAGE_SIZE,
	);

	const data = await withTenant(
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

			if (options.deleted && access.role === "client") {
				throw new APIError("FORBIDDEN", {
					message: "You cannot see deleted variables.",
				});
			}

			const base = [
				eq(environmentVariable.organizationId, tenant.organizationId),
				eq(environmentVariable.projectId, projectId),
				eq(environmentVariable.environmentId, environmentId),
				options.deleted
					? isNotNull(environmentVariable.deletedAt)
					: isNull(environmentVariable.deletedAt),
			];

			if (access.role === "client") {
				base.push(eq(environmentVariable.restricted, false));
			}

			const search = options.search?.trim() ?? "";
			const searchCondition =
				search.length > 0
					? sql`${environmentVariable.key} ilike ${`%${escapeLike(search)}%`}`
					: undefined;

			const pageConditions = [...base];

			if (searchCondition) pageConditions.push(searchCondition);

			if (options.cursor) {
				pageConditions.push(
					sql`lower(${environmentVariable.key}) > ${options.cursor.toLowerCase()}`,
				);
			}

			const rows = await tx
				.select()
				.from(environmentVariable)
				.where(and(...pageConditions))
				.orderBy(
					asc(sql`lower(${environmentVariable.key})`),
					asc(environmentVariable.id),
				)
				.limit(limit + 1);

			const countConditions = searchCondition
				? [...base, searchCondition]
				: base;

			const [countRow] = await tx
				.select({ total: sql<number>`count(*)`.mapWith(Number) })
				.from(environmentVariable)
				.where(and(...countConditions));

			return {
				role: access.role,
				environment,
				rows,
				total: countRow?.total ?? 0,
				hasMore: rows.length > limit,
			};
		},
	);

	const page = data.rows.slice(0, limit);
	const users = await loadUserMap(userIdsOf(page));

	return {
		environmentId,
		variables: page.map((row) =>
			toVariableSummary(data.role, data.environment, row, users),
		),
		total: data.total,
		nextCursor: data.hasMore ? (page.at(-1)?.key ?? null) : null,
		viewer: {
			projectRole: data.role as ProjectRole,
			canWrite: canWriteVariables(data.role, data.environment),
			canManage: roleAtLeast(data.role, "admin"),
			canViewAudit: canViewAudit(data.role),
		},
	};
}

/**
 * Insert one variable row with its first revision and audit entry.
 *
 * Shared by the single create, the multi-environment create and the
 * missing-keys placeholder action, so every new row gets the same encryption,
 * history and audit treatment. The caller owns the permission and cap checks.
 */
export async function insertVariableRecord(
	tx: TenantTx,
	tenant: TenantContext,
	input: {
		projectId: string;
		environmentId: string;
		key: string;
		value: string;
		note: string | null;
		restricted: boolean;
		valueSet: boolean;
		request?: AuditRequestContext;
		metadata?: Record<string, unknown>;
		/** Set false for a bulk action that bumps the version once itself. */
		bumpVersion?: boolean;
	},
): Promise<VariableRecord> {
	const id = randomUUID();
	const sealed = await sealVariableValue(tx, tenant, {
		projectId: input.projectId,
		environmentId: input.environmentId,
		variableId: id,
		key: input.key,
		value: input.value,
	});

	let row: VariableRecord | undefined;

	try {
		[row] = await tx
			.insert(environmentVariable)
			.values({
				id,
				organizationId: tenant.organizationId,
				projectId: input.projectId,
				environmentId: input.environmentId,
				key: input.key,
				valueCiphertext: sealed.ciphertext,
				valueIv: sealed.iv,
				valueTag: sealed.tag,
				valueLength: sealed.valueLength,
				valueSet: input.valueSet,
				keyVersion: sealed.keyVersion,
				cryptoVersion: 1,
				restricted: input.restricted,
				note: input.note,
				createdBy: tenant.userId,
				updatedBy: tenant.userId,
			})
			.returning();
	} catch (error) {
		rethrowDuplicateKey(error);
	}

	if (!row) {
		throw new Error("Could not create the variable.");
	}

	if (input.bumpVersion !== false) {
		await bumpEnvironmentVersion(
			tx,
			tenant,
			input.projectId,
			input.environmentId,
		);
	}

	// The first history entry records that the key was added, which the UI
	// already labels but the write path used to skip.
	await writeCreatedRevision(tx, tenant, {
		variable: row,
		plaintext: input.value,
	});

	await writeAudit(tx, tenant, {
		projectId: input.projectId,
		environmentId: input.environmentId,
		variableId: row.id,
		action: "variable.created",
		keyName: input.key,
		metadata: input.metadata ?? { restricted: input.restricted },
		request: input.request,
	});

	return row;
}

/**
 * Create one variable, optionally as a placeholder in other environments.
 *
 * Why one transaction: the source value and every placeholder should appear
 * together or not at all. A selected environment that cannot accept the write
 * is skipped with a reason rather than failing the whole action, because a
 * member may add to Development while Production stays admin only.
 */
export async function createVariableMulti(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	input: {
		key: string;
		value: string;
		note?: string | null;
		restricted?: boolean;
		/** Additional environments that receive a "Not set" placeholder. */
		targetEnvironmentIds?: string[];
	},
	request?: AuditRequestContext,
): Promise<CreateVariableResult> {
	const key = validateVariableKey(input.key);
	const value = validateVariableValue(input.value);
	const note = validateVariableNote(input.note);
	const restricted = input.restricted === true;
	const targetIds = [...new Set(input.targetEnvironmentIds ?? [])].filter(
		(id) => id !== environmentId,
	);

	const data = await withTenant(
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

			if (restricted && !roleAtLeast(access.role, "admin")) {
				throw new APIError("FORBIDDEN", {
					message:
						"Only project admins and owners can create a restricted variable.",
				});
			}

			// Serialise the count and the insert so the per environment cap
			// cannot be exceeded by two simultaneous creates.
			await lockEnvironmentVariableWrites(tx, environmentId);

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

			if ((countRow?.total ?? 0) >= VARIABLE_MAX_PER_ENVIRONMENT) {
				throw new APIError("BAD_REQUEST", {
					message: `An environment can hold at most ${VARIABLE_MAX_PER_ENVIRONMENT} variables.`,
				});
			}

			const row = await insertVariableRecord(tx, tenant, {
				projectId,
				environmentId,
				key,
				value,
				note,
				restricted,
				valueSet: true,
				request,
				metadata: { restricted },
			});

			const created: EnvironmentTarget[] = [];
			const skipped: EnvironmentTargetSkip[] = [];

			for (const targetId of targetIds) {
				const target = await loadEnvironmentRecord(
					tx,
					tenant,
					projectId,
					targetId,
				);

				if (!target) {
					skipped.push({
						id: targetId,
						name: "Unknown environment",
						reason: "That environment could not be found.",
					});
					continue;
				}

				if (!canReadEnvironment(access.role, target.minRevealRole)) {
					skipped.push({
						id: target.id,
						name: target.name,
						reason: "You do not have access to this environment.",
					});
					continue;
				}

				if (!canWriteVariables(access.role, target)) {
					skipped.push({
						id: target.id,
						name: target.name,
						reason: target.isProtected
							? "This environment is protected. Ask an admin or owner."
							: "You cannot add variables to this environment.",
					});
					continue;
				}

				if (restricted && !roleAtLeast(access.role, "admin")) {
					skipped.push({
						id: target.id,
						name: target.name,
						reason:
							"Only project admins and owners can create a restricted variable.",
					});
					continue;
				}

				await lockEnvironmentVariableWrites(tx, target.id);

				const [existing] = await tx
					.select({ id: environmentVariable.id })
					.from(environmentVariable)
					.where(
						and(
							eq(environmentVariable.organizationId, tenant.organizationId),
							eq(environmentVariable.projectId, projectId),
							eq(environmentVariable.environmentId, target.id),
							isNull(environmentVariable.deletedAt),
							sql`lower(${environmentVariable.key}) = lower(${key})`,
						),
					)
					.limit(1);

				if (existing) {
					skipped.push({
						id: target.id,
						name: target.name,
						reason: "A variable with this name already exists.",
					});
					continue;
				}

				const [targetCount] = await tx
					.select({ total: sql<number>`count(*)`.mapWith(Number) })
					.from(environmentVariable)
					.where(
						and(
							eq(environmentVariable.organizationId, tenant.organizationId),
							eq(environmentVariable.projectId, projectId),
							eq(environmentVariable.environmentId, target.id),
							isNull(environmentVariable.deletedAt),
						),
					);

				if ((targetCount?.total ?? 0) >= VARIABLE_MAX_PER_ENVIRONMENT) {
					skipped.push({
						id: target.id,
						name: target.name,
						reason: "This environment is at its variable limit.",
					});
					continue;
				}

				await insertVariableRecord(tx, tenant, {
					projectId,
					environmentId: target.id,
					key,
					value: "",
					note,
					restricted,
					valueSet: false,
					request,
					metadata: {
						restricted,
						placeholder: true,
						sourceEnvironmentId: environmentId,
					},
				});

				created.push({ id: target.id, name: target.name });
			}

			return { row, role: access.role, environment, created, skipped };
		},
	);

	const users = await loadUserMap(userIdsOf([data.row]));

	return {
		variable: toVariableSummary(data.role, data.environment, data.row, users),
		created: data.created,
		skipped: data.skipped,
	};
}

/** Create one variable in a single environment. */
export async function createVariable(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	input: {
		key: string;
		value: string;
		note?: string | null;
		restricted?: boolean;
		targetEnvironmentIds?: string[];
	},
	request?: AuditRequestContext,
): Promise<VariableSummary> {
	const result = await createVariableMulti(
		tenant,
		projectId,
		environmentId,
		input,
		request,
	);

	return result.variable;
}

/** Update one variable. */
export async function updateVariable(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	variableId: string,
	input: {
		key?: string;
		value?: string;
		note?: string | null;
		restricted?: boolean;
		/** The row version the editor loaded, for optimistic concurrency. */
		version: number;
	},
	request?: AuditRequestContext,
): Promise<VariableSummary> {
	const nextKey =
		input.key !== undefined ? validateVariableKey(input.key) : undefined;
	const nextValue =
		input.value !== undefined ? validateVariableValue(input.value) : undefined;
	const nextNote =
		input.note !== undefined ? validateVariableNote(input.note) : undefined;

	const data = await withTenant(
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
					message: "You cannot edit variables in this environment.",
				});
			}

			const row = await loadVariable(
				tx,
				tenant,
				projectId,
				environmentId,
				variableId,
			);

			if (!row) {
				throw new APIError("NOT_FOUND", {
					message: "That variable could not be found.",
				});
			}

			if (row.version !== input.version) {
				throw new APIError("CONFLICT", {
					message:
						"Someone else changed this variable. Reload it and try again.",
				});
			}

			if (row.restricted && !roleAtLeast(access.role, "admin")) {
				throw new APIError("FORBIDDEN", {
					message:
						"Only project admins and owners can change a restricted variable.",
				});
			}

			if (input.restricted === true && !roleAtLeast(access.role, "admin")) {
				throw new APIError("FORBIDDEN", {
					message: "Only project admins and owners can restrict a variable.",
				});
			}

			const keyChanged = nextKey !== undefined && nextKey !== row.key;
			const valueChanged = nextValue !== undefined;
			const restrictedChanged =
				input.restricted !== undefined && input.restricted !== row.restricted;
			const noteChanged = nextNote !== undefined && nextNote !== row.note;

			const patch: Partial<typeof environmentVariable.$inferInsert> = {};

			if (keyChanged) patch.key = nextKey;
			if (nextNote !== undefined) patch.note = nextNote;
			if (input.restricted !== undefined) patch.restricted = input.restricted;
			// Writing a value turns a "Not set" placeholder into a real value,
			// including an intentional empty string.
			if (valueChanged) patch.valueSet = true;

			// The key name is part of the AAD, so a rename has to re-encrypt even
			// when the value itself did not change.
			if (keyChanged || valueChanged) {
				await writeRevision(tx, tenant, {
					environment,
					variable: row,
					changeKind: keyChanged ? "renamed" : "updated",
				});

				const plaintext = valueChanged
					? (nextValue as string)
					: await openVariableValue(tx, tenant, row);

				const sealed = await sealVariableValue(tx, tenant, {
					projectId,
					environmentId,
					variableId: row.id,
					key: nextKey ?? row.key,
					value: plaintext,
				});

				patch.valueCiphertext = sealed.ciphertext;
				patch.valueIv = sealed.iv;
				patch.valueTag = sealed.tag;
				patch.valueLength = sealed.valueLength;
				patch.keyVersion = sealed.keyVersion;
				patch.cryptoVersion = 1;
			}

			patch.version = row.version + 1;
			patch.updatedBy = tenant.userId;

			let updated: VariableRecord | undefined;

			try {
				[updated] = await tx
					.update(environmentVariable)
					.set(patch)
					.where(
						and(
							eq(environmentVariable.organizationId, tenant.organizationId),
							eq(environmentVariable.id, variableId),
							// The version is part of the write, not only a read check,
							// so two editors cannot both pass it and overwrite each
							// other with the last write.
							eq(environmentVariable.version, input.version),
						),
					)
					.returning();
			} catch (error) {
				rethrowDuplicateKey(error);
			}

			if (!updated) {
				throw new APIError("CONFLICT", {
					message:
						"Someone else changed this variable. Reload it and try again.",
				});
			}

			await bumpEnvironmentVersion(tx, tenant, projectId, environmentId);

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				variableId,
				action: keyChanged
					? "variable.renamed"
					: valueChanged || noteChanged || restrictedChanged
						? "variable.updated"
						: "variable.updated",
				keyName: updated.key,
				metadata: {
					keyChanged,
					valueChanged,
					noteChanged,
					restrictedChanged,
				},
				request,
			});

			return { row: updated, role: access.role, environment };
		},
	);

	const users = await loadUserMap(userIdsOf([data.row]));

	return toVariableSummary(data.role, data.environment, data.row, users);
}

/** Soft delete one variable. */
export async function deleteVariable(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	variableId: string,
	request?: AuditRequestContext,
): Promise<{ id: string; key: string }> {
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

			assertWritableProject(access.row.archivedAt);

			// A write capability is not enough on its own: a member must not
			// delete a row inside an environment they cannot even read.
			if (!canReadEnvironment(access.role, environment.minRevealRole)) {
				throw new APIError("FORBIDDEN", {
					message: "You do not have access to this environment.",
				});
			}

			if (!canWriteVariables(access.role, environment)) {
				throw new APIError("FORBIDDEN", {
					message: "You cannot delete variables in this environment.",
				});
			}

			const row = await loadVariable(
				tx,
				tenant,
				projectId,
				environmentId,
				variableId,
			);

			if (!row) {
				throw new APIError("NOT_FOUND", {
					message: "That variable could not be found.",
				});
			}

			if (row.restricted && !roleAtLeast(access.role, "admin")) {
				throw new APIError("FORBIDDEN", {
					message:
						"Only project admins and owners can delete a restricted variable.",
				});
			}

			await writeRevision(tx, tenant, {
				environment,
				variable: row,
				changeKind: "deleted",
			});

			await tx
				.update(environmentVariable)
				.set({
					deletedAt: new Date(),
					deletedBy: tenant.userId,
					version: row.version + 1,
					updatedBy: tenant.userId,
				})
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.id, variableId),
					),
				);

			await bumpEnvironmentVersion(tx, tenant, projectId, environmentId);

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				variableId,
				action: "variable.deleted",
				keyName: row.key,
				request,
			});

			return { id: row.id, key: row.key };
		},
	);
}

/** Restore a soft deleted variable. */
export async function restoreVariable(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	variableId: string,
): Promise<VariableSummary> {
	const data = await withTenant(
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

			assertWritableProject(access.row.archivedAt);

			// Same read requirement as delete: a member cannot restore a row in
			// an environment they cannot list.
			if (!canReadEnvironment(access.role, environment.minRevealRole)) {
				throw new APIError("FORBIDDEN", {
					message: "You do not have access to this environment.",
				});
			}

			if (!canWriteVariables(access.role, environment)) {
				throw new APIError("FORBIDDEN", {
					message: "You cannot restore variables in this environment.",
				});
			}

			await lockEnvironmentVariableWrites(tx, environmentId);

			const [row] = await tx
				.select()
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

			if (!row) {
				throw new APIError("NOT_FOUND", {
					message: "That variable could not be found.",
				});
			}

			if (!row.deletedAt) {
				throw new APIError("BAD_REQUEST", {
					message: "That variable is already live.",
				});
			}

			if (row.restricted && !roleAtLeast(access.role, "admin")) {
				throw new APIError("FORBIDDEN", {
					message:
						"Only project admins and owners can restore a restricted variable.",
				});
			}

			const [conflict] = await tx
				.select({ id: environmentVariable.id })
				.from(environmentVariable)
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.environmentId, environmentId),
						isNull(environmentVariable.deletedAt),
						sql`lower(${environmentVariable.key}) = lower(${row.key})`,
					),
				)
				.limit(1);

			if (conflict) {
				throw new APIError("CONFLICT", {
					message:
						"A live variable already uses this name. Rename it before restoring.",
				});
			}

			const [liveCountRow] = await tx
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

			if ((liveCountRow?.total ?? 0) >= VARIABLE_MAX_PER_ENVIRONMENT) {
				throw new APIError("BAD_REQUEST", {
					message: `An environment can hold at most ${VARIABLE_MAX_PER_ENVIRONMENT} variables.`,
				});
			}

			const [restored] = await tx
				.update(environmentVariable)
				.set({
					deletedAt: null,
					deletedBy: null,
					version: row.version + 1,
					updatedBy: tenant.userId,
				})
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.id, variableId),
					),
				)
				.returning();

			if (!restored) {
				throw new Error("Could not restore the variable.");
			}

			await bumpEnvironmentVersion(tx, tenant, projectId, environmentId);

			await writeRevision(tx, tenant, {
				environment,
				variable: restored,
				changeKind: "restored",
			});

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				variableId,
				action: "variable.restored",
				keyName: restored.key,
			});

			return { row: restored, role: access.role, environment };
		},
	);

	const users = await loadUserMap(userIdsOf([data.row]));

	return toVariableSummary(data.role, data.environment, data.row, users);
}

/** Decrypt and return one value. */
export async function revealVariable(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	variableId: string,
	request?: AuditRequestContext,
): Promise<RevealedVariable> {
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

			const row = await loadVariable(
				tx,
				tenant,
				projectId,
				environmentId,
				variableId,
			);

			if (!row) {
				throw new APIError("NOT_FOUND", {
					message: "That variable could not be found.",
				});
			}

			if (!row.valueSet) {
				throw new APIError("BAD_REQUEST", {
					message: "This variable has no value yet. Set a value first.",
				});
			}

			if (!canRevealVariable(access.role, environment, row.restricted)) {
				throw new APIError("FORBIDDEN", {
					message: "You cannot reveal this variable.",
				});
			}

			const value = await openVariableValue(tx, tenant, row);

			await tx
				.update(environmentVariable)
				// Keep `updatedAt` as the last change to the variable itself, so a
				// reveal does not make the row look edited.
				.set({ lastRevealedAt: new Date(), updatedAt: row.updatedAt })
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.id, row.id),
					),
				);

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				variableId: row.id,
				action: "variable.revealed",
				keyName: row.key,
				metadata: { restricted: row.restricted },
				request,
			});

			return { key: row.key, value };
		},
	);
}

/**
 * Decrypt every value the viewer may read, for a copy-all or an export.
 *
 * The query is capped and ordered by key so the output is stable. Restricted
 * rows are left out for anyone below admin, and the count of omitted values is
 * returned so the UI can say so instead of silently dropping them.
 */
export async function revealEnvironment(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	request?: AuditRequestContext,
): Promise<{
	environmentName: string;
	variables: RevealedVariable[];
	omitted: number;
	unset: number;
}> {
	const data = await withTenant(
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

			const mayRevealRestricted = roleAtLeast(access.role, "admin");

			const conditions = [
				eq(environmentVariable.organizationId, tenant.organizationId),
				eq(environmentVariable.projectId, projectId),
				eq(environmentVariable.environmentId, environmentId),
				isNull(environmentVariable.deletedAt),
			];

			if (!mayRevealRestricted) {
				conditions.push(eq(environmentVariable.restricted, false));
			}

			const rows = await tx
				.select()
				.from(environmentVariable)
				.where(and(...conditions))
				.orderBy(asc(sql`lower(${environmentVariable.key})`));

			// A whole environment can hold 2,000 values of 64 KB each. Refuse a
			// single response that would be large enough to freeze a tab or a
			// proxy, before any value is decrypted.
			const revealableRows = rows.filter((row) => row.valueSet);
			const unset = rows.length - revealableRows.length;
			const totalBytes = revealableRows.reduce(
				(sum, row) => sum + row.valueLength,
				0,
			);

			if (totalBytes > ENV_MAX_TRANSFER_BYTES) {
				throw new APIError("BAD_REQUEST", {
					message:
						"This environment is too large to reveal in one request. Reveal values individually or split the environment.",
				});
			}

			const variables: RevealedVariable[] = [];

			for (const row of revealableRows) {
				variables.push({
					key: row.key,
					value: await openVariableValue(tx, tenant, row),
				});
			}

			const [restrictedRow] = await tx
				.select({ total: sql<number>`count(*)`.mapWith(Number) })
				.from(environmentVariable)
				.where(
					and(
						eq(environmentVariable.organizationId, tenant.organizationId),
						eq(environmentVariable.projectId, projectId),
						eq(environmentVariable.environmentId, environmentId),
						isNull(environmentVariable.deletedAt),
						eq(environmentVariable.restricted, true),
					),
				);

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				action: "environment.revealed",
				metadata: {
					count: variables.length,
					omitted: mayRevealRestricted ? 0 : (restrictedRow?.total ?? 0),
					unset,
				},
				request,
			});

			return {
				environmentName: environment.name,
				variables,
				omitted: mayRevealRestricted ? 0 : (restrictedRow?.total ?? 0),
				unset,
			};
		},
	);

	return data;
}
