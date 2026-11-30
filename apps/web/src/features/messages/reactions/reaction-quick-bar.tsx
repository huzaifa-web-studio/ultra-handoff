"use client";

/**
 * The five emoji quick reaction bar on a hovered message.
 *
 * Why five plus a plus: the common reactions are one press away, and everything
 * else lives behind the plus instead of turning the row into a full emoji
 * keyboard. That is the "shrink the rest into plus" behavior.
 *
 * Used by: `message-item.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { cn } from "cn";
import { PlusIcon, SmilePlusIcon } from "lucide-react";

import type { MessageReaction } from "../reaction-api";
import { useToggleReaction } from "./hooks";
import { ReactionPicker } from "./reaction-picker";

/** The emoji that stay visible. */
const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👀"] as const;

export function ReactionQuickBar({
	orgSlug,
	conversationId,
	messageId,
	rootMessageId,
	reactions,
	viewer,
}: {
	orgSlug: string;
	conversationId: string;
	messageId: string;
	/** The thread root for a reply, null for a root. */
	rootMessageId: string | null;
	reactions: MessageReaction[];
	viewer: { id: string; name: string; image: string | null };
}) {
	const toggle = useToggleReaction(orgSlug, conversationId, viewer);

	function react(emoji: string) {
		const existing = reactions.find((reaction) => reaction.emoji === emoji);

		toggle.mutate({
			messageId,
			rootMessageId,
			emoji,
			wasActive: existing?.reactedByMe ?? false,
			previous: reactions,
		});
	}

	return (
		<>
			{/*
			 * A fine pointer gets the five common emoji. A touch screen has no
			 * hover to reveal them, so it gets one smile button instead of a row
			 * that would cover the message it belongs to.
			 */}
			<fieldset
				className="pointer-fine:flex m-0 hidden min-w-0 items-center gap-0.5 border-0 p-0"
				aria-label="React"
			>
				{QUICK_REACTIONS.map((emoji) => {
					const existing = reactions.find(
						(reaction) => reaction.emoji === emoji,
					);
					const active = existing?.reactedByMe ?? false;

					return (
						<Button
							key={emoji}
							variant="ghost"
							size="icon-xs"
							aria-label={
								active ? `Remove your ${emoji} reaction` : `React with ${emoji}`
							}
							isDisabled={toggle.isPending}
							onPress={() => react(emoji)}
							className={cn(
								"text-sm",
								active && "bg-app-selected text-app-text",
							)}
						>
							<span aria-hidden>{emoji}</span>
						</Button>
					);
				})}

				<ReactionPicker orgSlug={orgSlug} onSelect={react}>
					<Button variant="ghost" size="icon-xs" aria-label="More reactions">
						<PlusIcon aria-hidden />
					</Button>
				</ReactionPicker>
			</fieldset>

			<ReactionPicker orgSlug={orgSlug} onSelect={react}>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label="React"
					className="pointer-fine:hidden"
				>
					<SmilePlusIcon aria-hidden />
				</Button>
			</ReactionPicker>
		</>
	);
}
