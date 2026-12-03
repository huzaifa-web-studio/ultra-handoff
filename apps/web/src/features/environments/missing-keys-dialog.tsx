/**
 * Add keys that exist in another environment but not this one.
 *
 * Why a dialog: adding a placeholder is a small write, but it should be a
 * deliberate choice of keys. The list shows where each key already lives and
 * whether it is restricted, so a member understands why an admin-only key is
 * disabled.
 *
 * Used by: environment-page.tsx.
 */

import { Badge } from "@org/ui/components/badge";
import { Button } from "@org/ui/components/button";
import { Checkbox } from "@org/ui/components/checkbox";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@org/ui/components/dialog";
import { Skeleton } from "@org/ui/components/skeleton";
import { CircleDashedIcon, LockIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { EnvironmentSummary } from "./api";
import { useCreatePlaceholders, useMissingKeys } from "./hooks";

export function MissingKeysDialog({
	orgSlug,
	projectId,
	environment,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	environment: EnvironmentSummary;
	onOpenChange: (open: boolean) => void;
}) {
	const missing = useMissingKeys(orgSlug, projectId, environment.id, true);
	const create = useCreatePlaceholders(orgSlug, projectId, environment.id);

	const [selected, setSelected] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);

	const keys = missing.data?.keys ?? [];
	const canAddRestricted = environment.canManage;
	const selectable = keys.filter(
		(item) => !item.restricted || canAddRestricted,
	);
	const allSelected =
		selectable.length > 0 &&
		selectable.every((item) => selected.includes(item.key));

	function toggle(key: string) {
		setSelected((current) =>
			current.includes(key)
				? current.filter((item) => item !== key)
				: [...current, key],
		);
	}

	function toggleAll() {
		setSelected(allSelected ? [] : selectable.map((item) => item.key));
	}

	async function handleAdd() {
		setError(null);

		if (selected.length === 0) {
			setError("Choose at least one key.");
			return;
		}

		try {
			const result = await create.mutateAsync(selected);

			if (result.skipped.length > 0) {
				toast.warning(
					`${result.created.length} added, ${result.skipped.length} skipped.`,
					{
						description: result.skipped
							.map((item) => `${item.key}: ${item.reason}`)
							.join(" "),
					},
				);
			} else {
				toast.success(
					`${result.created.length} ${
						result.created.length === 1 ? "key" : "keys"
					} added as Not set.`,
				);
			}

			onOpenChange(false);
		} catch (caught) {
			setError(
				caught instanceof Error
					? caught.message
					: "Could not add the missing keys.",
			);
		}
	}

	return (
		<Dialog isOpen onOpenChange={onOpenChange} className="sm:max-w-2xl">
			<DialogHeader>
				<DialogTitle>Add missing keys to {environment.name}</DialogTitle>
				<DialogDescription>
					These keys exist in another environment. They are added here with no
					value, and you can fill each one later with Set value.
				</DialogDescription>
			</DialogHeader>

			<div className="flex flex-col gap-3">
				{missing.isPending && (
					<div className="flex flex-col gap-2">
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
					</div>
				)}

				{missing.isError && (
					<p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
						{missing.error instanceof Error
							? missing.error.message
							: "Could not load the missing keys."}
					</p>
				)}

				{missing.isSuccess && keys.length === 0 && (
					<div className="flex flex-col items-center gap-2 border border-dashed border-app-border px-6 py-12 text-center">
						<CircleDashedIcon
							className="size-6 text-app-text-muted"
							aria-hidden
						/>
						<p className="text-sm font-semibold text-app-text">
							Nothing missing
						</p>
						<p className="text-sm text-app-text-muted">
							Every key from the other environments already exists here.
						</p>
					</div>
				)}

				{keys.length > 0 && (
					<>
						<div className="flex items-center justify-between gap-3">
							<span className="text-xs text-app-text-muted">
								{selectable.length} selectable of {keys.length}
							</span>
							<Button
								variant="ghost"
								size="sm"
								onPress={toggleAll}
								isDisabled={selectable.length === 0}
							>
								{allSelected ? "Clear all" : "Select all"}
							</Button>
						</div>

						<div className="max-h-80 overflow-y-auto border border-app-border">
							{keys.map((item) => {
								const disabled = item.restricted && !canAddRestricted;

								return (
									<div
										key={item.key}
										className="flex items-start gap-3 border-b border-app-border px-3 py-2.5 last:border-0"
									>
										<Checkbox
											aria-label={`Add ${item.key}`}
											isSelected={selected.includes(item.key)}
											onChange={() => toggle(item.key)}
											isDisabled={disabled}
											className="mt-0.5"
										/>
										<div className="flex min-w-0 flex-1 flex-col gap-0.5">
											<div className="flex flex-wrap items-center gap-2">
												<code className="font-mono text-xs font-semibold text-app-text">
													{item.key}
												</code>
												{item.restricted && (
													<Badge variant="secondary">
														<LockIcon className="size-3" aria-hidden />
														Restricted
													</Badge>
												)}
											</div>
											<span className="text-xs text-app-text-muted">
												In{" "}
												{item.environments
													.map((target) => target.name)
													.join(", ")}
											</span>
											{disabled && (
												<span className="text-xs text-app-text-muted">
													Only project admins and owners can add a restricted
													key.
												</span>
											)}
										</div>
									</div>
								);
							})}
						</div>
					</>
				)}

				{error && (
					<p
						role="alert"
						className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger"
					>
						{error}
					</p>
				)}
			</div>

			<DialogFooter>
				<Button
					variant="outline"
					onPress={() => onOpenChange(false)}
					isDisabled={create.isPending}
				>
					Cancel
				</Button>
				<Button
					onPress={handleAdd}
					isDisabled={create.isPending || selected.length === 0}
				>
					{create.isPending
						? "Adding"
						: `Add ${selected.length} ${
								selected.length === 1 ? "key" : "keys"
							}`}
				</Button>
			</DialogFooter>
		</Dialog>
	);
}
