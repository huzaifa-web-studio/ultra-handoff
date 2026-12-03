/**
 * Milestone mutation hooks.
 *
 * Why this file: create, update, status, assignees, delete, lock and checklist
 * ticks all share the save indicator, the toast and the cache patch. Keeping
 * them together makes that contract visible.
 *
 * Used by: every milestone component that writes.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	invalidateProjectOverview,
	invalidateWorkspaceOverview,
} from "#/features/overview/keys";
import {
	createMilestone,
	deleteMilestone,
	lockMilestone,
	type MilestonePatch,
	setMilestoneAssignees,
	toggleMilestoneChecklist,
	unlockMilestone,
	updateMilestone,
} from "../api";
import {
	type MilestoneBoardData,
	type MilestonePages,
	moveMilestoneInBoard,
	setMilestoneStatusInPages,
} from "../cache";
import type { MilestoneStatus } from "../schema";
import { milestoneDetailKey, milestonesKey } from "./keys";
import {
	syncMilestone,
	useInvalidateMilestoneList,
	useInvalidateMilestones,
} from "./sync";

export function useCreateMilestone(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();
	const invalidate = useInvalidateMilestones(orgSlug, projectId);

	return useMutation({
		mutationFn: (input: { title: string } & MilestonePatch) =>
			createMilestone(orgSlug, projectId, input),
		onSuccess: (data) => {
			syncMilestone(
				queryClient,
				orgSlug,
				projectId,
				data.milestone,
				data.viewer,
			);
			void invalidate();
		},
	});
}

/**
 * Save any subset of fields.
 *
 * A status change invalidates the list because the filter chips and the row's
 * membership of the current filter both depend on it. Every other field is
 * patched in place, which is what makes autosave quiet.
 */
export function useUpdateMilestone(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();
	const invalidateList = useInvalidateMilestoneList(orgSlug, projectId);

	return useMutation({
		mutationFn: ({
			milestoneId,
			patch,
		}: {
			milestoneId: string;
			patch: MilestonePatch;
		}) => updateMilestone(orgSlug, projectId, milestoneId, patch),
		onSuccess: (data, variables) => {
			syncMilestone(
				queryClient,
				orgSlug,
				projectId,
				data.milestone,
				data.viewer,
			);

			/*
			 * Status and the three filterable metadata fields can move a row
			 * out of the current filter, so the list and board refetch. A
			 * title or date edit is patched in place and stays quiet.
			 */
			if (
				variables.patch.status !== undefined ||
				variables.patch.phaseNumber !== undefined ||
				variables.patch.version !== undefined ||
				variables.patch.tagIds !== undefined
			) {
				void invalidateList();
			}
		},
	});
}

/**
 * Change one milestone's status.
 *
 * Why optimistic on both surfaces: the list badge and a board drag are both
 * direct manipulation, so waiting for the round trip would make the action look
 * ignored. The list row and the board card are patched at once and restored if
 * the request fails.
 *
 * The board is not invalidated after a successful move. The card already sits
 * in its column with the counts adjusted, and refetching the whole board would
 * flicker every column after every drag. The list is invalidated because a
 * status change moves the row between filters and changes the chip counts.
 */
