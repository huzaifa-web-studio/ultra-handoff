"use client";

/**
 * The milestone overview tab.
 *
 * Why this file: the overview is a self-contained read and form surface. Keeping
 * it out of the content component means the content component owns tab state and
 * drafts, and this file owns the metadata grid, the scope and change summaries,
 * the phase card and the save footer.
 *
 * Used by: `milestone-detail-panel.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { Input } from "@org/ui/components/input";
import { ScrollArea } from "@org/ui/components/scroll-area";
import { AlertTriangleIcon } from "lucide-react";
import { CopyButton } from "#/components/copy-button";
import { UserAvatar } from "#/components/user-avatar";
import { formatDate } from "#/lib/date";
import type { MilestoneDetail, MilestoneScopeEntrySummary } from "../api";
import { OverviewChanges } from "../changes/overview-changes";
import type { AssignableMember } from "../milestone-assignee-field";
import { MilestoneAssigneeField } from "../milestone-assignee-field";
import { MilestoneDateRangeField } from "../milestone-date-range-field";
import { MilestoneEstimateField } from "../milestone-estimate-field";
import { MilestonePhaseCard } from "../milestone-phase-card";
import { MilestoneStatusSelect } from "../milestone-status-select";
import { MilestoneTagPicker } from "../milestone-tag-picker";
import type { MilestoneStatus } from "../schema";
import { isCurrentScopeEntry } from "../scope/permissions";
import { ScopeIndexRow } from "../scope/scope-index-row";
import type { MilestoneTabKey } from "../tabs";
import { MetaField, type SaveState, SaveStatus } from "./atoms";

export function MilestoneOverviewTab({
	externalUpdate,
	onReload,
	status,
	canEditLifecycle,
	changeStatus,
	milestone,
	canEditFields,
	canEditMetadata,
	branchName,
	setBranchName,
	commitBranch,
	phaseInput,
	setPhaseInput,
	commitPhase,
	versionInput,
	setVersionInput,
	commitVersion,
	changeTags,
	metadataError,
	changeEstimate,
	dates,
	changeDates,
	members,
	assigneeIds,
	changeAssignees,
	scopeEntries,
	latestScopeEntries,
	locked,
	openBaselineScopeTab,
	openEntryScopeTab,
	onTabChange,
	orgSlug,
	projectId,
	effectiveSelectedTab,
	saveState,
	saveError,
	retryFailedSave,
}: {
	externalUpdate: boolean;
	onReload: () => void;
	status: MilestoneStatus;
	canEditLifecycle: boolean;
	changeStatus: (next: MilestoneStatus) => void;
	milestone: MilestoneDetail;
	canEditFields: boolean;
	/** Branch, phase, version and tags stay editable while the document is locked. */
	canEditMetadata: boolean;
	branchName: string;
	setBranchName: (value: string) => void;
	commitBranch: () => void;
	phaseInput: string;
	setPhaseInput: (value: string) => void;
	commitPhase: () => void;
	versionInput: string;
	setVersionInput: (value: string) => void;
	commitVersion: () => void;
	changeTags: (tagIds: string[]) => void;
	metadataError: string | null;
	changeEstimate: (minutes: number | null) => void;
	dates: { startDate: string | null; dueDate: string | null };
	changeDates: (next: {
		startDate: string | null;
		dueDate: string | null;
	}) => void;
	members: AssignableMember[];
	assigneeIds: string[];
	changeAssignees: (next: string[]) => void;
	scopeEntries: MilestoneScopeEntrySummary[];
	latestScopeEntries: MilestoneScopeEntrySummary[];
	locked: boolean;
	openBaselineScopeTab: () => void;
	openEntryScopeTab: (entry: MilestoneScopeEntrySummary) => void;
	onTabChange: (tab: MilestoneTabKey) => void;
	orgSlug: string;
	projectId: string;
	effectiveSelectedTab: MilestoneTabKey;
	saveState: SaveState;
	saveError: string | null;
	retryFailedSave: () => Promise<void>;
}) {
	return (
		<>
			<ScrollArea className="min-h-0 flex-1">
				<div className="flex flex-col gap-6 p-4">
					{externalUpdate && (
						<div
							aria-live="polite"
							className="flex flex-wrap items-center gap-2 border border-warning bg-warning-bg p-3 text-xs text-warning"
						>
							<AlertTriangleIcon className="size-4 shrink-0" aria-hidden />
							<span className="flex-1">
								Someone else edited the milestone details. Reload to see their
								changes.
							</span>
							<Button size="xs" variant="surface" onPress={onReload}>
								Reload
							</Button>
						</div>
					)}

					{/*
					 * Delivery metadata. This is how the work is identified and
					 * released, so it stays editable while the agreed document
					 * is locked. Only an archived project or a read only role
					 * turns it off.
					 */}
					<section className="flex flex-col gap-3">
						<h3 className="text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
							Delivery
						</h3>

						<div className="grid gap-4 sm:grid-cols-2">
							<MetaField label="Reference">
								<div className="flex items-center gap-2">
									<span className="font-mono text-sm font-semibold text-app-text">
										{milestone.reference ?? "Not generated"}
									</span>
									{milestone.reference && (
										<CopyButton
											value={milestone.reference}
											label="milestone reference"
										/>
									)}
								</div>
							</MetaField>

							<MetaField label="Branch">
								<div className="flex items-center gap-1">
									<Input
										value={branchName}
										disabled={!canEditMetadata}
										aria-label="Milestone branch name"
										className="font-mono"
										onChange={(event) => setBranchName(event.target.value)}
										onBlur={commitBranch}
										onKeyDown={(event) => {
											if (event.key === "Enter") {
												event.preventDefault();
												commitBranch();
											}
										}}
									/>
									{branchName && (
										<CopyButton
											value={branchName}
											label="branch name"
											className="shrink-0"
										/>
									)}
								</div>
							</MetaField>

							<MetaField label="Phase">
								<Input
									type="number"
									min={1}
									max={999}
									inputMode="numeric"
									value={phaseInput}
									disabled={!canEditMetadata}
									aria-label="Delivery phase number"
									placeholder="No phase"
									onChange={(event) => setPhaseInput(event.target.value)}
									onBlur={commitPhase}
									onKeyDown={(event) => {
										if (event.key === "Enter") {
											event.preventDefault();
											commitPhase();
										}
									}}
								/>
							</MetaField>

							<MetaField label="Version">
								<Input
									value={versionInput}
									disabled={!canEditMetadata}
									aria-label="Release version"
									placeholder="1.2.0, MVP"
									maxLength={32}
									onChange={(event) => setVersionInput(event.target.value)}
									onBlur={commitVersion}
									onKeyDown={(event) => {
										if (event.key === "Enter") {
											event.preventDefault();
											commitVersion();
										}
									}}
								/>
							</MetaField>

							<MetaField label="Tags" className="sm:col-span-2">
								<MilestoneTagPicker
									orgSlug={orgSlug}
									projectId={projectId}
									selectedTags={milestone.tags ?? []}
									selectedIds={(milestone.tags ?? []).map((tag) => tag.id)}
									onChange={changeTags}
									readOnly={!canEditMetadata}
								/>
							</MetaField>
						</div>

						{metadataError && (
							<p role="alert" className="text-xs text-danger">
								{metadataError}
							</p>
						)}
					</section>

					{/* Metadata */}
					<div className="grid gap-4 sm:grid-cols-2">
						<MetaField label="Status">
							<MilestoneStatusSelect
								status={status}
								onChange={changeStatus}
								readOnly={!canEditLifecycle}
							/>
						</MetaField>

						<MetaField label="Estimate">
							<MilestoneEstimateField
								minutes={milestone.estimateMinutes}
								onCommit={changeEstimate}
								readOnly={!canEditFields}
							/>
						</MetaField>

						<MetaField label="Dates" className="sm:col-span-2">
							<MilestoneDateRangeField
								startDate={dates.startDate}
								dueDate={dates.dueDate}
								onChange={changeDates}
								readOnly={!canEditFields}
							/>
						</MetaField>

						<MetaField label="Assignees" className="sm:col-span-2">
							<MilestoneAssigneeField
								members={members}
								selected={assigneeIds}
								assignees={milestone.assignees}
								onChange={changeAssignees}
								readOnly={!canEditLifecycle}
							/>
						</MetaField>
					</div>

					{/*
					 * Scope summary. No document is rendered here: every card
					 * opens its own tab, where the section gets the full pane.
					 */}
					<section className="flex flex-col gap-2">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h3 className="text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
								Scope
								{scopeEntries.length > 0 && (
									<span className="ml-2 bg-app-selected px-1.5 py-0.5 text-[0.6rem] font-semibold tabular-nums text-app-text">
										{scopeEntries.length} added
									</span>
								)}
							</h3>
							<Button
								size="xs"
								variant="outline"
								onPress={() => onTabChange("scope")}
							>
								Open scope
							</Button>
						</div>

						<ScopeIndexRow
							kind="baseline"
							title="Initial scope"
							meta={
								locked
									? "Locked baseline"
									: milestone.description.length === 0
										? "No scope written yet."
										: "The agreed baseline"
							}
							onOpen={openBaselineScopeTab}
						/>

						{latestScopeEntries.map((entry) => (
							<ScopeIndexRow
								key={entry.id}
								kind={entry.kind}
								title={entry.title}
								meta={`${entry.createdByName ?? "Former member"} · ${formatDate(
									entry.createdAt,
								)}`}
								badge={
									isCurrentScopeEntry(
										entry,
										milestone.phase?.currentPeriodId ?? null,
									)
										? "Current"
										: undefined
								}
								onOpen={() => openEntryScopeTab(entry)}
							/>
						))}

						{scopeEntries.length > latestScopeEntries.length && (
							<Button
								size="xs"
								variant="ghost"
								className="self-start"
								onPress={() => onTabChange("scope")}
							>
								View all {scopeEntries.length} additions
							</Button>
						)}
					</section>

					{/* Changes summary. Every request is a card, and the tab holds the detail. */}
					<section className="flex flex-col gap-2">
						<div className="flex items-center justify-between gap-2">
							<h3 className="text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
								Changes
								{milestone.openChangeRequestCount > 0 && (
									<span className="ml-2 bg-info-bg px-1.5 py-0.5 text-[0.6rem] font-semibold tabular-nums text-info">
										{milestone.openChangeRequestCount} open
									</span>
								)}
							</h3>
							<Button
								size="xs"
								variant="outline"
								onPress={() => onTabChange("changes")}
							>
								Open changes
							</Button>
						</div>

						<OverviewChanges
							orgSlug={orgSlug}
							projectId={projectId}
							milestoneId={milestone.id}
							active={effectiveSelectedTab === "overview"}
							onOpen={() => onTabChange("changes")}
						/>
					</section>

					{/* Phase timing. Hidden until the backfill or a transition gives it data. */}
					{milestone.phase && <MilestonePhaseCard phase={milestone.phase} />}

					{/* Authorship */}
					<div className="flex flex-wrap items-center gap-2 text-xs text-app-text-muted">
						{milestone.createdByName && (
							<>
								<UserAvatar
									size="sm"
									name={milestone.createdByName}
									className="size-5"
								/>
								<span>Created by {milestone.createdByName}</span>
							</>
						)}
					</div>
				</div>
			</ScrollArea>

			<SaveStatus
				saveState={saveState}
				saveError={saveError}
				onRetry={() => void retryFailedSave()}
			/>
		</>
	);
}
