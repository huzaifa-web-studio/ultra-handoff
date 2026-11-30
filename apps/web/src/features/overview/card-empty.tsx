/**
 * Empty state for a bento card.
 *
 * Why one component: every card needs the same calm, centred message and an
 * optional next action. Repeating that markup four times would drift on icon
 * size, spacing and tone.
 *
 * Used by: every overview card.
 */

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function CardEmpty({
	icon: Icon,
	title,
	description,
	action,
	iconClassName,
}: {
	icon?: LucideIcon;
	title: string;
	description?: string;
	/** A link or button that gives the reader somewhere to go. */
	action?: ReactNode;
	/** Optional tone for the icon, for example success on an all clear state. */
	iconClassName?: string;
}) {
	return (
		<div className="flex flex-col items-center gap-2 py-6 text-center">
			{Icon && (
				<Icon
					className={iconClassName ?? "size-6 text-app-text-muted"}
					aria-hidden
				/>
			)}
			<p className="text-sm font-medium text-app-text">{title}</p>
			{description && (
				<p className="max-w-xs text-xs text-app-text-muted">{description}</p>
			)}
			{action && <div className="pt-1">{action}</div>}
		</div>
	);
}
