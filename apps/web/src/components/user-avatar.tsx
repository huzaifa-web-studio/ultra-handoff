/**
 * Shared user avatar.
 *
 * Why one component: avatars appear in the sidebar, the account page and
 * future member lists. Centralising the URL resolution and the initials
 * fallback means a change to how images are stored only touches this file.
 *
 * Used by: src/components/app-sidebar/nav-user.tsx and the account feature.
 */

import { Avatar, AvatarFallback, AvatarImage } from "@org/ui/components/avatar";
import { cn } from "cn";

import { PresenceDot } from "#/components/presence-dot";
import { resolveAssetUrl } from "#/lib/files";
import { initialsFor } from "#/lib/initials";

type UserAvatarProps = {
	/** Stored image value: `/files/...`, an external URL, or empty. */
	src?: string | null;
	/** Display name, used for the accessible label and the initials. */
	name: string;
	size?: "sm" | "default" | "lg" | "xl";
	/**
	 * Organizations use the same image and fallback behaviour as people, but
	 * the sidebar shows them in a square. People keep the circular shape.
	 */
	shape?: "circle" | "square";
	className?: string;
	/** Person id. Required for the online dot, ignored for organizations. */
	userId?: string | null;
	/** Draw the online dot when this person is present. */
	presence?: boolean;
	/**
	 * Emit a screen reader "Online" for the dot.
	 *
	 * Turn it off when the avatar sits inside a link or button that already
	 * carries the state in its accessible name. A second hidden label inside a
	 * labelled control is ignored by screen readers and trips the
	 * label-content-name-mismatch audit.
	 */
	presenceLabel?: boolean;
	/** Ring colour of the dot, to match the surface behind the avatar. */
	presenceRingClassName?: string;
};

export function UserAvatar({
	src,
	name,
	size = "default",
	shape = "circle",
	className,
	userId,
	presence = false,
	presenceLabel = true,
	presenceRingClassName,
}: UserAvatarProps) {
	const resolvedSrc = resolveAssetUrl(src);
	const square = shape === "square";

	return (
		<Avatar
			size={size}
			className={cn(square && "rounded-none after:rounded-none", className)}
		>
			{/*
			 * The key is intentional. AvatarImage keeps its loading state in
			 * component state, so changing `src` alone would leave a previously
			 * failed image stuck on the fallback. Remounting on every src change
			 * lets a new avatar appear immediately.
			 */}
			<AvatarImage
				key={resolvedSrc ?? "fallback"}
				src={resolvedSrc}
				alt={name}
				className={square ? "rounded-none" : undefined}
			/>
			<AvatarFallback className={square ? "rounded-none" : undefined}>
				{initialsFor(name)}
			</AvatarFallback>
			{presence && (
				<PresenceDot
					userId={userId}
					size={size}
					ringClassName={presenceRingClassName}
					label={presenceLabel}
				/>
			)}
		</Avatar>
	);
}
