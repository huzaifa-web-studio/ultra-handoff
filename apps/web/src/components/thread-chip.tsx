"use client";

/**
 * The reply count chip under a root message or comment.
 *
 * Why one component: the message timeline and the comment timeline both need
 * the same chip, including the unread dot and the open state. Two copies would
 * drift the moment one of them gains a count or a label change.
 *
 * The chip is a real button with `aria-expanded`, so opening the thread panel is
 * announced and reachable from the keyboard.
 *
 * Used by: messages/message-item.tsx and milestones/comments/comment-item.tsx.
 */

import { cn } from "cn";
import { MessageSquareIcon } from "lucide-react";

export function ThreadChip({
	replyCount,
	unreadReplyCount = 0,
	open = false,
	onOpen,
	className,
}: {
	replyCount: number;
	/** Replies this viewer has not read, shown as a dot. */
	unreadReplyCount?: number;
	/** True while the thread panel is showing this root. */
	open?: boolean;
	onOpen: () => void;
	className?: string;
}) {
	return (
		<button
			type="button"
			onClick={onOpen}
			aria-expanded={open}
			className={cn(
				"mt-1.5 flex w-full max-w-full items-center gap-2 border px-2 py-1 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
				open
					? "border-app-focus bg-app-selected"
					: "border-app-border bg-app-panel hover:border-app-border-strong hover:bg-app-panel-subtle",
				className,
			)}
		>
			<MessageSquareIcon
				aria-hidden
				className="size-3.5 shrink-0 text-app-text-muted"
			/>
			<span className="text-xs font-medium text-app-text">
				{replyCount} {replyCount === 1 ? "reply" : "replies"}
			</span>
			{unreadReplyCount > 0 && (
				<span
					role="img"
					aria-label={`${unreadReplyCount} unread ${
						unreadReplyCount === 1 ? "reply" : "replies"
					}`}
					className="inline-block size-1.5 shrink-0 rounded-full bg-app-attention"
				/>
			)}
			<span className="truncate text-xs text-app-text-muted">View thread</span>
		</button>
	);
}
