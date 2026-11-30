/**
 * Public surface of the overview module.
 *
 * Why a folder: the workspace dashboard and the project overview are two reads
 * with different queries but shared shapes. Keeping them behind one entry point
 * lets the route import a single module, the same pattern the project and
 * milestone services use.
 *
 * Used by: `routes/overview.ts`.
 */

export { getWorkspaceOverview } from "./dashboard";
export { getProjectOverview } from "./project";
export type {
	OverviewAssignment,
	OverviewCappedList,
	OverviewProject,
	OverviewProjectMilestones,
	OverviewUpcoming,
	OverviewViewer,
	ProjectOverview,
	ProjectOverviewComment,
	WorkspaceOverview,
} from "./types";
