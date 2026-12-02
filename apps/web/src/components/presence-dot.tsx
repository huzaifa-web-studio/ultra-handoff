/**
 * Presence indicators.
 *
 * Why two components: an avatar usually has room for a dot only, while a header
 * or a profile has room for the sentence. Both read the same one-person store
 * subscription, so a transition repaints just the indicator.
 *
 * Accessibility: the dot is decorative, so a status that is only conveyed by
 * its colour is never the only signal. `PresenceDot` can add a screen reader
 * label, and every textual surface renders `PresenceStatus`, which carries the
 * words "Online" or "Active 12 minutes ago". The hover title is always the
 * absolute local date and time.
 *
 * Used by: components/user-avatar.tsx, the sidebar DM rows, the conversation
 * header, the profile header, the hover card, the members table, assignee
 * stacks and the channel member list.
 */

import { cn } from "cn";

import { presenceLabel, presenceTitle } from "#/features/presence/format";
import { usePresence } from "#/features/presence/hooks";

/**
 * A dot anchored to the corner of the parent element.
 *
 * The parent must be `relative`, which an avatar already is. The size follows
 * the avatar's `data-size` attribute, so the same component works from the tiny
 * sidebar avatars up to the profile picture.
 */
export function PresenceDot({
	userId,
	className,
	ringClassName = "ring-app-panel",
	label = false,
}: {
	userId?: string | null;
	className?: string;
	/** Ring colour that matches the surface behind the avatar. */
	ringClassName?: string;
	/** Include a screen reader label. Turn off inside a labelled control. */
	label?: boolean;
}) {
	const presence = usePresence(userId);

	if (!presence.online) return null;

	return (
		<>
			<span
				aria-hidden
				className={cn(
					"pointer-events-none absolute right-0 bottom-0 z-10 size-2.5 rounded-full bg-presence-online ring-2",
					"group-data-[size=sm]/avatar:size-2 group-data-[size=lg]/avatar:size-3 group-data-[size=xl]/avatar:size-4",
					ringClassName,
					className,
				)}
			/>
			{label && <span className="sr-only">Online</span>}
		</>
	);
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
	hideWhenUnknown = false,
}: {
	userId?: string | null;
	className?: string;
	/** Skip the line entirely when nothing is known about the person yet. */
	hideWhenUnknown?: boolean;
}) {
	const presence = usePresence(userId);

	if (hideWhenUnknown && !presence.online && !presence.lastSeenAt) return null;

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
