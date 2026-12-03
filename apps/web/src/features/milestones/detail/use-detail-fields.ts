"use client";

/**
 * Editable milestone fields and their autosave.
 *
 * Why its own hook: the detail pane owns title, status, dates, assignees,
 * estimate, lock and the rich text body, and every one of them needs the same
 * save indicator and rollback rule. Keeping them together means the pane
 * component stays about tabs and layout, and the save contract is stated once.
 *
 * Autosave model:
 *   - title and body debounce, because they change on every keystroke
 *   - status, dates, estimate and assignees save immediately, because they are
 *     deliberate single actions and waiting for a debounce feels broken
 *   - every field group sends only what it changed, so a body save can never
 *     overwrite a status change made in another tab
 *
 * Used by: detail/content.tsx.
 */

import { useEffect, useRef, useState } from "react";

import { useDebouncedCallback } from "#/hooks/use-debounced-callback";
import type { MilestoneDetail } from "../api";
import {
	useSetMilestoneAssignees,
	useSetMilestoneLock,
	useToggleMilestoneChecklist,
	useUpdateMilestone,
} from "../hooks";
import {
	parseBranchName,
	parsePhaseNumber,
	parseVersion,
} from "../milestone-metadata-input";
import type { MilestoneReasonStatus } from "../milestone-status-reason-dialog";
import { type MilestoneStatus, normalizeDay } from "../schema";
import type { SaveState } from "./atoms";

