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
import { cn } from "cn";
import { UsersIcon } from "lucide-react";

import { MemberAvatar } from "#/components/member-hover-card";
import type { ProjectMemberRow } from "#/features/projects/api";
import { projectRoleLabel } from "#/features/projects/permissions";
import { BentoCard } from "../bento";
import { CardEmpty } from "../card-empty";

/** Members listed before the "+N more" line. */
const STACK_MAX = 4;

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
			className={cn(className, members.length === 0 && "self-start")}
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
				/*
				 * The card lists people, not just an avatar stack. Names and
				 * roles fill the fixed height with useful content instead of
				 * spreading three small elements across large gaps.
				 */
				<div className="flex h-full flex-col gap-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<span className="text-sm font-medium text-app-text">{label}</span>
						{canManage && (
							<Button variant="outline" size="sm" onPress={onManage}>
								Manage
							</Button>
						)}
					</div>

					<ul className="flex min-h-0 flex-col gap-2">
						{visible.map((member) => (
							<li
								key={member.userId}
								className="flex min-w-0 items-center gap-2"
							>
								<MemberAvatar
									userId={member.userId}
									size="sm"
									name={member.name}
									src={member.image}
								/>
								<span
									className="min-w-0 flex-1 truncate text-sm text-app-text"
									title={member.name}
								>
									{member.name}
								</span>
								<span className="shrink-0 text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
									{projectRoleLabel(member.role)}
								</span>
							</li>
						))}
					</ul>

					<div className="mt-auto flex flex-col gap-0.5">
						{remaining > 0 && (
							<p className="text-xs text-app-text-muted">
								+{remaining} more {remaining === 1 ? "person" : "people"}
							</p>
						)}
						<p className="text-xs text-app-text-muted">
							{roleSummary(members)}
						</p>
					</div>
				</div>
			)}
		</BentoCard>
	);
}
