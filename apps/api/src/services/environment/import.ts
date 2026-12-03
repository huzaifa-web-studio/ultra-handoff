/**
 * Bulk import of a pasted `.env` file.
 *
 * Why a preview and a commit: a paste is the fastest way to add a whole
 * environment and also the fastest way to overwrite something important. The
 * preview parses, checks permissions and reports exactly what would change
 * without writing. The commit re-parses the same text on the server, so a stale
 * preview can never be trusted into a write.
 *
 * Every write goes through the same encryption and the same version check as a
 * single edit. Replace-all additionally requires typing the environment name.
 *
 * Used by: routes/environments/import.ts.
 */

import { randomUUID } from "node:crypto";
import { APIError } from "better-auth/api";
import { and, eq, isNull } from "drizzle-orm";

import {
	environmentVariable,
	environmentVariableRevision,
	projectEnvironment,
} from "../../db/schema";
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
import { type AuditRequestContext, writeAudit } from "./audit";
import { openVariableValue, sealVariableValue } from "./keyring";
import { ENV_MAX_IMPORT_BYTES, parseEnvironmentText } from "./parse";
import type {
	ImportCommitResult,
	ImportMode,
	ImportPreviewResult,
	ImportRow,
} from "./types";
import {
	buildRevisionRow,
	rethrowDuplicateKey,
	VARIABLE_MAX_PER_ENVIRONMENT,
	validateVariableKey,
	validateVariableValue,
	writeRevision,
} from "./variables";

/** One stored variable row. */
type VariableRecord = typeof environmentVariable.$inferSelect;

/** Everything the preview and commit share. */
type ImportContext = {
	role: string;
	environment: typeof projectEnvironment.$inferSelect;
	rows: VariableRecord[];
	byKey: Map<string, VariableRecord>;
};

/**
 * Load the environment and its live rows for one import.
 *
 * One read for the whole environment is cheaper than a lookup per parsed key,
 * and the table is capped at two thousand rows.
 */
async function loadImportContext(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
): Promise<ImportContext> {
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
			message: "You cannot import variables into this environment.",
		});
	}

	const rows = await tx
		.select()
		.from(environmentVariable)
		.where(
			and(
				eq(environmentVariable.organizationId, tenant.organizationId),
				eq(environmentVariable.projectId, projectId),
				eq(environmentVariable.environmentId, environmentId),
				isNull(environmentVariable.deletedAt),
			),
		);

	return {
		role: access.role,
		environment,
		rows,
		byKey: new Map(rows.map((row) => [row.key.toLowerCase(), row])),
	};
}

/** Compare one stored value without ever returning it. */
async function storedValueMatches(
	tx: TenantTx,
	tenant: TenantContext,
	row: VariableRecord,
	value: string,
): Promise<boolean> {
	// A placeholder has no value, so any paste value is a real change.
	if (!row.valueSet) return false;

	try {
		return (await openVariableValue(tx, tenant, row)) === value;
	} catch {
		// A row that cannot be decrypted is treated as changed, so the import
		// repairs it instead of leaving a value nobody can read.
		return false;
	}
}

/**
 * Parse and diff a paste without writing anything.
 *
 * Every parsed line gets an action. A restricted row a member may not touch is
 * an error on that line, never a silent skip, because a skipped key looks like
 * success and hides the fact that production was left stale.
 */
