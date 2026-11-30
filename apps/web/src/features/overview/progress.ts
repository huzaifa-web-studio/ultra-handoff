/**
 * Milestone progress math shared by the dashboard and the project overview.
 *
 * Why a module: the projects card and the delivery progress card must agree,
 * and a cancelled milestone is excluded from the denominator in both. Keeping
 * the rule in one place means a future card cannot quietly count cancelled work
 * as incomplete work.
 *
 * Used by: `projects-card.tsx` and `project-overview/progress-card.tsx`.
 */

/** The counts a project card or an overview progress card can provide. */
export type ProgressCounts = {
	/** Total milestones, as the project card names it. */
	total?: number;
	/** Total milestones, as the overview counts name it. */
	all?: number;
	done: number;
	cancelled: number;
};

/** The values every progress bar needs. */
export type MilestoneProgress = {
	/** Milestones that still count as planned work. */
	planned: number;
	/** Completed milestones. */
	done: number;
	/** Whole percent of planned work that is done. */
	percent: number;
};

/**
 * Compute planned work and completion.
 *
 * Cancelled milestones are removed from the denominator because they are no
 * longer planned. A project with no planned work is 0%, not 100%.
 */
export function milestoneProgress(counts: ProgressCounts): MilestoneProgress {
	const all = counts.all ?? counts.total ?? 0;
	const planned = Math.max(0, all - counts.cancelled);
	const done = counts.done;
	const percent = planned > 0 ? Math.round((done / planned) * 100) : 0;

	return { planned, done, percent };
}
