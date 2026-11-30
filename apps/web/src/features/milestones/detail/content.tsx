"use client";

/**
 * The loaded milestone detail pane.
 *
 * Why its own file: the panel above it owns the query and its loading, error
 * and empty states. This component only runs once a milestone exists, so its
 * hooks never read missing data.
 *
 * It composes four pieces of state:
 *   - fields and autosave, from `use-detail-fields`
 *   - reader opened scope tabs, from `use-detail-tabs`
 *   - focused comment tabs, from `use-comment-tabs`
 *   - realtime subscriptions, from `use-detail-realtime`
 *
 * The pane is keyed by milestone id by its parent. Switching milestones
 * therefore remounts it, which resets the undo history and the draft state.
 *
 * Used by: milestone-detail-panel.tsx.
 */

import { Tabs, TabsContent } from "@org/ui/components/tabs";
import { useEffect } from "react";

import { useProjectUnread } from "#/features/notifications/hooks";
import type { MilestoneDetail, MilestoneViewer } from "../api";
import type { AssignableMember } from "../milestone-assignee-field";
import { MilestoneDeleteDialog } from "../milestone-delete-dialog";
import { MilestoneStatusReasonDialog } from "../milestone-status-reason-dialog";
import {
	commentTabKey,
	type MilestoneTabKey,
	resolveMilestoneTab,
	scopeTabKey,
} from "../tabs";
import { MilestoneFixedTabs } from "./fixed-tabs";
import { MilestoneDetailHeader } from "./header";
import { MilestoneOverviewTab } from "./overview-tab";
import { MilestoneReaderTabs } from "./reader-tabs";
import { MilestoneTabStrip } from "./tab-strip";
import { useCommentTabs } from "./use-comment-tabs";
import { useDetailFields } from "./use-detail-fields";
import { useDetailRealtime } from "./use-detail-realtime";
import { useDetailTabs } from "./use-detail-tabs";

