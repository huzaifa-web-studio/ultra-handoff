/**
 * Phase, version and tag filter controls.
 *
 * Why a separate component: the milestone toolbar already carries search,
 * status, view, assignee, due, lock, sort and clear. Keeping the three metadata
 * filters together here stops that file from growing past its ceiling and keeps
 * the option mapping in one place.
 *
 * Every option comes from the API facets or the tag catalog, so a person picks
 * a value that exists instead of typing a version with a typo.
 *
 * Used by: `milestone-toolbar.tsx`.
 */

import {
	MultiSelect,
	type MultiSelectOption,
} from "@org/ui/components/multi-select";

import type { MilestoneFacets } from "./api";
import type { MilestoneFilters } from "./schema";
import type { MilestoneTag } from "./tags-api";

export function MilestoneMetadataFilters({
	filters,
	onFiltersChange,
	facets,
	tags,
}: {
	filters: MilestoneFilters;
	onFiltersChange: (next: Partial<MilestoneFilters>) => void;
	facets: MilestoneFacets | undefined;
	tags: MilestoneTag[];
}) {
	const phaseOptions: MultiSelectOption[] = (facets?.phases ?? []).map(
		(phase) => ({
			value: String(phase),
			label: `Phase ${phase}`,
		}),
	);

	const versionOptions: MultiSelectOption[] = (facets?.versions ?? []).map(
		(version) => ({
			value: version,
			label: version,
		}),
	);

	const tagOptions: MultiSelectOption[] = tags.map((tag) => ({
		value: tag.id,
		label: tag.name,
		leading: (
			<span
				aria-hidden
				className="size-3 shrink-0 border border-app-border"
				style={{ backgroundColor: tag.color }}
			/>
		),
	}));

	return (
		<>
			{phaseOptions.length > 0 && (
				<MultiSelect
					options={phaseOptions}
					selected={filters.phaseNumbers.map(String)}
					onSelectedChange={(values) =>
						onFiltersChange({
							phaseNumbers: values
								.map((value) => Number.parseInt(value, 10))
								.filter((value) => Number.isInteger(value))
								.slice(0, 20),
						})
					}
					label="Filter by phase"
					placeholder="Phase"
					searchPlaceholder="Search phases..."
					emptyMessage="No phases match."
					className="h-9 min-h-9 w-full sm:w-36"
				/>
			)}

			{versionOptions.length > 0 && (
				<MultiSelect
					options={versionOptions}
					selected={filters.versions}
					onSelectedChange={(versions) =>
						onFiltersChange({ versions: versions.slice(0, 10) })
					}
					label="Filter by version"
					placeholder="Version"
					searchPlaceholder="Search versions..."
					emptyMessage="No versions match."
					className="h-9 min-h-9 w-full sm:w-40"
				/>
			)}

			{tagOptions.length > 0 && (
				<MultiSelect
					options={tagOptions}
					selected={filters.tagIds}
					onSelectedChange={(tagIds) =>
						onFiltersChange({ tagIds: tagIds.slice(0, 10) })
					}
					label="Filter by tag"
					placeholder="Tags"
					searchPlaceholder="Search tags..."
					emptyMessage="No tags match."
					className="h-9 min-h-9 w-full sm:w-44"
				/>
			)}
		</>
	);
}
