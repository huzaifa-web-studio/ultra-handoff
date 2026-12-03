/**
 * Bulk import routes.
 *
 * Why the preview and the commit are separate calls: a paste can overwrite an
 * entire environment, so the person has to see the diff before anything is
 * written. The commit still re-parses and re-checks the text, so a stale or
 * tampered preview cannot become a write.
 *
 * Used by: routes/environments/index.ts.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../../lib/auth-error";
import { consumeRateLimit } from "../../lib/rate-limit";
import { tenantPlugin } from "../../middleware/tenant";
import {
	commitEnvironmentImport,
	ENV_MAX_IMPORT_BYTES,
	previewEnvironmentImport,
} from "../../services/environment";
import { environmentParams, markNoStore, readRequestContext } from "./shared";

/** A preview may be requested more often than a commit. */
const PREVIEW_LIMIT = 60;
const COMMIT_LIMIT = 20;

export const environmentImportRoutes = new Elysia({
	name: "environment-import",
})
	.use(tenantPlugin)
	/** Parse and diff a paste without writing anything. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/import/preview",
		async ({ tenant, status, params, body, set }) => {
			markNoStore(set);

			const allowed = await consumeRateLimit(
				`env:import-preview:${tenant.organizationId}:${tenant.userId}`,
				PREVIEW_LIMIT,
				60,
			);

			if (!allowed) {
				return status(429, {
					message: "Too many import previews. Wait a moment and try again.",
				});
			}

			try {
				return await previewEnvironmentImport(
					tenant,
					params.projectId,
					params.environmentId,
					body.text,
					body.mode,
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not review the paste."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			body: t.Object({
				text: t.String({ maxLength: ENV_MAX_IMPORT_BYTES }),
				mode: t.UnionEnum(["merge", "replace_all"]),
			}),
		},
	)
	/** Apply a reviewed paste. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/import",
		async ({ tenant, status, params, body, request, set }) => {
			markNoStore(set);

			const allowed = await consumeRateLimit(
				`env:import:${tenant.organizationId}:${tenant.userId}`,
				COMMIT_LIMIT,
				60,
			);

			if (!allowed) {
				return status(429, {
					message: "Too many imports. Wait a moment and try again.",
				});
			}

			try {
				return await commitEnvironmentImport(
					tenant,
					params.projectId,
					params.environmentId,
					body,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not import the variables."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			body: t.Object({
				text: t.String({ maxLength: ENV_MAX_IMPORT_BYTES }),
				mode: t.UnionEnum(["merge", "replace_all"]),
				expectedVersion: t.Integer({ minimum: 1 }),
				confirmName: t.Optional(t.String({ maxLength: 60 })),
			}),
		},
	);
