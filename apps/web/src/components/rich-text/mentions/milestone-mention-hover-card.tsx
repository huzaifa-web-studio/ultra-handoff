"use client";

/**
 * The preview card behind a milestone mention chip.
 *
 * Why a card: a chip stores only the milestone title and the parent project
 * slug. The card adds the current status, the schedule, the estimate, the lock
 * state and who owns the work, which is what decides whether the reader needs
 * to open the milestone at all.
 *
 * Behaviour:
 *   - opened only in posted content, never in the composer, where a card would
 *     compete with the mention picker, exactly like a person mention
 *   - the chip stays a real link, so the card is an addition, not the only way
 *     to reach the milestone
 *   - the link inside the card uses the current project slug from the preview,
 *     so a renamed project still opens correctly
 *   - assignee avatars are plain, because a nested profile card inside an open
 *     hover card would fight the pointer
 *   - disabled inside a covered or inert pane through `HoverCardSuppressor`
 *
 * Used by: mention-element.tsx.
 */

import { buttonVariants } from "@org/ui/components/button";
import { HoverCard, HoverCardTrigger } from "@org/ui/components/hover-card";
import { Skeleton } from "@org/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CalendarIcon, ClockIcon, LockIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Focusable } from "react-aria-components";

import { useHoverCardSuppressed } from "#/components/hover-card-suppression";
import { useMilestonePreview } from "#/features/milestones/hooks";
import { MilestoneAssigneeStack } from "#/features/milestones/milestone-assignee-stack";
import { MilestoneStatusBadge } from "#/features/milestones/milestone-status-badge";
import {
	describeDueDate,
	formatEstimate,
	isMilestoneOverdue,
	normalizeDay,
} from "#/features/milestones/schema";
import { ApiRequestError } from "#/lib/api";
import { formatDate } from "#/lib/date";
import { MentionAvatar } from "./mention-avatar";

/** How long the pointer must rest before the card opens. */
const OPEN_DELAY_MS = 400;

/** How long the card stays after the pointer leaves, so it can be entered. */
const CLOSE_DELAY_MS = 150;

/**
 * Wrap a milestone chip with its preview.
 *
 * A milestone chip that predates the stored project id cannot be queried, and a
 * covered pane cannot be focused, so both cases return the plain chip.
 */
export function MilestoneMentionHover({
	orgSlug,
	projectId,
	milestoneId,
	title,
	children,
}: {
	orgSlug: string;
	projectId: string | null;
	milestoneId: string;
	title: string;
	children: ComponentProps<typeof Focusable>["children"];
}) {
	const suppressed = useHoverCardSuppressed();

	if (!projectId || suppressed) return <>{children}</>;

	return (
		<HoverCardTrigger delay={OPEN_DELAY_MS} closeDelay={CLOSE_DELAY_MS}>
			<Focusable>{children}</Focusable>

			<HoverCard className="w-80 p-4">
				<MilestonePreviewCard
					orgSlug={orgSlug}
					projectId={projectId}
					milestoneId={milestoneId}
					fallbackTitle={title}
				/>
			</HoverCard>
		</HoverCardTrigger>
	);
}

/**
 * The card body.
 *
 * Kept separate so the query only exists while the popover is mounted. The
 * stored title renders immediately, so the card never looks empty before the
 * first response.
 */
function MilestonePreviewCard({
	orgSlug,
	projectId,
	milestoneId,
	fallbackTitle,
}: {
	orgSlug: string;
	projectId: string;
	milestoneId: string;
	fallbackTitle: string;
}) {
	const query = useMilestonePreview(orgSlug, projectId, milestoneId);
	const missing =
		query.isError &&
		query.error instanceof ApiRequestError &&
		query.error.status === 404;

	if (query.isPending) {
		return (
			<div className="flex flex-col gap-3" aria-busy="true">
				<span className="sr-only">Loading milestone</span>
				<p className="line-clamp-2 text-sm font-semibold text-app-text">
					{fallbackTitle}
				</p>
				<Skeleton className="h-5 w-24" />
				<Skeleton className="h-3 w-full" />
				<Skeleton className="h-3 w-2/3" />
			</div>
		);
	}

	// A deleted milestone or one behind a project the reader cannot see answers
	// 404, the same signal the chip click uses. No link is offered into it.
	if (query.isError) {
		return (
			<div className="flex flex-col gap-2">
				<p className="line-clamp-2 text-sm font-semibold text-app-text">
					{fallbackTitle}
				</p>
				<p className="text-xs text-app-text-muted">
					{missing ? "This milestone is unavailable" : "Preview unavailable"}
				</p>
			</div>
		);
	}

	const preview = query.data;
	const milestone = preview.milestone;
	const overdue = isMilestoneOverdue(milestone.dueDate, milestone.status);
	/*
	 * Read the day defensively. The API types declare a day string and the
	 * client no longer revives dates, but normalising keeps a stray timestamp
	 * from turning the tooltip into "Unknown date".
	 */
	const dueDay = normalizeDay(milestone.dueDate);

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-col gap-1.5">
				<p className="line-clamp-2 text-sm font-semibold text-app-text">
					{milestone.title}
				</p>
				<div className="flex flex-wrap items-center gap-2">
					<MilestoneStatusBadge status={milestone.status} />
					{milestone.lockedAt !== null && (
						<span className="inline-flex items-center gap-1 text-xs text-app-text-muted">
							<LockIcon aria-hidden className="size-3" />
							Locked
							{milestone.lockedByName ? ` by ${milestone.lockedByName}` : ""}
						</span>
					)}
				</div>
			</div>

			<div className="flex min-w-0 items-center gap-1.5 text-xs text-app-text-muted">
				<MentionAvatar
					type="project"
					name={preview.project.name}
					image={preview.project.logo}
					avatarKind={preview.project.avatarKind}
					avatarIcon={preview.project.avatarIcon}
					avatarEmoji={preview.project.avatarEmoji}
					avatarColor={preview.project.avatarColor}
				/>
				<span className="truncate">{preview.project.name}</span>
			</div>

			<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-app-text-muted">
				<span
					className={cn(
						"inline-flex items-center gap-1",
						overdue && "font-medium text-danger",
					)}
					title={dueDay ? formatDate(`${dueDay}T00:00:00`) : undefined}
				>
					<CalendarIcon aria-hidden className="size-3" />
					{describeDueDate(milestone.dueDate, milestone.status)}
				</span>

				{milestone.estimateMinutes !== null && (
					<span className="inline-flex items-center gap-1">
						<ClockIcon aria-hidden className="size-3" />
						{formatEstimate(milestone.estimateMinutes)}
					</span>
				)}

				<MilestoneAssigneeStack
					assignees={milestone.assignees}
					interactive={false}
				/>
			</div>

			<Link
				to="/$orgSlug/projects/$projectSlug/milestones"
				params={{ orgSlug, projectSlug: preview.project.slug }}
				search={{ milestone: milestone.id }}
				className={cn(
					buttonVariants({ variant: "outline", size: "sm" }),
					"w-full",
				)}
			>
				Open milestone
			</Link>
		</div>
	);
}
