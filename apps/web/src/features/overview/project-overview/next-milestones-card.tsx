/**
 * The next scheduled milestones in the project.
 *
 * Why due date order: the Overview tab answers "what is coming", and an
 * undated milestone cannot answer that. Undated work still appears in progress
 * and in the viewer's own list.
 *
 * Used by: `project-overview.tsx`.
 */

import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CalendarClockIcon } from "lucide-react";

import type { ProjectOverviewResponse } from "../api";
import { BentoCard, CARD_ACTION_CLASS } from "../bento";
import { CardEmpty } from "../card-empty";
import { MilestoneWorkRow } from "../milestone-work-row";

export function NextMilestonesCard({
	orgSlug,
	projectSlug,
	milestones,
	today,
	className,
}: {
	orgSlug: string;
	projectSlug: string;
	milestones: ProjectOverviewResponse["nextMilestones"];
	today: string;
	className?: string;
}) {
	return (
		<BentoCard
			title="Next up"
			icon={CalendarClockIcon}
			badge={milestones.length > 0 ? milestones.length : undefined}
			action={
				<Link
					to="/$orgSlug/projects/$projectSlug/milestones"
					params={{ orgSlug, projectSlug }}
					className={CARD_ACTION_CLASS}
				>
					Milestones
				</Link>
			}
			className={cn(className, milestones.length === 0 && "self-start")}
			padded={false}
			bodyClassName="max-h-64"
		>
			{milestones.length === 0 ? (
				<div className="flex h-full items-center justify-center p-4">
					<CardEmpty
						icon={CalendarClockIcon}
						title="No scheduled milestones."
						description="Milestones with a due date will appear here in order."
					/>
				</div>
			) : (
				<ul className="flex flex-col divide-y divide-app-border">
					{milestones.map((milestone) => (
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