export function useDetailFields({
	orgSlug,
	projectId,
	milestone,
}: {
	orgSlug: string;
	projectId: string;
	milestone: MilestoneDetail;
}) {
	const update = useUpdateMilestone(orgSlug, projectId);
	const setAssignees = useSetMilestoneAssignees(orgSlug, projectId);
	const setLock = useSetMilestoneLock(orgSlug, projectId);
	const toggleChecklist = useToggleMilestoneChecklist(orgSlug, projectId);

	const locked = milestone.lockedAt !== null;

	const [title, setTitle] = useState(milestone.title);
	const [status, setStatus] = useState<MilestoneStatus>(milestone.status);
	const [dates, setDates] = useState(() => ({
		startDate: normalizeDay(milestone.startDate),
		dueDate: normalizeDay(milestone.dueDate),
	}));
	const [assigneeIds, setAssigneeIds] = useState(
		milestone.assignees.map((assignee) => assignee.userId),
	);
	const [branchName, setBranchName] = useState(milestone.branchName ?? "");
	const [phaseInput, setPhaseInput] = useState(
		milestone.phaseNumber?.toString() ?? "",
	);
	const [versionInput, setVersionInput] = useState(milestone.version ?? "");
	const [metadataError, setMetadataError] = useState<string | null>(null);
	/*
	 * The initial scope draft lives here, not inside the editor, so closing the
	 * baseline tab keeps the text and its pending save alive. It is a ref on
	 * purpose: typing updates the editor and the save without re-rendering the
	 * whole detail pane on every keystroke.
	 */
	const scopeDraftRef = useRef<unknown[]>(milestone.description);
	const [saveState, setSaveState] = useState<SaveState>("idle");
	const [saveError, setSaveError] = useState<string | null>(null);
	const [deleteOpen, setDeleteOpen] = useState(false);
	// The status reason prompt: blocked requires a note, cancelled does not.
	const [reasonStatus, setReasonStatus] =
		useState<MilestoneReasonStatus | null>(null);

	const retryRef = useRef<(() => Promise<unknown>) | null>(null);
	const lastSavedTitle = useRef(milestone.title);
	const lastSavedBody = useRef(JSON.stringify(milestone.description));
	// A remote title must not overwrite what the user is typing right now.
	const titleFocused = useRef(false);

	/*
	 * Keep the editable controls in step with the cache. They hold local state
	 * so a save can be optimistic and rolled back, so a remote change has to be
	 * pushed back into that state. The body is excluded on purpose: the editor
	 * owns its draft and the banner above handles a conflict.
	 */
	useEffect(() => {
		if (!titleFocused.current) setTitle(milestone.title);
	}, [milestone.title]);

	useEffect(() => {
		setStatus(milestone.status);
	}, [milestone.status]);

	useEffect(() => {
		setDates({
			startDate: normalizeDay(milestone.startDate),
			dueDate: normalizeDay(milestone.dueDate),
		});
	}, [milestone.startDate, milestone.dueDate]);

	useEffect(() => {
		setAssigneeIds(milestone.assignees.map((assignee) => assignee.userId));
	}, [milestone.assignees]);

	useEffect(() => {
		setBranchName(milestone.branchName ?? "");
	}, [milestone.branchName]);

	useEffect(() => {
		setPhaseInput(milestone.phaseNumber?.toString() ?? "");
	}, [milestone.phaseNumber]);

	useEffect(() => {
		setVersionInput(milestone.version ?? "");
	}, [milestone.version]);

	/**
	 * Run one save and keep the indicator honest.
	 *
	 * Returns whether it succeeded so a caller can roll its optimistic value
	 * back. Failures are kept as an inline retry rather than a toast, because
	 * autosave can fail repeatedly and a toast per keystroke would be hostile.
	 */
	async function save(task: () => Promise<unknown>) {
		setSaveState("saving");
		setSaveError(null);

		try {
			await task();
			retryRef.current = null;
			setSaveState("saved");

			return true;
		} catch (error) {
			retryRef.current = task;
			setSaveState("error");
			setSaveError(
				error instanceof Error
					? error.message
					: "Could not save the milestone.",
			);

			return false;
		}
	}

	const saveTitle = useDebouncedCallback((value: string) => {
		const next = value.trim();

		if (next.length === 0 || next === lastSavedTitle.current) return;

		lastSavedTitle.current = next;
		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: { title: next },
			}),
		);
	}, 600);

	const saveBody = useDebouncedCallback((value: unknown[]) => {
		const serialized = JSON.stringify(value);

		if (serialized === lastSavedBody.current) return;

		lastSavedBody.current = serialized;
		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: { description: value },
			}),
		);
	}, 800);

	/**
	 * Keep the shared draft and schedule the autosave.
	 *
	 * The baseline tab is the only editor for the initial scope, and it calls
	 * this. The draft is a ref, so a keystroke does not re-render the rest of
	 * the pane, and closing the tab cannot lose text that has not been sent.
	 */
	function changeScope(value: unknown[]) {
		scopeDraftRef.current = value;
		saveBody.schedule(value);
	}

	function changeStatus(next: MilestoneStatus) {
		// Blocked and cancelled are the two transitions that offer a reason.
		// Blocked requires it, cancelled accepts an empty note.
		if ((next === "blocked" || next === "cancelled") && status !== next) {
			setReasonStatus(next);
			return;
		}

		persistStatus(next);
	}

	function persistStatus(next: MilestoneStatus, statusNote?: string) {
		const previous = status;
		setStatus(next);

		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: {
					status: next,
					...(statusNote ? { statusNote } : {}),
				},
			}),
		).then((ok) => {
			if (!ok) setStatus(previous);
		});
	}

	function changeDates(next: {
		startDate: string | null;
		dueDate: string | null;
	}) {
		// Normalise once here so the local state and the PATCH body are always
		// day strings, even if the field ever hands back a date object.
		const normalized = {
			startDate: normalizeDay(next.startDate),
			dueDate: normalizeDay(next.dueDate),
		};
		const previous = dates;

		setDates(normalized);

		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: normalized,
			}),
		).then((ok) => {
			if (!ok) setDates(previous);
		});
	}

	function changeAssignees(next: string[]) {
		const previous = assigneeIds;
		setAssigneeIds(next);

		void save(() =>
			setAssignees.mutateAsync({ milestoneId: milestone.id, userIds: next }),
		).then((ok) => {
			if (!ok) setAssigneeIds(previous);
		});
	}

	function changeEstimate(minutes: number | null) {
		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: { estimateMinutes: minutes },
			}),
		);
	}

	/** Save the branch after a blur or Enter, reverting an invalid value. */
	function commitBranch(): void {
		const parsed = parseBranchName(branchName);

		if (!parsed.ok) {
			setMetadataError(parsed.message);
			return;
		}

		setMetadataError(null);

		if (parsed.value === milestone.branchName) return;

		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: { branchName: parsed.value },
			}),
		).then((ok) => {
			if (!ok) setBranchName(milestone.branchName ?? "");
		});
	}

	/** Save the phase after a blur or Enter. */
	function commitPhase(): void {
		const parsed = parsePhaseNumber(phaseInput);

		if (!parsed.ok) {
			setMetadataError(parsed.message);
			return;
		}

		setMetadataError(null);

		if (parsed.value === milestone.phaseNumber) return;

		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: { phaseNumber: parsed.value },
			}),
		).then((ok) => {
			if (!ok) setPhaseInput(milestone.phaseNumber?.toString() ?? "");
		});
	}

	/** Save the version after a blur or Enter. */
	function commitVersion(): void {
		const parsed = parseVersion(versionInput);

		if (!parsed.ok) {
			setMetadataError(parsed.message);
			return;
		}

		setMetadataError(null);

		if (parsed.value === milestone.version) return;

		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: { version: parsed.value },
			}),
		).then((ok) => {
			if (!ok) setVersionInput(milestone.version ?? "");
		});
	}

	/** Replace the tag set on the milestone. */
	function changeTags(tagIds: string[]): void {
		void save(() =>
			update.mutateAsync({
				milestoneId: milestone.id,
				patch: { tagIds },
			}),
		);
	}

	/** Lock or unlock the milestone. The cache is patched by the mutation. */
	function toggleLock() {
		setLock.mutate({ milestoneId: milestone.id, locked: !locked });
	}

	/** Tick a scope item while the milestone is locked. */
	async function toggleScopeChecklistItem(
		itemId: string,
		checked: boolean,
	): Promise<void> {
		await toggleChecklist.mutateAsync({
			milestoneId: milestone.id,
			itemId,
			checked,
		});
	}

	async function retryFailedSave() {
		const task = retryRef.current;
		if (!task) return;

		await save(task);
	}

	return {
		title,
		setTitle,
		saveTitle,
		titleFocused,
		lastSavedTitle,
		status,
		changeStatus,
		persistStatus,
		dates,
		changeDates,
		assigneeIds,
		changeAssignees,
		changeEstimate,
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
		locked,
		toggleLock,
		lockPending: setLock.isPending,
		toggleScopeChecklistItem,
		toggleChecklistPending: toggleChecklist.isPending,
		saveState,
		saveError,
		retryFailedSave,
		scopeDraftRef,
		changeScope,
		deleteOpen,
		setDeleteOpen,
		reasonStatus,
		setReasonStatus,
	};
}
