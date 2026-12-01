/**
 * Project overview loading placeholders.
 *
 * Why per card: the Team and details cards can render immediately from the
 * cached workspace query, so only the four data cards need a skeleton. Matching
 * their spans keeps the grid stable when the data arrives.
 *
 * Used by: `project-overview.tsx`.
 */

import { Skeleton } from "@org/ui/components/skeleton";
import { ChartNoAxesColumnIcon, type LucideIcon } from "lucide-react";

import { BentoCard } from "../bento";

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

export function ProgressCardSkeleton({ className }: { className?: string }) {
	return (
		<BentoCard
			title="Delivery progress"
			icon={ChartNoAxesColumnIcon}
			className={className}
		>
			<div className="flex h-full flex-col gap-3">
				<Skeleton className="h-8 w-24" />
				<Skeleton className="h-2 w-full" />
				<div className="grid grid-cols-2 gap-1.5">
					{SKELETON_ROWS.slice(0, 4).map((key) => (
						<Skeleton key={key} className="h-3 w-full" />
					))}
				</div>
			</div>
		</BentoCard>
	);
}

export function ListCardSkeleton({
	title,
	icon,
	rows = 4,
	className,
}: {
	title: string;
	icon: LucideIcon;
	rows?: number;
	className?: string;
}) {
	return (
		<BentoCard
			title={title}
			icon={icon}
			className={className}
			padded={false}
			bodyClassName="max-h-64"
		>
			<div className="flex flex-col divide-y divide-app-border">
				{SKELETON_ROWS.slice(0, rows).map((key) => (
					<RowSkeleton key={key} />
				))}
			</div>
		</BentoCard>
	);
}
