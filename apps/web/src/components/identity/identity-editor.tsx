"use client";

/**
 * Single avatar control with a popover editor.
 *
 * Why a popover: the three choices (image, icon, emoji) and the colour belong to
 * one control. Keeping them in an anchored surface keeps the settings page calm
 * and means the page shows exactly one avatar, never a preview plus a second
 * copy inside the editor.
 *
 * Why the draft: the avatar must update live while the popover is open, but the
 * saved value should be one write when the person is done. The draft is local
 * and is committed on close. An image upload commits immediately because its URL
 * is the result of an async action that must not be lost if the popover closes.
 *
 * Used by: `features/projects/project-general-form.tsx`,
 * `features/messages/channel-settings-page.tsx` and `channel-dialog.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { Popover, PopoverTrigger } from "@org/ui/components/popover";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@org/ui/components/tabs";
import { PencilIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ColorPicker } from "./color-picker";

import { EmojiTab } from "./emoji-tab";
import { EntityAvatar } from "./entity-avatar";
import type { AvatarIconKey } from "./icon-set";
import { IconTab } from "./icon-tab";
import { ImageTab } from "./image-tab";
import {
	clearEmoji,
	clearIcon,
	clearImage,
	type EntityAvatarKind,
	type EntityIdentity,
} from "./types";

export type IdentityEditorProps = {
	value: EntityIdentity;
	/** Live value, used for the preview and the parent form state. */
	onChange: (next: EntityIdentity) => void;
	/**
	 * Committed value. Present only when the surface persists appearance when
	 * the popover closes. Without it the parent persists on its own submit.
	 */
	onCommit?: (next: EntityIdentity) => void;
	organizationId: string;
	organizationSlug: string;
	purpose: "project-logo" | "channel-avatar";
	name: string;
	disabled?: boolean;
	confirmImageRemoval?: boolean;
};

