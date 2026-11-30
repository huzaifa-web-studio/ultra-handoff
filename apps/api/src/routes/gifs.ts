/**
 * GIF search route.
 *
 * Why tenant scoped: the search is a workspace feature, so the tenant macro
 * verifies membership before the handler runs and gives the rate limiter a
 * person to key on. The provider key stays on the server.
 *
 * Used by: src/index.ts.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../lib/auth-error";
import { clampLimit } from "../lib/pagination";
import { tenantPlugin } from "../middleware/tenant";
import { searchGifs } from "../services/gif.service";

/** The provider allows at most 50 per page, and the picker needs at most 30. */
const GIF_LIMIT_DEFAULT = 24;

export const gifRoutes = new Elysia({ name: "gifs" }).use(tenantPlugin).get(
	"/orgs/:orgSlug/gifs",
	async ({ tenant, status, query }) => {
		try {
			return await searchGifs(tenant, {
				search: query.q ?? "",
				page: Math.max(1, Number(query.page ?? "1") || 1),
				limit: clampLimit(query.limit, GIF_LIMIT_DEFAULT, 30),
			});
		} catch (error) {
			return status(authErrorStatus(error), {
				message: authErrorMessage(error, "Could not search GIFs."),
			});
		}
	},
	{
		tenant: true,
		query: t.Object({
			q: t.Optional(t.String({ maxLength: 100 })),
			page: t.Optional(t.String({ maxLength: 6 })),
			limit: t.Optional(t.String({ maxLength: 4 })),
		}),
	},
);
