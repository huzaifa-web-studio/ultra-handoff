/**
 * Data and mutations for the environments feature.
 *
 * Why one prefix under the project cache: a create, update or import must
 * refresh the rail counts, the variable table and the audit sheet together.
 * Every key shares `environmentsKey`, so one invalidation reaches all of them.
 *
 * Reveal and export are mutations, not queries, because a value must never be
 * cached by react-query or held after the sheet closes.
 *
 * Used by: features/environments/.
 */

import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";

import { ApiRequestError } from "#/lib/api";
import {
	commitImport,
	compareEnvironments,
	copyVariable,
	createEnvironment,
	createPlaceholders,
	createVariable,
	deleteEnvironment,
	deleteVariable,
	exportEnvironment,
	fetchAudit,
	fetchDeletedEnvironments,
	fetchEnvironmentMentionPreview,
	fetchEnvironments,
	fetchMissingKeys,
	fetchVariableHistory,
	fetchVariables,
	previewImport,
	restoreEnvironment,
	restoreVariable,
	revealEnvironment,
	revealVariable,
	updateEnvironment,
	updateVariable,
} from "./api";

/** Prefix shared by every environment query in one project. */
export function environmentsKey(orgSlug: string, projectId: string) {
	return ["organization", orgSlug, "projects", projectId, "environments"];
}

/** Prefix for one environment's variables. */
export function variablesKey(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	search: string,
	deleted: boolean,
) {
	return [
		...environmentsKey(orgSlug, projectId),
		"variables",
		environmentId,
		search,
		deleted ? "deleted" : "live",
	];
}

/** Prefix for one project's audit trail. */
function auditKey(orgSlug: string, projectId: string) {
	return [...environmentsKey(orgSlug, projectId), "audit"];
}

/**
 * A 403 or 404 is an access answer, not a transient failure. Retrying only
 * delays the access card, so those stop after the first response.
 */
function retryEnvironmentQuery(failureCount: number, error: unknown): boolean {
	if (
		error instanceof ApiRequestError &&
		(error.status === 403 || error.status === 404)
	) {
		return false;
	}

	return failureCount < 2;
}

/** The environment rail. */
export function useProjectEnvironments(
	orgSlug: string,
	projectId: string | null,
	enabled = true,
) {
	return useQuery({
		queryKey: environmentsKey(orgSlug, projectId ?? ""),
		queryFn: () => fetchEnvironments(orgSlug, projectId ?? ""),
		enabled: enabled && Boolean(orgSlug) && Boolean(projectId),
		staleTime: 20_000,
		retry: retryEnvironmentQuery,
	});
}

/**
 * The read only card behind a variable chip.
 *
 * The key is part of the query key, so two chips for different keys never share
 * a result. Metadata is short lived because a key can be deleted or restricted
 * while a discussion is open.
 */
export function useEnvironmentMentionPreview(
	orgSlug: string,
	projectId: string | null,
	key: string | null,
) {
	return useQuery({
		queryKey: [
			...environmentsKey(orgSlug, projectId ?? ""),
			"mention",
			key ?? "",
		],
		queryFn: () =>
			fetchEnvironmentMentionPreview(orgSlug, projectId ?? "", key ?? ""),
		enabled: Boolean(orgSlug) && Boolean(projectId) && Boolean(key),
		staleTime: 20_000,
		retry: retryEnvironmentQuery,
	});
}

/**
 * The variable table for the selected environment.
 *
 * Infinite on purpose: the API pages by key, and the table must never show a
 * silent 100 row truncation in a large environment. The caller renders the
 * flattened pages and a Load more control.
 */
export function useEnvironmentVariables(
	orgSlug: string,
	projectId: string,
	environmentId: string | null,
	search: string,
	deleted = false,
) {
	return useInfiniteQuery({
		queryKey: variablesKey(
			orgSlug,
			projectId,
			environmentId ?? "",
			search,
			deleted,
		),
		queryFn: ({ pageParam }) =>
			fetchVariables(orgSlug, projectId, environmentId ?? "", {
				search,
				deleted,
				cursor: pageParam,
			}),
		initialPageParam: null as string | null,
		getNextPageParam: (lastPage) => lastPage.nextCursor,
		enabled: Boolean(orgSlug) && Boolean(projectId) && Boolean(environmentId),
		// A mode switch (live to trash) must not render the previous rows under
		// the new labels for a frame, so there is deliberately no placeholder.
		staleTime: 10_000,
		retry: retryEnvironmentQuery,
	});
}

/** Invalidate the rail, the variables and the audit trail for a project. */
function invalidateProject(
	queryClient: ReturnType<typeof useQueryClient>,
	orgSlug: string,
	projectId: string,
) {
	void queryClient.invalidateQueries({
		queryKey: environmentsKey(orgSlug, projectId),
	});
}

/** Deleted environments for the restore dialog. */
export function useDeletedEnvironments(
	orgSlug: string,
	projectId: string,
	enabled: boolean,
) {
	return useQuery({
		queryKey: [...environmentsKey(orgSlug, projectId), "trash"],
		queryFn: () => fetchDeletedEnvironments(orgSlug, projectId),
		enabled,
		staleTime: 10_000,
		retry: retryEnvironmentQuery,
	});
}

/** Create an environment. */
export function useCreateEnvironment(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: { name: string; description?: string | null }) =>
			createEnvironment(orgSlug, projectId, input),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Rename an environment or change its access level. */
