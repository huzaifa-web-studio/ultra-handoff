/**
 * Recent comments across the project's milestones.
 *
 * Why comments and not a second activity feed: a milestone status change is
 * already visible in progress and in Next up. The signal this card adds is the
 * conversation, which is where scope questions and feedback usually start.
 *
 * Only person messages are included. System events stay on the milestone
 * timeline, where they have their own presentation and wording.
 *
 * Used by: `project-overview.tsx`.
 */

import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { MessageSquareIcon } from "lucide-react";

import { UserAvatar } from "#/components/user-avatar";
import { formatDateTime, formatRelativeTime } from "#/lib/date";
import type { ProjectOverviewComment } from "../api";
import { BentoCard, CARD_ACTION_CLASS } from "../bento";
import { CardEmpty } from "../card-empty";

export function RecentCommentsCard({
	orgSlug,
	projectSlug,
	comments,
	className,
}: {
	orgSlug: string;
	projectSlug: string;
	comments: ProjectOverviewComment[];
	className?: string;
}) {
	return (
		<BentoCard
			title="Recent comments"
			icon={MessageSquareIcon}
			badge={comments.length > 0 ? comments.length : undefined}
			action={
				<Link
					to="/$orgSlug/projects/$projectSlug/milestones"
					params={{ orgSlug, projectSlug }}
					className={CARD_ACTION_CLASS}
				>
					Milestones
				</Link>
			}
			className={cn(className, comments.length === 0 && "self-start")}
			padded={false}
			bodyClassName="max-h-64"
		>
			{comments.length === 0 ? (
				<div className="flex h-full items-center justify-center p-4">
					<CardEmpty
						icon={MessageSquareIcon}
						title="No comments yet."
						description="Questions and feedback on milestones will appear here."
					/>
				</div>
			) : (
				<ul className="flex flex-col divide-y divide-app-border">
					{comments.map((comment) => (
						<li key={comment.id}>
							<Link
								to="/$orgSlug/projects/$projectSlug/milestones"
								params={{ orgSlug, projectSlug }}
								search={{ milestone: comment.milestone.id }}
								className="flex min-w-0 gap-3 px-4 py-3 transition-colors hover:bg-app-panel-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-app-focus"
							>
								<UserAvatar
									size="sm"
									name={comment.author?.name ?? "Former member"}
									src={comment.author?.image ?? null}
									className="mt-0.5"
								/>
								<div className="flex min-w-0 flex-1 flex-col gap-1">
									<p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm">
										<span className="font-medium text-app-text">
											{comment.author?.name ?? "Former member"}
										</span>
										<span className="text-app-text-muted">on</span>
										<span
											className="min-w-0 max-w-full truncate font-medium text-app-text"
											title={comment.milestone.title}
										>
											{comment.milestone.title}
										</span>
									</p>
									<p className="line-clamp-2 text-xs text-app-text-muted">
										{comment.preview || "No text."}
									</p>
									<p
										className="text-[0.65rem] text-app-text-muted"
										title={formatDateTime(comment.createdAt)}
									>
										{formatRelativeTime(comment.createdAt)}
									</p>
								</div>
							</Link>
						</li>
					))}
				</ul>
			)}
		</BentoCard>
	);
}
