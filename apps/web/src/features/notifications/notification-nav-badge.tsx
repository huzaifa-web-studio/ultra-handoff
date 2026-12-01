"use client";

/**
 * Unread count for the sidebar Notifications row.
 *
 * Why its own component: the row lives in the sidebar, but the data belongs to
 * the notifications feature. Keeping the hook here means the sidebar only has
 * to render a badge, and the count travels with every other notification
 * surface (bell, page, project dots).
 *
 * Why the count is safe to read twice: the query key is the same one the
 * header bell already uses, so React Query dedupes it into the existing request
 * and the realtime provider patches both copies at once.
 *
 * Used by: components/app-sidebar/app-sidebar.tsx.
 */

import { useNotificationSummary } from "./hooks";

export function NotificationNavBadge({ orgSlug }: { orgSlug: string }) {
	const unread = useNotificationSummary(orgSlug).data?.unread ?? 0;

	/*
	 * Zero renders nothing, so a reader who is caught up sees a plain row. The
	 * hook's own placeholder data keeps the row stable while the first fetch is
	 * in flight.
	 */
	if (unread <= 0) return null;

	return (
		/*
		 * The badge reuses the attention colours of the bell and the messages
		 * section badges so every unread count in the app reads as one family.
		 * `SidebarMenuBadge` is deliberately avoided: it re-colours its text to
		 * the sidebar accent foreground on an active row, which would put ivory
		 * text on the gold fill and fail contrast. Hiding it in icon collapsed
		 * mode keeps the rail clean, and the bell still carries the count there.
		 */
		<span className="ml-auto shrink-0 bg-app-attention px-1.5 py-0.5 text-[0.6rem] font-semibold tabular-nums text-app-attention-text group-data-[collapsible=icon]:hidden">
			{unread > 99 ? "99+" : unread}
			<span className="sr-only"> unread</span>
		</span>
	);
}
