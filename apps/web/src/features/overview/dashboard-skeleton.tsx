/**
 * Dashboard loading skeleton.
 *
 * Why it mirrors the real grid: the header renders from the session, so the only
 * thing loading is the cards. Matching the card titles, spans and row heights
 * means the page does not jump when the data arrives.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { Skeleton } from "@org/ui/components/skeleton";
import {
	BellIcon,
	CalendarClockIcon,
	EyeIcon,
	ListTodoIcon,
	MessageSquareIcon,
	UsersIcon,
} from "lucide-react";

import { BentoCard, BentoGrid } from "./bento";
import { DASHBOARD_SPAN } from "./spans";

/** Stable keys for the static placeholder rows. */
const SKELETON_ROWS = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

/** One placeholder row inside a list card. */
function RowSkeleton() {
	return (
		<div className="flex flex-col gap-2 px-4 py-3">
			<Skeleton className="h-4 w-2/3" />
			<Skeleton className="h-3 w-1/2" />
		</div>
	);
}

export function DashboardSkeleton() {
	return (
		<div aria-busy="true">
			<output className="sr-only">Loading your overview.</output>

			<BentoGrid>
				<BentoCard
					title="My work"
					icon={ListTodoIcon}
					className={DASHBOARD_SPAN.myWork}
					padded={false}
				>
					<div className="flex flex-col divide-y divide-app-border">
						{SKELETON_ROWS.map((key) => (
							<RowSkeleton key={key} />
						))}
					</div>
				</BentoCard>

				<BentoCard
					title="Needs attention"
					icon={EyeIcon}
					className={DASHBOARD_SPAN.attention}
				>
					<div className="grid h-full auto-rows-fr grid-cols-2 gap-3">
						{SKELETON_ROWS.slice(0, 4).map((key) => (
							<Skeleton key={key} className="h-full w-full" />
						))}
					</div>
				</BentoCard>

				<BentoCard
					title="Recent activity"
					icon={BellIcon}
					className={DASHBOARD_SPAN.activity}
					padded={false}
				>
					<div className="flex flex-col divide-y divide-app-border">
						{SKELETON_ROWS.slice(0, 3).map((key) => (
							<RowSkeleton key={key} />
						))}
					</div>
				</BentoCard>

				<BentoCard
					title="Your projects"
					icon={UsersIcon}
					className={DASHBOARD_SPAN.projects}
				>
					<div className="grid gap-3 xl:grid-cols-2">
						{SKELETON_ROWS.map((key) => (
							<Skeleton key={key} className="h-36 w-full" />
						))}
					</div>
				</BentoCard>

				<BentoCard
					title="Upcoming"
					icon={CalendarClockIcon}
					className={DASHBOARD_SPAN.upcoming}
					padded={false}
				>
					<div className="flex flex-col divide-y divide-app-border">
						{SKELETON_ROWS.slice(0, 4).map((key) => (
							<RowSkeleton key={key} />
						))}
					</div>
				</BentoCard>

				<BentoCard
					title="Messages"
					icon={MessageSquareIcon}
					className={DASHBOARD_SPAN.messages}
				>
					<div className="flex h-full flex-col justify-between gap-3">
						<Skeleton className="h-10 w-20" />
						<Skeleton className="h-4 w-2/3" />
						<Skeleton className="h-4 w-1/2" />
					</div>
				</BentoCard>
			</BentoGrid>
		</div>
	);
}
