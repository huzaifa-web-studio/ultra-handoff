/**
 * The viewer's active projects.
 *
 * Why mini cards instead of a table: the dashboard is for scanning, not for
 * managing. Each card carries the facts that decide where to go next: progress,
 * people, recent activity and unread work.
 *
 * Progress excludes cancelled milestones from the denominator, so a project that
 * cancelled half its plan does not look half finished.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { Link } from "@tanstack/react-router";
import { PinIcon, UsersIcon } from "lucide-react";

import { EntityAvatar } from "#/components/identity/entity-avatar";
import { useNotificationSummary } from "#/features/notifications/hooks";
import { projectRoleLabel } from "#/features/projects/permissions";
import { formatDateTime, formatRelativeTime } from "#/lib/date";
import type { OverviewProject } from "./api";
import { BentoCard, CARD_ACTION_CLASS } from "./bento";
import { CardEmpty } from "./card-empty";
import { milestoneProgress } from "./progress";

/** Cards shown before the header link takes over. */
const PREVIEW_PROJECTS = 8;

export function ProjectsCard({
	orgSlug,
	projects,
	activeCount,
	archivedCount,
	className,
}: {
	orgSlug: string;
	projects: OverviewProject[];
	activeCount: number;
	archivedCount: number;
	className?: string;
}) {
	// The bell summary already tracks unread per project and updates on the
	// personal socket, so the card reuses it instead of adding a second count.
	const summary = useNotificationSummary(orgSlug);
	const unreadByProject = new Map(
		(summary.data?.byProject ?? []).map((row) => [row.projectId, row.unread]),
	);

	const visible = projects.slice(0, PREVIEW_PROJECTS);

	return (
		<BentoCard
			title="Your projects"
			icon={UsersIcon}
			badge={activeCount}
			action={
				<Link
					to="/$orgSlug/projects"
					params={{ orgSlug }}
					className={CARD_ACTION_CLASS}
				>
					All projects
				</Link>
			}
			className={className}
			footer={
				activeCount > visible.length
					? `Showing ${visible.length} of ${activeCount} active projects.`
					: undefined
			}
		>
			{visible.length === 0 ? (
				<div className="flex h-full items-center justify-center">
					<CardEmpty
						icon={UsersIcon}
						title="No active projects."
						description={
							archivedCount > 0
								? "Archived work is still available on the projects page."
								: "Projects you belong to will appear here."
						}
						action={
							<Link
								to="/$orgSlug/projects"
								params={{ orgSlug }}
								className="text-xs font-semibold tracking-widest text-app-text-muted uppercase underline underline-offset-4 hover:text-app-text"
							>
								Open projects
							</Link>
						}
					/>
				</div>
			) : (
				<ul className="grid gap-3 md:grid-cols-2">
					{visible.map((project) => (
						<li key={project.id} className="min-w-0">
							<ProjectMiniCard
								orgSlug={orgSlug}
								project={project}
								unread={unreadByProject.get(project.id) ?? 0}
							/>
						</li>
					))}
				</ul>
			)}
		</BentoCard>
	);
}

/** One project card. The whole card is the link. */
function ProjectMiniCard({
	orgSlug,
	project,
	unread,
}: {
	orgSlug: string;
	project: OverviewProject;
	unread: number;
}) {
	const { milestones } = project;
	const { planned, percent } = milestoneProgress({
		total: milestones.total,
		done: milestones.done,
		cancelled: milestones.cancelled,
	});
	const progressLabel =
		planned > 0
			? `${milestones.done} of ${planned} milestones done`
			: "No milestones yet";

	return (
		<Link
			to="/$orgSlug/projects/$projectSlug"
			params={{ orgSlug, projectSlug: project.slug }}
			className="group flex h-full min-w-0 flex-col gap-3 border border-app-border bg-app-panel-subtle/40 p-3 transition-colors hover:bg-app-panel-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
		>
			<div className="flex min-w-0 items-center gap-2.5">
				<EntityAvatar
					size="sm"
					shape="square"
					name={project.name}
					kind={project.avatarKind}
					image={project.logo}
					icon={project.avatarIcon}
					emoji={project.avatarEmoji}
					color={project.avatarColor}
				/>
				<div className="flex min-w-0 flex-1 flex-col">
					<span className="flex min-w-0 items-center gap-1.5">
						<span
							className="min-w-0 truncate text-sm font-medium text-app-text"
							title={project.name}
						>
							{project.name}
						</span>
						{project.pinned && (
							<span className="flex shrink-0" title="Pinned">
								<PinIcon className="size-3 text-app-text-muted" aria-hidden />
								<span className="sr-only">Pinned</span>
							</span>
						)}
					</span>
					<span className="text-xs text-app-text-muted">
						{projectRoleLabel(project.myRole)}
					</span>
				</div>

				{unread > 0 && (
					<span
						className="size-2 shrink-0 bg-app-attention"
						title={`${unread} unread`}
					>
						<span className="sr-only">{unread} unread notifications</span>
					</span>
				)}
			</div>

			<div className="flex flex-col gap-1.5">
				{planned > 0 ? (
					<>
						<div
							role="progressbar"
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={percent}
							aria-label={`${progressLabel} in ${project.name}`}
							className="h-1.5 w-full overflow-hidden bg-app-border"
						>
							<div
								className="h-full bg-success"
								style={{ width: `${percent}%` }}
							/>
						</div>
						<p className="text-xs text-app-text-muted">{progressLabel}</p>
					</>
				) : (
					<p className="text-xs text-app-text-muted">No milestones yet</p>
				)}

				{milestones.overdue > 0 && (
					<p className="text-xs font-medium text-danger">
						{milestones.overdue} overdue
					</p>
				)}
			</div>

			<div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs text-app-text-muted">
				<span
					className="inline-flex items-center gap-1"
					title={`${project.memberCount} ${
						project.memberCount === 1 ? "member" : "members"
					}`}
				>
					<UsersIcon className="size-3" aria-hidden />
					{project.memberCount}
				</span>
				<span className="truncate" title={formatDateTime(project.updatedAt)}>
					{formatRelativeTime(project.updatedAt)}
				</span>
			</div>
		</Link>
	);
}
