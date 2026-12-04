/**
 * Environment routes.
 *
 * Why a folder: the lifecycle, the variable table, the import flow and the audit
 * trail are four surfaces that would make one file unreadable. Each has its own
 * plugin, and this file is the one place they are mounted.
 *
 * Every response is no-store. A list does not contain values, but it does
 * contain key names and access metadata, which is still not something a shared
 * browser cache should keep.
 *
 * Used by: src/index.ts.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../../lib/auth-error";
import { consumeRateLimit } from "../../lib/rate-limit";
import { tenantPlugin } from "../../middleware/tenant";
import {
	compareEnvironments,
	createEnvironment,
	deleteEnvironment,
	exportEnvironment,
	getEnvironment,
	listDeletedEnvironments,
	listEnvironmentAudit,
	listEnvironments,
	resolveEnvironmentMention,
	restoreEnvironment,
	revealEnvironment,
	updateEnvironment,
} from "../../services/environment";
import { environmentImportRoutes } from "./import";
import {
	environmentParams,
	markNoStore,
	parseLimit,
	projectParams,
	readRequestContext,
} from "./shared";
import { environmentVariableRoutes } from "./variables";

/** Bulk reveal and export are the two highest value targets, so both are capped. */
const BULK_REVEAL_LIMIT = 20;
const EXPORT_LIMIT = 20;

