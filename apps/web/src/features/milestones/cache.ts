/**
 * Pure milestone list reducers.
 *
 * Why pure: the same patch runs for a mutation response and a realtime event.
 * Keeping it free of React and the query client means the row replacement and
 * removal are cheap to test, and the two paths cannot drift apart.
 *
 * Used by: features/milestones/hooks.ts.
 */

import type { InfiniteData } from "@tanstack/react-query";

import type {
	MilestoneBoardResponse,
	MilestoneCounts,
	MilestoneSummary,
	MilestonesResponse,
} from "./api";
import { ACTIVE_MILESTONE_STATUSES, type MilestoneStatus } from "./schema";

/** The shape react-query stores for the milestone list. */
export type MilestonePages = InfiniteData<MilestonesResponse, number>;

/** The shape react-query stores for the board. */
export type MilestoneBoardData = MilestoneBoardResponse;

/**
 * Which counts key each status maps to.
 *
 * The API returns camelCase count keys, so the board reducer cannot read a
 * count by status name directly. Keeping the map here means an optimistic move
 * adjusts the same numbers the server returns.
 */
export const MILESTONE_STATUS_COUNT_KEYS: Record<
	MilestoneStatus,
	keyof MilestoneCounts
> = {
	todo: "todo",
	in_development: "inDevelopment",
	in_testing: "inTesting",
	ready: "ready",
	in_review: "inReview",
	blocked: "blocked",
	done: "done",
	cancelled: "cancelled",
};

/** True when a status counts as live work. */
function isActiveStatus(status: MilestoneStatus): boolean {
	return ACTIVE_MILESTONE_STATUSES.includes(status);
}

/** Copy the counts with one move applied. */
function moveCounts(
	counts: MilestoneCounts,
	from: MilestoneStatus,
	to: MilestoneStatus,
): MilestoneCounts {
	if (from === to) return counts;

	const next = { ...counts };
	next[MILESTONE_STATUS_COUNT_KEYS[from]] -= 1;
	next[MILESTONE_STATUS_COUNT_KEYS[to]] += 1;

	if (isActiveStatus(from) && !isActiveStatus(to)) next.active -= 1;
	if (!isActiveStatus(from) && isActiveStatus(to)) next.active += 1;

	return next;
}

/**
 * Replace a card's summary inside the board.
 *
 * Why this is not just `moveMilestoneInBoard`: a realtime event or a save
 * carries the whole row, so a card that stayed in its column must still pick up
 * a new title, date or assignee set. A card whose status changed moves, and the
 * counts follow it.
 *
 * A card that is not in the board is left alone. It was filtered out (a search
 * or an assignee no longer matches), and the list invalidation is what makes
 * that decision, not this reducer.
 */
export function upsertMilestoneInBoard(
	data: MilestoneBoardData,
	summary: MilestoneSummary,
): MilestoneBoardData {
	let from: MilestoneStatus | null = null;
	let found = false;

	for (const column of data.columns) {
		if (column.items.some((item) => item.id === summary.id)) {
			from = column.status;
			found = true;
			break;
		}
	}

	if (!found || from === null) return data;

	if (from === summary.status) {
		return {
			...data,
			columns: data.columns.map((column) =>
				column.status === from
					? {
							...column,
							items: column.items.map((item) =>
								item.id === summary.id ? summary : item,
							),
						}
					: column,
			),
		};
	}

	return moveMilestoneInBoard(data, summary, summary.status);
}

/**
 * Move one card to another status column, optimistically.
 *
 * Why a pure reducer: a drag and a realtime status change both need the same
 * move, and both have to adjust the column totals and the counts. Keeping it
 * free of React and the query client makes the arithmetic testable and keeps
 * the two paths identical.
 */
export function moveMilestoneInBoard(
	data: MilestoneBoardData,
	summary: MilestoneSummary,
	toStatus: MilestoneStatus,
): MilestoneBoardData {
	let fromStatus: MilestoneStatus | null = null;

	for (const column of data.columns) {
		if (column.items.some((item) => item.id === summary.id)) {
			fromStatus = column.status;
			break;
		}
	}

	// A card that is not on the board cannot be moved. This happens when a
	// filter hides it or the board was not the surface that changed it.
	if (fromStatus === null || fromStatus === toStatus) return data;

	const moved: MilestoneSummary = { ...summary, status: toStatus };

	const columns = data.columns.map((column) => {
		if (column.status === fromStatus) {
			const items = column.items.filter((item) => item.id !== summary.id);

			return {
				...column,
				items,
				total: Math.max(0, column.total - 1),
				hasMore: Math.max(0, column.total - 1) > items.length,
			};
		}

		if (column.status === toStatus) {
			const items = [moved, ...column.items].slice(0, data.columnLimit);

			return {
				...column,
				items,
				total: column.total + 1,
				hasMore: column.total + 1 > items.length,
			};
		}

		return column;
	});

	return {
		...data,
		columns,
		counts: moveCounts(data.counts, fromStatus, toStatus),
	};
}

/** Remove one card from the board after a delete. */
export function removeMilestoneFromBoard(
	data: MilestoneBoardData,
	milestoneId: string,
): MilestoneBoardData {
	const column = data.columns.find((candidate) =>
		candidate.items.some((item) => item.id === milestoneId),
	);

	if (!column) return data;

	const items = column.items.filter((item) => item.id !== milestoneId);
	const total = Math.max(0, column.total - 1);
	const counts = { ...data.counts };

	counts[MILESTONE_STATUS_COUNT_KEYS[column.status]] -= 1;
	counts.all = Math.max(0, counts.all - 1);
	if (isActiveStatus(column.status))
		counts.active = Math.max(0, counts.active - 1);

	return {
		...data,
		counts,
		columns: data.columns.map((candidate) =>
			candidate.status === column.status
				? { ...candidate, items, total, hasMore: total > items.length }
				: candidate,
		),
	};
}

/**
 * Replace one row in every loaded page.
 *
 * A broadcast summary is the whole row, so replacing is simpler and safer than
 * merging: a cleared due date must become null, not keep the old value.
 */
export function patchMilestoneRow(
	data: MilestonePages,
	summary: MilestoneSummary,
): MilestonePages {
	return {
		...data,
		pages: data.pages.map((page) => ({
			...page,
			milestones: page.milestones.map((row) =>
				row.id === summary.id ? summary : row,
			),
		})),
	};
}

/** Remove one row from every loaded page. */
export function removeMilestoneRow(
	data: MilestonePages,
	milestoneId: string,
): MilestonePages {
	return {
		...data,
		pages: data.pages.map((page) => ({
			...page,
			milestones: page.milestones.filter((row) => row.id !== milestoneId),
		})),
	};
}

/**
 * Set one row's status in every loaded page.
 *
 * Why its own reducer: the list row's badge is now the status control, so the
 * new value has to appear before the request returns. Only `status` is replaced,
 * which keeps every other field exactly as the cache already had it.
 */
export function setMilestoneStatusInPages(
	data: MilestonePages,
	milestoneId: string,
	status: MilestoneStatus,
): MilestonePages {
	return {
		...data,
		pages: data.pages.map((page) => ({
			...page,
			milestones: page.milestones.map((row) =>
				row.id === milestoneId ? { ...row, status } : row,
			),
		})),
	};
}
