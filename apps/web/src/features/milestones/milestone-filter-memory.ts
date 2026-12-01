/**
 * Remembered milestone filters.
 *
 * Why this exists: filters live in component state, so leaving the milestones
 * tab and coming back used to reset them. A reader who narrowed the board to
 * their own work had to set it again on every visit. The memory keeps the
 * toolbar stable per project.
 *
 * The search text is deliberately not stored. A remembered search hides work
 * the next time the tab opens, and a person does not expect a page to come back
 * pre-filtered by a word they typed days ago.
 *
 * Every value is validated on read, so a status or filter that was renamed
 * between releases falls back to the neutral value instead of breaking the
 * toolbar.
 *
 * Used by: `milestone-page.tsx`.
 */

import type {
	MilestoneDueFilter,
	MilestoneFilters,
	MilestoneLockedFilter,
	MilestoneSort,
	MilestoneStatusFilter,
	MilestoneView,
} from "./schema";

const STORAGE_KEY = "handoff:milestone-filters";

/**
 * Bumped when a stored default changes in a way an old entry cannot express.
 *
 * Version 2 introduced "Assigned to me" as the first-visit default. An old
 * entry always stored `mine: false`, which is indistinguishable from a reader
 * who deliberately turned it off. Reading legacy entries as `mine: true` applies
 * the new default once; the next write stamps the current version.
 */
const MEMORY_VERSION = 2;

/** How many project entries the memory keeps before the oldest is dropped. */
const MAX_ENTRIES = 40;

type StoredFilters = Omit<MilestoneFilters, "search" | "pageSize">;

type StoredEntry = StoredFilters & {
	/** The view is remembered with the filters so a board reader returns to it. */
	view: MilestoneView;
	version?: number;
	updatedAt: number;
};

type StoredMap = Record<string, StoredEntry>;

function projectKey(orgSlug: string, projectSlug: string): string {
	return `${orgSlug}/${projectSlug}`;
}

/** Read the map, treating any storage failure as "nothing remembered". */
function readMap(): StoredMap {
	if (typeof window === "undefined") return {};

	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return {};

		const parsed: unknown = JSON.parse(raw);

		return parsed && typeof parsed === "object" && !Array.isArray(parsed)
			? (parsed as StoredMap)
			: {};
	} catch {
		return {};
	}
}

/** Write the map, pruning the oldest entries. Storage failures are ignored. */
function writeMap(map: StoredMap): void {
	if (typeof window === "undefined") return;

	const entries = Object.entries(map)
		.sort((a, b) => b[1].updatedAt - a[1].updatedAt)
		.slice(0, MAX_ENTRIES);

	try {
		window.localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify(Object.fromEntries(entries)),
		);
	} catch {
		// The memory is a convenience, not state the page depends on.
	}
}

const STATUS_VALUES: readonly string[] = [
	"all",
	"active",
	"todo",
	"in_development",
	"in_testing",
	"ready",
	"in_review",
	"blocked",
	"done",
	"cancelled",
];

const SORT_VALUES: readonly MilestoneSort[] = ["dueDate", "createdAt", "title"];

const DUE_VALUES: readonly MilestoneDueFilter[] = [
	"any",
	"overdue",
	"today",
	"week",
	"month",
	"none",
];

const LOCKED_VALUES: readonly MilestoneLockedFilter[] = [
	"any",
	"locked",
	"unlocked",
];

/** Narrow a stored value to a known status filter. */
function readStatus(value: unknown): MilestoneStatusFilter {
	if (typeof value === "string" && STATUS_VALUES.includes(value)) {
		return value as MilestoneStatusFilter;
	}

	return "active";
}

/** Narrow a stored value to a known sort. */
function readSort(value: unknown): MilestoneSort {
	return typeof value === "string" &&
		(SORT_VALUES as readonly string[]).includes(value)
		? (value as MilestoneSort)
		: "dueDate";
}

/** Narrow a stored value to a known due window. */
function readDue(value: unknown): MilestoneDueFilter {
	return typeof value === "string" &&
		(DUE_VALUES as readonly string[]).includes(value)
		? (value as MilestoneDueFilter)
		: "any";
}

/** Narrow a stored value to a known lock filter. */
function readLocked(value: unknown): MilestoneLockedFilter {
	return typeof value === "string" &&
		(LOCKED_VALUES as readonly string[]).includes(value)
		? (value as MilestoneLockedFilter)
		: "any";
}

/** Narrow a stored value to a list of plausible user ids. */
function readAssignees(value: unknown): string[] {
	if (!Array.isArray(value)) return [];

	return [
		...new Set(
			value
				.filter((id): id is string => typeof id === "string")
				.map((id) => id.trim())
				.filter((id) => id.length > 0 && id.length <= 64),
		),
	].slice(0, 10);
}

/**
 * Read the remembered filters and view for one project.
 *
 * Returns a partial object so the caller keeps its own defaults for anything
 * that was never stored.
 */
export function readMilestoneFilters(
	orgSlug: string,
	projectSlug: string,
): { filters: Partial<MilestoneFilters>; view: MilestoneView } {
	const entry = readMap()[projectKey(orgSlug, projectSlug)];

	if (!entry) return { filters: {}, view: "list" };

	// See MEMORY_VERSION: a legacy entry has no version and cannot tell a
	// deliberate "mine off" from the old default, so it adopts the new default.
	const current = entry.version === MEMORY_VERSION;

	return {
		filters: {
			status: readStatus(entry.status),
			sort: readSort(entry.sort),
			direction: entry.direction === "desc" ? "desc" : "asc",
			assigneeUserIds: readAssignees(entry.assigneeUserIds),
			mine: current ? entry.mine === true : true,
			due: readDue(entry.due),
			locked: readLocked(entry.locked),
		},
		view: entry.view === "board" ? "board" : "list",
	};
}

/** Store the filters and view for one project. */
export function writeMilestoneFilters(
	orgSlug: string,
	projectSlug: string,
	filters: MilestoneFilters,
	view: MilestoneView,
): void {
	const map = readMap();

	map[projectKey(orgSlug, projectSlug)] = {
		status: filters.status,
		sort: filters.sort,
		direction: filters.direction,
		assigneeUserIds: filters.assigneeUserIds,
		mine: filters.mine,
		due: filters.due,
		locked: filters.locked,
		view,
		version: MEMORY_VERSION,
		updatedAt: Date.now(),
	};

	writeMap(map);
}
