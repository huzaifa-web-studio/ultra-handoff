/**
 * Project environments page.
 *
 * Why one component owns the wiring: the rail, the table, the dialogs and the
 * reveal lifetime all read the same selected environment. Keeping that state in
 * one place means switching environments closes a stale reveal, and a delete
 * closes the right editor.
 *
 * The page is a normal document tab: the tab bar sits above it, the rail stays
 * fixed, and the variable area scrolls on its own.
 *
 * Used by: routes/_app/$orgSlug.projects.$projectSlug.environments.tsx.
 */

import { Button } from "@org/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@org/ui/components/dropdown-menu";
import { Input } from "@org/ui/components/input";
import { Skeleton } from "@org/ui/components/skeleton";
import { cn } from "cn";
import {
	ArchiveIcon,
	ArchiveRestoreIcon,
	ChevronDownIcon,
	CircleDashedIcon,
	Columns3Icon,
	CopyIcon,
	GlobeIcon,
	KeyRoundIcon,
	LockIcon,
	MoreHorizontalIcon,
	PlusIcon,
	RefreshCwIcon,
	SearchIcon,
	ServerIcon,
	SettingsIcon,
	ShieldCheckIcon,
	Trash2Icon,
	UploadIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useProjectDetailBySlug } from "#/features/projects/hooks";
import { ProjectErrorState } from "#/features/projects/project-error-state";
import { ApiRequestError } from "#/lib/api";
import type { EnvironmentSummary, VariableSummary } from "./api";
import { AuditSheet } from "./audit-sheet";
import { copyText } from "./copy";
import { DeleteEnvironmentDialog } from "./delete-environment-dialog";
import { DeleteVariableDialog } from "./delete-variable-dialog";
import { DeletedEnvironmentsDialog } from "./deleted-environments-dialog";
import { EnvironmentDialog } from "./environment-dialog";
import { EnvironmentMatrix } from "./environment-matrix";
import { EnvironmentRail } from "./environment-rail";
import {
	useCompareEnvironments,
	useCopyVariable,
	useCreateEnvironment,
	useEnvironmentVariables,
	useExportEnvironment,
	useProjectEnvironments,
	useRestoreVariable,
	useRevealVariable,
} from "./hooks";
import { ImportDialog } from "./import-dialog";
import { MissingKeysDialog } from "./missing-keys-dialog";
import { useRevealedValues } from "./use-revealed-values";
import {
	type EditableVariable,
	VariableEditorSheet,
} from "./variable-editor-sheet";
import { VariableHistorySheet } from "./variable-history-sheet";
import { type CopySourceOption, VariableTable } from "./variable-table";

/** Stable empty list so the selection effect does not run on every render. */
const EMPTY_ENVIRONMENTS: EnvironmentSummary[] = [];

/** Pick the singular or plural noun for a count. */
function plural(count: number, singular: string): string {
	return count === 1 ? singular : `${singular}s`;
}

/** Small badge used in the header for access and protection. */
function EnvironmentFlag({
	icon: Icon,
	children,
}: {
	icon: typeof LockIcon;
	children: React.ReactNode;
}) {
	return (
		<span className="inline-flex items-center gap-1 border border-app-border bg-app-panel px-2 py-0.5 text-[0.625rem] font-semibold tracking-widest text-app-text-muted uppercase">
			<Icon className="size-3" aria-hidden />
			{children}
		</span>
	);
}

