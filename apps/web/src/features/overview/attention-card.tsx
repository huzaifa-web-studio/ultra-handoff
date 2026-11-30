/**
 * The "needs attention" summary.
 *
 * Why a summary instead of a second list: My work already lists the rows. This
 * card answers "how much is there" at a glance, with four facts that each have
 * a different owner and tone. Overdue and blocked are the viewer's own work,
 * while review and change requests are the project's shared queue.
 *
 * Every tile links to the projects page, which is the only cross project
 * surface today. The tile text names the count, so colour is never the only
 * signal.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { Link } from "@tanstack/react-router";
import {
	CalendarClockIcon,
	CircleCheckIcon,
	EyeIcon,
	GitPullRequestIcon,
	type LucideIcon,
	OctagonAlertIcon,
} from "lucide-react";

import type { WorkspaceOverviewResponse } from "./api";
import { BentoCard } from "./bento";
import { CardEmpty } from "./card-empty";
import { StatTile, type StatTone } from "./stat-tile";

type AttentionTile = {
	key: string;
	label: string;
	value: number;
	hint: string;
	icon: LucideIcon;
	tone: StatTone;
};

export function AttentionCard({
	orgSlug,
	counts,
	className,
}: {
	orgSlug: string;
	counts: WorkspaceOverviewResponse["counts"];
	className?: string;
}) {
	const tiles: AttentionTile[] = [
		{
			key: "overdue",
			label: "Overdue",
			value: counts.mine.overdue,
			hint: "Assigned to you",
			icon: CalendarClockIcon,
			tone: "danger",
		},
		{
			key: "blocked",
			label: "Blocked",
			value: counts.mine.blocked,
			hint: "Assigned to you",
			icon: OctagonAlertIcon,
			tone: "danger",
		},
		{
			key: "in-review",
			label: "In review",
			value: counts.milestones.inReview,
			hint: "Waiting for a decision",
			icon: EyeIcon,
			tone: "info",
		},
		{
			key: "changes",
			label: "Changes",
			value: counts.changeRequests.open,
			hint: "Open change requests",
			icon: GitPullRequestIcon,
			tone: "warning",
		},
	];

	const total = tiles.reduce((sum, tile) => sum + tile.value, 0);

	return (
		<BentoCard title="Needs attention" icon={EyeIcon} className={className}>
			{total === 0 ? (
				<div className="flex h-full items-center justify-center">
					<CardEmpty
						icon={CircleCheckIcon}
						iconClassName="size-6 text-success"
						title="All clear."
						description="Nothing needs your attention right now."
					/>
				</div>
			) : (
				<div className="grid h-full auto-rows-fr grid-cols-2 gap-3">
					{tiles.map((tile) => (
						<Link
							key={tile.key}
							to="/$orgSlug/projects"
							params={{ orgSlug }}
							className="group block min-h-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
						>
							<StatTile
								icon={tile.icon}
								label={tile.label}
								value={tile.value}
								hint={tile.hint}
								tone={tile.tone}
								className="h-full transition-colors group-hover:bg-app-panel"
							/>
						</Link>
					))}
				</div>
			)}
		</BentoCard>
	);
}
