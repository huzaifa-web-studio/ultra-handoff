/**
 * Typed Eden calls for project milestone tags.
 *
 * Why a separate file: the milestone API module is already close to the file
 * size ceiling, and tag CRUD is a small self-contained surface. Keeping it here
 * means the tag picker and the milestone API can change independently.
 *
 * Used by: `tag-hooks.ts`.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";

/** One tag in the project catalog. */
export type MilestoneTag = {
	id: string;
	name: string;
	color: string;
	createdAt: string;
};

/** Read the whole tag catalog for one project. */
export async function fetchProjectTags(
	orgSlug: string,
	projectId: string,
): Promise<{ projectId: string; tags: MilestoneTag[] }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.tags.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the tags."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the tags.", 0);
	}

	return response.data;
}

/** Create a tag in the project catalog. */
export async function createProjectTag(
	orgSlug: string,
	projectId: string,
	input: { name: string; color?: string | null },
): Promise<MilestoneTag> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.tags.post({
			name: input.name,
			...(input.color !== undefined ? { color: input.color } : {}),
		});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not create the tag."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not create the tag.", 0);
	}

	return response.data.tag;
}

/** Rename or recolour a tag. */
export async function updateProjectTag(
	orgSlug: string,
	projectId: string,
	tagId: string,
	input: { name?: string; color?: string | null },
): Promise<MilestoneTag> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.tags({ tagId })
		.patch({
			...(input.name !== undefined ? { name: input.name } : {}),
			...(input.color !== undefined ? { color: input.color } : {}),
		});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not save the tag."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not save the tag.", 0);
	}

	return response.data.tag;
}

/** Delete a tag. Its milestone assignments cascade. */
export async function deleteProjectTag(
	orgSlug: string,
	projectId: string,
	tagId: string,
): Promise<{ status: "ok" }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.tags({ tagId })
		.delete();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not delete the tag."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not delete the tag.", 0);
	}

	return response.data;
}
