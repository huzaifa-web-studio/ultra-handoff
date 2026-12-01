"use client";

/**
 * The Comments tab inside the milestone detail pane.
 *
 * Why this component owns the whole discussion layout: the composer is pinned
 * to the bottom edge and the timeline scrolls above it, so the pane and the
 * composer have to agree on one flex column. A thread opens as a panel beside
 * the timeline, exactly like Messages, instead of expanding inline.
 *
 * The timeline state (query, search, realtime, read cursor, scroll rules) lives
 * in `use-comment-timeline`. This file is the layout and the two interactions
 * that need both halves: opening a thread and returning focus when it closes.
 *
 * A thread panel is a resizable sibling of the timeline when the pane is wide,
 * and covers it when the pane is narrow. The split is remembered per browser,
 * and the panel has both a minimum and a maximum. The covered timeline is inert,
 * so the keyboard cannot reach content the reader cannot see.
 *
 * Used by: detail/fixed-tabs.tsx.
 */

import { Button } from "@org/ui/components/button";
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
	useDefaultLayout,
} from "@org/ui/components/resizable";
import { ScrollArea } from "@org/ui/components/scroll-area";
import { cn } from "cn";
import { ArrowDownIcon, RefreshCwIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { HoverCardSuppressor } from "#/components/hover-card-suppression";
import { MentionProvider } from "#/components/rich-text/mentions/mention-context";
import { useClockTick } from "#/hooks/use-clock-tick";
import { useElementWidth } from "#/hooks/use-element-width";
import type { Comment } from "./api";
import { CommentComposer } from "./comment-composer";
import { CommentDeleteDialog } from "./comment-delete-dialog";
import { CommentSearch } from "./comment-search";
import { CommentSkeleton } from "./comment-skeleton";
import { CommentThreadPanel } from "./comment-thread-panel";
import { CommentTimeline } from "./comment-timeline";
import { useCommentTimeline } from "./use-comment-timeline";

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
	// The pane decides whether the panel sits beside the timeline or covers it.
	const { ref: paneRef, width: paneWidth } = useElementWidth<HTMLDivElement>();
	const isWide = paneWidth >= THREAD_PANEL_MIN_PANE_PX;
	// A covered timeline is not being read, so it must not move the cursor.
	const covered = !isWide && Boolean(activeThreadId);

	/*
	 * The side by side split is remembered per browser, like the milestone
	 * split. The panel keeps a minimum so the composer stays usable and a
	 * maximum so it can never squeeze the timeline away.
	 */
	const threadLayout = useDefaultLayout({
		id: "handoff-comments-thread-split-v1",
		panelIds: ["comments", "thread"],
	});

	const {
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
	} = useCommentTimeline({
		orgSlug,
		projectId,
		milestoneId,
		viewerId,
		active,
		covered,
	});

	// Keeps the relative labels and the day headings honest while the tab is
	// visible. One timer for the whole list, none while the tab is hidden.
	useClockTick(active);

	// Root rows, so closing the panel can return focus to the comment it opened.
	const rootRefs = useRef(new Map<string, HTMLLIElement>());

	const [pendingDelete, setPendingDelete] = useState<Comment | null>(null);
	// A search hit inside the thread panel, and whether opening focused the
	// composer. A normal Reply focuses it; a search jump does not.
	const [threadJumpId, setThreadJumpId] = useState<string | null>(null);
	const [focusOnOpen, setFocusOnOpen] = useState(true);
	const [replyFocusToken, setReplyFocusToken] = useState(0);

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
		[onOpenThread, setSearch, setSearchOpen],
	);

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
		// straddles a page boundary gets one divider, not two.
		return (
			<CommentTimeline
				threads={threads}
				orgSlug={orgSlug}
				organizationId={organizationId}
				projectId={projectId}
				milestoneId={milestoneId}
				viewerId={viewerId}
				canComment={canComment}
				archived={archived}
				activeThreadId={activeThreadId}
				onReply={handleReply}
				onRequestDelete={setPendingDelete}
				registerRootRef={registerRootRef}
			/>
		);
	}

	const timelineColumn = (
		<div
			className={cn(
				"flex h-full min-h-0 w-full min-w-0 flex-1 flex-col",
				!isWide && activeThreadId && "invisible",
			)}
			inert={!isWide && Boolean(activeThreadId)}
		>
			<CommentSearch
				open={searchOpen}
				onOpenChange={setSearchOpen}
				value={search}
				onValueChange={setSearch}
				results={searchResults.data?.results ?? []}
				isPending={searchResults.isPending}
				isError={searchResults.isError}
				total={query.data?.pages[0]?.total ?? 0}
				onSelect={handleSearchSelect}
			/>

			<div className="relative min-h-0 flex-1">
				<ScrollArea ref={scrollRef} className="h-full" onScroll={handleScroll}>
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
				 * A remote row arrived while the reader was further up. The pill is
				 * the polite alternative to yanking the view.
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
					This project is archived, so the discussion is read only. Restore the
					project to reply.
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
	);

	/*
	 * The covered timeline is inert, so member previews are suppressed there.
	 * Otherwise React Aria warns about focusable triggers that cannot be focused.
	 */
	const timelineContent = covered ? (
		<HoverCardSuppressor>{timelineColumn}</HoverCardSuppressor>
	) : (
		timelineColumn
	);

	const threadPanel = activeThreadId ? (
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
	) : null;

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
					{isWide && activeThreadId ? (
						<ResizablePanelGroup
							orientation="horizontal"
							defaultLayout={threadLayout.defaultLayout}
							onLayoutChanged={threadLayout.onLayoutChanged}
							className="min-h-0"
						>
							<ResizablePanel id="comments" minSize="42%">
								{timelineContent}
							</ResizablePanel>

							<ResizableHandle withHandle />

							<ResizablePanel
								id="thread"
								defaultSize="360px"
								minSize="250px"
								maxSize="55%"
							>
								{threadPanel}
							</ResizablePanel>
						</ResizablePanelGroup>
					) : (
						<>
							{timelineContent}

							{activeThreadId && (
								<div className="absolute inset-0 z-20 bg-app-panel">
									{threadPanel}
								</div>
							)}
						</>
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
