/**
 * Data and mutations for milestone comments.
 *
 * Why react-query: the tab badge, the thread list and the composer all read the
 * same discussion, and a post, edit or delete must update each of them without
 * a full refetch of the milestone feature.
 *
 * Cache strategy:
 *   - a new comment is appended to the page that owns its thread, so posting
 *     feels immediate and never reloads the whole discussion
 *   - an edit or delete replaces the row in place, which keeps scroll position
 *     and open reply boxes exactly where the user left them
 *   - the milestone detail cache is patched with the returned total, so the tab
 *     badge is honest without another request
 *
 * Used by: every component in features/milestones/comments.
 */

import {
	keepPreviousData,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { invalidateProjectOverview } from "#/features/overview/keys";
import { ApiRequestError } from "#/lib/api";
import { milestonesKey } from "../hooks";
import {
	type Comment,
	type CommentThreadResponse,
	createComment,
	deleteComment,
	fetchComments,
	fetchCommentThread,
	fetchMentionCandidates,
	searchComments,
	toggleCommentChecklist,
	updateComment,
} from "./api";
import {
	appendToPages,
	type CommentPages,
	hasComment,
	replaceInPages,
	withTotal,
	withUnreadComment,
	withUnreadTotal,
} from "./cache";

/** Every comment query for one milestone. */
export function commentsKey(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	return [
		...milestonesKey(orgSlug, projectId),
		"comments",
		milestoneId,
	] as const;
}

/** One paged discussion. */
function listKey(orgSlug: string, projectId: string, milestoneId: string) {
	return [...commentsKey(orgSlug, projectId, milestoneId), "list"] as const;
}

/** One complete thread, used by the focused comment tab. */
function threadKey(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	commentId: string,
) {
	return [
		...commentsKey(orgSlug, projectId, milestoneId),
		"thread",
		commentId,
	] as const;
}

/** The paged discussion key, for reaction patches from outside this module. */
export function commentListKey(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	return listKey(orgSlug, projectId, milestoneId);
}

/** One focused thread key, for reaction patches. */
export function commentThreadKey(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	commentId: string,
) {
	return threadKey(orgSlug, projectId, milestoneId, commentId);
}

/**
 * A 403 or 404 is a permission or existence answer, not a transient failure.
 * Retrying only delays the access card, so those stop after the first answer.
 */
function retryCommentQuery(failureCount: number, error: unknown): boolean {
	if (
		error instanceof ApiRequestError &&
		(error.status === 403 || error.status === 404)
	) {
		return false;
	}

	return failureCount < 2;
}

/** Run a page level update only when something is cached. */
function updatePages(
	queryClient: ReturnType<typeof useQueryClient>,
	key: ReturnType<typeof listKey>,
	updater: (data: CommentPages) => CommentPages,
): void {
	queryClient.setQueryData<CommentPages>(key, (current) =>
		current ? updater(current) : current,
	);
}

/** Append a reply to a focused thread cache, when that thread is open. */
function appendReplyToThread(
	queryClient: ReturnType<typeof useQueryClient>,
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	comment: Comment,
): void {
	if (!comment.parentId) return;

	queryClient.setQueryData<CommentThreadResponse>(
		threadKey(orgSlug, projectId, milestoneId, comment.parentId),
		(current) => {
			if (!current) return current;

			// The author's own reply already arrived through the mutation
			// response, so the echo must replace instead of appending twice.
			const exists = current.thread.replies.some(
				(reply) => reply.id === comment.id,
			);

			return {
				...current,
				thread: {
					...current.thread,
					replies: exists
						? current.thread.replies.map((reply) =>
								reply.id === comment.id ? comment : reply,
							)
						: [...current.thread.replies, comment],
				},
			};
		},
	);
}

/** Replace a comment in a focused thread cache, when that thread is open. */
function replaceInThread(
	queryClient: ReturnType<typeof useQueryClient>,
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	comment: Comment,
): void {
	const rootId = comment.parentId ?? comment.id;

	queryClient.setQueryData<CommentThreadResponse>(
		threadKey(orgSlug, projectId, milestoneId, rootId),
		(current) => {
			if (!current) return current;

			if (current.thread.comment.id === comment.id) {
				return { ...current, thread: { ...current.thread, comment } };
			}

			return {
				...current,
				thread: {
					...current.thread,
					replies: current.thread.replies.map((reply) =>
						reply.id === comment.id ? comment : reply,
					),
				},
			};
		},
	);
}

/** How a realtime comment changed the discussion. */
export type CommentEventKind = "created" | "updated" | "deleted";

/**
 * Apply one realtime comment event to the caches.
 *
 * Why here and not in the hook that receives the event: the mutation
 * `onSuccess` handlers use the same reducers, so a save and a stream event
 * cannot drift apart. The page reducer is idempotent, which is what makes the
 * author's own echo harmless.
 */
export function applyCommentEvent(
	queryClient: ReturnType<typeof useQueryClient>,
	orgSlug: string,
	projectId: string,
	input: {
		milestoneId: string;
		comment: Comment;
		total: number | null;
		unreadTotal?: number;
		/** Makes the viewer's own echo skip the unread bump. */
		viewerId?: string;
	},
	kind: CommentEventKind,
): void {
	const key = listKey(orgSlug, projectId, input.milestoneId);

	updatePages(queryClient, key, (pages) => {
		const existed =
			kind === "created" ? hasComment(pages, input.comment.id) : true;
		let next =
			kind === "created"
				? appendToPages(pages, input.comment)
				: replaceInPages(pages, input.comment);

		if (
			kind === "created" &&
			!existed &&
			input.viewerId &&
			input.comment.kind === "comment"
		) {
			next = withUnreadComment(next, input.comment, input.viewerId);
		}

		if (input.total !== null) next = withTotal(next, input.total);
		if (input.unreadTotal !== undefined) {
			next = withUnreadTotal(next, input.unreadTotal);
		}

		return next;
	});

	if (kind === "created") {
		appendReplyToThread(
			queryClient,
			orgSlug,
			projectId,
			input.milestoneId,
			input.comment,
		);

		return;
	}

	replaceInThread(
		queryClient,
		orgSlug,
		projectId,
		input.milestoneId,
		input.comment,
	);
}

/** One milestone's discussion, loaded page by page. */
export function useMilestoneComments(
	orgSlug: string,
	projectId: string,
	milestoneId: string | null,
	options?: { enabled?: boolean },
) {
	return useInfiniteQuery({
		queryKey: listKey(orgSlug, projectId, milestoneId ?? ""),
		queryFn: ({ pageParam }) =>
			fetchComments(orgSlug, projectId, milestoneId ?? "", pageParam),
		initialPageParam: null as string | null,
		getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
		enabled:
			Boolean(orgSlug) &&
			Boolean(projectId) &&
			Boolean(milestoneId) &&
			(options?.enabled ?? true),
		staleTime: 10_000,
		retry: retryCommentQuery,
	});
}

/** One complete thread, for the focused comment tab. */
export function useCommentThread(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	commentId: string,
	options?: { enabled?: boolean },
) {
	return useQuery({
		queryKey: threadKey(orgSlug, projectId, milestoneId, commentId),
		queryFn: () =>
			fetchCommentThread(orgSlug, projectId, milestoneId, commentId),
		enabled:
			Boolean(orgSlug) &&
			Boolean(projectId) &&
			Boolean(milestoneId) &&
			Boolean(commentId) &&
			(options?.enabled ?? true),
		staleTime: 10_000,
		retry: retryCommentQuery,
	});
}

/** Post a comment or a reply. */
export function useCreateComment(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	const queryClient = useQueryClient();
	const key = listKey(orgSlug, projectId, milestoneId);

	return useMutation({
		mutationFn: (input: { body: unknown[]; parentId?: string | null }) =>
			createComment(orgSlug, projectId, milestoneId, input),
		onSuccess: (data) => {
			// The first page may still be in flight. Appending to it would race the
			// response that was requested before the insert, so the cache is marked
			// stale instead and the refetch picks the new comment up.
			if (queryClient.getQueryData<CommentPages>(key)) {
				updatePages(queryClient, key, (pages) =>
					withUnreadTotal(appendToPages(pages, data.comment), data.unreadTotal),
				);
			} else {
				void queryClient.invalidateQueries({ queryKey: key });
			}

			// A focused tab for the parent thread should see the reply too.
			appendReplyToThread(
				queryClient,
				orgSlug,
				projectId,
				milestoneId,
				data.comment,
			);

			// The project Overview tab previews the latest comments. The
			// realtime event normally covers it, but a reconnecting socket or a
			// missed event would leave the card stale, so the write path is a
			// fallback.
			void invalidateProjectOverview(queryClient, orgSlug, projectId);
		},
	});
}

/** Change the body of your own comment. */
export function useUpdateComment(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: ({ commentId, body }: { commentId: string; body: unknown[] }) =>
			updateComment(orgSlug, projectId, milestoneId, commentId, body),
		onSuccess: (data) => {
			applyCommentEvent(
				queryClient,
				orgSlug,
				projectId,
				{ milestoneId, comment: data.comment, total: null },
				"updated",
			);
			// An edit changes the preview on the project Overview tab.
			void invalidateProjectOverview(queryClient, orgSlug, projectId);
		},
	});
}

