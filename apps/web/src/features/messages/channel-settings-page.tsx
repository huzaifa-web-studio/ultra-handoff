"use client";

/**
 * Channel settings page.
 *
 * Why a page instead of a dialog: the settings now cover identity, name,
 * topic, visibility, membership, notifications and lifecycle. That is too much
 * to fit in a modal without hiding sections behind an inner scroll area, and a
 * page gives the channel a stable URL that can be linked and reloaded.
 *
 * The page is split into cards, each owning one concern. Only the details card
 * writes the channel fields; the member and lifecycle cards act immediately
 * because a role change or an archive is a discrete action, not a draft.
 *
 * Used by: routes/_app/$orgSlug.messages.$conversationId.settings.tsx.
 */

import { Avatar, AvatarFallback, AvatarImage } from "@org/ui/components/avatar";
import { Button } from "@org/ui/components/button";
import { Input } from "@org/ui/components/input";
import { MultiSelect } from "@org/ui/components/multi-select";
import { Skeleton } from "@org/ui/components/skeleton";
import { Textarea } from "@org/ui/components/textarea";
import { useNavigate } from "@tanstack/react-router";
import {
	BellIcon,
	BellOffIcon,
	ChevronLeftIcon,
	RefreshCwIcon,
	UserMinusIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EntityAvatar } from "#/components/identity/entity-avatar";
import { IdentityEditor } from "#/components/identity/identity-editor";
import {
	type EntityIdentity,
	toEntityIdentity,
} from "#/components/identity/types";
import { PresenceDot, PresenceStatus } from "#/components/presence-dot";
import { authClient } from "#/features/auth/client";
import { initialsFor } from "#/lib/initials";
import type { ChannelSummary } from "./api";
import {
	useAddChannelMembers,
	useContacts,
	useConversation,
	useLeaveChannel,
	useRemoveChannelMember,
	useSetChannelArchived,
	useSetChannelMemberRole,
	useSetChannelMuted,
	useUpdateChannel,
} from "./hooks";

/** Read a thrown message, falling back to copy that names the action. */
function message(error: unknown, fallback: string): string {
	return error instanceof Error && error.message.length > 0
		? error.message
		: fallback;
}

type PendingAction = "leave" | "archive" | null;

/** Load the channel, then render the form with the loaded row. */
export function ChannelSettingsPage({
	orgSlug,
	conversationId,
}: {
	orgSlug: string;
	conversationId: string;
}) {
	const query = useConversation(orgSlug, conversationId);

	if (query.isPending) {
		return <ChannelSettingsSkeleton />;
	}

	if (!query.data) {
		return (
			<ChannelSettingsError
				orgSlug={orgSlug}
				conversationId={conversationId}
				message={
					query.error instanceof Error
						? query.error.message
						: "Could not load this channel."
				}
				onRetry={() => void query.refetch()}
			/>
		);
	}

	const conversation = query.data.conversation;

	// Only a group channel has these settings. A direct chat and a project room
	// are configured somewhere else, so a hand edited URL gets a clear answer
	// instead of a page full of controls that do not apply.
	if (conversation.scope !== "group") {
		return (
			<ChannelSettingsError
				orgSlug={orgSlug}
				conversationId={conversation.id}
				message="Only channels have a settings page. Open this room from its own screen."
			/>
		);
	}

	return (
		<ChannelSettingsContent
			key={conversation.id}
			orgSlug={orgSlug}
			conversation={conversation}
		/>
	);
}

