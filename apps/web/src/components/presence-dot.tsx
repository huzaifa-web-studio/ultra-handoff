/**
 * Presence indicators.
 *
 * Why two components: an avatar usually has room for a dot only, while a header
 * or a profile has room for the sentence. Both read the same one-person store
 * subscription, so a transition repaints just the indicator.
 *
 * Accessibility: the dot is always decorative. Two patterns carry the state to
 * a screen reader instead: a surface with room for words renders
 * `PresenceStatus`, and a surface where the avatar is a button or a link puts
 * the state into that control's accessible name (see `MemberAvatar` and the
 * sidebar DM row). A dot on its own would be colour only.
 *
 * The size is an explicit prop rather than a `group-data` variant, because the
 * dot is sometimes a sibling of the avatar and sometimes a child. A variant
 * only matches a child, which drew the same small avatar at two different dot
 * sizes depending on the call site.
 *
 * Used by: components/user-avatar.tsx, the sidebar DM rows, the conversation
 * header, the profile header, the hover card, the members table, assignee
 * stacks and the channel member list.
 */

import { cn } from "cn";

import { presenceLabel, presenceTitle } from "#/features/presence/format";
import { usePresence } from "#/features/presence/hooks";
import type { PersonPresence } from "#/features/presence/store";

/** One dot diameter per avatar size, so every surface matches. */
const DOT_SIZE_CLASS = {
	sm: "size-2",
	default: "size-2.5",
	lg: "size-3",
	xl: "size-4",
} as const;

export type PresenceDotSize = keyof typeof DOT_SIZE_CLASS;

/**
 * A dot anchored to the corner of the parent element.
 *
 * The parent must be `relative`, which an avatar already is. `size` should match
 * the avatar so a small avatar never gets a large dot.
 */
export function PresenceDot({
	userId,
	size = "default",
	className,
	ringClassName = "ring-app-panel",
	label = false,
}: {
	userId?: string | null;
	/** Avatar size this dot sits on. */
	size?: PresenceDotSize;
	className?: string;
	/** Ring colour that matches the surface behind the avatar. */
	ringClassName?: string;
	/**
	 * Emit a screen reader "Online" next to the dot.
	 *
	 * Leave it off when an ancestor link or button already carries the state in
	 * its accessible name.
	 */
	label?: boolean;
}) {
	const presence = usePresence(userId);

	if (!presence.online) return null;

	return (
		<>
			<span
				aria-hidden
				className={cn(
					"pointer-events-none absolute right-0 bottom-0 z-10 rounded-full bg-presence-online ring-2",
					DOT_SIZE_CLASS[size],
					ringClassName,
					className,
				)}
			/>
			{label && <span className="sr-only">Online</span>}
		</>
	);
}

/**
 * A sentence for a control's accessible name.
 *
 * Why here: the members table avatar is a link with an `aria-label`, and a
 * screen reader never reads an `sr-only` span inside it. Appending the state to
 * the label is the only way it reaches the user.
 */
export function presenceAriaLabel(presence: PersonPresence): string {
	return presenceLabel(presence).toLowerCase();
}

/**
 * An inline dot plus the full sentence.
 *
 * The grey dot for an offline person keeps the row height stable, so a status
 * changing does not shift the layout.
 */
export function PresenceStatus({
	userId,
	className,
}: {
	userId?: string | null;
	className?: string;
}) {
	const presence = usePresence(userId);

	return (
		<span
			className={cn("inline-flex min-w-0 items-center gap-1.5", className)}
			title={presenceTitle(presence)}
		>
			<span
				aria-hidden
				className={cn(
					"size-1.5 shrink-0 rounded-full",
					presence.online ? "bg-presence-online" : "bg-app-border-strong",
				)}
			/>
			<span className="truncate">{presenceLabel(presence)}</span>
		</span>
	);
}
