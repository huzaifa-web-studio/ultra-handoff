/**
 * First run panel for a workspace with no projects.
 *
 * Why a dedicated state: four empty cards read as a broken dashboard. A single
 * guided panel gives an owner the next three steps, and gives a member or client
 * an honest explanation instead of an action they cannot perform.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { FolderPlusIcon, ListChecksIcon, UsersIcon } from "lucide-react";

import { BentoCard } from "./bento";

/** The three steps, in the order they make sense to a new owner. */
const STEPS = [
	{
		icon: FolderPlusIcon,
		title: "Create a project",
		description: "One project holds the work for one client engagement.",
	},
	{
		icon: UsersIcon,
		title: "Add your people",
		description:
			"Invite the team delivering the work and the client approving it.",
	},
	{
		icon: ListChecksIcon,
		title: "Define the milestones",
		description:
			"Break the work into pieces the client can review and approve.",
	},
];

export function GettingStartedCard({
	canCreateProject,
	onCreateProject,
}: {
	canCreateProject: boolean;
	onCreateProject: () => void;
}) {
	return (
		<BentoCard
			title={
				canCreateProject
					? "Start your first handoff"
					: "Your workspace is ready"
			}
			icon={canCreateProject ? FolderPlusIcon : UsersIcon}
		>
			{canCreateProject ? (
				<div className="flex flex-col gap-5">
					<p className="max-w-2xl text-sm text-app-text-muted">
						Handoff keeps the agreed scope and the approved delivery in one
						place, so both sides always know what was promised and what was
						accepted.
					</p>

					<ol className="grid gap-3 sm:grid-cols-3">
						{STEPS.map((step, index) => (
							<li
								key={step.title}
								className="flex flex-col gap-2 border border-app-border bg-app-panel-subtle p-3"
							>
								<span className="flex items-center gap-2">
									<span className="flex size-6 shrink-0 items-center justify-center bg-app-selected font-display text-xs font-bold text-app-text">
										{index + 1}
									</span>
									<step.icon
										className="size-4 text-app-text-muted"
										aria-hidden
									/>
								</span>
								<span className="text-sm font-medium text-app-text">
									{step.title}
								</span>
								<span className="text-xs text-app-text-muted">
									{step.description}
								</span>
							</li>
						))}
					</ol>

					<div>
						<Button onPress={onCreateProject}>
							<FolderPlusIcon aria-hidden />
							Create your first project
						</Button>
					</div>
				</div>
			) : (
				<div className="flex flex-col gap-2 py-2">
					<p className="text-sm text-app-text">
						No projects yet. When an admin adds you to a project, it will appear
						here.
					</p>
					<p className="max-w-xl text-sm text-app-text-muted">
						You will see the milestones assigned to you, the work waiting for
						your review, and the latest conversations on each project.
					</p>
				</div>
			)}
		</BentoCard>
	);
}
