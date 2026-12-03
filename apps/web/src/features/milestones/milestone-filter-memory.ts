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

import {
	MILESTONE_PHASE_MAX,
	MILESTONE_PHASE_MIN,
	MILESTONE_VERSION_MAX,
	MILESTONE_VERSION_PATTERN,
	type MilestoneDueFilter,
	type MilestoneFilters,
	type MilestoneLockedFilter,
	type MilestoneSort,
	type MilestoneStatusFilter,
	type MilestoneView,
} from "./schema";

const STORAGE_KEY = "handoff:milestone-filters";

/** How many project entries the memory keeps before the oldest is dropped. */
const MAX_ENTRIES = 40;

type StoredFilters = Omit<MilestoneFilters, "search" | "pageSize">;

type StoredEntry = StoredFilters & {
	/** The view is remembered with the filters so a board reader returns to it. */
	view: MilestoneView;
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

/** Narrow a stored value to whole phase numbers inside the product range. */
function readPhases(value: unknown): number[] {
	if (!Array.isArray(value)) return [];

	const phases = value
		.map((item) =>
			typeof item === "number"
				? item
				: typeof item === "string"
					? Number.parseInt(item, 10)
					: Number.NaN,
		)
		.filter(
			(item) =>
				Number.isInteger(item) &&
				item >= MILESTONE_PHASE_MIN &&
				item <= MILESTONE_PHASE_MAX,
		);

	return [...new Set(phases)].slice(0, 20);
}

/** Narrow a stored value to exact version labels. */
function readVersions(value: unknown): string[] {
	if (!Array.isArray(value)) return [];

	const versions = value.filter(
		(item): item is string =>
			typeof item === "string" &&
			item.length > 0 &&
			item.length <= MILESTONE_VERSION_MAX &&
			MILESTONE_VERSION_PATTERN.test(item),
	);

	return [...new Set(versions)].slice(0, 10);
}

/** Narrow a stored value to plausible tag ids. */
function readTagIds(value: unknown): string[] {
	if (!Array.isArray(value)) return [];

	const tags = value
		.filter((item): item is string => typeof item === "string")
		.map((item) => item.trim())
		.filter((item) => item.length > 0 && item.length <= 64);

	return [...new Set(tags)].slice(0, 10);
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

	return {
		filters: {
			status: readStatus(entry.status),
			sort: readSort(entry.sort),
			direction: entry.direction === "desc" ? "desc" : "asc",
			assigneeUserIds: readAssignees(entry.assigneeUserIds),
			mine: entry.mine === true,
			due: readDue(entry.due),
			locked: readLocked(entry.locked),
			phaseNumbers: readPhases(entry.phaseNumbers),
			versions: readVersions(entry.versions),
			tagIds: readTagIds(entry.tagIds),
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
		phaseNumbers: filters.phaseNumbers,
		versions: filters.versions,
		tagIds: filters.tagIds,
		view,
		updatedAt: Date.now(),
	};

	writeMap(map);
}
