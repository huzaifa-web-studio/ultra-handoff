/**
 * Public surface of the milestone module.
 *
 * Why: routes and sibling services should import one entry point instead of
 * reaching into individual files. That keeps the internal layout free to move
 * and matches the folder modules already used by storage, realtime and queues.
 *
 * Every name the old `milestone.service.ts` exported is re-exported here, so
 * callers only change their import path.
 *
 * Used by: `routes/milestones.ts`, `routes/change-requests.ts`,
 * `change-request/`, `comment/`, `comment-read/`,
 * the realtime gateway and the integration suites.
 */

export {
	milestoneExistsInProject,
	requireMilestoneAccess,
	requireProject,
} from "./access";
export { listMilestoneBoard } from "./board";
export { toggleMilestoneChecklist } from "./checklist";
export {
	EMPTY_MILESTONE_COUNTS,
	milestoneCountsSelect,
} from "./counts";
export { createMilestone, insertMilestone } from "./create";
export { deleteMilestone } from "./delete";
export { getMilestoneFacets } from "./facets";
export { getMilestone, getMilestonePreview, listMilestones } from "./list";
export { lockMilestone, unlockMilestone } from "./lock";
export { toSummaries } from "./payload";
export { setMilestoneAssignees } from "./set-assignees";
export {
	createProjectTag,
	deleteProjectTag,
	listProjectTags,
	type MilestoneTag,
	updateProjectTag,
} from "./tags";
export { recordMilestoneEvents, toMilestoneTimeline } from "./timeline";
export type {
	CommentRecord,
	CreateMilestoneInput,
	MilestoneAssigneeRow,
	MilestoneBoardColumn,
	MilestoneBoardQuery,
	MilestoneBoardResult,
	MilestoneCounts,
	MilestoneDetail,
	MilestoneDetailResult,
	MilestoneDueFilter,
	MilestoneFacets,
	MilestoneListQuery,
	MilestoneListResult,
	MilestonePreviewResult,
	MilestoneRecord,
	MilestoneScopeFilters,
	MilestoneSummary,
	MilestoneTagRow,
	MilestoneTimelineComment,
	MilestoneUpdateResult,
	MilestoneViewer,
	MilestoneWriteResult,
	ToggleMilestoneChecklistInput,
	UpdateMilestoneInput,
} from "./types";
export { updateMilestone } from "./update";
