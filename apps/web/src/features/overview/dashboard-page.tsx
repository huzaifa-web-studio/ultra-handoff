/**
 * Workspace dashboard page.
 *
 * Why a feature component: the route only resolves `$orgSlug`. This component
 * owns the overview query, the create dialog state and the composition of the
 * bento, so the route stays a two line shell.
 *
 * The header renders from the session immediately. Only the cards wait for the
 * overview read, which keeps the first paint useful on a slow connection.
 *
 * Used by: `routes/_app/$orgSlug.index.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { CircleAlertIcon } from "lucide-react";
import { useState } from "react";

import { authClient } from "#/features/auth/client";
import { ProjectDialog } from "#/features/projects/project-dialog";
import { ActivityCard } from "./activity-card";
import { AttentionCard } from "./attention-card";
import { BentoGrid } from "./bento";
import { DashboardHeader } from "./dashboard-header";
import { DashboardSkeleton } from "./dashboard-skeleton";
import { GettingStartedCard } from "./getting-started-card";
import { useWorkspaceOverview } from "./hooks";
import { MessagesCard } from "./messages-card";
import { MyWorkCard } from "./my-work-card";
import { ProjectsCard } from "./projects-card";
import { DASHBOARD_SPAN } from "./spans";
import { UpcomingCard } from "./upcoming-card";

export function DashboardPage({ orgSlug }: { orgSlug: string }) {
	const query = useWorkspaceOverview(orgSlug);
	const { data: session } = authClient.useSession();
	const { data: activeOrganization } = authClient.useActiveOrganization();
	const [createOpen, setCreateOpen] = useState(false);

	const data = query.data;
	const canCreateProject = data?.viewer.canCreateProject ?? false;

	return (
		<div className="flex flex-col gap-6">
			<DashboardHeader
				organizationName={activeOrganization?.name ?? null}
				viewerName={session?.user.name}
				canCreateProject={canCreateProject}
				onCreateProject={() => setCreateOpen(true)}
			/>

			{/*
			 * A failed refresh keeps the last successful cards on screen and
			 * says so. Replacing them with an error page would throw away data
			 * the reader can still use.
			 */}
			{query.isError && data && (
				<output className="block border border-warning bg-warning-bg px-4 py-2 text-xs text-warning">
					Could not refresh the overview. Showing the last loaded data.
				</output>
			)}

			{query.isPending && !data ? (
				<DashboardSkeleton />
			) : query.isError && !data ? (
				<div
					role="alert"
					className="flex flex-wrap items-center gap-3 border border-danger bg-danger-bg p-4 text-sm text-danger"
				>
					<CircleAlertIcon className="size-4 shrink-0" aria-hidden />
					<span className="min-w-0 flex-1">
						{query.error instanceof Error
							? query.error.message
							: "Could not load your overview."}
					</span>
					<Button
						variant="surface"
						size="sm"
						onPress={() => {
							void query.refetch();
						}}
					>
						Try again
					</Button>
				</div>
			) : data ? (
				data.counts.projects.total === 0 ? (
					<GettingStartedCard
						canCreateProject={canCreateProject}
						onCreateProject={() => setCreateOpen(true)}
					/>
				) : (
					<BentoGrid>
						<MyWorkCard
							orgSlug={orgSlug}
							today={data.today}
							assignments={data.assignments}
							className={DASHBOARD_SPAN.myWork}
						/>
						<AttentionCard
							orgSlug={orgSlug}
							counts={data.counts}
							className={DASHBOARD_SPAN.attention}
						/>
						<ActivityCard
							orgSlug={orgSlug}
							className={DASHBOARD_SPAN.activity}
						/>
						<ProjectsCard
							orgSlug={orgSlug}
							projects={data.projects}
							activeCount={data.counts.projects.active}
							archivedCount={data.counts.projects.archived}
							className={DASHBOARD_SPAN.projects}
						/>
						<UpcomingCard
							orgSlug={orgSlug}
							today={data.today}
							upcoming={data.upcoming}
							className={DASHBOARD_SPAN.upcoming}
						/>
						<MessagesCard
							orgSlug={orgSlug}
							className={DASHBOARD_SPAN.messages}
						/>
					</BentoGrid>
				)
			) : null}

			{createOpen && activeOrganization && (
				<ProjectDialog
					orgSlug={orgSlug}
					organizationId={activeOrganization.id}
					mode="create"
					isOpen={createOpen}
					onOpenChange={setCreateOpen}
				/>
			)}
		</div>
	);
}
