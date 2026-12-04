"use client";

/**
 * The small avatar or logo shown on a mention chip and in the picker.
 *
 * Why one component: the chip and the picker must show the same person or
 * project the same way. A stored image is used when it exists. Otherwise the
 * component falls back to initials, so a chip never looks empty just because
 * the person has no avatar or the project has no logo.
 *
 * Used by: mention-element.tsx and mention-picker.tsx.
 */

import { cn } from "cn";
import { KeyRoundIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { readableInk } from "#/components/identity/contrast";
import { AVATAR_ICONS, isAvatarIconKey } from "#/components/identity/icon-set";
import type { EntityAvatarKind } from "#/components/identity/types";
import { resolveAssetUrl } from "#/lib/files";
import { mentionInitials } from "./mention-initials";
import type { MentionType } from "./mention-key";

/**
 * Token based backgrounds, picked by name.
 *
 * Why deterministic: the same person or project keeps the same colour on every
 * screen, and the colour is derived without storing it or a second lookup.
 */
const PALETTE = [
	"bg-app-selected text-app-text",
	"bg-success-bg text-success",
	"bg-warning-bg text-warning",
	"bg-danger-bg text-danger",
	"bg-info-bg text-info",
	"bg-neutral-bg text-neutral",
];

/** A stable palette index for one name. */
function paletteIndex(name: string): number {
	let hash = 0;

	for (let index = 0; index < name.length; index += 1) {
		hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
	}

	return hash % PALETTE.length;
}

/**
 * The avatar or logo shown on a chip and in the picker.
 *
 * A broken image is tracked per source, so a later image on the same component
 * is still attempted. A boolean would stick at "failed" after one bad URL.
 */
export function MentionAvatar({
	type,
	name,
	image,
	avatarKind,
	avatarIcon,
	avatarEmoji,
	avatarColor,
	className,
}: {
	type: MentionType;
	name: string;
	image?: string | null;
	/** Project identity stored with the chip. Ignored for a person. */
	avatarKind?: EntityAvatarKind | string | null;
	avatarIcon?: string | null;
	avatarEmoji?: string | null;
	avatarColor?: string | null;
	className?: string;
}) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	const src = type === "everyone" ? undefined : resolveAssetUrl(image);
	const round = type === "user";
	const failed = Boolean(src) && failedSrc === src;

	if (type === "everyone") {
		return (
			<span
				aria-hidden
				className={cn(
					"inline-flex size-4 shrink-0 items-center justify-center text-app-text-muted",
					className,
				)}
			>
				<UsersIcon className="size-3.5" />
			</span>
		);
	}

	/*
	 * A variable chip is a key, not an entity with a picture. The glyph keeps
	 * it distinct from a person or a project at a glance without borrowing a
	 * palette colour that would imply an owner.
	 */
	if (type === "env") {
		return (
			<span
				aria-hidden
				className={cn(
					"inline-flex size-4 shrink-0 items-center justify-center border border-app-border-strong bg-app-panel text-app-text-muted",
					className,
				)}
			>
				<KeyRoundIcon className="size-3" />
			</span>
		);
	}

	/*
	 * A project or milestone that presents an icon or an emoji keeps that
	 * identity on the chip. The chip is 16px, so the glyph is sized for that
	 * footprint rather than the shared avatar's smallest standard size.
	 *
	 * Spans only, never the shared Avatar: a chip sits inside a paragraph, and
	 * its block level root element would close the paragraph and break
	 * hydration.
	 */
	if (
		!round &&
		(avatarKind === "icon" || avatarKind === "emoji") &&
		(avatarIcon || avatarEmoji)
	) {
		const Icon =
			avatarKind === "icon" && isAvatarIconKey(avatarIcon)
				? AVATAR_ICONS[avatarIcon].icon
				: null;

		return (
			<span
				aria-hidden
				className={cn(
					"inline-flex size-4 shrink-0 items-center justify-center",
					className,
				)}
				style={
					avatarColor
						? {
								backgroundColor: avatarColor,
								color: readableInk(avatarColor),
							}
						: undefined
				}
			>
				{avatarKind === "emoji" && avatarEmoji ? (
					<span className="text-sm leading-none">{avatarEmoji}</span>
				) : Icon ? (
					<Icon className="size-3.5" />
				) : (
					<span className="text-[0.55rem] font-semibold leading-none">
						{mentionInitials(name)}
					</span>
				)}
			</span>
		);
	}

	if (src && !failed) {
		return (
			<img
				key={src}
				src={src}
				alt=""
				loading="lazy"
				decoding="async"
				onError={() => setFailedSrc(src ?? null)}
				className={cn(
					"size-4 shrink-0 object-cover",
					round ? "rounded-full" : "rounded-none",
					className,
				)}
			/>
		);
	}

	return (
		<span
			aria-hidden
			className={cn(
				"inline-flex size-4 shrink-0 items-center justify-center text-[0.55rem] font-semibold leading-none",
				round ? "rounded-full" : "rounded-none",
				PALETTE[paletteIndex(name)],
				className,
			)}
		>
			{mentionInitials(name)}
		</span>
	);
}
