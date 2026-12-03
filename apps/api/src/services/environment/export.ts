/**
 * Environment export.
 *
 * Why the server builds the file: a browser that assembles a `.env` from a
 * dozen reveal calls would be slow, and it would put every value through the
 * network separately. One transaction reads and decrypts only the values the
 * viewer may see, then returns a single no-store response.
 *
 * Restricted values are never included for a member; the response reports how
 * many were left out so the UI can say so.
 *
 * Used by: routes/environments/index.ts.
 */

import { APIError } from "better-auth/api";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { environmentVariable } from "../../db/schema";
import { withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import {
	canReadEnvironment,
	loadEnvironmentRecord,
	requireProjectAccess,
	roleAtLeast,
} from "./access";
import { type AuditRequestContext, writeAudit } from "./audit";
import { openVariableValue } from "./keyring";
import { ENV_MAX_TRANSFER_BYTES } from "./parse";
import type { ExportFormat, ExportResult, RevealedVariable } from "./types";

/** True when a value can be written without quotes in a `.env` file. */
const SAFE_DOTENV_VALUE = /^[A-Za-z0-9_./:@%+,=-]+$/;

/** Shell variable names are stricter than dotenv keys. */
const SAFE_SHELL_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Quote one value for dotenv, escaping only when needed. */
export function formatDotenvValue(value: string): string {
	if (value.length === 0) return '""';

	if (SAFE_DOTENV_VALUE.test(value)) return value;

	return `"${value
		.replace(/\\/g, "\\\\")
		.replace(/"/g, '\\"')
		.replace(/\n/g, "\\n")
		.replace(/\r/g, "\\r")
		.replace(/\t/g, "\\t")}"`;
}

/** Quote one value for a POSIX shell. */
export function formatShellValue(value: string): string {
	return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Build the exported text for the requested format. */
function render(
	format: ExportFormat,
	variables: RevealedVariable[],
): { content: string; omittedForFormat: number } {
	if (format === "json") {
		const object = Object.fromEntries(
			variables.map((variable) => [variable.key, variable.value]),
		);

		return {
			content: `${JSON.stringify(object, null, 2)}\n`,
			omittedForFormat: 0,
		};
	}

	if (format === "shell") {
		const lines: string[] = [];
		let omittedForFormat = 0;

		for (const variable of variables) {
			if (!SAFE_SHELL_KEY.test(variable.key)) {
				omittedForFormat += 1;
				continue;
			}

			lines.push(`export ${variable.key}=${formatShellValue(variable.value)}`);
		}

		return {
			content: lines.length > 0 ? `${lines.join("\n")}\n` : "",
			omittedForFormat,
		};
	}

	const lines = variables.map(
		(variable) => `${variable.key}=${formatDotenvValue(variable.value)}`,
	);

	return {
		content: lines.length > 0 ? `${lines.join("\n")}\n` : "",
		omittedForFormat: 0,
	};
}

/**
 * Export one environment.
 *
 * Reading is checked again here even though the caller is on the same project,
 * because export is the highest value target in the feature.
 */
export async function exportEnvironment(
	tenant: TenantContext,
	projectId: string,
	environmentId: string,
	format: ExportFormat,
	request?: AuditRequestContext,
): Promise<ExportResult> {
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

			// Cap the plaintext before decrypting anything. The import path is
			// capped at 1 MB; an export of a maximum environment would otherwise
			// be roughly 128 MB in a single response.
			const exportableRows = rows.filter((row) => row.valueSet);
			const unset = rows.length - exportableRows.length;
			const totalBytes = exportableRows.reduce(
				(sum, row) => sum + row.valueLength,
				0,
			);

			if (totalBytes > ENV_MAX_TRANSFER_BYTES) {
				throw new APIError("BAD_REQUEST", {
					message:
						"This environment is too large to export in one request. Export a smaller set or split the environment.",
				});
			}

			const variables: RevealedVariable[] = [];

			for (const row of exportableRows) {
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
				action: "variable.exported",
				metadata: {
					format,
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

	const rendered = render(format, data.variables);

	return {
		environmentId,
		environmentName: data.environmentName,
		format,
		content: rendered.content,
		count: data.variables.length - rendered.omittedForFormat,
		omitted: data.omitted + rendered.omittedForFormat,
		unset: data.unset,
	};
}
