/**
 * The project tag catalog manager.
 *
 * Why a dialog: tags are shared across milestones, so a rename or colour change
 * belongs in one place rather than on every card. The milestone picker opens
 * this view for the whole project.
 *
 * Used by: `milestone-tag-picker.tsx`.
 */

import { Button } from "@org/ui/components/button";
import {
	Dialog,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@org/ui/components/dialog";
import { ScrollArea } from "@org/ui/components/scroll-area";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { useProjectTags } from "./hooks";
import { MilestoneTagChip } from "./milestone-tag-chip";
import { TagDialog } from "./tag-dialog";
import type { MilestoneTag } from "./tags-api";

export function TagManagerDialog({
	orgSlug,
	projectId,
	isOpen,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const tagsQuery = useProjectTags(orgSlug, projectId);
	const tags = tagsQuery.data?.tags ?? [];
	const [editing, setEditing] = useState<MilestoneTag | null>(null);
	const [editingOpen, setEditingOpen] = useState(false);

	function openEditor(tag: MilestoneTag | null): void {
		setEditing(tag);
		setEditingOpen(true);
	}

	return (
		<>
			<Dialog
				isOpen={isOpen}
				onOpenChange={onOpenChange}
				className="sm:max-w-lg"
			>
				<DialogHeader>
					<DialogTitle>Project tags</DialogTitle>
					<DialogDescription>
						Every milestone in this project can use these tags. Rename or
						recolour one here.
					</DialogDescription>
				</DialogHeader>

				<div className="flex items-center justify-between gap-2">
					<span className="text-xs text-app-text-muted">
						{tags.length} {tags.length === 1 ? "tag" : "tags"}
					</span>
					<Button size="sm" variant="outline" onPress={() => openEditor(null)}>
						<PlusIcon aria-hidden />
						New tag
					</Button>
				</div>

				<ScrollArea className="max-h-[50svh]">
					{tags.length === 0 ? (
						<p className="py-6 text-center text-sm text-app-text-muted">
							No tags yet. Create the first one for this project.
						</p>
					) : (
						<ul className="flex flex-col gap-2 pr-2">
							{tags.map((tag) => (
								<li
									key={tag.id}
									className="flex items-center justify-between gap-3 border border-app-border p-2"
								>
									<MilestoneTagChip tag={tag} />
									<Button
										size="xs"
										variant="ghost"
										onPress={() => openEditor(tag)}
									>
										Edit
									</Button>
								</li>
							))}
						</ul>
					)}
				</ScrollArea>
			</Dialog>

			<TagDialog
				orgSlug={orgSlug}
				projectId={projectId}
				tag={editing}
				isOpen={editingOpen}
				onOpenChange={setEditingOpen}
			/>
		</>
	);
}
