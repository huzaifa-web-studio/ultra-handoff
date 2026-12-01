"use client";

/**
 * The milestone list pane.
 *
 * Why its own component: the list is the left hand side of the split view and
 * the whole screen on a phone. The toolbar lives above both views now, so this
 * pane owns only the rows and their states.
 *
 * Why the rows are grouped by status: a flat list mixes a blocked item with a
 * done one and hides the shape of the work. Grouping keeps the board's status
 * order in a vertical list, with a sticky header per status and the status
 * total from the API. Sorting and paging still come from the server; this pane
 * only arranges the rows it already received.
 *
 * Filtering is server side in `milestone-page.tsx`. This pane receives the rows
 * that already matched, so it never decides what to show from a partial page.
 *
 * Used by: milestone-page.tsx.
 */

import { Button } from "@org/ui/components/button";
import { ScrollArea } from "@org/ui/components/scroll-area";
import { cn } from "cn";
import { PlusIcon } from "lucide-react";

import { useProjectActions } from "#/features/projects/project-actions";
import type { MilestoneCounts, MilestoneSummary } from "./api";
import { MILESTONE_STATUS_COUNT_KEYS } from "./cache";
import { MilestoneListItem } from "./milestone-list-item";
import {
	MILESTONE_STATUS_ICONS,
	MILESTONE_STATUS_TEXT_CLASSES,
} from "./milestone-status-style";
import {
	MILESTONE_STATUS_LABELS,
	MILESTONE_STATUSES,
	type MilestoneStatus,
} from "./schema";

export function MilestoneListPanel({
	milestones,
	counts,
	isPending,
	isError,
	errorMessage,
	hasNextPage,
	isFetchingNextPage,
	onLoadMore,
	onRetry,
	selectedId,
	onSelect,
	canWrite,
	hasFilters,
	noMilestonesAtAll,
	onChangeStatus,
	isStatusPendingFor,
	registerRowRef,
}: {
	milestones: MilestoneSummary[];
	/** Per status totals for the current filters, used by the group headers. */
	counts: MilestoneCounts | null;
	isPending: boolean;
	isError: boolean;
	errorMessage: string | null;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	onLoadMore: () => void;
	onRetry: () => void;
	selectedId: string | null;
	onSelect: (id: string) => void;
	canWrite: boolean;
	/** True when the toolbar has narrowed the work. */
	hasFilters: boolean;
	/** True when the project has no milestones at all, ignoring filters. */
	noMilestonesAtAll: boolean;
	onChangeStatus: (
		milestoneId: string,
		title: string,
		status: MilestoneStatus,
	) => void;
	isStatusPendingFor: (milestoneId: string) => boolean;
	registerRowRef: (id: string, element: HTMLButtonElement | null) => void;
}) {
	const { openCreateMilestone } = useProjectActions();

	// The API returns one ordered page across every status. Grouping happens
	// here, so the order inside each group is exactly the order the API chose.
	const groups = MILESTONE_STATUSES.map((status) => ({
		status,
		items: milestones.filter((milestone) => milestone.status === status),
	})).filter((group) => group.items.length > 0);

	return (
		<section
			aria-label="Milestones"
			className="flex h-full min-h-0 flex-col border border-app-border bg-app-panel"
		>
			<ScrollArea className="min-h-0 flex-1 overscroll-contain">
				{isPending ? (
					<div className="flex flex-col gap-2 p-3">
						{["a", "b", "c", "d", "e"].map((row) => (
							<div
								key={row}
								className="h-16 animate-pulse bg-app-panel-subtle"
							/>
						))}
					</div>
				) : isError ? (
					<div role="alert" className="flex flex-col gap-3 p-4">
						<p className="text-sm text-danger">
							{errorMessage ?? "Could not load the milestones."}
						</p>
						<Button size="sm" variant="outline" onPress={onRetry}>
							Try again
						</Button>
					</div>
				) : milestones.length === 0 ? (
					<div className="flex flex-col items-center gap-2 p-8 text-center">
						<p className="text-sm font-medium text-app-text">
							{noMilestonesAtAll
								? "No milestones yet"
								: "No milestones match these filters"}
						</p>
						<p className="text-xs text-app-text-muted">
							{noMilestonesAtAll
								? "Break the work into small, checkable pieces so everyone knows what is next."
								: "Try a different status, assignee or due date, or clear the search."}
						</p>

						{noMilestonesAtAll && canWrite ? (
							<Button size="sm" onPress={openCreateMilestone}>
								<PlusIcon aria-hidden />
								Create the first milestone
							</Button>
						) : (
							hasFilters && (
								<p className="text-xs text-app-text-muted">
									Use Clear filters above to see everything again.
								</p>
							)
						)}
					</div>
				) : (
					<>
						{groups.map((group) => {
							const Icon = MILESTONE_STATUS_ICONS[group.status];
							const label = MILESTONE_STATUS_LABELS[group.status];
							const loaded = group.items.length;
							const total = counts
								? counts[MILESTONE_STATUS_COUNT_KEYS[group.status]]
								: loaded;

							return (
								<section key={group.status} aria-label={`${label} milestones`}>
									{/*
									 * A sticky header keeps the status visible while its
									 * rows scroll. The count uses the API total, so a
									 * partially loaded group says "3 of 8" instead of
									 * pretending the page is the whole group.
									 */}
									<div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-app-border bg-app-panel px-4 py-2">
										<h3
											className={cn(
												"flex min-w-0 items-center gap-2 text-xs font-semibold tracking-wider uppercase",
												MILESTONE_STATUS_TEXT_CLASSES[group.status],
											)}
										>
											<Icon className="size-3.5 shrink-0" aria-hidden />
											<span className="truncate">{label}</span>
										</h3>
										<span className="shrink-0 text-xs text-app-text-muted">
											{loaded < total ? `${loaded} of ${total}` : total}
										</span>
									</div>

									<ul className="flex flex-col divide-y divide-app-border">
										{group.items.map((milestone) => (
											<li key={milestone.id}>
												<MilestoneListItem
													milestone={milestone}
													selected={milestone.id === selectedId}
													onSelect={() => onSelect(milestone.id)}
													canWrite={canWrite}
													onChangeStatus={(status) =>
														onChangeStatus(
															milestone.id,
															milestone.title,
															status,
														)
													}
													isStatusPending={isStatusPendingFor(milestone.id)}
													buttonRef={(element: HTMLButtonElement | null) =>
														registerRowRef(milestone.id, element)
													}
												/>
											</li>
										))}
									</ul>
								</section>
							);
						})}

						{hasNextPage && (
							<div className="p-3">
								<Button
									size="sm"
									variant="ghost"
									className="w-full"
									loading={isFetchingNextPage}
									onPress={onLoadMore}
								>
									Load more
								</Button>
							</div>
						)}
					</>
				)}
			</ScrollArea>
		</section>
	);
}
