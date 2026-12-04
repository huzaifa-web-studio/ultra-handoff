"use client";

/**
 * The all-variables matrix.
 *
 * Why a matrix: before changing a value, a team needs one view that answers
 * "which key exists where, and where is it still missing". The single
 * environment table is good for deep work in one environment; this view is the
 * map across all of them.
 *
 * Every cell is an action menu, not just a badge. From one cell a person can
 * edit that environment's copy, add a missing key with the key prefilled, or
 * copy a value from another readable environment. Copying is server side, so a
 * secret is never sent to the browser just to be written back.
 *
 * Missing keys are absent from `cells`, which is why the matrix renders a dash
 * rather than a fourth status. Values themselves are never loaded here.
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
import { cn } from "cn";
import {
	CircleDashedIcon,
	Columns3Icon,
	LockIcon,
	PencilIcon,
	PlusIcon,
} from "lucide-react";

import { formatDateTime } from "#/lib/date";
import type { CompareEnvironmentsResponse, EnvironmentSummary } from "./api";
import type { EditableVariable } from "./variable-editor-sheet";

type MatrixData = CompareEnvironmentsResponse;
type MatrixRow = MatrixData["rows"][number];
type MatrixCell = MatrixRow["cells"][string];

/** One copy source available to a target cell. */
type CopySource = {
	environmentId: string;
	environmentName: string;
	variableId: string;
};

/** A copy request from one matrix cell. */
type MatrixCopyRequest = {
	key: string;
	targetEnvironmentId: string;
	targetName: string;
	source: CopySource;
};

/** The status label shown inside a cell. */
function StatusContent({ cell }: { cell: MatrixCell | undefined }) {
	if (!cell) {
		return (
			<span aria-hidden className="text-xs text-app-text-muted">
				—
			</span>
		);
	}

	if (cell.status === "restricted") {
		return (
			<span className="inline-flex items-center gap-1 text-xs text-app-text-muted">
				<LockIcon className="size-3" aria-hidden />
				Restricted
			</span>
		);
	}

	if (cell.status === "unset") {
		return (
			<span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
				<CircleDashedIcon className="size-3" aria-hidden />
				Not set
			</span>
		);
	}

	return (
		<span className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
			<span aria-hidden className="size-1.5 bg-success" />
			Set
		</span>
	);
}

/** Turn one matrix cell into the shape the editor sheet accepts. */
function editableFromCell(rowKey: string, cell: MatrixCell): EditableVariable {
	return {
		id: cell.variableId,
		key: rowKey,
		note: cell.note,
		restricted: cell.restricted,
		valueSet: cell.valueSet,
		version: cell.version,
	};
}

/** One row, rendered once and reused by every environment column. */
function RowActions({
	row,
	environment,
	fullEnvironment,
	cell,
	canWrite,
	isArchived,
	sources,
	onEdit,
	onCopy,
}: {
	row: MatrixRow;
	environment: MatrixData["environments"][number];
	fullEnvironment: EnvironmentSummary | null;
	cell: MatrixCell | undefined;
	canWrite: boolean;
	isArchived: boolean;
	sources: CopySource[];
	onEdit: (
		environment: EnvironmentSummary,
		variable: EditableVariable | null,
		key: string,
	) => void;
	onCopy: (request: MatrixCopyRequest) => void;
}) {
	const canAdd = Boolean(fullEnvironment) && !cell && canWrite && !isArchived;
	const canEdit =
		Boolean(fullEnvironment) && Boolean(cell?.canEdit) && !isArchived;
	const label = `Actions for ${row.key} in ${environment.name}`;
	const edit = (variable: EditableVariable | null) => {
		if (fullEnvironment) onEdit(fullEnvironment, variable, row.key);
	};

	return (
		<DropdownMenuTrigger>
			<Button
				variant="ghost"
				size="sm"
				aria-label={label}
				className="h-full w-full justify-start rounded-none px-3 py-2 font-normal"
			>
				<StatusContent cell={cell} />
			</Button>
			<DropdownMenu>
				{cell ? (
					<DropdownMenuItem
						isDisabled={!canEdit}
						onAction={() => edit(editableFromCell(row.key, cell))}
					>
						<PencilIcon aria-hidden />
						Edit in {environment.name}
					</DropdownMenuItem>
				) : (
					<DropdownMenuItem isDisabled={!canAdd} onAction={() => edit(null)}>
						<PlusIcon aria-hidden />
						Add to {environment.name}
					</DropdownMenuItem>
				)}

				{cell && !cell.valueSet && (
					<DropdownMenuItem
						isDisabled={!canEdit}
						onAction={() => edit(editableFromCell(row.key, cell))}
					>
						<CircleDashedIcon aria-hidden />
						Set value
					</DropdownMenuItem>
				)}

				<DropdownMenuSeparator />

				<DropdownMenuSub>
					<DropdownMenuSubTrigger
						isDisabled={sources.length === 0 || !canWrite || isArchived}
					>
						Copy from environment
					</DropdownMenuSubTrigger>
					<DropdownMenuSubContent>
						{sources.map((source) => (
							<DropdownMenuItem
								key={source.environmentId}
								onAction={() =>
									onCopy({
										key: row.key,
										targetEnvironmentId: environment.id,
										targetName: environment.name,
										source,
									})
								}
							>
								From {source.environmentName}
							</DropdownMenuItem>
						))}
						{sources.length === 0 && (
							<DropdownMenuItem isDisabled>
								No other environment has a value
							</DropdownMenuItem>
						)}
					</DropdownMenuSubContent>
				</DropdownMenuSub>
			</DropdownMenu>
		</DropdownMenuTrigger>
	);
}

