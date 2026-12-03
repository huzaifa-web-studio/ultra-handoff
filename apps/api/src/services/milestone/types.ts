/**
 * Milestone wire shapes.
 *
 * Why this file: every other module in the folder reads and writes these
 * shapes, and the route layer imports them for its response types. Keeping them
 * in one place means a payload change is a single edit, and no module has to
 * depend on a sibling just to name a type.
 *
 * These are the exact types the old `milestone.service.ts` exported, with no
 * field changes.
 *
 * Used by: every module in `services/milestone/` and by `routes/milestones.ts`.
 */

import type { MilestoneStatus } from "../../auth/milestone-permissions";
import type { comment, milestone } from "../../db/schema";
import type { MilestoneEventDraft } from "../../lib/milestone-events";
import type { MilestoneChangedField } from "../../realtime/events";
import type { MilestoneScopeEntrySummary } from "../milestone/scope";
import type { MilestonePhaseSummary } from "../milestone-phase.service";
import type { NotificationDelivery } from "../notification.service";
import type { ProjectSummary } from "../project";

/** One person assigned to a milestone. */
export type MilestoneAssigneeRow = {
	userId: string;
	memberId: string;
	name: string;
	image: string | null;
};

/** One project tag as it appears on a milestone. */
export type MilestoneTagRow = {
	id: string;
	name: string;
	color: string;
};

/** One row the milestone list renders. Deliberately without the full body. */
export type MilestoneSummary = {
	id: string;
	projectId: string;
	title: string;
	/** Short human reference, for example `HND-4KQ7M`. */
	reference: string | null;
	/** Git branch this milestone is delivered on. */
	branchName: string | null;
	/** Optional delivery phase number. */
	phaseNumber: number | null;
	/** Optional release version label. */
	version: string | null;
	/** Project scoped tags attached to this milestone. */
	tags: MilestoneTagRow[];
	status: MilestoneStatus;
	startDate: string | null;
	dueDate: string | null;
	estimateMinutes: number | null;
	assignees: MilestoneAssigneeRow[];
	/** Null while unlocked. Both fields move together. */
	lockedAt: string | null;
	lockedByName: string | null;
	/** How many change requests on this milestone are still open. */
	openChangeRequestCount: number;
	completedAt: string | null;
	createdBy: string | null;
	createdByName: string | null;
	updatedBy: string | null;
	updatedByName: string | null;
	createdAt: string;
	updatedAt: string;
};

/** The summary plus the full editor document. */
export type MilestoneDetail = MilestoneSummary & {
	description: unknown[];
	/** Named scope additions under the initial scope, without bodies. */
	scopeEntries: MilestoneScopeEntrySummary[];
	/** Every recorded status period and the derived durations. */
	phase: MilestonePhaseSummary;
};

/** Capabilities of the caller, so the UI never guesses from a role string. */
export type MilestoneViewer = {
	/** The caller's user id, so the UI can tell their own edits from another's. */
	userId: string;
	/** True when the caller may create, edit, assign and delete. */
	canWrite: boolean;
	/**
	 * True when the caller may tick a scope checklist item.
	 *
	 * Deliberately separate from `canWrite`: a tick is progress, and progress
	 * survives the lock, so this stays true for staff on a locked milestone.
	 */
	canTickChecklist: boolean;
	/**
	 * True when the caller may post in the discussion.
	 *
	 * Deliberately separate from `canWrite`: a client cannot author milestones
	 * but is a full participant in the conversation about them.
	 */
	canComment: boolean;
	/** True when the caller may lock or unlock this milestone. */
	canLock: boolean;
	/**
	 * True when the caller may write the current testing round.
	 *
	 * Phase and role are both part of the answer, so the UI never has to
	 * re-derive "am I staff and is this testing".
	 */
	canWriteTestScope: boolean;
	/** True when the caller may write the current review round. */
	canWriteReviewScope: boolean;
	/** True when the project is archived and every write is refused. */
	archived: boolean;
};

/** Per status totals for the filter chips. */
export type MilestoneCounts = {
	all: number;
	active: number;
	todo: number;
	inDevelopment: number;
	inTesting: number;
	ready: number;
	inReview: number;
	blocked: number;
	done: number;
	cancelled: number;
};

/** Everything the milestone tab needs in one request. */
export type MilestoneListResult = {
	organizationId: string;
	projectId: string;
	milestones: MilestoneSummary[];
	viewer: MilestoneViewer;
	counts: MilestoneCounts;
	page: number;
	pageSize: number;
	total: number;
	totalPages: number;
};

/** One milestone plus the caller's capabilities. */
export type MilestoneDetailResult = {
	projectId: string;
	milestone: MilestoneDetail;
	viewer: MilestoneViewer;
};

/**
 * The light milestone preview a mention hover card renders.
 *
 * Why the parent project is included: a stored milestone chip knows the
 * milestone title and the parent project slug only. The card shows the project
 * name as context and builds its link from the current slug, so both come from
 * the server rather than a stale snapshot.
 */
export type MilestonePreviewResult = {
	projectId: string;
	milestone: MilestoneSummary;
	project: ProjectSummary;
};