export function IdentityEditor({
	value,
	onChange,
	onCommit,
	organizationId,
	organizationSlug,
	purpose,
	name,
	disabled = false,
	confirmImageRemoval = true,
}: IdentityEditorProps) {
	const [open, setOpen] = useState(false);
	const [tab, setTab] = useState<EntityAvatarKind>(value.kind);
	const [draft, setDraft] = useState<EntityIdentity>(value);

	const draftRef = useRef(value);
	const onChangeRef = useRef(onChange);
	const onCommitRef = useRef(onCommit);
	onChangeRef.current = onChange;
	onCommitRef.current = onCommit;

	// Adopt an external reset only while closed, so a background refresh cannot
	// overwrite a choice the person is still making inside the popover.
	useEffect(() => {
		if (open) return;

		draftRef.current = value;
		setDraft(value);
	}, [value, open]);

	const update = useCallback((next: EntityIdentity, commit = false) => {
		draftRef.current = next;
		setDraft(next);
		onChangeRef.current(next);

		if (commit) onCommitRef.current?.(next);
	}, []);

	const handleOpenChange = useCallback((next: boolean) => {
		setOpen(next);

		if (next) {
			setTab(draftRef.current.kind);
			return;
		}

		// One write for the whole editing session. The parent dedupes an
		// unchanged value, so opening and closing without a change is free.
		onCommitRef.current?.(draftRef.current);
	}, []);

	const handleImageChange = useCallback(
		(image: string | null, commit: boolean) => {
			const current = draftRef.current;

			update(
				image === null
					? clearImage(current)
					: { ...current, image, kind: "image" },
				commit,
			);
		},
		[update],
	);

	const handleIconSelect = useCallback(
		(icon: AvatarIconKey | null) => {
			const current = draftRef.current;

			update(
				icon ? { ...current, icon, kind: "icon" } : clearIcon(current),
				true,
			);
		},
		[update],
	);

	const handleEmojiSelect = useCallback(
		(emoji: string | null) => {
			const current = draftRef.current;

			update(
				emoji ? { ...current, emoji, kind: "emoji" } : clearEmoji(current),
				true,
			);
		},
		[update],
	);

	const handleColorChange = useCallback(
		(color: string) => {
			update({ ...draftRef.current, color });
		},
		[update],
	);

	const handleColorCommit = useCallback(
		(color: string) => {
			update({ ...draftRef.current, color }, true);
		},
		[update],
	);

	const handleColorClear = useCallback(() => {
		update({ ...draftRef.current, color: null }, true);
	}, [update]);

	const immediate = Boolean(onCommit);
	const showColor = draft.kind === "icon" || draft.kind === "emoji";
	// An image hides the stored colour, but a hidden value should still be
	// visible and clearable. The image tab therefore keeps the colour row when
	// one is stored, so it cannot become stranded.
	const showImageColor = draft.kind === "image" && Boolean(draft.color);

	const colorRow = showColor ? (
		<div className="border-t border-app-border pt-3">
			<ColorPicker
				value={draft.color}
				disabled={disabled}
				onChange={handleColorChange}
				onChangeEnd={handleColorCommit}
				onClear={handleColorClear}
				label="Background"
			/>
		</div>
	) : null;

	return (
		<div className="flex items-center gap-3">
			<div className="relative shrink-0">
				<EntityAvatar
					size="xl"
					shape="square"
					name={name || "Untitled"}
					{...draft}
				/>

				<PopoverTrigger isOpen={open} onOpenChange={handleOpenChange}>
					<Button
						type="button"
						size="icon-xs"
						variant="outline"
						className="absolute -right-1.5 -bottom-1.5 border-app-border bg-app-panel"
						aria-label="Change avatar"
						isDisabled={disabled}
					>
						<PencilIcon aria-hidden />
					</Button>

					<Popover
						placement="bottom start"
						offset={6}
						containerPadding={12}
						// Always open below the avatar. Flipping above covered the
						// dialog title and tabs, which hid the context being edited.
						shouldFlip={false}
						className="flex max-h-[min(70vh,34rem)] w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0"
					>
						<div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
							<Tabs
								selectedKey={tab}
								onSelectionChange={(key) => {
									if (key === "image" || key === "icon" || key === "emoji") {
										setTab(key);
									}
								}}
							>
								<TabsList
									variant="line"
									aria-label="Avatar type"
									className="sticky top-0 z-10 bg-popover"
								>
									<TabsTrigger id="image" className="flex-1">
										Image
									</TabsTrigger>
									<TabsTrigger id="icon" className="flex-1">
										Icon
									</TabsTrigger>
									<TabsTrigger id="emoji" className="flex-1">
										Emoji
									</TabsTrigger>
								</TabsList>

								<TabsContent id="image" className="flex flex-col gap-3 pt-3">
									<ImageTab
										organizationId={organizationId}
										organizationSlug={organizationSlug}
										purpose={purpose}
										image={draft.image}
										onChange={handleImageChange}
										disabled={disabled}
										immediate={immediate}
										confirmRemove={confirmImageRemoval}
									/>
									{showImageColor && (
										<>
											<p className="text-xs text-app-text-muted">
												The background shows behind an icon or emoji.
											</p>
											{colorRow}
										</>
									)}
								</TabsContent>

								<TabsContent id="icon" className="flex flex-col gap-3 pt-3">
									<IconTab
										value={draft.icon}
										disabled={disabled}
										onSelect={handleIconSelect}
									/>
									{colorRow}
								</TabsContent>

								<TabsContent id="emoji" className="flex flex-col gap-3 pt-3">
									<EmojiTab
										orgSlug={organizationSlug}
										value={draft.emoji}
										disabled={disabled}
										active={draft.kind === "emoji"}
										onSelect={handleEmojiSelect}
									/>
									{colorRow}
								</TabsContent>
							</Tabs>
						</div>

						<div className="flex shrink-0 items-center justify-between gap-3 border-t border-app-border p-3">
							<span className="text-[0.7rem] text-app-text-muted">
								{immediate ? "Saves automatically" : "Applies when you save"}
							</span>
							<Button
								type="button"
								size="sm"
								onPress={() => handleOpenChange(false)}
								isDisabled={disabled}
							>
								Done
							</Button>
						</div>
					</Popover>
				</PopoverTrigger>
			</div>

			<div className="flex min-w-0 flex-col gap-1">
				<span className="text-sm font-medium text-app-text">Avatar</span>
				<span className="text-xs text-app-text-muted">
					Image, icon or emoji
				</span>
			</div>
		</div>
	);
}
