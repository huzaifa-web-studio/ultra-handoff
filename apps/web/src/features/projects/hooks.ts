/**
 * Data and mutations for the projects feature.
 *
 * Why react-query: the table, the edit dialog and the members dialog all read
 * project data, and a mutation must refresh each of them. Every key shares the
 * `["organization", orgSlug, "projects"]` prefix, so one invalidation covers
 * the list, the filters and the open detail.
 *
 * Used by: routes/_app/$orgSlug.projects.index.tsx, the sidebar and the
 * project page, plus the project dialogs.
 */

import {
	keepPreviousData,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { messagesKey } from "#/features/messages/keys";
import { invalidateWorkspaceOverview } from "#/features/overview/keys";
import { ApiRequestError } from "#/lib/api";
import { SIDEBAR_PROJECTS_PAGE_SIZE } from "#/lib/limits";
import {
	projectAccessCacheKey,
	projectBySlugCacheKey,
	projectDetailCacheKey,
	projectsCachePrefix,
} from "#/lib/project-cache";
import {
	archiveProject,
	bulkAddProjectMembers,
	bulkArchiveProjects,
	bulkDeleteProjects,
	bulkRemoveProjectMembers,
	bulkUnarchiveProjects,
	createProject,
	deleteProject,
	fetchProject,
	fetchProjectAccess,
	fetchProjectBySlug,
	fetchProjects,
	fetchSidebarProjects,
	type ProjectListFilters,
	type ProjectRoleInput,
	type ProjectRow,
	setProjectArchiveVisibility,
	setProjectPinned,
	unarchiveProject,
	updateProject,
	updateProjectMemberRole,
} from "./api";

/** Prefix shared by every project query in one workspace. */
export function projectsKey(orgSlug: string) {
	return projectsCachePrefix(orgSlug);
}

/**
 * A 403 or 404 is a permission or existence answer, not a transient failure.
 * Retrying only delays the access card, so both the list and the detail stop
 * after the first such answer.
 */
function retryProjectQuery(failureCount: number, error: unknown): boolean {
	if (
		error instanceof ApiRequestError &&
		(error.status === 403 || error.status === 404)
	) {
		return false;
	}

	return failureCount < 2;
}

/** One page of the projects table. */
export function useProjects(orgSlug: string, filters: ProjectListFilters) {
	return useQuery({
		queryKey: [...projectsKey(orgSlug), "list", filters],
		queryFn: () => fetchProjects(orgSlug, filters),
		// Paging and filtering keep the previous rows on screen instead of
		// flashing an empty table while the next page is in flight.
		placeholderData: keepPreviousData,
		staleTime: 15_000,
		retry: retryProjectQuery,
	});
}

/** Project, members and viewer capabilities for the open dialogs. */
export function useProjectDetail(
	orgSlug: string,
	projectId: string | null,
	enabled = true,
) {
	return useQuery({
		queryKey: projectDetailCacheKey(orgSlug, projectId ?? ""),
		queryFn: () => fetchProject(orgSlug, projectId ?? ""),
		enabled: enabled && Boolean(projectId),
		staleTime: 10_000,
		retry: retryProjectQuery,
	});
}

/**
 * The project page payload, looked up by the slug that appears in the URL.
 *
 * Kept separate from `useProjectDetail` because the dialogs address projects by
 * their immutable id, and the page addresses them by the readable slug. Both
 * share the same cache prefix, so a mutation invalidates both.
 */
export function useProjectDetailBySlug(orgSlug: string, projectSlug: string) {
	return useQuery({
		queryKey: projectBySlugCacheKey(orgSlug, projectSlug),
		queryFn: () => fetchProjectBySlug(orgSlug, projectSlug),
		enabled: Boolean(orgSlug) && Boolean(projectSlug),
		staleTime: 10_000,
		retry: retryProjectQuery,
	});
}

/**
 * The light project preview a mention hover card renders.
 *
 * Why the access key: a chip click checks access through the same read, so
 * hovering after a click (or the reverse) reuses one cache entry. A 403 or 404
 * is the card's "cannot open" state, not a transient failure, so it is not
 * retried. The card mounts only while it is open, so a chip nobody hovers costs
 * no request.
 */
export function useProjectPreview(
	orgSlug: string,
	projectId: string | null,
	enabled = true,
) {
	return useQuery({
		queryKey: projectAccessCacheKey(orgSlug, projectId ?? ""),
		queryFn: () => fetchProjectAccess(orgSlug, projectId ?? ""),
		enabled: enabled && Boolean(orgSlug) && Boolean(projectId),
		staleTime: 30_000,
		retry: retryProjectQuery,
	});
}

/** Invalidate every project query in one workspace. */
function useInvalidateProjects(orgSlug: string) {
	const queryClient = useQueryClient();

	return () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: projectsKey(orgSlug) }),
			// The dashboard shows project progress, so a create, edit, archive
			// or pin has to refresh it as well as the list.
			invalidateWorkspaceOverview(queryClient, orgSlug),
		]);
}