/** A write that also produced notifications, stripped by the route. */
export type MilestoneWriteResult = MilestoneDetailResult & {
	notifications: NotificationDelivery[];
};

/** One timeline row written by a milestone update, in broadcast shape. */
export type MilestoneTimelineComment = {
	id: string;
	parentId: null;
	kind: "event";
	event: {
		type: MilestoneEventDraft["type"];
		from: string | null;
		to: string | null;
		note: string | null;
	};
	body: unknown[];
	author: {
		id: string;
		name: string;
		image: string | null;
		/** The actor is the signed-in member, so an event author is current. */
		isMember: boolean;
	};
	createdAt: string;
	updatedAt: string;
	editedAt: null;
	deletedAt: null;
};

/**
 * The update result plus what the route needs to broadcast.
 *
 * `changed` lets the client decide between patching a row and refetching the
 * list. `timeline` carries the activity rows the update wrote, so the
 * discussion shows them without a refetch.
 */
export type MilestoneUpdateResult = MilestoneDetailResult & {
	changed: MilestoneChangedField[];
	timeline: MilestoneTimelineComment[];
	notifications: NotificationDelivery[];
};

/**
 * The due date window a filtered read may ask for.
 *
 * `any` is the unfiltered state. `none` means "no due date yet", which is a
 * real answer for planning work that has not been scheduled.
 */
export type MilestoneDueFilter =
	| "any"
	| "overdue"
	| "today"
	| "week"
	| "month"
	| "none";

/**
 * The filters shared by the list and the board.
 *
 * Why one shape: both reads honour the same toolbar, so a filter that narrows
 * the list must narrow the board identically. The route parses the raw query
 * once and both services read these fields.
 */
export type MilestoneScopeFilters = {
	search: string;
	/** User ids to match. `mine` is resolved and merged in by the service. */
	assigneeUserIds: string[];
	/** True when the caller asked for their own assigned work. */
	mine: boolean;
	due: MilestoneDueFilter;
	/** Null means "either"; true and false filter on the lock state. */
	locked: boolean | null;
	/** Delivery phase numbers to match. Empty means no phase filter. */
	phaseNumbers: number[];
	/** Exact version labels to match. Empty means no version filter. */
	versions: string[];
	/** Tag ids to match. Empty means no tag filter. */
	tagIds: string[];
};

/** Normalised list filters, parsed and clamped by the route. */
export type MilestoneListQuery = MilestoneScopeFilters & {
	status: MilestoneStatus | "all" | "active";
	sort: "dueDate" | "createdAt" | "title";
	direction: "asc" | "desc";
	page: number;
	pageSize: number;
};

/** Normalised board filters. The board always reads every status. */
export type MilestoneBoardQuery = MilestoneScopeFilters & {
	/** Cards returned per column before the column reports `hasMore`. */
	columnLimit: number;
};

/** One status column on the board. */
export type MilestoneBoardColumn = {
	status: MilestoneStatus;
	/** Every milestone in this column under the filters, not just the page. */
	total: number;
	/** True when the column is capped and more rows exist. */
	hasMore: boolean;
	items: MilestoneSummary[];
};

/** Everything the board needs in one request. */
export type MilestoneBoardResult = {
	organizationId: string;
	projectId: string;
	viewer: MilestoneViewer;
	counts: MilestoneCounts;
	columns: MilestoneBoardColumn[];
	columnLimit: number;
};

/**
 * Distinct phase and version values currently present in one project.
 *
 * The toolbar reads them so a person filters on a value that exists instead of
 * typing a version with a typo. The tag catalog is a separate read because tags
 * are editable records, not just values.
 */
export type MilestoneFacets = {
	phases: number[];
	versions: string[];
	/** True when the version list hit the safety cap. */
	versionsTruncated: boolean;
};

/** Public create input. */
export type CreateMilestoneInput = {
	title: string;
	description?: unknown;
	status?: string;
	/** Required when the milestone is created already blocked. */
	statusNote?: string | null;
	startDate?: string | null;
	dueDate?: string | null;
	estimateMinutes?: number | null;
	assigneeUserIds?: string[];
	phaseNumber?: number | null;
	version?: string | null;
	tagIds?: string[];
};

/** Public update input. Every field is optional, which is what autosave sends. */
export type UpdateMilestoneInput = {
	title?: string;
	description?: unknown;
	status?: string;
	/** Required when the status becomes blocked. */
	statusNote?: string | null;
	startDate?: string | null;
	dueDate?: string | null;
	estimateMinutes?: number | null;
	assigneeUserIds?: string[];
	/** Operational metadata, editable while the milestone is locked. */
	branchName?: string;
	phaseNumber?: number | null;
	version?: string | null;
	/** Replaces the whole tag set on this milestone. */
	tagIds?: string[];
};

/** One scope checklist tick. */
export type ToggleMilestoneChecklistInput = {
	itemId: string;
	checked: boolean;
};

/** A database row, before it is mapped to the wire shape. */
export type MilestoneRecord = typeof milestone.$inferSelect;

/** A database row from the comment table, used for the activity timeline. */
export type CommentRecord = typeof comment.$inferSelect;
