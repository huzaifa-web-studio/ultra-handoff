"use client";

/**
 * The milestones tab.
 *
 * Why this component owns the layout: the milestone tab is the one surface in
 * the project that fills the viewport. It offers two views over the same work.
 *
 * - List: a resizable split with the rows on the left and the detail on the
 *   right. On a narrow screen the list takes the screen and the detail opens
 *   from the right as a sheet.
 * - Board: one column per status. Selecting a card opens the same detail in a
 *   right sheet, so the board keeps its width.
 *
 * Selection lives in the URL as `?milestone=<id>`, which gives deep links,
 * refresh survival, and, on a phone, the hardware back button closing the
 * detail sheet.
 *
 * Filters and the view are remembered per project, and every filter is server
 * side. The board is capped per column by the API, so a long project never
 * sends its whole history to the browser.
 *
 * The project is loaded through the same query the workspace already ran, so
 * this only reads the cached detail to get the members for the assignee filter
 * and the project id for the API paths.
 *
 * Used by: routes/_app/$orgSlug.projects.$projectSlug.milestones.tsx.
 */

import { Button } from "@org/ui/components/button";
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
	useDefaultLayout,
} from "@org/ui/components/resizable";
import { Sheet } from "@org/ui/components/sheet";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { HoverCardSuppressor } from "#/components/member-hover-card";
import { useProjectDetailBySlug } from "#/features/projects/hooks";
import { useProjectActions } from "#/features/projects/project-actions";
import { useDebouncedValue } from "#/hooks/use-debounced-value";
import { useMediaQuery } from "#/hooks/use-media-query";
import { MilestoneBoardView } from "./board/board-view";
import { milestonesKey, useMilestoneBoard, useMilestones } from "./hooks";
import { hasActiveFilters } from "./milestone-counts";
import { MilestoneDetailPanel } from "./milestone-detail-panel";
import {
	readMilestoneFilters,
	writeMilestoneFilters,
} from "./milestone-filter-memory";
import { MilestoneListPanel } from "./milestone-list-panel";
import { MilestoneStatusReasonDialog } from "./milestone-status-reason-dialog";
import { MilestoneToolbar } from "./milestone-toolbar";
import { useRealtimeMilestones } from "./realtime";
import {
	EMPTY_MILESTONE_FILTERS,
	MILESTONE_PAGE_SIZE,
	type MilestoneBoardFilters,
	type MilestoneDueFilter,
	type MilestoneFilters,
	type MilestoneLockedFilter,
	type MilestoneSort,
	type MilestoneStatus,
	type MilestoneStatusFilter,
	type MilestoneView,
} from "./schema";
import { forgetMilestone } from "./selection-memory";
import type { MilestoneTabKey } from "./tabs";
import { useMilestoneStatusChange } from "./use-milestone-status-change";

/** Selection setters supplied by the route, which owns the URL. */
export type MilestoneSelectionHandler = (
	id: string | null,
	options?: { replace?: boolean },
) => void;

