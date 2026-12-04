/**
 * Create and edit one variable.
 *
 * Why a sheet and not an inline row: a private key or a long JSON value needs
 * room, and editing a secret deserves a deliberate Save. There is no autosave,
 * so a half typed value is never stored.
 *
 * An edit never loads the current value. The person ticks "Replace value" to
 * type a new one, which avoids fetching a secret just to rename a key.
 *
 * Used by: environment-page.tsx.
 */

import { Button } from "@org/ui/components/button";
import { Checkbox } from "@org/ui/components/checkbox";
import { Input } from "@org/ui/components/input";
import { Label } from "@org/ui/components/label";
import { MultiSelect } from "@org/ui/components/multi-select";
import {
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@org/ui/components/sheet";
import { Textarea } from "@org/ui/components/textarea";
import { useId, useState } from "react";
import { toast } from "sonner";

import type { EnvironmentSummary } from "./api";
import { useCreateVariable, useUpdateVariable } from "./hooks";

/**
 * The fields the editor needs from a variable.
 *
 * Why narrower than `VariableSummary`: the all-variables matrix has the same
 * fields from the compare read, without the timestamps and author rows that
 * only the table renders. Both shapes satisfy this type.
 */
export type EditableVariable = {
	id: string;
	key: string;
	note: string | null;
	restricted: boolean;
	valueSet: boolean;
	version: number;
};

/** The create and edit form for one variable. */
export function VariableEditorSheet({
	orgSlug,
	projectId,
	environment,
	environments,
	variable,
	initialKey,
	canRestrict,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	environment: EnvironmentSummary;
	/** Every environment in the project, for the multi-environment create. */
	environments: EnvironmentSummary[];
	/** Null creates a new variable. */
	variable: EditableVariable | null;
	/** Prefill the key when creating from a matrix cell. */
	initialKey?: string;
	/** True for project admins and owners. */
	canRestrict: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const keyId = useId();
	const valueId = useId();
	const noteId = useId();
	const replaceId = useId();
	const restrictedId = useId();

	const create = useCreateVariable(orgSlug, projectId, environment.id);
	const update = useUpdateVariable(orgSlug, projectId, environment.id);

	const editing = variable !== null;
	const placeholder = variable !== null && !variable.valueSet;

	const [key, setKey] = useState(variable?.key ?? initialKey ?? "");
	const [note, setNote] = useState(variable?.note ?? "");
	/*
	 * In an environment clients can read, a new variable starts restricted. That
	 * is the safer default: a team that wants a client to see a value has to
	 * turn the lock off deliberately. A member cannot set the flag, so the
	 * default must not force a value the server will reject.
	 */
	const [restricted, setRestricted] = useState(
		variable?.restricted ??
			(canRestrict && environment.minRevealRole === "client"),
	);
	const [replaceValue, setReplaceValue] = useState(!editing || placeholder);
	const [value, setValue] = useState("");
	const [targetIds, setTargetIds] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);

	const pending = create.isPending || update.isPending;
	const valueBytes = new TextEncoder().encode(value).length;
	const targetOptions = environments
		.filter((item) => item.id !== environment.id)
		.map((item) => ({
			value: item.id,
			label: item.name,
			description: item.canWrite
				? item.isProtected
					? "Protected, admins and owners"
					: "Writable"
				: "No write access, it will be skipped",
		}));

	async function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		setError(null);

		const trimmedKey = key.trim();

		if (trimmedKey.length === 0) {
			setError("Give the variable a name.");
			return;
		}

		if (valueBytes > 65_536) {
			setError("A value must be 64 KB or smaller.");
			return;
		}

		try {
			if (variable) {
				await update.mutateAsync({
					variableId: variable.id,
					key: trimmedKey,
					note: note.trim().length > 0 ? note.trim() : null,
					restricted,
					version: variable.version,
					...(replaceValue ? { value } : {}),
				});

				toast.success(
					placeholder
						? `${trimmedKey} now has a value.`
						: `${trimmedKey} was updated.`,
				);
			} else {
				const result = await create.mutateAsync({
					key: trimmedKey,
					value,
					note: note.trim().length > 0 ? note.trim() : null,
					restricted,
					...(targetIds.length > 0 ? { targetEnvironmentIds: targetIds } : {}),
				});

				if (result.skipped.length > 0) {
					toast.warning(
						`${trimmedKey} was added, with ${result.skipped.length} skipped.`,
						{
							description: result.skipped
								.map((item) => `${item.name}: ${item.reason}`)
								.join(" "),
						},
					);
				} else if (result.created.length > 0) {
					toast.success(`${trimmedKey} was added.`, {
						description: `Also created as Not set in ${result.created
							.map((item) => item.name)
							.join(", ")}.`,
					});
				} else {
					toast.success(`${trimmedKey} was added.`);
				}
			}

			onOpenChange(false);
		} catch (caught) {
			setError(
				caught instanceof Error
					? caught.message
					: "Could not save the variable.",
			);
		}
	}

	return (
		<SheetContent
			isOpen
			onOpenChange={onOpenChange}
			side="right"
			size="wide"
			className="sm:max-w-xl"
		>
			<form
				onSubmit={handleSubmit}
				className="flex h-full flex-col overflow-hidden"
			>
				<SheetHeader className="border-b border-app-border">
					<SheetTitle>{editing ? "Edit variable" : "New variable"}</SheetTitle>
					<SheetDescription>
						{placeholder
							? "This key has no value yet. Set one below."
							: editing
								? "The current value is never loaded here. Tick Replace value to set a new one."
								: `This value is encrypted before it is stored in ${environment.name}.`}
					</SheetDescription>
				</SheetHeader>

				<div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-8 py-6">
					<div className="flex flex-col gap-2">
						<Label htmlFor={keyId}>Key</Label>
						<Input
							id={keyId}
							value={key}
							onChange={(event) => setKey(event.target.value)}
							placeholder="DATABASE_URL"
							autoComplete="off"
							autoCapitalize="none"
							autoCorrect="off"
							spellCheck={false}
							className="font-mono"
							maxLength={128}
							required
						/>
						<p className="text-xs text-app-text-muted">
							Letters, numbers, dots, dashes and underscores. Must start with a
							letter or underscore.
						</p>
					</div>

					<div className="flex flex-col gap-2">
						{editing && (
							<span className="flex items-center gap-2">
								<Checkbox
									id={replaceId}
									isSelected={replaceValue}
									onChange={setReplaceValue}
								/>
								<Label htmlFor={replaceId}>Replace value</Label>
							</span>
						)}

						<Label htmlFor={valueId}>Value</Label>
						<Textarea
							id={valueId}
							value={value}
							onChange={(event) => setValue(event.target.value)}
							disabled={!replaceValue}
							placeholder={
								replaceValue
									? "The value to store"
									: "The current value stays as it is"
							}
							autoComplete="off"
							autoCapitalize="none"
							autoCorrect="off"
							spellCheck={false}
							data-1p-ignore
							data-lpignore="true"
							className="min-h-40 resize-y font-mono text-xs"
							maxLength={65_536}
						/>
						<div className="flex items-center justify-between gap-3 text-xs text-app-text-muted">
							<span>
								Values can span lines. Quotes and escapes are stored exactly as
								typed.
							</span>
							{replaceValue && (
								<span className="shrink-0 tabular-nums">
									{valueBytes.toLocaleString("en-GB")} / 65,536 bytes
								</span>
							)}
						</div>
					</div>

					<div className="flex flex-col gap-2">
						<Label htmlFor={noteId}>Note</Label>
						<Input
							id={noteId}
							value={note}
							onChange={(event) => setNote(event.target.value)}
							placeholder="What this value is for"
							maxLength={500}
						/>
						<p className="text-xs text-app-text-muted">
							Shown next to the key. Never treat a note as secret.
						</p>
					</div>

					{!editing && targetOptions.length > 0 && (
						<div className="flex flex-col gap-2 border border-app-border bg-app-panel-subtle p-4">
							<p className="text-sm font-medium text-app-text">
								Also create in
							</p>
							<MultiSelect
								options={targetOptions}
								selected={targetIds}
								onSelectedChange={setTargetIds}
								label="Also create this key in"
								placeholder="Create only in this environment"
								searchPlaceholder="Search environments"
								emptyMessage="No other environments."
							/>
							<p className="text-xs text-app-text-muted">
								Other environments get the key with no value. Fill each one
								later with Set value.
							</p>
						</div>
					)}

					<div className="flex flex-col gap-1 border border-app-border bg-app-panel-subtle p-4">
						<span className="flex items-center gap-2">
							<Checkbox
								id={restrictedId}
								isSelected={restricted}
								onChange={setRestricted}
								isDisabled={!canRestrict}
							/>
							<Label htmlFor={restrictedId}>Restricted</Label>
						</span>
						<p className="pl-6 text-xs text-app-text-muted">
							{canRestrict
								? "Only project admins and owners can reveal or copy a restricted value. Everyone else sees the key."
								: "Only project admins and owners can change a restricted variable."}
						</p>
					</div>

					{error && (
						<p
							role="alert"
							className="border border-danger bg-danger-bg px-3 py-2 text-sm text-danger"
						>
							{error}
						</p>
					)}
				</div>

				<SheetFooter className="border-t border-app-border">
					<div className="flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							onPress={() => onOpenChange(false)}
							isDisabled={pending}
						>
							Cancel
						</Button>
						<Button type="submit" isDisabled={pending}>
							{pending ? "Saving" : editing ? "Save changes" : "Add variable"}
						</Button>
					</div>
				</SheetFooter>
			</form>
		</SheetContent>
	);
}
