/**
 * Project delivery progress.
 *
 * Why a segmented bar instead of a single percentage: a project at 50% can be
 * healthy or stuck. Showing where the remaining work sits (to do, development,
 * testing, review, blocked) answers that at a glance, using the same status
 * colours as the milestone list.
 *
 * Cancelled milestones are excluded from the denominator. They are no longer
 * planned work, so counting them would make a project look less complete than
 * it is.
 *
 * Used by: `project-overview.tsx`.
 */

import { buttonVariants } from "@org/ui/components/button";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChartNoAxesColumnIcon, GitPullRequestIcon } from "lucide-react";

import { MILESTONE_STATUS_LABELS } from "#/features/milestones/schema";
import type { ProjectOverviewResponse } from "../api";
import { BentoCard } from "../bento";
import { CardEmpty } from "../card-empty";
import { milestoneProgress } from "../progress";

/** The statuses in the bar, in workflow order. Cancelled is handled apart. */
const SEGMENTS = [
	{ status: "todo", key: "todo", bar: "bg-milestone-todo" },
	{
		status: "in_development",
		key: "inDevelopment",
		bar: "bg-milestone-in-development",
	},
	{ status: "in_testing", key: "inTesting", bar: "bg-milestone-in-testing" },
	{ status: "ready", key: "ready", bar: "bg-milestone-ready" },
	{ status: "in_review", key: "inReview", bar: "bg-milestone-in-review" },
	{ status: "blocked", key: "blocked", bar: "bg-milestone-blocked" },
	{ status: "done", key: "done", bar: "bg-milestone-done" },
] as const;

export function ProgressCard({
	orgSlug,
	projectSlug,
	counts,
	className,
}: {
	orgSlug: string;
	projectSlug: string;
	counts: ProjectOverviewResponse["counts"];
	className?: string;
}) {
	const { milestones } = counts;
	const { planned, done, percent } = milestoneProgress({
		all: milestones.all,
		done: milestones.done,
		cancelled: milestones.cancelled,
	});

	const summaryParts = SEGMENTS.filter(
		(segment) => milestones[segment.key] > 0,
	).map(
		(segment) =>
			`${milestones[segment.key]} ${MILESTONE_STATUS_LABELS[segment.status].toLowerCase()}`,
	);

	// The visible legend includes cancelled, so the text alternative must too.
	if (milestones.cancelled > 0) {
		summaryParts.push(
			`${milestones.cancelled} ${MILESTONE_STATUS_LABELS.cancelled.toLowerCase()}`,
		);
	}

	const summary = summaryParts.join(", ");

	return (
		<BentoCard
			title="Delivery progress"
			icon={ChartNoAxesColumnIcon}
			badge={planned > 0 ? `${done}/${planned}` : undefined}
			className={cn(className, planned === 0 && "self-start")}
		>
			{planned === 0 ? (
				<div className="flex h-full items-center justify-center">
					<CardEmpty
						icon={ChartNoAxesColumnIcon}
						title="No active milestones yet."
						description="Milestones define the work that moves through scope, delivery and approval."
						action={
							<Link
								to="/$orgSlug/projects/$projectSlug/milestones"
								params={{ orgSlug, projectSlug }}
								className={buttonVariants({ variant: "outline", size: "sm" })}
							>
								Open milestones
							</Link>
						}
					/>
				</div>
			) : (
				<div className="flex h-full flex-col gap-3">
					<div className="flex flex-wrap items-end justify-between gap-2">
						<div className="flex items-baseline gap-2">
							<span className="font-display text-2xl leading-none font-bold text-app-text">
								{percent}%
							</span>
							<span className="text-xs text-app-text-muted">
								of planned work done
							</span>
						</div>
						<p className="text-xs text-app-text-muted">
							{done} of {planned} milestones
						</p>
					</div>

					<div
						role="img"
						aria-label={`Milestone status: ${summary}. ${done} of ${planned} done.`}
						className="flex h-2 w-full overflow-hidden bg-app-border"
					>
						{SEGMENTS.map((segment) => {
							const count = milestones[segment.key];
							if (count === 0) return null;

							return (
								<span
									key={segment.status}
									className={segment.bar}
									style={{ width: `${(count / planned) * 100}%` }}
								/>
							);
						})}
					</div>

					{/*
					 * The legend is deliberately compact. The card is one bento
					 * row tall, and at 1280 the change request row used to be
					 * pushed out of view by the legend.
					 */}
					<ul className="grid grid-cols-2 gap-x-3 gap-y-1.5">
						{SEGMENTS.map((segment) => {
							const count = milestones[segment.key];
							if (count === 0) return null;

							return (
								<li
									key={segment.status}
									className="flex items-center gap-1.5 text-[0.7rem] text-app-text-muted"
								>
									<span
										className={`size-2 shrink-0 ${segment.bar}`}
										aria-hidden
									/>
									<span className="min-w-0 flex-1 truncate">
										{MILESTONE_STATUS_LABELS[segment.status]}
									</span>
									<span className="font-medium text-app-text">{count}</span>
								</li>
							);
						})}

						{milestones.cancelled > 0 && (
							<li className="flex items-center gap-1.5 text-[0.7rem] text-app-text-muted">
								<span
									className="size-2 shrink-0 bg-milestone-cancelled"
									aria-hidden
								/>
								<span className="min-w-0 flex-1 truncate">
									{MILESTONE_STATUS_LABELS.cancelled}
								</span>
								<span className="font-medium text-app-text">
									{milestones.cancelled}
								</span>
							</li>
						)}
					</ul>

					<div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-app-border pt-2">
						<span className="inline-flex items-center gap-1.5 text-xs text-app-text-muted">
							<GitPullRequestIcon className="size-3.5" aria-hidden />
							{counts.changeRequests.open === 0
								? "No open change requests"
								: `${counts.changeRequests.open} open change ${
										counts.changeRequests.open === 1 ? "request" : "requests"
									}`}
						</span>
						<Link
							to="/$orgSlug/projects/$projectSlug/milestones"
							params={{ orgSlug, projectSlug }}
							className="text-xs font-semibold tracking-widest text-app-text-muted uppercase hover:text-app-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
						>
							Open milestones
						</Link>
					</div>
				</div>
			)}
		</BentoCard>
	);
}
