"use client";

/**
 * One notification row.
 *
 * The server sends the rendered title, body and href, so the bell, the page and
 * an operating system alert always say the same thing. This component only
 * chooses the icon, the unread dot and the click behaviour.
 *
 * Used by: notification-bell.tsx and the notifications page.
 */

import { useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
	AtSignIcon,
	BellIcon,
	CalendarClockIcon,
	CircleAlertIcon,
	FlagIcon,
	GitPullRequestIcon,
	HashIcon,
	LockIcon,
	MessageSquareIcon,
	Settings2Icon,
	UnlockIcon,
	UserPlusIcon,
} from "lucide-react";

import { formatDateTime, formatRelativeTime } from "#/lib/date";
import type { NotificationItem as NotificationItemType } from "./api";
import { useMarkNotificationRead } from "./hooks";

/** The icon for one notification type. */
function NotificationIcon({ type }: { type: NotificationItemType["type"] }) {
	const className = "size-4 shrink-0";

	if (type === "mention")
		return <AtSignIcon className={className} aria-hidden />;
	if (type === "comment_reply" || type === "comment_new") {
		return <MessageSquareIcon className={className} aria-hidden />;
	}
	if (type === "group_message") {
		return <HashIcon className={className} aria-hidden />;
	}
	if (type === "project_message") {
		return <MessageSquareIcon className={className} aria-hidden />;
	}
	if (type === "milestone_due_soon" || type === "milestone_overdue") {
		return <CalendarClockIcon className={className} aria-hidden />;
	}
	if (type === "change_request_created") {
		return <GitPullRequestIcon className={className} aria-hidden />;
	}
	if (
		type === "change_request_decided" ||
		type === "change_request_withdrawn"
	) {
		return <FlagIcon className={className} aria-hidden />;
	}
	if (type === "scope_locked")
		return <LockIcon className={className} aria-hidden />;
	if (type === "scope_unlocked") {
		return <UnlockIcon className={className} aria-hidden />;
	}
	if (type === "project_member_added" || type === "member_joined") {
		return <UserPlusIcon className={className} aria-hidden />;
	}
	if (type === "project_archived") {
		return <CircleAlertIcon className={className} aria-hidden />;
	}
	if (type === "org_role_changed") {
		return <Settings2Icon className={className} aria-hidden />;
	}

	return <BellIcon className={className} aria-hidden />;
}

export function NotificationItem({
	notification,
	orgSlug,
	onNavigate,
	compact = false,
}: {
	notification: NotificationItemType;
	orgSlug: string;
	/** Close the bell or scroll to the top after a click. */
	onNavigate?: () => void;
	/**
	 * A denser row for a dashboard card.
	 *
	 * Why: the card is a fixed height one row bento tile. The full row with a
	 * separate timestamp line fits only two notifications, which makes the
	 * "Recent activity" card look empty. The compact row keeps the title, a one
	 * line preview and the time on the title line.
	 */
	compact?: boolean;
}) {
	const navigate = useNavigate();
	const markRead = useMarkNotificationRead(orgSlug);
	const unread = notification.readAt === null;

	function open() {
		if (unread) {
			markRead.mutate(notification.id);
		}

		onNavigate?.();

		// The server href can carry the milestone and tab query parameters.
		// Passing the whole string as `to` would treat the query as part of the
		// path, so split it into the router's path and search inputs.
		const target = new URL(notification.href, window.location.origin);

		navigate({
			to: target.pathname,
			search: Object.fromEntries(target.searchParams),
		} as never);
	}

	return (
		<button
			type="button"
			onClick={open}
			className={cn(
				"flex w-full cursor-pointer items-start border-b border-app-border text-left transition-colors last:border-b-0 hover:bg-app-panel-subtle focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none",
				compact ? "gap-2.5 px-4 py-2" : "gap-3 px-4 py-3",
				unread ? "bg-app-panel" : "bg-app-panel-subtle/40",
			)}
		>
			<span className={cn("text-app-text-muted", compact ? "mt-px" : "mt-0.5")}>
				<NotificationIcon type={notification.type} />
			</span>
			<span className="min-w-0 flex-1">
				<span className="flex items-start gap-2">
					<span
						className={cn(
							"min-w-0 flex-1 text-sm font-medium text-app-text",
							compact && "line-clamp-1",
						)}
						title={compact ? notification.title : undefined}
					>
						{notification.title}
					</span>
					{compact && (
						<span
							className="shrink-0 text-[0.65rem] text-app-text-muted"
							title={formatDateTime(notification.createdAt)}
						>
							{formatRelativeTime(notification.createdAt)}
						</span>
					)}
					{unread ? (
						<>
							<span
								className="mt-1.5 size-2 shrink-0 bg-app-attention"
								aria-hidden
							/>
							<span className="sr-only">Unread</span>
						</>
					) : null}
				</span>
				<span
					className={cn(
						"block text-xs text-app-text-muted",
						compact ? "mt-0.5 line-clamp-1" : "mt-0.5",
					)}
				>
					{notification.body}
				</span>
				{!compact && (
					<span
						className="mt-1 block text-[0.65rem] text-app-text-muted"
						title={formatDateTime(notification.createdAt)}
					>
						{formatRelativeTime(notification.createdAt)}
					</span>
				)}
			</span>
		</button>
	);
}
