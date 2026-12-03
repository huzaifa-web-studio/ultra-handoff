/**
 * Project tag mutation hooks.
 *
 * Why invalidate both the catalog and the milestone prefix: a tag rename or
 * colour change updates the chip on every milestone card, and a deletion
 * removes it from every card. The tag catalog is cached separately because it
 * is read by the filter and the picker, so both keys are refreshed together.
 *
 * Used by: the tag picker, the tag manager and the toolbar.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	createProjectTag,
	deleteProjectTag,
	type MilestoneTag,
	updateProjectTag,
} from "../tags-api";
import { milestonesKey, projectTagsKey } from "./keys";

function useInvalidateTags(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();

	return () =>
		Promise.all([
			queryClient.invalidateQueries({
				queryKey: projectTagsKey(orgSlug, projectId),
			}),
			queryClient.invalidateQueries({
				queryKey: milestonesKey(orgSlug, projectId),
			}),
		]);
}

export function useCreateProjectTag(orgSlug: string, projectId: string) {
	const queryClient = useQueryClient();
	const invalidate = useInvalidateTags(orgSlug, projectId);

	return useMutation({
		mutationFn: (input: { name: string; color?: string }) =>
			createProjectTag(orgSlug, projectId, input),
		onSuccess: (tag) => {
			// Put the new tag into the catalog immediately so the picker can
			// select it before the invalidation finishes.
			queryClient.setQueryData<{
				projectId: string;
				tags: MilestoneTag[];
			}>(projectTagsKey(orgSlug, projectId), (current) =>
				current && !current.tags.some((item) => item.id === tag.id)
					? { ...current, tags: [...current.tags, tag] }
					: current,
			);
			void invalidate();
		},
	});
}

export function useUpdateProjectTag(orgSlug: string, projectId: string) {
	const invalidate = useInvalidateTags(orgSlug, projectId);

	return useMutation({
		mutationFn: (input: { tagId: string; name?: string; color?: string }) =>
			updateProjectTag(orgSlug, projectId, input.tagId, {
				name: input.name,
				color: input.color,
			}),
		onSuccess: () => {
			void invalidate();
		},
	});
}

export function useDeleteProjectTag(orgSlug: string, projectId: string) {
	const invalidate = useInvalidateTags(orgSlug, projectId);

	return useMutation({
		mutationFn: (tagId: string) => deleteProjectTag(orgSlug, projectId, tagId),
		onSuccess: () => {
			void invalidate();
		},
	});
}
