"use client";

/**
 * The comment thread panel beside the discussion.
 *
 * Why a panel instead of a focused tab: replying keeps the timeline on screen,
 * so the context that made the reply worth writing never disappears. It is the
 * same shape the Messages surface already uses.
 *
 * The panel reads the thread by id, so a notification deep link or a search hit
 * for a root that is not on the loaded page still opens correctly. It has its
 * own composer, its own draft, and its own read cursor: opening the panel marks
 * the root and the newest reply read, which is what clears the unread dot on the
 * chip.
 *
 * Used by: comment-tab.tsx.
 */

import { Button } from "@org/ui/components/button";
import { ScrollArea } from "@org/ui/components/scroll-area";
import { ArrowDownIcon, RefreshCwIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useMarkCommentsRead } from "#/features/notifications/hooks";
import { useAtBottom } from "#/hooks/use-at-bottom";
import { useClockTick } from "#/hooks/use-clock-tick";
import { ApiRequestError } from "#/lib/api";
import { formatDayHeading } from "#/lib/date";
import type { Comment } from "./api";
import { CommentComposer } from "./comment-composer";
import { CommentDayDivider } from "./comment-day-divider";
import { CommentDeleteDialog } from "./comment-delete-dialog";
import { CommentSkeleton } from "./comment-skeleton";
import { CommentThread } from "./comment-thread";
import { useCommentThread } from "./hooks";

