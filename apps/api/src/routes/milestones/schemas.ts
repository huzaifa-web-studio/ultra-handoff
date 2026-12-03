/**
 * Milestone route schemas.
 *
 * Why this file: every handler validates the same params, dates and fields.
 * Keeping the schemas together means one route cannot drift from another.
 *
 * Used by: `routes/milestones/index.ts`.
 */

import { t } from "elysia";
import {
	MILESTONE_ASSIGNEE_MAX,
	MILESTONE_ESTIMATE_MAX,
	MILESTONE_NOTE_MAX,
	MILESTONE_STATUSES,
} from "../../auth/milestone-permissions";

export const milestoneParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
	milestoneId: t.String({ minLength: 1, maxLength: 64 }),
});

/** Params for the collection routes, which have no milestone id yet. */
export const projectParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
});

/** One scope section inside a milestone. */
export const scopeEntryParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
	milestoneId: t.String({ minLength: 1, maxLength: 64 }),
	entryId: t.String({ minLength: 1, maxLength: 64 }),
});

export const milestoneQuery = t.Object({
	search: t.Optional(t.String({ maxLength: 100 })),
	status: t.Optional(t.String()),
	sort: t.Optional(t.String()),
	direction: t.Optional(t.String()),
	page: t.Optional(t.String()),
	pageSize: t.Optional(t.String()),
	/** Comma separated user ids. Clamped to ten by the parser. */
	assignee: t.Optional(t.String({ maxLength: 700 })),
	/** `true` narrows to the caller's own assignments. */
	mine: t.Optional(t.String({ maxLength: 5 })),
	due: t.Optional(t.String({ maxLength: 10 })),
	locked: t.Optional(t.String({ maxLength: 5 })),
	/** Comma separated phase numbers, clamped by the parser. */
	phase: t.Optional(t.String({ maxLength: 120 })),
	/** Comma separated version labels, clamped by the parser. */
	version: t.Optional(t.String({ maxLength: 400 })),
	/** Comma separated tag ids, clamped by the parser. */
	tag: t.Optional(t.String({ maxLength: 700 })),
});

/** The board accepts the shared filters plus a per column cap. */
export const milestoneBoardQuery = t.Object({
	search: t.Optional(t.String({ maxLength: 100 })),
	assignee: t.Optional(t.String({ maxLength: 700 })),
	mine: t.Optional(t.String({ maxLength: 5 })),
	due: t.Optional(t.String({ maxLength: 10 })),
	locked: t.Optional(t.String({ maxLength: 5 })),
	phase: t.Optional(t.String({ maxLength: 120 })),
	version: t.Optional(t.String({ maxLength: 400 })),
	tag: t.Optional(t.String({ maxLength: 700 })),
	/** Cards per column, before the column reports that more exist. */
	limit: t.Optional(t.String({ maxLength: 3 })),
});

/**
 * A date arrives as `YYYY-MM-DD`, an empty string or null.
 *
 * The empty string is how the client clears a field through PATCH, matching
 * the convention the project routes already use for descriptions and logos.
 */
export const dateField = t.Optional(
	t.Union([t.String({ maxLength: 10 }), t.Null()]),
);

export const estimateField = t.Optional(
	t.Union([
		t.Integer({ minimum: 1, maximum: MILESTONE_ESTIMATE_MAX }),
		t.Null(),
	]),
);

/**
 * The editor value.
 *
 * Deliberately untyped at the HTTP layer: the shape is a Plate document, and
 * the sanitizer in the service is the authority on what is accepted. A schema
 * here would have to be duplicated and kept in sync with the editor.
 */
export const descriptionField = t.Optional(t.Unknown());

export const assigneeField = t.Optional(
	t.Array(t.String({ minLength: 1, maxLength: 64 }), {
		maxItems: MILESTONE_ASSIGNEE_MAX,
	}),
);

/** Optional delivery phase number. An empty string clears it. */
export const phaseField = t.Optional(
	t.Union([t.Integer({ minimum: 1, maximum: 999 }), t.Null()]),
);

/** Optional free text version. An empty string clears it. */
export const versionField = t.Optional(
	t.Union([t.String({ maxLength: 32 }), t.Null()]),
);

/** Optional Git branch. The service owns the ref rules. */
export const branchField = t.Optional(
	t.String({ minLength: 1, maxLength: 120 }),
);

/** The full tag set for one milestone. */
export const tagIdsField = t.Optional(
	t.Array(t.String({ minLength: 1, maxLength: 64 }), { maxItems: 20 }),
);

/** An optional prose note attached to a timeline event. */
export const noteField = t.Optional(
	t.Union([t.String({ maxLength: MILESTONE_NOTE_MAX }), t.Null()]),
);

/**
 * One optional status value.
 *
 * Why the explicit `default: undefined`: `t.UnionEnum` normally injects the
 * first enum value when the property is missing, so a PATCH that only changed a
 * date silently reset the status to "todo". Overriding the helper's default
 * keeps a missing status missing while preserving the inferred union type.
 */
export const statusField = t.UnionEnum(MILESTONE_STATUSES, {
	default: undefined,
});

export const MILESTONE_SORTS = ["dueDate", "createdAt", "title"] as const;

export const MILESTONE_FILTERS = [
	"all",
	"active",
	...MILESTONE_STATUSES,
] as const;

/** The due windows the toolbar can ask for. */
export const MILESTONE_DUE_FILTERS = [
	"any",
	"overdue",
	"today",
	"week",
	"month",
	"none",
] as const;
