/**
 * Wire shapes for the environment feature.
 *
 * Why a separate module: the service, the routes and the web app all name these
 * shapes. Keeping them together means a field added for the UI is added once,
 * and the Eden types the browser consumes stay in sync automatically.
 *
 * Nothing in here ever carries a decrypted value except `RevealedVariable`,
 * which only the reveal and export calls return.
 */

import type { ProjectRole } from "../../auth/project-permissions";
import type { ParsedDuplicate, ParseIssue } from "./parse";

/** The lowest project role that may read an environment. */
export type EnvironmentRole = "client" | "member" | "admin" | "owner";

/** One environment as the rail and the header render it. */
export type EnvironmentSummary = {
	id: string;
	name: string;
	slug: string;
	description: string | null;
	position: number;
	minRevealRole: EnvironmentRole;
	isProtected: boolean;
	/** Live variables the viewer may see. */
	variableCount: number;
	/** Restricted variables, hidden from clients entirely. */
	restrictedCount: number;
	/** True when the viewer may read this environment. */
	canRead: boolean;
	/** True when the viewer may reveal values here. */
	canReveal: boolean;
	/** True when the viewer may create and edit non restricted variables. */
	canWrite: boolean;
	canManage: boolean;
	canDelete: boolean;
	version: number;
	/** Set on a soft deleted environment, which only the trash view returns. */
	deletedAt: string | null;
	createdAt: string;
	updatedAt: string;
};

/** The project level answer the tab uses to decide what to render. */
export type EnvironmentViewer = {
	projectRole: ProjectRole;
	/** True when at least one environment opened its values to clients. */
	clientAccessEnabled: boolean;
	canCreate: boolean;
	canViewAudit: boolean;
	isClient: boolean;
};

/** The complete environments read. */
export type EnvironmentListResult = {
	projectId: string;
	environments: EnvironmentSummary[];
	viewer: EnvironmentViewer;
};

/** One variable row. Never includes the value. */
export type VariableSummary = {
	id: string;
	key: string;
	note: string | null;
	restricted: boolean;
	/**
	 * False for a placeholder created in another environment. The key exists
	 * but has no value yet, so reveal, copy and export skip it.
	 */
	valueSet: boolean;
	/** Plaintext byte length, for a size hint without decrypting. */
	valueLength: number;
	version: number;
	lastRevealedAt: string | null;
	canReveal: boolean;
	canEdit: boolean;
	canDelete: boolean;
	/** True on a soft deleted row that the viewer may bring back. */
	canRestore: boolean;
	/** Set on a soft deleted row, which only the trash view returns. */
	deletedAt: string | null;
	createdBy: { id: string; name: string; image: string | null } | null;
	updatedBy: { id: string; name: string; image: string | null } | null;
	createdAt: string;
	updatedAt: string;
};

/** The variable read for one environment. */
export type VariableListResult = {
	environmentId: string;
	variables: VariableSummary[];
	total: number;
	nextCursor: string | null;
	viewer: {
		projectRole: ProjectRole;
		canWrite: boolean;
		canManage: boolean;
		canViewAudit: boolean;
	};
};

/** One value returned by a reveal or an export. */
export type RevealedVariable = {
	key: string;
	value: string;
};

/** Formats the export call can produce. */
export type ExportFormat = "dotenv" | "json" | "shell";

/** An export result. The content is generated on the server and never cached. */
export type ExportResult = {
	environmentId: string;
	environmentName: string;
	format: ExportFormat;
	content: string;
	count: number;
	/** Restricted values the viewer was not allowed to include. */
	omitted: number;
	/** Placeholder keys with no value yet, which are skipped. */
	unset: number;
};

/** One environment a multi-create or placeholder action touched. */
export type EnvironmentTarget = {
	id: string;
	name: string;
};

/** One environment a multi-create or placeholder action skipped. */
export type EnvironmentTargetSkip = {
	id: string;
	name: string;
	reason: string;
};