function ChannelSettingsContent({
	orgSlug,
	conversation,
}: {
	orgSlug: string;
	conversation: ChannelSummary;
}) {
	const navigate = useNavigate();
	const { data: session } = authClient.useSession();
	const { data: activeOrg } = authClient.useActiveOrganization();
	const viewerId = session?.user.id ?? "";
	const organizationId = activeOrg?.id ?? "";

	const [title, setTitle] = useState(conversation.title ?? "");
	const [description, setDescription] = useState(
		conversation.description ?? "",
	);
	const [visibility, setVisibility] = useState<"public" | "private">(
		conversation.visibility,
	);
	const [identity, setIdentity] = useState<EntityIdentity>(() =>
		toEntityIdentity({
			kind: conversation.avatarKind,
			image: conversation.image,
			icon: conversation.avatarIcon,
			emoji: conversation.avatarEmoji,
			color: conversation.avatarColor,
		}),
	);
	const [newMembers, setNewMembers] = useState<string[]>([]);
	const [pending, setPending] = useState<PendingAction>(null);
	const [error, setError] = useState<string | null>(null);

	const archived = conversation.archivedAt !== null;
	const canManage = conversation.canManage;

	// Contacts only load for someone who can add people, so an ordinary member
	// does not pay for a request the page will not show.
	const contacts = useContacts(orgSlug, "", canManage && !archived);
	const update = useUpdateChannel(orgSlug, conversation.id);
	const addMembers = useAddChannelMembers(orgSlug, conversation.id);
	const removeMember = useRemoveChannelMember(orgSlug, conversation.id);
	const setRole = useSetChannelMemberRole(orgSlug, conversation.id);
	const setMuted = useSetChannelMuted(orgSlug, conversation.id);
	const setArchived = useSetChannelArchived(orgSlug, conversation.id);
	const leave = useLeaveChannel(orgSlug);

	const memberIds = new Set(
		conversation.participants.map((participant) => participant.userId),
	);
	const memberOptions = (contacts.data?.contacts ?? [])
		.filter((contact) => !memberIds.has(contact.userId))
		.map((contact) => ({
			value: contact.userId,
			label: contact.name,
			description: contact.role,
		}));

	/** Back to the timeline this page belongs to. */
	function goBack() {
		void navigate({
			to: "/$orgSlug/messages/$conversationId",
			params: { orgSlug, conversationId: conversation.id },
		});
	}

	/** Run one action and surface its own error without losing the page. */
	async function run(action: () => Promise<unknown>, fallback: string) {
		setError(null);

		try {
			await action();
			return true;
		} catch (actionError) {
			const text = message(actionError, fallback);
			setError(text);
			// The banner sits at the top of the scroll container. An action in the
			// members or danger card can fail while that banner is off screen, so a
			// toast makes the failure visible wherever the person is.
			toast.error(text);
			return false;
		}
	}

	async function saveDetails() {
		const saved = await run(async () => {
			const trimmedTitle = title.trim();

			if (trimmedTitle.length === 0) {
				// The route schema would otherwise return a raw validation message
				// such as "Expected string length greater or equal to 1".
				throw new Error("Enter a channel name.");
			}

			const result = await update.mutateAsync({
				title: trimmedTitle,
				description: description.trim() || null,
				visibility,
				image: identity.image,
				avatarKind: identity.kind,
				avatarIcon: identity.icon,
				avatarEmoji: identity.emoji,
				avatarColor: identity.color,
			});
			const channel = result.conversation;

			// The server normalises the name and the topic. Adopt the stored
			// values so the fields show what was saved instead of the raw text.
			setTitle(channel.title ?? "");
			setDescription(channel.description ?? "");
			setVisibility(channel.visibility);
			setIdentity(
				toEntityIdentity({
					kind: channel.avatarKind,
					image: channel.image,
					icon: channel.avatarIcon,
					emoji: channel.avatarEmoji,
					color: channel.avatarColor,
				}),
			);
		}, "Could not save the channel.");

		if (saved) toast.success("Channel settings saved.");
	}

	async function addPeople() {
		if (newMembers.length === 0) return;

		await run(async () => {
			await addMembers.mutateAsync(newMembers);
			setNewMembers([]);
		}, "Could not add those people.");
	}

	async function remove(userId: string) {
		await run(
			() => removeMember.mutateAsync(userId),
			"Could not remove that person.",
		);
	}

	async function changeRole(userId: string, role: "owner" | "member") {
		await run(
			() => setRole.mutateAsync({ userId, role }),
			"Could not change that role.",
		);
	}

	async function toggleMute() {
		await run(
			() => setMuted.mutateAsync(!conversation.muted),
			"Could not change the notification setting.",
		);
	}

	async function leaveChannel() {
		const left = await run(async () => {
			await leave.mutateAsync(conversation.id);
		}, "Could not leave the channel.");

		if (!left) {
			// The server refuses when this is the last owner. Reset the two step
			// button so a later attempt starts from a clear state.
			setPending(null);
			return;
		}

		toast.success("You left the channel.");
		void navigate({ to: "/$orgSlug/messages", params: { orgSlug } });
	}

	async function archiveChannel() {
		const archivedNow = await run(
			() => setArchived.mutateAsync(true),
			"Could not archive the channel.",
		);
		setPending(null);

		if (archivedNow) toast.success("Channel archived.");
	}

	async function restoreChannel() {
		const restored = await run(
			() => setArchived.mutateAsync(false),
			"Could not restore the channel.",
		);

		if (restored) toast.success("Channel restored.");
	}

	return (
		<div className="flex h-full min-h-0 flex-col">
			<header className="flex h-14 shrink-0 items-center gap-3 border-b border-app-border px-3 md:px-4">
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="Back to channel"
					onPress={goBack}
				>
					<ChevronLeftIcon aria-hidden />
				</Button>

				<div className="flex min-w-0 items-center gap-2.5">
					<EntityAvatar
						shape="square"
						name={conversation.title ?? "Channel"}
						kind={conversation.avatarKind}
						image={conversation.image}
						icon={conversation.avatarIcon}
						emoji={conversation.avatarEmoji}
						color={conversation.avatarColor}
						fallback="hash"
					/>
					<div className="min-w-0">
						<h1 className="truncate text-sm font-semibold text-app-text">
							Channel settings
						</h1>
						<p className="truncate text-xs text-app-text-muted">
							#{conversation.title ?? "Untitled channel"}
						</p>
					</div>
				</div>
			</header>

			<div className="min-h-0 flex-1 overflow-y-auto">
				<div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:p-6">
					{archived && (
						<p className="border border-warning bg-warning-bg p-3 text-sm text-app-text">
							This channel is archived. Restore it from the danger zone to edit
							details or post again.
						</p>
					)}

					{error && (
						<p
							role="alert"
							className="border border-danger bg-danger-bg p-3 text-sm text-danger"
						>
							{error}
						</p>
					)}

					{canManage && !archived ? (
						<DetailsCard
							organizationId={organizationId}
							orgSlug={orgSlug}
							title={title}
							description={description}
							visibility={visibility}
							identity={identity}
							isSaving={update.isPending}
							onTitleChange={setTitle}
							onDescriptionChange={setDescription}
							onVisibilityChange={setVisibility}
							onIdentityChange={setIdentity}
							onSave={() => void saveDetails()}
						/>
					) : (
						<ReadOnlyDetailsCard
							conversation={conversation}
							canManage={canManage}
						/>
					)}

					<MembersCard
						conversation={conversation}
						viewerId={viewerId}
						canManage={canManage && !archived}
						options={memberOptions}
						selected={newMembers}
						isAdding={addMembers.isPending}
						isLoadingContacts={contacts.isPending}
						isRemoving={removeMember.isPending}
						isChangingRole={setRole.isPending}
						onSelectedChange={setNewMembers}
						onAdd={() => void addPeople()}
						onRemove={(userId) => void remove(userId)}
						onChangeRole={(userId, role) => void changeRole(userId, role)}
					/>

					<NotificationsCard
						muted={conversation.muted}
						isPending={setMuted.isPending}
						onToggle={() => void toggleMute()}
					/>

					<DangerCard
						archived={archived}
						canManage={canManage}
						pending={pending}
						isArchiving={setArchived.isPending}
						isLeaving={leave.isPending}
						onArchive={() => {
							if (pending === "archive") {
								void archiveChannel();
							} else {
								setPending("archive");
							}
						}}
						onRestore={() => void restoreChannel()}
						onLeave={() => {
							if (pending === "leave") {
								void leaveChannel();
							} else {
								setPending("leave");
							}
						}}
					/>
				</div>
			</div>
		</div>
	);
}

