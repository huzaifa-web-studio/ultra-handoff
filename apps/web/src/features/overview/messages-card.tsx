/**
 * Unread messages at a glance.
 *
 * Why this card: the bell covers notifications, but a direct message or a
 * channel mention is a different kind of attention. The sidebar already loads
 * both unread totals, so this card reuses those queries instead of adding a
 * third request or a new endpoint.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { buttonVariants } from "@org/ui/components/button";
import { Skeleton } from "@org/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import { MessageSquareIcon } from "lucide-react";

import { useChannels, useConversations } from "#/features/messages/hooks";
import { BentoCard, CARD_ACTION_CLASS } from "./bento";
import { CardEmpty } from "./card-empty";
import { CardError } from "./card-error";

export function MessagesCard({
	orgSlug,
	className,
}: {
	orgSlug: string;
	className?: string;
}) {
	const conversations = useConversations(orgSlug);
	const channels = useChannels(orgSlug);

	const directUnread = conversations.data?.pages[0]?.unreadTotal ?? 0;
	const channelUnread = channels.data?.unreadTotal ?? 0;
	const total = directUnread + channelUnread;

	const isPending = conversations.isPending || channels.isPending;
	const isError =
		(conversations.isError && !conversations.data) ||
		(channels.isError && !channels.data);

	function retry() {
		void conversations.refetch();
		void channels.refetch();
	}

	return (
		<BentoCard
			title="Messages"
			icon={MessageSquareIcon}
			action={
				<Link
					to="/$orgSlug/messages"
					params={{ orgSlug }}
					className={CARD_ACTION_CLASS}
				>
					Open
				</Link>
			}
			className={className}
		>
			{isPending ? (
				<div className="flex h-full flex-col justify-between gap-3">
					<Skeleton className="h-10 w-20" />
					<Skeleton className="h-4 w-2/3" />
					<Skeleton className="h-4 w-1/2" />
				</div>
			) : isError ? (
				<CardError message="Could not load your messages." onRetry={retry} />
			) : total === 0 ? (
				<div className="flex h-full items-center justify-center">
					<CardEmpty
						icon={MessageSquareIcon}
						title="You are all caught up."
						description="New direct messages and channel replies will appear here."
						action={
							<Link
								to="/$orgSlug/messages"
								params={{ orgSlug }}
								className={buttonVariants({ variant: "outline", size: "sm" })}
							>
								Open messages
							</Link>
						}
					/>
				</div>
			) : (
				<div className="flex h-full flex-col justify-between gap-3">
					<div className="flex flex-col gap-1">
						<span className="font-display text-4xl leading-none font-bold text-app-text">
							{total}
						</span>
						<span className="text-sm text-app-text-muted">
							{total === 1 ? "unread message" : "unread messages"}
						</span>
					</div>

					<dl className="flex flex-col gap-1 text-xs text-app-text-muted">
						<div className="flex items-center justify-between gap-2">
							<dt>Direct</dt>
							<dd className="font-medium text-app-text">{directUnread}</dd>
						</div>
						<div className="flex items-center justify-between gap-2">
							<dt>Channels</dt>
							<dd className="font-medium text-app-text">{channelUnread}</dd>
						</div>
					</dl>
				</div>
			)}
		</BentoCard>
	);
}
