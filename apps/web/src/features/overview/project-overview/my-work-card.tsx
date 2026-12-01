/**
 * The viewer's own milestones inside this project.
 *
 * Why separate from the dashboard card: a person working across several
 * projects still wants the project scoped answer when they open one project.
 *
 * The card has a fixed height in the bento, so the list scrolls inside it. The
 * header link opens the full milestone list when the reader wants the complete
 * picture.
 *
 * Used by: `project-overview.tsx`.
 */

import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ListTodoIcon } from "lucide-react";

import type { ProjectOverviewResponse } from "../api";
import { BentoCard, CARD_ACTION_CLASS } from "../bento";
import { CardEmpty } from "../card-empty";
import { MilestoneWorkRow } from "../milestone-work-row";

export function ProjectMyWorkCard({
	orgSlug,
	projectSlug,
	today,
	myMilestones,
	className,
}: {
	orgSlug: string;
	projectSlug: string;
	today: string;
	myMilestones: ProjectOverviewResponse["myMilestones"];
	className?: string;
}) {
	const items = myMilestones.items;

	return (
		<BentoCard
			title="My work here"
			icon={ListTodoIcon}
			badge={myMilestones.total > 0 ? myMilestones.total : undefined}
			action={
				<Link
					to="/$orgSlug/projects/$projectSlug/milestones"
					params={{ orgSlug, projectSlug }}
					className={CARD_ACTION_CLASS}
				>
					Milestones
				</Link>
			}
			className={cn(className, items.length === 0 && "self-start")}
			padded={false}
			bodyClassName="max-h-64"
			footer={
				items.length > 0 && myMilestones.hasMore
					? `Showing ${items.length} of ${myMilestones.total} most urgent milestones.`
					: undefined
			}
		>
			{items.length === 0 ? (
				<div className="flex h-full items-center justify-center p-4">
					<CardEmpty
						icon={ListTodoIcon}
						title="Nothing assigned to you here."
						description="Milestones assigned to you in this project will appear here."
					/>
				</div>
			) : (
				<ul className="flex flex-col divide-y divide-app-border">
					{items.map((milestone) => (
						<li key={milestone.id}>
							<MilestoneWorkRow
								orgSlug={orgSlug}
								milestone={{ ...milestone, projectSlug }}
								today={today}
								showProject={false}
							/>
						</li>
					))}
				</ul>
			)}
		</BentoCard>
	);
}
