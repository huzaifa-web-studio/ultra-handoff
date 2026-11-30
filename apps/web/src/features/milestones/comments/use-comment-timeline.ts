"use client";

/**
 * Timeline state for one milestone discussion.
 *
 * Why its own hook: the tab needs the paged list, the search, the realtime
 * arrivals, the read cursor and four scroll rules, and none of that is layout.
 * Keeping it here means the tab component only composes the header, the list,
 * the composer and the thread panel.
 *
 * Scroll rules, all in one place:
 *   - the first open lands on the newest comment
 *   - a posted root or an arrival at the tail follows the bottom
 *   - loading an older page keeps the viewport on the same row
 *   - an arrival while the reader is scrolled up raises a pill instead of
 *     moving the view
 *
 * Used by: comments/comment-tab.tsx.
 */

import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import { useMarkCommentsRead } from "#/features/notifications/hooks";
import { useRealtimeEvent } from "#/features/realtime/provider";
import { useAtBottom } from "#/hooks/use-at-bottom";
import {
	clearTyping,
	milestoneChannel,
	setTyping,
	useTypingUser,
} from "#/lib/realtime/typing-store";
import { useCommentSearch, useMilestoneComments } from "./hooks";
import { readCommentPayload } from "./realtime";

export function useCommentTimeline({
	orgSlug,
	projectId,
	milestoneId,
	viewerId,
	active,
	activeThreadId,
}: {
	orgSlug: string;
	projectId: string;
	milestoneId: string;
	viewerId: string;
	/** True while the Comments tab is selected. */
	active: boolean;
	/** The root whose panel is open, so the covered timeline does not mark read. */
	activeThreadId: string | null;
}) {
	const query = useMilestoneComments(orgSlug, projectId, milestoneId, {
		enabled: active,
	});

	const [searchOpen, setSearchOpen] = useState(false);
	const [search, setSearch] = useState("");
	const searchResults = useCommentSearch(
		orgSlug,
		projectId,
		milestoneId,
		search,
	);

	const scrollRef = useRef<HTMLDivElement>(null);
	const scrolledOnceRef = useRef(false);
	const pendingPrependRef = useRef<{ height: number; top: number } | null>(
		null,
	);

	const [announcement, setAnnouncement] = useState("");
	// Bumped after a root post so the effect below scrolls once the row is in.
	const [scrollToken, setScrollToken] = useState(0);

	// New rows that arrived while the reader was scrolled up. Comments and
	// activity are counted apart, because the pill must not call an activity
	// row a comment.
	const [remoteComments, setRemoteComments] = useState(0);
	const [remoteEvents, setRemoteEvents] = useState(0);
	const { atBottomRef, measure } = useAtBottom(scrollRef);

	/**
	 * React to a row that arrived over the stream.
	 *
	 * Only roots are handled here. A reply lands inside its thread panel, and
	 * the panel already follows its own tail, so moving the whole page would be
	 * wrong. The author's own comment is skipped because `handlePosted` already
	 * scrolled for it. An activity row is not a message and has no composer, so
	 * its echo is the only chance to follow it, even when the viewer is the
	 * author.
	 */
	useRealtimeEvent((event) => {
		if (event.type !== "comment.created") return;

		const payload = readCommentPayload(event);

		if (!payload || payload.milestoneId !== milestoneId) return;
		if (payload.comment.parentId) return;

		const isEvent = payload.comment.kind === "event";

		if (!isEvent && payload.comment.author?.id === viewerId) return;

		if (atBottomRef.current) {
			setScrollToken((current) => current + 1);
			return;
		}

		if (isEvent) {
			setRemoteEvents((current) => current + 1);
			setAnnouncement("New milestone activity.");
			return;
		}

		setRemoteComments((current) => current + 1);
		setAnnouncement(
			`New comment from ${payload.comment.author?.name ?? "someone"}.`,
		);
	});

	/*
	 * Typing frames share the project socket. They are ephemeral and never
	 * stored; the store expires an entry after four seconds, so a lost stop
	 * frame cannot leave a permanent indicator.
	 */
	useRealtimeEvent((event) => {
		if (event.type !== "typing.started" && event.type !== "typing.stopped") {
			return;
		}

		const data = event.data;

		if (!data || typeof data !== "object" || Array.isArray(data)) return;

		const record = data as Record<string, unknown>;

		if (record.milestoneId !== milestoneId) return;
		if (typeof record.userId !== "string") return;
		if (record.userId === viewerId) return;

		const channel = milestoneChannel(projectId, milestoneId);

		if (event.type === "typing.started") {
			setTyping(channel, record.userId);
		} else {
			clearTyping(channel, record.userId);
		}
	});

	// The API returns pages newest first; the pane reads oldest first.
	const threads = [...(query.data?.pages ?? [])]
		.reverse()
		.flatMap((page) => page.threads);

	// Resolve a typing person's name from a row already on screen. A person who
	// has never commented falls back to "Someone".
	const typingUserId = useTypingUser(milestoneChannel(projectId, milestoneId));
	const typingName = typingUserId
		? ([
				...threads.flatMap((thread) => [thread.comment, ...thread.replies]),
			].find((comment) => comment.author?.id === typingUserId)?.author?.name ??
			"Someone")
		: null;

	/*
	 * Read marking.
	 *
	 * Only the newest page is marked on open, and only its roots. Replies stay
	 * unread until their panel is opened, which is what makes the chip dot and
	 * the "N new" count meaningful. A tab that is hidden never marks anything,
	 * so an open background tab cannot silently consume a notification.
	 */
	const markRead = useMarkCommentsRead(orgSlug, projectId, milestoneId);
	const markedRef = useRef(new Set<string>());

	const markSeen = useCallback(
		(commentIds: string[]) => {
			if (!active) return;
			if (document.visibilityState !== "visible") return;

			const fresh = commentIds.filter((id) => !markedRef.current.has(id));

			if (fresh.length === 0) return;

			for (const id of fresh) markedRef.current.add(id);
			markRead.mutate(fresh, {
				// Roll the ids back on failure so the next render can retry
				// instead of leaving the message unread for the whole session.
				onError: () => {
					for (const id of fresh) markedRef.current.delete(id);
				},
			});
		},
		[active, markRead],
	);

	const initialMarkRef = useRef(false);

	useEffect(() => {
		const firstPage = query.data?.pages[0];

		if (!active || !firstPage) return;

		const roots = firstPage.threads.map((thread) => thread.comment.id);

		// The first load is where the tab auto-scrolls to the newest comment, so
		// the newest page is genuinely seen. Later, a new root is only read if
		// the reader is already at the bottom. While the panel covers the
		// timeline the reader cannot see it, so nothing is marked from here.
		if (!initialMarkRef.current) {
			initialMarkRef.current = true;
			markSeen(roots);
			return;
		}

		if (atBottomRef.current && !activeThreadId) markSeen(roots);
	}, [active, query.data, markSeen, atBottomRef, activeThreadId]);

	// First open shows the newest comment, which is where a returning reader
	// expects to land.
	useEffect(() => {
		if (!active || scrolledOnceRef.current || !query.data) return;

		const element = scrollRef.current;

		if (!element) return;

		element.scrollTop = element.scrollHeight;
		scrolledOnceRef.current = true;
	}, [active, query.data]);

	// A new comment or activity row arrives at the bottom, so a smooth scroll
	// follows it.
	useEffect(() => {
		if (scrollToken === 0) return;

		const element = scrollRef.current;

		if (element) {
			element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
		}
	}, [scrollToken]);

	// Prepending older comments must not move what the reader is looking at.
	// Page count is the signal that new rows exist, and it is a cheaper
	// dependency than the whole page object.
	const pageCount = query.data?.pages.length ?? 0;

	useLayoutEffect(() => {
		if (query.isFetchingNextPage || pageCount === 0) return;

		const element = scrollRef.current;
		const pending = pendingPrependRef.current;

		if (!element || !pending) return;

		const delta = element.scrollHeight - pending.height;

		pendingPrependRef.current = null;

		if (delta > 0) {
			element.scrollTop = pending.top + delta;
		}
	}, [pageCount, query.isFetchingNextPage]);

	function loadEarlier() {
		const element = scrollRef.current;

		if (element) {
			pendingPrependRef.current = {
				height: element.scrollHeight,
				top: element.scrollTop,
			};
		}

		void query.fetchNextPage();
	}

	/** Clear the "new items" pill as soon as the reader reaches the end. */
	function handleScroll() {
		if (measure()) {
			setRemoteComments(0);
			setRemoteEvents(0);
		}
	}

	/** Jump to the latest row from the pill. */
	function scrollToLatest() {
		setRemoteComments(0);
		setRemoteEvents(0);
		setScrollToken((current) => current + 1);
	}

	/** A root post lands at the bottom, so it follows the tail. */
	function handlePosted() {
		setAnnouncement("Comment posted.");
		setScrollToken((current) => current + 1);
	}

	// The pill never calls an activity row a comment, so the label follows what
	// actually arrived while the reader was away from the tail.
	const remoteTotal = remoteComments + remoteEvents;
	const remoteLabel =
		remoteComments === 0
			? remoteTotal === 1
				? "1 new activity"
				: `${remoteTotal} new activities`
			: remoteEvents === 0
				? remoteTotal === 1
					? "1 new comment"
					: `${remoteTotal} new comments`
				: `${remoteTotal} new items`;

	return {
		query,
		searchOpen,
		setSearchOpen,
		search,
		setSearch,
		searchResults,
		scrollRef,
		threads,
		typingName,
		announcement,
		setAnnouncement,
		remoteTotal,
		remoteLabel,
		handleScroll,
		scrollToLatest,
		loadEarlier,
		handlePosted,
	};
}
