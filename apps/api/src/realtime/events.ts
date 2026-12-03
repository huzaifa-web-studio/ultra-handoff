/**
 * Realtime event payloads.
 *
 * Why a separate module from `protocol.ts`: the protocol owns the envelope and
 * the event names, which both apps share as types. The payload bodies belong to
 * one feature and may import that feature's types. Keeping them apart means a
 * new feature adds a payload here without touching the transport contract.
 *
 * Viewer rule: a broadcast comment is deliberately viewer neutral. `canEdit`
 * and `canDelete` are computed for the writer by the service, so sending them
 * would tell every reader they may edit someone else's comment. They are
 * stripped here and recomputed by the client for its own viewer.
 *
 * Used by: routes/comments.ts (publishing) and the type re-export in
 * src/index.ts (which the web app imports as a type only).
 */

import type { ReactionSummary } from "../lib/reaction-summary";
import { toViewerNeutralReactions } from "../lib/reaction-summary";
import type { ChangeRequestRow } from "../services/change-request";
import type { CommentRow } from "../services/comment";
import type {
	ConversationMessageRow,
	ConversationReactionSummary,
	ConversationScope,
	ConversationSummary,
} from "../services/conversation";
import type { MilestoneSummary } from "../services/milestone";
import type { NotificationDelivery } from "../services/notification.service";

/** A comment as it travels over the stream, without viewer capabilities. */
export type RealtimeComment = Omit<CommentRow, "canEdit" | "canDelete">;

/** One comment event. `total` is null when the count cannot change. */
export type CommentRealtimePayload = {
	milestoneId: string;
	comment: RealtimeComment;
	/** New visible comment count on create and delete, otherwise null. */
	total: number | null;
};

/**
 * One comment's reactions changed.
 *
 * The complete list travels, not a delta, so two people reacting at the same
 * moment converge on the same chips in every tab.
 */
export type CommentReactionPayload = {
	milestoneId: string;
	commentId: string;
	/** The thread root the comment belongs to. Null when it is a root. */
	rootCommentId: string | null;
	reactions: ReactionSummary[];
	/** The person who added or removed the reaction. */
	userId: string;
	added: boolean;
};

/**
 * The milestone fields an update actually changed.
 *
 * Why the list matters: the client patches a row in place for a title or date
 * edit, but a status change can move the row out of the current filter and
 * changes the counts, so only that case forces a list refetch.
 */
export type MilestoneChangedField =
	| "title"
	| "description"
	| "status"
	| "startDate"
	| "dueDate"
	| "estimateMinutes"
	| "assignees"
	| "branchName"
	| "phaseNumber"
	| "version"
	| "tags"
	| "lock"
	| "checklist";

/**
 * The milestone a create or update broadcasts.
 *
 * Deliberately a `MilestoneSummary`, not a `MilestoneDetail`: the rich text body
 * is large and editing it live is postponed, so the client merges the summary
 * into its detail cache and keeps the body it already has.
 */
export type MilestoneCreatedPayload = { milestone: MilestoneSummary };

export type MilestoneUpdatedPayload = {
	milestone: MilestoneSummary;
	changed: MilestoneChangedField[];
};

export type MilestoneDeletedPayload = { milestoneId: string };

/**
 * The project tag catalog changed.
 *
 * A tag rename or colour change updates chips on every milestone, and a delete
 * removes them. Sending the project id lets each open milestone surface refetch
 * its catalog and rows without guessing which tag was affected.
 */
export type MilestoneTagsChangedPayload = { projectId: string };

/**
 * A scope section changed.
 *
 * Ids only. The body stays on the authenticated read endpoint, so a large test
 * or review round never travels through Redis and every socket.
 */
export type MilestoneScopeChangedPayload = {
	milestoneId: string;
	entryId: string;
	/** The author, so the writer's own tab can ignore its echo. */
	updatedBy: string;
};

/**
 * Keep only the summary fields of a milestone.
 *
 * Why explicit: a create returns a `MilestoneDetail`, which is a summary plus
 * the rich text body. Assigning it to a `MilestoneSummary` type is allowed by
 * TypeScript but still ships the body at runtime. A mapped object is the only
 * way to guarantee the body never leaves the server on this channel.
 */
export function toRealtimeMilestone(
	milestone: MilestoneSummary,
): MilestoneSummary {
	return {
		id: milestone.id,
		projectId: milestone.projectId,
		title: milestone.title,
		reference: milestone.reference,
		branchName: milestone.branchName,
		phaseNumber: milestone.phaseNumber,
		version: milestone.version,
		tags: milestone.tags,
		status: milestone.status,
		startDate: milestone.startDate,
		dueDate: milestone.dueDate,
		estimateMinutes: milestone.estimateMinutes,
		assignees: milestone.assignees,
		lockedAt: milestone.lockedAt,
		lockedByName: milestone.lockedByName,
		openChangeRequestCount: milestone.openChangeRequestCount,
		completedAt: milestone.completedAt,
		createdBy: milestone.createdBy,
		createdByName: milestone.createdByName,
		updatedBy: milestone.updatedBy,
		updatedByName: milestone.updatedByName,
		createdAt: milestone.createdAt,
		updatedAt: milestone.updatedAt,
	};
}

/**
 * Strip the viewer specific capabilities from a change request.
 *
 * Same rule as a comment: `canEdit` and `canWithdraw` are answers for the
 * writer, so broadcasting them would tell every reader they may change a
 * request that is not theirs. The browser recomputes both for its viewer.
 */
