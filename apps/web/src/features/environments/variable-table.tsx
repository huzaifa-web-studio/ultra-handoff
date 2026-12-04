/**
 * Variable table.
 *
 * Why a plain semantic table: it is the correct element for this data, keeps
 * keyboard and screen reader behaviour for free, and avoids pulling a column
 * model in for six fixed columns. The header is sticky so a long environment
 * stays readable.
 *
 * A value is masked until a deliberate reveal, and a restricted row shows a
 * lock instead of an empty cell so the reason is obvious.
 *
 * Used by: environment-page.tsx.
 */

import { Badge } from "@org/ui/components/badge";
import { Button } from "@org/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@org/ui/components/dropdown-menu";
import { Skeleton } from "@org/ui/components/skeleton";
import { Tooltip, TooltipTrigger } from "@org/ui/components/tooltip";
import {
	CircleDashedIcon,
	CopyIcon,
	EyeIcon,
	EyeOffIcon,
	HistoryIcon,
	LockIcon,
	MoreHorizontalIcon,
	PencilIcon,
	PlusIcon,
	SearchXIcon,
	Trash2Icon,
	UploadIcon,
} from "lucide-react";

import { formatDateTime } from "#/lib/date";
import type { VariableSummary } from "./api";
import { formatBytes } from "./copy";

/** One environment that can supply a value for a row. */
export type CopySourceOption = {
	id: string;
	name: string;
};

/** One row's actions. */
function RowActions({
	variable,
	canWrite,
	copySources,
	copySourcesLoading,
	onEdit,
	onHistory,
	onDelete,
	onCopyFrom,
}: {
	variable: VariableSummary;
	canWrite: boolean;
	copySources: CopySourceOption[];
	copySourcesLoading: boolean;
	onEdit: (variable: VariableSummary) => void;
	onHistory: (variable: VariableSummary) => void;
	onDelete: (variable: VariableSummary) => void;
	onCopyFrom: (variable: VariableSummary, sourceEnvironmentId: string) => void;
}) {
	return (
		<DropdownMenuTrigger>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={`Actions for ${variable.key}`}
			>
				<MoreHorizontalIcon aria-hidden />
			</Button>
			<DropdownMenu>
				<DropdownMenuItem
					isDisabled={!variable.canEdit || !canWrite}
					onAction={() => onEdit(variable)}
				>
					<PencilIcon aria-hidden />
					Edit
				</DropdownMenuItem>
				{!variable.valueSet && (
					<DropdownMenuItem
						isDisabled={!variable.canEdit || !canWrite}
						onAction={() => onEdit(variable)}
					>
						<CircleDashedIcon aria-hidden />
						Set value
					</DropdownMenuItem>
				)}
				<DropdownMenuItem
					isDisabled={variable.restricted && !variable.canReveal}
					onAction={() => onHistory(variable)}
				>
					<HistoryIcon aria-hidden />
					History
				</DropdownMenuItem>

				<DropdownMenuSub>
					<DropdownMenuSubTrigger isDisabled={!canWrite}>
						<CopyIcon aria-hidden />
						Copy from environment
					</DropdownMenuSubTrigger>
					<DropdownMenuSubContent>
						{copySourcesLoading && (
							<DropdownMenuItem isDisabled>
								Checking other environments...
							</DropdownMenuItem>
						)}
						{!copySourcesLoading &&
							copySources.map((source) => (
								<DropdownMenuItem
									key={source.id}
									onAction={() => onCopyFrom(variable, source.id)}
								>
									From {source.name}
								</DropdownMenuItem>
							))}
						{!copySourcesLoading && copySources.length === 0 && (
							<DropdownMenuItem isDisabled>
								No other environment has a value
							</DropdownMenuItem>
						)}
					</DropdownMenuSubContent>
				</DropdownMenuSub>

				<DropdownMenuSeparator />
				<DropdownMenuItem
					variant="destructive"
					isDisabled={!variable.canDelete || !canWrite}
					onAction={() => onDelete(variable)}
				>
					<Trash2Icon aria-hidden />
					Delete
				</DropdownMenuItem>
			</DropdownMenu>
		</DropdownMenuTrigger>
	);
}

