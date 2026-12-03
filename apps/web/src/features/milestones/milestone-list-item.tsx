/**
 * One milestone card in the list pane.
 *
 * Why a card instead of a table row: the list is a vertical stream of work, not
 * a dense grid. Giving every milestone its own border and a gap to its
 * neighbours makes the title, due date and status easier to scan than a stack
 * of divider lines.
 *
 * Why a container with two controls instead of one button: the card selects the
 * milestone, and its status badge is also a control. A button cannot be nested
 * inside a button, so the card is a plain container with a real selection button
 * and a sibling status picker. Both stay keyboard reachable, and neither steals
 * the other's press.
 *
 * The selection button carries only what a person needs to decide what to open:
 * the title, its due date, the estimate and who owns it. The body lives in the
 * detail pane, not here.
 *
 * Used by: milestone-list-panel.tsx.
 */

import { cn } from "cn";
import { CalendarIcon, ClockIcon, LockIcon } from "lucide-react";
import type * as React from "react";

import type { MilestoneSummary } from "./api";
import { MilestoneAssigneeStack } from "./milestone-assignee-stack";
import { MilestoneMetaChips } from "./milestone-meta-chips";
import { MilestoneStatusSelect } from "./milestone-status-select";
import { MILESTONE_STATUS_SURFACE_CLASSES } from "./milestone-status-style";
import {
	describeDueDate,
	formatEstimate,
	isMilestoneOverdue,
	type MilestoneStatus,
} from "./schema";

export function MilestoneListItem({
	milestone,
	selected,
	onSelect,
	onChangeStatus,
	canWrite,
	isStatusPending,
	buttonRef,
}: {
	milestone: MilestoneSummary;
	selected: boolean;
	onSelect: () => void;
	onChangeStatus: (status: MilestoneStatus) => void;
	/** Read only viewers keep the badge as a label, with no picker. */
	canWrite: boolean;
	/** True while this row's status request is in flight. */
	isStatusPending: boolean;
	buttonRef?: React.Ref<HTMLButtonElement>;
}) {
	const overdue = isMilestoneOverdue(milestone.dueDate, milestone.status);
	const locked = milestone.lockedAt !== null;

	return (
		<div
			className={cn(
				"relative border transition-colors",
				selected
					? "border-app-focus bg-app-selected"
					: cn(
							"border-app-border hover:border-app-border-strong",
							MILESTONE_STATUS_SURFACE_CLASSES[milestone.status],
						),
			)}
		>
			<button
				ref={buttonRef}
				type="button"
				aria-current={selected ? "true" : undefined}
				onClick={onSelect}
				className="flex w-full cursor-pointer flex-col gap-2 p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
			>
				<MilestoneMetaChips
					milestone={milestone}
					maxTags={3}
					className="mb-1 pr-16 sm:pr-40"
				/>

				{/*
				 * The right padding keeps the title clear of the status control.
				 * At `sm` and up the widest badge ("In development") is 148 px
				 * plus its 8 px inset, so 160 px (pr-40) leaves real clearance.
				 * On a phone the badge is icon only and pr-16 is enough.
				 */}
				<span className="line-clamp-2 pr-16 text-sm font-medium text-app-text sm:pr-40">
					{milestone.title}
				</span>

				<span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-app-text-muted">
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

					<span className="ml-auto">
						{/*
						 * Non-interactive on purpose: this stack sits inside the
						 * selection button, and a profile link inside a button is
						 * invalid nesting. The detail pane owns the interactive
						 * avatars.
						 */}
						<MilestoneAssigneeStack
							assignees={milestone.assignees}
							interactive={false}
						/>
					</span>
				</span>
			</button>

			<div className="absolute top-2 right-2">
				<MilestoneStatusSelect
					status={milestone.status}
					onChange={onChangeStatus}
					readOnly={!canWrite}
					variant="badge"
					isDisabled={isStatusPending}
				/>
			</div>
		</div>
	);
}
