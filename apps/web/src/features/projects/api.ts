/**
 * Typed Eden calls for the projects feature.
 *
 * Why a feature API module: components never call `api` directly, so the
 * request shape and the error conversion live in one place. Return types are
 * derived from the calls, which keeps the table and dialogs in sync with the
 * API without a shared types package.
 *
 * Used by: features/projects/hooks.ts.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";

/** Everything the projects list request accepts. */
export type ProjectListFilters = {
	search: string;
	status: "all" | "active" | "archived";
	sort: "name" | "createdAt" | "updatedAt";
	direction: "asc" | "desc";
	page: number;
	pageSize: number;
};

/** The roles a project member can hold, as written by the API. */
export type ProjectRoleInput = "owner" | "admin" | "member" | "client";

/** Read one page of projects the caller is allowed to see. */
export async function fetchProjects(
	orgSlug: string,
	filters: ProjectListFilters,
) {
	const response = await api.orgs({ orgSlug }).projects.get({
		query: {
			status: filters.status,
			sort: filters.sort,
			direction: filters.direction,
			page: String(filters.page),
			pageSize: String(filters.pageSize),
			...(filters.search ? { search: filters.search } : {}),
		},
	});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the projects."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the projects.", 0);
	}

	return response.data;
}

export type ProjectsResponse = Awaited<ReturnType<typeof fetchProjects>>;
export type ProjectRow = ProjectsResponse["projects"][number];

/** Project, members and viewer capabilities. */
export async function fetchProject(orgSlug: string, projectId: string) {
	const response = await api.orgs({ orgSlug }).projects({ projectId }).get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the project.", 0);
	}

	return response.data;
}

export type ProjectDetailResponse = Awaited<ReturnType<typeof fetchProject>>;
export type ProjectMemberRow = ProjectDetailResponse["members"][number];
export type ProjectViewer = ProjectDetailResponse["viewer"];

/**
 * Confirm the caller can open one project and read its light preview.
 *
 * Why not the detail read: the hover card and the mention click need the
 * identity, status and scale of a project, not every member row. The response
 * also warms the cache the project page and the access check share.
 */
export async function fetchProjectAccess(orgSlug: string, projectId: string) {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.access.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not open that project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not open that project.", 0);
	}

	return response.data;
}

/** The light project preview a mention hover card renders. */
export type ProjectPreview = Awaited<ReturnType<typeof fetchProjectAccess>>;

/**
 * Load a project by its readable slug for the project page.
 *
 * The URL uses the slug, but every mutation still uses the immutable id from
 * this response, so a rename never moves the target of an in-flight action.
 */
export async function fetchProjectBySlug(orgSlug: string, projectSlug: string) {
	const response = await api
		.orgs({ orgSlug })
		.projects["by-slug"]({ projectSlug })
		.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load the project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load the project.", 0);
	}

	return response.data;
}

export type ProjectBySlugResponse = Awaited<
	ReturnType<typeof fetchProjectBySlug>
>;

/**
 * The lightweight project shape the sidebar renders.
 *
 * Derived from the sidebar response so it stays in sync with the API without a
 * shared types package.
 */
export type ProjectSummary = Awaited<
	ReturnType<typeof fetchSidebarProjects>
>["pinned"][number];

/** The caller's pinned projects for the sidebar. */
export async function fetchSidebarProjects(orgSlug: string) {
	const response = await api.orgs({ orgSlug }).projects.sidebar.get();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load your projects."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load your projects.", 0);
	}

	return response.data;
}

/** Pin or unpin a project in the caller's own sidebar. Idempotent. */
export async function setProjectPinned(
	orgSlug: string,
	projectId: string,
	pinned: boolean,
): Promise<{ pinned: boolean; pinnedAt: string | null }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.pin.patch({ pinned });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not update the pin."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not update the pin.", 0);
	}

	return response.data;
}

/** Create a project. Organization owners and admins only. */
export async function createProject(
	orgSlug: string,
	input: {
		name: string;
		slug: string;
		description?: string;
		logo?: string;
		avatarKind?: "image" | "icon" | "emoji";
		avatarIcon?: string | null;
		avatarEmoji?: string | null;
		avatarColor?: string | null;
		repositoryUrl?: string;
		developmentUrl?: string;
		stagingUrl?: string;
		productionUrl?: string;
	},
): Promise<ProjectDetailResponse> {
	const response = await api.orgs({ orgSlug }).projects.post({
		name: input.name,
		slug: input.slug,
		...(input.description ? { description: input.description } : {}),
		...(input.logo ? { logo: input.logo } : {}),
		...(input.avatarKind ? { avatarKind: input.avatarKind } : {}),
		...(input.avatarIcon !== undefined ? { avatarIcon: input.avatarIcon } : {}),
		...(input.avatarEmoji !== undefined
			? { avatarEmoji: input.avatarEmoji }
			: {}),
		...(input.avatarColor !== undefined
			? { avatarColor: input.avatarColor }
			: {}),
		...(input.repositoryUrl ? { repositoryUrl: input.repositoryUrl } : {}),
		...(input.developmentUrl ? { developmentUrl: input.developmentUrl } : {}),
		...(input.stagingUrl ? { stagingUrl: input.stagingUrl } : {}),
		...(input.productionUrl ? { productionUrl: input.productionUrl } : {}),
	});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not create the project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not create the project.", 0);
	}

	return response.data;
}