export function toRealtimeChangeRequest(
	changeRequest: ChangeRequestRow,
): RealtimeChangeRequest {
	return {
		id: changeRequest.id,
		projectId: changeRequest.projectId,
		milestoneId: changeRequest.milestoneId,
		title: changeRequest.title,
		body: changeRequest.body,
		status: changeRequest.status,
		requestedBy: changeRequest.requestedBy,
		decidedBy: changeRequest.decidedBy,
		decidedAt: changeRequest.decidedAt,
		decisionNote: changeRequest.decisionNote,
		targetMilestoneId: changeRequest.targetMilestoneId,
		targetMilestoneTitle: changeRequest.targetMilestoneTitle,
		scopeEntryId: changeRequest.scopeEntryId,
		createdAt: changeRequest.createdAt,
		updatedAt: changeRequest.updatedAt,
	};
}

/**
 * One personal notification.
 *
 * The payload is the rendered delivery, not the raw row: the browser can show
 * an operating system alert immediately and does not need to fetch the row
 * first. The stored row remains the source of truth for the list.
 */
export type NotificationCreatedPayload = NotificationDelivery;

/** A read action, so the same person's other tabs update their badge. */
export type NotificationReadPayload = { unread: number };

/**
 * One workspace presence transition.
 *
 * Re-exported from the presence service so the web app can import every realtime
 * payload from one module, exactly like the notification payloads. It carries no
 * project: presence belongs to the workspace, not to a single project.
 */
export type { PresenceChangedPayload } from "../services/presence";

/** A discussion cursor moved, so another tab refreshes its unread state. */
export type CommentReadPayload = {
	projectId: string;
	milestoneId: string;
	rootCommentIds: string[];
	unreadTotal: number;
};

/**
 * A conversation message as it travels over the stream.
 *
 * `canEdit` and `canDelete` are viewer answers and are stripped, exactly like a
 * comment. The browser recomputes them for its own viewer.
 */
export type RealtimeConversationMessage = Omit<
	ConversationMessageRow,
	"canEdit" | "canDelete"
>;

/** The activity fields the sidebar needs from a new message. */
export type ConversationActivity = Pick<ConversationSummary, "id"> & {
	scope: ConversationScope;
	lastMessageAt: string;
	lastMessageId: string;
	lastMessageAuthorId: string | null;
	lastMessagePreview: string;
};

/** One message event. `conversation` is null for an edit or a delete. */
export type ConversationMessageRealtimePayload = {
	conversationId: string;
	message: RealtimeConversationMessage;
	conversation: ConversationActivity | null;
	/** The author, so the recipient can decide about its unread badge. */
	senderId: string | null;
};

/** A read cursor moved, for the other side's receipt and the same side's tabs. */
export type ConversationReadPayload = {
	conversationId: string;
	scope: ConversationScope;
	/** Null when the conversation cursor moved, the root id for a thread. */
	threadRootId: string | null;
	userId: string;
	lastReadAt: string;
	lastReadMessageId: string;
};

/**
 * One message's reactions changed.
 *
 * The complete list travels, not a delta. A chip row is small, and sending the
 * canonical state means two people reacting at the same moment cannot produce
 * a count that disagrees across browser tabs. `rootMessageId` lets the client
 * patch the right thread cache without scanning every loaded thread.
 */
export type ConversationReactionPayload = {
	conversationId: string;
	messageId: string;
	/** The root whose thread contains the message. Null for a root itself. */
	rootMessageId: string | null;
	reactions: ConversationReactionSummary[];
	/** The person who added or removed the reaction, so the viewer can ignore its echo. */
	userId: string;
	added: boolean;
};

/** A typing frame. One payload shape per scope. */
export type ConversationTypingPayload = {
	conversationId: string;
	userId: string;
};

/** A conversation's metadata changed (name, topic, visibility, archive). */
export type ConversationUpdatedPayload = {
	conversationId: string;
};

/** One person was added to or removed from a group channel. */
export type ConversationMemberChangedPayload = {
	conversationId: string;
	userId: string;
	action: "added" | "removed";
};

export type MilestoneTypingPayload = {
	milestoneId: string;
	userId: string;
};

/**
 * Strip the viewer specific capabilities from a conversation message.
 *
 * Explicit field list, so a field added to the row later is a deliberate
 * decision here instead of being broadcast by accident.
 */
export function toRealtimeConversationMessage(
	message: ConversationMessageRow,
): RealtimeConversationMessage {
	return {
		id: message.id,
		conversationId: message.conversationId,
		parentId: message.parentId,
		body: message.body,
		author: message.author,
		reactions: toViewerNeutralReactions(message.reactions),
		createdAt: message.createdAt,
		updatedAt: message.updatedAt,
		editedAt: message.editedAt,
		deletedAt: message.deletedAt,
	};
}

/** A change request as it travels over the stream. */
export type RealtimeChangeRequest = Omit<
	ChangeRequestRow,
	"canEdit" | "canWithdraw"
>;

/** One change request event. `openCount` feeds the tab badge. */
export type ChangeRequestRealtimePayload = {
	milestoneId: string;
	changeRequest: RealtimeChangeRequest;
	openCount: number;
};

/**
 * Strip the viewer specific capabilities from a comment.
 *
 * Explicit field list rather than a rest spread with unused variables, so a
 * field added to `CommentRow` later is a deliberate decision here instead of
 * being broadcast by accident.
 */
export function toRealtimeComment(comment: CommentRow): RealtimeComment {
	return {
		id: comment.id,
		parentId: comment.parentId,
		kind: comment.kind,
		event: comment.event,
		body: comment.body,
		author: comment.author,
		reactions: toViewerNeutralReactions(comment.reactions),
		createdAt: comment.createdAt,
		updatedAt: comment.updatedAt,
		editedAt: comment.editedAt,
		deletedAt: comment.deletedAt,
	};
}
