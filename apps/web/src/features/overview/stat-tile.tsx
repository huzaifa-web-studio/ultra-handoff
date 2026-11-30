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
				"flex h-full flex-col gap-1 border border-app-border bg-app-panel-subtle p-3",
				className,
			)}
		>
			<span className="flex items-center gap-1.5 text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
				{Icon && <Icon className="size-3.5 shrink-0" aria-hidden />}
				<span className="truncate">{label}</span>
			</span>
			<span
				className={cn(
					"font-display text-2xl leading-none font-bold",
					TONE_CLASSES[tone],
				)}
			>
				{value}
			</span>
			<span className="truncate text-xs text-app-text-muted">{hint}</span>
		</div>
	);
}
