/**
 * Query keys for presence.
 *
 * Why their own module: the workspace prefix is what a membership change
 * invalidates, and the notification provider also refreshes the snapshot when a
 * socket reconnects. Keeping the builder here means those two paths cannot
 * drift apart.
 *
 * Used by: features/presence/hooks.ts and features/notifications/realtime.tsx.
 */

/** Every presence query for one workspace. */
export function presenceKey(orgSlug: string) {
	return ["organization", orgSlug, "presence"] as const;
}
