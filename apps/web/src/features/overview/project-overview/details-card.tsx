/**
 * Project facts that the identity card does not already show.
 *
 * Why a card at all: created, last updated, the member count and archive
 * visibility are useful on the Overview tab, but they are not identity. Status
 * and role live in the identity card now, so this card stays about project
 * state and never repeats what the identity card already states.
 *
 * Used by: `project-overview.tsx`.
 */

import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { ProjectRow, ProjectViewer } from "#/features/projects/api";
import { formatDate, formatDateTime } from "#/lib/date";
import { BentoCard } from "../bento";

/** One label and value row in the definition list. */
function DetailRow({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-b border-app-border pb-1.5 last:border-b-0 last:pb-0">
			<dt className="text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
				{label}
			</dt>
			<dd className="text-sm text-app-text">{children}</dd>
		</div>
	);
}

export function DetailsCard({
	project,
	viewer,
	memberCount,
	className,
}: {
	project: ProjectRow;
	viewer: ProjectViewer;
	memberCount: number;
	className?: string;
}) {
	return (
		<BentoCard title="Project details" icon={InfoIcon} className={className}>
			<dl className="flex h-full flex-col justify-between gap-1.5">
				<DetailRow label="Created">{formatDate(project.createdAt)}</DetailRow>
				<DetailRow label="Updated">
					<span title={formatDateTime(project.updatedAt)}>
						{formatDate(project.updatedAt)}
					</span>
				</DetailRow>
				<DetailRow label="Members">
					{memberCount} {memberCount === 1 ? "person" : "people"}
				</DetailRow>
				{viewer.canEditArchiveVisibility && (
					<DetailRow label="While archived">
						{project.archiveVisibleToClient
							? "Visible to clients"
							: "Hidden from clients"}
					</DetailRow>
				)}
			</dl>
		</BentoCard>
	);
}
