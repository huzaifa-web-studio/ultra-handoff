"use client";

/**
 * The reaction chip row under one message.
 *
 * A reaction is a small chip on the message, never a timeline entry and never a
 * thread reply. The row keeps the message transcript intact: reading a busy
 * channel never turns into scrolling through reaction messages.
 *
 * Chips are always visible, so the state of a message can be read without
 * hovering. Hovering or focusing a chip opens a card that names the people who
 * reacted with that emoji. The card is the full answer; the chip itself only
 * carries the emoji and the count.
 *
 * Used by: `message-item.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { HoverCard, HoverCardTrigger } from "@org/ui/components/hover-card";
import { cn } from "cn";
import { SmilePlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Focusable } from "react-aria-components";

import { UserAvatar } from "#/components/user-avatar";
import type { MessageReaction } from "../reaction-api";
import { useToggleReaction } from "./hooks";
import { ReactionPicker } from "./reaction-picker";

/** The most chips shown before the rest collapse behind a count. */
const VISIBLE_CHIPS_MAX = 12;

/** The hover label for one chip, including who reacted. */
function reactionTitle(reaction: MessageReaction): string {
	const names = reaction.users.map((user) => user.name).join(", ");
	const count = `${reaction.count} ${reaction.count === 1 ? "reaction" : "reactions"}`;

	return names.length > 0 ? `${count} from ${names}` : count;
}

/**
 * The card behind one chip.
 *
 * Names are the server's capped reactor list. When the count is larger, the
 * remainder is one honest line rather than a fake list that repeats people.
 */
function ReactionHoverCard({
	reaction,
	viewerId,
}: {
	reaction: MessageReaction;
	viewerId: string;
}) {
	const others = Math.max(0, reaction.count - reaction.users.length);

	return (
		<HoverCard placement="top" offset={6} className="w-64 p-3">
			<div className="flex items-center gap-2">
				<span aria-hidden className="text-xl leading-none">
					{reaction.emoji}
				</span>
				<div className="min-w-0">
					<p className="text-xs font-semibold text-app-text">
						{reaction.count} {reaction.count === 1 ? "reaction" : "reactions"}
					</p>
					<p className="text-[0.65rem] text-app-text-muted">Reacted by</p>
				</div>
			</div>

			<div className="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto">
				{reaction.users.map((user) => (
					<div key={user.id} className="flex min-w-0 items-center gap-2">
						<UserAvatar src={user.image} name={user.name} size="sm" />
						<span className="truncate text-xs text-app-text">
							{user.id === viewerId ? "You" : user.name}
						</span>
					</div>
				))}

				{reaction.users.length === 0 && (
					<p className="text-xs text-app-text-muted">Someone</p>
				)}

				{others > 0 && (
					<p className="text-[0.65rem] text-app-text-muted">
						and {others} {others === 1 ? "other" : "others"}
					</p>
				)}
			</div>
		</HoverCard>
	);
}

export function MessageReactions({
	orgSlug,
	conversationId,
	messageId,
	rootMessageId,
	reactions,
	viewer,
	readOnly,
}: {
	orgSlug: string;
	conversationId: string;
	messageId: string;
	/** The thread root for a reply, null for a root. */
	rootMessageId: string | null;
	reactions: MessageReaction[];
	viewer: { id: string; name: string; image: string | null };
	readOnly: boolean;
}) {
	const toggle = useToggleReaction(orgSlug, conversationId, viewer);
	const [expanded, setExpanded] = useState(false);
	const hiddenCount = Math.max(0, reactions.length - VISIBLE_CHIPS_MAX);
	const visible = useMemo(
		() => (expanded ? reactions : reactions.slice(0, VISIBLE_CHIPS_MAX)),
		[expanded, reactions],
	);
	const pendingEmoji = toggle.isPending ? toggle.variables?.emoji : null;

	if (reactions.length === 0) return null;

	function react(reaction: MessageReaction) {
		toggle.mutate({
			messageId,
			rootMessageId,
			emoji: reaction.emoji,
			wasActive: reaction.reactedByMe,
			previous: reactions,
		});
	}

	return (
		<div className="mt-1 flex flex-wrap items-center gap-1">
			{visible.map((reaction) => {
				const label = reactionTitle(reaction);
				const active = reaction.reactedByMe;
				const busy = readOnly || pendingEmoji === reaction.emoji;

				return (
					<HoverCardTrigger key={reaction.emoji}>
						<Focusable>
							<button
								type="button"
								aria-pressed={active}
								aria-disabled={busy}
								aria-label={`${reaction.emoji} ${label}. ${
									active
										? "Activate to remove your reaction."
										: "Activate to react."
								}`}
								onClick={() => {
									if (busy) return;
									react(reaction);
								}}
								className={cn(
									"inline-flex h-6 items-center gap-1 border px-1.5 text-xs leading-none transition-colors",
									"focus-visible:border-app-focus focus-visible:outline focus-visible:outline-app-focus",
									active
										? "border-app-focus bg-app-selected text-app-text"
										: "border-app-border bg-app-panel-subtle text-app-text-muted hover:bg-app-panel hover:text-app-text",
									busy && "cursor-default opacity-60 hover:bg-app-panel-subtle",
								)}
							>
								<span aria-hidden>{reaction.emoji}</span>
								<span className="tabular-nums">{reaction.count}</span>
							</button>
						</Focusable>

						<ReactionHoverCard reaction={reaction} viewerId={viewer.id} />
					</HoverCardTrigger>
				);
			})}

			{hiddenCount > 0 && !expanded && (
				<button
					type="button"
					aria-expanded={false}
					onClick={() => setExpanded(true)}
					className="inline-flex h-6 items-center border border-app-border bg-app-panel-subtle px-1.5 text-xs text-app-text-muted hover:bg-app-panel hover:text-app-text focus-visible:border-app-focus focus-visible:outline focus-visible:outline-app-focus"
				>
					+{hiddenCount} more
				</button>
			)}

			{!readOnly && (
				<ReactionPicker
					orgSlug={orgSlug}
					onSelect={(emoji) => {
						const existing = reactions.find(
							(reaction) => reaction.emoji === emoji,
						);

						toggle.mutate({
							messageId,
							rootMessageId,
							emoji,
							wasActive: existing?.reactedByMe ?? false,
							previous: reactions,
						});
					}}
				>
					<Button variant="ghost" size="icon-xs" aria-label="Add a reaction">
						<SmilePlusIcon aria-hidden />
					</Button>
				</ReactionPicker>
			)}
		</div>
	);
}
