"use client";

/**
 * One milestone card on the board.
 *
 * Why the card is not a single button: it carries three controls (open the
 * milestone, start a drag, open the move menu) and a button cannot contain
 * another button. The body is a real button, the actions are siblings, and
 * every one stays keyboard reachable.
 *
 * The move menu is the accessible and touch friendly alternative to dragging.
 * WCAG 2.2 requires a single pointer alternative for a drag operation, and a
 * menu is clearer than a keyboard drag that has to cross columns.
 *
 * Used by: `board-column.tsx` and the drag overlay in `board-view.tsx`.
 */

import { useDraggable } from "@dnd-kit/core";
import { Button } from "@org/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@org/ui/components/dropdown-menu";
import { cn } from "cn";
import {
	ArrowRightLeftIcon,
	CalendarIcon,
	ClockIcon,
	GripVerticalIcon,
	LockIcon,
} from "lucide-react";

import type { MilestoneSummary } from "../api";
import { MilestoneAssigneeStack } from "../milestone-assignee-stack";
import { MilestoneMetaChips } from "../milestone-meta-chips";
import {
	MILESTONE_STATUS_ICONS,
	MILESTONE_STATUS_TEXT_CLASSES,
} from "../milestone-status-style";
import {
	describeDueDate,
	formatEstimate,
	isMilestoneOverdue,
	MILESTONE_STATUSES,
	type MilestoneStatus,
	milestoneStatusLabel,
} from "../schema";

/**
 * The card body, shared by the live card and the drag preview.
 *
 * Keeping one body means the thing under the pointer and the thing in the
 * overlay can never look different.
 */
function BoardCardBody({ milestone }: { milestone: MilestoneSummary }) {
	const overdue = isMilestoneOverdue(milestone.dueDate, milestone.status);
	const locked = milestone.lockedAt !== null;

	return (
		<>
			<span
				className={cn(
					"mb-2 block h-0.5 w-full bg-current",
					MILESTONE_STATUS_TEXT_CLASSES[milestone.status],
				)}
				aria-hidden
			/>

			<MilestoneMetaChips
				milestone={milestone}
				maxTags={2}
				className="mb-1.5"
			/>

			<span className="line-clamp-3 text-sm font-medium text-app-text">
				{milestone.title}
			</span>

			<span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-app-text-muted">
				<span
					className={cn(
						"inline-flex items-center gap-1",
						overdue && "font-medium text-danger",
					)}
				>
					<CalendarIcon className="size-3" aria-hidden />
					{describeDueDate(milestone.dueDate, milestone.status)}
				</span>

				{milestone.estimateMinutes !== null && (
					<span className="inline-flex items-center gap-1">
						<ClockIcon className="size-3" aria-hidden />
						{formatEstimate(milestone.estimateMinutes)}
					</span>
				)}

				{locked && (
					<span className="inline-flex items-center gap-1 font-medium text-app-text">
						<LockIcon className="size-3" aria-hidden />
						Locked
					</span>
				)}

				{milestone.openChangeRequestCount > 0 && (
					<span className="inline-flex items-center gap-1 font-medium text-warning">
						{milestone.openChangeRequestCount} open
					</span>
				)}
			</span>

			<span className="mt-2 flex items-center justify-between gap-2">
				{/*
				 * Non-interactive on purpose: the card body is a button, so a
				 * profile link here would be nested interactive content. The
				 * detail sheet keeps the interactive avatars.
				 */}
				<MilestoneAssigneeStack
					assignees={milestone.assignees}
					interactive={false}
				/>
			</span>
		</>
	);
}

/** The floating preview shown while a card is being dragged. */
export function BoardCardPreview({
	milestone,
}: {
	milestone: MilestoneSummary;
}) {
	return (
		<div className="w-72 rotate-1 border border-app-border-strong bg-app-panel p-3 shadow-lg">
			<BoardCardBody milestone={milestone} />
		</div>
	);
}

export function BoardCard({
	milestone,
	selected,
	canDrag,
	onSelect,
	onMove,
	cardRef,
}: {
	milestone: MilestoneSummary;
	selected: boolean;
	/** False for a read only viewer or an archived project. */
	canDrag: boolean;
	onSelect: () => void;
	onMove: (status: MilestoneStatus) => void;
	cardRef?: (element: HTMLButtonElement | null) => void;
}) {
	const { listeners, setNodeRef, isDragging } = useDraggable({
		id: milestone.id,
		data: { status: milestone.status },
		disabled: !canDrag,
	});

	return (
		<article
			ref={setNodeRef}
			className={cn(
				"group relative border border-app-border bg-app-panel transition-colors",
				selected && "border-app-focus bg-app-selected",
				isDragging && "opacity-40",
			)}
		>
			<button
				ref={cardRef}
				type="button"
				aria-current={selected ? "true" : undefined}
				onClick={onSelect}
				className="flex w-full cursor-pointer flex-col p-3 pr-9 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
			>
				<BoardCardBody milestone={milestone} />
			</button>

			<div className="absolute top-1.5 right-1.5 flex flex-col gap-0.5">
				{canDrag && (
					<>
						{/*
						 * Pointer-only affordance. It is hidden from assistive
						 * technology on purpose: it has no keyboard action, and
						 * exposing a "Drag" button that cannot be operated from the
						 * keyboard is worse than hiding it. The Move menu below is
						 * the accessible and touch alternative.
						 */}
						<span
							aria-hidden="true"
							className="inline-flex size-7 cursor-grab items-center justify-center text-app-text-muted transition-colors hover:bg-app-selected active:cursor-grabbing"
							style={{ touchAction: "none" }}
							{...listeners}
						>
							<GripVerticalIcon className="size-3.5" aria-hidden />
						</span>

						<DropdownMenuTrigger>
							<Button
								variant="ghost"
								size="icon-xs"
								aria-label={`Move ${milestone.title}`}
								className="text-app-text-muted"
							>
								<ArrowRightLeftIcon className="size-3.5" aria-hidden />
							</Button>
							<DropdownMenu>
								<DropdownMenuLabel>Move to</DropdownMenuLabel>
								{MILESTONE_STATUSES.map((status) => {
									const Icon = MILESTONE_STATUS_ICONS[status];

									return (
										<DropdownMenuItem
											key={status}
											className="cursor-pointer"
											isDisabled={status === milestone.status}
											onAction={() => onMove(status)}
										>
											<Icon aria-hidden />
											{milestoneStatusLabel(status)}
										</DropdownMenuItem>
									);
								})}
							</DropdownMenu>
						</DropdownMenuTrigger>
					</>
				)}
			</div>
		</article>
	);
}
