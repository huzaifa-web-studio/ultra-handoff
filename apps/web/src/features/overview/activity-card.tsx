/**
 * The viewer's latest notifications.
 *
 * Why notifications and not a separate activity feed: the bell already renders
 * one server produced sentence per event, scoped to the recipient and filtered
 * for visibility. Reusing it means the dashboard cannot show an event the bell
 * would hide, and the personal socket keeps this card current.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { Skeleton } from "@org/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import { BellIcon } from "lucide-react";

import { useNotifications } from "#/features/notifications/hooks";
import { NotificationItem } from "#/features/notifications/notification-item";
import { BentoCard, CARD_ACTION_CLASS } from "./bento";
import { CardEmpty } from "./card-empty";
import { CardError } from "./card-error";

/** Rows shown before the "View all" link takes over. */
const PREVIEW_ROWS = 6;

/** Stable keys for the static placeholder rows. */
const SKELETON_ROWS = ["a", "b", "c", "d"] as const;

export function ActivityCard({
	orgSlug,
	className,
}: {
	orgSlug: string;
	className?: string;
}) {
	const query = useNotifications(orgSlug, "all");
	const items =
		query.data?.pages
			.flatMap((page) => page.notifications)
			.slice(0, PREVIEW_ROWS) ?? [];

	return (
		<BentoCard
			title="Recent activity"
			icon={BellIcon}
			action={
				<Link
					to="/$orgSlug/notifications"
					params={{ orgSlug }}
					className={CARD_ACTION_CLASS}
				>
					View all
				</Link>
			}
			className={className}
			padded={false}
		>
			{query.isPending ? (
				<div className="flex flex-col divide-y divide-app-border" aria-hidden>
					{SKELETON_ROWS.map((key) => (
						<div key={key} className="flex flex-col gap-2 px-4 py-3">
							<Skeleton className="h-4 w-2/3" />
							<Skeleton className="h-3 w-1/2" />
						</div>
					))}
				</div>
			) : query.isError ? (
				<div className="p-4">
					<CardError
						message={
							query.error instanceof Error
								? query.error.message
								: "Could not load your activity."
						}
						onRetry={() => {
							void query.refetch();
						}}
					/>
				</div>
			) : items.length === 0 ? (
				<div className="flex h-full items-center justify-center p-4">
					<CardEmpty
						icon={BellIcon}
						title="You are all caught up."
						description="Mentions, replies and approval updates will appear here."
					/>
				</div>
			) : (
				<ul>
					{items.map((notification) => (
						<li
							key={notification.id}
							className="border-b border-app-border last:border-b-0"
						>
							<NotificationItem
								notification={notification}
								orgSlug={orgSlug}
								compact
							/>
						</li>
					))}
				</ul>
			)}
		</BentoCard>
	);
}
