/**
 * Paste an entire .env file.
 *
 * Why two steps: a paste can replace every value in an environment, so the
 * person must see the diff before committing. Review is explicit, errors are
 * tied to line numbers, and replace-all asks for the environment name.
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
import { Input } from "@org/ui/components/input";
import { Label } from "@org/ui/components/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@org/ui/components/select";
import { Textarea } from "@org/ui/components/textarea";
import { cn } from "cn";
import { FileUpIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import type {
	EnvironmentSummary,
	ImportPreviewResponse,
	ImportRow,
} from "./api";
import { useCommitImport, usePreviewImport } from "./hooks";

/** How many parsed rows the preview renders before summarising the rest. */
const PREVIEW_ROW_LIMIT = 80;

/** Label and colour for one row action. */
function actionStyle(action: ImportRow["action"]): {
	label: string;
	className: string;
} {
	switch (action) {
		case "create":
			return { label: "New", className: "text-success" };
		case "update":
			return { label: "Change", className: "text-warning" };
		case "unchanged":
			return { label: "Same", className: "text-app-text-muted" };
		default:
			return { label: "Error", className: "text-danger" };
	}
}

export function ImportDialog({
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
	const textId = useId();
	const modeId = useId();
	const confirmId = useId();
	const fileId = useId();
	const fileRef = useRef<HTMLInputElement>(null);

	const previewMutation = usePreviewImport(orgSlug, projectId, environment.id);
	const commitMutation = useCommitImport(orgSlug, projectId, environment.id);

	const [text, setText] = useState("");
	const [mode, setMode] = useState<"merge" | "replace_all">("merge");
	const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
	const [confirmName, setConfirmName] = useState("");
	const [error, setError] = useState<string | null>(null);

	const pending = previewMutation.isPending || commitMutation.isPending;
	const canReplaceAll = environment.canManage;
	// The server requires the typed name for every replace-all commit, including
	// a paste that removes nothing. Show the field whenever the mode is chosen.
	const needsConfirmation = mode === "replace_all";

	function resetPreview() {
		setPreview(null);
		setError(null);
	}

	async function handleFile(file: File | undefined) {
		if (!file) return;

		if (file.size > 1_048_576) {
			setError("That file is larger than 1 MB.");
			return;
		}

		const content = await file.text();
		setText(content);
		resetPreview();
	}

	async function handleReview() {
		setError(null);

		if (text.trim().length === 0) {
			setError("Paste a .env file first.");
			return;
		}

		try {
			const result = await previewMutation.mutateAsync({ text, mode });
			setPreview(result);
		} catch (caught) {
			setError(
				caught instanceof Error
					? caught.message
					: "Could not review the paste.",
			);
		}
	}

	async function handleImport() {
		if (!preview) return;

		setError(null);

		if (needsConfirmation && confirmName.trim() !== environment.name) {
			setError(`Type "${environment.name}" to replace the whole environment.`);
			return;
		}

		try {
			const result = await commitMutation.mutateAsync({
				text,
				mode,
				expectedVersion: preview.version,
				...(mode === "replace_all" ? { confirmName } : {}),
			});

			const parts = [
				result.created > 0 ? `${result.created} added` : null,
				result.updated > 0 ? `${result.updated} updated` : null,
				result.removed > 0 ? `${result.removed} removed` : null,
				result.unchanged > 0 ? `${result.unchanged} unchanged` : null,
			].filter(Boolean);

			toast.success(
				parts.length > 0 ? parts.join(", ") : "Nothing needed to change.",
			);

			onOpenChange(false);
		} catch (caught) {
			setError(
				caught instanceof Error
					? caught.message
					: "Could not import the variables.",
			);
		}
	}

	const renderedRows = preview?.rows.slice(0, PREVIEW_ROW_LIMIT) ?? [];
	const hiddenRows = Math.max(
		0,
		(preview?.rows.length ?? 0) - renderedRows.length,
	);

	return (
		<Dialog
			isOpen
			onOpenChange={onOpenChange}
			className="sm:max-w-6xl"
			showCloseButton
		>
			<DialogHeader>
				<DialogTitle>Paste environment variables</DialogTitle>
				<DialogDescription>
					Import into {environment.name}. Nothing is written until you review
					the diff and confirm.
				</DialogDescription>
			</DialogHeader>

			<div className="grid max-h-[70vh] min-h-0 flex-1 gap-6 overflow-y-auto md:grid-cols-2 md:overflow-hidden">
				<div className="flex min-h-0 flex-col gap-4">
					<div className="flex items-center justify-between gap-3">
						<Label htmlFor={modeId}>Import mode</Label>
						<Select
							aria-label="Import mode"
							name="import-mode"
							selectedKey={mode}
							onSelectionChange={(next) => {
								if (next === "merge" || next === "replace_all") {
									setMode(next);
									resetPreview();
								}
							}}
						>
							<SelectTrigger id={modeId} size="sm" className="w-48">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem id="merge" textValue="Merge">
									Merge keys
								</SelectItem>
								<SelectItem
									id="replace_all"
									textValue="Replace all"
									isDisabled={!canReplaceAll}
								>
									Replace all
								</SelectItem>
							</SelectContent>
						</Select>
					</div>

					{mode === "replace_all" && (
						<p className="border border-warning bg-warning-bg px-3 py-2 text-xs text-warning">
							Replace all removes every existing key that is not in the paste.
							Only admins and owners can use it.
						</p>
					)}

					<div className="flex min-h-0 flex-1 flex-col gap-2">
						<div className="flex items-center justify-between gap-3">
							<Label htmlFor={textId}>.env content</Label>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onPress={() => fileRef.current?.click()}
							>
								<FileUpIcon className="size-4" aria-hidden />
								Upload file
							</Button>
							<input
								ref={fileRef}
								id={fileId}
								name="import-file"
								type="file"
								accept=".env,.env.*,text/plain"
								className="sr-only"
								tabIndex={-1}
								onChange={(event) => {
									void handleFile(event.target.files?.[0]);
									event.target.value = "";
								}}
							/>
						</div>
						<Textarea
							id={textId}
							name="import-content"
							value={text}
							onChange={(event) => {
								setText(event.target.value);
								resetPreview();
							}}
							placeholder={
								"DATABASE_URL=postgres://localhost/app\nAPI_KEY=sk_live_..."
							}
							spellCheck={false}
							autoComplete="off"
							autoCapitalize="none"
							className="min-h-72 flex-1 resize-none font-mono text-xs"
							data-1p-ignore
							data-lpignore="true"
						/>
					</div>

					<div className="flex items-center justify-between gap-3">
						<p className="text-xs text-app-text-muted">
							Comments, blank lines, quotes and multi-line values are handled.
						</p>
						<Button
							type="button"
							variant="outline"
							onPress={handleReview}
							isDisabled={pending}
						>
							{pending ? "Reviewing" : "Review changes"}
						</Button>
					</div>
				</div>

				<div className="flex min-h-0 flex-col gap-3 border-t border-app-border pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
					{!preview ? (
						<div className="flex flex-1 flex-col items-center justify-center gap-2 border border-dashed border-app-border px-6 py-16 text-center">
							<p className="text-sm font-semibold text-app-text">
								Review before you import
							</p>
							<p className="max-w-xs text-sm text-app-text-muted">
								The preview shows what would be added, changed, removed or
								rejected. Existing values are compared but never shown.
							</p>
						</div>
					) : (
						<>
							<div className="flex flex-wrap gap-2">
								<Badge variant="secondary">{preview.summary.create} new</Badge>
								<Badge variant="secondary">
									{preview.summary.update} changed
								</Badge>
								<Badge variant="secondary">
									{preview.summary.unchanged} same
								</Badge>
								{mode === "replace_all" && (
									<Badge variant="secondary">
										{preview.summary.remove} removed
									</Badge>
								)}
								{preview.summary.error > 0 && (
									<Badge variant="destructive">
										{preview.summary.error} blocked
									</Badge>
								)}
							</div>

							<div className="min-h-0 flex-1 overflow-y-auto border border-app-border">
								<table className="w-full text-xs">
									<thead>
										<tr className="border-b border-app-border bg-app-panel-subtle">
											<th className="w-12 px-2 py-1.5 text-left font-semibold text-app-text-muted">
												Line
											</th>
											<th className="px-2 py-1.5 text-left font-semibold text-app-text-muted">
												Key
											</th>
											<th className="w-20 px-2 py-1.5 text-left font-semibold text-app-text-muted">
												Action
											</th>
										</tr>
									</thead>
									<tbody>
										{renderedRows.map((row) => {
											const style = actionStyle(row.action);

											return (
												<tr
													key={`${row.line}-${row.key}`}
													className="border-b border-app-border last:border-0"
												>
													<td className="px-2 py-1.5 tabular-nums text-app-text-muted">
														{row.line}
													</td>
													<td className="px-2 py-1.5">
														<code className="font-mono text-app-text">
															{row.key}
														</code>
														{row.reason && (
															<p className="text-[0.6875rem] text-app-text-muted">
																{row.reason}
															</p>
														)}
													</td>
													<td
														className={cn(
															"px-2 py-1.5 text-[0.625rem] font-semibold tracking-wider uppercase",
															style.className,
														)}
													>
														{style.label}
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>

							{hiddenRows > 0 && (
								<p className="text-xs text-app-text-muted">
									And {hiddenRows} more lines not shown.
								</p>
							)}

							{preview.issues.length > 0 && (
								<div className="max-h-28 overflow-y-auto border border-warning bg-warning-bg px-3 py-2">
									<ul className="flex flex-col gap-1 text-xs text-warning">
										{preview.issues.slice(0, 20).map((issue) => (
											<li key={`${issue.line}-${issue.code}-${issue.message}`}>
												Line {issue.line}: {issue.message}
											</li>
										))}
									</ul>
								</div>
							)}

							{needsConfirmation && (
								<div className="flex flex-col gap-2">
									<Label htmlFor={confirmId}>
										Type {environment.name} to confirm
									</Label>
									<Input
										id={confirmId}
										name="confirm-name"
										value={confirmName}
										onChange={(event) => setConfirmName(event.target.value)}
										autoComplete="off"
										spellCheck={false}
									/>
								</div>
							)}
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
			</div>

			<DialogFooter>
				<Button
					type="button"
					variant="outline"
					onPress={() => onOpenChange(false)}
					isDisabled={pending}
				>
					Cancel
				</Button>
				<Button
					type="button"
					onPress={handleImport}
					isDisabled={
						pending ||
						!preview ||
						preview.hasErrors ||
						(needsConfirmation && confirmName.trim() !== environment.name)
					}
				>
					{commitMutation.isPending ? "Importing" : "Import variables"}
				</Button>
			</DialogFooter>
		</Dialog>
	);
}