/** Result of creating a variable in more than one environment. */
export type CreateVariableResult = {
	variable: VariableSummary;
	/** Additional environments where a placeholder was created. */
	created: EnvironmentTarget[];
	/** Selected environments that were not written, with a reason. */
	skipped: EnvironmentTargetSkip[];
};

/** Result of the missing-keys placeholder action. */
export type PlaceholderCreateResult = {
	created: string[];
	skipped: Array<{ key: string; reason: string }>;
};

/** One key that exists in another environment but not the current one. */
export type MissingKey = {
	key: string;
	/** True when any source environment restricts the value to admins. */
	restricted: boolean;
	environments: EnvironmentTarget[];
};

/** The missing-keys read. */
export type MissingKeysResult = {
	keys: MissingKey[];
};

/** Cell state in the cross-environment comparison. */
/** The status of one variable in one environment. */
export type EnvironmentCompareStatus = "set" | "unset" | "restricted";

/**
 * One cell in the all-variables matrix.
 *
 * The cell carries the row id and version the editor needs, so opening a cell
 * does not require a second lookup. Capabilities are computed per environment,
 * not per project, because a member may write Development and only read
 * Production.
 */
export type EnvironmentCompareCell = {
	status: EnvironmentCompareStatus;
	variableId: string;
	version: number;
	valueSet: boolean;
	restricted: boolean;
	note: string | null;
	/** Plaintext size when the viewer may reveal it, otherwise zero. */
	valueLength: number;
	canEdit: boolean;
	canReveal: boolean;
	updatedAt: string;
};

/** The cross-environment matrix, metadata only. */
export type EnvironmentCompareResult = {
	environments: Array<{
		id: string;
		name: string;
		slug: string;
		canWrite: boolean;
		canReveal: boolean;
		isProtected: boolean;
	}>;
	rows: Array<{
		key: string;
		/** Missing keys are absent, not a cell with a status. */
		cells: Record<string, EnvironmentCompareCell>;
	}>;
	viewer: { projectRole: ProjectRole };
};

/** The result of copying one value into another environment. */
export type CopyVariableResult = {
	variable: VariableSummary;
	/** True when the target key did not exist and was created. */
	created: boolean;
};

/** Import behaviour. */
export type ImportMode = "merge" | "replace_all";

/** What will happen to one parsed line. */
export type ImportRowAction = "create" | "update" | "unchanged" | "error";

/** One parsed line in the preview. */
export type ImportRow = {
	line: number;
	key: string;
	action: ImportRowAction;
	restricted: boolean;
	reason: string | null;
};

/** Preview summary. */
export type ImportPreviewResult = {
	environmentId: string;
	version: number;
	rows: ImportRow[];
	issues: ParseIssue[];
	duplicates: ParsedDuplicate[];
	summary: {
		create: number;
		update: number;
		unchanged: number;
		error: number;
		/** Keys that replace-all would remove. */
		remove: number;
	};
	hasErrors: boolean;
};

/** Commit summary. */
export type ImportCommitResult = {
	environmentId: string;
	version: number;
	created: number;
	updated: number;
	removed: number;
	unchanged: number;
};

/** One revision entry. Metadata only, never a value. */
export type VariableHistoryEntry = {
	id: string;
	key: string;
	changeKind: "created" | "updated" | "renamed" | "deleted" | "restored";
	restricted: boolean;
	/** False when the snapshot was a placeholder with no value. */
	valueSet: boolean;
	changedBy: { id: string; name: string; image: string | null } | null;
	createdAt: string;
};

/** One audit entry. */
export type AuditEntry = {
	id: string;
	action: string;
	environmentId: string | null;
	environmentName: string | null;
	variableId: string | null;
	keyName: string | null;
	metadata: Record<string, unknown>;
	actor: { id: string; name: string; image: string | null } | null;
	ip: string | null;
	createdAt: string;
};

/** Paged audit read. */
export type AuditListResult = {
	entries: AuditEntry[];
	nextCursor: string | null;
};
