/**
 * Deleted environments and their restore action.
 *
 * Why this exists: the Undo toast is a short window. An owner who misses it
 * still needs a way back to a deleted environment and its variables, so the
 * trash is a real surface rather than a promise in a toast.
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
import { Skeleton } from "@org/ui/components/skeleton";
import { ArchiveRestoreIcon } from "lucide-react";
import { toast } from "sonner";

import { formatDateTime } from "#/lib/date";
import { useDeletedEnvironments, useRestoreEnvironment } from "./hooks";

export function DeletedEnvironmentsDialog({
	orgSlug,
	projectId,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	onOpenChange: (open: boolean) => void;
}) {
	const deleted = useDeletedEnvironments(orgSlug, projectId, true);
	const restore = useRestoreEnvironment(orgSlug, projectId);

	const environments = deleted.data?.environments ?? [];

	return (
		<Dialog isOpen onOpenChange={onOpenChange} className="sm:max-w-lg">
			<DialogHeader>
				<DialogTitle>Deleted environments</DialogTitle>
				<DialogDescription>
					Restoring an environment brings back its variables exactly as they
					were. Values stay encrypted the whole time.
				</DialogDescription>
			</DialogHeader>

			<div className="max-h-80 overflow-y-auto">
				{deleted.isPending && (
					<div className="flex flex-col gap-3">
						<Skeleton className="h-12 w-full" />
						<Skeleton className="h-12 w-full" />
					</div>
				)}

				{deleted.isError && (
					<p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
						{deleted.error instanceof Error
							? deleted.error.message
							: "Could not load the deleted environments."}
					</p>
				)}

				{deleted.isSuccess && environments.length === 0 && (
					<div className="border border-dashed border-app-border px-6 py-10 text-center">
						<p className="text-sm font-semibold text-app-text">
							Nothing deleted
						</p>
						<p className="mt-1 text-sm text-app-text-muted">
							Deleted environments appear here until they are restored.
						</p>
					</div>
				)}

				{environments.length > 0 && (
					<ul className="flex flex-col">
						{environments.map((environment) => (
							<li
								key={environment.id}
								className="flex items-center justify-between gap-3 border-b border-app-border py-3 last:border-0"
							>
								<div className="min-w-0">
									<p className="truncate text-sm font-medium text-app-text">
										{environment.name}
									</p>
									<p className="text-xs text-app-text-muted">
										{environment.variableCount}{" "}
										{environment.variableCount === 1 ? "variable" : "variables"}
										, deleted{" "}
										{environment.deletedAt ? (
											<span className="whitespace-nowrap tabular-nums">
												{formatDateTime(environment.deletedAt)}
											</span>
										) : (
											"recently"
										)}
									</p>
								</div>
								<Button
									variant="outline"
									size="sm"
									onPress={() => {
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
									}}
									isDisabled={restore.isPending}
								>
									<ArchiveRestoreIcon className="size-4" aria-hidden />
									Restore
								</Button>
							</li>
						))}
					</ul>
				)}
			</div>

			<DialogFooter>
				<Button variant="outline" onPress={() => onOpenChange(false)}>
					Close
				</Button>
			</DialogFooter>
		</Dialog>
	);
}