/** One bordered card with a heading and a short explanation. */
function SettingsSection({
	title,
	description,
	children,
	actions,
	danger = false,
}: {
	title: string;
	description: string;
	children: React.ReactNode;
	actions?: React.ReactNode;
	/** Use the danger heading treatment for an irreversible section. */
	danger?: boolean;
}) {
	return (
		<section className="flex flex-col border border-app-border bg-app-panel">
			<header className="flex flex-wrap items-start justify-between gap-3 border-b border-app-border p-4">
				<div className="min-w-0">
					<h2
						className={
							danger
								? "text-sm font-semibold text-danger"
								: "text-sm font-semibold text-app-text"
						}
					>
						{title}
					</h2>
					<p className="mt-1 text-sm text-app-text-muted">{description}</p>
				</div>
				{actions}
			</header>
			<div className="flex flex-col gap-4 p-4">{children}</div>
		</section>
	);
}

function DetailsCard({
	organizationId,
	orgSlug,
	title,
	description,
	visibility,
	identity,
	isSaving,
	onTitleChange,
	onDescriptionChange,
	onVisibilityChange,
	onIdentityChange,
	onSave,
}: {
	organizationId: string;
	orgSlug: string;
	title: string;
	description: string;
	visibility: "public" | "private";
	identity: EntityIdentity;
	isSaving: boolean;
	onTitleChange: (value: string) => void;
	onDescriptionChange: (value: string) => void;
	onVisibilityChange: (value: "public" | "private") => void;
	onIdentityChange: (value: EntityIdentity) => void;
	onSave: () => void;
}) {
	return (
		<SettingsSection
			title="Details"
			description="Set how this channel appears to the workspace."
		>
			<IdentityEditor
				organizationId={organizationId}
				organizationSlug={orgSlug}
				purpose="channel-avatar"
				name={title || "Untitled channel"}
				value={identity}
				onChange={onIdentityChange}
				disabled={isSaving}
				confirmImageRemoval={false}
			/>

			<div className="grid gap-4 md:grid-cols-[1fr_12rem]">
				<label
					htmlFor="channel-settings-name"
					className="flex flex-col gap-1 text-sm"
				>
					<span className="font-medium text-app-text">Name</span>
					<Input
						id="channel-settings-name"
						value={title}
						onChange={(event) => onTitleChange(event.target.value)}
						maxLength={80}
					/>
				</label>

				<label
					htmlFor="channel-settings-visibility"
					className="flex flex-col gap-1 text-sm"
				>
					<span className="font-medium text-app-text">Who can join</span>
					<select
						id="channel-settings-visibility"
						value={visibility}
						onChange={(event) =>
							onVisibilityChange(
								event.target.value === "public" ? "public" : "private",
							)
						}
						className="h-9 border border-app-border bg-app-panel px-2 text-sm text-app-text"
					>
						<option value="public">Public</option>
						<option value="private">Private</option>
					</select>
				</label>
			</div>

			<label
				htmlFor="channel-settings-description"
				className="flex flex-col gap-1 text-sm"
			>
				<span className="font-medium text-app-text">Topic</span>
				<Textarea
					id="channel-settings-description"
					value={description}
					onChange={(event) => onDescriptionChange(event.target.value)}
					maxLength={280}
					rows={3}
					placeholder="What is this channel for?"
				/>
			</label>

			<div className="flex flex-wrap items-center justify-between gap-3 border-t border-app-border pt-4">
				<p className="text-xs text-app-text-muted">
					Details and the avatar save together.
				</p>
				<Button size="sm" onPress={onSave} isDisabled={isSaving}>
					Save changes
				</Button>
			</div>
		</SettingsSection>
	);
}

