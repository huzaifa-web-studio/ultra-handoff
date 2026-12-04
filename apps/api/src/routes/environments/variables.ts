/**
 * Environment variable routes.
 *
 * Why a plugin of its own: the variable surface is the biggest part of the
 * feature and every route is no-store. Keeping it out of the environment
 * lifecycle file means each file stays small and reviewable.
 *
 * Used by: routes/environments/index.ts.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../../lib/auth-error";
import { consumeRateLimit } from "../../lib/rate-limit";
import { tenantPlugin } from "../../middleware/tenant";
import {
	copyVariable,
	createPlaceholders,
	createVariableMulti,
	deleteVariable,
	listMissingKeys,
	listVariableHistory,
	listVariables,
	restoreVariable,
	revealVariable,
	updateVariable,
} from "../../services/environment";
import {
	environmentParams,
	markNoStore,
	parseLimit,
	readRequestContext,
	variableParams,
} from "./shared";

/** How many single reveals one person may make per minute. */
const REVEAL_LIMIT = 120;

export const environmentVariableRoutes = new Elysia({
	name: "environment-variables",
})
	.use(tenantPlugin)
	/** The variable table. Masked rows only, never a decrypted value. */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables",
		async ({ tenant, status, params, query, set }) => {
			markNoStore(set);

			try {
				return await listVariables(
					tenant,
					params.projectId,
					params.environmentId,
					{
						search: query.q,
						cursor: query.cursor ?? null,
						limit: parseLimit(query.limit, 100, 200),
						deleted: query.deleted === "1",
					},
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the variables."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			query: t.Object({
				q: t.Optional(t.String({ maxLength: 128 })),
				cursor: t.Optional(t.String({ maxLength: 128 })),
				limit: t.Optional(t.String({ maxLength: 4 })),
				deleted: t.Optional(t.String({ maxLength: 1 })),
			}),
		},
	)
	/**
	 * Keys that exist in another readable environment but not in this one.
	 *
	 * Registered before the `:variableId` routes so the static segment wins.
	 */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/missing",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				return await listMissingKeys(
					tenant,
					params.projectId,
					params.environmentId,
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the missing keys."),
				});
			}
		},
		{ tenant: true, params: environmentParams },
	)
	/** Create "Not set" placeholders for selected keys. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/placeholders",
		async ({ tenant, status, params, body, request, set }) => {
			markNoStore(set);

			try {
				return await createPlaceholders(
					tenant,
					params.projectId,
					params.environmentId,
					body,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not add the missing keys."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			body: t.Object({
				keys: t.Array(t.String({ minLength: 1, maxLength: 128 }), {
					minItems: 1,
					maxItems: 2_000,
				}),
			}),
		},
	)
	/**
	 * Copy one value from another environment into this one.
	 *
	 * Registered before the `:variableId` routes so the static segment wins.
	 */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/copy",
		async ({ tenant, status, params, body, request, set }) => {
			markNoStore(set);

			try {
				return await copyVariable(
					tenant,
					params.projectId,
					params.environmentId,
					body,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not copy the value."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			body: t.Object({
				sourceEnvironmentId: t.String({ minLength: 1, maxLength: 64 }),
				sourceVariableId: t.String({ minLength: 1, maxLength: 64 }),
			}),
		},
	)
	/** Add one variable. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables",
		async ({ tenant, status, params, body, request, set }) => {
			markNoStore(set);

			try {
				return await createVariableMulti(
					tenant,
					params.projectId,
					params.environmentId,
					body,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not save the variable."),
				});
			}
		},
		{
			tenant: true,
			params: environmentParams,
			body: t.Object({
				key: t.String({ minLength: 1, maxLength: 128 }),
				value: t.String({ maxLength: 65_536 }),
				note: t.Optional(t.Union([t.String({ maxLength: 500 }), t.Null()])),
				restricted: t.Optional(t.Boolean()),
				/** Additional environments that receive a "Not set" placeholder. */
				targetEnvironmentIds: t.Optional(
					t.Array(t.String({ maxLength: 64 }), { maxItems: 10 }),
				),
			}),
		},
	)
	/** Edit one variable. Requires the version the editor loaded. */
	.patch(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/:variableId",
		async ({ tenant, status, params, body, request, set }) => {
			markNoStore(set);

			try {
				const variable = await updateVariable(
					tenant,
					params.projectId,
					params.environmentId,
					params.variableId,
					body,
					readRequestContext(request),
				);

				return { variable };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not save the variable."),
				});
			}
		},
		{
			tenant: true,
			params: variableParams,
			body: t.Object({
				key: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
				value: t.Optional(t.String({ maxLength: 65_536 })),
				note: t.Optional(t.Union([t.String({ maxLength: 500 }), t.Null()])),
				restricted: t.Optional(t.Boolean()),
				version: t.Integer({ minimum: 1 }),
			}),
		},
	)
	/** Soft delete one variable. */
	.delete(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/:variableId",
		async ({ tenant, status, params, request, set }) => {
			markNoStore(set);

			try {
				return await deleteVariable(
					tenant,
					params.projectId,
					params.environmentId,
					params.variableId,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not delete the variable."),
				});
			}
		},
		{ tenant: true, params: variableParams },
	)
	/** Bring a soft deleted variable back, if its key is still free. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/:variableId/restore",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				const variable = await restoreVariable(
					tenant,
					params.projectId,
					params.environmentId,
					params.variableId,
				);

				return { variable };
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not restore the variable."),
				});
			}
		},
		{ tenant: true, params: variableParams },
	)
	/** Decrypt one value for a deliberate reveal. */
	.post(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/:variableId/reveal",
		async ({ tenant, status, params, request, set }) => {
			markNoStore(set);

			const allowed = await consumeRateLimit(
				`env:reveal:${tenant.organizationId}:${tenant.userId}`,
				REVEAL_LIMIT,
				60,
				{ onRedisFailure: "local" },
			);

			if (!allowed) {
				return status(429, {
					message: "Too many reveals. Wait a moment and try again.",
				});
			}

			try {
				return await revealVariable(
					tenant,
					params.projectId,
					params.environmentId,
					params.variableId,
					readRequestContext(request),
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not reveal the value."),
				});
			}
		},
		{ tenant: true, params: variableParams },
	)
	/** Metadata only history, never a previous value. */
	.get(
		"/orgs/:orgSlug/projects/:projectId/environments/:environmentId/variables/:variableId/history",
		async ({ tenant, status, params, set }) => {
			markNoStore(set);

			try {
				return await listVariableHistory(
					tenant,
					params.projectId,
					params.environmentId,
					params.variableId,
				);
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(error, "Could not load the history."),
				});
			}
		},
		{ tenant: true, params: variableParams },
	);
