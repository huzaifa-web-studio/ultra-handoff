/**
 * Path schemas shared by the conversation routes.
 *
 * Why a separate module: reactions live in their own route file so the main
 * conversation routes do not keep growing, but both files must validate the
 * same `:conversationId` and `:messageId` shape. Keeping the schemas here means
 * a length change is one edit instead of two that can drift.
 *
 * Used by: routes/conversations.ts and routes/message-reactions.ts.
 */

import { t } from "elysia";

/** One conversation in the URL. */
export const conversationParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	conversationId: t.String({ minLength: 1, maxLength: 64 }),
});

/** One message inside a conversation. */
export const messageParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	conversationId: t.String({ minLength: 1, maxLength: 64 }),
	messageId: t.String({ minLength: 1, maxLength: 64 }),
});

/** One thread inside a conversation. */
export const threadParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	conversationId: t.String({ minLength: 1, maxLength: 64 }),
	rootId: t.String({ minLength: 1, maxLength: 64 }),
});