export function MilestonePage({
	orgSlug,
	projectSlug,
	selectedId,
	selectedTab,
	onSelect,
	onTabChange,
}: {
	orgSlug: string;
	projectSlug: string;
	selectedId: string | null;
	selectedTab: MilestoneTabKey;
	onSelect: MilestoneSelectionHandler;
	onTabChange: (tab: MilestoneTabKey) => void;
}) {
	const projectQuery = useProjectDetailBySlug(orgSlug, projectSlug);
	const projectId = projectQuery.data?.project.id ?? "";
	const organizationId = projectQuery.data?.organizationId ?? "";
	const members = projectQuery.data?.members ?? [];

	const isDesktop = useMediaQuery("(min-width: 1024px)");
	const queryClient = useQueryClient();
	const { openCreateMilestone } = useProjectActions();

	// The remembered filters and view, read once per mounted project.
	const memory = useMemo(
		() => readMilestoneFilters(orgSlug, projectSlug),
		[orgSlug, projectSlug],
	);

	// Filters. The search input stays immediate while the request waits for the
	// debounced value, so typing never feels laggy.
	const [search, setSearch] = useState("");
	const debouncedSearch = useDebouncedValue(search, 300);
	const [status, setStatus] = useState<MilestoneStatusFilter>(
		memory.filters.status ?? EMPTY_MILESTONE_FILTERS.status,
	);
	const [sort, setSort] = useState<MilestoneSort>(
		memory.filters.sort ?? EMPTY_MILESTONE_FILTERS.sort,
	);
	const [direction, setDirection] = useState<"asc" | "desc">(
		memory.filters.direction ?? EMPTY_MILESTONE_FILTERS.direction,
	);
	const [assigneeUserIds, setAssigneeUserIds] = useState<string[]>(
		memory.filters.assigneeUserIds ?? [],
	);
	/*
	 * Assignee filter. The first visit to a project starts on the viewer's own
	 * work, which is the answer most people want when they open Milestones.
	 * Turning it off is remembered like every other filter. `readMilestoneFilters`
	 * returns `mine: true` for entries written before this default existed, so an
	 * old `false` does not silently opt the reader out again.
	 */
	const [mine, setMine] = useState(memory.filters.mine ?? true);
	const [due, setDue] = useState<MilestoneDueFilter>(
		memory.filters.due ?? EMPTY_MILESTONE_FILTERS.due,
	);
	const [locked, setLocked] = useState<MilestoneLockedFilter>(
		memory.filters.locked ?? EMPTY_MILESTONE_FILTERS.locked,
	);
	const [view, setView] = useState<MilestoneView>(memory.view);

	// Bumped by the external update banner to remount the detail pane. A
	// remount is the only reliable way to drop the editor draft and history.
	const [detailVersion, setDetailVersion] = useState(0);

	const filters = useMemo<MilestoneFilters>(
		() => ({
			search: debouncedSearch,
			status,
			sort,
			direction,
			pageSize: MILESTONE_PAGE_SIZE,
			assigneeUserIds,
			mine,
			due,
			locked,
		}),
		[
			debouncedSearch,
			status,
			sort,
			direction,
			assigneeUserIds,
			mine,
			due,
			locked,
		],
	);

	const boardFilters = useMemo<MilestoneBoardFilters>(
		() => ({ search: debouncedSearch, assigneeUserIds, mine, due, locked }),
		[debouncedSearch, assigneeUserIds, mine, due, locked],
	);

	// Only the active view fetches. A list reader does not pay for the board
	// request and a board reader does not page a list it cannot see.
	const listQuery = useMilestones(orgSlug, projectId, filters, view === "list");
	const boardQuery = useMilestoneBoard(
		orgSlug,
		projectId,
		boardFilters,
		view === "board",
	);

	// Remember the filters and the view so leaving the tab does not reset them.
	useEffect(() => {
		writeMilestoneFilters(orgSlug, projectSlug, filters, view);
	}, [orgSlug, projectSlug, filters, view]);

	/*
	 * One subscription for the list, the board and the open detail. A milestone
	 * deleted in another tab closes the pane instead of leaving a dead selection
	 * behind.
	 */
	useRealtimeMilestones({
		orgSlug,
		projectId,
		onDeleted: (milestoneId) => {
			forgetMilestone(orgSlug, projectSlug, milestoneId);

			if (milestoneId === selectedId) onSelect(null, { replace: isDesktop });
		},
	});

	const statusChange = useMilestoneStatusChange(orgSlug, projectId);

	const pages = listQuery.data?.pages ?? [];
	const milestones = pages.flatMap((page) => page.milestones);
	const listCounts = pages[0]?.counts ?? null;
	const listTotal = pages[0]?.total ?? 0;
	const listViewer = pages[0]?.viewer;

	const boardData = boardQuery.data;
	const boardViewer = boardData?.viewer;

	const counts = view === "list" ? listCounts : (boardData?.counts ?? null);
	const viewer = view === "list" ? listViewer : boardViewer;
	const canWrite = viewer?.canWrite ?? false;

	const boardColumns = boardData?.columns ?? [];
	const boardShown = boardColumns.reduce(
		(total, column) => total + column.items.length,
		0,
	);
	const boardTotal = boardData?.counts.all ?? 0;

	/*
	 * The board is the status axis, so a status chosen in the list view does not
	 * apply to it. The board empty state judges the other filters only; counting
	 * the list status would show "No milestones match these filters" when the
	 * board is merely switched on.
	 */
	const boardHasFilters = hasActiveFilters({ ...filters, status: "active" });

	const shown = view === "list" ? milestones.length : boardShown;
	const total = view === "list" ? listTotal : boardTotal;

	// Row elements, so closing the detail can return focus to the row or card
	// that opened it instead of dropping focus on the body.
	const rowRefs = useRef(new Map<string, HTMLButtonElement>());

	/*
	 * The URL is the only source of truth for the selection. No selection means
	 * the list takes the full width, which is the state the X in the detail
	 * header returns to. An automatic first selection would fight that X, so
	 * there is none.
	 */
	function closeDetail() {
		const element = selectedId ? rowRefs.current.get(selectedId) : null;

		onSelect(null, { replace: isDesktop });
		element?.focus();
	}

	function registerRowRef(id: string, element: HTMLButtonElement | null) {
		if (element) {
			rowRefs.current.set(id, element);
		} else {
			rowRefs.current.delete(id);
		}
	}

	function handleFiltersChange(next: Partial<MilestoneFilters>) {
		if (next.search !== undefined) setSearch(next.search);
		if (next.status !== undefined) setStatus(next.status);
		if (next.sort !== undefined) setSort(next.sort);
		if (next.direction !== undefined) setDirection(next.direction);
		if (next.assigneeUserIds !== undefined)
			setAssigneeUserIds(next.assigneeUserIds);
		if (next.mine !== undefined) setMine(next.mine);
		if (next.due !== undefined) setDue(next.due);
		if (next.locked !== undefined) setLocked(next.locked);
	}

	/**
	 * Show every milestone in one capped column.
	 *
	 * The board is capped per column, so a full column offers the complete work
	 * as the filtered list instead of pretending the cap is everything.
	 */
	function showAllInStatus(nextStatus: MilestoneStatus) {
		setView("list");
		setStatus(nextStatus);
	}

	function handleDeleted() {
		if (selectedId) forgetMilestone(orgSlug, projectSlug, selectedId);

		onSelect(null, { replace: isDesktop });
	}

	/**
	 * Discard the local draft and show the server version.
	 *
	 * The invalidation is awaited so the remounted pane reads fresh data, not
	 * the cache entry the banner was warning about.
	 */
	async function reloadDetail() {
		await queryClient.invalidateQueries({
			queryKey: milestonesKey(orgSlug, projectId),
		});
		setDetailVersion((current) => current + 1);
	}

	function loadMore() {
		void listQuery.fetchNextPage();
	}

	const layout = useDefaultLayout({ id: "handoff-milestone-split-v2" });

	const list = (
		<MilestoneListPanel
			milestones={milestones}
			counts={listCounts}
			isPending={listQuery.isPending}
			isError={listQuery.isError}
			errorMessage={
				listQuery.error instanceof Error ? listQuery.error.message : null
			}
			hasNextPage={Boolean(listQuery.hasNextPage)}
			isFetchingNextPage={listQuery.isFetchingNextPage}
			onLoadMore={loadMore}
			onRetry={() => void listQuery.refetch()}
			selectedId={selectedId}
			onSelect={(id) => onSelect(id, { replace: isDesktop })}
			canWrite={canWrite}
			hasFilters={hasActiveFilters(filters)}
			noMilestonesAtAll={!hasActiveFilters(filters) && listCounts?.all === 0}
			onChangeStatus={statusChange.requestChange}
			isStatusPendingFor={statusChange.isPendingFor}
			registerRowRef={registerRowRef}
		/>
	);

	const detailPanel = (id: string) => (
		<MilestoneDetailPanel
			key={`${id}-${detailVersion}`}
			orgSlug={orgSlug}
			organizationId={organizationId}
			projectSlug={projectSlug}
			projectId={projectId}
			milestoneId={id}
			members={members}
			selectedTab={selectedTab}
			onTabChange={onTabChange}
			onClose={closeDetail}
			onReload={() => void reloadDetail()}
			onDeleted={handleDeleted}
		/>
	);

	return (
		<div className="flex h-full min-h-0 min-w-0 flex-col gap-3">
			<MilestoneToolbar
				filters={filters}
				onFiltersChange={handleFiltersChange}
				view={view}
				onViewChange={setView}
				members={members}
				counts={counts}
				shown={shown}
				total={total}
			/>

			{view === "board" ? (
				<div className="min-h-0 min-w-0 flex-1 overflow-hidden">
					{boardQuery.isError && !boardData ? (
						<div
							role="alert"
							className="flex h-full flex-col items-center justify-center gap-3 border border-app-border bg-app-panel p-6"
						>
							<p className="text-sm text-danger">
								{boardQuery.error instanceof Error
									? boardQuery.error.message
									: "Could not load the board."}
							</p>
							<Button
								variant="outline"
								size="sm"
								onPress={() => void boardQuery.refetch()}
							>
								Try again
							</Button>
						</div>
					) : boardQuery.isPending ? (
						<div className="flex h-full min-w-0 gap-3 overflow-hidden">
							{["a", "b", "c", "d"].map((key) => (
								<div
									key={key}
									className="h-full w-72 shrink-0 animate-pulse bg-app-panel-subtle"
								/>
							))}
						</div>
					) : boardTotal === 0 ? (
						/*
						 * One empty state for the whole board, not eight identical
						 * "No milestones" columns. An empty column is meaningful
						 * when other columns have work; when every column is empty
						 * the board itself is empty.
						 */
						<output className="flex h-full min-w-0 flex-col items-center justify-center gap-2 border border-app-border bg-app-panel p-8 text-center">
							<p className="text-sm font-medium text-app-text">
								{boardHasFilters
									? "No milestones match these filters"
									: "No milestones yet"}
							</p>
							<p className="max-w-sm text-xs text-app-text-muted">
								{boardHasFilters
									? "Try a different assignee or due date, or clear the search."
									: "Break the work into small, checkable pieces so everyone knows what is next."}
							</p>

							{boardHasFilters ? (
								<Button
									size="sm"
									variant="outline"
									onPress={() =>
										handleFiltersChange({ ...EMPTY_MILESTONE_FILTERS })
									}
								>
									Clear filters
								</Button>
							) : (
								canWrite && (
									<Button size="sm" onPress={openCreateMilestone}>
										<PlusIcon aria-hidden />
										Create the first milestone
									</Button>
								)
							)}
						</output>
					) : (
						<MilestoneBoardView
							columns={boardColumns}
							selectedId={selectedId}
							canDrag={canWrite}
							onSelect={(id) => onSelect(id, { replace: isDesktop })}
							onMove={(milestone, nextStatus) =>
								statusChange.requestChange(
									milestone.id,
									milestone.title,
									nextStatus,
								)
							}
							onShowAll={showAllInStatus}
							registerCardRef={registerRowRef}
						/>
					)}
				</div>
			) : (
				<>
					{/* Wide screens: resizable split, list left, detail right. */}
					{isDesktop && (
						<div className="min-h-0 min-w-0 flex-1">
							{selectedId ? (
								<ResizablePanelGroup
									orientation="horizontal"
									defaultLayout={layout.defaultLayout}
									onLayoutChanged={layout.onLayoutChanged}
								>
									<ResizablePanel
										id="list"
										defaultSize="34"
										minSize="24"
										maxSize="46"
									>
										<div className="h-full pr-2">{list}</div>
									</ResizablePanel>

									<ResizableHandle withHandle />

									<ResizablePanel id="detail" defaultSize="66" minSize="40">
										<div className="h-full pl-2">{detailPanel(selectedId)}</div>
									</ResizablePanel>
								</ResizablePanelGroup>
							) : (
								// No selection: the list is the whole tab, which is the
								// state the X in the detail header returns to.
								<div className="h-full">{list}</div>
							)}
						</div>
					)}

					{/*
					 * Narrow screens: the list fills the screen. While the detail
					 * sheet covers it, the list is inert, so member previews are
					 * suppressed to keep the covered rows out of the focus and
					 * warning path.
					 */}
					{!isDesktop && (
						<div className="flex min-h-0 min-w-0 flex-1 flex-col">
							{selectedId ? (
								<HoverCardSuppressor>{list}</HoverCardSuppressor>
							) : (
								list
							)}
						</div>
					)}
				</>
			)}

			{/*
			 * Board detail. The list keeps its split on a wide screen, but the
			 * board fills the width, so its detail comes from the side.
			 */}
			{view === "board" && (
				<Sheet
					isOpen={Boolean(selectedId)}
					onOpenChange={(open) => {
						if (!open) closeDetail();
					}}
					side="right"
					size={isDesktop ? "detail" : "full"}
					showCloseButton={false}
					aria-label="Milestone details"
					className="bg-app-panel"
				>
					{selectedId && detailPanel(selectedId)}
				</Sheet>
			)}

			{/* Narrow screens: the list detail slides in from the right. */}
			{view === "list" && !isDesktop && (
				<Sheet
					isOpen={Boolean(selectedId)}
					onOpenChange={(open) => {
						if (!open) closeDetail();
					}}
					side="right"
					size="full"
					showCloseButton={false}
					aria-label="Milestone details"
					className="bg-app-panel"
				>
					{selectedId && detailPanel(selectedId)}
				</Sheet>
			)}

			<MilestoneStatusReasonDialog
				isOpen={statusChange.reasonTarget !== null}
				title={statusChange.reasonTarget?.title ?? ""}
				status={statusChange.reasonTarget?.status ?? "blocked"}
				onOpenChange={(open) => {
					if (!open) statusChange.setReasonTarget(null);
				}}
				onConfirm={statusChange.confirmReason}
			/>
		</div>
	);
}
