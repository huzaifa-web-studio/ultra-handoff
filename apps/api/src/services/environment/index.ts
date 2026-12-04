/**
 * Public surface of the environment module.
 *
 * Why an index: routes import one entry point, so the internal split (access,
 * keyring, values, import, export, audit) can move without a route change.
 * Files inside the folder import their siblings directly, never through this
 * barrel, so it cannot create a cycle.
 *
 * Used by: routes/environments/.
 */

export { canReadEnvironment, canViewAudit } from "./access";
export {
	type AuditAction,
	type AuditRequestContext,
	listEnvironmentAudit,
} from "./audit";
export {
	compareEnvironments,
	copyVariable,
	createPlaceholders,
	listMissingKeys,
} from "./cross-environment";
export {
	createEnvironment,
	deleteEnvironment,
	ENVIRONMENT_DESCRIPTION_MAX,
	ENVIRONMENT_NAME_MAX,
	getEnvironment,
	listDeletedEnvironments,
	listEnvironments,
	restoreEnvironment,
	updateEnvironment,
} from "./environments";
export { exportEnvironment } from "./export";
export { listVariableHistory } from "./history";
export {
	commitEnvironmentImport,
	previewEnvironmentImport,
} from "./import";
export { invalidateProjectDataKeys } from "./keyring";
export type {
	EnvironmentMentionCandidate,
	EnvironmentMentionPreview,
	EnvironmentMentionRow,
	EnvironmentMentionSearchResult,
	EnvironmentMentionVariable,
} from "./mentions";
export {
	assertEnvironmentMentions,
	resolveEnvironmentMention,
	searchEnvironmentMentionCandidates,
} from "./mentions";
export {
	ENV_KEY_MAX,
	ENV_KEY_PATTERN,
	ENV_MAX_IMPORT_BYTES,
	ENV_MAX_VALUE_BYTES,
	ENV_MAX_VARIABLES,
} from "./parse";
export type {
	AuditEntry,
	AuditListResult,
	CopyVariableResult,
	CreateVariableResult,
	EnvironmentCompareCell,
	EnvironmentCompareResult,
	EnvironmentCompareStatus,
	EnvironmentListResult,
	EnvironmentRole,
	EnvironmentSummary,
	EnvironmentTarget,
	EnvironmentTargetSkip,
	EnvironmentViewer,
	ExportFormat,
	ExportResult,
	ImportCommitResult,
	ImportMode,
	ImportPreviewResult,
	ImportRow,
	MissingKey,
	MissingKeysResult,
	PlaceholderCreateResult,
	RevealedVariable,
	VariableHistoryEntry,
	VariableListResult,
	VariableSummary,
} from "./types";
export {
	createVariable,
	createVariableMulti,
	deleteVariable,
	listVariables,
	restoreVariable,
	revealEnvironment,
	revealVariable,
	updateVariable,
	VARIABLE_MAX_PER_ENVIRONMENT,
	VARIABLE_NOTE_MAX,
	validateVariableKey,
} from "./variables";
