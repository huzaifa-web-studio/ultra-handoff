/**
 * Delete an environment.
 *
 * Why typed confirmation: deleting production by accident is the worst outcome
 * of this feature. The person types the environment name, and the action is a
 * soft delete with an immediate Undo in the toast.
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
import { Input } from "@org/ui/components/input";
import { Label } from "@org/ui/components/label";
import { useId, useState } from "react";
import { toast } from "sonner";

import type { EnvironmentSummary } from "./api";
import { useDeleteEnvironment, useRestoreEnvironment } from "./hooks";

export function DeleteEnvironmentDialog({
	orgSlug,
	projectId,
	environment,
	onOpenChange,
	onDeleted,
}: {
	orgSlug: string;
	projectId: string;
	environment: EnvironmentSummary;
	onOpenChange: (open: boolean) => void;
	onDeleted: () => void;
}) {
	const confirmId = useId();
	const [confirmName, setConfirmName] = useState("");
	const [error, setError] = useState<string | null>(null);

	const remove = useDeleteEnvironment(orgSlug, projectId);
	const restore = useRestoreEnvironment(orgSlug, projectId);

	const matches = confirmName.trim() === environment.name;
	const keptVariables = `${environment.variableCount} ${
		environment.variableCount === 1 ? "variable" : "variables"
	}`;

	async function handleDelete() {
		if (!matches) {
			setError(`Type "${environment.name}" to confirm.`);
			return;
		}

		setError(null);

		try {
			await remove.mutateAsync({
				environmentId: environment.id,
				confirmName,
			});

			onDeleted();
			onOpenChange(false);

			toast.success(`${environment.name} was deleted.`, {
				description: `${keptVariables} are kept and can be restored.`,
				action: {
					label: "Undo",
					onClick: () => {
						restore.mutate(environment.id, {
							onSuccess: () =>
								toast.success(`${environment.name} was restored.`),
							onError: (caught) =>
								toast.error(
									caught instanceof Error
										? caught.message
										: "Could not restore the environment.",
								),
						});
					},
				},
			});
		} catch (caught) {
			setError(
				caught instanceof Error
					? caught.message
					: "Could not delete the environment.",
			);
		}
	}

	return (
		<Dialog isOpen onOpenChange={onOpenChange} className="sm:max-w-md">
			<DialogHeader>
				<DialogTitle>Delete {environment.name}</DialogTitle>
				<DialogDescription>
					The environment disappears from the project, but its {keptVariables}{" "}
					are kept so the delete can be undone. Values stay encrypted.
				</DialogDescription>
			</DialogHeader>

			<div className="flex flex-col gap-2">
				<Label htmlFor={confirmId}>Type {environment.name} to confirm</Label>
				<Input
					id={confirmId}
					value={confirmName}
					onChange={(event) => setConfirmName(event.target.value)}
					autoComplete="off"
					spellCheck={false}
				/>
			</div>

			{error && (
				<p
					role="alert"
					className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger"
				>
					{error}
				</p>
			)}

			<DialogFooter>
				<Button
					type="button"
					variant="outline"
					onPress={() => onOpenChange(false)}
					isDisabled={remove.isPending}
				>
					Cancel
				</Button>
				<Button
					type="button"
					variant="destructive"
					onPress={handleDelete}
					isDisabled={remove.isPending || !matches}
				>
					{remove.isPending ? "Deleting" : "Delete environment"}
				</Button>
			</DialogFooter>
		</Dialog>
	);
}