export function MilestoneDetailContent({
	orgSlug,
	organizationId,
	projectSlug,
	projectId,
	milestone,
	viewer,
	members,
	selectedTab,
	onTabChange,
	onClose,
	onReload,
	onRefetch,
	onDeleted,
}: {
	orgSlug: string;
	organizationId: string;
	projectSlug: string;
	projectId: string;
	milestone: MilestoneDetail;
	viewer: MilestoneViewer;
	members: AssignableMember[];
	selectedTab: MilestoneTabKey;
	onTabChange: (tab: MilestoneTabKey) => void;
	onClose?: () => void;
	onReload: () => void;
	/** Refetch in place, without remounting the editors. */
	onRefetch: () => void;
	onDeleted: () => void;
}) {
	const projectUnread = useProjectUnread(orgSlug, projectId);
	const unreadComments =
		projectUnread.data?.milestones.find(
			(item) => item.milestoneId === milestone.id,
		)?.unread ?? 0;

	const fields = useDetailFields({ orgSlug, projectId, milestone });
	const {
		scopeTabs,
		openDeepLinkedScope,
		openBaselineScopeTab,
		openEntryScopeTab,
		closeScopeTab,
		tabRefs,
	} = useDetailTabs({
		orgSlug,
		milestoneId: milestone.id,
		scopeEntries: milestone.scopeEntries ?? [],
		selectedTab,
		onTabChange,
	});
	const {
		commentsOpened,
		commentTabs,
		openCommentTab,
		openCommentTabById,
		closeCommentTab,
		handleCommentLoaded,
	} = useCommentTabs({
		orgSlug,
		milestoneId: milestone.id,
		selectedTab,
		onTabChange,
	});
	const { externalUpdate } = useDetailRealtime({
		orgSlug,
		projectId,
		milestone,
		viewerId: viewer.userId,
		archived: viewer.archived,
		onRefetch,
		onReload,
	});

	/*
	 * A milestone lock is a separate flag from an archived project. The
	 * discussion only stops when the project is archived; the milestone lock
	 * leaves comments and change requests open.
	 */
	const canEditFields = viewer.canWrite && !fields.locked;
	// Status and assignees stay available to staff while the document is
	// locked. A client still cannot touch either.
	const canEditLifecycle = viewer.canWrite;
	// Defensive fallbacks: a tab that stayed open across a deploy can still hold
	// a detail cached before scope sections existed.
	const scopeEntries = milestone.scopeEntries ?? [];
	// The Overview shows the newest additions only. The full list is the Scope
	// tab's job, and every card opens its own focused tab.
	const latestScopeEntries = [...scopeEntries].slice(-3).reverse();

	// The strip, the stored list and the URL all describe one selection. A
	// deep linked tab that is not stored yet still counts as open, so the first
	// paint is the pane the link names.
	const openTabKeys = new Set<MilestoneTabKey>([
		...scopeTabs.map((tab) => scopeTabKey(tab.id)),
		...commentTabs.map((tab) => commentTabKey(tab.id)),
	]);
	const effectiveSelectedTab: MilestoneTabKey = openDeepLinkedScope
		? selectedTab
		: resolveMilestoneTab(selectedTab, openTabKeys);

	/*
	 * Reveal the selected reader tab when the strip is wider than the pane.
	 * Scope and comment tabs share one strip, so both use the same map.
	 */
	useEffect(() => {
		if (
			effectiveSelectedTab === "overview" ||
			effectiveSelectedTab === "scope" ||
			effectiveSelectedTab === "changes" ||
			effectiveSelectedTab === "comments"
		) {
			return;
		}

		tabRefs.current
			.get(effectiveSelectedTab)
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [effectiveSelectedTab, tabRefs]);

	return (
		<section
			aria-label="Milestone details"
			className="flex h-full min-h-0 flex-col border border-app-border bg-app-panel"
		>
			{/* Header */}
			<MilestoneDetailHeader
				canEditFields={canEditFields}
				title={fields.title}
				setTitle={fields.setTitle}
				saveTitle={fields.saveTitle}
				titleFocused={fields.titleFocused}
				lastSavedTitle={fields.lastSavedTitle}
				milestone={milestone}
				status={fields.status}
				locked={fields.locked}
				viewer={viewer}
				lockPending={fields.lockPending}
				onToggleLock={fields.toggleLock}
				onDelete={() => fields.setDeleteOpen(true)}
				onClose={onClose}
			/>

			{/*
			 * Both panels are force mounted. Switching to Comments must not
			 * unmount the milestone editor, because its body save is debounced
			 * and an unmount would drop the last keystrokes. The inactive panel
			 * is marked inert by react-aria and hidden here.
			 */}
			<Tabs
				selectedKey={effectiveSelectedTab}
				onSelectionChange={(key) => {
					if (typeof key === "string") {
						onTabChange(key as MilestoneTabKey);
					}
				}}
				className="flex min-h-0 flex-1 flex-col gap-0"
			>
				<MilestoneTabStrip
					openChangeRequestCount={milestone.openChangeRequestCount}
					unreadComments={unreadComments}
					scopeTabs={scopeTabs}
					commentTabs={commentTabs}
					closeScopeTab={closeScopeTab}
					closeCommentTab={closeCommentTab}
					tabRefs={tabRefs}
				/>

				<TabsContent
					id="overview"
					shouldForceMount
					className="flex min-h-0 flex-1 flex-col data-[inert]:hidden"
				>
					<MilestoneOverviewTab
						externalUpdate={externalUpdate}
						onReload={onReload}
						status={fields.status}
						canEditLifecycle={canEditLifecycle}
						changeStatus={fields.changeStatus}
						milestone={milestone}
						canEditFields={canEditFields}
						changeEstimate={fields.changeEstimate}
						dates={fields.dates}
						changeDates={fields.changeDates}
						members={members}
						assigneeIds={fields.assigneeIds}
						changeAssignees={fields.changeAssignees}
						scopeEntries={scopeEntries}
						latestScopeEntries={latestScopeEntries}
						locked={fields.locked}
						openBaselineScopeTab={openBaselineScopeTab}
						openEntryScopeTab={openEntryScopeTab}
						onTabChange={onTabChange}
						orgSlug={orgSlug}
						projectId={projectId}
						effectiveSelectedTab={effectiveSelectedTab}
						saveState={fields.saveState}
						saveError={fields.saveError}
						retryFailedSave={fields.retryFailedSave}
					/>
				</TabsContent>

				<MilestoneFixedTabs
					orgSlug={orgSlug}
					organizationId={organizationId}
					projectSlug={projectSlug}
					projectId={projectId}
					milestone={milestone}
					viewer={viewer}
					members={members}
					locked={fields.locked}
					canEditFields={canEditFields}
					scopeEntries={scopeEntries}
					effectiveSelectedTab={effectiveSelectedTab}
					commentsOpened={commentsOpened}
					openBaselineScopeTab={openBaselineScopeTab}
					openEntryScopeTab={openEntryScopeTab}
					openCommentTab={openCommentTab}
					openCommentTabById={openCommentTabById}
					onTabChange={onTabChange}
				/>

				{/*
				 * Focused scope tabs. The baseline is not an entry, so it has its
				 * own component; every other tab resolves the entry from the
				 * detail metadata and shows a close action if it has vanished.
				 */}
				<MilestoneReaderTabs
					orgSlug={orgSlug}
					organizationId={organizationId}
					projectId={projectId}
					milestone={milestone}
					viewer={viewer}
					locked={fields.locked}
					canEditFields={canEditFields}
					scopeTabs={scopeTabs}
					commentTabs={commentTabs}
					scopeEntries={scopeEntries}
					effectiveSelectedTab={effectiveSelectedTab}
					scopeDraftRef={fields.scopeDraftRef}
					changeScope={fields.changeScope}
					saveState={fields.saveState}
					saveError={fields.saveError}
					toggleScopeChecklistItem={fields.toggleScopeChecklistItem}
					togglePending={fields.toggleChecklistPending}
					closeScopeTab={closeScopeTab}
					closeCommentTab={closeCommentTab}
					handleCommentLoaded={handleCommentLoaded}
				/>
			</Tabs>

			{canEditFields && (
				<MilestoneDeleteDialog
					orgSlug={orgSlug}
					projectId={projectId}
					milestoneId={milestone.id}
					title={milestone.title}
					isOpen={fields.deleteOpen}
					onOpenChange={fields.setDeleteOpen}
					onDeleted={onDeleted}
				/>
			)}

			<MilestoneStatusReasonDialog
				isOpen={fields.reasonStatus !== null}
				status={fields.reasonStatus ?? "blocked"}
				onOpenChange={(open) => {
					if (!open) fields.setReasonStatus(null);
				}}
				title={milestone.title}
				onConfirm={(reason) => {
					if (!fields.reasonStatus) return;

					fields.persistStatus(fields.reasonStatus, reason);
					fields.setReasonStatus(null);
				}}
			/>
		</section>
	);
}
