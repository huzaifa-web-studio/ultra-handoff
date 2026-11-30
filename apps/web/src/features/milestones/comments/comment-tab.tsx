"use client";

/**
 * The Comments tab inside the milestone detail pane.
 *
 * Why this component owns the whole discussion layout: the composer is pinned
 * to the bottom edge and the timeline scrolls above it, so the pane and the
 * composer have to agree on one flex column. A thread opens as a panel beside
 * the timeline, exactly like Messages, instead of expanding inline.
 *
 * Behaviour worth knowing:
 *   - the list query only runs once the tab has been opened, so a milestone
 *     that is never discussed costs nothing
 *   - the first open scrolls to the newest comment, later opens keep the
 *     position the reader left
 *   - loading earlier comments preserves the current scroll position instead
 *     of jumping to the top of the new page
 *   - a post scrolls to the bottom and is announced to a screen reader
 *   - a new comment or activity row follows the tail while the reader is at the
 *     bottom, and raises a pill instead of stealing the view when they are not
 *   - a thread panel is a sibling of the timeline when the pane is wide, and
 *     covers it when the pane is narrow. The covered timeline is inert, so the
 *     keyboard cannot reach content the reader cannot see.
 *
 * Used by: detail/fixed-tabs.tsx.
 */

import { Button } from "@org/ui/components/button";
import { Input } from "@org/ui/components/input";
import { ScrollArea } from "@org/ui/components/scroll-area";
import { cn } from "cn";
import { ArrowDownIcon, RefreshCwIcon, SearchIcon, XIcon } from "lucide-react";
import {
	Fragment,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { MentionProvider } from "#/components/rich-text/mentions/mention-context";
import { useMarkCommentsRead } from "#/features/notifications/hooks";
import { useRealtimeEvent } from "#/features/realtime/provider";
import { useAtBottom } from "#/hooks/use-at-bottom";
import { useClockTick } from "#/hooks/use-clock-tick";
import { useElementWidth } from "#/hooks/use-element-width";
import { formatDateTime } from "#/lib/date";
import {
	clearTyping,
	milestoneChannel,
	setTyping,
	useTypingUser,
} from "#/lib/realtime/typing-store";
import type { Comment } from "./api";
import { CommentComposer } from "./comment-composer";
import { dayMarkers } from "./comment-day";
import { CommentDayDivider } from "./comment-day-divider";
import { CommentDeleteDialog } from "./comment-delete-dialog";
import { CommentItem } from "./comment-item";
import { CommentSkeleton } from "./comment-skeleton";
import { CommentThreadPanel } from "./comment-thread-panel";
import { useCommentSearch, useMilestoneComments } from "./hooks";
import { MilestoneEventItem } from "./milestone-event";
import { readCommentPayload } from "./realtime";
import { CommentUnreadDivider } from "./unread-divider";

/**
 * The pane width that can hold the timeline and the thread side by side.
 *
 * Below it the panel covers the timeline instead. The milestone detail pane can
 * be resized by the reader, so this is measured on the pane, not the viewport.
 */
const THREAD_PANEL_MIN_PANE_PX = 640;

export function CommentTab({
	orgSlug,
	organizationId,
	projectId,
	milestoneId,
	viewerId,
	canComment,
	archived,
	active,
	activeThreadId,
	onOpenThread,
	onCloseThread,
}: {
	orgSlug: string;
	organizationId: string;
	projectId: string;
	milestoneId: string;
	/** The signed in user, so their own comments can be marked. */
	viewerId: string;
	canComment: boolean;
	archived: boolean;
	/** True while this tab is selected, which is when the list is worth loading. */
	active: boolean;
	/** The root whose thread panel is open, from the URL. */
	activeThreadId: string | null;
	/** Write the thread root into the URL. */
	onOpenThread: (rootId: string) => void;
	/** Close the panel and return to the full discussion. */
	onCloseThread: () => void;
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
	// Root rows, so closing the panel can return focus to the comment it opened.
	const rootRefs = useRef(new Map<string, HTMLLIElement>());

	// The pane decides whether the panel sits beside the timeline or covers it.
	const { ref: paneRef, width: paneWidth } = useElementWidth<HTMLDivElement>();
	const isWide = paneWidth >= THREAD_PANEL_MIN_PANE_PX;

	const [pendingDelete, setPendingDelete] = useState<Comment | null>(null);
	const [announcement, setAnnouncement] = useState("");
	// Bumped after a root post so the effect below scrolls once the row is in.
	const [scrollToken, setScrollToken] = useState(0);
	// A search hit inside the thread panel, and whether opening focused the
	// composer. A normal Reply focuses it; a search jump does not.
	const [threadJumpId, setThreadJumpId] = useState<string | null>(null);
	const [focusOnOpen, setFocusOnOpen] = useState(true);
	const [replyFocusToken, setReplyFocusToken] = useState(0);

	// New rows that arrived while the reader was scrolled up. Comments and
	// activity are counted apart, because the pill must not call an activity
	// row a comment.
	const [remoteComments, setRemoteComments] = useState(0);
	const [remoteEvents, setRemoteEvents] = useState(0);
	const { atBottomRef, measure } = useAtBottom(scrollRef);

	// Keeps the relative labels and the day headings honest while the tab is
	// visible. One timer for the whole list, none while the tab is hidden.
	useClockTick(active);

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

	/** Keep the root element of each comment available for focus return. */
	const registerRootRef = useCallback(
		(id: string, element: HTMLLIElement | null) => {
			if (element) {
				rootRefs.current.set(id, element);
			} else {
				rootRefs.current.delete(id);
			}
		},
		[],
	);

	/** Open the thread panel on one root and focus its composer. */
	const handleReply = useCallback(
		(comment: Comment) => {
			setThreadJumpId(null);
			setFocusOnOpen(true);
			setReplyFocusToken((current) => current + 1);
			onOpenThread(comment.id);
		},
		[onOpenThread],
	);

	/** Close the panel and return focus to the comment that opened it. */
	const handleCloseThread = useCallback(() => {
		const rootId = activeThreadId;

		setThreadJumpId(null);
		onCloseThread();

		requestAnimationFrame(() => {
			if (rootId) rootRefs.current.get(rootId)?.focus();
		});
	}, [activeThreadId, onCloseThread]);

	/**
	 * A search hit opens the panel on its thread root. The panel reads by id, so
	 * a hit that is not on the loaded page still opens, and the exact message is
	 * scrolled to and highlighted.
	 */
	const handleSearchSelect = useCallback(
		(result: { id: string; rootId: string }) => {
			setThreadJumpId(result.id);
			setFocusOnOpen(false);
			setReplyFocusToken(0);
			onOpenThread(result.rootId);
			setSearchOpen(false);
			setSearch("");
		},
		[onOpenThread],
	);

	function handlePosted() {
		setAnnouncement("Comment posted.");
		setScrollToken((current) => current + 1);
	}

	function handleDeleted() {
		setPendingDelete(null);
		setAnnouncement("Comment deleted.");
	}

	function renderContent() {
		if (query.isPending) {
			return (
				<div>
					<output className="sr-only">Loading comments</output>
					<div aria-hidden className="flex flex-col gap-5">
						<CommentSkeleton />
						<CommentSkeleton />
						<CommentSkeleton />
					</div>
				</div>
			);
		}

		if (query.isError) {
			return (
				<div className="flex flex-col gap-3 border border-danger bg-danger-bg p-3">
					<p role="alert" className="text-sm text-danger">
						{query.error instanceof Error
							? query.error.message
							: "Could not load the comments."}
					</p>
					<Button
						variant="surface"
						size="sm"
						className="self-start"
						onPress={() => void query.refetch()}
					>
						<RefreshCwIcon aria-hidden />
						Try again
					</Button>
				</div>
			);
		}

		if (threads.length === 0) {
			return (
				<div className="flex flex-col items-center gap-2 py-12 text-center">
					<p className="text-sm font-medium text-app-text">No comments yet</p>
					<p className="max-w-xs text-xs text-app-text-muted">
						Start the conversation with a question, a decision, or a note for
						the team.
					</p>
				</div>
			);
		}

		// One heading per day, computed over the merged pages so a day that
		// straddles a page boundary gets one divider, not two. The list is
		// already rebuilt on every render, so this is a single extra pass over
		// rows that are in memory, with no request and no query.
		const markers = dayMarkers(
			threads.map((thread) => thread.comment.createdAt),
			new Date(),
		);

		return (
			<ol className="flex flex-col gap-3">
				{threads.map((thread, index) => {
					const marker = markers[index];
					const rootId = thread.comment.id;
					const unreadInRoot =
						thread.unread.firstUnreadCommentId === thread.comment.id;
					const unreadReplies = thread.unread.count - (unreadInRoot ? 1 : 0);

					return (
						<Fragment key={rootId}>
							{marker ? <CommentDayDivider heading={marker} /> : null}

							{thread.comment.kind === "event" ? (
								<MilestoneEventItem event={thread.comment} />
							) : (
								<li
									ref={(element) => registerRootRef(rootId, element)}
									tabIndex={-1}
									className="outline-none focus:outline-2 focus:outline-app-focus focus:outline-offset-2"
								>
									{unreadInRoot ? <CommentUnreadDivider /> : null}

									<CommentItem
										orgSlug={orgSlug}
										organizationId={organizationId}
										projectId={projectId}
										milestoneId={milestoneId}
										viewerId={viewerId}
										comment={thread.comment}
										canComment={canComment && !archived}
										onReply={() => handleReply(thread.comment)}
										replyCount={thread.replies.length}
										unreadReplyCount={Math.max(0, unreadReplies)}
										repliesOpen={activeThreadId === rootId}
										onRequestDelete={setPendingDelete}
									/>
								</li>
							)}
						</Fragment>
					);
				})}
			</ol>
		);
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

	return (
		<MentionProvider value={{ orgSlug, projectId }}>
			<div className="flex min-h-0 flex-1 flex-col">
				{/* A live region, so the result is heard without moving the visual focus. */}
				<p aria-live="polite" className="sr-only">
					{announcement}
				</p>

				<div
					ref={paneRef}
					className="relative flex min-h-0 flex-1 overflow-hidden"
				>
					<div
						className={cn(
							"flex min-w-0 flex-1 flex-col",
							!isWide && activeThreadId && "invisible",
						)}
						inert={!isWide && Boolean(activeThreadId)}
					>
						<div className="flex items-center gap-2 border-b border-app-border px-3 py-1.5">
							{searchOpen ? (
								<>
									<div className="relative flex-1">
										<SearchIcon
											aria-hidden
											className="pointer-events-none absolute top-1/2 left-0 size-3.5 -translate-y-1/2 text-app-text-muted"
										/>
										<Input
											type="search"
											value={search}
											onChange={(event) => setSearch(event.target.value)}
											placeholder="Search this discussion"
											aria-label="Search this discussion"
											className="h-8 pl-6"
											autoFocus
										/>
										{search.length > 0 && (
											<Button
												variant="ghost"
												size="icon-xs"
												className="absolute top-1/2 right-0 -translate-y-1/2"
												aria-label="Clear search"
												onPress={() => setSearch("")}
											>
												<XIcon aria-hidden />
											</Button>
										)}
									</div>
									<Button
										variant="ghost"
										size="icon-xs"
										aria-label="Close search"
										onPress={() => {
											setSearchOpen(false);
											setSearch("");
										}}
									>
										<XIcon aria-hidden />
									</Button>
								</>
							) : (
								<>
									<span className="text-xs text-app-text-muted">
										{query.data?.pages[0]?.total ?? 0} comments
									</span>
									<Button
										className="ml-auto"
										variant="ghost"
										size="icon-xs"
										aria-label="Search this discussion"
										onPress={() => setSearchOpen(true)}
									>
										<SearchIcon aria-hidden />
									</Button>
								</>
							)}
						</div>

						{searchOpen && search.trim().length >= 2 && (
							<div className="max-h-48 overflow-y-auto border-b border-app-border">
								{searchResults.isPending ? (
									<p className="p-3 text-xs text-app-text-muted">
										Searching...
									</p>
								) : searchResults.isError ? (
									<p role="alert" className="p-3 text-xs text-danger">
										Could not search the discussion.
									</p>
								) : (searchResults.data?.results.length ?? 0) === 0 ? (
									<p className="p-3 text-xs text-app-text-muted">
										No comments match that search.
									</p>
								) : (
									searchResults.data?.results.map((result) => (
										<button
											key={result.id}
											type="button"
											className="block w-full border-b border-app-border px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-app-panel-subtle focus-visible:bg-app-selected focus-visible:outline-none"
											onClick={() => handleSearchSelect(result)}
										>
											<span className="flex items-baseline gap-2">
												<span className="text-xs font-medium text-app-text">
													{result.authorName}
												</span>
												<span className="text-[0.65rem] text-app-text-muted">
													{formatDateTime(result.createdAt)}
												</span>
											</span>
											<span className="mt-0.5 block truncate text-xs text-app-text-muted">
												{result.snippet}
											</span>
										</button>
									))
								)}
							</div>
						)}

						<div className="relative min-h-0 flex-1">
							<ScrollArea
								ref={scrollRef}
								className="h-full"
								onScroll={handleScroll}
							>
								<div className="flex flex-col gap-4 p-4">
									{query.hasNextPage && (
										<div className="flex justify-center">
											<Button
												variant="outline"
												size="xs"
												loading={query.isFetchingNextPage}
												onPress={loadEarlier}
											>
												Load earlier comments
											</Button>
										</div>
									)}

									{renderContent()}
								</div>
							</ScrollArea>

							{/*
							 * A remote row arrived while the reader was further up. The
							 * pill is the polite alternative to yanking the view.
							 */}
							{remoteTotal > 0 && (
								<div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
									<Button
										variant="surface"
										size="xs"
										className="pointer-events-auto"
										onPress={scrollToLatest}
									>
										<ArrowDownIcon aria-hidden />
										{remoteLabel}
									</Button>
								</div>
							)}
						</div>

						{archived ? (
							<p className="border-t border-app-border p-4 text-xs text-app-text-muted">
								This project is archived, so the discussion is read only.
								Restore the project to reply.
							</p>
						) : canComment ? (
							<div className="border-t border-app-border p-3">
								{typingName && (
									<p className="pb-2 text-xs text-app-text-muted">
										{typingName} is typing...
									</p>
								)}
								<CommentComposer
									orgSlug={orgSlug}
									organizationId={organizationId}
									projectId={projectId}
									milestoneId={milestoneId}
									draftId={`${milestoneId}:root`}
									onPosted={handlePosted}
								/>
							</div>
						) : (
							<p className="border-t border-app-border p-4 text-xs text-app-text-muted">
								You can read this discussion but not take part in it.
							</p>
						)}
					</div>

					{activeThreadId && (
						<div
							className={cn(
								"bg-app-panel",
								isWide
									? "w-80 shrink-0 border-l border-app-border"
									: "absolute inset-0 z-20",
							)}
						>
							<CommentThreadPanel
								key={activeThreadId}
								orgSlug={orgSlug}
								organizationId={organizationId}
								projectId={projectId}
								milestoneId={milestoneId}
								viewerId={viewerId}
								rootId={activeThreadId}
								canComment={canComment}
								archived={archived}
								active={active}
								jumpMessageId={threadJumpId}
								autoFocus={focusOnOpen}
								focusToken={replyFocusToken}
								onClose={handleCloseThread}
							/>
						</div>
					)}
				</div>

				<CommentDeleteDialog
					orgSlug={orgSlug}
					projectId={projectId}
					milestoneId={milestoneId}
					comment={pendingDelete}
					isOpen={pendingDelete !== null}
					onOpenChange={(open) => {
						if (!open) setPendingDelete(null);
					}}
					onDeleted={handleDeleted}
				/>
			</div>
		</MentionProvider>
	);
}
