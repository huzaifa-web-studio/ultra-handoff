/**
 * History of one variable.
 *
 * Why metadata only: a history that can print old secrets turns a small
 * convenience into a second reveal surface with no rate limit. This shows who
 * changed the key and when, which is what a team needs to trace a problem.
 *
 * Used by: environment-page.tsx.
 */

import { Button } from "@org/ui/components/button";
import {
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@org/ui/components/sheet";
import { Skeleton } from "@org/ui/components/skeleton";
import { FileClockIcon } from "lucide-react";

import { formatDateTime } from "#/lib/date";
import type { VariableSummary } from "./api";
import { useVariableHistory } from "./hooks";

/** Human label for a change kind. */
const CHANGE_LABELS: Record<string, string> = {
	created: "Created",
	updated: "Value changed",
	renamed: "Renamed",
	deleted: "Deleted",
	restored: "Restored",
};

export function VariableHistorySheet({
	orgSlug,
	projectId,
	environmentId,
	variable,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	environmentId: string;
	variable: VariableSummary;
	onOpenChange: (open: boolean) => void;
}) {
	const history = useVariableHistory(
		orgSlug,
		projectId,
		environmentId,
		variable.id,
	);

	return (
		<SheetContent
			isOpen
			onOpenChange={onOpenChange}
			side="right"
			size="wide"
			className="sm:max-w-lg"
		>
			<SheetHeader className="border-b border-app-border">
				<SheetTitle>History of {variable.key}</SheetTitle>
				<SheetDescription>
					Changes are kept for traceability. Previous values are encrypted and
					are not shown here.
				</SheetDescription>
			</SheetHeader>

			<div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
				{history.isPending && (
					<div className="flex flex-col gap-3">
						{Array.from({ length: 4 }).map((_, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: skeleton rows have no identity
							<div key={index} className="flex flex-col gap-2">
								<Skeleton className="h-4 w-40" />
								<Skeleton className="h-3 w-24" />
							</div>
						))}
					</div>
				)}

				{history.isError && (
					<p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
						{history.error instanceof Error
							? history.error.message
							: "Could not load the history."}
					</p>
				)}

				{history.data && history.data.entries.length === 0 && (
					<div className="flex flex-col items-center gap-2 border border-dashed border-app-border px-6 py-12 text-center">
						<FileClockIcon className="size-6 text-app-text-muted" aria-hidden />
						<p className="text-sm font-semibold text-app-text">
							No recorded changes yet
						</p>
						<p className="text-sm text-app-text-muted">
							The first edit will appear here.
						</p>
					</div>
				)}

				{history.data && history.data.entries.length > 0 && (
					<ol className="flex flex-col">
						{history.data.entries.map((entry) => (
							<li
								key={entry.id}
								className="flex flex-col gap-0.5 border-b border-app-border py-3 last:border-0"
							>
								<span className="text-sm font-medium text-app-text">
									{CHANGE_LABELS[entry.changeKind] ?? entry.changeKind}
								</span>
								{entry.changeKind === "renamed" && (
									<span className="text-xs text-app-text-muted">
										Previous name:{" "}
										<code className="font-mono text-app-text">{entry.key}</code>
									</span>
								)}
								{!entry.valueSet && (
									<span className="text-[0.6875rem] text-app-text-muted">
										No value
									</span>
								)}
								<span className="text-xs text-app-text-muted">
									{entry.changedBy?.name ?? "Former member"} on{" "}
									<span className="whitespace-nowrap tabular-nums">
										{formatDateTime(entry.createdAt)}
									</span>
								</span>
								{entry.restricted && (
									<span className="text-[0.6875rem] text-app-text-muted">
										Restricted variable
									</span>
								)}
							</li>
						))}
					</ol>
				)}
			</div>

			<div className="border-t border-app-border p-4">
				<Button
					variant="outline"
					className="w-full"
					onPress={() => onOpenChange(false)}
				>
					Close
				</Button>
			</div>
		</SheetContent>
	);
}
