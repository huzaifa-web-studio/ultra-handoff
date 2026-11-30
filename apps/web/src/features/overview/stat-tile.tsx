/**
 * A small stat tile used inside the attention card.
 *
 * Why its own component: four tiles share the same number, label and hint
 * layout, and the tone is the only thing that changes. Keeping the tone map
 * here means the colours stay on design tokens and the number is never the only
 * signal, because the label and hint always describe it.
 *
 * Presentational only. The caller decides whether the tile is a link.
 *
 * Used by: `attention-card.tsx`.
 */

import { cn } from "cn";
import type { LucideIcon } from "lucide-react";

/** Semantic tone for the number. Text carries the meaning as well. */
export type StatTone = "danger" | "warning" | "info" | "neutral" | "success";

const TONE_CLASSES: Record<StatTone, string> = {
	danger: "text-danger",
	warning: "text-warning",
	info: "text-info",
	neutral: "text-app-text",
	success: "text-success",
};

export function StatTile({
	icon: Icon,
	label,
	value,
	hint,
	tone = "neutral",
	className,
}: {
	icon?: LucideIcon;
	label: string;
	value: number;
	hint: string;
	tone?: StatTone;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"flex h-full min-h-0 flex-col gap-0.5 border border-app-border bg-app-panel-subtle p-2.5",
				className,
			)}
		>
			<span className="flex items-start gap-1 text-[0.62rem] leading-tight font-semibold tracking-[0.12em] text-app-text-muted uppercase">
				{Icon && <Icon className="mt-px size-3 shrink-0" aria-hidden />}
				{/*
				 * The label wraps instead of truncating. A four tile card at
				 * tablet is narrow, and "IN REV..." is worse than two lines.
				 * The smaller type and tracking keep a single word such as
				 * "OVERDUE" on one line at the narrowest card width.
				 */}
				<span className="min-w-0 break-words">{label}</span>
			</span>
			<span
				className={cn(
					"font-display text-2xl leading-none font-bold",
					TONE_CLASSES[tone],
				)}
			>
				{value}
			</span>
			<span className="text-xs leading-tight text-app-text-muted">{hint}</span>
		</div>
	);
}
