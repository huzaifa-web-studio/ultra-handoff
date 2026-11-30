"use client";

/**
 * The flat discussion timeline.
 *
 * Why its own file: the tab owns the scroll container, the composer and the
 * thread panel. This component only turns the loaded threads into rows, so the
 * day dividers, the unread boundary and the activity rows stay in one place.
 *
 * Comment roots read like messages: avatar, author, time and body, with the
 * reply chip that opens the thread panel. Activity rows stay centered between
 * rules, because a status change is not a message and has no composer.
 *
 * Used by: comment-tab.tsx.
 */

import { Fragment } from "react";

import type { Comment, CommentThread } from "./api";
import { dayMarkers } from "./comment-day";
import { CommentDayDivider } from "./comment-day-divider";
import { CommentItem } from "./comment-item";
import { MilestoneEventItem } from "./milestone-event";
import { CommentUnreadDivider } from "./unread-divider";

export function CommentTimeline({
	threads,
	orgSlug,
	organizationId,
	projectId,
	milestoneId,
	viewerId,
	canComment,
	archived,
	activeThreadId,
	onReply,
	onRequestDelete,
	registerRootRef,
}: {
	threads: CommentThread[];
	orgSlug: string;
	organizationId: string;
	projectId: string;
	milestoneId: string;
	viewerId: string;
	canComment: boolean;
	archived: boolean;
	/** The root whose thread panel is open. */
	activeThreadId: string | null;
	onReply: (comment: Comment) => void;
	onRequestDelete: (comment: Comment) => void;
	registerRootRef: (id: string, element: HTMLLIElement | null) => void;
}) {
	// One heading per day, computed over the merged pages so a day that straddles
	// a page boundary gets one divider, not two. The list is already rebuilt on
	// every render, so this is a single extra pass over rows that are in memory.
	const markers = dayMarkers(
		threads.map((thread) => thread.comment.createdAt),
		new Date(),
	);

	return (
		<ol className="flex flex-col gap-3">
			{threads.map((thread, index) => {
				const marker = markers[index];
				const rootId = thread.comment.id;
				const unreadInRoot =
					thread.unread.firstUnreadCommentId === thread.comment.id;
				const unreadReplies = thread.unread.count - (unreadInRoot ? 1 : 0);

				return (
					<Fragment key={rootId}>
						{marker ? <CommentDayDivider heading={marker} /> : null}

						{thread.comment.kind === "event" ? (
							<MilestoneEventItem event={thread.comment} />
						) : (
							<li
								ref={(element) => registerRootRef(rootId, element)}
								tabIndex={-1}
								className="outline-none focus:outline-2 focus:outline-app-focus focus:outline-offset-2"
							>
								{unreadInRoot ? <CommentUnreadDivider /> : null}

								<CommentItem
									orgSlug={orgSlug}
									organizationId={organizationId}
									projectId={projectId}
									milestoneId={milestoneId}
									viewerId={viewerId}
									comment={thread.comment}
									canComment={canComment && !archived}
									onReply={() => onReply(thread.comment)}
									replyCount={thread.replies.length}
									unreadReplyCount={Math.max(0, unreadReplies)}
									repliesOpen={activeThreadId === rootId}
									onRequestDelete={onRequestDelete}
								/>
							</li>
						)}
					</Fragment>
				);
			})}
		</ol>
	);
}
