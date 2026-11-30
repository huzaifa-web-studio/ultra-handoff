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
import { UsersIcon } from "lucide-react";
import { useState } from "react";

import { resolveAssetUrl } from "#/lib/files";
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
 * Up to two initials from a display name.
 *
 * Numeric words are skipped, so "Room QA Project 1795772794" reads as "RP"
 * instead of "R1". A single word uses its first two letters.
 */
function initials(name: string): string {
	const words = name
		.trim()
		.split(/\s+/)
		.filter((word) => word.length > 0 && !/^\d+$/.test(word));

	if (words.length === 0) return "#";
	if (words.length === 1) return words[0]?.slice(0, 2).toUpperCase() ?? "#";

	return `${words[0]?.[0] ?? ""}${words.at(-1)?.[0] ?? ""}`.toUpperCase();
}

export function MentionAvatar({
	type,
	name,
	image,
	className,
}: {
	type: MentionType;
	name: string;
	image?: string | null;
	className?: string;
}) {
	const [failed, setFailed] = useState(false);
	const src = type === "everyone" ? undefined : resolveAssetUrl(image);
	const round = type === "user";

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

	if (src && !failed) {
		return (
			<img
				key={src}
				src={src}
				alt=""
				loading="lazy"
				decoding="async"
				onError={() => setFailed(true)}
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
			{initials(name)}
		</span>
	);
}
