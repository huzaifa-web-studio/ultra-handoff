"use client";

/**
 * The reaction chip row under a message or a comment.
 *
 * Why presentational: the chip layout, the hover card and the add picker are
 * identical on both surfaces. The feature wrapper owns the mutation and passes
 * the toggle callback, so this component never needs to know whether the row
 * belongs to a conversation or a milestone discussion.
 *
 * Used by: `features/messages/reactions/message-reactions.tsx` and
 * `features/milestones/comments/comment-reactions.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { HoverCard, HoverCardTrigger } from "@org/ui/components/hover-card";
import { cn } from "cn";
import { SmilePlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Focusable } from "react-aria-components";

import { UserAvatar } from "#/components/user-avatar";
import { ReactionPicker } from "./reaction-picker";
import type { ReactionSummary, ReactionViewer } from "./types";

/** The most chips shown before the rest collapse behind a count. */
const VISIBLE_CHIPS_MAX = 12;

/** The hover label for one chip, including who reacted. */
function reactionTitle(reaction: ReactionSummary): string {
	const names = reaction.users.map((user) => user.name).join(", ");
	const count = `${reaction.count} ${reaction.count === 1 ? "reaction" : "reactions"}`;

	return names.length > 0 ? `${count} from ${names}` : count;
}

/** The card behind one chip. */
function ReactionHoverCard({
	reaction,
	viewerId,
}: {
	reaction: ReactionSummary;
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

export function ReactionChips({
	orgSlug,
	reactions,
	viewer,
	readOnly,
	disabledEmoji = null,
	onToggle,
	onAdd,
}: {
	orgSlug: string;
	reactions: ReactionSummary[];
	viewer: ReactionViewer;
	readOnly: boolean;
	/** The emoji whose request is still in flight, so it cannot be pressed twice. */
	disabledEmoji?: string | null;
	/** Called with the emoji and whether the viewer had already reacted. */
	onToggle: (emoji: string, wasActive: boolean) => void;
	/** Called with an emoji chosen from the add picker. */
	onAdd: (emoji: string) => void;
}) {
	const [expanded, setExpanded] = useState(false);
	const hiddenCount = Math.max(0, reactions.length - VISIBLE_CHIPS_MAX);
	const visible = useMemo(
		() => (expanded ? reactions : reactions.slice(0, VISIBLE_CHIPS_MAX)),
		[expanded, reactions],
	);

	// A read only surface with no chips has nothing to say. An editable one
	// keeps the add affordance, so removing the last chip does not remove the
	// way back.
	if (reactions.length === 0 && readOnly) return null;

	const empty = reactions.length === 0;

	return (
		<div
			className={cn(
				"mt-1 flex flex-wrap items-center gap-1",
				// An empty row is only the add button. On a fine pointer it waits
				// for the row hover, so a quiet transcript stays quiet; a touch
				// screen keeps it visible.
				empty &&
					"pointer-fine:opacity-0 pointer-fine:transition-opacity pointer-fine:group-hover/message:opacity-100 pointer-fine:group-hover/comment:opacity-100 pointer-fine:group-focus-within/message:opacity-100 pointer-fine:group-focus-within/comment:opacity-100",
			)}
		>
			{visible.map((reaction) => {
				const label = reactionTitle(reaction);
				const active = reaction.reactedByMe;
				const busy = readOnly || disabledEmoji === reaction.emoji;
				// A disabled control must not tell the reader to activate it.
				const action = readOnly
					? ""
					: active
						? " Activate to remove your reaction."
						: " Activate to react.";

				return (
					<HoverCardTrigger key={reaction.emoji}>
						<Focusable>
							<button
								type="button"
								aria-pressed={active}
								aria-disabled={busy}
								aria-label={`${reaction.emoji} ${label}.${action}`}
								onClick={() => {
									if (busy) return;
									onToggle(reaction.emoji, active);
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
				<ReactionPicker orgSlug={orgSlug} onSelect={onAdd}>
					<Button variant="ghost" size="icon-xs" aria-label="Add a reaction">
						<SmilePlusIcon aria-hidden />
					</Button>
				</ReactionPicker>
			)}
		</div>
	);
}