export function ProjectEnvironmentsPage({
	orgSlug,
	projectSlug,
}: {
	orgSlug: string;
	projectSlug: string;
}) {
	const projectQuery = useProjectDetailBySlug(orgSlug, projectSlug);
	const project = projectQuery.data?.project;
	const projectViewer = projectQuery.data?.viewer;
	const projectId = project?.id ?? null;

	const environmentsQuery = useProjectEnvironments(orgSlug, projectId);

	const environments =
		environmentsQuery.data?.environments ?? EMPTY_ENVIRONMENTS;
	const viewer = environmentsQuery.data?.viewer ?? null;

	const [selectedId, setSelectedId] = useState<string | null>(null);

	// Keep a valid selection as the list changes: a deleted environment falls
	// back to the first remaining one instead of leaving a dead pane.
	useEffect(() => {
		if (environments.length === 0) {
			if (selectedId !== null) setSelectedId(null);
			return;
		}

		if (!selectedId || !environments.some((item) => item.id === selectedId)) {
			setSelectedId(environments[0]?.id ?? null);
		}
	}, [environments, selectedId]);

	const selected =
		environments.find((environment) => environment.id === selectedId) ?? null;

	// Search is debounced so a fast typist does not send a request per key.
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const searchRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		const timer = setTimeout(() => setSearch(searchInput), 250);

		return () => clearTimeout(timer);
	}, [searchInput]);

	const reveal = useRevealedValues();

	const [showDeleted, setShowDeleted] = useState(false);
	const [view, setView] = useState<"environment" | "all">("environment");

	const variablesQuery = useEnvironmentVariables(
		orgSlug,
		projectId ?? "",
		selected?.id ?? null,
		search,
		showDeleted,
	);

	const revealVariable = useRevealVariable(
		orgSlug,
		projectId ?? "",
		selected?.id ?? "",
	);
	const exportEnvironment = useExportEnvironment(
		orgSlug,
		projectId ?? "",
		selected?.id ?? "",
	);
	const createEnvironment = useCreateEnvironment(orgSlug, projectId ?? "");
	const restoreVariable = useRestoreVariable(
		orgSlug,
		projectId ?? "",
		selected?.id ?? "",
	);

	const [showImport, setShowImport] = useState(false);
	const [environmentDialog, setEnvironmentDialog] = useState<
		"create" | "edit" | null
	>(null);
	const [deleteEnvironmentOpen, setDeleteEnvironmentOpen] = useState(false);
	const [editor, setEditor] = useState<{
		open: boolean;
		variable: VariableSummary | null;
	}>({ open: false, variable: null });
	const [historyVariable, setHistoryVariable] =
		useState<VariableSummary | null>(null);
	const [deleteVariable, setDeleteVariable] = useState<VariableSummary | null>(
		null,
	);
	const [auditOpen, setAuditOpen] = useState(false);
	const [trashOpen, setTrashOpen] = useState(false);
	const [missingKeysOpen, setMissingKeysOpen] = useState(false);
	const [matrixEditor, setMatrixEditor] = useState<{
		environmentId: string;
		variable: EditableVariable | null;
		initialKey?: string;
	} | null>(null);

	const matrixEnvironment = matrixEditor
		? (environments.find(
				(environment) => environment.id === matrixEditor.environmentId,
			) ?? null)
		: null;

	const isArchived = project?.status === "archived";
	const isClient = viewer?.isClient ?? projectViewer?.projectRole === "client";
	const canCompare = !isClient && Boolean(projectId);

	const compareQuery = useCompareEnvironments(
		orgSlug,
		projectId ?? "",
		canCompare,
	);
	const copyVariable = useCopyVariable(orgSlug, projectId ?? "");
	const variablePages = variablesQuery.data?.pages ?? [];
	const variables = variablePages.flatMap((page) => page.variables);
	const variableTotal = variablePages[0]?.total ?? 0;
	const canWrite = (selected?.canWrite ?? false) && !isArchived;
	const canRevealRestricted =
		viewer?.projectRole === "admin" || viewer?.projectRole === "owner";
	// Values the current viewer can actually copy, so the action is not offered
	// when every key in the environment is restricted to admins.
	const revealableCount = selected
		? selected.variableCount -
			(canRevealRestricted ? 0 : selected.restrictedCount)
		: 0;

	// Hide every revealed value when the environment changes.
	const selectedForReveal = selected?.id ?? null;

	useEffect(() => {
		// The selected id is the trigger even though it is not read here: a new
		// environment, or a deleted one that clears the selection, must hide
		// every value left over from the previous one.
		void selectedForReveal;
		reveal.hideAll();
		setShowDeleted(false);
		// A search from the previous environment must not make the new one look
		// empty, so both the field and the debounced term are cleared.
		setSearchInput("");
		setSearch("");
	}, [selectedForReveal, reveal.hideAll]);

	/*
	 * `/` focuses search, `n` opens a new variable, Escape hides every revealed
	 * value. The handler ignores keys typed into a field, so it never steals a
	 * character from a value being edited.
	 */
	useEffect(() => {
		function handleKey(event: KeyboardEvent) {
			if (event.key === "Escape") {
				reveal.hideAll();
				return;
			}

			const target = event.target as HTMLElement | null;
			const typing =
				target?.tagName === "INPUT" ||
				target?.tagName === "TEXTAREA" ||
				target?.isContentEditable;

			if (typing || event.metaKey || event.ctrlKey || event.altKey) return;

			if (event.key === "/") {
				event.preventDefault();
				searchRef.current?.focus();
				return;
			}

			if (event.key === "n" && selected?.canWrite && !isArchived) {
				event.preventDefault();
				setEditor({ open: true, variable: null });
			}
		}

		window.addEventListener("keydown", handleKey);

		return () => window.removeEventListener("keydown", handleKey);
	}, [isArchived, reveal.hideAll, selected]);

	const handleReveal = useCallback(
		async (variable: VariableSummary) => {
			try {
				const result = await revealVariable.mutateAsync(variable.id);
				reveal.reveal(variable.id, result.value);
			} catch (caught) {
				toast.error(
					caught instanceof Error
						? caught.message
						: "Could not reveal the value.",
				);
			}
		},
		[reveal, revealVariable],
	);

	const handleCopy = useCallback(
		async (variable: VariableSummary) => {
			try {
				const result = await revealVariable.mutateAsync(variable.id);
				const copied = await copyText(result.value);

				if (!copied) {
					toast.error(
						"Your browser blocked clipboard access. Reveal the value and copy it by hand.",
					);
					return;
				}

				toast.success(`${variable.key} copied to the clipboard.`);
			} catch (caught) {
				toast.error(
					caught instanceof Error
						? caught.message
						: "Could not copy the value.",
				);
			}
		},
		[revealVariable],
	);

	const handleRestoreVariable = useCallback(
		async (variable: VariableSummary) => {
			try {
				await restoreVariable.mutateAsync(variable.id);
				toast.success(`${variable.key} was restored.`);
			} catch (caught) {
				toast.error(
					caught instanceof Error
						? caught.message
						: "Could not restore the variable.",
				);
			}
		},
		[restoreVariable],
	);

	/** Other environments that can supply a value for this row. */
	const copySourcesFor = useCallback(
		(variable: VariableSummary): CopySourceOption[] => {
			const data = compareQuery.data;
			const row = data?.rows.find(
				(item) => item.key.toLowerCase() === variable.key.toLowerCase(),
			);

			if (!row || !selected || !data) return [];

			return data.environments.flatMap((environment) => {
				if (environment.id === selected.id) return [];

				const cell = row.cells[environment.id];

				return cell?.status === "set" && cell.canReveal
					? [{ id: environment.id, name: environment.name }]
					: [];
			});
		},
		[compareQuery.data, selected],
	);

	/** Copy one value into the selected environment from the row menu. */
	const handleCopyFrom = useCallback(
		async (variable: VariableSummary, sourceEnvironmentId: string) => {
			if (!selected) return;

			const row = compareQuery.data?.rows.find(
				(item) => item.key.toLowerCase() === variable.key.toLowerCase(),
			);
			const sourceCell = row?.cells[sourceEnvironmentId];

			if (!sourceCell) {
				toast.error("That environment no longer has this key.");
				return;
			}

			try {
				const result = await copyVariable.mutateAsync({
					targetEnvironmentId: selected.id,
					sourceEnvironmentId,
					sourceVariableId: sourceCell.variableId,
				});

				toast.success(
					result.created
						? `${variable.key} was added to ${selected.name}.`
						: `${variable.key} was copied into ${selected.name}.`,
				);
			} catch (caught) {
				toast.error(
					caught instanceof Error
						? caught.message
						: "Could not copy the value.",
				);
			}
		},
		[compareQuery.data, copyVariable, selected],
	);

	/** Copy one value from a matrix cell. */
	const handleMatrixCopy = useCallback(
		async ({
			key,
			targetEnvironmentId,
			targetName,
			source,
		}: {
			key: string;
			targetEnvironmentId: string;
			targetName: string;
			source: {
				environmentId: string;
				environmentName: string;
				variableId: string;
			};
		}) => {
			try {
				const result = await copyVariable.mutateAsync({
					targetEnvironmentId,
					sourceEnvironmentId: source.environmentId,
					sourceVariableId: source.variableId,
				});

				toast.success(
					result.created
						? `${key} was added to ${targetName}.`
						: `${key} was copied into ${targetName}.`,
				);
			} catch (caught) {
				toast.error(
					caught instanceof Error
						? caught.message
						: "Could not copy the value.",
				);
			}
		},
		[copyVariable],
	);

	const handleCopyAll = useCallback(
		async (format: "dotenv" | "json" | "shell") => {
			try {
				const result = await exportEnvironment.mutateAsync(format);
				const copied = await copyText(result.content);

				if (!copied) {
					toast.error(
						"Your browser blocked clipboard access. Try a smaller export.",
					);
					return;
				}

				const notes: string[] = [];

				if (result.omitted > 0) {
					notes.push(
						`${result.omitted} ${plural(result.omitted, "value")} ${
							result.omitted === 1 ? "was" : "were"
						} left out.`,
					);
				}

				if (result.unset > 0) {
					notes.push(
						`${result.unset} ${plural(result.unset, "key")} had no value and ${
							result.unset === 1 ? "was" : "were"
						} skipped.`,
					);
				}

				toast.success(
					`Copied ${result.count} ${plural(result.count, "variable")} as ${format === "dotenv" ? ".env" : format}.`,
					notes.length > 0 ? { description: notes.join(" ") } : undefined,
				);
			} catch (caught) {
				toast.error(
					caught instanceof Error
						? caught.message
						: "Could not export the environment.",
				);
			}
		},
		[exportEnvironment],
	);

	const headerFlags = useMemo(() => {
		if (!selected) return null;

		return (
			<div className="flex flex-wrap items-center gap-1.5">
				{selected.isProtected && (
					<EnvironmentFlag icon={LockIcon}>Protected</EnvironmentFlag>
				)}
				{selected.minRevealRole === "client" && (
					<EnvironmentFlag icon={GlobeIcon}>
						{isClient ? "Shared with clients" : "Clients can read"}
					</EnvironmentFlag>
				)}
				{!isClient && selected.restrictedCount > 0 && (
					<EnvironmentFlag icon={LockIcon}>
						{selected.restrictedCount} restricted
					</EnvironmentFlag>
				)}
				{selected.minRevealRole === "admin" && (
					<EnvironmentFlag icon={ShieldCheckIcon}>
						Admins and owners
					</EnvironmentFlag>
				)}
				{selected.minRevealRole === "owner" && (
					<EnvironmentFlag icon={ShieldCheckIcon}>Owners only</EnvironmentFlag>
				)}
			</div>
		);
	}, [selected, isClient]);

	if (projectQuery.isPending) {
		return (
			<div className="flex h-full min-h-0">
				<div className="hidden w-64 shrink-0 border-r border-app-border bg-app-panel-subtle p-5 lg:block">
					<Skeleton className="h-4 w-28" />
					<div className="mt-6 flex flex-col gap-3">
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
					</div>
				</div>
				<div className="flex-1 p-8">
					<Skeleton className="h-8 w-56" />
					<Skeleton className="mt-3 h-4 w-96 max-w-full" />
					<Skeleton className="mt-8 h-64 w-full" />
				</div>
			</div>
		);
	}

	if (projectQuery.isError && !projectQuery.data) {
		const status =
			projectQuery.error instanceof ApiRequestError
				? projectQuery.error.status
				: 0;

		return (
			<div className="p-8">
				<ProjectErrorState
					message={
						status === 403 || status === 404
							? "You do not have access to this project."
							: projectQuery.error instanceof Error
								? projectQuery.error.message
								: "Could not load the project."
					}
					onRetry={() => {
						void projectQuery.refetch();
					}}
					orgSlug={orgSlug}
				/>
			</div>
		);
	}

	if (!project) return null;

	if (environmentsQuery.isError) {
		return (
			<div className="p-8">
				<ProjectErrorState
					message={
						environmentsQuery.error instanceof Error
							? environmentsQuery.error.message
							: "Could not load the environments."
					}
					onRetry={() => {
						void environmentsQuery.refetch();
					}}
					orgSlug={orgSlug}
				/>
			</div>
		);
	}

	if (environmentsQuery.isPending) {
		return (
			<div className="flex h-full min-h-0">
				<div className="hidden w-64 shrink-0 border-r border-app-border bg-app-panel-subtle p-5 lg:block">
					<Skeleton className="h-4 w-28" />
					<div className="mt-6 flex flex-col gap-3">
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
					</div>
				</div>
				<div className="flex-1 p-8">
					<Skeleton className="h-8 w-56" />
					<Skeleton className="mt-8 h-64 w-full" />
				</div>
			</div>
		);
	}

	// A viewer with no readable environment gets a clear answer, not an empty
	// shell with no explanation.
	if (environments.length === 0) {
		return (
			<>
				<div className="flex h-full items-center justify-center p-8">
					<div className="flex max-w-md flex-col items-center gap-4 border border-dashed border-app-border bg-app-panel px-8 py-14 text-center">
						<KeyRoundIcon className="size-8 text-app-text-muted" aria-hidden />
						<div>
							<h1 className="text-lg font-bold tracking-wider text-app-text uppercase">
								No environments yet
							</h1>
							<p className="mt-2 text-sm text-app-text-muted">
								{isClient
									? "No environment has been shared with clients on this project."
									: viewer?.canCreate
										? "Create development, staging and production to keep each set of values separate."
										: "A project admin needs to create the first environment."}
							</p>
						</div>
						{viewer?.canCreate && !isArchived && (
							<div className="flex flex-wrap justify-center gap-2">
								<Button
									onPress={() => {
										createEnvironment.mutate(
											{
												name: "Development",
												description: "Local and feature branch configuration.",
											},
											{
												onSuccess: () =>
													toast.success("Development was created."),
												onError: (caught) =>
													toast.error(
														caught instanceof Error
															? caught.message
															: "Could not create the environment.",
													),
											},
										);
									}}
									isDisabled={createEnvironment.isPending}
								>
									<PlusIcon className="size-4" aria-hidden />
									Create development
								</Button>
								<Button
									variant="outline"
									onPress={() => setEnvironmentDialog("create")}
								>
									Custom environment
								</Button>
							</div>
						)}
					</div>
				</div>

				{/*
				 * The empty state offers a custom environment too, so the dialog
				 * has to be mounted here as well as in the main view.
				 */}
				{viewer && environmentDialog && (
					<EnvironmentDialog
						orgSlug={orgSlug}
						projectId={project.id}
						viewer={viewer}
						environment={null}
						onOpenChange={(open) => {
							if (!open) setEnvironmentDialog(null);
						}}
					/>
				)}
			</>
		);
	}

	return (
		<div className="flex h-full min-h-0">
			<EnvironmentRail
				environments={environments}
				selectedId={selectedId}
				allSelected={view === "all"}
				totalKeys={compareQuery.data?.rows.length ?? null}
				onSelect={(id) => {
					setSelectedId(id);
					setView("environment");
				}}
				onSelectAll={() => {
					reveal.hideAll();
					setView("all");
				}}
				onCreate={() => setEnvironmentDialog("create")}
				canCreate={(viewer?.canCreate ?? false) && !isArchived}
				isClient={isClient}
			/>

			<main className="flex min-h-0 min-w-0 flex-1 flex-col">
				<div className="shrink-0 border-b border-app-border px-4 pt-4 pb-4 sm:px-8 sm:pt-5">
					{/*
					 * Below `lg` the rail is replaced by one horizontal tab row.
					 * It carries the all-variables view and every environment, so
					 * the environment picker and the view switch are the same
					 * control instead of two stacked ones.
					 */}
					<nav
						aria-label="Environment views"
						className="mb-4 -mx-4 overflow-x-auto px-4 lg:hidden"
					>
						<div className="flex w-max min-w-full border-b border-app-border">
							{canCompare && (
								<button
									type="button"
									onClick={() => {
										reveal.hideAll();
										setView("all");
									}}
									aria-current={view === "all" ? "true" : undefined}
									className={cn(
										"flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-[0.7rem] font-semibold tracking-wider uppercase transition-colors",
										view === "all"
											? "border-app-focus text-app-text"
											: "border-transparent text-app-text-muted hover:text-app-text",
									)}
								>
									<Columns3Icon className="size-3.5" aria-hidden />
									All variables
									<span className="border border-app-border px-1.5 py-0.5 text-[0.625rem] tabular-nums text-app-text-muted">
										{compareQuery.data ? compareQuery.data.rows.length : "–"}
									</span>
								</button>
							)}

							{environments.map((environment) => {
								const active =
									view === "environment" && environment.id === selectedId;

								return (
									<button
										key={environment.id}
										type="button"
										onClick={() => {
											setSelectedId(environment.id);
											setView("environment");
										}}
										aria-current={active ? "true" : undefined}
										className={cn(
											"flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-[0.7rem] font-semibold tracking-wider uppercase transition-colors",
											active
												? "border-app-focus text-app-text"
												: "border-transparent text-app-text-muted hover:text-app-text",
										)}
									>
										<ServerIcon className="size-3.5" aria-hidden />
										{environment.name}
										<span className="border border-app-border px-1.5 py-0.5 text-[0.625rem] tabular-nums text-app-text-muted">
											{environment.variableCount}
										</span>
									</button>
								);
							})}
						</div>
					</nav>

					{view === "environment" && selected && (
						<>
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<h1 className="text-xl font-bold tracking-wider text-app-text uppercase">
											{selected.name}
										</h1>
										{headerFlags}
									</div>
									<p className="mt-1 max-w-2xl text-sm text-app-text-muted">
										{selected.description ??
											"Values are encrypted at rest and revealed only on request."}
									</p>
								</div>

								<div className="flex flex-wrap items-center gap-2">
									<DropdownMenuTrigger>
										<Button
											variant="outline"
											isDisabled={revealableCount === 0 || !selected.canReveal}
										>
											<CopyIcon className="size-4" aria-hidden />
											Copy all
											<ChevronDownIcon className="size-3" aria-hidden />
										</Button>
										<DropdownMenu>
											<DropdownMenuItem
												onAction={() => handleCopyAll("dotenv")}
											>
												Copy as .env
											</DropdownMenuItem>
											<DropdownMenuItem onAction={() => handleCopyAll("json")}>
												Copy as JSON
											</DropdownMenuItem>
											<DropdownMenuItem onAction={() => handleCopyAll("shell")}>
												Copy as shell exports
											</DropdownMenuItem>
										</DropdownMenu>
									</DropdownMenuTrigger>

									{canWrite && !showDeleted && (
										<Button
											variant="outline"
											onPress={() => setShowImport(true)}
										>
											<UploadIcon className="size-4" aria-hidden />
											Paste import
										</Button>
									)}

									{canWrite && !showDeleted && (
										<Button
											variant="outline"
											onPress={() => setMissingKeysOpen(true)}
										>
											<CircleDashedIcon className="size-4" aria-hidden />
											Add missing keys
										</Button>
									)}

									{canWrite && (
										<Button
											onPress={() => setEditor({ open: true, variable: null })}
										>
											<PlusIcon className="size-4" aria-hidden />
											Add variable
										</Button>
									)}

									{(selected.canManage || selected.canDelete) && (
										<DropdownMenuTrigger>
											<Button
												variant="ghost"
												size="icon"
												aria-label="Environment actions"
											>
												<MoreHorizontalIcon aria-hidden />
											</Button>
											<DropdownMenu>
												{viewer?.canCreate && !isArchived && (
													<DropdownMenuItem
														onAction={() => setEnvironmentDialog("create")}
													>
														<PlusIcon aria-hidden />
														New environment
													</DropdownMenuItem>
												)}
												{viewer?.canViewAudit && (
													<DropdownMenuItem onAction={() => setAuditOpen(true)}>
														<ShieldCheckIcon aria-hidden />
														Audit trail
													</DropdownMenuItem>
												)}
												{viewer?.projectRole === "owner" && !isArchived && (
													<DropdownMenuItem onAction={() => setTrashOpen(true)}>
														<ArchiveRestoreIcon aria-hidden />
														Deleted environments
													</DropdownMenuItem>
												)}
												{selected.canManage && !isArchived && (
													<DropdownMenuItem
														onAction={() => setEnvironmentDialog("edit")}
													>
														<SettingsIcon aria-hidden />
														Environment settings
													</DropdownMenuItem>
												)}
												{selected.canDelete &&
													!selected.isProtected &&
													!isArchived && (
														<>
															<DropdownMenuSeparator />
															<DropdownMenuItem
																variant="destructive"
																onAction={() => setDeleteEnvironmentOpen(true)}
															>
																<Trash2Icon aria-hidden />
																Delete environment
															</DropdownMenuItem>
														</>
													)}
											</DropdownMenu>
										</DropdownMenuTrigger>
									)}
								</div>
							</div>

							<div className="mt-4 flex flex-wrap items-center gap-3">
								<div className="relative w-full max-w-sm">
									<SearchIcon
										className="pointer-events-none absolute top-1/2 left-0 size-4 -translate-y-1/2 text-app-text-muted"
										aria-hidden
									/>
									<Input
										ref={searchRef}
										id="environment-search"
										name="environment-search"
										value={searchInput}
										onChange={(event) => setSearchInput(event.target.value)}
										placeholder="Search keys"
										aria-label="Search variable keys"
										autoComplete="off"
										spellCheck={false}
										className="pl-7"
									/>
								</div>
								<span className="text-xs tabular-nums text-app-text-muted">
									{variableTotal}{" "}
									{showDeleted ? "deleted" : plural(variableTotal, "variable")}
								</span>
								{searchInput.length > 0 && (
									<Button
										variant="ghost"
										size="sm"
										onPress={() => setSearchInput("")}
									>
										Clear
									</Button>
								)}
								{selected.canWrite && !isArchived && (
									<Button
										variant={showDeleted ? "default" : "ghost"}
										size="sm"
										onPress={() => {
											reveal.hideAll();
											setShowDeleted((current) => !current);
										}}
									>
										<ArchiveIcon className="size-4" aria-hidden />
										{showDeleted ? "View live" : "Deleted"}
									</Button>
								)}
							</div>
						</>
					)}

					{view === "all" && (
						<>
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<h1 className="text-xl font-bold tracking-wider text-app-text uppercase">
											All variables
										</h1>
									</div>
									<p className="mt-1 max-w-2xl text-sm text-app-text-muted">
										Every key across {environments.length}{" "}
										{plural(environments.length, "environment")}. Open a cell to
										edit it there, or copy a value from another environment.
									</p>
								</div>

								<div className="flex flex-wrap items-center gap-2">
									<Button
										variant="outline"
										onPress={() => {
											void compareQuery.refetch();
										}}
										isDisabled={compareQuery.isFetching}
									>
										<RefreshCwIcon className="size-4" aria-hidden />
										{compareQuery.isFetching ? "Refreshing" : "Refresh"}
									</Button>
								</div>
							</div>

							<div className="mt-4 flex flex-wrap items-center gap-3">
								<div className="relative w-full max-w-sm">
									<SearchIcon
										className="pointer-events-none absolute top-1/2 left-0 size-4 -translate-y-1/2 text-app-text-muted"
										aria-hidden
									/>
									<Input
										ref={searchRef}
										id="environment-search"
										name="environment-search"
										value={searchInput}
										onChange={(event) => setSearchInput(event.target.value)}
										placeholder="Search keys"
										aria-label="Search variable keys"
										autoComplete="off"
										spellCheck={false}
										className="pl-7"
									/>
								</div>
								<span className="text-xs tabular-nums text-app-text-muted">
									{compareQuery.data?.rows.length ?? 0} keys
								</span>
								{searchInput.length > 0 && (
									<Button
										variant="ghost"
										size="sm"
										onPress={() => setSearchInput("")}
									>
										Clear
									</Button>
								)}
							</div>
						</>
					)}
				</div>

				{view === "all" ? (
					<div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
						{compareQuery.isError && (
							<div className="border border-danger bg-danger-bg px-4 py-6 text-center">
								<p className="text-sm text-danger">
									{compareQuery.error instanceof Error
										? compareQuery.error.message
										: "Could not load the all-variables view."}
								</p>
								<Button
									variant="outline"
									size="sm"
									className="mt-3"
									onPress={() => {
										void compareQuery.refetch();
									}}
								>
									Try again
								</Button>
							</div>
						)}
						{compareQuery.isPending && !compareQuery.isError && (
							<div className="flex flex-col gap-2">
								<Skeleton className="h-10 w-full" />
								<Skeleton className="h-10 w-full" />
								<Skeleton className="h-10 w-full" />
							</div>
						)}
						{compareQuery.data && (
							<EnvironmentMatrix
								data={compareQuery.data}
								environments={environments}
								search={search}
								isArchived={isArchived}
								onEdit={(environment, variable, key) =>
									setMatrixEditor({
										environmentId: environment.id,
										variable,
										initialKey: variable ? undefined : key,
									})
								}
								onCopy={(request) => void handleMatrixCopy(request)}
							/>
						)}
					</div>
				) : (
					<div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
						{selected && variablesQuery.isError && (
							<div className="border border-danger bg-danger-bg px-4 py-6 text-center">
								<p className="text-sm text-danger">
									{variablesQuery.error instanceof Error
										? variablesQuery.error.message
										: "Could not load the variables."}
								</p>
								<Button
									variant="outline"
									size="sm"
									className="mt-3"
									onPress={() => {
										void variablesQuery.refetch();
									}}
								>
									Try again
								</Button>
							</div>
						)}

						{selected && !variablesQuery.isError && (
							<>
								<VariableTable
									variables={variables}
									isLoading={variablesQuery.isPending}
									revealed={reveal.values}
									search={search}
									canWrite={selected.canWrite}
									isArchived={isArchived}
									onReveal={handleReveal}
									onHide={reveal.hide}
									onCopy={handleCopy}
									onEdit={(variable) => setEditor({ open: true, variable })}
									onDelete={setDeleteVariable}
									onHistory={setHistoryVariable}
									onAdd={() => setEditor({ open: true, variable: null })}
									onImport={() => setShowImport(true)}
									onClearSearch={() => setSearchInput("")}
									onRestore={handleRestoreVariable}
									copySourcesFor={copySourcesFor}
									copySourcesLoading={compareQuery.isPending}
									onCopyFrom={(variable, sourceEnvironmentId) =>
										void handleCopyFrom(variable, sourceEnvironmentId)
									}
									mode={showDeleted ? "deleted" : "live"}
									isClient={isClient}
								/>
								{variablesQuery.hasNextPage && (
									<div className="mt-4 flex flex-col items-center gap-2">
										<Button
											variant="outline"
											onPress={() => {
												void variablesQuery.fetchNextPage();
											}}
											isDisabled={variablesQuery.isFetchingNextPage}
										>
											{variablesQuery.isFetchingNextPage
												? "Loading"
												: `Load more (${variables.length} of ${variableTotal})`}
										</Button>
										<p className="text-xs text-app-text-muted">
											Showing {variables.length} of {variableTotal}.
										</p>
									</div>
								)}
							</>
						)}
					</div>
				)}
			</main>

			{selected && showImport && (
				<ImportDialog
					orgSlug={orgSlug}
					projectId={project.id}
					environment={selected}
					onOpenChange={setShowImport}
				/>
			)}

			{selected && viewer && environmentDialog && (
				<EnvironmentDialog
					orgSlug={orgSlug}
					projectId={project.id}
					viewer={viewer}
					environment={environmentDialog === "edit" ? selected : null}
					onOpenChange={(open) => {
						if (!open) setEnvironmentDialog(null);
					}}
				/>
			)}

			{selected && deleteEnvironmentOpen && (
				<DeleteEnvironmentDialog
					orgSlug={orgSlug}
					projectId={project.id}
					environment={selected}
					onOpenChange={setDeleteEnvironmentOpen}
					onDeleted={() => setSelectedId(null)}
				/>
			)}

			{selected && editor.open && (
				<VariableEditorSheet
					orgSlug={orgSlug}
					projectId={project.id}
					environment={selected}
					environments={environments}
					variable={editor.variable}
					canRestrict={viewer?.projectRole !== "member" && !isClient}
					onOpenChange={(open) => {
						if (!open) setEditor({ open: false, variable: null });
					}}
				/>
			)}

			{selected && historyVariable && (
				<VariableHistorySheet
					orgSlug={orgSlug}
					projectId={project.id}
					environmentId={selected.id}
					variable={historyVariable}
					onOpenChange={(open) => {
						if (!open) setHistoryVariable(null);
					}}
				/>
			)}

			{selected && deleteVariable && (
				<DeleteVariableDialog
					orgSlug={orgSlug}
					projectId={project.id}
					environmentId={selected.id}
					variable={deleteVariable}
					onOpenChange={(open) => {
						if (!open) setDeleteVariable(null);
					}}
					onDeleted={() => setDeleteVariable(null)}
				/>
			)}

			{trashOpen && (
				<DeletedEnvironmentsDialog
					orgSlug={orgSlug}
					projectId={project.id}
					onOpenChange={setTrashOpen}
				/>
			)}

			{selected && missingKeysOpen && (
				<MissingKeysDialog
					orgSlug={orgSlug}
					projectId={project.id}
					environment={selected}
					onOpenChange={setMissingKeysOpen}
				/>
			)}

			{matrixEnvironment && matrixEditor && (
				<VariableEditorSheet
					key={`${matrixEnvironment.id}:${matrixEditor.variable?.id ?? matrixEditor.initialKey ?? "new"}`}
					orgSlug={orgSlug}
					projectId={project.id}
					environment={matrixEnvironment}
					environments={environments}
					variable={matrixEditor.variable}
					initialKey={matrixEditor.initialKey}
					canRestrict={viewer?.projectRole !== "member" && !isClient}
					onOpenChange={(open) => {
						if (!open) setMatrixEditor(null);
					}}
				/>
			)}

			{auditOpen && (
				<AuditSheet
					orgSlug={orgSlug}
					projectId={project.id}
					environmentId={selected?.id ?? null}
					environmentName={selected?.name ?? null}
					onOpenChange={setAuditOpen}
				/>
			)}
		</div>
	);
}
