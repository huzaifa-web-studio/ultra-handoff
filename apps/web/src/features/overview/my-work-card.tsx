/**
 * The viewer's open work across every visible project.
 *
 * Why this card exists: the dashboard is personal. The first question a person
 * has is "what is assigned to me", and that answer should not require opening
 * each project in turn.
 *
 * The card has a fixed height in the bento, so the list scrolls inside it
 * instead of stretching the row. When the API cap is reached, the footnote says
 * so rather than presenting a partial list as complete.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { buttonVariants } from "@org/ui/components/button";
import { Link } from "@tanstack/react-router";
import { ListTodoIcon } from "lucide-react";

import type { OverviewAssignmentList } from "./api";
import { BentoCard } from "./bento";
import { CardEmpty } from "./card-empty";
import { MilestoneWorkRow } from "./milestone-work-row";

export function MyWorkCard({
	orgSlug,
	today,
	assignments,
	className,
}: {
	orgSlug: string;
	today: string;
	assignments: OverviewAssignmentList;
	className?: string;
}) {
	const items = assignments.items;

	return (
		<BentoCard
			title="My work"
			icon={ListTodoIcon}
			badge={assignments.total > 0 ? assignments.total : undefined}
			className={className}
			padded={false}
		>
			{items.length === 0 ? (
				<div className="flex h-full items-center justify-center p-4">
					<CardEmpty
						icon={ListTodoIcon}
						title="Nothing assigned to you right now."
						description="Open a project to see the milestones and who is working on them."
						action={
							<Link
								to="/$orgSlug/projects"
								params={{ orgSlug }}
								className={buttonVariants({ variant: "outline", size: "sm" })}
							>
								Browse projects
							</Link>
						}
					/>
				</div>
			) : (
				<>
					<ul className="flex flex-col divide-y divide-app-border">
						{items.map((assignment) => (
							<li key={assignment.id}>
								<MilestoneWorkRow
									orgSlug={orgSlug}
									milestone={assignment}
									today={today}
								/>
							</li>
						))}
					</ul>

					{assignments.hasMore && (
						<p className="border-t border-app-border px-4 py-2 text-xs text-app-text-muted">
							Showing your {items.length} most urgent assignments.
						</p>
					)}
				</>
			)}
		</BentoCard>
	);
}
