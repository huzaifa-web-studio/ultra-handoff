/**
 * Overview routes.
 *
 * Why a route file of its own: the dashboard is workspace scoped and the
 * project overview is project scoped, but both are read-only composition
 * endpoints. Keeping them together means neither the project nor the milestone
 * route file grows a summary surface it does not own.
 *
 * The routes only parse input and translate failures. Every rule lives in
 * `services/overview/`, and the tenant macro proves membership before a handler
 * runs.
 *
 * Used by: `src/index.ts`.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../lib/auth-error";
import { tenantPlugin } from "../middleware/tenant";
import { getProjectOverview, getWorkspaceOverview } from "../services/overview";

export const overviewRoutes = new Elysia({ name: "overview" })
	.use(tenantPlugin)
	/** The personal dashboard: projects, my work and attention counts. */
	.get(
		"/orgs/:orgSlug/overview",
		async ({ tenant, status }) => {
			try {
				return await getWorkspaceOverview(tenant);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load your overview."),
				});
			}
		},
		{
			tenant: true,
			params: t.Object({
				orgSlug: t.String({ minLength: 1, maxLength: 255 }),
			}),
		},
	)
	/**
	 * The project Overview tab extras.
	 *
	 * Registered before the project detail route is irrelevant because the path
	 * has one more segment, but the name makes the intent explicit: this is a
	 * read of the project, not a sub-resource with its own lifecycle.
	 */
	.get(
		"/orgs/:orgSlug/projects/:projectId/overview",
		async ({ tenant, status, params }) => {
			try {
				return await getProjectOverview(tenant, params.projectId);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(
						error,
						"Could not load the project overview.",
					),
				});
			}
		},
		{
			tenant: true,
			params: t.Object({
				orgSlug: t.String({ minLength: 1, maxLength: 255 }),
				projectId: t.String({ minLength: 1, maxLength: 64 }),
			}),
		},
	);
