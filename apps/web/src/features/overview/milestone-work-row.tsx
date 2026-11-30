/**
 * One milestone row used by both "My work" cards.
 *
 * Why one component: the dashboard lists assignments across projects, and the
 * project Overview lists them inside one project. The only difference is
 * whether the project name is shown, so a single row keeps the status, due date
 * and link behaviour identical on both surfaces.
 *
 * The row is a link to the milestone itself. Nested actions are deliberately
 * absent, so the whole row is one predictable target.
 *
 * Used by: `my-work-card.tsx` (dashboard and project).
 */

import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CalendarIcon } from "lucide-react";

import { MilestoneStatusBadge } from "#/features/milestones/milestone-status-badge";
import {
	describeDueDate,
	isMilestoneOverdue,
	type MilestoneStatus,
} from "#/features/milestones/schema";

/** The fields the row needs from an assignment or a milestone summary. */
export type WorkRowMilestone = {
	id: string;
	title: string;
	status: MilestoneStatus;
	dueDate: string | null;
	/** Shown when the row is not already inside the project. */
	projectName?: string;
	projectSlug: string;
};

export function MilestoneWorkRow({
	orgSlug,
	milestone,
	today,
	showProject = true,
}: {
	orgSlug: string;
	milestone: WorkRowMilestone;
	today: string;
	showProject?: boolean;
}) {
	const overdue = isMilestoneOverdue(
		milestone.dueDate,
		milestone.status,
		today,
	);

	return (
		<Link
			to="/$orgSlug/projects/$projectSlug/milestones"
			params={{
				orgSlug,
				projectSlug: milestone.projectSlug,
			}}
			search={{ milestone: milestone.id }}
			className="flex min-w-0 flex-col gap-1.5 px-4 py-3 transition-colors hover:bg-app-panel-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-app-focus"
		>
			<span
				className="min-w-0 truncate text-sm font-medium text-app-text"
				title={milestone.title}
			>
				{milestone.title}
			</span>

			<span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
				<MilestoneStatusBadge status={milestone.status} />
				{showProject && milestone.projectName && (
					<span
						className="min-w-0 max-w-48 truncate text-app-text-muted"
						title={milestone.projectName}
					>
						{milestone.projectName}
					</span>
				)}
				<span
					className={cn(
						"inline-flex items-center gap-1",
						overdue ? "font-medium text-danger" : "text-app-text-muted",
					)}
				>
					<CalendarIcon className="size-3 shrink-0" aria-hidden />
					{describeDueDate(milestone.dueDate, milestone.status, today)}
				</span>
			</span>
		</Link>
	);
}
