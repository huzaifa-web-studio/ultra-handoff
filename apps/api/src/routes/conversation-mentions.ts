/**
 * Conversation mention search route.
 *
 * Why a route of its own: a message may be a direct chat, a channel or a
 * project room, and each scope has a different candidate set. Keeping this out
 * of the message routes lets the picker ask one small question and the message
 * write stay focused on sending.
 *
 * Used by: src/index.ts.
 */

import { Elysia, t } from "elysia";

import { authErrorMessage, authErrorStatus } from "../lib/auth-error";
import { clampLimit } from "../lib/pagination";
import { tenantPlugin } from "../middleware/tenant";
import { searchConversationMentions } from "../services/conversation/mentions";
import { conversationParams } from "./conversation-params";

export const conversationMentionRoutes = new Elysia({
	name: "conversation-mentions",
})
	.use(tenantPlugin)
	.get(
		"/orgs/:orgSlug/conversations/:conversationId/mentions",
		async ({ tenant, status, params, query, set }) => {
			// A project room answer can include variable key names, so the same
			// no-store rule as the environments tab applies.
			set.headers["cache-control"] = "no-store";
			set.headers.pragma = "no-cache";

			try {
				return await searchConversationMentions(tenant, params.conversationId, {
					search: query.search ?? "",
					limit: clampLimit(query.limit, 6, 10),
				});
			} catch (error) {
				return status(authErrorStatus(error), {
					message: authErrorMessage(
						error,
						"Could not load mention suggestions.",
					),
				});
			}
		},
		{
			tenant: true,
			params: conversationParams,
			query: t.Object({
				search: t.Optional(t.String({ maxLength: 100 })),
				limit: t.Optional(t.String({ maxLength: 3 })),
			}),
		},
	);
