/**
 * Conversation mention search and access checks.
 *
 * Why a conversation module: a message can mention people without a project,
 * and a project room can also mention projects and milestones. The search and
 * the write check have to agree on whom the picker may offer, so they live
 * together.
 *
 * Rules:
 *   - a person mention must be an active participant of the conversation
 *   - everyone is available in a group channel and a project room, never in a
 *     direct chat where it would only mean the other person
 *   - projects and milestones are available only in a project room, and they
 *     are checked with the project mention rules
 *
 * Used by: `routes/conversation-mentions.ts`, `services/conversation/create.ts`
 * and `services/conversation/update.ts`.
 */

import { APIError } from "better-auth/api";
import type { TenantTx } from "../../db/tenant";
import { withTenant } from "../../db/tenant";
import { collectMentionKeys } from "../../lib/mentions";
import type { TenantContext } from "../../middleware/tenant";
import {
	assertCommentMentions,
	type MentionMilestone,
	type MentionPerson,
	type MentionProject,
	type MentionSearchQuery,
	searchMentionsInTx,
} from "../mention.service";
import { searchUserProfiles } from "../project";
import { type ConversationAccess, requireConversation } from "./access";

/** Hard cap on results per group, matching the project mention picker. */
const CONVERSATION_MENTION_MAX = 10;

/** Default results per group. */
const CONVERSATION_MENTION_DEFAULT = 6;

/** Search text longer than this is ignored beyond the limit. */
const MENTION_SEARCH_MAX = 100;

/** The grouped result a conversation picker renders. */
export type ConversationMentionResult = {
	users: MentionPerson[];
	projects: MentionProject[];
	milestones: MentionMilestone[];
	/** True when the picker should offer @everyone. */
	everyone: boolean;
	hasMore: {
		users: boolean;
		projects: boolean;
		milestones: boolean;
	};
};

/** The refusal for a stale or forged mention. */
function invalidMentionError(): APIError {
	return new APIError("BAD_REQUEST", {
		message:
			"One of the mentions is no longer available. Remove it and try again.",
	});
}

/**
 * Search mention candidates for one conversation.
 *
 * A project room reuses the project search, so people, projects and milestones
 * stay consistent with the rest of the app. A channel or direct chat searches
 * only its active participants.
 */
export async function searchConversationMentions(
	tenant: TenantContext,
	conversationId: string,
	query: MentionSearchQuery,
): Promise<ConversationMentionResult> {
	const limit = Math.min(
		CONVERSATION_MENTION_MAX,
		Math.max(1, query.limit || CONVERSATION_MENTION_DEFAULT),
	);
	const search = query.search.trim().slice(0, MENTION_SEARCH_MAX);

	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireConversation(tx, tenant, conversationId);
			const scope =
				access.conversation.scope === "group" ||
				access.conversation.scope === "project"
					? access.conversation.scope
					: "direct";

			/*
			 * A person mention is only valid for an active participant. The
			 * project search below is project wide, so its people are narrowed
			 * to this room before the picker sees them. Otherwise the picker
			 * offers somebody the write check will refuse.
			 */
			const activeParticipantIds = new Set(
				access.participants
					.filter(
						(participant) =>
							participant.leftAt === null &&
							participant.userId !== tenant.userId,
					)
					.map((participant) => participant.userId),
			);

			if (scope === "project" && access.conversation.projectId) {
				const result = await searchMentionsInTx(
					tx,
					tenant,
					access.conversation.projectId,
					{ search, limit },
				);

				/*
				 * Search people against the room participants directly, not by
				 * filtering the project wide list. Filtering after the fact could
				 * hide a valid participant who sorted below the project result
				 * limit.
				 */
				const people = await searchUserProfiles(
					[...activeParticipantIds],
					search,
					limit + 1,
				);

				return {
					...result,
					users: people.slice(0, limit).map((person) => ({
						userId: person.id,
						name: person.name || person.email || "Former member",
						image: person.image,
					})),
					everyone: true,
					hasMore: {
						...result.hasMore,
						users: people.length > limit,
					},
				};
			}

			const rows = await searchUserProfiles(
				[...activeParticipantIds],
				search,
				limit + 1,
			);

			const hasMore = rows.length > limit;

			return {
				users: rows.slice(0, limit).map((person) => ({
					userId: person.id,
					name: person.name || person.email || "Former member",
					image: person.image,
				})),
				projects: [],
				milestones: [],
				everyone: scope === "group",
				hasMore: {
					users: hasMore,
					projects: false,
					milestones: false,
				},
			};
		},
	);
}

/**
 * Check every mention in a message body before it is stored.
 *
 * Project room mentions are validated by the project rules. A channel or direct
 * chat has no project, so a project or milestone chip would be a dead link and
 * is rejected. A direct chat also has no meaningful @everyone.
 */
export async function assertConversationMentions(
	tx: TenantTx,
	tenant: TenantContext,
	access: ConversationAccess,
	body: unknown[],
): Promise<void> {
	const mentions = collectMentionKeys(body);

	if (mentions.length === 0) return;

	const scope = access.conversation.scope;
	const everyone = mentions.some((mention) => mention.type === "everyone");
	const projectMentions = mentions.some(
		(mention) => mention.type === "project" || mention.type === "milestone",
	);
	const userIds = [
		...new Set(
			mentions
				.filter((mention) => mention.type === "user")
				.map((mention) => mention.id),
		),
	];

	if (everyone && scope === "direct") throw invalidMentionError();

	/*
	 * People are always checked against active conversation participation,
	 * whether or not the body also carries a project or milestone chip. That
	 * keeps the rule identical to the picker and to a project free message.
	 */
	if (userIds.length > 0) {
		const participants = new Set(
			access.participants
				.filter((participant) => participant.leftAt === null)
				.map((participant) => participant.userId),
		);

		if (!userIds.every((id) => participants.has(id))) {
			throw invalidMentionError();
		}
	}

	if (projectMentions) {
		if (scope !== "project" || !access.conversation.projectId) {
			throw invalidMentionError();
		}

		// The people were already checked against room participation above.
		await assertCommentMentions(
			tx,
			tenant,
			access.conversation.projectId,
			body,
			{ skipUsers: true },
		);
	}
}
