/**
 * Select, create and manage tags on one milestone.
 *
 * Why the selected chips render outside the multi select: a tag has a colour,
 * and the picker trigger's generic badges would lose it. The chips show the
 * real palette, while the picker handles search and selection.
 *
 * Used by: the milestone overview tab and the create dialog.
 */

import { Button } from "@org/ui/components/button";
import { MultiSelect } from "@org/ui/components/multi-select";
import { PlusIcon, Settings2Icon } from "lucide-react";
import { useState } from "react";

import { useProjectTags } from "./hooks";
import { MilestoneTagChip } from "./milestone-tag-chip";
import { TagDialog } from "./tag-dialog";
import { TagManagerDialog } from "./tag-manager-dialog";

export function MilestoneTagPicker({
	orgSlug,
	projectId,
	selectedTags,
	selectedIds,
	onChange,
	readOnly = false,
}: {
	orgSlug: string;
	projectId: string;
	/** The tags currently on the milestone, for the coloured chips. */
	selectedTags?: { id: string; name: string; color: string }[];
	/** The ids sent to the API. */
	selectedIds: string[];
	onChange: (tagIds: string[]) => void;
	readOnly?: boolean;
}) {
	const tagsQuery = useProjectTags(orgSlug, projectId);
	const catalog = tagsQuery.data?.tags ?? [];
	const activeTags =
		selectedTags ?? catalog.filter((tag) => selectedIds.includes(tag.id));
	const [createOpen, setCreateOpen] = useState(false);
	const [managerOpen, setManagerOpen] = useState(false);

	const options = catalog.map((tag) => ({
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

	if (readOnly) {
		return (
			<div className="flex flex-wrap gap-1">
				{activeTags.length === 0 ? (
					<span className="text-sm text-app-text-muted">No tags.</span>
				) : (
					activeTags.map((tag) => <MilestoneTagChip key={tag.id} tag={tag} />)
				)}
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-2">
			{activeTags.length > 0 && (
				<div className="flex flex-wrap gap-1">
					{activeTags.map((tag) => (
						<MilestoneTagChip
							key={tag.id}
							tag={tag}
							onRemove={() =>
								onChange(selectedIds.filter((id) => id !== tag.id))
							}
						/>
					))}
				</div>
			)}

			<div className="flex flex-wrap items-center gap-2">
				<MultiSelect
					options={options}
					selected={selectedIds}
					onSelectedChange={(ids) => onChange(ids.slice(0, 20))}
					label="Tags"
					placeholder="Add tags"
					searchPlaceholder="Search tags..."
					emptyMessage="No tags yet. Create one below."
					className="h-9 min-h-9 w-full sm:w-56"
				/>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onPress={() => setCreateOpen(true)}
				>
					<PlusIcon aria-hidden />
					New tag
				</Button>
				<Button
					type="button"
					size="sm"
					variant="ghost"
					onPress={() => setManagerOpen(true)}
				>
					<Settings2Icon aria-hidden />
					Manage
				</Button>
			</div>

			<TagDialog
				orgSlug={orgSlug}
				projectId={projectId}
				tag={null}
				isOpen={createOpen}
				onOpenChange={setCreateOpen}
				onSaved={(tag) => onChange([...selectedIds, tag.id])}
			/>

			<TagManagerDialog
				orgSlug={orgSlug}
				projectId={projectId}
				isOpen={managerOpen}
				onOpenChange={setManagerOpen}
			/>
		</div>
	);
}
