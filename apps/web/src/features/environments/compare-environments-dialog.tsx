/**
 * Compare key presence across every readable environment.
 *
 * Why a matrix: before filling or promoting a key, a team needs to see which
 * environments have it, which have no value yet, and which are missing it
 * entirely. The read is metadata only, so no value is ever decrypted here.
 *
 * Used by: environment-page.tsx.
 */

import { Badge } from "@org/ui/components/badge";
import { Button } from "@org/ui/components/button";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@org/ui/components/dialog";
import { Skeleton } from "@org/ui/components/skeleton";
import { Columns3Icon, LockIcon } from "lucide-react";

import type { CompareEnvironmentsResponse } from "./api";
import { useCompareEnvironments } from "./hooks";

type CompareStatus =
	CompareEnvironmentsResponse["rows"][number]["cells"][string];

/** One cell in the matrix. */
function StatusCell({ status }: { status: CompareStatus | undefined }) {
	if (!status || status === "missing") {
		return <span className="text-xs text-app-text-muted">—</span>;
	}

	if (status === "set") {
		return <span className="text-xs font-medium text-success">Set</span>;
	}

	if (status === "unset") {
		return <span className="text-xs font-medium text-warning">Not set</span>;
	}

	return (
		<span className="inline-flex items-center gap-1 text-xs text-app-text-muted">
			<LockIcon className="size-3" aria-hidden />
			Restricted
		</span>
	);
}

export function CompareEnvironmentsDialog({
	orgSlug,
	projectId,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	onOpenChange: (open: boolean) => void;
}) {
	const compare = useCompareEnvironments(orgSlug, projectId, true);

	const environments = compare.data?.environments ?? [];
	const rows = compare.data?.rows ?? [];
	const unsetCount = rows.reduce(
		(total, row) =>
			total +
			Object.values(row.cells).filter((status) => status === "unset").length,
		0,
	);

	return (
		<Dialog isOpen onOpenChange={onOpenChange} className="sm:max-w-6xl">
			<DialogHeader>
				<DialogTitle>Compare environments</DialogTitle>
				<DialogDescription>
					Which keys exist where, and which still have no value. Values are
					never shown.
				</DialogDescription>
			</DialogHeader>

			<div className="flex min-h-0 flex-1 flex-col gap-3">
				{compare.isPending && (
					<div className="flex flex-col gap-2">
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
					</div>
				)}

				{compare.isError && (
					<p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
						{compare.error instanceof Error
							? compare.error.message
							: "Could not compare the environments."}
					</p>
				)}

				{compare.isSuccess && rows.length === 0 && (
					<div className="flex flex-col items-center gap-2 border border-dashed border-app-border px-6 py-12 text-center">
						<Columns3Icon className="size-6 text-app-text-muted" aria-hidden />
						<p className="text-sm font-semibold text-app-text">
							Nothing to compare yet
						</p>
						<p className="text-sm text-app-text-muted">
							Add a variable in any environment to see the matrix.
						</p>
					</div>
				)}

				{rows.length > 0 && (
					<>
						<div className="flex flex-wrap items-center gap-3 text-xs text-app-text-muted">
							<span className="font-medium text-app-text">
								{rows.length} {rows.length === 1 ? "key" : "keys"}
							</span>
							<span>·</span>
							<span>{environments.length} environments</span>
							<span>·</span>
							<span>
								{unsetCount} {unsetCount === 1 ? "cell has" : "cells have"} no
								value
							</span>
						</div>

						<div className="max-h-[60vh] overflow-auto border border-app-border">
							<table className="w-full border-collapse text-sm">
								<caption className="sr-only">
									Key presence by environment. Values are not shown.
								</caption>
								<thead>
									<tr className="border-b border-app-border bg-app-panel-subtle">
										<th
											scope="col"
											className="sticky top-0 left-0 z-10 min-w-48 bg-app-panel-subtle px-3 py-2 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
										>
											Key
										</th>
										{environments.map((environment) => (
											<th
												key={environment.id}
												scope="col"
												className="sticky top-0 z-10 min-w-28 bg-app-panel-subtle px-3 py-2 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
											>
												{environment.name}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{rows.map((row) => (
										<tr
											key={row.key}
											className="border-b border-app-border last:border-0"
										>
											<td className="sticky left-0 z-10 bg-app-panel px-3 py-2">
												<code className="font-mono text-xs font-semibold text-app-text">
													{row.key}
												</code>
											</td>
											{environments.map((environment) => (
												<td
													key={environment.id}
													className="px-3 py-2 align-middle"
												>
													<StatusCell status={row.cells[environment.id]} />
												</td>
											))}
										</tr>
									))}
								</tbody>
							</table>
						</div>

						<div className="flex flex-wrap items-center gap-3 text-xs text-app-text-muted">
							<Badge variant="secondary">Set</Badge>
							<span>A value is stored.</span>
							<Badge variant="secondary">Not set</Badge>
							<span>The key exists but has no value yet.</span>
							<Badge variant="secondary">—</Badge>
							<span>The key is missing here.</span>
							<Badge variant="secondary">Restricted</Badge>
							<span>Only admins and owners can read the value.</span>
						</div>
					</>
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
