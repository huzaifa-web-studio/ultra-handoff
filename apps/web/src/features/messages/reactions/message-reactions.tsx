"use client";

/**
 * The reaction chip row under one message.
 *
 * A reaction is a small chip on the message, never a timeline entry and never a
 * thread reply. The row keeps the message transcript intact: reading a busy
 * channel never turns into scrolling through reaction messages.
 *
 * Chips are always visible, so the state of a message can be read without
 * hovering. The hover bar elsewhere offers the five common emoji; this row
 * shows what people actually used.
 *
 * Used by: `message-item.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { cn } from "cn";
import { SmilePlusIcon } from "lucide-react";
import { useMemo, useState } from "react";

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
	viewer: { id: string; name: string };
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

				return (
					<button
						key={reaction.emoji}
						type="button"
						aria-pressed={active}
						aria-label={`${reaction.emoji} ${label}. ${
							active
								? "Activate to remove your reaction."
								: "Activate to react."
						}`}
						title={label}
						disabled={readOnly || pendingEmoji === reaction.emoji}
						onClick={() => react(reaction)}
						className={cn(
							"inline-flex h-6 items-center gap-1 border px-1.5 text-xs leading-none transition-colors",
							"focus-visible:border-app-focus focus-visible:outline focus-visible:outline-app-focus",
							active
								? "border-app-focus bg-app-selected text-app-text"
								: "border-app-border bg-app-panel-subtle text-app-text-muted hover:bg-app-panel hover:text-app-text",
							readOnly && "cursor-default",
						)}
					>
						<span aria-hidden>{reaction.emoji}</span>
						<span className="tabular-nums">{reaction.count}</span>
					</button>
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
