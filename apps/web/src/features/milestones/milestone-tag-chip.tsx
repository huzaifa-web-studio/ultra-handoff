/**
 * One coloured milestone tag chip.
 *
 * Why the ink is computed from the stored colour: tags are user data, so a pale
 * yellow, a deep forest and a mid grey must all stay readable. `readableInk`
 * guarantees at least 4.5:1 for every valid hex, falling back to black or white
 * when neither brand ink clears the AA threshold.
 *
 * Used by: the list and board mini cards, the detail header and the tag picker.
 */

import { cn } from "cn";
import { XIcon } from "lucide-react";
import { readableInk } from "#/components/identity/contrast";
import type { MilestoneSummary } from "./api";

export type MilestoneTagLike = MilestoneSummary["tags"][number];

export function MilestoneTagChip({
	tag,
	className,
	onRemove,
}: {
	tag: MilestoneTagLike;
	className?: string;
	/** When provided, the chip renders a remove button. */
	onRemove?: () => void;
}) {
	return (
		<span
			className={cn(
				"inline-flex max-w-40 items-center gap-1 px-1.5 py-0.5 text-[0.65rem] font-semibold tracking-wide",
				className,
			)}
			style={{
				backgroundColor: tag.color,
				color: readableInk(tag.color),
			}}
			title={tag.name}
		>
			<span className="truncate">{tag.name}</span>
			{onRemove && (
				<button
					type="button"
					onClick={onRemove}
					aria-label={`Remove the ${tag.name} tag`}
					className="shrink-0 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-current"
				>
					<XIcon className="size-3" aria-hidden />
				</button>
			)}
		</span>
	);
}
