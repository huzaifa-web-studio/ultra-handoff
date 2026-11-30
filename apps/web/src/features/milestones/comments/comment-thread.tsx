"use client";

/**
 * One root comment and its replies, as the body of the thread panel.
 *
 * Why the panel owns the frame: the timeline is a flat transcript now, and the
 * thread is the only place replies are read. This component therefore renders
 * the root, a reply count divider and the replies, with day and unread markers
 * computed over the replies.
 *
 * The reply composer is not here. It sits under the panel, pinned to the bottom,
 * so one composer covers the whole thread and a draft is never split across two
 * boxes.
 *
 * Used by: comment-thread-panel.tsx.
 */

import { Fragment } from "react";

import type { Comment, CommentThread as CommentThreadType } from "./api";
import { dayMarkers } from "./comment-day";
import { CommentDayDivider } from "./comment-day-divider";
import { CommentItem } from "./comment-item";
import { CommentUnreadDivider } from "./unread-divider";

export function CommentThread({
	orgSlug,
	organizationId,
	projectId,
	milestoneId,
	viewerId,
	thread,
	canComment,
	onReply,
	onRequestDelete,
	onItemRef,
	highlightId,
}: {
	orgSlug: string;
	organizationId: string;
	projectId: string;
	milestoneId: string;
	/** The signed in user, so their own comments can be marked. */
	viewerId: string;
	thread: CommentThreadType;
	canComment: boolean;
	/** Focus the panel composer for this thread. */
	onReply: (comment: Comment) => void;
	onRequestDelete: (comment: Comment) => void;
	/** Lets the panel scroll a search hit into view. */
	onItemRef?: (id: string, element: HTMLElement | null) => void;
	/** A search hit to highlight, root or reply. */
	highlightId?: string | null;
}) {
	const replyCount = thread.replies.length;

	// A long thread can cross midnight, so replies get their own dividers. The
	// root timestamp seeds the first comparison, which keeps a thread that all
	// happened on one day free of a redundant heading.
	const replyMarkers = dayMarkers(
		thread.replies.map((reply) => reply.createdAt),
		new Date(),
		thread.comment.createdAt,
	);

	const firstUnreadId = thread.unread.firstUnreadCommentId;

	return (
		<div className="flex flex-col">
			<div ref={(element) => onItemRef?.(thread.comment.id, element)}>
				<CommentItem
					orgSlug={orgSlug}
					organizationId={organizationId}
					projectId={projectId}
					milestoneId={milestoneId}
					viewerId={viewerId}
					comment={thread.comment}
					canComment={canComment}
					onReply={() => onReply(thread.comment)}
					hideReply
					highlighted={highlightId === thread.comment.id}
					onRequestDelete={onRequestDelete}
				/>
			</div>

			{replyCount > 0 && (
				<>
					<div className="mt-3 flex items-center gap-2 px-1">
						<span className="text-[0.65rem] font-semibold tracking-wide text-app-text-muted uppercase">
							{replyCount} {replyCount === 1 ? "reply" : "replies"}
						</span>
						<span className="h-px flex-1 bg-app-border" />
					</div>

					<ol className="mt-2 flex flex-col gap-3">
						{thread.replies.map((reply, index) => {
							const marker = replyMarkers[index];

							return (
								<Fragment key={reply.id}>
									{marker ? <CommentDayDivider heading={marker} /> : null}
									{reply.id === firstUnreadId ? <CommentUnreadDivider /> : null}

									<li
										ref={(element) => onItemRef?.(reply.id, element)}
										className="list-none"
									>
										<CommentItem
											orgSlug={orgSlug}
											organizationId={organizationId}
											projectId={projectId}
											milestoneId={milestoneId}
											viewerId={viewerId}
											comment={reply}
											isReply
											canComment={canComment}
											highlighted={highlightId === reply.id}
											onRequestDelete={onRequestDelete}
										/>
									</li>
								</Fragment>
							);
						})}
					</ol>
				</>
			)}
		</div>
	);
}
