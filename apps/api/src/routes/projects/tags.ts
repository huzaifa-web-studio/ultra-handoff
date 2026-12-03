/**
 * Project milestone tag routes.
 *
 * Why a separate plugin: tags are project scoped metadata with their own small
 * CRUD surface. Keeping them out of `routes/projects/index.ts` means that file
 * stays about the project lifecycle and membership.
 *
 * Used by: `routes/projects/index.ts`.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../../lib/auth-error";
import { tenantPlugin } from "../../middleware/tenant";
import {
	createProjectTag,
	deleteProjectTag,
	listProjectTags,
	updateProjectTag,
} from "../../services/milestone";
import { publishMilestoneTagsChanged } from "../milestones/events";
import { projectParams } from "./schemas";

const tagParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
	tagId: t.String({ minLength: 1, maxLength: 64 }),
});

export const projectTagRoutes = new Elysia({ name: "project-tags" })
	.use(tenantPlugin)
	/** The project tag catalog. Any member may read it. */
	.get(
		"/orgs/:orgSlug/projects/:projectId/tags",
		async ({ tenant, status, params }) => {
			try {
				return await listProjectTags(tenant, params.projectId);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the tags."),
				});
			}
		},
		{ tenant: true, params: projectParams },
	)
	/** Create a tag. Writers only. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/tags",
		async ({ tenant, status, params, body }) => {
			try {
				const tag = await createProjectTag(tenant, params.projectId, body);
				publishMilestoneTagsChanged(params.projectId);

				return { tag };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not create the tag."),
				});
			}
		},
		{
			tenant: true,
			params: projectParams,
			body: t.Object({
				name: t.String({ minLength: 1, maxLength: 40 }),
				// Null resets the colour to the project default.
				color: t.Optional(t.Union([t.String({ maxLength: 7 }), t.Null()])),
			}),
		},
	)
	/** Rename or recolour a tag. Writers only. */
	.patch(
		"/orgs/:orgSlug/projects/:projectId/tags/:tagId",
		async ({ tenant, status, params, body }) => {
			try {
				const tag = await updateProjectTag(
					tenant,
					params.projectId,
					params.tagId,
					body,
				);
				publishMilestoneTagsChanged(params.projectId);

				return { tag };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not save the tag."),
				});
			}
		},
		{
			tenant: true,
			params: tagParams,
			body: t.Object({
				name: t.Optional(t.String({ minLength: 1, maxLength: 40 })),
				// Null resets the colour to the project default.
				color: t.Optional(t.Union([t.String({ maxLength: 7 }), t.Null()])),
			}),
		},
	)
	/** Delete a tag. Its milestone assignments cascade. Writers only. */
	.delete(
		"/orgs/:orgSlug/projects/:projectId/tags/:tagId",
		async ({ tenant, status, params }) => {
			try {
				const result = await deleteProjectTag(
					tenant,
					params.projectId,
					params.tagId,
				);
				publishMilestoneTagsChanged(params.projectId);

				return result;
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not delete the tag."),
				});
			}
		},
		{ tenant: true, params: tagParams },
	);
