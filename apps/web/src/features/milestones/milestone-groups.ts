/**
 * Grouping helpers for the milestone list pane.
 *
 * Why a module: the list is grouped by status, and the group header shows a
 * count that can differ from the rows on screen when the server page is
 * partial. That arithmetic and the canonical status order are easy to get
 * wrong, and a wrong "3 of 8" or a group in the wrong place is visible to a
 * client. Keeping it pure means it can be tested without mounting the panel.
 *
 * The order is the board order, so the list and the board read the same way.
 * Empty groups are dropped: a status with no matching rows would otherwise add
 * a header with a zero count.
 *
 * Used by: milestone-list-panel.tsx.
 */

import type { MilestoneSummary } from "./api";
import { MILESTONE_STATUSES, type MilestoneStatus } from "./schema";

/** One status and the rows that matched it, in the order the API returned. */
export type MilestoneStatusGroup = {
	status: MilestoneStatus;
	items: MilestoneSummary[];
};

/**
 * Split an already filtered and sorted page into status groups.
 *
 * Stable by construction: `filter` preserves the incoming order, so the sort
 * the server applied is kept inside every group.
 */
export function groupMilestonesByStatus(
	milestones: MilestoneSummary[],
): MilestoneStatusGroup[] {
	return MILESTONE_STATUSES.map((status) => ({
		status,
		items: milestones.filter((milestone) => milestone.status === status),
	})).filter((group) => group.items.length > 0);
}

/**
 * The count shown on a group header.
 *
 * A partially loaded group says "3 of 8" so a capped page never looks like the
 * whole group. Only an exact match shows the total alone, so a stale count
 * cannot quietly claim the page is complete.
 */
export function groupCountLabel(loaded: number, total: number): string {
	return loaded === total ? String(loaded) : `${loaded} of ${total}`;
}
