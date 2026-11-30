/**
 * Path schemas shared by the comment routes.
 *
 * Why a separate module: comment reactions live in their own route file so the
 * main discussion routes do not keep growing. Both files must validate the
 * same milestone and comment ids, so the schemas live here.
 *
 * Used by: routes/comments.ts and routes/comment-reactions.ts.
 */

import { t } from "elysia";

/** Every comment route lives under one milestone. */
export const milestoneParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
	milestoneId: t.String({ minLength: 1, maxLength: 64 }),
});

/** One comment inside a milestone. */
export const commentParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
	milestoneId: t.String({ minLength: 1, maxLength: 64 }),
	commentId: t.String({ minLength: 1, maxLength: 64 }),
});
