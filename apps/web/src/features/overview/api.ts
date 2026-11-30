/**
 * Typed Eden calls for the overview surfaces.
 *
 * Why a feature API module: components never call the treaty client directly.
 * The request shape, the error conversion and the derived types live here, so a
 * route change touches one file and the cards stay in sync with the API.
 *
 * Used by: `features/overview/hooks.ts`.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";

/** The personal dashboard payload. */
export async function fetchWorkspaceOverview(orgSlug: string) {
	const response = await api.orgs({ orgSlug }).overview.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load your overview."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load your overview.", 0);
	}

	return response.data;
}

export type WorkspaceOverviewResponse = Awaited<
	ReturnType<typeof fetchWorkspaceOverview>
>;
export type OverviewProject = WorkspaceOverviewResponse["projects"][number];
export type OverviewAssignment =
	WorkspaceOverviewResponse["assignments"]["items"][number];
export type OverviewAssignmentList = WorkspaceOverviewResponse["assignments"];
export type OverviewUpcomingList = WorkspaceOverviewResponse["upcoming"];
export type OverviewUpcoming = OverviewUpcomingList["items"][number];

/** The project Overview tab extras. */
export async function fetchProjectOverview(orgSlug: string, projectId: string) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.overview.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the project overview."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the project overview.", 0);
	}

	return response.data;
}

export type ProjectOverviewResponse = Awaited<
	ReturnType<typeof fetchProjectOverview>
>;
export type ProjectOverviewComment =
	ProjectOverviewResponse["recentComments"][number];
export type ProjectOverviewMilestone =
	ProjectOverviewResponse["nextMilestones"][number];
