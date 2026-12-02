"use client";

/**
 * The identity strip at the top of a conversation.
 *
 * Why extracted: channels and direct messages share a header shape, but a
 * channel shows its avatar and a direct chat shows the other person's avatar.
 * The view keeps the search and the settings action, and this component owns
 * the one visual difference.
 *
 * Used by: features/messages/conversation-view.tsx.
 */

import { Avatar, AvatarFallback, AvatarImage } from "@org/ui/components/avatar";
import { MessageSquareIcon } from "lucide-react";

import { EntityAvatar } from "#/components/identity/entity-avatar";
import type { EntityAvatarKind } from "#/components/identity/types";
import { PresenceDot, PresenceStatus } from "#/components/presence-dot";
import { initialsFor } from "#/lib/initials";

export function ConversationIdentity({
	name,
	image,
	kind,
	icon,
	emoji,
	color,
	scope,
	status,
	presenceUserId,
}: {
	name: string;
	image: string | null;
	kind?: EntityAvatarKind | string | null;
	icon?: string | null;
	emoji?: string | null;
	color?: string | null;
	scope: "direct" | "group" | "project";
	status: string;
	/**
	 * The other person in a direct chat, when the header should show presence.
	 *
	 * The view passes this only while nothing more urgent is happening (typing
	 * wins), so the header can render the live line without owning the state.
	 */
	presenceUserId?: string | null;
}) {
	return (
		<>
			{scope === "group" ? (
				<EntityAvatar
					size="default"
					shape="square"
					fallback="hash"
					name={name}
					kind={kind}
					image={image}
					icon={icon}
					emoji={emoji}
					color={color}
				/>
			) : scope === "project" ? (
				<span className="flex size-8 shrink-0 items-center justify-center border border-app-border text-app-text-muted">
					<MessageSquareIcon aria-hidden className="size-4" />
				</span>
			) : (
				<span className="relative inline-flex shrink-0">
					<Avatar size="sm">
						{image && <AvatarImage src={image} alt="" />}
						<AvatarFallback>{initialsFor(name)}</AvatarFallback>
					</Avatar>
					<PresenceDot userId={presenceUserId} size="sm" />
				</span>
			)}

			<div className="flex min-w-0 flex-1 flex-col">
				<p className="truncate text-sm font-semibold text-app-text">
					{scope === "group" ? `# ${name}` : name}
				</p>
				<p className="truncate text-xs text-app-text-muted" aria-live="polite">
					{scope === "direct" && presenceUserId ? (
						<PresenceStatus userId={presenceUserId} />
					) : (
						status
					)}
				</p>
			</div>
		</>
	);
}
