/**
 * Toolbar vocabulary and count helpers.
 *
 * Why a module: the status, sort, due and lock options are used by the toolbar
 * and by the empty states, and the status count lookup has to match the keys the
 * API returns. Keeping them together means a new option is one edit.
 *
 * Used by: `milestone-toolbar.tsx` and `milestone-page.tsx`.
 */

import type { MilestoneCounts } from "./api";
import type {
	MilestoneDueFilter,
	MilestoneFilters,
	MilestoneLockedFilter,
	MilestoneSort,
	MilestoneStatusFilter,
} from "./schema";

/** Status filter options, in the order a person scans them. */
export const STATUS_FILTER_OPTIONS: {
	id: MilestoneStatusFilter;
	label: string;
}[] = [
	{ id: "active", label: "Active" },
	{ id: "all", label: "All" },
	{ id: "todo", label: "To do" },
	{ id: "in_development", label: "In development" },
	{ id: "in_testing", label: "In testing" },
	{ id: "ready", label: "Ready" },
	{ id: "in_review", label: "In review" },
	{ id: "blocked", label: "Blocked" },
	{ id: "done", label: "Done" },
	{ id: "cancelled", label: "Cancelled" },
];

export const SORT_OPTIONS: { id: MilestoneSort; label: string }[] = [
	{ id: "dueDate", label: "Due date" },
	{ id: "createdAt", label: "Created" },
	{ id: "title", label: "Title" },
];

export const DUE_FILTER_OPTIONS: { id: MilestoneDueFilter; label: string }[] = [
	{ id: "any", label: "Any due date" },
	{ id: "overdue", label: "Overdue" },
	{ id: "today", label: "Due today" },
	{ id: "week", label: "Next 7 days" },
	{ id: "month", label: "Next 30 days" },
	{ id: "none", label: "No due date" },
];

export const LOCKED_FILTER_OPTIONS: {
	id: MilestoneLockedFilter;
	label: string;
}[] = [
	{ id: "any", label: "Any lock state" },
	{ id: "locked", label: "Locked" },
	{ id: "unlocked", label: "Unlocked" },
];

/** Read the count for one filter value. */
export function countForFilter(
	counts: MilestoneCounts,
	filter: MilestoneStatusFilter,
): number {
	switch (filter) {
		case "active":
			return counts.active;
		case "all":
			return counts.all;
		case "todo":
			return counts.todo;
		case "in_development":
			return counts.inDevelopment;
		case "in_testing":
			return counts.inTesting;
		case "ready":
			return counts.ready;
		case "in_review":
			return counts.inReview;
		case "blocked":
			return counts.blocked;
		case "done":
			return counts.done;
		case "cancelled":
			return counts.cancelled;
	}
}

/**
 * True when the reader has narrowed the work.
 *
 * Used by the empty state, so "No milestones yet" and "No milestones match
 * these filters" never show at the same time.
 */
export function hasActiveFilters(filters: MilestoneFilters): boolean {
	return (
		filters.search.trim().length > 0 ||
		filters.status !== "active" ||
		filters.assigneeUserIds.length > 0 ||
		filters.mine ||
		filters.due !== "any" ||
		filters.locked !== "any" ||
		filters.phaseNumbers.length > 0 ||
		filters.versions.length > 0 ||
		filters.tagIds.length > 0
	);
}
