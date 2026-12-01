"use client";

/**
 * One status change flow for the list and the board.
 *
 * Why a hook: a status change is not always a single request. Blocked needs a
 * reason and Cancelled accepts an optional one, so both views have to open the
 * same dialog and only write once the reason is known. Keeping that flow here
 * means the list row and a board drag cannot disagree about the rule.
 *
 * Used by: `milestone-page.tsx`.
 */

import { useState } from "react";
import { toast } from "sonner";

import { useSetMilestoneStatus, useUpdateMilestone } from "./hooks";
import type { MilestoneStatus } from "./schema";

/** The milestone waiting for a reason, and the status it is moving to. */
export type MilestoneReasonTarget = {
	id: string;
	title: string;
	status: "blocked" | "cancelled";
};

export function useMilestoneStatusChange(orgSlug: string, projectId: string) {
	const statusMutation = useSetMilestoneStatus(orgSlug, projectId);
	const update = useUpdateMilestone(orgSlug, projectId);
	const [reasonTarget, setReasonTarget] =
		useState<MilestoneReasonTarget | null>(null);

	/**
	 * Ask for a status change.
	 *
	 * A terminal exception opens the reason dialog and writes nothing yet, so a
	 * cancelled dialog leaves the milestone exactly where it was. Every other
	 * status saves immediately and optimistically.
	 */
	function requestChange(
		milestoneId: string,
		title: string,
		status: MilestoneStatus,
	) {
		if (status === "blocked" || status === "cancelled") {
			setReasonTarget({ id: milestoneId, title, status });
			return;
		}

		statusMutation.mutate({ milestoneId, status });
	}

	/** Save the status the dialog is collecting a reason for. */
	function confirmReason(reason: string) {
		if (!reasonTarget) return;

		const { id, status } = reasonTarget;

		update.mutate(
			{
				milestoneId: id,
				patch: {
					status,
					...(reason.length > 0 ? { statusNote: reason } : {}),
				},
			},
			{
				onError: (error) => {
					toast.error(
						error instanceof Error
							? error.message
							: `Could not mark the milestone ${status}.`,
					);
				},
			},
		);

		setReasonTarget(null);
	}

	return {
		requestChange,
		reasonTarget,
		setReasonTarget,
		confirmReason,
		/** True while this milestone has a status write in flight. */
		isPendingFor: (milestoneId: string) =>
			(statusMutation.isPending &&
				statusMutation.variables?.milestoneId === milestoneId) ||
			(update.isPending && update.variables?.milestoneId === milestoneId),
	};
}
