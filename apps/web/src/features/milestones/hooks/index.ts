/**
 * Public surface of the milestone hooks.
 *
 * Why: components should import one entry point instead of reaching into the
 * query, sync or mutation files. Every name the old `hooks.ts` exported is
 * re-exported here.
 *
 * Used by: every component in `features/milestones/`.
 */

export {
	milestoneDetailKey,
	milestoneFacetsKey,
	milestonePreviewKey,
	milestonesKey,
	projectTagsKey,
} from "./keys";
export {
	useCreateMilestone,
	useDeleteMilestone,
	useSetMilestoneAssignees,
	useSetMilestoneLock,
	useSetMilestoneStatus,
	useToggleMilestoneChecklist,
	useUpdateMilestone,
} from "./mutations";
export {
	useMilestoneBoard,
	useMilestoneDetail,
	useMilestoneFacets,
	useMilestonePreview,
	useMilestones,
	useProjectTags,
} from "./reads";
export {
	milestoneScopeEntryKey,
	useMilestoneScopeEntry,
	useUpdateMilestoneScopeEntry,
} from "./scope";
export { applyMilestoneEvent, type MilestoneRealtimeEvent } from "./sync";
export {
	useCreateProjectTag,
	useDeleteProjectTag,
	useUpdateProjectTag,
} from "./tag-mutations";
