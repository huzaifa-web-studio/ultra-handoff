/**
 * Project identity, now that it lives on the Overview tab.
 *
 * Why this card exists: the project page used to render logo, name, slug,
 * status, role, description and members above the tab bar on every tab. That
 * spent the most valuable vertical space on information a reader needs once, so
 * it moved here. Every other tab now starts at the tab bar.
 *
 * It is a plain section rather than a `BentoCard` because it sits outside the
 * fixed row bento: identity should size to its own content, not to an 18rem row.
 *
 * Used by: `project-overview.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { Link } from "@tanstack/react-router";
import { SettingsIcon, UsersIcon } from "lucide-react";

import { EntityAvatar } from "#/components/identity/entity-avatar";
import type {
	ProjectMemberRow,
	ProjectRow,
	ProjectViewer,
} from "#/features/projects/api";
import { ProjectMemberStack } from "#/features/projects/project-member-stack";
import { ProjectRoleChip } from "#/features/projects/project-role-chip";
import { ProjectStatusBadge } from "#/features/projects/project-status-badge";

export function ProjectIdentityCard({
	orgSlug,
	projectSlug,
	project,
	viewer,
	members,
	onManageMembers,
}: {
	orgSlug: string;
	projectSlug: string;
	project: ProjectRow;
	viewer: ProjectViewer;
	members: ProjectMemberRow[];
	onManageMembers: () => void;
}) {
	return (
		<section
			aria-labelledby="project-identity-name"
			className="border border-app-border bg-app-panel p-5"
		>
			<div className="flex flex-wrap items-start gap-4">
				<EntityAvatar
					size="lg"
					shape="square"
					name={project.name}
					kind={project.avatarKind}
					image={project.logo}
					icon={project.avatarIcon}
					emoji={project.avatarEmoji}
					color={project.avatarColor}
				/>

				<div className="flex min-w-0 flex-1 flex-col gap-1.5">
					<div className="flex flex-wrap items-center gap-2">
						<h1
							id="project-identity-name"
							className="text-2xl font-bold text-app-text"
						>
							{project.name}
						</h1>
						<ProjectStatusBadge status={project.status} />
						<ProjectRoleChip role={viewer.projectRole} />
					</div>
					<p className="text-sm text-app-text-muted">/{project.slug}</p>
					<p className="mt-1 max-w-3xl text-app-text-muted">
						{project.description || "No description yet."}
					</p>
				</div>

				<div className="flex flex-col items-start gap-3 sm:items-end">
					<ProjectMemberStack members={members} />

					<div className="flex flex-wrap gap-2">
						{viewer.canManageMembers && (
							<Button variant="outline" size="sm" onPress={onManageMembers}>
								<UsersIcon aria-hidden />
								Manage members
							</Button>
						)}
						{viewer.canEdit && (
							<Link
								to="/$orgSlug/projects/$projectSlug/settings"
								params={{ orgSlug, projectSlug }}
							>
								<Button variant="ghost" size="sm">
									<SettingsIcon aria-hidden />
									Project settings
								</Button>
							</Link>
						)}
					</div>
				</div>
			</div>
		</section>
	);
}
