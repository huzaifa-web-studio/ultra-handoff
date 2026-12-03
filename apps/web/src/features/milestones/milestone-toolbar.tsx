/**
 * The milestone toolbar.
 *
 * Why one toolbar for both views: list and board read the same work, so a
 * filter that narrows one has to narrow the other. Keeping the controls above
 * both surfaces also gives them the full width, which the old in-list toolbar
 * could not do once the list became the narrow side of a split.
 *
 * Every control is server side. Nothing here filters a fetched page, because a
 * page is only 25 rows and filtering it in the browser would silently ignore
 * the rest of the project.
 *
 * Why the narrow layout is different: below `sm` the six secondary controls
 * stacked into about 260 px, which left almost no room for the board. The
 * search box, the view switch and the status filter stay inline; the rest move
 * into a Filters sheet so the content keeps the height.
 *
 * Used by: `milestone-page.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { Input } from "@org/ui/components/input";
import {
	MultiSelect,
	type MultiSelectOption,
} from "@org/ui/components/multi-select";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@org/ui/components/select";
import {
	Sheet,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@org/ui/components/sheet";
import { cn } from "cn";
import {
	Columns3Icon,
	ListIcon,
	SearchIcon,
	SlidersHorizontalIcon,
	UserRoundIcon,
	XIcon,
} from "lucide-react";
import { useState } from "react";

import { UserAvatar } from "#/components/user-avatar";
import { useMediaQuery } from "#/hooks/use-media-query";
import type { MilestoneCounts, MilestoneFacets } from "./api";
import type { AssignableMember } from "./milestone-assignee-field";
import {
	countForFilter,
	DUE_FILTER_OPTIONS,
	hasActiveFilters,
	LOCKED_FILTER_OPTIONS,
	SORT_OPTIONS,
	STATUS_FILTER_OPTIONS,
} from "./milestone-counts";
import { MilestoneMetadataFilters } from "./milestone-metadata-filters";
import {
	MILESTONE_STATUS_FILTER_ICONS,
	milestoneStatusTextClass,
} from "./milestone-status-style";
import {
	EMPTY_MILESTONE_FILTERS,
	type MilestoneDueFilter,
	type MilestoneFilters,
	type MilestoneLockedFilter,
	type MilestoneSort,
	type MilestoneStatusFilter,
	type MilestoneView,
} from "./schema";
import type { MilestoneTag } from "./tags-api";

export function MilestoneToolbar({
	filters,
	onFiltersChange,
	view,
	onViewChange,
	members,
	facets,
	tags,
	counts,
	shown,
	total,
}: {
	filters: MilestoneFilters;
	onFiltersChange: (next: Partial<MilestoneFilters>) => void;
	view: MilestoneView;
	onViewChange: (view: MilestoneView) => void;
	members: AssignableMember[];
	/** Distinct phase and version values, when they are loaded. */
	facets: MilestoneFacets | undefined;
	/** The project tag catalog, when it is loaded. */
	tags: MilestoneTag[];
	counts: MilestoneCounts | null;
	/** How many rows or cards are on screen. */
	shown: number;
	/** How many milestones match the filters. */
	total: number;
}) {
	const isWide = useMediaQuery("(min-width: 640px)");
	const [filtersOpen, setFiltersOpen] = useState(false);

	const activeFilter =
		STATUS_FILTER_OPTIONS.find((option) => option.id === filters.status) ??
		STATUS_FILTER_OPTIONS[0];
	const activeFilterCount = counts ? countForFilter(counts, filters.status) : 0;

	/*
	 * The board is the status axis, so a status chosen in the list view is not
	 * applied there. Counting it would leave "Clear filters" visible with
	 * nothing filtered, so the board judges filters without it.
	 */
	const activeFilters = hasActiveFilters(
		view === "list" ? filters : { ...filters, status: "active" },
	);

	// One badge number for the sheet trigger, so a closed sheet still says how
	// much it is hiding.
	const secondaryFilterCount =
		(filters.assigneeUserIds.length > 0 ? 1 : 0) +
		(filters.mine ? 1 : 0) +
		(filters.due !== "any" ? 1 : 0) +
		(filters.locked !== "any" ? 1 : 0) +
		(filters.phaseNumbers.length > 0 ? 1 : 0) +
		(filters.versions.length > 0 ? 1 : 0) +
		(filters.tagIds.length > 0 ? 1 : 0);

	const assigneeOptions: MultiSelectOption[] = members.map((member) => ({
		value: member.userId,
		label: member.name,
		description: member.email,
		leading: <UserAvatar size="sm" name={member.name} src={member.image} />,
	}));

	function clearFilters() {
		onFiltersChange({ ...EMPTY_MILESTONE_FILTERS });
	}

	/*
	 * The secondary controls are built once and rendered either inline or in
	 * the sheet, so the two layouts can never drift. Their width classes are
	 * full width below `sm` (inside the sheet) and fixed from `sm` up (inline).
	 */
	const secondaryControls = (
		<>
			<MultiSelect
				options={assigneeOptions}
				selected={filters.assigneeUserIds}
				onSelectedChange={(assigneeUserIds) =>
					onFiltersChange({ assigneeUserIds })
				}
				label="Filter by assignee"
				placeholder="Assignee"
				searchPlaceholder="Search people..."
				emptyMessage="No project members match."
				className="h-9 min-h-9 w-full sm:w-52"
			/>

			<Button
				size="sm"
				variant={filters.mine ? "secondary" : "outline"}
				aria-pressed={filters.mine}
				className="w-full justify-start sm:w-auto sm:justify-center"
				onPress={() => onFiltersChange({ mine: !filters.mine })}
			>
				<UserRoundIcon aria-hidden />
				Me
			</Button>

			<Select
				name="milestone-due-filter"
				aria-label="Filter by due date"
				selectedKey={filters.due}
				onSelectionChange={(key) => {
					if (typeof key === "string") {
						onFiltersChange({ due: key as MilestoneDueFilter });
					}
				}}
			>
				<SelectTrigger size="sm" className="w-full sm:w-40">
					<SelectValue />
				</SelectTrigger>
				<SelectContent className="min-w-44">
					{DUE_FILTER_OPTIONS.map((option) => (
						<SelectItem key={option.id} id={option.id}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>

			<Select
				name="milestone-locked-filter"
				aria-label="Filter by lock state"
				selectedKey={filters.locked}
				onSelectionChange={(key) => {
					if (typeof key === "string") {
						onFiltersChange({ locked: key as MilestoneLockedFilter });
					}
				}}
			>
				<SelectTrigger size="sm" className="w-full sm:w-40">
					<SelectValue />
				</SelectTrigger>
				<SelectContent className="min-w-44">
					{LOCKED_FILTER_OPTIONS.map((option) => (
						<SelectItem key={option.id} id={option.id}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>

			<MilestoneMetadataFilters
				filters={filters}
				onFiltersChange={onFiltersChange}
				facets={facets}
				tags={tags}
			/>

			{/* Sort only applies to the list. The board sorts each column. */}
			{view === "list" && (
				<>
					<Select
						name="milestone-sort"
						aria-label="Sort milestones"
						selectedKey={filters.sort}
						onSelectionChange={(key) => {
							if (typeof key === "string") {
								onFiltersChange({ sort: key as MilestoneSort });
							}
						}}
					>
						<SelectTrigger size="sm" className="w-full sm:w-36">
							<SelectValue />
						</SelectTrigger>
						<SelectContent className="min-w-40">
							{SORT_OPTIONS.map((option) => (
								<SelectItem key={option.id} id={option.id}>
									{option.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>

					<Button
						size="xs"
						variant="ghost"
						className="w-full justify-start sm:w-auto sm:justify-center"
						aria-label={
							filters.direction === "asc"
								? "Sorted ascending, switch to descending"
								: "Sorted descending, switch to ascending"
						}
						onPress={() =>
							onFiltersChange({
								direction: filters.direction === "asc" ? "desc" : "asc",
							})
						}
					>
						{filters.direction === "asc" ? "A to Z" : "Z to A"}
					</Button>
				</>
			)}
		</>
	);

	return (
		<section
			aria-label="Milestone filters"
			className="flex w-full max-w-full min-w-0 shrink-0 flex-col gap-2 border border-app-border bg-app-panel p-3"
		>
			<div className="flex flex-wrap items-center gap-2">
				<div className="relative min-w-48 flex-1">
					<SearchIcon
						className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-app-text-muted"
						aria-hidden
					/>
					<Input
						type="search"
						name="milestone-search"
						value={filters.search}
						onChange={(event) =>
							onFiltersChange({ search: event.target.value })
						}
						placeholder="Search title or reference"
						aria-label="Search milestones"
						className="h-9 pl-8 text-sm"
					/>
				</div>

				{/* View switch. Two real buttons, so both are keyboard reachable. */}
				<fieldset
					aria-label="Milestone view"
					className="m-0 flex min-w-0 items-center border border-app-border p-0"
				>
					<Button
						size="icon-sm"
						variant={view === "list" ? "secondary" : "ghost"}
						aria-pressed={view === "list"}
						aria-label="List view"
						onPress={() => onViewChange("list")}
					>
						<ListIcon className="size-4" aria-hidden />
					</Button>
					<Button
						size="icon-sm"
						variant={view === "board" ? "secondary" : "ghost"}
						aria-pressed={view === "board"}
						aria-label="Board view"
						onPress={() => onViewChange("board")}
					>
						<Columns3Icon className="size-4" aria-hidden />
					</Button>
				</fieldset>
			</div>

			<div className="flex flex-wrap items-center gap-2">
				{/* Status is the column axis on the board, so it is list only. */}
				{view === "list" && (
					<Select
						name="milestone-status-filter"
						aria-label="Filter by status"
						selectedKey={filters.status}
						onSelectionChange={(key) => {
							if (typeof key === "string") {
								onFiltersChange({
									status: key as MilestoneStatusFilter,
								});
							}
						}}
					>
						<SelectTrigger size="sm" className="w-40 sm:w-44">
							<SelectValue>
								{() => {
									const Icon = MILESTONE_STATUS_FILTER_ICONS[filters.status];

									return (
										<span
											className={cn(
												"inline-flex items-center gap-2",
												milestoneStatusTextClass(filters.status),
											)}
										>
											<Icon className="size-3.5 shrink-0" aria-hidden />
											{`${activeFilter.label} (${activeFilterCount})`}
										</span>
									);
								}}
							</SelectValue>
						</SelectTrigger>
						<SelectContent className="min-w-44">
							{STATUS_FILTER_OPTIONS.map((option) => {
								const label = `${option.label} (${
									counts ? countForFilter(counts, option.id) : 0
								})`;
								const Icon = MILESTONE_STATUS_FILTER_ICONS[option.id];

								return (
									<SelectItem key={option.id} id={option.id} textValue={label}>
										<span
											className={cn(
												"inline-flex items-center gap-2",
												milestoneStatusTextClass(option.id),
											)}
										>
											<Icon className="size-3.5 shrink-0" aria-hidden />
											{label}
										</span>
									</SelectItem>
								);
							})}
						</SelectContent>
					</Select>
				)}

				{isWide ? (
					secondaryControls
				) : (
					<Button
						size="sm"
						variant={secondaryFilterCount > 0 ? "secondary" : "outline"}
						onPress={() => setFiltersOpen(true)}
					>
						<SlidersHorizontalIcon aria-hidden />
						Filters
						{secondaryFilterCount > 0 && (
							<span className="inline-flex size-5 items-center justify-center bg-app-action text-app-action-text text-[0.65rem] font-semibold">
								{secondaryFilterCount}
							</span>
						)}
					</Button>
				)}

				{activeFilters && (
					<Button size="xs" variant="ghost" onPress={clearFilters}>
						<XIcon aria-hidden />
						Clear filters
					</Button>
				)}

				<span className="ml-auto hidden text-xs text-app-text-muted sm:inline">
					{shown} of {total} shown
				</span>
			</div>

			{/*
			 * Narrow screens only. The sheet is mounted while closed so the
			 * trigger has a stable target, and it holds the exact controls the
			 * wide layout renders inline.
			 */}
			{!isWide && (
				<Sheet
					isOpen={filtersOpen}
					onOpenChange={setFiltersOpen}
					side="right"
					size="default"
					aria-label="Milestone filters"
				>
					<SheetHeader>
						<SheetTitle>Filters</SheetTitle>
						<SheetDescription>
							Narrow the milestones by assignee, due date or lock state.
						</SheetDescription>
					</SheetHeader>

					<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-8 pb-8">
						{secondaryControls}

						{activeFilters && (
							<Button
								size="sm"
								variant="outline"
								className="w-full"
								onPress={() => {
									clearFilters();
									setFiltersOpen(false);
								}}
							>
								<XIcon aria-hidden />
								Clear filters
							</Button>
						)}
					</div>
				</Sheet>
			)}
		</section>
	);
}