/** Update the editable fields. A null logo clears it. */
export async function updateProject(
	orgSlug: string,
	projectId: string,
	input: {
		name?: string;
		slug?: string;
		description?: string | null;
		logo?: string | null;
		avatarKind?: "image" | "icon" | "emoji";
		avatarIcon?: string | null;
		avatarEmoji?: string | null;
		avatarColor?: string | null;
		repositoryUrl?: string;
		developmentUrl?: string;
		stagingUrl?: string;
		productionUrl?: string;
	},
): Promise<ProjectDetailResponse> {
	const body: {
		name?: string;
		slug?: string;
		description?: string;
		logo?: string;
		avatarKind?: "image" | "icon" | "emoji";
		avatarIcon?: string | null;
		avatarEmoji?: string | null;
		avatarColor?: string | null;
		repositoryUrl?: string;
		developmentUrl?: string;
		stagingUrl?: string;
		productionUrl?: string;
	} = {};

	if (input.name !== undefined) body.name = input.name;
	if (input.slug !== undefined) body.slug = input.slug;
	if (input.description !== undefined) {
		body.description = input.description ?? "";
	}
	if (input.logo !== undefined) body.logo = input.logo ?? "";
	if (input.avatarKind !== undefined) body.avatarKind = input.avatarKind;
	if (input.avatarIcon !== undefined) body.avatarIcon = input.avatarIcon;
	if (input.avatarEmoji !== undefined) body.avatarEmoji = input.avatarEmoji;
	if (input.avatarColor !== undefined) body.avatarColor = input.avatarColor;
	if (input.repositoryUrl !== undefined)
		body.repositoryUrl = input.repositoryUrl;
	if (input.developmentUrl !== undefined)
		body.developmentUrl = input.developmentUrl;
	if (input.stagingUrl !== undefined) body.stagingUrl = input.stagingUrl;
	if (input.productionUrl !== undefined)
		body.productionUrl = input.productionUrl;

	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.patch(body);

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not update the project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not update the project.", 0);
	}

	return response.data;
}

/** Archive a project. Idempotent. */
export async function archiveProject(
	orgSlug: string,
	projectId: string,
): Promise<{ status: "active" | "archived"; archivedAt: string | null }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.archive.post();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not archive the project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not archive the project.", 0);
	}

	return response.data;
}

/** Restore an archived project. Idempotent. */
export async function unarchiveProject(
	orgSlug: string,
	projectId: string,
): Promise<{ status: "active" | "archived"; archivedAt: string | null }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.unarchive.post();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not restore the project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not restore the project.", 0);
	}

	return response.data;
}

/**
 * Keep an archived project visible to its clients.
 *
 * Allowed in both states on purpose: the setting controls who can see the
 * project while it is archived, so it must be reachable after archiving.
 */
export async function setProjectArchiveVisibility(
	orgSlug: string,
	projectId: string,
	visibleToClient: boolean,
): Promise<{ archiveVisibleToClient: boolean }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		["archive-visibility"].patch({ visibleToClient });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not change the archive visibility."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not change the archive visibility.", 0);
	}

	return response.data;
}

/** Permanent delete. Project owners only. */
export async function deleteProject(
	orgSlug: string,
	projectId: string,
): Promise<{ status: "ok" }> {
	const response = await api.orgs({ orgSlug }).projects({ projectId }).delete();

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not delete the project."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not delete the project.", 0);
	}

	return response.data;
}

/** One outcome in a project bulk response. */
export type ProjectBulkItemResult = Awaited<
	ReturnType<typeof bulkDeleteProjects>
>["results"][number];

/** Archive several projects, with per item outcomes. */
export async function bulkArchiveProjects(
	orgSlug: string,
	projectIds: string[],
): Promise<{ results: ProjectBulkItemResult[] }> {
	const response = await api
		.orgs({ orgSlug })
		.projects["bulk-archive"].post({ projectIds });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not archive those projects."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not archive those projects.", 0);
	}

	return response.data;
}

/** Restore several archived projects, with per item outcomes. */
export async function bulkUnarchiveProjects(
	orgSlug: string,
	projectIds: string[],
): Promise<{ results: ProjectBulkItemResult[] }> {
	const response = await api
		.orgs({ orgSlug })
		.projects["bulk-unarchive"].post({ projectIds });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not restore those projects."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not restore those projects.", 0);
	}

	return response.data;
}

/** Permanently delete several projects, with per item outcomes. */
export async function bulkDeleteProjects(
	orgSlug: string,
	projectIds: string[],
) {
	const response = await api
		.orgs({ orgSlug })
		.projects["bulk-delete"].post({ projectIds });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not delete those projects."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not delete those projects.", 0);
	}

	return response.data;
}

/**
 * Add several workspace members to one project.
 *
 * A batch can contain a person who already joined, so the API answers per
 * person instead of failing the whole request.
 */
export async function bulkAddProjectMembers(
	orgSlug: string,
	projectId: string,
	userIds: string[],
	role: ProjectRoleInput,
): Promise<{ results: ProjectBulkItemResult[] }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.members.bulk.post({ userIds, role });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not add those people."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not add those people.", 0);
	}

	return response.data;
}

/**
 * Remove several project members in one request.
 *
 * A batch can contain a person another owner just removed, so the API answers
 * per person instead of failing the whole request.
 */
export async function bulkRemoveProjectMembers(
	orgSlug: string,
	projectId: string,
	userIds: string[],
): Promise<{ results: ProjectBulkItemResult[] }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.members["bulk-remove"].post({ userIds });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not remove those people."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not remove those people.", 0);
	}

	return response.data;
}

/** Change one project member's role. */
export async function updateProjectMemberRole(
	orgSlug: string,
	projectId: string,
	userId: string,
	role: ProjectRoleInput,
): Promise<{ userId: string; role: string }> {
	const response = await api
		.orgs({ orgSlug })
		.projects({ projectId })
		.members({ userId })
		.patch({ role });

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not change that role."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not change that role.", 0);
	}

	return response.data;
}
