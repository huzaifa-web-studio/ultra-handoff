"use client";

/**
 * The reader opened scope tabs of one milestone.
 *
 * Why its own hook: the tab strip, the deep link and the stored list are three
 * views of the same state. Keeping the derivation in one place means a URL that
 * names a tab this device never opened still paints the right pane, and a tab
 * whose section vanished still falls back to the Scope index.
 *
 * Used by: detail/content.tsx.
 */

import { useEffect, useRef, useState } from "react";

import type { MilestoneScopeEntrySummary } from "../api";
import {
	baselineScopeTab,
	type OpenScopeTab,
	pruneScopeTabs,
	readScopeTabs,
	scopeTabsEqual,
	scopeTabsStorageKey,
	toOpenScopeTab,
	writeScopeTabs,
} from "../scope/tabs-storage";
import {
	BASELINE_SCOPE_TAB_ID,
	isScopeTabKey,
	type MilestoneTabKey,
	scopeTabId,
	scopeTabKey,
} from "../tabs";

export function useDetailTabs({
	orgSlug,
	milestoneId,
	scopeEntries,
	selectedTab,
	onTabChange,
}: {
	orgSlug: string;
	milestoneId: string;
	scopeEntries: MilestoneScopeEntrySummary[];
	selectedTab: MilestoneTabKey;
	onTabChange: (tab: MilestoneTabKey) => void;
}) {
	// Focused scope tabs are persisted per milestone, identified by section id,
	// and closed from the tab strip.
	const scopeTabsKey = scopeTabsStorageKey(orgSlug, milestoneId);
	const [openScopeTabs, setOpenScopeTabs] = useState<OpenScopeTab[]>(() =>
		readScopeTabs(scopeTabsKey),
	);

	// Trigger elements, so the selected tab can be revealed in the horizontal
	// tab strip when many tabs are open.
	const tabRefs = useRef(new Map<string, HTMLDivElement>());
	// A closed tab can still be named by the URL for one render while the
	// navigation lands, and the deep link effect would otherwise reopen it.
	const closedScopeTabIds = useRef(new Set<string>());

	useEffect(() => {
		writeScopeTabs(scopeTabsKey, openScopeTabs);
	}, [scopeTabsKey, openScopeTabs]);

	/*
	 * Drop a stored tab whose section no longer exists and refresh the label
	 * and kind of the rest. The equality guard keeps a refetch from writing
	 * state on every render.
	 */
	useEffect(() => {
		setOpenScopeTabs((current) => {
			const next = pruneScopeTabs(current, scopeEntries);

			return scopeTabsEqual(current, next) ? current : next;
		});
	}, [scopeEntries]);

	/*
	 * A URL can name a scope this device has never opened, such as a link from
	 * another machine. The tab is derived below so the first paint is correct,
	 * and this effect adds it to the stored list once.
	 */
	const requestedScopeTabId = scopeTabId(selectedTab);
	const requestedScopeTab: OpenScopeTab | null = (() => {
		if (requestedScopeTabId === null) return null;
		if (requestedScopeTabId === BASELINE_SCOPE_TAB_ID) {
			return baselineScopeTab();
		}

		const entry = scopeEntries.find((item) => item.id === requestedScopeTabId);

		return entry ? toOpenScopeTab(entry) : null;
	})();
	const requestedScopeTabLabel = requestedScopeTab?.label ?? null;
	const requestedScopeTabKind = requestedScopeTab?.kind ?? null;

	useEffect(() => {
		if (
			requestedScopeTabId === null ||
			requestedScopeTabLabel === null ||
			requestedScopeTabKind === null
		) {
			return;
		}

		// A tab the reader just closed stays closed, even though the URL may
		// still name it until the navigation lands.
		if (closedScopeTabIds.current.has(requestedScopeTabId)) return;

		const tab: OpenScopeTab = {
			id: requestedScopeTabId,
			label: requestedScopeTabLabel,
			kind: requestedScopeTabKind,
		};

		setOpenScopeTabs((current) =>
			current.some((item) => item.id === tab.id) ? current : [...current, tab],
		);
	}, [requestedScopeTabId, requestedScopeTabLabel, requestedScopeTabKind]);

	// Everything the strip and the tab content render. A deep linked tab joins
	// the list before the effect above has stored it, so the first paint is not
	// an empty pane.
	const scopeTabs =
		requestedScopeTab &&
		!openScopeTabs.some((tab) => tab.id === requestedScopeTab.id)
			? [...openScopeTabs, requestedScopeTab]
			: openScopeTabs;

	/** Open a focused tab for one scope section, or focus the open one. */
	function openScopeTab(tab: OpenScopeTab) {
		// A deliberate open overrides an earlier close.
		closedScopeTabIds.current.delete(tab.id);

		setOpenScopeTabs((current) =>
			current.some((item) => item.id === tab.id)
				? current.map((item) => (item.id === tab.id ? tab : item))
				: [...current, tab],
		);

		onTabChange(scopeTabKey(tab.id));
	}

	function openBaselineScopeTab() {
		openScopeTab(baselineScopeTab());
	}

	function openEntryScopeTab(entry: MilestoneScopeEntrySummary) {
		openScopeTab(toOpenScopeTab(entry));
	}

	/** Close a focused scope tab and fall back to the Scope index. */
	function closeScopeTab(id: string) {
		closedScopeTabIds.current.add(id);
		setOpenScopeTabs((current) => current.filter((tab) => tab.id !== id));

		if (selectedTab === scopeTabKey(id)) {
			onTabChange("scope");
		}
	}

	// A stored tab can disappear if local storage was cleared, and a URL can
	// name a tab this device never opened. Both resolve to a real parent tab
	// instead of an empty pane, and a deep linked scope stays selected while
	// the effect above stores it.
	return {
		scopeTabs,
		requestedScopeTab,
		tabRefs,
		openDeepLinkedScope:
			isScopeTabKey(selectedTab) && requestedScopeTab !== null,
		openBaselineScopeTab,
		openEntryScopeTab,
		closeScopeTab,
	};
}