export function useSetMilestoneStatus(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();
	const listQuery = {
		queryKey: [...milestonesKey(orgSlug, projectId), "list"],
	};
	const boardQuery = {
		queryKey: [...milestonesKey(orgSlug, projectId), "board"],
	};

	return useMutation({
		mutationFn: ({
			milestoneId,
			status,
		}: {
			milestoneId: string;
			status: MilestoneStatus;
		}) => updateMilestone(orgSlug, projectId, milestoneId, { status }),
		onMutate: async ({ milestoneId, status }) => {
			await Promise.all([
				queryClient.cancelQueries(listQuery),
				queryClient.cancelQueries(boardQuery),
			]);

			const previousList =
				queryClient.getQueriesData<MilestonePages>(listQuery);
			const previousBoard =
				queryClient.getQueriesData<MilestoneBoardData>(boardQuery);

			queryClient.setQueriesData<MilestonePages>(listQuery, (data) =>
				data ? setMilestoneStatusInPages(data, milestoneId, status) : data,
			);

			queryClient.setQueriesData<MilestoneBoardData>(boardQuery, (data) => {
				if (!data) return data;

				const summary = data.columns
					.flatMap((column) => column.items)
					.find((item) => item.id === milestoneId);

				return summary ? moveMilestoneInBoard(data, summary, status) : data;
			});

			return { previousList, previousBoard };
		},
		onError: (error, _variables, context) => {
			for (const [key, data] of context?.previousList ?? []) {
				queryClient.setQueryData(key, data);
			}

			for (const [key, data] of context?.previousBoard ?? []) {
				queryClient.setQueryData(key, data);
			}

			toast.error(
				error instanceof Error ? error.message : "Could not change the status.",
			);
		},
		onSuccess: (data) => {
			syncMilestone(
				queryClient,
				orgSlug,
				projectId,
				data.milestone,
				data.viewer,
			);
			void queryClient.invalidateQueries(listQuery);
			void invalidateProjectOverview(queryClient, orgSlug, projectId);
			void invalidateWorkspaceOverview(queryClient, orgSlug);
		},
	});
}

/** Replace the assignee set. Assignees do not affect the counts. */
export function useSetMilestoneAssignees(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: ({
			milestoneId,
			userIds,
		}: {
			milestoneId: string;
			userIds: string[];
		}) => setMilestoneAssignees(orgSlug, projectId, milestoneId, userIds),
		onSuccess: (data) => {
			syncMilestone(
				queryClient,
				orgSlug,
				projectId,
				data.milestone,
				data.viewer,
			);
		},
	});
}

/** Permanently delete a milestone. The row and the counts both change. */
export function useDeleteMilestone(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();
	const invalidate = useInvalidateMilestones(orgSlug, projectId);

	return useMutation({
		mutationFn: (milestoneId: string) =>
			deleteMilestone(orgSlug, projectId, milestoneId),
		onSuccess: (_data, milestoneId) => {
			queryClient.removeQueries({
				queryKey: milestoneDetailKey(orgSlug, projectId, milestoneId),
			});
			void invalidate();
		},
	});
}

/**
 * Lock or unlock a milestone.
 *
 * The lock changes only the row and the detail, never the filter or the counts,
 * so the list rows are patched rather than refetched.
 */
export function useSetMilestoneLock(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: ({
			milestoneId,
			locked,
			reason,
		}: {
			milestoneId: string;
			locked: boolean;
			reason?: string | null;
		}) =>
			locked
				? lockMilestone(orgSlug, projectId, milestoneId, reason)
				: unlockMilestone(orgSlug, projectId, milestoneId, reason),
		onSuccess: (data) => {
			syncMilestone(
				queryClient,
				orgSlug,
				projectId,
				data.milestone,
				data.viewer,
			);
		},
		onError: (error) => {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not change the milestone lock.",
			);
		},
	});
}

/**
 * Tick one scope checklist item.
 *
 * Used only while the milestone is locked, where the scope is rendered read
 * only. The response is the whole detail, so the cache replaces the body
 * instead of guessing which node changed.
 */
export function useToggleMilestoneChecklist(
	orgSlug: string,
	projectId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: ({
			milestoneId,
			itemId,
			checked,
		}: {
			milestoneId: string;
			itemId: string;
			checked: boolean;
		}) =>
			toggleMilestoneChecklist(
				orgSlug,
				projectId,
				milestoneId,
				itemId,
				checked,
			),
		onSuccess: (data) => {
			syncMilestone(
				queryClient,
				orgSlug,
				projectId,
				data.milestone,
				data.viewer,
			);
		},
		onError: (error) => {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not update the checklist.",
			);
		},
	});
}

/** One scope section body, fetched only when a reader opens it. */