/**
 * Flip one checklist item.
 *
 * Allowed for anyone who can comment, including the client role. The response
 * replaces the comment in both the paged list and any focused thread, so the
 * checkbox and the rest of the body stay in step.
 */
export function useToggleChecklist(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: ({
			commentId,
			itemId,
			checked,
		}: {
			commentId: string;
			itemId: string;
			checked: boolean;
		}) =>
			toggleCommentChecklist(orgSlug, projectId, milestoneId, commentId, {
				itemId,
				checked,
			}),
		onSuccess: (data) => {
			applyCommentEvent(
				queryClient,
				orgSlug,
				projectId,
				{ milestoneId, comment: data.comment, total: null },
				"updated",
			);
		},
	});
}

/** Soft delete your own comment. */
export function useDeleteComment(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
) {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (commentId: string) =>
			deleteComment(orgSlug, projectId, milestoneId, commentId),
		onSuccess: (data) => {
			applyCommentEvent(
				queryClient,
				orgSlug,
				projectId,
				{
					milestoneId,
					comment: data.comment,
					total: data.total,
					unreadTotal: data.unreadTotal,
				},
				"deleted",
			);
			// A deleted comment must leave the Overview preview as well.
			void invalidateProjectOverview(queryClient, orgSlug, projectId);
		},
	});
}

