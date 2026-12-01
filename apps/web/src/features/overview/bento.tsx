/**
 * Bento layout primitives.
 *
 * Why one module: every card on the dashboard and the project overview shares
 * the same panel chrome, heading row and action slot. Keeping that in one place
 * means a new card cannot drift on border, padding or heading level, and the
 * grid stays consistent across both pages.
 *
 * The grid uses a fixed row unit at tablet and above. A card that needs more
 * room spans two rows, while the two cards beside it take one row each, so the
 * three cards end on the same line. That is the ClickUp and AWS dashboard
 * rhythm: no ragged bottoms and no accidental gaps.
 *
 * Card bodies scroll internally when their content is taller than the row.
 * That is what lets the height stay fixed without hiding data.
 *
 * Used by: every card in `features/overview/`.
 */

import { Badge } from "@org/ui/components/badge";
import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

/**
 * The responsive bento grid.
 *
 * `auto-rows` sets one shared row unit from tablet up. Cards stretch to their
 * grid area, so a two row card is exactly as tall as two one row cards plus the
 * gap between them. Below tablet the grid is a single column and rows size to
 * their content.
 */
export function BentoGrid({
	children,
	className,
	rows = "fixed",
}: {
	children: ReactNode;
	className?: string;
	/**
	 * `fixed` keeps the dashboard's aligned 18rem rhythm.
	 *
	 * `content` lets each project overview card size to its own content. Cards
	 * in the same row stretch to the tallest filled card, so a populated row
	 * still lines up. An empty card opts out with `self-start`, which keeps it
	 * compact instead of reserving a full fixed row. This removes the dead
	 * space without leaving a filled card short.
	 */
	rows?: "fixed" | "content";
}) {
	return (
		<div
			className={cn(
				"grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12",
				rows === "fixed" ? "md:auto-rows-[18rem]" : undefined,
				className,
			)}
		>
			{children}
		</div>
	);
}

/**
 * Shared class for a card heading action such as "View all".
 *
 * Kept here so the uppercase, letter spacing and focus ring stay identical on
 * every card. It is a class string rather than a component because each action
 * is a typed link to a different route.
 */
export const CARD_ACTION_CLASS =
	"text-xs font-semibold tracking-widest text-app-text-muted uppercase transition-colors hover:text-app-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus";

/**
 * One card in the bento.
 *
 * The heading owns an id from `useId`, so two cards with the same title still
 * produce a unique `aria-labelledby` target. `padded={false}` is for list
 * bodies that draw their own row dividers.
 *
 * The body is the scroll container. A fixed height card must never clip its
 * content, and the thin app scrollbar keeps the overflow readable.
 */
export function BentoCard({
	title,
	icon: Icon,
	badge,
	action,
	children,
	footer,
	className,
	bodyClassName,
	padded = true,
}: {
	title: string;
	icon?: LucideIcon;
	badge?: ReactNode;
	/** A link or button in the heading row. */
	action?: ReactNode;
	children: ReactNode;
	/**
	 * A short note pinned below the scroll body.
	 *
	 * Why it is not part of `children`: a cap footnote inside the scroll area
	 * scrolls out of sight, which makes a truncated list look complete. A
	 * footer stays visible while the rows move.
	 */
	footer?: ReactNode;
	className?: string;
	bodyClassName?: string;
	/** Set false when the body renders its own row padding. */
	padded?: boolean;
}) {
	const titleId = useId();

	return (
		<section
			aria-labelledby={titleId}
			className={cn(
				"flex min-h-0 min-w-0 flex-col border border-app-border bg-app-panel",
				className,
			)}
		>
			<header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-app-border px-4 py-3">
				<h2
					id={titleId}
					className="flex min-w-0 items-center gap-2 text-sm font-semibold text-app-text"
				>
					{Icon && (
						<Icon className="size-4 shrink-0 text-app-text-muted" aria-hidden />
					)}
					<span className="truncate">{title}</span>
					{badge !== undefined && (
						<Badge className="bg-neutral-bg text-neutral">{badge}</Badge>
					)}
				</h2>
				{action}
			</header>

			<div
				className={cn(
					"min-h-0 min-w-0 flex-1 overflow-y-auto",
					padded ? "p-4" : undefined,
					bodyClassName,
				)}
			>
				{children}
			</div>

			{footer !== undefined && (
				<div className="shrink-0 border-t border-app-border px-4 py-2 text-xs text-app-text-muted">
					{footer}
				</div>
			)}
		</section>
	);
}