/** The empty surface for a live environment with no variables. */
function EmptyState({
	search,
	canWrite,
	isClient,
	onAdd,
	onImport,
	onClearSearch,
}: {
	search: string;
	canWrite: boolean;
	isClient: boolean;
	onAdd: () => void;
	onImport: () => void;
	onClearSearch: () => void;
}) {
	if (search.trim().length > 0) {
		return (
			<div className="flex flex-col items-center gap-3 border border-app-border bg-app-panel px-6 py-16 text-center">
				<SearchXIcon className="size-8 text-app-text-muted" aria-hidden />
				<div>
					<p className="text-sm font-semibold text-app-text">
						No variables match "{search}"
					</p>
					<p className="mt-1 text-sm text-app-text-muted">
						Search only looks at key names, never at values.
					</p>
				</div>
				<Button variant="outline" size="sm" onPress={onClearSearch}>
					Clear search
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col items-center gap-4 border border-dashed border-app-border bg-app-panel px-6 py-16 text-center">
			<div className="flex size-12 items-center justify-center border border-app-border bg-app-panel-subtle">
				<LockIcon className="size-5 text-app-text-muted" aria-hidden />
			</div>
			<div className="max-w-md">
				<p className="text-base font-semibold text-app-text">
					{isClient
						? "Nothing shared here yet"
						: "No variables in this environment yet"}
				</p>
				<p className="mt-1 text-sm text-app-text-muted">
					Paste a .env file to add a whole environment at once, or add one
					variable by hand. Values are encrypted before they are stored.
				</p>
			</div>
			{canWrite && (
				<div className="flex flex-wrap items-center justify-center gap-2">
					<Button variant="outline" onPress={onImport}>
						<UploadIcon className="size-4" aria-hidden />
						Paste a .env
					</Button>
					<Button onPress={onAdd}>
						<PlusIcon className="size-4" aria-hidden />
						Add variable
					</Button>
				</div>
			)}
		</div>
	);
}

/** Loading rows keep the table shape, so the page does not jump. */
function LoadingRows() {
	return (
		<div className="border border-app-border bg-app-panel">
			{Array.from({ length: 6 }).map((_, index) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: skeleton rows have no identity
					key={index}
					className="flex items-center gap-6 border-b border-app-border px-4 py-3 last:border-0"
				>
					<Skeleton className="h-4 w-40" />
					<Skeleton className="h-4 w-32" />
					<Skeleton className="ml-auto h-4 w-24" />
				</div>
			))}
		</div>
	);
}