export const environmentRoutes = new Elysia({ name: "environments" })
	.use(tenantPlugin)
	.use(environmentVariableRoutes)
	.use(environmentImportRoutes)
	/** The environment rail and the viewer's capabilities. */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				return await listEnvironments(tenant, params.projectId);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the environments."),
				});
			}
		},
		{ tenant: true, params: projectParams },
	)
	/**
	 * The card behind an environment variable chip.
	 *
	 * Read only: it lists the readable environments that hold the key and never
	 * decrypts a value. Revealing stays on the existing, rate limited variable
	 * route so the card cannot become a bypass around it.
	 */
	.get(
		"/orgs/:orgSlug/projects/:projectId/env-mentions",
		async ({ tenant, status, params, query, set }) => {
			markNoStore(set);

			try {
				const preview = await resolveEnvironmentMention(
					tenant,
					params.projectId,
					query.key,
				);

				if (!preview) {
					return status(404, {
						message: "That environment variable could not be found.",
					});
				}

				return preview;
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the variable."),
				});
			}
		},
		{
			tenant: true,
			params: projectParams,
			query: t.Object({
				key: t.String({ minLength: 1, maxLength: 128 }),
			}),
		},
	)
	/** Create an environment. Admins and owners only. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments",
		async ({ tenant, status, params, body, set }) => {
			markNoStore(set);

			try {
				const environment = await createEnvironment(
					tenant,
					params.projectId,
					body,
				);

				return { environment };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not create the environment."),
				});
			}
		},
		{
			tenant: true,
			params: projectParams,
			body: t.Object({
				name: t.String({ minLength: 1, maxLength: 60 }),
				description: t.Optional(
					t.Union([t.String({ maxLength: 200 }), t.Null()]),
				),
			}),
		},
	)
	/**
	 * The audit trail.
	 *
	 * Registered before the `:environmentId` route so a static segment always
	 * wins, which keeps the intent explicit even though Elysia prefers static
	 * routes on its own.
	 */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments/audit",
		async ({ tenant, status, params, query, set }) => {
			markNoStore(set);

			try {
				return await listEnvironmentAudit(tenant, params.projectId, {
					cursor: query.cursor ?? null,
					environmentId: query.environmentId,
					limit: parseLimit(query.limit, 25, 100),
				});
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the audit trail."),
				});
			}
		},
		{
			tenant: true,
			params: projectParams,
			query: t.Object({
				cursor: t.Optional(t.String({ maxLength: 64 })),
				environmentId: t.Optional(t.String({ maxLength: 64 })),
				limit: t.Optional(t.String({ maxLength: 3 })),
			}),
		},
	)
	/** A metadata only matrix of keys across every readable environment. */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments/compare",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				return await compareEnvironments(tenant, params.projectId);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(
						error,
						"Could not compare the environments.",
					),
				});
			}
		},
		{ tenant: true, params: projectParams },
	)
	/** Deleted environments an owner can restore. */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments/trash",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				return await listDeletedEnvironments(tenant, params.projectId);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(
						error,
						"Could not load the deleted environments.",
					),
				});
			}
		},
		{ tenant: true, params: projectParams },
	)
	/** One environment with fresh counts. */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				const environment = await getEnvironment(
					tenant,
					params.projectId,
					params.environmentId,
				);

				return { environment };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the environment."),
				});
			}
		},
		{ tenant: true, params: environmentParams },
	)
	/** Rename an environment or change its access level. */
	.patch(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId",
		async ({ tenant, status, params, body, set }) => {
			markNoStore(set);

			try {
				const environment = await updateEnvironment(
					tenant,
					params.projectId,
					params.environmentId,
					body,
				);

				return { environment };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not save the environment."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			body: t.Object({
				name: t.Optional(t.String({ minLength: 1, maxLength: 60 })),
				description: t.Optional(
					t.Union([t.String({ maxLength: 200 }), t.Null()]),
				),
				position: t.Optional(t.Integer({ minimum: 0, maximum: 100 })),
				minRevealRole: t.Optional(
					t.UnionEnum(["client", "member", "admin", "owner"]),
				),
				isProtected: t.Optional(t.Boolean()),
				confirmName: t.Optional(t.String({ maxLength: 60 })),
			}),
		},
	)
	/** Soft delete an environment. Owner only, and never a protected one. */
	.delete(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId",
		async ({ tenant, status, params, query, set }) => {
			markNoStore(set);

			try {
				return await deleteEnvironment(
					tenant,
					params.projectId,
					params.environmentId,
					query.confirmName,
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not delete the environment."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			query: t.Object({
				confirmName: t.Optional(t.String({ maxLength: 60 })),
			}),
		},
	)
	/** Restore a deleted environment and its variables. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/restore",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				const environment = await restoreEnvironment(
					tenant,
					params.projectId,
					params.environmentId,
				);

				return { environment };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(
						error,
						"Could not restore the environment.",
					),
				});
			}
		},
		{ tenant: true, params: environmentParams },
	)
	/** Reveal every value the viewer may see, for a copy-all. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/reveal",
		async ({ tenant, status, params, request, set }) => {
			markNoStore(set);

			const allowed = await consumeRateLimit(
				`env:reveal-all:${tenant.organizationId}:${tenant.userId}`,
				BULK_REVEAL_LIMIT,
				60,
				{ onRedisFailure: "local" },
			);

			if (!allowed) {
				return status(429, {
					message: "Too many bulk reveals. Wait a moment and try again.",
				});
			}

			try {
				return await revealEnvironment(
					tenant,
					params.projectId,
					params.environmentId,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not reveal the environment."),
				});
			}
		},
		{ tenant: true, params: environmentParams },
	)
	/** Export the visible values as dotenv, JSON or a shell script. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/export",
		async ({ tenant, status, params, body, request, set }) => {
			markNoStore(set);

			const allowed = await consumeRateLimit(
				`env:export:${tenant.organizationId}:${tenant.userId}`,
				EXPORT_LIMIT,
				60,
				{ onRedisFailure: "local" },
			);

			if (!allowed) {
				return status(429, {
					message: "Too many exports. Wait a moment and try again.",
				});
			}

			try {
				return await exportEnvironment(
					tenant,
					params.projectId,
					params.environmentId,
					body.format,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not export the environment."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			body: t.Object({
				format: t.UnionEnum(["dotenv", "json", "shell"]),
			}),
		},
	);