/**
 * Patch one project row inside every cached shape.
 *
 * A cached project appears as a row in the table list, a page inside the
 * sidebar infinite list, a pinned row, the detail payload and the lightweight
 * access answer. The appearance is the same in all of them, so one deep patch
 * keeps every surface in step without refetching any of them.
 *
 * A mention chip in an already cached timeline is patched too. Its stored
 * snapshot would otherwise keep the previous icon until the page is fetched
 * again, which is the staleness this feature was meant to remove.
 *
 * Only objects that carry an identity field for the matching id are changed, so
 * member rows, counts and unrelated objects pass through untouched.
 */
function patchProjectCaches(
	queryClient: ReturnType<typeof useQueryClient>,
	orgSlug: string,
	project: ProjectRow,
) {
	const appearance = {
		logo: project.logo,
		avatarKind: project.avatarKind,
		avatarIcon: project.avatarIcon,
		avatarEmoji: project.avatarEmoji,
		avatarColor: project.avatarColor,
	};

	/** Apply the appearance to one mention node that points at this project. */
	function patchMention(next: Record<string, unknown>) {
		if (project.avatarIcon) next.avatarIcon = project.avatarIcon;
		else delete next.avatarIcon;

		if (project.avatarEmoji) next.avatarEmoji = project.avatarEmoji;
		else delete next.avatarEmoji;

		if (project.avatarColor) next.avatarColor = project.avatarColor;
		else delete next.avatarColor;

		if (project.logo) next.image = project.logo;
		else delete next.image;

		next.avatarKind = project.avatarKind;
	}

	function patch(value: unknown): unknown {
		if (Array.isArray(value)) {
			let changed = false;
			const next = value.map((item) => {
				const patched = patch(item);
				if (patched !== item) changed = true;
				return patched;
			});

			return changed ? next : value;
		}

		if (!value || typeof value !== "object") return value;

		const record = value as Record<string, unknown>;
		let changed = false;
		const next: Record<string, unknown> = { ...record };

		if (
			record.id === project.id &&
			("avatarKind" in record || "logo" in record)
		) {
			Object.assign(next, appearance);
			changed = true;
		}

		const mentionsProject =
			record.type === "mention" &&
			(record.projectId === project.id ||
				record.key === `project:${project.id}`);

		if (mentionsProject) {
			patchMention(next);
			changed = true;
		}

		for (const [key, child] of Object.entries(record)) {
			const patched = patch(child);

			if (patched !== child) {
				next[key] = patched;
				changed = true;
			}
		}

		return changed ? next : value;
	}

	// Every org scoped cache can hold a project row or a mention chip, so patch
	// them all. Unchanged branches keep their reference, so untouched queries
	// do not re-render.
	for (const query of queryClient.getQueryCache().getAll()) {
		if (query.queryKey[0] !== "organization" || query.queryKey[1] !== orgSlug) {
			continue;
		}

		queryClient.setQueryData(query.queryKey, patch);
	}
}

/**
 * Refresh the project and its message room after a lifecycle change.
 *
 * Why both prefixes: archive and restore decide whether the project room is
 * read only. The room header is cached under the messages prefix while the
 * project lives under projects, so invalidating only the project leaves the
 * room looking archived until a reload.
 */
function useInvalidateProjectLifecycle(orgSlug: string) {
	const queryClient = useQueryClient();

	return () =>
		Promise.all([
			queryClient.invalidateQueries({ queryKey: projectsKey(orgSlug) }),
			queryClient.invalidateQueries({ queryKey: messagesKey(orgSlug) }),
			// Archiving changes which projects the dashboard counts and lists.
			invalidateWorkspaceOverview(queryClient, orgSlug),
		]);
}

/**
 * The caller's pinned projects for the sidebar.
 *
 * The sidebar is visible on every screen, so this avoids refetching on every
 * navigation. A pin or a project change invalidates the shared prefix.
 */
export function useSidebarProjects(orgSlug: string) {
	return useQuery({
		queryKey: [...projectsKey(orgSlug), "sidebar"],
		queryFn: () => fetchSidebarProjects(orgSlug),
		enabled: Boolean(orgSlug),
		staleTime: 60_000,
		retry: retryProjectQuery,
	});
}

/**
 * The paginated all-projects list for the sidebar.
 *
 * Why infinite: the sidebar can hold any number of projects, and loading them
 * all at once would make the payload and the first paint needlessly heavy. Each
 * page is small and the list asks for the next one as the user scrolls.
 *
 * Active projects only. Archived work stays on the projects page, where the
 * status filter and restore action live.
 */
