"use client";

/**
 * The milestone detail pane.
 *
 * Why split into two components: this outer one owns the query and its loading,
 * error and empty states. The loaded pane lives in `detail/content.tsx` and
 * only mounts once a milestone is loaded, so its hooks never run against
 * missing data.
 *
 * The pane is keyed by milestone id by its parent. Switching milestones
 * therefore remounts it, which resets the undo history and the draft state.
 *
 * Used by: milestone-page.tsx.
 */

import { Button } from "@org/ui/components/button";
import { RefreshCwIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { ApiRequestError } from "#/lib/api";
import { MilestoneDetailContent } from "./detail/content";
import { useMilestoneDetail } from "./hooks";
import type { AssignableMember } from "./milestone-assignee-field";
import type { MilestoneTabKey } from "./tabs";

export function MilestoneDetailPanel({
	orgSlug,
	organizationId,
	projectSlug,
	projectId,
	milestoneId,
	members,
	selectedTab,
	onTabChange,
	onClose,
	onReload,
	onDeleted,
}: {
	orgSlug: string;
	organizationId: string;
	projectSlug: string;
	projectId: string;
	milestoneId: string | null;
	members: AssignableMember[];
	selectedTab: MilestoneTabKey;
	onTabChange: (tab: MilestoneTabKey) => void;
	onClose?: () => void;
	onReload: () => void;
	onDeleted: () => void;
}) {
	const query = useMilestoneDetail(orgSlug, projectId, milestoneId);

	/*
	 * A remembered milestone can have been deleted since the last visit. A 404
	 * is an answer, not a transient failure, so the pane closes and the list
	 * takes the full width instead of leaving a dead card with a retry.
	 */
	const closedRef = useRef(false);

	useEffect(() => {
		if (closedRef.current) return;
		if (
			query.error instanceof ApiRequestError &&
			query.error.status === 404 &&
			onClose
		) {
			closedRef.current = true;
			onClose();
		}
	}, [query.error, onClose]);

	if (!milestoneId) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-2 border border-app-border bg-app-panel p-8 text-center">
				<p className="text-sm font-medium text-app-text">Select a milestone</p>
				<p className="max-w-xs text-xs text-app-text-muted">
					Pick one from the list to read its details, change its dates or update
					progress.
				</p>
			</div>
		);
	}

	if (query.isPending) {
		return (
			<div className="flex h-full flex-col border border-app-border bg-app-panel">
				<div className="h-24 animate-pulse border-b border-app-border bg-app-panel-subtle" />
				<div className="grid gap-4 p-4 sm:grid-cols-2">
					{["status", "estimate", "dates", "assignees"].map((field) => (
						<div
							key={field}
							className="h-14 animate-pulse bg-app-panel-subtle"
						/>
					))}
				</div>
			</div>
		);
	}

	if (query.isError || !query.data) {
		return (
			<div className="flex h-full flex-col justify-center gap-3 border border-app-border bg-app-panel p-6">
				<p role="alert" className="text-sm text-danger">
					{query.error instanceof Error
						? query.error.message
						: "Could not load the milestone."}
				</p>
				<div className="flex flex-wrap gap-2">
					<Button
						variant="outline"
						size="sm"
						onPress={() => void query.refetch()}
					>
						<RefreshCwIcon aria-hidden />
						Try again
					</Button>
					{onClose && (
						<Button variant="ghost" size="sm" onPress={onClose}>
							Back to the list
						</Button>
					)}
				</div>
			</div>
		);
	}

	return (
		<MilestoneDetailContent
			orgSlug={orgSlug}
			organizationId={organizationId}
			projectSlug={projectSlug}
			projectId={projectId}
			milestone={query.data.milestone}
			viewer={query.data.viewer}
			members={members}
			selectedTab={selectedTab}
			onTabChange={onTabChange}
			onClose={onClose}
			onReload={onReload}
			onRefetch={() => void query.refetch()}
			onDeleted={onDeleted}
		/>
	);
}