export function useUpdateEnvironment(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: {
			environmentId: string;
			name?: string;
			description?: string | null;
			minRevealRole?: "client" | "member" | "admin" | "owner";
			isProtected?: boolean;
			confirmName?: string;
		}) => {
			const { environmentId, ...patch } = input;

			return updateEnvironment(orgSlug, projectId, environmentId, patch);
		},
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Soft delete an environment. */
export function useDeleteEnvironment(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: { environmentId: string; confirmName: string }) =>
			deleteEnvironment(
				orgSlug,
				projectId,
				input.environmentId,
				input.confirmName,
			),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Restore a deleted environment. */
export function useRestoreEnvironment(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (environmentId: string) =>
			restoreEnvironment(orgSlug, projectId, environmentId),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Create a variable. */
export function useCreateVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: {
			key: string;
			value: string;
			note?: string | null;
			restricted?: boolean;
			targetEnvironmentIds?: string[];
		}) => createVariable(orgSlug, projectId, environmentId, input),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Update a variable. */
export function useUpdateVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: {
			variableId: string;
			key?: string;
			value?: string;
			note?: string | null;
			restricted?: boolean;
			version: number;
		}) => {
			const { variableId, ...patch } = input;

			return updateVariable(
				orgSlug,
				projectId,
				environmentId,
				variableId,
				patch,
			);
		},
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Copy one value from another environment into a target environment. */
export function useCopyVariable(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: {
			targetEnvironmentId: string;
			sourceEnvironmentId: string;
			sourceVariableId: string;
		}) => {
			const { targetEnvironmentId, ...source } = input;

			return copyVariable(orgSlug, projectId, targetEnvironmentId, source);
		},
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Delete a variable. */
export function useDeleteVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (variableId: string) =>
			deleteVariable(orgSlug, projectId, environmentId, variableId),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Restore a deleted variable. */
export function useRestoreVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (variableId: string) =>
			restoreVariable(orgSlug, projectId, environmentId, variableId),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Decrypt one value for a deliberate reveal. */
export function useRevealVariable(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	return useMutation({
		mutationFn: (variableId: string) =>
			revealVariable(orgSlug, projectId, environmentId, variableId),
	});
}

/** Every value the viewer may see, for copy-all. */
export function useRevealEnvironment(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	return useMutation({
		mutationFn: () => revealEnvironment(orgSlug, projectId, environmentId),
	});
}

/** Generate an export on the server. */
export function useExportEnvironment(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	return useMutation({
		mutationFn: (format: "dotenv" | "json" | "shell") =>
			exportEnvironment(orgSlug, projectId, environmentId, format),
	});
}

/** Parse and diff a paste. */
export function usePreviewImport(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	return useMutation({
		mutationFn: (input: { text: string; mode: "merge" | "replace_all" }) =>
			previewImport(orgSlug, projectId, environmentId, input),
	});
}

/** Apply a reviewed paste. */
export function useCommitImport(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (input: {
			text: string;
			mode: "merge" | "replace_all";
			expectedVersion: number;
			confirmName?: string;
		}) => commitImport(orgSlug, projectId, environmentId, input),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** Metadata only history for one variable. */
export function useVariableHistory(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	variableId: string | null,
) {
	return useQuery({
		queryKey: [
			...environmentsKey(orgSlug, projectId),
			"history",
			environmentId,
			variableId ?? "",
		],
		queryFn: () =>
			fetchVariableHistory(orgSlug, projectId, environmentId, variableId ?? ""),
		enabled: Boolean(variableId),
		staleTime: 10_000,
		retry: false,
	});
}

/** The audit trail, paged newest first. */
export function useEnvironmentAudit(
	orgSlug: string,
	projectId: string,
	enabled: boolean,
	environmentId?: string | null,
) {
	return useInfiniteQuery({
		queryKey: [...auditKey(orgSlug, projectId), environmentId ?? "all"],
		queryFn: ({ pageParam }) =>
			fetchAudit(orgSlug, projectId, {
				cursor: pageParam,
				environmentId: environmentId ?? undefined,
				limit: 25,
			}),
		initialPageParam: null as string | null,
		getNextPageParam: (lastPage) => lastPage.nextCursor,
		enabled,
		staleTime: 15_000,
		retry: retryEnvironmentQuery,
	});
}

/** Keys that exist in another environment but not in the selected one. */
export function useMissingKeys(
	orgSlug: string,
	projectId: string,
	environmentId: string,
	enabled: boolean,
) {
	return useQuery({
		queryKey: [
			...environmentsKey(orgSlug, projectId),
			"missing",
			environmentId,
		],
		queryFn: () => fetchMissingKeys(orgSlug, projectId, environmentId),
		enabled: enabled && Boolean(environmentId),
		staleTime: 5_000,
		retry: false,
	});
}

/** Create "Not set" placeholders for a list of keys. */
export function useCreatePlaceholders(
	orgSlug: string,
	projectId: string,
	environmentId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (keys: string[]) =>
			createPlaceholders(orgSlug, projectId, environmentId, { keys }),
		onSuccess: () => invalidateProject(queryClient, orgSlug, projectId),
	});
}

/** The metadata only key matrix across readable environments. */
export function useCompareEnvironments(
	orgSlug: string,
	projectId: string,
	enabled: boolean,
) {
	return useQuery({
		queryKey: [...environmentsKey(orgSlug, projectId), "compare"],
		queryFn: () => compareEnvironments(orgSlug, projectId),
		enabled,
		staleTime: 10_000,
		retry: retryEnvironmentQuery,
	});
}