export async function previewEnvironmentImport(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	text: string,
	mode: ImportMode,
): Promise<ImportPreviewResult> {
	const parsed = parseEnvironmentText(text);

	if (Buffer.byteLength(text, "utf8") > ENV_MAX_IMPORT_BYTES) {
		throw new APIError("BAD_REQUEST", {
			message: "A paste is limited to 1 MB.",
		});
	}

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const context = await loadImportContext(
				tx,
				tenant,
				projectId,
				environmentId,
			);

			const isAdmin = roleAtLeast(context.role, "admin");
			const rows: ImportRow[] = [];
			let create = 0;
			let update = 0;
			let unchanged = 0;
			let error = 0;

			for (const variable of parsed.variables) {
				const existing = context.byKey.get(variable.key.toLowerCase());

				if (!existing) {
					rows.push({
						line: variable.line,
						key: variable.key,
						action: "create",
						restricted: false,
						reason: null,
					});
					create += 1;
					continue;
				}

				if (existing.restricted && !isAdmin) {
					rows.push({
						line: variable.line,
						key: variable.key,
						action: "error",
						restricted: true,
						reason: "This key is restricted. Ask a project admin to import it.",
					});
					error += 1;
					continue;
				}

				const same = await storedValueMatches(
					tx,
					tenant,
					existing,
					variable.value,
				);

				rows.push({
					line: variable.line,
					key: variable.key,
					action: same ? "unchanged" : "update",
					restricted: existing.restricted,
					reason: same ? null : "The stored value is different.",
				});

				if (same) unchanged += 1;
				else update += 1;
			}

			// Replace-all removes every live key the paste does not mention.
			const incoming = new Set(
				parsed.variables.map((variable) => variable.key.toLowerCase()),
			);
			const removable =
				mode === "replace_all"
					? context.rows.filter((row) => !incoming.has(row.key.toLowerCase()))
							.length
					: 0;

			if (mode === "replace_all" && !isAdmin) {
				throw new APIError("FORBIDDEN", {
					message:
						"Only project admins and owners can replace a whole environment.",
				});
			}

			return {
				environmentId,
				version: context.environment.version,
				rows,
				issues: parsed.issues,
				duplicates: parsed.duplicates,
				summary: { create, update, unchanged, error, remove: removable },
				hasErrors: parsed.hasErrors || error > 0,
			};
		},
	);
}

/**
 * Apply a paste.
 *
 * The environment row is locked for the duration, so two imports cannot both
 * pass the version check and interleave. Unchanged values are skipped, which
 * keeps the audit honest and avoids pointless ciphertext churn.
 */
