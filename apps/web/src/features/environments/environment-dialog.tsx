/**
 * Create or edit an environment.
 *
 * Why access settings live here: the environment is the unit of visibility. One
 * dialog answers "who can read this", and the dangerous option (clients) needs
 * a typed confirmation instead of a single click.
 *
 * Used by: environment-page.tsx.
 */

import { Button } from "@org/ui/components/button";
import { Checkbox } from "@org/ui/components/checkbox";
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
import { useId, useState } from "react";
import { toast } from "sonner";

import type { EnvironmentSummary, EnvironmentViewer } from "./api";
import { useCreateEnvironment, useUpdateEnvironment } from "./hooks";

/** The four access levels, with copy a non technical reader understands. */
const ACCESS_OPTIONS = [
	{
		id: "member",
		label: "Everyone in the project",
		description: "Any project member can read and reveal these values.",
	},
	{
		id: "admin",
		label: "Admins and owners",
		description: "Members see that the environment exists but cannot open it.",
	},
	{
		id: "owner",
		label: "Owners only",
		description: "Only project owners can read and reveal these values.",
	},
	{
		id: "client",
		label: "Clients too",
		description:
			"Clients can read non restricted values. Use only for a client facing environment.",
	},
] as const;

type AccessId = (typeof ACCESS_OPTIONS)[number]["id"];

/** Rank the viewer so an option above their own role can be disabled. */
function rank(role: string): number {
	if (role === "owner") return 3;
	if (role === "admin") return 2;
	if (role === "member") return 1;
	return 0;
}

export function EnvironmentDialog({
	orgSlug,
	projectId,
	viewer,
	environment,
	onOpenChange,
}: {
	orgSlug: string;
	projectId: string;
	viewer: EnvironmentViewer;
	/** Null creates a new environment. */
	environment: EnvironmentSummary | null;
	onOpenChange: (open: boolean) => void;
}) {
	const nameId = useId();
	const descriptionId = useId();
	const accessId = useId();
	const protectedId = useId();
	const confirmId = useId();

	const create = useCreateEnvironment(orgSlug, projectId);
	const update = useUpdateEnvironment(orgSlug, projectId);

	const editing = environment !== null;
	const isOwner = viewer.projectRole === "owner";

	const [name, setName] = useState(environment?.name ?? "");
	const [description, setDescription] = useState(
		environment?.description ?? "",
	);
	const [access, setAccess] = useState<AccessId>(
		(environment?.minRevealRole as AccessId | undefined) ?? "member",
	);
	const [isProtected, setIsProtected] = useState(
		environment?.isProtected ?? false,
	);
	const [confirmName, setConfirmName] = useState("");
	const [error, setError] = useState<string | null>(null);

	const pending = create.isPending || update.isPending;
	// Confirm only when this save actually opens the environment to clients.
	const alreadyClient = environment?.minRevealRole === "client";
	const openingToClients = access === "client" && !alreadyClient;
	const viewerRank = rank(viewer.projectRole);
	const selectedOption = ACCESS_OPTIONS.find((option) => option.id === access);

	async function handleSubmit(event: React.FormEvent) {
		event.preventDefault();
		setError(null);

		const trimmed = name.trim();

		if (trimmed.length === 0) {
			setError("Give the environment a name.");
			return;
		}

		if (openingToClients && confirmName.trim() !== trimmed) {
			setError(`Type "${trimmed}" to confirm client access.`);
			return;
		}

		try {
			if (environment) {
				await update.mutateAsync({
					environmentId: environment.id,
					name: trimmed,
					description:
						description.trim().length > 0 ? description.trim() : null,
					minRevealRole: access,
					isProtected,
					...(openingToClients ? { confirmName } : {}),
				});

				toast.success(`${trimmed} was updated.`);
			} else {
				await create.mutateAsync({
					name: trimmed,
					description:
						description.trim().length > 0 ? description.trim() : null,
				});

				toast.success(`${trimmed} was created.`);
			}

			onOpenChange(false);
		} catch (caught) {
			setError(
				caught instanceof Error
					? caught.message
					: "Could not save the environment.",
			);
		}
	}

	return (
		<Dialog isOpen onOpenChange={onOpenChange} className="sm:max-w-lg">
			<form onSubmit={handleSubmit} className="flex flex-col gap-5">
				<DialogHeader>
					<DialogTitle>
						{editing ? "Environment settings" : "New environment"}
					</DialogTitle>
					<DialogDescription>
						{editing
							? "Rename the environment or change who can read it."
							: "A new environment starts open to project members. You can change that right after creating it."}
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-2">
					<Label htmlFor={nameId}>Name</Label>
					<Input
						id={nameId}
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="Preview"
						maxLength={60}
						required
					/>
				</div>

				<div className="flex flex-col gap-2">
					<Label htmlFor={descriptionId}>Description</Label>
					<Input
						id={descriptionId}
						value={description}
						onChange={(event) => setDescription(event.target.value)}
						placeholder="What this environment is for"
						maxLength={200}
					/>
				</div>

				{editing && (
					<>
						<div className="flex flex-col gap-2">
							<Label htmlFor={accessId}>Who can read this</Label>
							<Select
								aria-label="Who can read this environment"
								name="environment-access"
								selectedKey={access}
								onSelectionChange={(next) => {
									if (typeof next === "string") setAccess(next as AccessId);
								}}
							>
								<SelectTrigger id={accessId} className="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{ACCESS_OPTIONS.map((option) => (
										<SelectItem
											key={option.id}
											id={option.id}
											textValue={option.label}
											isDisabled={rank(option.id) > viewerRank}
										>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className="text-xs text-app-text-muted">
								{selectedOption?.description}
							</p>
						</div>

						{openingToClients && (
							<div className="flex flex-col gap-2 border border-warning bg-warning-bg p-3">
								<p className="text-xs text-warning">
									Clients will be able to read every non restricted value in
									this environment. Restricted values stay hidden from them.
								</p>
								<Label htmlFor={confirmId}>Type {name} to confirm</Label>
								<Input
									id={confirmId}
									value={confirmName}
									onChange={(event) => setConfirmName(event.target.value)}
									autoComplete="off"
									spellCheck={false}
								/>
							</div>
						)}

						<div className="flex flex-col gap-1 border border-app-border bg-app-panel-subtle p-3">
							<span className="flex items-center gap-2">
								<Checkbox
									id={protectedId}
									isSelected={isProtected}
									onChange={setIsProtected}
									isDisabled={!isOwner}
								/>
								<Label htmlFor={protectedId}>Protected</Label>
							</span>
							<p className="pl-6 text-xs text-app-text-muted">
								{isOwner
									? "A protected environment cannot be deleted until you unprotect it. Production starts protected."
									: "Only a project owner can change this."}
							</p>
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

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						onPress={() => onOpenChange(false)}
						isDisabled={pending}
					>
						Cancel
					</Button>
					<Button type="submit" isDisabled={pending}>
						{pending
							? "Saving"
							: editing
								? "Save changes"
								: "Create environment"}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	);
}
