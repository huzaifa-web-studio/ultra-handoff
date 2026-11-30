"use client";

/**
 * Realtime wiring for one open milestone.
 *
 * Why one hook: comments, change requests and scope sections each keep their
 * own cache current, and the rich text body needs a reload banner because it is
 * the only field the milestone broadcast does not carry. Grouping them here
 * means the content component stays about state and layout.
 *
 * Used by: detail/content.tsx.
 */

import { useEffect, useRef, useState } from "react";

import { useRealtimeEvent } from "#/features/realtime/provider";
import type { MilestoneDetail } from "../api";
import { useRealtimeChangeRequests } from "../changes/realtime";
import { useRealtimeComments } from "../comments/realtime";
import { readMilestonePayload, useRealtimeScopeEntries } from "../realtime";

export function useDetailRealtime({
	orgSlug,
	projectId,
	milestone,
	viewerId,
	archived,
	onRefetch,
	onReload,
}: {
	orgSlug: string;
	projectId: string;
	milestone: MilestoneDetail;
	viewerId: string;
	archived: boolean;
	/** Refetch in place, without remounting the editors. */
	onRefetch: () => void;
	/** Remount the pane, dropping the editor draft and history. */
	onReload: () => void;
}) {
	const [externalUpdate, setExternalUpdate] = useState(false);

	/*
	 * One subscription covers every comment surface of this milestone: the main
	 * list, the focused thread panel and any thread cache that is still open.
	 * It patches the caches even while another tab is selected, so opening
	 * Comments after a remote post shows the current discussion.
	 */
	useRealtimeComments({
		orgSlug,
		projectId,
		milestoneId: milestone.id,
		viewerId,
		archived,
	});

	// One subscription for the Changes tab, so the open badge follows a
	// request raised or decided in another tab.
	useRealtimeChangeRequests({
		orgSlug,
		projectId,
		milestoneId: milestone.id,
	});

	// Scope sections are fetched lazily and by other people too, so this keeps
	// an open round current without refetching the whole milestone.
	useRealtimeScopeEntries({
		orgSlug,
		projectId,
		milestoneId: milestone.id,
		viewerId,
	});

	// The body the panel has already shown, so a refetch that brings somebody
	// else's text can raise the reload banner.
	const lastSeenDescription = useRef(JSON.stringify(milestone.description));

	/*
	 * Only the rich text body is missing from the broadcast. Every other field
	 * is patched into the detail cache, so a remote change to one of those needs
	 * no reload prompt. This listener therefore watches the `changed` list, not
	 * `updatedAt`, which moves for any write.
	 */
	useRealtimeEvent((event) => {
		const payload = readMilestonePayload(event);

		if (!payload || payload.kind !== "updated") return;
		if (payload.milestone.id !== milestone.id) return;
		if (payload.milestone.updatedBy === viewerId) return;

		// A status change can open a new round and close the previous period.
		// Refetching in place updates the phase card and the scope sections
		// without remounting the editors.
		if (payload.changed.includes("status")) {
			onRefetch();
			return;
		}

		// A locked scope is rendered from a static copy of the body. A remote
		// tick changes that copy, so the pane reloads instead of showing a
		// checkbox that no longer matches the server.
		if (payload.changed.includes("checklist")) {
			onReload();
			return;
		}

		if (!payload.changed.includes("description")) return;

		setExternalUpdate(true);
	});

	// A refetch can deliver a body edited while the socket was down. Our own
	// save also changes the prop, so the author check keeps it quiet.
	useEffect(() => {
		const serialized = JSON.stringify(milestone.description);

		if (serialized === lastSeenDescription.current) return;

		lastSeenDescription.current = serialized;

		if (milestone.updatedBy && milestone.updatedBy !== viewerId) {
			setExternalUpdate(true);
		}
	}, [milestone.description, milestone.updatedBy, viewerId]);

	return { externalUpdate };
}
