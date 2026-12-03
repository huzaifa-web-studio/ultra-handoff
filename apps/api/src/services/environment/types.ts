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
