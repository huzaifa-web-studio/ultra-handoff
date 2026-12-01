"use client";

/**
 * One status column on the milestone board.
 *
 * Why the whole column is the drop target: dragging only changes the status, so
 * the column is the only meaningful destination. Highlighting the column and
 * showing a drop slot says exactly where the card will land, without promising
 * an ordering inside the column that the product does not store.
 *
 * A capped column says so and links to the filtered list. That is the honest
 * alternative to silently truncating a long history.
 *
 * Used by: `board-view.tsx`.
 */

import { useDroppable } from "@dnd-kit/core";
import { Button } from "@org/ui/components/button";
import { cn } from "cn";

import type { MilestoneBoardColumn, MilestoneSummary } from "../api";
import {
	MILESTONE_STATUS_ICONS,
	MILESTONE_STATUS_SURFACE_CLASSES,
	MILESTONE_STATUS_TEXT_CLASSES,
} from "../milestone-status-style";
import type { MilestoneStatus } from "../schema";
import { BoardCard } from "./board-card";
import { boardColumnLabel, columnDroppableId } from "./constants";

export function BoardColumnView({
	column,
	selectedId,
	canDrag,
	onSelect,
	onMove,
	onShowAll,
	registerCardRef,
}: {
	column: MilestoneBoardColumn;
	selectedId: string | null;
	canDrag: boolean;
	onSelect: (milestoneId: string) => void;
	onMove: (milestone: MilestoneSummary, status: MilestoneStatus) => void;
	onShowAll: (status: MilestoneStatus) => void;
	registerCardRef: (id: string, element: HTMLButtonElement | null) => void;
}) {
	const { setNodeRef, isOver } = useDroppable({
		id: columnDroppableId(column.status),
		data: { status: column.status },
	});

	const Icon = MILESTONE_STATUS_ICONS[column.status];
	const label = boardColumnLabel(column.status);

	return (
		<section
			aria-label={`${label} column`}
			className={cn(
				"flex h-full w-72 shrink-0 flex-col border border-app-border",
				MILESTONE_STATUS_SURFACE_CLASSES[column.status],
			)}
		>
			<header
				className={cn(
					"flex shrink-0 items-center justify-between gap-2 border-b border-app-border px-3 py-2",
					MILESTONE_STATUS_SURFACE_CLASSES[column.status],
				)}
			>
				<h3
					className={cn(
						"flex min-w-0 items-center gap-2 text-sm font-semibold",
						MILESTONE_STATUS_TEXT_CLASSES[column.status],
					)}
				>
					<Icon className="size-3.5 shrink-0" aria-hidden />
					<span className="truncate">{label}</span>
				</h3>
				<span className="shrink-0 text-xs text-app-text-muted">
					{column.total}
				</span>
			</header>

			<div
				ref={setNodeRef}
				className={cn(
					"flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 transition-colors",
					isOver && "bg-app-selected",
				)}
			>
				{isOver && (
					<div className="border border-dashed border-app-focus p-3 text-center text-xs font-medium text-app-text">
						Drop here to move to {label}
					</div>
				)}

				{column.items.map((milestone) => (
					<BoardCard
						key={milestone.id}
						milestone={milestone}
						selected={milestone.id === selectedId}
						canDrag={canDrag}
						onSelect={() => onSelect(milestone.id)}
						onMove={(status) => onMove(milestone, status)}
						cardRef={(element) => registerCardRef(milestone.id, element)}
					/>
				))}

				{column.items.length === 0 && !isOver && (
					<p className="px-2 py-6 text-center text-xs text-app-text-muted">
						No milestones
					</p>
				)}

				{column.hasMore && (
					<Button
						size="xs"
						variant="ghost"
						className="w-full"
						onPress={() => onShowAll(column.status)}
					>
						View all {column.total}
					</Button>
				)}
			</div>
		</section>
	);
}
