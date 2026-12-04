/**
 * Typed Eden calls for the environments feature.
 *
 * Why a feature API module: components never call `api` directly. The request
 * shapes and the error conversion live here, and the return types are derived
 * from the calls so the UI stays in sync with the API without a shared types
 * package.
 *
 * Used by: features/environments/hooks.ts.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";

/** Throw the typed error every hook expects. */
function fail(error: unknown, fallback: string): never {
	throw new ApiRequestError(
		readApiError(error, fallback),
		readApiErrorStatus(error) ?? 0,
	);
}

/** The environment rail and the viewer's capabilities. */
export async function fetchEnvironments(orgSlug: string, projectId: string) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments.get();

	if (response.error) fail(response.error, "Could not load the environments.");
	if (!response.data) fail(null, "Could not load the environments.");

	return response.data;
}

/**
 * Metadata for one environment variable mention.
 *
 * Why a call of its own: the hover card must answer "which environments hold
 * this key" without decrypting anything, and a deleted key should answer 404
 * rather than leaking an empty card.
 */
export async function fetchEnvironmentMentionPreview(
	orgSlug: string,
	projectId: string,
	key: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		["env-mentions"].get({ query: { key } });

	if (response.error) fail(response.error, "Could not load the variable.");
	if (!response.data) fail(null, "Could not load the variable.");

	return response.data;
}

/** The read only variable preview a mention chip opens. */
export type EnvironmentMentionPreview = Awaited<
	ReturnType<typeof fetchEnvironmentMentionPreview>
>;
export type EnvironmentMentionRow =
	EnvironmentMentionPreview["environments"][number];

/** Deleted environments an owner can restore. */
export async function fetchDeletedEnvironments(
	orgSlug: string,
	projectId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments.trash.get();

	if (response.error) {
		fail(response.error, "Could not load the deleted environments.");
	}
	if (!response.data) fail(null, "Could not load the deleted environments.");

	return response.data;
}

export type EnvironmentsResponse = Awaited<
	ReturnType<typeof fetchEnvironments>
>;
export type EnvironmentSummary = EnvironmentsResponse["environments"][number];
export type EnvironmentViewer = EnvironmentsResponse["viewer"];

/** Create one environment. */
export async function createEnvironment(
	orgSlug: string,
	projectId: string,
	input: { name: string; description?: string | null },
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments.post(input);

	if (response.error) fail(response.error, "Could not create the environment.");
	if (!response.data) fail(null, "Could not create the environment.");

	return response.data.environment;
}

/** Rename an environment or change its access level. */
export async function updateEnvironment(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	input: {
		name?: string;
		description?: string | null;
		position?: number;
		minRevealRole?: "client" | "member" | "admin" | "owner";
		isProtected?: boolean;
		confirmName?: string;
	},
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.patch(input);

	if (response.error) fail(response.error, "Could not save the environment.");
	if (!response.data) fail(null, "Could not save the environment.");

	return response.data.environment;
}

/** Soft delete an environment. */
export async function deleteEnvironment(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	confirmName: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.delete({}, { query: { confirmName } });

	if (response.error) fail(response.error, "Could not delete the environment.");
	if (!response.data) fail(null, "Could not delete the environment.");

	return response.data;
}

/** Restore a deleted environment. */
export async function restoreEnvironment(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.restore.post();

	if (response.error)
		fail(response.error, "Could not restore the environment.");
	if (!response.data) fail(null, "Could not restore the environment.");

	return response.data.environment;
}

/** The variable table for one environment. */
export async function fetchVariables(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	options: {
		search?: string;
		cursor?: string | null;
		limit?: number;
		deleted?: boolean;
	} = {},
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables.get({
			query: {
				...(options.search ? { q: options.search } : {}),
				...(options.cursor ? { cursor: options.cursor } : {}),
				...(options.limit ? { limit: String(options.limit) } : {}),
				...(options.deleted ? { deleted: "1" } : {}),
			},
		});

	if (response.error) fail(response.error, "Could not load the variables.");
	if (!response.data) fail(null, "Could not load the variables.");

	return response.data;
}

export type VariablesResponse = Awaited<ReturnType<typeof fetchVariables>>;
export type VariableSummary = VariablesResponse["variables"][number];

/** Add one variable, optionally as a placeholder in other environments. */
export async function createVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	input: {
		key: string;
		value: string;
		note?: string | null;
		restricted?: boolean;
		targetEnvironmentIds?: string[];
	},
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables.post(input);

	if (response.error) fail(response.error, "Could not save the variable.");
	if (!response.data) fail(null, "Could not save the variable.");

	return response.data;
}

export type CreateVariableResponse = Awaited<ReturnType<typeof createVariable>>;

/**
 * Copy one value from another environment into a target environment.
 *
 * Why server side: the value is decrypted and re-encrypted on the server, so it
 * never reaches the browser as an intermediate step.
 */
export async function copyVariable(
	orgSlug: string,
	projectId: string,
	targetEnvironmentId: string,
	input: { sourceEnvironmentId: string; sourceVariableId: string },
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId: targetEnvironmentId })
		.variables.copy.post(input);

	if (response.error) fail(response.error, "Could not copy the value.");
	if (!response.data) fail(null, "Could not copy the value.");

	return response.data;
}