export function EnvironmentMatrix({
	data,
	environments,
	search,
	isArchived,
	onEdit,
	onCopy,
}: {
	data: MatrixData;
	/** Full summaries, used to open the editor with access settings. */
	environments: EnvironmentSummary[];
	search: string;
	isArchived: boolean;
	onEdit: (
		environment: EnvironmentSummary,
		variable: EditableVariable | null,
		key: string,
	) => void;
	onCopy: (request: MatrixCopyRequest) => void;
}) {
	const term = search.trim().toLowerCase();
	const visibleRows = term
		? data.rows.filter((row) => row.key.toLowerCase().includes(term))
		: data.rows;

	const envById = new Map(
		environments.map((environment) => [environment.id, environment]),
	);
	const missingCount = data.rows.reduce(
		(total, row) =>
			total +
			data.environments.filter((environment) => !row.cells[environment.id])
				.length,
		0,
	);
	const unsetCount = data.rows.reduce(
		(total, row) =>
			total +
			data.environments.filter(
				(environment) => row.cells[environment.id]?.status === "unset",
			).length,
		0,
	);

	if (data.rows.length === 0) {
		return (
			<div className="flex flex-col items-center gap-3 border border-dashed border-app-border bg-app-panel px-6 py-16 text-center">
				<Columns3Icon className="size-8 text-app-text-muted" aria-hidden />
				<div>
					<p className="text-sm font-semibold text-app-text">
						No variables across the project yet
					</p>
					<p className="mt-1 text-sm text-app-text-muted">
						Add a variable in any environment to see the matrix.
					</p>
				</div>
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<div className="flex flex-wrap items-center gap-3 text-xs text-app-text-muted">
				<span className="font-medium text-app-text">
					{visibleRows.length}
					{term && visibleRows.length !== data.rows.length
						? ` of ${data.rows.length}`
						: ""}{" "}
					{visibleRows.length === 1 ? "key" : "keys"}
				</span>
				<span aria-hidden>·</span>
				<span>
					{data.environments.length}{" "}
					{data.environments.length === 1 ? "environment" : "environments"}
				</span>
				<span aria-hidden>·</span>
				<span>{missingCount} missing</span>
				<span aria-hidden>·</span>
				<span>{unsetCount} with no value</span>
			</div>

			{visibleRows.length === 0 ? (
				<div className="flex flex-col items-center gap-2 border border-dashed border-app-border bg-app-panel px-6 py-12 text-center">
					<p className="text-sm font-semibold text-app-text">
						No keys match "{search}"
					</p>
					<p className="text-sm text-app-text-muted">
						Search only looks at key names, never at values.
					</p>
				</div>
			) : (
				<div className="min-h-0 flex-1 overflow-auto border border-app-border bg-app-panel">
					<table className="w-full border-collapse text-sm">
						<caption className="sr-only">
							Key presence and value state by environment. Values are not shown.
						</caption>
						<thead>
							<tr className="border-b border-app-border">
								<th
									scope="col"
									className="sticky top-0 left-0 z-20 min-w-56 bg-app-panel-subtle px-3 py-2 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
								>
									Key
								</th>
								{data.environments.map((environment) => (
									<th
										key={environment.id}
										scope="col"
										className="sticky top-0 z-10 min-w-36 bg-app-panel-subtle px-3 py-2 text-left text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase"
									>
										<span className="inline-flex items-center gap-1">
											{environment.name}
											{environment.isProtected && (
												<LockIcon className="size-3" aria-label="Protected" />
											)}
										</span>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{visibleRows.map((row) => (
								<tr
									key={row.key}
									className="border-b border-app-border last:border-0"
								>
									<td className="sticky left-0 z-10 bg-app-panel px-3 py-2 align-middle">
										<code className="font-mono text-xs font-semibold text-app-text">
											{row.key}
										</code>
									</td>
									{data.environments.map((environment) => {
										const cell = row.cells[environment.id];
										const fullEnvironment = envById.get(environment.id);
										const sources = fullEnvironment
											? data.environments
													.filter(
														(source) =>
															source.id !== environment.id &&
															row.cells[source.id]?.status === "set" &&
															row.cells[source.id]?.canReveal,
													)
													.map((source) => ({
														environmentId: source.id,
														environmentName: source.name,
														variableId: row.cells[source.id]?.variableId ?? "",
													}))
													.filter((source) => source.variableId.length > 0)
											: [];

										if (!fullEnvironment) return <td key={environment.id} />;

										return (
											<td
												key={environment.id}
												className={cn(
													"p-0 align-middle",
													!cell && "bg-app-panel-subtle/40",
												)}
												title={
													cell
														? `${row.key}: ${cell.status}. Updated ${formatDateTime(cell.updatedAt)}`
														: undefined
												}
											>
												<RowActions
													row={row}
													environment={environment}
													fullEnvironment={fullEnvironment}
													cell={cell}
													canWrite={environment.canWrite}
													isArchived={isArchived}
													sources={sources}
													onEdit={onEdit}
													onCopy={onCopy}
												/>
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			<div className="flex flex-wrap items-center gap-3 text-xs text-app-text-muted">
				<Badge variant="secondary">Set</Badge>
				<span>A value is stored.</span>
				<Badge variant="secondary">Not set</Badge>
				<span>The key exists without a value.</span>
				<Badge variant="secondary">—</Badge>
				<span>The key is missing in that environment.</span>
				<Badge variant="secondary">Restricted</Badge>
				<span>Only admins and owners can read it.</span>
			</div>
		</div>
	);
}