export function VariableTable({
	variables,
	isLoading,
	revealed,
	search,
	canWrite,
	isArchived,
	onReveal,
	onHide,
	onCopy,
	onEdit,
	onDelete,
	onHistory,
	onAdd,
	onImport,
	onClearSearch,
	onRestore,
	copySourcesFor,
	copySourcesLoading,
	onCopyFrom,
	mode,
	isClient,
}: {
	variables: VariableSummary[];
	isLoading: boolean;
	revealed: Record<string, string>;
	search: string;
	canWrite: boolean;
	isArchived: boolean;
	onReveal: (variable: VariableSummary) => void;
	onHide: (variableId: string) => void;
	onCopy: (variable: VariableSummary) => void;
	onEdit: (variable: VariableSummary) => void;
	onDelete: (variable: VariableSummary) => void;
	onHistory: (variable: VariableSummary) => void;
	onAdd: () => void;
	onImport: () => void;
	onClearSearch: () => void;
	onRestore: (variable: VariableSummary) => void;
	/** Other environments that hold this key with a revealable value. */
	copySourcesFor: (variable: VariableSummary) => CopySourceOption[];
	copySourcesLoading: boolean;
	onCopyFrom: (variable: VariableSummary, sourceEnvironmentId: string) => void;
	mode: "live" | "deleted";
	isClient: boolean;
}) {
	if (isLoading) return <LoadingRows />;

	if (variables.length === 0 && mode === "deleted") {
		return (
			<div className="flex flex-col items-center gap-3 border border-dashed border-app-border bg-app-panel px-6 py-16 text-center">
				<p className="text-sm font-semibold text-app-text">
					{search.trim().length > 0
						? `No deleted variables match "${search}"`
						: "Nothing in the trash"}
				</p>
				<p className="max-w-sm text-sm text-app-text-muted">
					Deleted variables stay here so they can be restored. Values remain
					encrypted while a variable is in the trash.
				</p>
			</div>
		);
	}

	if (variables.length === 0) {
		return (
			<EmptyState
				search={search}
				canWrite={canWrite && !isArchived}
				isClient={isClient}
				onAdd={onAdd}
				onImport={onImport}
				onClearSearch={onClearSearch}
			/>
		);
	}

	return (
		<div className="overflow-x-auto border border-app-border bg-app-panel">
			<table className="w-full min-w-[40rem] border-collapse text-sm">
				<caption className="sr-only">
					Environment variables. Values stay hidden until revealed.
				</caption>
				<thead>
					<tr className="border-b border-app-border">
						<th
							scope="col"
							className="sticky top-0 z-10 w-[32%] bg-app-panel px-4 py-3 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
						>
							Key
						</th>
						<th
							scope="col"
							className="sticky top-0 z-10 bg-app-panel px-4 py-3 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
						>
							Value
						</th>
						<th
							scope="col"
							className="sticky top-0 z-10 w-32 bg-app-panel px-4 py-3 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
						>
							Access
						</th>
						<th
							scope="col"
							className="sticky top-0 z-10 w-48 min-w-44 bg-app-panel px-4 py-3 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
						>
							Updated
						</th>
						<th
							scope="col"
							className="sticky top-0 z-10 w-32 bg-app-panel px-4 py-3 text-right text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
						>
							<span className="sr-only">Actions</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{variables.map((variable) => {
						const value = revealed[variable.id];
						const open = typeof value === "string";

						return (
							<tr
								key={variable.id}
								className="border-b border-app-border last:border-0 hover:bg-app-panel-subtle"
							>
								<td className="px-4 py-3 align-top">
									<div className="flex min-w-0 items-center gap-2">
										<code className="truncate font-mono text-xs font-semibold text-app-text">
											{variable.key}
										</code>
										{variable.restricted && (
											<LockIcon
												className="size-3 shrink-0 text-app-text-muted"
												aria-label="Restricted"
											/>
										)}
									</div>
									{variable.note && (
										<p className="mt-1 line-clamp-2 text-xs text-app-text-muted">
											{variable.note}
										</p>
									)}
								</td>

								<td className="px-4 py-3 align-top">
									{mode === "deleted" ? (
										<span className="inline-flex items-center gap-1.5 text-xs text-app-text-muted">
											<LockIcon className="size-3" aria-hidden />
											{variable.valueSet ? "Encrypted" : "Not set"}
										</span>
									) : !variable.valueSet ? (
										<div className="flex flex-wrap items-center gap-2">
											<span className="inline-flex items-center gap-1.5 text-xs text-app-text-muted">
												<CircleDashedIcon className="size-3" aria-hidden />
												Not set
											</span>
											{variable.canEdit && (
												<Button
													variant="outline"
													size="sm"
													onPress={() => onEdit(variable)}
												>
													Set value
												</Button>
											)}
										</div>
									) : open ? (
										<div className="flex items-start gap-2">
											<code className="max-h-28 min-w-0 flex-1 overflow-auto break-all whitespace-pre-wrap bg-app-panel-subtle px-2 py-1 font-mono text-xs text-app-text">
												{value}
											</code>
											<span className="shrink-0 text-[0.625rem] text-app-text-muted">
												Auto-hides
											</span>
											<Button
												variant="ghost"
												size="icon-sm"
												aria-label={`Hide ${variable.key}`}
												onPress={() => onHide(variable.id)}
											>
												<EyeOffIcon aria-hidden />
											</Button>
										</div>
									) : variable.canReveal ? (
										<div className="flex items-center gap-2">
											<span
												aria-hidden
												className="font-mono text-xs tracking-[0.2em] text-app-text-muted"
											>
												••••••••
											</span>
											<span className="text-[0.625rem] text-app-text-muted">
												{formatBytes(variable.valueLength)}
											</span>
										</div>
									) : (
										<span className="inline-flex items-center gap-1.5 text-xs text-app-text-muted">
											<LockIcon className="size-3" aria-hidden />
											Restricted
										</span>
									)}
								</td>

								<td className="px-4 py-3 align-top">
									<Badge variant="secondary">
										{mode === "deleted"
											? "Deleted"
											: variable.restricted
												? "Admins only"
												: "Project"}
									</Badge>
								</td>

								<td className="min-w-44 px-4 py-3 align-top">
									<div className="whitespace-nowrap text-xs tabular-nums text-app-text">
										{formatDateTime(
											mode === "deleted"
												? (variable.deletedAt ?? variable.updatedAt)
												: variable.updatedAt,
										)}
									</div>
									<div
										className="mt-0.5 max-w-40 truncate text-[0.6875rem] text-app-text-muted"
										title={
											mode === "deleted"
												? "Deleted"
												: (variable.updatedBy?.name ?? "Unknown")
										}
									>
										{mode === "deleted"
											? "Deleted"
											: (variable.updatedBy?.name ?? "Unknown")}
									</div>
								</td>

								<td className="px-4 py-3 align-top">
									<div className="flex items-center justify-end gap-1">
										{mode === "deleted" ? (
											<Button
												variant="outline"
												size="sm"
												onPress={() => onRestore(variable)}
												isDisabled={!variable.canRestore}
											>
												Restore
											</Button>
										) : (
											<>
												{variable.canReveal && (
													<>
														<TooltipTrigger>
															<Button
																variant="ghost"
																size="icon-sm"
																aria-label={
																	open
																		? `Hide ${variable.key}`
																		: `Reveal ${variable.key}`
																}
																aria-pressed={open}
																onPress={() =>
																	open
																		? onHide(variable.id)
																		: onReveal(variable)
																}
															>
																{open ? (
																	<EyeOffIcon aria-hidden />
																) : (
																	<EyeIcon aria-hidden />
																)}
															</Button>
															<Tooltip placement="top">
																{open
																	? "Hide and clear in 30 seconds"
																	: "Reveal for 30 seconds"}
															</Tooltip>
														</TooltipTrigger>

														<TooltipTrigger>
															<Button
																variant="ghost"
																size="icon-sm"
																aria-label={`Copy ${variable.key}`}
																onPress={() => onCopy(variable)}
															>
																<CopyIcon aria-hidden />
															</Button>
															<Tooltip placement="top">Copy value</Tooltip>
														</TooltipTrigger>
													</>
												)}

												{/*
												 * Clients can reveal and copy, but history is
												 * staff only and edit and delete are disabled.
												 * Hide the menu rather than offer dead actions.
												 */}
												{!isClient && (
													<RowActions
														variable={variable}
														canWrite={canWrite && !isArchived}
														copySources={copySourcesFor(variable)}
														copySourcesLoading={copySourcesLoading}
														onEdit={onEdit}
														onHistory={onHistory}
														onDelete={onDelete}
														onCopyFrom={onCopyFrom}
													/>
												)}
											</>
										)}
									</div>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}
