/**
 * The project team, in a compact card.
 *
 * Why not the full member list: the workspace header already previews avatars,
 * and a three column card cannot hold names and emails without crowding. This
 * card adds the count, the role mix and the way into the full dialog.
 *
 * Used by: `project-overview.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { UsersIcon } from "lucide-react";

import { MemberAvatar } from "#/components/member-hover-card";
import type { ProjectMemberRow } from "#/features/projects/api";
import { projectRoleLabel } from "#/features/projects/permissions";
import { BentoCard } from "../bento";
import { CardEmpty } from "../card-empty";

/** Avatars shown before the +N badge. */
const STACK_MAX = 5;

/** Role order for the summary line, staff first. */
const ROLE_ORDER = ["owner", "admin", "member", "client"] as const;

/** "2 owners, 3 members, 1 client", skipping roles nobody holds. */
function roleSummary(members: ProjectMemberRow[]): string {
	const counts = new Map<string, number>();

	for (const member of members) {
		counts.set(member.role, (counts.get(member.role) ?? 0) + 1);
	}

	return ROLE_ORDER.filter((role) => counts.has(role))
		.map((role) => {
			const count = counts.get(role) ?? 0;
			const label = projectRoleLabel(role).toLowerCase();

			return `${count} ${label}${count === 1 ? "" : "s"}`;
		})
		.join(", ");
}

export function TeamCard({
	members,
	canManage,
	onManage,
	className,
}: {
	members: ProjectMemberRow[];
	canManage: boolean;
	onManage: () => void;
	className?: string;
}) {
	const visible = members.slice(0, STACK_MAX);
	const remaining = members.length - visible.length;
	const label = `${members.length} ${members.length === 1 ? "member" : "members"}`;

	return (
		<BentoCard
			title="Team"
			icon={UsersIcon}
			badge={members.length > 0 ? members.length : undefined}
			className={className}
		>
			{members.length === 0 ? (
				<div className="flex h-full items-center justify-center">
					<CardEmpty
						icon={UsersIcon}
						title="No members yet."
						description="People added to this project will appear here."
					/>
				</div>
			) : (
				<div className="flex h-full flex-col justify-between gap-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<span className="text-sm font-medium text-app-text">{label}</span>
						{canManage && (
							<Button variant="outline" size="sm" onPress={onManage}>
								Manage
							</Button>
						)}
					</div>

					{/*
					 * A fieldset gives the overlapping avatars one group label.
					 * Each avatar stays a real profile link, so the group is not
					 * hidden from the accessibility tree.
					 */}
					<fieldset
						className="m-0 flex min-w-0 -space-x-2 border-0 p-0"
						aria-label={label}
					>
						{visible.map((member) => (
							<MemberAvatar
								key={member.userId}
								userId={member.userId}
								size="sm"
								name={member.name}
								src={member.image}
								className="ring-2 ring-app-panel"
							/>
						))}
						{remaining > 0 && (
							<span className="flex size-6 items-center justify-center rounded-full bg-app-panel-subtle text-xs font-medium text-app-text-muted ring-2 ring-app-panel">
								+{remaining}
							</span>
						)}
					</fieldset>

					<p className="text-xs text-app-text-muted">{roleSummary(members)}</p>
				</div>
			)}
		</BentoCard>
	);
}