export type CopyVariableResponse = Awaited<ReturnType<typeof copyVariable>>;

/** Edit one variable. */
export async function updateVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	variableId: string,
	input: {
		key?: string;
		value?: string;
		note?: string | null;
		restricted?: boolean;
		version: number;
	},
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables({ variableId })
		.patch(input);

	if (response.error) fail(response.error, "Could not save the variable.");
	if (!response.data) fail(null, "Could not save the variable.");

	return response.data.variable;
}

/** Soft delete one variable. */
export async function deleteVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	variableId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables({ variableId })
		.delete();

	if (response.error) fail(response.error, "Could not delete the variable.");
	if (!response.data) fail(null, "Could not delete the variable.");

	return response.data;
}

/** Restore a deleted variable. */
export async function restoreVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	variableId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables({ variableId })
		.restore.post();

	if (response.error) fail(response.error, "Could not restore the variable.");
	if (!response.data) fail(null, "Could not restore the variable.");

	return response.data.variable;
}

/** Decrypt one value. */
export async function revealVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	variableId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables({ variableId })
		.reveal.post();

	if (response.error) fail(response.error, "Could not reveal the value.");
	if (!response.data) fail(null, "Could not reveal the value.");

	return response.data;
}

/** Copy-all: every value the viewer may see. */
export async function revealEnvironment(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.reveal.post();

	if (response.error) fail(response.error, "Could not reveal the environment.");
	if (!response.data) fail(null, "Could not reveal the environment.");

	return response.data;
}

/** Export the visible values in the requested format. */
export async function exportEnvironment(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	format: "dotenv" | "json" | "shell",
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.export.post({ format });

	if (response.error) fail(response.error, "Could not export the environment.");
	if (!response.data) fail(null, "Could not export the environment.");

	return response.data;
}

export type ExportResponse = Awaited<ReturnType<typeof exportEnvironment>>;

/** Parse and diff a paste without writing. */
export async function previewImport(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	input: { text: string; mode: "merge" | "replace_all" },
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.import.preview.post(input);

	if (response.error) fail(response.error, "Could not review the paste.");
	if (!response.data) fail(null, "Could not review the paste.");

	return response.data;
}

export type ImportPreviewResponse = Awaited<ReturnType<typeof previewImport>>;
export type ImportRow = ImportPreviewResponse["rows"][number];

/** Apply a reviewed paste. */
export async function commitImport(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	input: {
		text: string;
		mode: "merge" | "replace_all";
		expectedVersion: number;
		confirmName?: string;
	},
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.import.post(input);

	if (response.error) fail(response.error, "Could not import the variables.");
	if (!response.data) fail(null, "Could not import the variables.");

	return response.data;
}

export type ImportCommitResponse = Awaited<ReturnType<typeof commitImport>>;

/** Metadata only history for one variable. */
export async function fetchVariableHistory(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	variableId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables({ variableId })
		.history.get();

	if (response.error) fail(response.error, "Could not load the history.");
	if (!response.data) fail(null, "Could not load the history.");

	return response.data;
}

export type VariableHistoryResponse = Awaited<
	ReturnType<typeof fetchVariableHistory>
>;

/** Keys that exist in another environment but not this one. */
export async function fetchMissingKeys(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables.missing.get();

	if (response.error) fail(response.error, "Could not load the missing keys.");
	if (!response.data) fail(null, "Could not load the missing keys.");

	return response.data;
}

export type MissingKeysResponse = Awaited<ReturnType<typeof fetchMissingKeys>>;

/** Create "Not set" placeholders for selected keys. */
export async function createPlaceholders(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	input: { keys: string[] },
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments({ environmentId })
		.variables.placeholders.post(input);

	if (response.error) fail(response.error, "Could not add the missing keys.");
	if (!response.data) fail(null, "Could not add the missing keys.");

	return response.data;
}

export type PlaceholderCreateResponse = Awaited<
	ReturnType<typeof createPlaceholders>
>;

/** A metadata only matrix of keys across every readable environment. */
export async function compareEnvironments(orgSlug: string, projectId: string) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments.compare.get();

	if (response.error)
		fail(response.error, "Could not compare the environments.");
	if (!response.data) fail(null, "Could not compare the environments.");

	return response.data;
}

export type CompareEnvironmentsResponse = Awaited<
	ReturnType<typeof compareEnvironments>
>;

/** The audit trail for one project. */
export async function fetchAudit(
	orgSlug: string,
	projectId: string,
	options: {
		cursor?: string | null;
		environmentId?: string;
		limit?: number;
	} = {},
) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.environments.audit.get({
			query: {
				...(options.cursor ? { cursor: options.cursor } : {}),
				...(options.environmentId
					? { environmentId: options.environmentId }
					: {}),
				...(options.limit ? { limit: String(options.limit) } : {}),
			},
		});

	if (response.error) fail(response.error, "Could not load the audit trail.");
	if (!response.data) fail(null, "Could not load the audit trail.");

	return response.data;
}

export type AuditResponse = Awaited<ReturnType<typeof fetchAudit>>;
export type AuditEntry = AuditResponse["entries"][number];
