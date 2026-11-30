"use client";

/**
 * Remember and restore the milestone the reader was looking at.
 *
 * Why a hook: the route owns the URL, and the memory is a side effect of that
 * URL. This keeps the route thin and the restore rule in one place.
 *
 * Rules:
 *   - an open milestone and its current tab are written on every change
 *   - on a desktop entry with no milestone in the URL, the remembered milestone
 *     is restored once
 *   - the restore never runs on a narrow screen, where it would auto-open a
 *     full screen sheet the reader did not ask for
 *   - an explicit close clears the reopen marker, so closing the detail is not
 *     undone on the next visit
 *
 * Used by: the milestones route.
 */

import { useEffect, useRef } from "react";

import { readMilestoneMemory, rememberOpenMilestone } from "./selection-memory";
import type { MilestoneTabKey } from "./tabs";

export function useMilestoneSelectionMemory({
	orgSlug,
	projectSlug,
	selectedId,
	selectedTab,
	isDesktop,
	onRestore,
}: {
	orgSlug: string;
	projectSlug: string;
	selectedId: string | null;
	selectedTab: MilestoneTabKey;
	isDesktop: boolean;
	onRestore: (selection: { milestoneId: string; tab: MilestoneTabKey }) => void;
}) {
	// Remember the open milestone and its current tab. A null selection is not
	// written: closing is handled by the route, which also clears the marker.
	useEffect(() => {
		if (!selectedId) return;

		rememberOpenMilestone(orgSlug, projectSlug, selectedId, selectedTab);
	}, [orgSlug, projectSlug, selectedId, selectedTab]);

	// Restore once, on a desktop entry that carries no selection. The decision
	// is marked even on a narrow screen, so rotating to landscape later does not
	// pop a sheet the reader never asked for.
	const restoredRef = useRef(false);

	useEffect(() => {
		if (restoredRef.current) return;

		restoredRef.current = true;

		if (!isDesktop) return;
		if (selectedId) return;

		const memory = readMilestoneMemory(orgSlug, projectSlug);

		if (!memory.lastMilestoneId) return;

		onRestore({
			milestoneId: memory.lastMilestoneId,
			tab: memory.tabs[memory.lastMilestoneId] ?? "overview",
		});
	}, [isDesktop, onRestore, orgSlug, projectSlug, selectedId]);
}
