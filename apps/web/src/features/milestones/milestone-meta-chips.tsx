/**
 * The compact metadata row shared by the list row and the board card.
 *
 * Why shared: the reference, phase, version and tags are the same information
 * in both views. One component means a chip cannot look different depending on
 * which view the reader chose, and the "plus N" rule is stated once.
 *
 * The component renders only spans, because it lives inside the card's
 * selection button and a button may not contain block level content.
 *
 * Used by: `milestone-list-item.tsx` and `board/board-card.tsx`.
 */

import { cn } from "cn";
import { GitBranchIcon } from "lucide-react";
import type { MilestoneSummary } from "./api";
import { MilestoneTagChip } from "./milestone-tag-chip";

const CHIP_CLASS =
	"inline-flex items-center border border-app-border bg-app-panel-subtle px-1 py-0.5 font-mono text-[0.6rem] font-semibold tracking-wide text-app-text-muted";

export function MilestoneMetaChips({
	milestone,
	maxTags = 2,
	showBranch = true,
	className,
}: {
	milestone: MilestoneSummary;
	maxTags?: number;
	showBranch?: boolean;
	className?: string;
}) {
	// A cached detail from before tags existed may not carry the array yet.
	const allTags = milestone.tags ?? [];
	const tags = allTags.slice(0, maxTags);
	const hiddenTags = allTags.length - tags.length;

	return (
		<span className={cn("flex min-w-0 flex-col gap-1", className)}>
			<span className="flex min-w-0 flex-wrap items-center gap-1">
				{milestone.reference && (
					<span className={cn(CHIP_CLASS, "text-app-text")}>
						{milestone.reference}
					</span>
				)}

				{/* `!= null` also covers a cached summary with no phase key at all. */}
				{milestone.phaseNumber != null && (
					<span className={CHIP_CLASS}>Phase {milestone.phaseNumber}</span>
				)}

				{milestone.version && (
					<span className={CHIP_CLASS}>{milestone.version}</span>
				)}

				{tags.map((tag) => (
					<MilestoneTagChip key={tag.id} tag={tag} />
				))}

				{hiddenTags > 0 && <span className={CHIP_CLASS}>+{hiddenTags}</span>}
			</span>

			{showBranch && milestone.branchName && (
				<span className="flex min-w-0 items-center gap-1 text-[0.6rem] text-app-text-muted">
					<GitBranchIcon className="size-3 shrink-0" aria-hidden />
					<span className="truncate font-mono" title={milestone.branchName}>
						{milestone.branchName}
					</span>
				</span>
			)}
		</span>
	);
}
