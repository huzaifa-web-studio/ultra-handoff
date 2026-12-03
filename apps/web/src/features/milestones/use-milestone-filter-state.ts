/**
 * Milestone filter state and persistence.
 *
 * Why a hook: the page component was already near the file size ceiling. The
 * filter state is a self-contained concern: it holds one value per control,
 * derives the list and board query shapes, writes the per project memory and
 * prunes values that no longer exist in the project.
 *
 * Used by: `milestone-page.tsx`.
 */

import { useEffect, useMemo, useState } from "react";

import { useDebouncedValue } from "#/hooks/use-debounced-value";
import {
	readMilestoneFilters,
	writeMilestoneFilters,
} from "./milestone-filter-memory";
import {
	EMPTY_MILESTONE_FILTERS,
	MILESTONE_PAGE_SIZE,
	type MilestoneBoardFilters,
	type MilestoneDueFilter,
	type MilestoneFilters,
	type MilestoneLockedFilter,
	type MilestoneSort,
	type MilestoneStatusFilter,
	type MilestoneView,
} from "./schema";

export function useMilestoneFilterState(orgSlug: string, projectSlug: string) {
	// The remembered filters and view, read once per mounted project.
	const memory = useMemo(
		() => readMilestoneFilters(orgSlug, projectSlug),
		[orgSlug, projectSlug],
	);

	const [search, setSearch] = useState("");
	const debouncedSearch = useDebouncedValue(search, 300);
	const [status, setStatus] = useState<MilestoneStatusFilter>(
		memory.filters.status ?? EMPTY_MILESTONE_FILTERS.status,
	);
	const [sort, setSort] = useState<MilestoneSort>(
		memory.filters.sort ?? EMPTY_MILESTONE_FILTERS.sort,
	);
	const [direction, setDirection] = useState<"asc" | "desc">(
		memory.filters.direction ?? EMPTY_MILESTONE_FILTERS.direction,
	);
	const [assigneeUserIds, setAssigneeUserIds] = useState<string[]>(
		memory.filters.assigneeUserIds ?? [],
	);
	const [mine, setMine] = useState(memory.filters.mine ?? false);
	const [due, setDue] = useState<MilestoneDueFilter>(
		memory.filters.due ?? EMPTY_MILESTONE_FILTERS.due,
	);
	const [locked, setLocked] = useState<MilestoneLockedFilter>(
		memory.filters.locked ?? EMPTY_MILESTONE_FILTERS.locked,
	);
	const [phaseNumbers, setPhaseNumbers] = useState<number[]>(
		memory.filters.phaseNumbers ?? [],
	);
	const [versions, setVersions] = useState<string[]>(
		memory.filters.versions ?? [],
	);
	const [tagIds, setTagIds] = useState<string[]>(memory.filters.tagIds ?? []);
	const [view, setView] = useState<MilestoneView>(memory.view);

	const filters = useMemo<MilestoneFilters>(
		() => ({
			search: debouncedSearch,
			status,
			sort,
			direction,
			pageSize: MILESTONE_PAGE_SIZE,
			assigneeUserIds,
			mine,
			due,
			locked,
			phaseNumbers,
			versions,
			tagIds,
		}),
		[
			debouncedSearch,
			status,
			sort,
			direction,
			assigneeUserIds,
			mine,
			due,
			locked,
			phaseNumbers,
			versions,
			tagIds,
		],
	);

	const boardFilters = useMemo<MilestoneBoardFilters>(
		() => ({
			search: debouncedSearch,
			assigneeUserIds,
			mine,
			due,
			locked,
			phaseNumbers,
			versions,
			tagIds,
		}),
		[
			debouncedSearch,
			assigneeUserIds,
			mine,
			due,
			locked,
			phaseNumbers,
			versions,
			tagIds,
		],
	);

	// Remember the filters and the view so leaving the tab does not reset them.
	useEffect(() => {
		writeMilestoneFilters(orgSlug, projectSlug, filters, view);
	}, [orgSlug, projectSlug, filters, view]);

	/** Apply a partial change from any toolbar control. */
	function updateFilters(next: Partial<MilestoneFilters>): void {
		if (next.search !== undefined) setSearch(next.search);
		if (next.status !== undefined) setStatus(next.status);
		if (next.sort !== undefined) setSort(next.sort);
		if (next.direction !== undefined) setDirection(next.direction);
		if (next.assigneeUserIds !== undefined)
			setAssigneeUserIds(next.assigneeUserIds);
		if (next.mine !== undefined) setMine(next.mine);
		if (next.due !== undefined) setDue(next.due);
		if (next.locked !== undefined) setLocked(next.locked);
		if (next.phaseNumbers !== undefined) setPhaseNumbers(next.phaseNumbers);
		if (next.versions !== undefined) setVersions(next.versions);
		if (next.tagIds !== undefined) setTagIds(next.tagIds);
	}

	/**
	 * Drop a selected phase that no longer exists in the project.
	 *
	 * This runs when the facets load. A remembered value from a previous
	 * release must not hide every row without the reader seeing why.
	 */
	function prunePhases(available: readonly number[]): void {
		const allowed = new Set(available);
		setPhaseNumbers((current) => {
			const next = current.filter((phase) => allowed.has(phase));
			return next.length === current.length ? current : next;
		});
	}

	/** Drop a selected version that no longer exists in the project. */
	function pruneVersions(available: readonly string[]): void {
		const allowed = new Set(available);
		setVersions((current) => {
			const next = current.filter((version) => allowed.has(version));
			return next.length === current.length ? current : next;
		});
	}

	/** Drop a selected tag that was deleted from the project catalog. */
	function pruneTags(available: readonly string[]): void {
		const allowed = new Set(available);
		setTagIds((current) => {
			const next = current.filter((tag) => allowed.has(tag));
			return next.length === current.length ? current : next;
		});
	}

	return {
		filters,
		boardFilters,
		search,
		setSearch,
		view,
		setView,
		setStatus,
		updateFilters,
		prunePhases,
		pruneVersions,
		pruneTags,
	};
}
