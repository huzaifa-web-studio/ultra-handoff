/**
 * The next milestones due across the workspace.
 *
 * Why this card: "My work" answers what is assigned to the viewer. This card
 * answers what is landing next across every project they can see, which is the
 * question an owner or a producer asks when planning the week.
 *
 * Undated milestones are excluded. They still appear in progress and in My
 * work, but they cannot be "upcoming".
 *
 * Used by: `dashboard-page.tsx`.
 */

import { Link } from "@tanstack/react-router";
import { CalendarClockIcon } from "lucide-react";

import type { OverviewUpcomingList } from "./api";
import { BentoCard, CARD_ACTION_CLASS } from "./bento";
import { CardEmpty } from "./card-empty";
import { MilestoneWorkRow } from "./milestone-work-row";

export function UpcomingCard({
	orgSlug,
	today,
	upcoming,
	className,
}: {
	orgSlug: string;
	today: string;
	upcoming: OverviewUpcomingList;
	className?: string;
}) {
	const { items, total, hasMore } = upcoming;

	return (
		<BentoCard
			title="Upcoming"
			icon={CalendarClockIcon}
			badge={total > 0 ? total : undefined}
			action={
				<Link
					to="/$orgSlug/projects"
					params={{ orgSlug }}
					className={CARD_ACTION_CLASS}
				>
					All projects
				</Link>
			}
			className={className}
			padded={false}
			footer={
				hasMore
					? `Showing the next ${items.length} of ${total} scheduled milestones.`
					: undefined
			}
		>
			{items.length === 0 ? (
				<div className="flex h-full items-center justify-center p-4">
					<CardEmpty
						icon={CalendarClockIcon}
						title="Nothing due soon."
						description="Milestones with a due date will appear here."
					/>
				</div>
			) : (
				<ul className="flex flex-col divide-y divide-app-border">
					{items.map((milestone) => (
						<li key={milestone.id}>
							<MilestoneWorkRow
								orgSlug={orgSlug}
								milestone={milestone}
								today={today}
							/>
						</li>
					))}
				</ul>
			)}
		</BentoCard>
	);
}