export async function commitEnvironmentImport(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	input: {
		text: string;
		mode: ImportMode;
		expectedVersion: number;
		/** Required for replace-all, matched against the environment name. */
		confirmName?: string;
	},
	request?: AuditRequestContext,
): Promise<ImportCommitResult> {
	if (Buffer.byteLength(input.text, "utf8") > ENV_MAX_IMPORT_BYTES) {
		throw new APIError("BAD_REQUEST", {
			message: "A paste is limited to 1 MB.",
		});
	}

	const parsed = parseEnvironmentText(input.text);

	if (parsed.hasErrors) {
		throw new APIError("BAD_REQUEST", {
			message: "Fix the highlighted lines before importing.",
		});
	}

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			// Serialise against single variable creates and other imports before
			// the live rows are read, so the cap check sees a stable count.
			await lockEnvironmentVariableWrites(tx, environmentId);

			const context = await loadImportContext(
				tx,
				tenant,
				projectId,
				environmentId,
			);

			// Serialise the whole import on the environment row. A version check
			// alone leaves a window where two imports both read the same version.
			const [locked] = await tx
				.select()
				.from(projectEnvironment)
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.projectId, projectId),
						eq(projectEnvironment.id, environmentId),
					),
				)
				.for("update")
				.limit(1);

			if (!locked) {
				throw new APIError("NOT_FOUND", {
					message: "That environment could not be found.",
				});
			}

			if (locked.version !== input.expectedVersion) {
				throw new APIError("CONFLICT", {
					message:
						"This environment changed since the preview. Reload and review again.",
				});
			}

			const isAdmin = roleAtLeast(context.role, "admin");

			if (input.mode === "replace_all") {
				if (!isAdmin) {
					throw new APIError("FORBIDDEN", {
						message:
							"Only project admins and owners can replace a whole environment.",
					});
				}

				if (
					input.confirmName?.trim().toLowerCase() !==
					context.environment.name.trim().toLowerCase()
				) {
					throw new APIError("BAD_REQUEST", {
						message: `Type "${context.environment.name}" to replace the whole environment.`,
					});
				}
			}

			// Permission check over the whole paste before the first write.
			for (const variable of parsed.variables) {
				const existing = context.byKey.get(variable.key.toLowerCase());

				if (existing?.restricted && !isAdmin) {
					throw new APIError("FORBIDDEN", {
						message: `"${existing.key}" is restricted. Ask a project admin to import it.`,
					});
				}
			}

			const liveCount = context.rows.length;
			const incomingKeys = new Set<string>();
			/*
			 * Creates are collected and written in one insert each for the rows
			 * and their first revision. A paste of a thousand keys therefore
			 * costs two statements instead of a statement per key, which is the
			 * difference between a short lock and a long one.
			 */
			const pendingCreates: Array<{
				row: typeof environmentVariable.$inferInsert;
				revision: Awaited<ReturnType<typeof buildRevisionRow>>;
			}> = [];
			let created = 0;
			let updated = 0;
			let unchanged = 0;

			for (const variable of parsed.variables) {
				const key = validateVariableKey(variable.key);
				const value = validateVariableValue(variable.value);
				const lower = key.toLowerCase();
				incomingKeys.add(lower);

				const existing = context.byKey.get(lower);

				if (!existing) {
					if (liveCount + created >= VARIABLE_MAX_PER_ENVIRONMENT) {
						throw new APIError("BAD_REQUEST", {
							message: `An environment can hold at most ${VARIABLE_MAX_PER_ENVIRONMENT} variables.`,
						});
					}

					const id = randomUUID();
					const sealed = await sealVariableValue(tx, tenant, {
						projectId,
						environmentId,
						variableId: id,
						key,
						value,
					});

					const revision = await buildRevisionRow(tx, tenant, {
						variable: {
							projectId,
							environmentId,
							id,
							key,
							keyVersion: sealed.keyVersion,
							cryptoVersion: 1,
							restricted: false,
							note: null,
							valueSet: true,
						},
						changeKind: "created",
						plaintext: value,
					});

					pendingCreates.push({
						row: {
							id,
							organizationId: tenant.organizationId,
							projectId,
							environmentId,
							key,
							valueCiphertext: sealed.ciphertext,
							valueIv: sealed.iv,
							valueTag: sealed.tag,
							valueLength: sealed.valueLength,
							valueSet: true,
							keyVersion: sealed.keyVersion,
							cryptoVersion: 1,
							restricted: false,
							createdBy: tenant.userId,
							updatedBy: tenant.userId,
						},
						revision,
					});

					created += 1;
					continue;
				}

				if (await storedValueMatches(tx, tenant, existing, value)) {
					unchanged += 1;
					continue;
				}

				await writeRevision(tx, tenant, {
					environment: context.environment,
					variable: existing,
					changeKind: "updated",
				});

				const sealed = await sealVariableValue(tx, tenant, {
					projectId,
					environmentId,
					variableId: existing.id,
					key: existing.key,
					value,
				});

				try {
					await tx
						.update(environmentVariable)
						.set({
							valueCiphertext: sealed.ciphertext,
							valueIv: sealed.iv,
							valueTag: sealed.tag,
							valueLength: sealed.valueLength,
							valueSet: true,
							keyVersion: sealed.keyVersion,
							cryptoVersion: 1,
							version: existing.version + 1,
							updatedBy: tenant.userId,
						})
						.where(
							and(
								eq(environmentVariable.organizationId, tenant.organizationId),
								eq(environmentVariable.id, existing.id),
							),
						);
				} catch (error) {
					rethrowDuplicateKey(error);
				}

				updated += 1;
			}

			if (pendingCreates.length > 0) {
				try {
					await tx
						.insert(environmentVariable)
						.values(pendingCreates.map((entry) => entry.row));
					await tx
						.insert(environmentVariableRevision)
						.values(pendingCreates.map((entry) => entry.revision));
				} catch (error) {
					rethrowDuplicateKey(error);
				}
			}

			let removed = 0;

			if (input.mode === "replace_all") {
				for (const row of context.rows) {
					if (incomingKeys.has(row.key.toLowerCase())) continue;

					await writeRevision(tx, tenant, {
						environment: context.environment,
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
								eq(environmentVariable.id, row.id),
							),
						);

					removed += 1;
				}
			}

			const nextVersion = locked.version + 1;

			await tx
				.update(projectEnvironment)
				.set({ version: nextVersion })
				.where(
					and(
						eq(projectEnvironment.organizationId, tenant.organizationId),
						eq(projectEnvironment.id, environmentId),
					),
				);

			await writeAudit(tx, tenant, {
				projectId,
				environmentId,
				action: "variables.imported",
				metadata: {
					mode: input.mode,
					created,
					updated,
					removed,
					unchanged,
				},
				request,
			});

			return {
				environmentId,
				version: nextVersion,
				created,
				updated,
				removed,
				unchanged,
			};
		},
	);
}