/** The read only view for a member who is not a channel owner. */
function ReadOnlyDetailsCard({
	conversation,
	canManage,
}: {
	conversation: ChannelSummary;
	canManage: boolean;
}) {
	return (
		<SettingsSection
			title="Details"
			description={
				canManage
					? "Restore the channel to change these details."
					: "Only channel owners can change these details."
			}
		>
			<div className="flex items-center gap-3">
				<EntityAvatar
					size="lg"
					shape="square"
					name={conversation.title ?? "Channel"}
					kind={conversation.avatarKind}
					image={conversation.image}
					icon={conversation.avatarIcon}
					emoji={conversation.avatarEmoji}
					color={conversation.avatarColor}
					fallback="hash"
				/>
				<div className="flex min-w-0 flex-col">
					<span className="truncate font-medium text-app-text">
						{conversation.title ?? "Untitled channel"}
					</span>
					<span className="truncate text-sm text-app-text-muted">
						{conversation.visibility === "private"
							? "Private channel"
							: "Public channel"}
					</span>
				</div>
			</div>

			<p className="text-sm text-app-text-muted">
				{conversation.description || "No topic yet."}
			</p>
		</SettingsSection>
	);
}

function MembersCard({
	conversation,
	viewerId,
	canManage,
	options,
	selected,
	isAdding,
	isLoadingContacts,
	isRemoving,
	isChangingRole,
	onSelectedChange,
	onAdd,
	onRemove,
	onChangeRole,
}: {
	conversation: ChannelSummary;
	viewerId: string;
	canManage: boolean;
	options: { value: string; label: string; description: string }[];
	selected: string[];
	isAdding: boolean;
	isLoadingContacts: boolean;
	isRemoving: boolean;
	isChangingRole: boolean;
	onSelectedChange: (value: string[]) => void;
	onAdd: () => void;
	onRemove: (userId: string) => void;
	onChangeRole: (userId: string, role: "owner" | "member") => void;
}) {
	return (
		<SettingsSection
			title={`Members (${conversation.memberCount})`}
			description={
				canManage
					? "Add people, promote an owner, or remove a member."
					: "People who can read and post in this channel."
			}
		>
			{canManage && (
				<div className="flex items-end gap-2">
					<div className="flex-1">
						<MultiSelect
							options={options}
							selected={selected}
							onSelectedChange={onSelectedChange}
							label="Add people"
							placeholder="Add people"
							searchPlaceholder="Search name or email"
							emptyMessage="No one matches that search."
							disabled={isAdding || isLoadingContacts}
						/>
					</div>
					<Button
						size="sm"
						onPress={onAdd}
						isDisabled={selected.length === 0 || isAdding}
					>
						Add
					</Button>
				</div>
			)}

			<ul className="flex flex-col border border-app-border">
				{conversation.participants.map((participant) => (
					<li
						key={participant.userId}
						className="flex flex-wrap items-center gap-2 border-b border-app-border px-3 py-2 last:border-b-0"
					>
						<span className="relative inline-flex shrink-0">
							<Avatar size="sm">
								{participant.image && (
									<AvatarImage src={participant.image} alt="" />
								)}
								<AvatarFallback>{initialsFor(participant.name)}</AvatarFallback>
							</Avatar>
							<PresenceDot userId={participant.userId} size="sm" />
						</span>
						<span className="min-w-0 flex-1">
							<span className="block truncate text-sm text-app-text">
								{participant.name}
							</span>
							<span className="block text-xs text-app-text-muted">
								{participant.role === "owner" ? "Owner" : "Member"}
							</span>
						</span>
						{/*
						 * The dot is colour only, so the same state is repeated here
						 * for assistive tech. It is clipped, not displayed.
						 */}
						<PresenceStatus userId={participant.userId} className="sr-only" />

						{participant.userId === viewerId ? (
							<span className="text-xs text-app-text-muted">You</span>
						) : (
							canManage && (
								<>
									<Button
										size="sm"
										variant="ghost"
										onPress={() =>
											onChangeRole(
												participant.userId,
												participant.role === "owner" ? "member" : "owner",
											)
										}
										isDisabled={isChangingRole}
									>
										{participant.role === "owner"
											? "Make member"
											: "Make owner"}
									</Button>
									<Button
										size="icon-sm"
										variant="ghost"
										aria-label={`Remove ${participant.name}`}
										onPress={() => onRemove(participant.userId)}
										isDisabled={isRemoving}
									>
										<UserMinusIcon aria-hidden />
									</Button>
								</>
							)
						)}
					</li>
				))}
			</ul>
		</SettingsSection>
	);
}

