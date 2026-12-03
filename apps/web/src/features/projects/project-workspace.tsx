/**
 * Project workspace shell.
 *
 * Why this is a feature component: the route file only resolves the two params.
 * Everything a project tab shares (data, breadcrumb label, pin action, tab bar
 * and the New milestone dialog) lives here, and the tab itself renders through
 * the Outlet.
 *
 * The identity block is deliberately gone from the top. Logo, name, slug,
 * description and members are identity, and identity belongs to the Overview
 * tab, so every other tab gets the full height from the tab bar down. The shell
 * keeps only state that applies to the whole project: the archived banner, the
 * pin toggle and the shared create action.
 *
 * Used by: routes/_app/$orgSlug.projects.$projectSlug.tsx.
 */

import { Button } from "@org/ui/components/button";
import { Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import { ArchiveRestoreIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { setDynamicBreadcrumbLabel } from "#/components/app-sidebar/dynamic-breadcrumb";
import { useProjectEnvironments } from "#/features/environments/hooks";
import type { MilestoneDetail } from "#/features/milestones/api";
import { MilestoneCreateDialog } from "#/features/milestones/milestone-create-dialog";
import { RealtimeProvider } from "#/features/realtime/provider";
import { ApiRequestError } from "#/lib/api";
import {
	useProjectDetailBySlug,
	useSetProjectPinned,
	useUnarchiveProject,
} from "./hooks";
import { useProjectConversationUnread } from "./messages/hooks";
import { useProjectMessagesBadge } from "./messages/realtime";
import { ProjectActionsProvider } from "./project-actions";
import { ProjectErrorState } from "./project-error-state";
import { ProjectTabs } from "./project-tabs";
import { ProjectWorkspaceSkeleton } from "./project-workspace-skeleton";

export function ProjectWorkspace({
	orgSlug,
	projectSlug,
}: {
	orgSlug: string;
	projectSlug: string;
}) {
	const query = useProjectDetailBySlug(orgSlug, projectSlug);
	const { mutate: setPinned, isPending: isPinning } =
		useSetProjectPinned(orgSlug);
	const { mutate: unarchive, isPending: isRestoring } =
		useUnarchiveProject(orgSlug);
	const { pathname } = useLocation();
	const navigate = useNavigate();
	const [createOpen, setCreateOpen] = useState(false);

	const project = query.data?.project;
	const projectRole = query.data?.viewer.projectRole;

	/*
	 * A client only sees the Environments tab when an environment was opened to
	 * clients. The query is disabled for staff, so this adds no request for the
	 * normal case and never seeds the default environments.
	 */
	const environmentVisibility = useProjectEnvironments(
		orgSlug,
		project?.id ?? null,
		projectRole === "client",
	);
	const showEnvironments =
		projectRole !== "client" ||
		(environmentVisibility.data?.environments.length ?? 0) > 0;

	// The Messages tab dot is read on every project page, not only when the tab
	// is open. The endpoint never creates the room.
	const unread = useProjectConversationUnread(orgSlug, project?.id ?? null);

	useProjectMessagesBadge({
		orgSlug,
		projectId: project?.id ?? null,
		conversationId: unread.data?.conversationId ?? null,
	});

	/*
	 * The milestones tab and the messages tab are surfaces that fill the
	 * viewport and scroll their own panes. Every other tab is a normal document
	 * that scrolls inside this column.
	 */
	const isMessagesTab = pathname.endsWith("/messages");
	const isEnvironmentsTab = pathname.endsWith("/environments");
	const fullBleed = isMessagesTab || isEnvironmentsTab;
	const fillsViewport = pathname.endsWith("/milestones") || fullBleed;

	// The header renders its breadcrumb from static route data, so the real
	// project name is published here while any tab is mounted.
	useEffect(() => {
		setDynamicBreadcrumbLabel("Project", project?.name ?? null);

		return () => setDynamicBreadcrumbLabel("Project", null);
	}, [project?.name]);

	if (query.isPending) {
		return <ProjectWorkspaceSkeleton />;
	}

	if (query.isError && !query.data) {
		const status =
			query.error instanceof ApiRequestError ? query.error.status : 0;

		return (
			<div className="p-8">
				<ProjectErrorState
					message={
						status === 403 || status === 404
							? "You do not have access to this project."
							: query.error instanceof Error
								? query.error.message
								: "Could not load the project."
					}
					onRetry={() => {
						void query.refetch();
					}}
					orgSlug={orgSlug}
				/>
			</div>
		);
	}

	if (!query.data || !project) return null;

	const { members, viewer, organizationId } = query.data;
	const archived = project.status === "archived";

	function handleTogglePin() {
		if (!project) return;

		setPinned(
			{ projectId: project.id, pinned: !project.pinned },
			{
				onSuccess: () => {
					toast.success(
						project.pinned
							? "Removed from your sidebar."
							: "Pinned to your sidebar.",
					);
				},
				onError: (error) => {
					toast.error(
						error instanceof Error
							? error.message
							: "Could not update the pin.",
					);
				},
			},
		);
	}

	function handleRestore() {
		if (!project) return;

		unarchive(project.id, {
			onSuccess: () => {
				toast.success(`${project.name} was restored.`);
			},
			onError: (error) => {
				toast.error(
					error instanceof Error
						? error.message
						: "Could not restore the project.",
				);
			},
		});
	}

	/*
	 * A new milestone opens in the detail pane, so the create action works from
	 * any tab. Navigating here rather than only switching a local state means
	 * the URL, the back button and a refresh all agree about what is open.
	 */
	function handleCreated(milestone: MilestoneDetail) {
		setCreateOpen(false);

		void navigate({
			to: "/$orgSlug/projects/$projectSlug/milestones",
			params: { orgSlug, projectSlug },
			search: { milestone: milestone.id },
		});
	}

	return (
		<ProjectActionsProvider openCreateMilestone={() => setCreateOpen(true)}>
			{/*
			 * Full height column.
			 *
			 * Project routes opt out of the shell gutter in `_app.tsx`, so this
			 * column already owns the full width. `h-full` resolves against the
			 * content box below the header, which puts the project tab bar
			 * directly under the header and gives the milestone split its full
			 * bleed. The inner body restores the horizontal gutter.
			 */}
			<div className="flex h-full min-h-0 min-w-0 flex-col">
				<ProjectTabs
					orgSlug={orgSlug}
					projectSlug={projectSlug}
					pinned={project.pinned}
					pinDisabled={archived && !project.pinned}
					isPinning={isPinning}
					onTogglePin={handleTogglePin}
					canCreateMilestone={!archived && viewer.canWriteMilestones}
					messageUnread={unread.data?.unread ?? 0}
					showEnvironments={showEnvironments}
				/>

				{/* Archived is state, not identity, so it stays on every tab. */}
				{archived && (
					<div className="mx-8 mt-4 flex shrink-0 flex-wrap items-center justify-between gap-3 border border-warning bg-warning-bg p-3">
						<p className="text-sm text-app-text">
							This project is archived and read-only. Restore it to make
							changes, manage members or edit its settings.
						</p>
						{viewer.canEdit && (
							<Button
								variant="outline"
								isDisabled={isRestoring}
								onPress={handleRestore}
							>
								<ArchiveRestoreIcon aria-hidden />
								Restore project
							</Button>
						)}
					</div>
				)}

				<div
					className={cn(
						"flex min-h-0 min-w-0 flex-1 flex-col",
						fullBleed ? "p-0" : "px-8 pt-4 pb-8",
						!fillsViewport && "overflow-y-auto",
					)}
				>
					{/*
					 * The stream is project scoped, and every tab that needs it
					 * renders inside this Outlet. Mounting here keeps the
					 * connection tied to the project view instead of the whole app
					 * shell.
					 */}
					<RealtimeProvider orgSlug={orgSlug} projectId={project.id}>
						<Outlet />
					</RealtimeProvider>
				</div>
			</div>

			{/* Mounted only while open, so every open starts with a clean form. */}
			{createOpen && (
				<MilestoneCreateDialog
					orgSlug={orgSlug}
					organizationId={organizationId}
					projectId={project.id}
					members={members}
					isOpen={createOpen}
					onOpenChange={setCreateOpen}
					onCreated={handleCreated}
				/>
			)}
		</ProjectActionsProvider>
	);
}
