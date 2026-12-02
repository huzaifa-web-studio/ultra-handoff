"use client";

/**
 * The shared project and channel avatar.
 *
 * Why one component: a project identity appears in the sidebar, the table, the
 * overview cards, the header and the mention chips, and a channel appears in
 * the rail, the directory and the header. Rendering the image, icon, emoji and
 * colour in one place means a new surface cannot forget one of the three
 * options.
 *
 * People keep `UserAvatar`. This component is only for entities that can carry
 * a curated icon or emoji.
 *
 * Used by: project and channel surfaces across the web app.
 */

import { Avatar, AvatarFallback, AvatarImage } from "@org/ui/components/avatar";
import { cn } from "cn";
import { HashIcon } from "lucide-react";
import { resolveAssetUrl } from "#/lib/files";
import { initialsFor } from "#/lib/initials";
import { readableInk } from "./contrast";
import {
	AVATAR_ICONS,
	EMOJI_SIZES,
	ICON_SIZES,
	isAvatarIconKey,
} from "./icon-set";
import type { EntityAvatarKind } from "./types";

export type EntityAvatarProps = {
	/** Which identity to render. Unknown values fall back to the image kind. */
	kind?: EntityAvatarKind | string | null;
	/** Resolved image URL, or the uploaded project logo. */
	image?: string | null;
	/** Curated icon key. */
	icon?: string | null;
	/** One emoji. */
	emoji?: string | null;
	/** Background colour behind an icon or emoji. */
	color?: string | null;
	/** Display name, used for the initials fallback. */
	name: string;
	size?: "sm" | "default" | "lg" | "xl";
	shape?: "circle" | "square";
	/**
	 * `app` uses the workspace surface tokens. `sidebar` uses the dark rail
	 * tokens, where the muted app ink would be unreadable.
	 */
	tone?: "app" | "sidebar";
	/** What to show when the identity has no value at all. */
	fallback?: "initials" | "hash";
	className?: string;
};

export function EntityAvatar({
	kind = "image",
	image,
	icon,
	emoji,
	color,
	name,
	size = "default",
	shape = "square",
	tone = "app",
	fallback = "initials",
	className,
}: EntityAvatarProps) {
	const square = shape === "square";
	const resolvedImage = resolveAssetUrl(image);
	const effectiveKind: EntityAvatarKind =
		kind === "icon" || kind === "emoji" ? kind : "image";
	const showIcon = effectiveKind === "icon" && isAvatarIconKey(icon);
	const showEmoji = effectiveKind === "emoji" && Boolean(emoji);

	// Only an icon or emoji tile uses the colour. An image covers it, so a
	// stored colour stays out of the way until the person switches back.
	const tileColor = showIcon || showEmoji ? color : null;
	const ink = readableInk(tileColor);
	const Icon = showIcon
		? AVATAR_ICONS[icon as keyof typeof AVATAR_ICONS].icon
		: null;

	return (
		<Avatar
			size={size}
			className={cn(
				square && "rounded-none after:rounded-none",
				tileColor && "ring-1 ring-app-border/60",
				className,
			)}
			style={tileColor ? { backgroundColor: tileColor } : undefined}
		>
			{/*
			 * Decorative on purpose: every entity avatar sits next to, or inside,
			 * an element that already names the project or channel. An alt text
			 * here would make a screen reader repeat the name.
			 *
			 * The image is only mounted for the image kind. A project keeps its
			 * old logo when it switches to an icon or emoji, so mounting it
			 * unconditionally would cover the chosen icon.
			 */}
			{effectiveKind === "image" && resolvedImage && (
				<AvatarImage
					key={resolvedImage}
					src={resolvedImage}
					alt=""
					className={square ? "rounded-none" : undefined}
				/>
			)}

			<AvatarFallback
				className={cn(
					square && "rounded-none",
					!tileColor &&
						(tone === "sidebar"
							? "bg-sidebar-accent/40 text-sidebar-foreground/70"
							: "bg-app-panel-subtle text-app-text-muted"),
				)}
				style={tileColor ? { backgroundColor: "transparent" } : undefined}
			>
				{showEmoji ? (
					<span aria-hidden className={EMOJI_SIZES[size]}>
						{emoji}
					</span>
				) : Icon ? (
					<Icon
						aria-hidden
						className={ICON_SIZES[size]}
						style={tileColor ? { color: ink } : undefined}
					/>
				) : fallback === "hash" ? (
					<HashIcon
						aria-hidden
						className={ICON_SIZES[size]}
						style={tileColor ? { color: ink } : undefined}
					/>
				) : (
					<span
						aria-hidden
						className={cn(
							"font-medium",
							size === "sm" ? "text-xs" : "text-sm",
							size === "xl" && "text-2xl",
						)}
						style={tileColor ? { color: ink } : undefined}
					>
						{initialsFor(name)}
					</span>
				)}
			</AvatarFallback>
		</Avatar>
	);
}
