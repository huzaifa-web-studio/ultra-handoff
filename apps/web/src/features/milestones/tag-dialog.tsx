/**
 * Create, rename, recolour or delete one milestone tag.
 *
 * Why one dialog for every action: the fields are identical and the project
 * catalog is the same. A separate create and edit form would drift on the name
 * limit and the colour default. Deletion is a second step inside the dialog,
 * so it can never fire from a single stray click.
 *
 * Used by: `milestone-tag-picker.tsx` and `tag-manager-dialog.tsx`.
 */

import { Button } from "@org/ui/components/button";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@org/ui/components/dialog";
import { Field, FieldError, FieldLabel } from "@org/ui/components/field";
import { Input } from "@org/ui/components/input";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ColorPicker } from "#/components/identity/color-picker";
import {
	useCreateProjectTag,
	useDeleteProjectTag,
	useUpdateProjectTag,
} from "./hooks";
import type { MilestoneTag } from "./tags-api";

const DEFAULT_COLOR = "#19382d";
const TAG_NAME_MAX = 40;

export function TagDialog({
	orgSlug,
	projectId,
	tag,
	isOpen,
	onOpenChange,
	onSaved,
	onDeleted,
}: {
	orgSlug: string;
	projectId: string;
	/** Null creates a new tag. */
	tag: MilestoneTag | null;
	isOpen: boolean;
	onOpenChange: (open: boolean) => void;
	onSaved?: (tag: MilestoneTag) => void;
	onDeleted?: (tagId: string) => void;
}) {
	const create = useCreateProjectTag(orgSlug, projectId);
	const update = useUpdateProjectTag(orgSlug, projectId);
	const remove = useDeleteProjectTag(orgSlug, projectId);

	const [name, setName] = useState(tag?.name ?? "");
	const [color, setColor] = useState(tag?.color ?? DEFAULT_COLOR);
	const [error, setError] = useState<string | null>(null);
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [saving, setSaving] = useState(false);

	// Reset every time the dialog opens for a different target. The dialog is
	// mounted while open, so this also clears a previous error.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on target change
	useEffect(() => {
		setName(tag?.name ?? "");
		setColor(tag?.color ?? DEFAULT_COLOR);
		setError(null);
		setConfirmDelete(false);
	}, [tag?.id, isOpen]);

	const editing = tag !== null;
	const pending =
		saving || create.isPending || update.isPending || remove.isPending;

	async function handleSubmit(event: React.FormEvent): Promise<void> {
		event.preventDefault();

		const trimmed = name.trim();

		if (trimmed.length === 0) {
			setError("Give the tag a name.");
			return;
		}

		if (trimmed.length > TAG_NAME_MAX) {
			setError(`The tag name must be ${TAG_NAME_MAX} characters or fewer.`);
			return;
		}

		setError(null);
		setSaving(true);

		try {
			const saved = editing
				? await update.mutateAsync({
						tagId: tag.id,
						name: trimmed,
						color,
					})
				: await create.mutateAsync({ name: trimmed, color });

			toast.success(editing ? "Tag saved." : "Tag created.");
			onSaved?.(saved);
			onOpenChange(false);
		} catch (saveError) {
			setError(
				saveError instanceof Error
					? saveError.message
					: "Could not save the tag.",
			);
		} finally {
			setSaving(false);
		}
	}

	async function handleDelete(): Promise<void> {
		if (!tag) return;

		setSaving(true);

		try {
			await remove.mutateAsync(tag.id);
			toast.success("Tag deleted.");
			onDeleted?.(tag.id);
			onOpenChange(false);
		} catch (deleteError) {
			setError(
				deleteError instanceof Error
					? deleteError.message
					: "Could not delete the tag.",
			);
			setConfirmDelete(false);
		} finally {
			setSaving(false);
		}
	}

	return (
		<Dialog
			isOpen={isOpen}
			onOpenChange={onOpenChange}
			isDismissable={!pending}
			showCloseButton={!pending}
			className="sm:max-w-md"
		>
			<DialogHeader>
				<DialogTitle>{editing ? "Edit tag" : "New tag"}</DialogTitle>
				<DialogDescription>
					Tags are shared across every milestone in this project.
				</DialogDescription>
			</DialogHeader>

			{confirmDelete ? (
				<div className="flex flex-col gap-4">
					<p className="text-sm text-app-text">
						Delete <strong>{tag?.name}</strong>? It will be removed from every
						milestone that uses it. This cannot be undone.
					</p>
					{error && (
						<p role="alert" className="text-sm text-danger">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onPress={() => setConfirmDelete(false)}
							isDisabled={pending}
						>
							Cancel
						</Button>
						<Button
							type="button"
							variant="destructive"
							loading={pending}
							onPress={() => void handleDelete()}
						>
							Delete tag
						</Button>
					</DialogFooter>
				</div>
			) : (
				<form className="flex flex-col gap-4" onSubmit={handleSubmit}>
					<Field>
						<FieldLabel htmlFor="tag-name">Name</FieldLabel>
						<Input
							id="tag-name"
							autoFocus
							value={name}
							maxLength={TAG_NAME_MAX}
							placeholder="Design, Backend, Needs review"
							disabled={pending}
							onChange={(event) => setName(event.target.value)}
						/>
						<FieldError errors={error ? [{ message: error }] : []} />
					</Field>

					<div className="flex flex-col gap-2">
						<span className="text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
							Colour
						</span>
						<ColorPicker
							value={color}
							onChange={setColor}
							onChangeEnd={setColor}
							label="Tag colour"
							disabled={pending}
						/>
					</div>

					<DialogFooter>
						{editing && (
							<Button
								type="button"
								variant="ghost"
								className="mr-auto text-danger"
								onPress={() => setConfirmDelete(true)}
								isDisabled={pending}
							>
								Delete
							</Button>
						)}
						<Button
							type="button"
							variant="outline"
							onPress={() => onOpenChange(false)}
							isDisabled={pending}
						>
							Cancel
						</Button>
						<Button type="submit" loading={pending}>
							{editing ? "Save tag" : "Create tag"}
						</Button>
					</DialogFooter>
				</form>
			)}
		</Dialog>
	);
}
