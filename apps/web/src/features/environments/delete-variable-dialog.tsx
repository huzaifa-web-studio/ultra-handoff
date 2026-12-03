/**
 * Delete one variable.
 *
 * Why a dialog and an undo: deleting a production key is easy to do by accident,
 * and a soft delete means recovery should be one click. The dialog states the
 * key, and the toast offers Undo.
 *
 * Used by: environment-page.tsx.
 */

import { Button } from "@org/ui/components/button";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@org/ui/components/dialog";
import { toast } from "sonner";

import type { VariableSummary } from "./api";
import { useDeleteVariable, useRestoreVariable } from "./hooks";

export function DeleteVariableDialog({
	orgSlug,
	projectId,
	environmentId,
	variable,
	onOpenChange,
	onDeleted,
}: {
	orgSlug: string;
	projectId: string;
	environmentId: string;
	variable: VariableSummary;
	onOpenChange: (open: boolean) => void;
	onDeleted: () => void;
}) {
	const remove = useDeleteVariable(orgSlug, projectId, environmentId);
	const restore = useRestoreVariable(orgSlug, projectId, environmentId);

	async function handleDelete() {
		try {
			await remove.mutateAsync(variable.id);

			onDeleted();
			onOpenChange(false);

			toast.success(`${variable.key} was deleted.`, {
				action: {
					label: "Undo",
					onClick: () => {
						restore.mutate(variable.id, {
							onSuccess: () => toast.success(`${variable.key} was restored.`),
							onError: (caught) =>
								toast.error(
									caught instanceof Error
										? caught.message
										: "Could not restore the variable.",
								),
						});
					},
				},
			});
		} catch (caught) {
			toast.error(
				caught instanceof Error
					? caught.message
					: "Could not delete the variable.",
			);
		}
	}

	return (
		<Dialog isOpen onOpenChange={onOpenChange} className="sm:max-w-md">
			<DialogHeader>
				<DialogTitle>Delete {variable.key}</DialogTitle>
				<DialogDescription>
					The variable disappears from this environment. You can undo this right
					after deleting, and a previous version is kept encrypted in the
					history.
				</DialogDescription>
			</DialogHeader>

			<DialogFooter>
				<Button
					variant="outline"
					onPress={() => onOpenChange(false)}
					isDisabled={remove.isPending}
				>
					Cancel
				</Button>
				<Button
					variant="destructive"
					onPress={handleDelete}
					isDisabled={remove.isPending}
				>
					{remove.isPending ? "Deleting" : "Delete variable"}
				</Button>
			</DialogFooter>
		</Dialog>
	);
}
