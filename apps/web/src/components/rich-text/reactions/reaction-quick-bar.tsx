"use client";

/**
 * The five emoji quick reaction bar on a hovered row.
 *
 * Why presentational: the same five buttons and the same overflow picker sit on
 * a message and on a comment. The feature wrapper owns the toggle rule.
 *
 * Used by: `features/messages/reactions/reaction-quick-bar.tsx` and
 * `features/milestones/comments/comment-reactions.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { cn } from "cn";
import { PlusIcon, SmilePlusIcon } from "lucide-react";

import { ReactionPicker } from "./reaction-picker";
import type { ReactionSummary } from "./types";

/** The emoji that stay visible. */
const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "👀"] as const;

export function ReactionQuickBar({
	orgSlug,
	reactions,
	onReact,
	disabled = false,
}: {
	orgSlug: string;
	reactions: ReactionSummary[];
	/** Called with an emoji the person chose. The wrapper decides add or remove. */
	onReact: (emoji: string) => void;
	disabled?: boolean;
}) {
	return (
		<>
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
							isDisabled={disabled}
							onPress={() => onReact(emoji)}
							className={cn(
								"text-sm",
								active && "bg-app-selected text-app-text",
							)}
						>
							<span aria-hidden>{emoji}</span>
						</Button>
					);
				})}

				<ReactionPicker orgSlug={orgSlug} onSelect={onReact}>
					<Button variant="ghost" size="icon-xs" aria-label="More reactions">
						<PlusIcon aria-hidden />
					</Button>
				</ReactionPicker>
			</fieldset>

			<ReactionPicker orgSlug={orgSlug} onSelect={onReact}>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label="React"
					className="pointer-fine:hidden"
					isDisabled={disabled}
				>
					<SmilePlusIcon aria-hidden />
				</Button>
			</ReactionPicker>
		</>
	);
}
