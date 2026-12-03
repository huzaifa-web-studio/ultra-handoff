/**
 * Project overview tab.
 *
 * Why this component: the route only resolves the two params. This component
 * owns the overview query, the members dialog state and the composition of the
 * bento. Project identity, members and capabilities come from the workspace
 * layout query, which is already cached, so the Team and details cards render
 * immediately while the overview extras load.
 *
 * The bento is content sized. Each row takes the height of its tallest card and
 * every card in the row stretches to that line, so rows end together without a
 * fixed two row panel. The long list bodies are capped and scroll internally.
 *
 * Used by: routes/_app/$orgSlug.projects.$projectSlug.index.tsx.
 */

import {
	CalendarClockIcon,
	ListTodoIcon,
	MessageSquareIcon,
} from "lucide-react";
import { useState } from "react";

import { useProjectDetailBySlug } from "#/features/projects/hooks";
import { ProjectLinksCard } from "#/features/projects/project-links";
import { ProjectMembersDialog } from "#/features/projects/project-members-dialog";
import { BentoGrid } from "../bento";
import { CardError } from "../card-error";
import { useProjectOverview, useProjectOverviewRealtime } from "../hooks";
import { PROJECT_OVERVIEW_SPAN } from "../spans";
import { DetailsCard } from "./details-card";
import { ProjectIdentityCard } from "./identity-card";
import { ProjectMyWorkCard } from "./my-work-card";
import { NextMilestonesCard } from "./next-milestones-card";
import { ProgressCard } from "./progress-card";
import { RecentCommentsCard } from "./recent-comments-card";
import { ListCardSkeleton, ProgressCardSkeleton } from "./skeleton";
import { TeamCard } from "./team-card";

export function ProjectOverview({
	orgSlug,
	projectSlug,
}: {
	orgSlug: string;
	projectSlug: string;
}) {
	const projectQuery = useProjectDetailBySlug(orgSlug, projectSlug);
	const project = projectQuery.data?.project ?? null;
	const overviewQuery = useProjectOverview(orgSlug, project?.id ?? null);
	const [membersOpen, setMembersOpen] = useState(false);

	// The project socket is mounted by the workspace layout, so the tab can
	// refresh its counts when another person changes a milestone or a request.
	useProjectOverviewRealtime(orgSlug, project?.id ?? null);

	// The layout gates the Outlet on the same query, so this is normally
	// already resolved. Returning null keeps a direct render from flashing.
	if (!projectQuery.data || !project) return null;

	const { members, viewer } = projectQuery.data;
	const data = overviewQuery.data;
	const dataError = overviewQuery.isError && !data;

	return (
		<div className="flex flex-col gap-3">
			{/*
			 * Identity moved here from the workspace header. It is the first
			 * thing a reader sees on the Overview tab and the only tab that
			 * needs it.
			 */}
			<ProjectIdentityCard
				orgSlug={orgSlug}
				projectSlug={projectSlug}
				project={project}
				viewer={viewer}
				members={members}
				onManageMembers={() => setMembersOpen(true)}
			/>

			{/* A failed refresh keeps the last cards and says so. */}
			{overviewQuery.isError && data && (
				<output className="block border border-warning bg-warning-bg px-4 py-2 text-xs text-warning">
					Could not refresh the overview. Showing the last loaded data.
				</output>
			)}

			{dataError && (
				<CardError
					message={
						overviewQuery.error instanceof Error
							? overviewQuery.error.message
							: "Could not load the project overview."
					}
					onRetry={() => {
						void overviewQuery.refetch();
					}}
				/>
			)}

			<BentoGrid rows="content">
				{dataError ? (
					<>
						<TeamCard
							members={members}
							canManage={viewer.canManageMembers}
							onManage={() => setMembersOpen(true)}
							className={PROJECT_OVERVIEW_SPAN.errorHalf}
						/>
						<DetailsCard
							project={project}
							viewer={viewer}
							memberCount={members.length}
							className={PROJECT_OVERVIEW_SPAN.errorHalf}
						/>
					</>
				) : data ? (
					<>
						<NextMilestonesCard
							orgSlug={orgSlug}
							projectSlug={projectSlug}
							milestones={data.nextMilestones}
							today={data.today}
							className={PROJECT_OVERVIEW_SPAN.next}
						/>
						<ProgressCard
							orgSlug={orgSlug}
							projectSlug={projectSlug}
							counts={data.counts}
							className={PROJECT_OVERVIEW_SPAN.progress}
						/>
						<ProjectMyWorkCard
							orgSlug={orgSlug}
							projectSlug={projectSlug}
							today={data.today}
							myMilestones={data.myMilestones}
							className={PROJECT_OVERVIEW_SPAN.myWork}
						/>
						<RecentCommentsCard
							orgSlug={orgSlug}
							projectSlug={projectSlug}
							comments={data.recentComments}
							className={PROJECT_OVERVIEW_SPAN.comments}
						/>
						<TeamCard
							members={members}
							canManage={viewer.canManageMembers}
							onManage={() => setMembersOpen(true)}
							className={PROJECT_OVERVIEW_SPAN.team}
						/>
						<DetailsCard
							project={project}
							viewer={viewer}
							memberCount={members.length}
							className={PROJECT_OVERVIEW_SPAN.details}
						/>
					</>
				) : (
					<>
						<ListCardSkeleton
							title="Next up"
							icon={CalendarClockIcon}
							rows={6}
							className={PROJECT_OVERVIEW_SPAN.next}
						/>
						<ProgressCardSkeleton className={PROJECT_OVERVIEW_SPAN.progress} />
						<ListCardSkeleton
							title="My work here"
							icon={ListTodoIcon}
							rows={3}
							className={PROJECT_OVERVIEW_SPAN.myWork}
						/>
						<ListCardSkeleton
							title="Recent comments"
							icon={MessageSquareIcon}
							rows={6}
							className={PROJECT_OVERVIEW_SPAN.comments}
						/>
						<TeamCard
							members={members}
							canManage={viewer.canManageMembers}
							onManage={() => setMembersOpen(true)}
							className={PROJECT_OVERVIEW_SPAN.team}
						/>
						<DetailsCard
							project={project}
							viewer={viewer}
							memberCount={members.length}
							className={PROJECT_OVERVIEW_SPAN.details}
						/>
					</>
				)}

				{/*
				 * Links are project data that is already loaded, so the card is
				 * independent of the overview extras. It renders in every state
				 * and returns null when the viewer has nothing to see.
				 */}
				<ProjectLinksCard
					orgSlug={orgSlug}
					projectSlug={projectSlug}
					project={project}
					canEdit={viewer.canEdit && !viewer.locked}
					className={PROJECT_OVERVIEW_SPAN.links}
				/>
			</BentoGrid>

			<ProjectMembersDialog
				orgSlug={orgSlug}
				project={project}
				isOpen={membersOpen}
				onOpenChange={setMembersOpen}
			/>
		</div>
	);
}