function NotificationsCard({
	muted,
	isPending,
	onToggle,
}: {
	muted: boolean;
	isPending: boolean;
	onToggle: () => void;
}) {
	return (
		<SettingsSection
			title="Notifications"
			description="Choose whether this channel can send you a bell or a push."
		>
			<Button
				variant="outline"
				size="sm"
				onPress={onToggle}
				isDisabled={isPending}
				className="justify-start"
			>
				{muted ? <BellIcon aria-hidden /> : <BellOffIcon aria-hidden />}
				{muted ? "Unmute channel" : "Mute channel"}
			</Button>
			<p className="text-xs text-app-text-muted">
				A muted channel still shows unread, but sends no bell or push.
			</p>
		</SettingsSection>
	);
}

function DangerCard({
	archived,
	canManage,
	pending,
	isArchiving,
	isLeaving,
	onArchive,
	onRestore,
	onLeave,
}: {
	archived: boolean;
	canManage: boolean;
	pending: PendingAction;
	isArchiving: boolean;
	isLeaving: boolean;
	onArchive: () => void;
	onRestore: () => void;
	onLeave: () => void;
}) {
	return (
		<SettingsSection
			title="Danger zone"
			description={
				!canManage
					? "Leave this channel when you no longer want it in your sidebar."
					: archived
						? "Restore the channel for everyone, or leave it yourself."
						: "Archive the channel for everyone, or leave it yourself."
			}
			danger
		>
			{canManage &&
				(archived ? (
					<Button
						variant="outline"
						size="sm"
						onPress={onRestore}
						isDisabled={isArchiving}
						className="justify-start"
					>
						Restore channel
					</Button>
				) : (
					<Button
						variant="outline"
						size="sm"
						onPress={onArchive}
						isDisabled={isArchiving}
						className="justify-start"
					>
						{pending === "archive"
							? "Click again to archive"
							: "Archive channel"}
					</Button>
				))}

			<Button
				variant="outline"
				size="sm"
				onPress={onLeave}
				isDisabled={isLeaving}
				className="justify-start"
			>
				{pending === "leave" ? "Click again to leave" : "Leave channel"}
			</Button>
		</SettingsSection>
	);
}