export function CommentThreadPanel({
	orgSlug,
	organizationId,
	projectId,
	milestoneId,
	viewerId,
	rootId,
	canComment,
	archived,
	active,
	jumpMessageId,
	autoFocus,
	focusToken,
	onClose,
}: {
	orgSlug: string;
	organizationId: string;
	projectId: string;
	milestoneId: string;
	viewerId: string;
	/** The root comment this panel is showing. */
	rootId: string;
	canComment: boolean;
	archived: boolean;
	/** True while the Comments tab is selected. */
	active: boolean;
	/** A search hit inside this thread to scroll to. */
	jumpMessageId?: string | null;
	/** Focus the composer on mount, used when opening via Reply. */
	autoFocus: boolean;
	/** Bumped by Reply, so an already open panel focuses its composer. */
	focusToken: number;
	onClose: () => void;
}) {
	const query = useCommentThread(orgSlug, projectId, milestoneId, rootId);
	const markRead = useMarkCommentsRead(orgSlug, projectId, milestoneId);

	const asideRef = useRef<HTMLElement>(null);
	const scrollRef = useRef<HTMLDivElement>(null);
	const itemRefs = useRef(new Map<string, HTMLElement>());
	const markedRef = useRef(new Set<string>());
	const lastReplyCount = useRef(0);
	const scrolledOnceRef = useRef(false);
	const { measure } = useAtBottom(scrollRef);
	const [atBottom, setAtBottom] = useState(true);

	const [pendingDelete, setPendingDelete] = useState<Comment | null>(null);
	const [highlightId, setHighlightId] = useState<string | null>(
		jumpMessageId ?? null,
	);
	const [jumpedAway, setJumpedAway] = useState(Boolean(jumpMessageId));
	const [announcement, setAnnouncement] = useState("");

	// A focused thread can span days, so its day headings and relative labels
	// need the same slow refresh as the main list.
	useClockTick(active);

	/*
	 * A 404 means the root no longer exists. That is an answer, not a transient
	 * failure, so the panel closes and lets the parent clear the URL instead of
	 * leaving a dead thread with a retry button.
	 */
	useEffect(() => {
		if (query.error instanceof ApiRequestError && query.error.status === 404) {
			onClose();
		}
	}, [query.error, onClose]);

	/*
	 * The panel takes focus so Escape and Tab work inside it, even when the
	 * thread is read only and no composer is rendered. The check is deferred to
	 * the next frame because a composer that autofocuses has already moved the
	 * caret into its editor by then; in that case the panel must not steal it
	 * back.
	 */
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const panel = asideRef.current;

			if (!panel) return;
			if (panel.contains(document.activeElement)) return;

			panel.focus();
		});

		return () => cancelAnimationFrame(frame);
	}, []);

	const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
		const element = scrollRef.current;

		if (element) {
			element.scrollTo({ top: element.scrollHeight, behavior });
		}
	}, []);

	// First paint lands on the newest reply, which is where a reader who just
	// opened the thread expects to be.
	useEffect(() => {
		if (!query.data || scrolledOnceRef.current) return;

		scrolledOnceRef.current = true;
		requestAnimationFrame(() => scrollToBottom());
	}, [query.data, scrollToBottom]);

	const replies = query.data?.thread.replies ?? [];

	// A reply that arrives while the reader is at the tail should follow it. A
	// reader who scrolled up keeps their place.
	useEffect(() => {
		const count = replies.length;

		if (count > lastReplyCount.current && atBottom) {
			scrollToBottom("smooth");
		}

		lastReplyCount.current = count;
	}, [replies.length, atBottom, scrollToBottom]);

	/*
	 * A search hit can point at the root or at one reply. The refs are
	 * registered by the render below, so the scroll runs after the data lands.
	 * The ref guard keeps a background refetch from yanking the reader back to
	 * the hit after they moved on.
	 */
	const dataUpdatedAt = query.dataUpdatedAt;
	const lastJumpRef = useRef<string | null>(null);

	useEffect(() => {
		if (!jumpMessageId || dataUpdatedAt === 0) return;
		if (lastJumpRef.current === jumpMessageId) return;

		lastJumpRef.current = jumpMessageId;
		setHighlightId(jumpMessageId);
		setJumpedAway(true);

		requestAnimationFrame(() => {
			itemRefs.current
				.get(jumpMessageId)
				?.scrollIntoView({ block: "center", behavior: "smooth" });
		});
	}, [jumpMessageId, dataUpdatedAt]);

	// A normal open (Reply, chip) clears any search highlight left behind.
	useEffect(() => {
		if (jumpMessageId) return;

		lastJumpRef.current = null;
		setHighlightId(null);
		setJumpedAway(false);
	}, [jumpMessageId]);

	/*
	 * Opening the panel is reading the thread. The cursor covers the root and
	 * its replies, so the unread dot on the chip clears. A hidden browser tab
	 * never marks anything, so a background panel cannot consume a notification.
	 * The visibility listener is what marks the thread once the reader actually
	 * comes back to the tab.
	 */
	useEffect(() => {
		if (!active || !query.data) return;

		const { thread } = query.data;
		const lastReply = thread.replies[thread.replies.length - 1];
		const ids = [thread.comment.id, ...(lastReply ? [lastReply.id] : [])];

		function attempt() {
			if (document.visibilityState !== "visible") return;

			const fresh = ids.filter((id) => !markedRef.current.has(id));

			if (fresh.length === 0) return;

			for (const id of fresh) markedRef.current.add(id);
			markRead.mutate(fresh, {
				// A failed request must not leave these ids marked for the rest
				// of the session. Removing them lets a later render retry.
				onError: () => {
					for (const id of fresh) markedRef.current.delete(id);
				},
			});
		}

		attempt();
		document.addEventListener("visibilitychange", attempt);

		return () => document.removeEventListener("visibilitychange", attempt);
	}, [active, query.data, markRead]);

	const registerItem = useCallback(
		(id: string, element: HTMLElement | null) => {
			if (element) {
				itemRefs.current.set(id, element);
			} else {
				itemRefs.current.delete(id);
			}
		},
		[],
	);

	function handleLatest() {
		setHighlightId(null);
		setJumpedAway(false);
		scrollToBottom("smooth");
	}

	/** Keep a newly posted reply in view. */
	function handlePosted() {
		setAnnouncement("Reply posted.");
		requestAnimationFrame(() => scrollToBottom("smooth"));
	}

	/** Escape closes the panel, unless a popup already consumed the key. */
	function handleKeyDown(event: React.KeyboardEvent<HTMLElement>) {
		if (event.key !== "Escape" || event.defaultPrevented) return;

		event.stopPropagation();
		onClose();
	}

	const root = query.data?.thread.comment ?? null;
	const authorName = root?.author?.name ?? "Former member";
	const deleted = root?.deletedAt != null;
	const canWrite = canComment && !archived;
	const rootHeading = root ? formatDayHeading(root.createdAt) : null;

	return (
		<aside
			ref={asideRef}
			tabIndex={-1}
			aria-label="Comment thread"
			onKeyDown={handleKeyDown}
			className="flex h-full w-full flex-col bg-app-panel outline-none"
		>
			<header className="flex h-14 shrink-0 items-center gap-2 border-b border-app-border px-4">
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-semibold text-app-text">Thread</p>
					<p className="truncate text-xs text-app-text-muted">
						{query.isPending ? "Loading..." : authorName}
					</p>
				</div>

				{jumpedAway && (
					<Button variant="outline" size="sm" onPress={handleLatest}>
						<ArrowDownIcon aria-hidden />
						Latest
					</Button>
				)}

				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="Close thread"
					onPress={onClose}
				>
					<XIcon aria-hidden />
				</Button>
			</header>

			{/* A live region, so a posted reply is heard without moving focus. */}
			<p aria-live="polite" className="sr-only">
				{announcement}
			</p>

			{query.isPending ? (
				<div className="flex flex-1 flex-col p-4">
					<output className="sr-only">Loading discussion</output>
					<div aria-hidden className="flex flex-col gap-5">
						<CommentSkeleton />
						<CommentSkeleton />
					</div>
				</div>
			) : query.isError || !query.data || !root ? (
				<div className="flex flex-1 flex-col justify-center gap-3 p-6">
					<p role="alert" className="text-sm text-danger">
						{query.error instanceof Error
							? query.error.message
							: "Could not load the discussion."}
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
						<Button variant="ghost" size="sm" onPress={onClose}>
							<XIcon aria-hidden />
							Close thread
						</Button>
					</div>
				</div>
			) : (
				<>
					<ScrollArea
						ref={scrollRef}
						className="min-h-0 flex-1"
						onScroll={() => {
							setAtBottom(measure());
						}}
					>
						<div className="p-4">
							<div className="flex flex-col gap-2">
								{rootHeading ? (
									<CommentDayDivider heading={rootHeading} />
								) : null}

								<CommentThread
									orgSlug={orgSlug}
									organizationId={organizationId}
									projectId={projectId}
									milestoneId={milestoneId}
									viewerId={viewerId}
									thread={query.data.thread}
									canComment={canWrite}
									onReply={() => undefined}
									onRequestDelete={setPendingDelete}
									onItemRef={registerItem}
									highlightId={highlightId}
								/>
							</div>
						</div>
					</ScrollArea>

					<div className="shrink-0 border-t border-app-border p-3">
						{deleted ? (
							<p className="text-xs text-app-text-muted">
								This discussion was deleted. The replies remain for context.
							</p>
						) : archived ? (
							<p className="text-xs text-app-text-muted">
								This project is archived, so the discussion is read only.
							</p>
						) : canWrite ? (
							<CommentComposer
								orgSlug={orgSlug}
								organizationId={organizationId}
								projectId={projectId}
								milestoneId={milestoneId}
								parentId={rootId}
								replyingToName={authorName}
								draftId={`${milestoneId}:thread:${rootId}`}
								autoFocus={autoFocus}
								focusToken={focusToken}
								onPosted={handlePosted}
								// Escape inside the editor closes the whole panel. The
								// editor handles it in the capture phase, so Slate and
								// the mention picker keep their own Escape behaviour.
								onEscape={onClose}
							/>
						) : (
							<p className="text-xs text-app-text-muted">
								You can read this discussion but not take part in it.
							</p>
						)}
					</div>
				</>
			)}

			<CommentDeleteDialog
				orgSlug={orgSlug}
				projectId={projectId}
				milestoneId={milestoneId}
				comment={pendingDelete}
				isOpen={pendingDelete !== null}
				onOpenChange={(open) => {
					if (!open) setPendingDelete(null);
				}}
				onDeleted={() => {
					setPendingDelete(null);
					setAnnouncement("Comment deleted.");
				}}
			/>
		</aside>
	);
}
