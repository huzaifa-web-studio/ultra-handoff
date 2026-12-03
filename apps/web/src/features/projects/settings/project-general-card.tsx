/**
 * Project general settings card.
 *
 * Why a card: the settings page groups independent concerns. This one edits the
 * project identity, and it shows a read only summary for callers who cannot
 * edit instead of disabled inputs they could never submit.
 *
 * The form itself is shared with the create/edit dialog, so validation, logo
 * upload and the slug suggestion behave identically.
 *
 * Used by: project-general-page.tsx.
 */

import { EntityAvatar } from "#/components/identity/entity-avatar";
import type { ProjectDetailResponse, ProjectRow } from "../api";
import { ProjectGeneralForm } from "../project-general-form";
import { ProjectLinksList } from "../project-links";

export function ProjectGeneralCard({
	orgSlug,
	organizationId,
	project,
	canEdit,
	locked,
	onSaved,
}: {
	orgSlug: string;
	organizationId: string;
	project: ProjectRow;
	canEdit: boolean;
	/** True when the project is archived and therefore read only. */
	locked: boolean;
	onSaved: (project: ProjectDetailResponse) => void;
}) {
	return (
		<section className="flex flex-col border border-app-border bg-app-panel">
			<header className="border-b border-app-border p-4">
				<h2 className="text-sm font-semibold text-app-text">General</h2>
				<p className="mt-1 text-sm text-app-text-muted">
					Update the project name, address, description, avatar and delivery
					links.
				</p>
			</header>

			<div className="flex flex-col gap-4 p-4">
				{locked && (
					<p className="border border-warning bg-warning-bg p-3 text-sm text-app-text">
						This project is archived, so these details are read only. Restore
						the project to edit them.
					</p>
				)}

				{canEdit && !locked ? (
					<ProjectGeneralForm
						orgSlug={orgSlug}
						organizationId={organizationId}
						mode="edit"
						project={project}
						onSaved={onSaved}
						saveAppearanceImmediately
					/>
				) : (
					<ProjectGeneralSummary project={project} canEdit={canEdit} />
				)}
			</div>
		</section>
	);
}

/** The read only view for viewers who cannot edit, or for a locked project. */
function ProjectGeneralSummary({
	project,
	canEdit,
}: {
	project: ProjectRow;
	canEdit: boolean;
}) {
	return (
		<div className="flex flex-col gap-4">
			<div className="flex items-center gap-3">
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
				<div className="flex min-w-0 flex-col">
					<span className="truncate font-medium text-app-text">
						{project.name}
					</span>
					<span className="truncate text-sm text-app-text-muted">
						/{project.slug}
					</span>
				</div>
			</div>

			<p className="text-sm text-app-text-muted">
				{project.description || "No description yet."}
			</p>

			<div className="border-t border-app-border pt-3">
				<h3 className="mb-2 text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
					Repository and deployments
				</h3>
				<ProjectLinksList project={project} />
			</div>

			<p className="text-xs text-app-text-muted">
				{canEdit
					? "Restore the project to change these details."
					: "Only project owners and admins can change these details."}
			</p>
		</div>
	);
}