/** A loading shape that matches the page, so the layout does not jump. */
function ChannelSettingsSkeleton() {
	return (
		<div className="flex h-full min-h-0 flex-col">
			<header className="flex h-14 shrink-0 items-center gap-3 border-b border-app-border px-3 md:px-4">
				<Skeleton className="size-9" />
				<Skeleton className="size-8" />
				<div className="flex flex-col gap-1.5">
					<Skeleton className="h-4 w-32" />
					<Skeleton className="h-3 w-20" />
				</div>
			</header>
			<div className="min-h-0 flex-1 overflow-y-auto">
				<div className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:p-6">
					<Skeleton className="h-72 w-full" />
					<Skeleton className="h-52 w-full" />
					<Skeleton className="h-32 w-full" />
				</div>
			</div>
		</div>
	);
}

/** A back link plus the reason the page could not render. */
function ChannelSettingsError({
	orgSlug,
	conversationId,
	message: reason,
	onRetry,
}: {
	orgSlug: string;
	conversationId: string;
	message: string;
	/** Omit when retrying cannot help, such as a wrong room type. */
	onRetry?: () => void;
}) {
	const navigate = useNavigate();

	return (
		<div className="flex h-full min-h-0 flex-col">
			<header className="flex h-14 shrink-0 items-center gap-3 border-b border-app-border px-3 md:px-4">
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="Back to channel"
					onPress={() =>
						void navigate({
							to: "/$orgSlug/messages/$conversationId",
							params: { orgSlug, conversationId },
						})
					}
				>
					<ChevronLeftIcon aria-hidden />
				</Button>
				<h1 className="text-sm font-semibold text-app-text">
					Channel settings
				</h1>
			</header>

			<div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
				<p role="alert" className="max-w-sm text-sm text-danger">
					{reason}
				</p>
				{onRetry && (
					<Button variant="outline" size="sm" onPress={onRetry}>
						<RefreshCwIcon aria-hidden />
						Try again
					</Button>
				)}
			</div>
		</div>
	);
}