/**
 * Mention suggestions for one search term.
 *
 * Why not cached forever: a project can be renamed, a member removed or a
 * milestone completed while a comment is being written. A short stale time
 * keeps the popup responsive without offering a target that no longer exists.
 * The previous result is kept while the next one loads, so the list does not
 * flicker on every keystroke.
 */
/**
 * Search the discussion.
 *
 * A hit points at its thread root, which is the tab the reader can open. The
 * query is disabled below two characters, matching the server rule.
 */
export function useCommentSearch(
	orgSlug: string,
	projectId: string,
	milestoneId: string,
	search: string,
) {
	const term = search.trim();

	return useQuery({
		queryKey: [
			...commentsKey(orgSlug, projectId, milestoneId),
			"search",
			term,
		] as const,
		queryFn: () => searchComments(orgSlug, projectId, milestoneId, term),
		enabled:
			Boolean(orgSlug) &&
			Boolean(projectId) &&
			Boolean(milestoneId) &&
			term.length >= 2,
		staleTime: 30_000,
		retry: retryCommentQuery,
	});
}

export function useMentionCandidates(
	orgSlug: string,
	projectId: string,
	search: string,
	enabled = true,
) {
	return useQuery({
		queryKey: ["organization", orgSlug, "mentions", projectId, search] as const,
		queryFn: () => fetchMentionCandidates(orgSlug, projectId, search),
		enabled: enabled && Boolean(orgSlug) && Boolean(projectId),
		placeholderData: keepPreviousData,
		staleTime: 15_000,
		retry: retryCommentQuery,
	});
}
