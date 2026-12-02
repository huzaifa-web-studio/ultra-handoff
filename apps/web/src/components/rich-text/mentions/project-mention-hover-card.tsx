"use client";

/**
 * The preview card behind a project mention chip.
 *
 * Why a card: a chip only carries the name and logo captured when the mention
 * was written. The card answers the questions a reader has before clicking (is
 * it active, what is it about, how big is the team) without leaving the
 * conversation.
 *
 * Behaviour:
 *   - opened only in posted content, never in the composer, where a card would
 *     compete with the mention picker, exactly like a person mention
 *   - the chip stays a real link, so the card is an addition, not the only way
 *     to reach the project
 *   - the link inside the card uses the current slug from the preview, so a
 *     project that was renamed after the mention still opens correctly
 *   - disabled inside a covered or inert pane through `HoverCardSuppressor`
 *
 * Used by: mention-element.tsx.
 */

import { buttonVariants } from "@org/ui/components/button";
import { HoverCard, HoverCardTrigger } from "@org/ui/components/hover-card";
import { Skeleton } from "@org/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CalendarIcon, UsersIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Focusable } from "react-aria-components";

import { useHoverCardSuppressed } from "#/components/hover-card-suppression";
import { EntityAvatar } from "#/components/identity/entity-avatar";
import { UserAvatar } from "#/components/user-avatar";
import { useProjectPreview } from "#/features/projects/hooks";
import { ProjectStatusBadge } from "#/features/projects/project-status-badge";
import { ApiRequestError } from "#/lib/api";
import { formatDate } from "#/lib/date";

/** How long the pointer must rest before the card opens. */
const OPEN_DELAY_MS = 400;

/** How long the card stays after the pointer leaves, so it can be entered. */
const CLOSE_DELAY_MS = 150;

/**
 * Wrap a project chip with its preview.
 *
 * The trigger must be one focusable element, which is what React Aria's
 * `Focusable` clones. Without an id there is nothing to fetch, and inside a
 * covered pane the trigger would be unreachable, so both cases return the plain
 * chip.
 */
export function ProjectMentionHover({
	orgSlug,
	projectId,
	name,
	image,
	children,
}: {
	orgSlug: string;
	projectId: string | null;
	name: string;
	image?: string | null;
	children: ComponentProps<typeof Focusable>["children"];
}) {
	const suppressed = useHoverCardSuppressed();

	if (!projectId || suppressed) return <>{children}</>;

	return (
		<HoverCardTrigger delay={OPEN_DELAY_MS} closeDelay={CLOSE_DELAY_MS}>
			<Focusable>{children}</Focusable>

			<HoverCard className="w-80 p-4">
				<ProjectPreviewCard
					orgSlug={orgSlug}
					projectId={projectId}
					fallbackName={name}
					fallbackLogo={image}
				/>
			</HoverCard>
		</HoverCardTrigger>
	);
}

/**
 * The card body.
 *
 * Kept separate so the query only exists while the popover is mounted. The
 * stored name and logo render immediately, so the card never looks empty before
 * the first response.
 */
function ProjectPreviewCard({
	orgSlug,
	projectId,
	fallbackName,
	fallbackLogo,
}: {
	orgSlug: string;
	projectId: string;
	fallbackName: string;
	fallbackLogo?: string | null;
}) {
	const query = useProjectPreview(orgSlug, projectId);
	const missing =
		query.isError &&
		query.error instanceof ApiRequestError &&
		query.error.status === 404;

	if (query.isPending) {
		return (
			<div className="flex flex-col gap-3" aria-busy="true">
				<span className="sr-only">Loading project</span>
				<div className="flex items-center gap-3">
					<UserAvatar src={fallbackLogo} name={fallbackName} shape="square" />
					<div className="flex flex-1 flex-col gap-1.5">
						<Skeleton className="h-4 w-32" />
						<Skeleton className="h-3 w-24" />
					</div>
				</div>
				<Skeleton className="h-3 w-full" />
				<Skeleton className="h-3 w-2/3" />
			</div>
		);
	}

	// A hidden or deleted project answers 404, which is the same signal the
	// chip click uses. The card explains it and offers no link into a 404 page.
	if (query.isError) {
		return (
			<div className="flex flex-col gap-3">
				<div className="flex items-center gap-3">
					<UserAvatar src={fallbackLogo} name={fallbackName} shape="square" />
					<div className="min-w-0">
						<p className="truncate text-sm font-semibold text-app-text">
							{fallbackName}
						</p>
						<p className="text-xs text-app-text-muted">
							{missing ? "This project is unavailable" : "Preview unavailable"}
						</p>
					</div>
				</div>
			</div>
		);
	}

	const preview = query.data;

	return (
		<div className="flex flex-col gap-3">
			<div className="flex items-start gap-3">
				<EntityAvatar
					image={preview.logo}
					name={preview.name}
					kind={preview.avatarKind}
					icon={preview.avatarIcon}
					emoji={preview.avatarEmoji}
					color={preview.avatarColor}
					size="lg"
					shape="square"
				/>
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-semibold text-app-text">
						{preview.name}
					</p>
					<div className="mt-1">
						<ProjectStatusBadge status={preview.status} />
					</div>
				</div>
			</div>

			{preview.description && (
				<p className="line-clamp-2 text-xs leading-relaxed text-app-text-muted">
					{preview.description}
				</p>
			)}

			<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-app-text-muted">
				<span className="inline-flex items-center gap-1">
					<UsersIcon aria-hidden className="size-3" />
					{preview.memberCount}{" "}
					{preview.memberCount === 1 ? "member" : "members"}
				</span>
				<span className="inline-flex items-center gap-1">
					<CalendarIcon aria-hidden className="size-3" />
					Updated {formatDate(preview.updatedAt)}
				</span>
			</div>

			<Link
				to="/$orgSlug/projects/$projectSlug"
				params={{ orgSlug, projectSlug: preview.slug }}
				className={cn(
					buttonVariants({ variant: "outline", size: "sm" }),
					"w-full",
				)}
			>
				Open project
			</Link>
		</div>
	);
}
