"use client";

/**
 * The focused comment tabs of one milestone.
 *
 * Why a hook: the tab list, the deep link, the stored list and the lazy mount
 * rule are four views of the same state. Keeping them together means the
 * content component only composes the tab strip and the panes.
 *
 * This module is transitional: the comment surface is moving to a thread panel
 * inside the Comments tab, and the focused tabs will be removed with it.
 *
 * Used by: detail/content.tsx.
 */

import { useCallback, useEffect, useState } from "react";

import type { Comment } from "../comments/api";
import {
	commentTabsStorageKey,
	type OpenCommentTab,
	readCommentTabs,
	toOpenCommentTab,
	writeCommentTabs,
} from "../comments/tabs-storage";
import {
	commentTabId,
	commentTabKey,
	isCommentTabKey,
	type MilestoneTabKey,
} from "../tabs";

export function useCommentTabs({
	orgSlug,
	milestoneId,
	selectedTab,
	onTabChange,
}: {
	orgSlug: string;
	milestoneId: string;
	selectedTab: MilestoneTabKey;
	onTabChange: (tab: MilestoneTabKey) => void;
}) {
	// The Comments panel is only mounted after its first visit. Once open it
	// stays mounted, so a draft and the list position survive a tab switch
	// without paying for an editor on every milestone that is only read.
	const [commentsOpened, setCommentsOpened] = useState(
		selectedTab === "comments" || isCommentTabKey(selectedTab),
	);

	// Focused comment tabs, persisted per milestone. The tab bar can grow to as
	// many as the reader opens; the list scrolls horizontally when it does.
	const commentTabsKey = commentTabsStorageKey(orgSlug, milestoneId);
	const [openCommentTabs, setOpenCommentTabs] = useState<OpenCommentTab[]>(() =>
		readCommentTabs(commentTabsKey),
	);

	useEffect(() => {
		writeCommentTabs(commentTabsKey, openCommentTabs);
	}, [commentTabsKey, openCommentTabs]);

	// Remember the first visit so the panel is never torn down afterwards.
	useEffect(() => {
		if (selectedTab === "comments" || isCommentTabKey(selectedTab)) {
			setCommentsOpened(true);
		}
	}, [selectedTab]);

	/*
	 * A comment notification deep links to `comment:<rootId>`. The thread is
	 * fetched by id, so the tab does not have to exist before the fetch. A
	 * placeholder label keeps the strip honest on the first paint, and the
	 * panel replaces it with the author name once the thread resolves. This
	 * mirrors the scope tab behaviour rather than inventing a second pattern.
	 */
	const requestedCommentTabId = commentTabId(selectedTab);
	const requestedCommentTab: OpenCommentTab | null =
		requestedCommentTabId === null ||
		openCommentTabs.some((tab) => tab.id === requestedCommentTabId)
			? null
			: { id: requestedCommentTabId, label: "Thread", title: "" };

	useEffect(() => {
		if (requestedCommentTabId === null) return;

		setOpenCommentTabs((current) =>
			current.some((tab) => tab.id === requestedCommentTabId)
				? current
				: [
						...current,
						{ id: requestedCommentTabId, label: "Thread", title: "" },
					],
		);
	}, [requestedCommentTabId]);

	// The strip and the content render this merged list, so a deep linked thread
	// is selected and mounted before the effect above has stored it.
	const commentTabs =
		requestedCommentTab &&
		!openCommentTabs.some((tab) => tab.id === requestedCommentTab.id)
			? [...openCommentTabs, requestedCommentTab]
			: openCommentTabs;

	/** Open a focused tab for one root comment, or move to it if it exists. */
	function openCommentTab(comment: Comment) {
		const tab = toOpenCommentTab(comment);

		setOpenCommentTabs((current) => {
			const existing = current.some((item) => item.id === tab.id);

			if (existing) {
				// Keep the label fresh if the comment was edited since it opened.
				return current.map((item) =>
					item.id === tab.id
						? { ...item, label: tab.label, title: tab.title }
						: item,
				);
			}

			return [...current, tab];
		});

		onTabChange(commentTabKey(tab.id));
	}

	/**
	 * Open a focused tab when only the root id is known.
	 *
	 * Used by a discussion search hit: the hit carries the thread root, and the
	 * thread tab fills in the author name once it loads.
	 */
	function openCommentTabById(id: string) {
		setOpenCommentTabs((current) =>
			current.some((item) => item.id === id)
				? current
				: [...current, { id, label: "Thread", title: "" }],
		);

		onTabChange(commentTabKey(id));
	}

	/**
	 * Refresh a focused tab from the thread that just loaded.
	 *
	 * A deep link only knows the id, so the placeholder label becomes the author
	 * name as soon as the thread resolves. Returning the same array when nothing
	 * changed keeps a background refetch from writing state.
	 */
	const handleCommentLoaded = useCallback((comment: Comment) => {
		// A deleted thread has no body left, so a generated label would read
		// "Author: Attachment". The placeholder is more honest, and the panel
		// already renders the deleted state.
		if (comment.deletedAt) return;

		const tab = toOpenCommentTab(comment);

		setOpenCommentTabs((current) => {
			const existing = current.find((item) => item.id === tab.id);

			if (!existing) return [...current, tab];
			if (existing.label === tab.label && existing.title === tab.title) {
				return current;
			}

			return current.map((item) => (item.id === tab.id ? tab : item));
		});
	}, []);

	/** Close a focused comment tab and fall back to the full discussion. */
	function closeCommentTab(id: string) {
		setOpenCommentTabs((current) => current.filter((tab) => tab.id !== id));

		if (selectedTab === commentTabKey(id)) {
			onTabChange("comments");
		}
	}

	return {
		commentsOpened,
		commentTabs,
		openCommentTab,
		openCommentTabById,
		closeCommentTab,
		handleCommentLoaded,
	};
}
