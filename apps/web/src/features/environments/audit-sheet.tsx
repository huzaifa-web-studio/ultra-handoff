/**
 * Project environment audit trail.
 *
 * Why a sheet: the audit belongs to the environment tab and is opened while
 * looking at a value, so it should not take the person to another page. Paging
 * is a cursor, newest first, so the view cannot silently truncate.
 *
 * Reveals and exports are the entries that matter most, so they are labelled
 * plainly and the key name is shown next to them.
 *
 * Used by: environment-page.tsx.
 */

import { Badge } from "@org/ui/components/badge";
import { Button } from "@org/ui/components/button";
import {
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@org/ui/components/sheet";
import { Skeleton } from "@org/ui/components/skeleton";
import { ScrollTextIcon } from "lucide-react";

import { formatDateTime } from "#/lib/date";
import type { AuditEntry } from "./api";
import { useEnvironmentAudit } from "./hooks";

/** Human label for each action. */
const ACTION_LABELS: Record<string, string> = {
	"environment.created": "Environment created",
	"environment.updated": "Environment changed",
	"environment.deleted": "Environment deleted",
	"environment.restored": "Environment restored",
	"access.changed": "Access changed",
	"variable.created": "Variable added",
	"variable.updated": "Variable changed",
	"variable.renamed": "Variable renamed",
	"variable.deleted": "Variable deleted",
	"variable.restored": "Variable restored",
	"variable.revealed": "Value revealed",
	"environment.revealed": "All values revealed",
	"variable.exported": "Environment exported",
	"variables.imported": "Variables imported",
	"key.rotated": "Encryption key rotated",
};

/** True for the actions a security review cares most about. */
function isSensitive(entry: AuditEntry): boolean {
	return (
		entry.action === "variable.revealed" ||
		entry.action === "environment.revealed" ||
		entry.action === "variable.exported"
	);
}

/** A short detail line from the metadata, never including a value. */
function detailOf(entry: AuditEntry): string | null {
	const metadata = entry.metadata;

	if (entry.action === "variable.created" && metadata.placeholder === true) {
		return "Created with no value";
	}

	if (entry.action === "variables.imported") {
		const parts = [
			typeof metadata.created === "number" ? `${metadata.created} added` : null,
			typeof metadata.updated === "number"
				? `${metadata.updated} updated`
				: null,
			typeof metadata.removed === "number"
				? `${metadata.removed} removed`
				: null,
		].filter(Boolean);

		return parts.length > 0 ? parts.join(", ") : null;
	}

	if (entry.action === "variable.exported") {
		return typeof metadata.format === "string"
			? `Format ${metadata.format}`
			: null;
	}

	if (entry.action === "access.changed") {
		const previous = metadata.previousRole;
		const next = metadata.nextRole;

		return typeof previous === "string" && typeof next === "string"
			? `${previous} to ${next}`
			: null;
	}

	return null;
}

export function AuditSheet({
	orgSlug,
	projectId,
	environmentId,
	environmentName,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	environmentId: string | null;
	environmentName: string | null;
	onOpenChange: (open: boolean) => void;
}) {
	const audit = useEnvironmentAudit(orgSlug, projectId, true, environmentId);

	const entries = audit.data?.pages.flatMap((page) => page.entries) ?? [];

	return (
		<SheetContent
			isOpen
			onOpenChange={onOpenChange}
			side="right"
			size="wide"
			className="sm:max-w-2xl"
		>
			<SheetHeader className="border-b border-app-border">
				<SheetTitle>Audit trail</SheetTitle>
				<SheetDescription>
					{environmentName
						? `Reveals and changes in ${environmentName}.`
						: "Reveals and changes across every environment in this project."}{" "}
					Values are never recorded.
				</SheetDescription>
			</SheetHeader>

			<div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
				{audit.isPending && (
					<div className="flex flex-col gap-4">
						{Array.from({ length: 6 }).map((_, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: skeleton rows have no identity
							<div key={index} className="flex flex-col gap-2">
								<Skeleton className="h-4 w-56" />
								<Skeleton className="h-3 w-32" />
							</div>
						))}
					</div>
				)}

				{audit.isError && (
					<p className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger">
						{audit.error instanceof Error
							? audit.error.message
							: "Could not load the audit trail."}
					</p>
				)}

				{audit.isSuccess && entries.length === 0 && (
					<div className="flex flex-col items-center gap-2 border border-dashed border-app-border px-6 py-12 text-center">
						<ScrollTextIcon
							className="size-6 text-app-text-muted"
							aria-hidden
						/>
						<p className="text-sm font-semibold text-app-text">
							Nothing recorded yet
						</p>
						<p className="text-sm text-app-text-muted">
							The first change or reveal will appear here.
						</p>
					</div>
				)}

				{entries.length > 0 && (
					<ol className="flex flex-col">
						{entries.map((entry) => (
							<li
								key={entry.id}
								className="flex flex-col gap-1 border-b border-app-border py-3 last:border-0"
							>
								<div className="flex flex-wrap items-center gap-2">
									<span className="text-sm font-medium text-app-text">
										{ACTION_LABELS[entry.action] ?? entry.action}
									</span>
									{isSensitive(entry) && (
										<Badge variant="secondary">Sensitive</Badge>
									)}
								</div>

								<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-app-text-muted">
									<span>{entry.actor?.name ?? "Former member"}</span>
									<span aria-hidden>·</span>
									<span className="whitespace-nowrap tabular-nums">
										{formatDateTime(entry.createdAt)}
									</span>
									{entry.environmentName && (
										<>
											<span aria-hidden>·</span>
											<span>{entry.environmentName}</span>
										</>
									)}
									{entry.keyName && (
										<>
											<span aria-hidden>·</span>
											<code className="font-mono text-app-text">
												{entry.keyName}
											</code>
										</>
									)}
								</div>

								{detailOf(entry) && (
									<span className="text-[0.6875rem] text-app-text-muted">
										{detailOf(entry)}
									</span>
								)}
							</li>
						))}
					</ol>
				)}
			</div>

			<div className="flex flex-col gap-2 border-t border-app-border p-4">
				{audit.hasNextPage && (
					<Button
						variant="outline"
						onPress={() => {
							void audit.fetchNextPage();
						}}
						isDisabled={audit.isFetchingNextPage}
					>
						{audit.isFetchingNextPage ? "Loading" : "Load more"}
					</Button>
				)}
				<Button variant="ghost" onPress={() => onOpenChange(false)}>
					Close
				</Button>
			</div>
		</SheetContent>
	);
}
