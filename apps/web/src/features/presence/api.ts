/**
 * Workspace presence API.
 *
 * Why one request for the whole workspace: every avatar, hover card, profile
 * and DM header asks the same question about a different person. A single
 * snapshot keeps the page at one request, and the realtime stream carries the
 * changes after that.
 *
 * Used by: features/presence/hooks.ts and provider.tsx.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";

/** Read the workspace presence snapshot. */
export async function fetchPresence(orgSlug: string) {
	const response = await api.orgs({ orgSlug }).presence.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load who is online."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load who is online.", 0);
	}

	return response.data;
}

export type WorkspacePresence = Awaited<ReturnType<typeof fetchPresence>>;
export type PresenceEntry = WorkspacePresence["users"][number];
