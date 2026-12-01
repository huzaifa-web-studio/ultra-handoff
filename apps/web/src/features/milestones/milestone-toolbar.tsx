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
import { cn } from "cn";
import {
	Columns3Icon,
	ListIcon,
	SearchIcon,
	UserRoundIcon,
	XIcon,
} from "lucide-react";

import { UserAvatar } from "#/components/user-avatar";
import type { MilestoneCounts } from "./api";
import type { AssignableMember } from "./milestone-assignee-field";
import {
	countForFilter,
	DUE_FILTER_OPTIONS,
	hasActiveFilters,
	LOCKED_FILTER_OPTIONS,
	SORT_OPTIONS,
	STATUS_FILTER_OPTIONS,
} from "./milestone-counts";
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

export function MilestoneToolbar({
	filters,
	onFiltersChange,
	view,
	onViewChange,
	members,
	counts,
	shown,
	total,
}: {
	filters: MilestoneFilters;
	onFiltersChange: (next: Partial<MilestoneFilters>) => void;
	view: MilestoneView;
	onViewChange: (view: MilestoneView) => void;
	members: AssignableMember[];
	counts: MilestoneCounts | null;
	/** How many rows or cards are on screen. */
	shown: number;
	/** How many milestones match the filters. */
	total: number;
}) {
	const activeFilter =
		STATUS_FILTER_OPTIONS.find((option) => option.id === filters.status) ??
		STATUS_FILTER_OPTIONS[0];
	const activeFilterCount = counts ? countForFilter(counts, filters.status) : 0;

	const assigneeOptions: MultiSelectOption[] = members.map((member) => ({
		value: member.userId,
		label: member.name,
		description: member.email,
		leading: <UserAvatar size="sm" name={member.name} src={member.image} />,
	}));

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
						placeholder="Search milestones"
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
						<SelectTrigger size="sm" className="w-full sm:w-44">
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
			</div>

			<div className="flex flex-wrap items-center gap-2">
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
					className="h-9 min-h-9 w-52"
				/>

				<Button
					size="sm"
					variant={filters.mine ? "secondary" : "outline"}
					aria-pressed={filters.mine}
					onPress={() => onFiltersChange({ mine: !filters.mine })}
				>
					<UserRoundIcon aria-hidden />
					Assigned to me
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
					<SelectTrigger size="sm" className="w-40">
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
					<SelectTrigger size="sm" className="w-40">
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
							<SelectTrigger size="sm" className="w-36">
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

				{hasActiveFilters(filters) && (
					<Button
						size="xs"
						variant="ghost"
						onPress={() => onFiltersChange({ ...EMPTY_MILESTONE_FILTERS })}
					>
						<XIcon aria-hidden />
						Clear filters
					</Button>
				)}

				<span className="ml-auto hidden text-xs text-app-text-muted sm:inline">
					{shown} of {total} shown
				</span>
			</div>
		</section>
	);
}
