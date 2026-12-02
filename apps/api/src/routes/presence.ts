/**
 * Workspace presence route.
 *
 * Why one workspace wide read instead of per avatar: every other surface (a
 * profile, a hover card, a DM header, the members table) renders the same
 * information for a different person. One small snapshot, cached for a few
 * seconds, means a page with fifty avatars still makes one request, and the
 * realtime stream carries every later change.
 *
 * The tenant macro has already resolved `:orgSlug` to a workspace the caller
 * belongs to, so the service only ever reads rows inside that workspace.
 *
 * Used by: `src/index.ts` and `features/presence` in the web app.
 */

import { Elysia, t } from "elysia";

import { tenantPlugin } from "../middleware/tenant";
import { getWorkspacePresence } from "../services/presence";

/** Both parameters must be declared, or Elysia rejects the request. */
const presenceParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
});

export const presenceRoutes = new Elysia({ name: "presence" })
	.use(tenantPlugin)
	/** Online state and last seen for every person the workspace has seen. */
	.get(
		"/orgs/:orgSlug/presence",
		({ tenant }) => getWorkspacePresence(tenant),
		{ tenant: true, params: presenceParams },
	);