export function useSidebarAllProjects(orgSlug: string) {
	return useInfiniteQuery({
		queryKey: [...projectsKey(orgSlug), "sidebar-all"],
		queryFn: ({ pageParam }) =>
			fetchProjects(orgSlug, {
				search: "",
				status: "active",
				// Alphabetical so the list is predictable while browsing.
				sort: "name",
				direction: "asc",
				page: pageParam,
				pageSize: SIDEBAR_PROJECTS_PAGE_SIZE,
			}),
		initialPageParam: 1,
		getNextPageParam: (lastPage) =>
			lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
		enabled: Boolean(orgSlug),
		staleTime: 60_000,
		retry: retryProjectQuery,
	});
}

/** Pin or unpin a project. Idempotent, so a double click is harmless. */
export function useSetProjectPinned(orgSlug: string) {
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: ({
			projectId,
			pinned,
		}: {
			projectId: string;
			pinned: boolean;
		}) => setProjectPinned(orgSlug, projectId, pinned),
		onSuccess: invalidate,
	});
}

export function useCreateProject(orgSlug: string) {
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: (input: {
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
		}) => createProject(orgSlug, input),
		onSuccess: invalidate,
	});
}

export function useUpdateProject(orgSlug: string) {
	const queryClient = useQueryClient();
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: ({
			projectId,
			...input
		}: {
			projectId: string;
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
		}) => updateProject(orgSlug, projectId, input),
		onSuccess: (data, variables) => {
			/*
			 * An appearance-only write is frequent (every swatch or icon). The
			 * response already carries the updated project, so writing it into
			 * every cached row avoids three full refetches per change. A rename
			 * or description change still invalidates, because it can move
			 * ordering, counts and the URL.
			 */
			const appearanceOnly =
				variables.name === undefined &&
				variables.slug === undefined &&
				variables.description === undefined &&
				variables.repositoryUrl === undefined &&
				variables.developmentUrl === undefined &&
				variables.stagingUrl === undefined &&
				variables.productionUrl === undefined;

			if (appearanceOnly) {
				patchProjectCaches(queryClient, orgSlug, data.project);
				return;
			}

			void invalidate();
		},
	});
}

export function useArchiveProject(orgSlug: string) {
	const invalidate = useInvalidateProjectLifecycle(orgSlug);

	return useMutation({
		mutationFn: (projectId: string) => archiveProject(orgSlug, projectId),
		onSuccess: invalidate,
	});
}

export function useUnarchiveProject(orgSlug: string) {
	const invalidate = useInvalidateProjectLifecycle(orgSlug);

	return useMutation({
		mutationFn: (projectId: string) => unarchiveProject(orgSlug, projectId),
		onSuccess: invalidate,
	});
}

/**
 * Toggle whether clients keep seeing this project while it is archived.
 *
 * Allowed while archived, so the setting stays reachable without a restore.
 */
export function useSetProjectArchiveVisibility(orgSlug: string) {
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: ({
			projectId,
			visibleToClient,
		}: {
			projectId: string;
			visibleToClient: boolean;
		}) => setProjectArchiveVisibility(orgSlug, projectId, visibleToClient),
		onSuccess: invalidate,
	});
}

export function useDeleteProject(orgSlug: string) {
	const invalidate = useInvalidateProjectLifecycle(orgSlug);

	return useMutation({
		mutationFn: (projectId: string) => deleteProject(orgSlug, projectId),
		onSuccess: invalidate,
	});
}

export function useBulkArchiveProjects(orgSlug: string) {
	const invalidate = useInvalidateProjectLifecycle(orgSlug);

	return useMutation({
		mutationFn: (projectIds: string[]) =>
			bulkArchiveProjects(orgSlug, projectIds),
		onSuccess: invalidate,
	});
}

export function useBulkUnarchiveProjects(orgSlug: string) {
	const invalidate = useInvalidateProjectLifecycle(orgSlug);

	return useMutation({
		mutationFn: (projectIds: string[]) =>
			bulkUnarchiveProjects(orgSlug, projectIds),
		onSuccess: invalidate,
	});
}

export function useBulkDeleteProjects(orgSlug: string) {
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: (projectIds: string[]) =>
			bulkDeleteProjects(orgSlug, projectIds),
		onSuccess: invalidate,
	});
}

export function useBulkAddProjectMembers(orgSlug: string, projectId: string) {
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: ({
			userIds,
			role,
		}: {
			userIds: string[];
			role: ProjectRoleInput;
		}) => bulkAddProjectMembers(orgSlug, projectId, userIds, role),
		onSuccess: invalidate,
	});
}

export function useUpdateProjectMemberRole(orgSlug: string, projectId: string) {
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: ({
			userId,
			role,
		}: {
			userId: string;
			role: ProjectRoleInput;
		}) => updateProjectMemberRole(orgSlug, projectId, userId, role),
		onSuccess: invalidate,
	});
}

export function useBulkRemoveProjectMembers(
	orgSlug: string,
	projectId: string,
) {
	const invalidate = useInvalidateProjects(orgSlug);

	return useMutation({
		mutationFn: (userIds: string[]) =>
			bulkRemoveProjectMembers(orgSlug, projectId, userIds),
		onSuccess: invalidate,
	});
}
