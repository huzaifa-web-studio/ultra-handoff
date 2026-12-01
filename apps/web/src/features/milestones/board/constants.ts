/**
 * Board layout constants.
 *
 * Why a module: the column order, the labels and the droppable id scheme are
 * shared by the board view, the column and the drag handler. Keeping them here
 * means a new status is one edit and the id format can never drift between the
 * producer and the reader.
 *
 * Used by: the board components and `milestone-page.tsx`.
 */

import {
	MILESTONE_STATUS_LABELS,
	MILESTONE_STATUSES,
	type MilestoneStatus,
} from "../schema";

/** Every status is a column, in lifecycle order. */
export const BOARD_COLUMN_ORDER = MILESTONE_STATUSES;

/** The label shown in a column header. */
export function boardColumnLabel(status: MilestoneStatus): string {
	return MILESTONE_STATUS_LABELS[status];
}

/** Prefix that makes a droppable id recognisable. */
const COLUMN_PREFIX = "milestone-column:";

/** The droppable id for one column. */
export function columnDroppableId(status: MilestoneStatus): string {
	return `${COLUMN_PREFIX}${status}`;
}

/** Read the status back out of a droppable id, or null for anything else. */
export function statusFromDroppableId(id: string): MilestoneStatus | null {
	if (!id.startsWith(COLUMN_PREFIX)) return null;

	const status = id.slice(COLUMN_PREFIX.length);

	return (MILESTONE_STATUSES as readonly string[]).includes(status)
		? (status as MilestoneStatus)
		: null;
}
