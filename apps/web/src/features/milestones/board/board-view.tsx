"use client";

/**
 * The milestone board.
 *
 * Why dnd-kit: the board needs a real drag overlay, a drop target that can be
 * read back as a status, and pointer behaviour that does not fight a click. The
 * editor already uses react-dnd through Plate's DnD plugin, and the two
 * libraries coexist because each owns its own provider and its own surface.
 *
 * A drag only changes status. Reordering inside a column is not persisted by the
 * product, so the column is the drop target and the card re-sorts by the active
 * sort after it lands. That is why the board shows a column highlight and a
 * drop slot instead of a fake gap between cards.
 *
 * The move menu on every card is the single pointer and keyboard alternative to
 * dragging, which WCAG 2.2 requires.
 *
 * Used by: `milestone-page.tsx`.
 */

import {
	closestCorners,
	DndContext,
	type DragEndEvent,
	DragOverlay,
	type DragStartEvent,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { useMemo, useState } from "react";

import type { MilestoneBoardColumn, MilestoneSummary } from "../api";
import type { MilestoneStatus } from "../schema";
import { BoardCardPreview } from "./board-card";
import { BoardColumnView } from "./board-column";
import { statusFromDroppableId } from "./constants";

export function MilestoneBoardView({
	columns,
	selectedId,
	canDrag,
	onSelect,
	onMove,
	onShowAll,
	registerCardRef,
}: {
	columns: MilestoneBoardColumn[];
	selectedId: string | null;
	canDrag: boolean;
	onSelect: (milestoneId: string) => void;
	onMove: (milestone: MilestoneSummary, status: MilestoneStatus) => void;
	/** Switch to the list filtered by one status when a column is capped. */
	onShowAll: (status: MilestoneStatus) => void;
	registerCardRef: (id: string, element: HTMLButtonElement | null) => void;
}) {
	const [activeId, setActiveId] = useState<string | null>(null);

	/*
	 * The activation distance is what keeps a click a click. Without it, a tiny
	 * pointer movement while pressing a card would start a drag and swallow the
	 * open action.
	 */
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
	);

	const activeMilestone = useMemo(() => {
		if (!activeId) return null;

		for (const column of columns) {
			const found = column.items.find((item) => item.id === activeId);
			if (found) return found;
		}

		return null;
	}, [activeId, columns]);

	function handleDragStart(event: DragStartEvent) {
		setActiveId(String(event.active.id));
	}

	function handleDragEnd(event: DragEndEvent) {
		const moving = activeMilestone;

		if (!event.over || !moving) {
			setActiveId(null);
			return;
		}

		const target = statusFromDroppableId(String(event.over.id));

		// Dropping back into the same column is a no-op, not a request.
		if (!target || target === moving.status) {
			setActiveId(null);
			return;
		}

		onMove(moving, target);

		/*
		 * Keep the overlay for one frame after the optimistic move. The cache
		 * update is what puts the card in its new column, and it lands a
		 * microtask after this handler. Clearing the overlay immediately would
		 * remove it before that render, so the card would flash back in the
		 * source column for a frame.
		 */
		requestAnimationFrame(() => setActiveId(null));
	}

	return (
		<DndContext
			sensors={sensors}
			collisionDetection={closestCorners}
			onDragStart={handleDragStart}
			onDragEnd={handleDragEnd}
			onDragCancel={() => setActiveId(null)}
			/*
			 * Auto-scroll is deliberately gentle. The defaults are fast enough to
			 * overshoot a column, and CSS scroll snap used to turn each automatic
			 * step into a jump to the end of the board. The container no longer
			 * snaps, and these values move a few dozen pixels per tick so a card
			 * can be dragged across several columns without losing the target.
			 */
			autoScroll={{
				acceleration: 5,
				interval: 5,
				threshold: { x: 0.1, y: 0.1 },
			}}
		>
			<div className="flex h-full min-h-0 w-full min-w-0 gap-3 overflow-x-auto overscroll-x-contain pb-2">
				{columns.map((column) => (
					<BoardColumnView
						key={column.status}
						column={column}
						selectedId={selectedId}
						canDrag={canDrag}
						onSelect={onSelect}
						onMove={onMove}
						onShowAll={onShowAll}
						registerCardRef={registerCardRef}
					/>
				))}
			</div>

			{/*
			 * No drop animation on purpose. The card is removed from its source
			 * column and inserted into the target column on drop, so dnd-kit
			 * would animate the overlay back to the rect the card occupied when
			 * the drag started. That reads as "the card went back", even though
			 * the move succeeded. Without it the card simply appears in its new
			 * column.
			 */}
			<DragOverlay dropAnimation={null}>
				{activeMilestone ? (
					<BoardCardPreview milestone={activeMilestone} />
				) : null}
			</DragOverlay>
		</DndContext>
	);
}
