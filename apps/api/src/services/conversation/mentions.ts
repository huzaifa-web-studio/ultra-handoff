/**
 * Conversation mention search and access checks.
 *
 * Why a conversation module: a message can mention people without a project,
 * and every scope can also mention a visible project or milestone. The search
 * and the write check have to agree on what the picker may offer, so they live
 * together.
 *
 * Rules:
 *   - a person mention must be an active participant of the conversation
 *   - everyone is available in a group channel and a project room, never in a
 *     direct chat where it would only mean the other person
 *   - projects and milestones are available in every scope, and they are
 *     checked with the project mention rules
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
	assertEnvironmentMentions,
	type EnvironmentMentionVariable,
	searchEnvironmentMentionCandidatesInTx,
} from "../environment/mentions";
import {
	assertVisibleTargetMentions,
	type MentionMilestone,
	type MentionPerson,
	type MentionProject,
	type MentionSearchQuery,
	searchVisibleMentionTargetsInTx,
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
	/** Variable keys, present only in a project room. */
	envVariables: EnvironmentMentionVariable[];
	/** True when the picker should offer @everyone. */
	everyone: boolean;
	hasMore: {
		users: boolean;
		projects: boolean;
		milestones: boolean;
		envVariables: boolean;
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
 * Every scope offers the same visible projects and milestones. Only people
 * differ: a channel, a direct chat and a project room all offer their active
 * participants, so a stored chip is always somebody the message can notify.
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
			 * A person mention is only valid for an active participant. Searching
			 * the participant ids directly, rather than filtering a project wide
			 * list, means a valid participant cannot be hidden below the result
			 * limit.
			 */
			const activeParticipantIds = access.participants
				.filter(
					(participant) =>
						participant.leftAt === null && participant.userId !== tenant.userId,
				)
				.map((participant) => participant.userId);

			const people = await searchUserProfiles(
				activeParticipantIds,
				search,
				limit + 1,
			);

			const targets = await searchVisibleMentionTargetsInTx(tx, tenant, {
				search,
				limit,
			});

			/*
			 * Environment variables belong to a project, so only a project room
			 * can offer them. A channel or direct chat still renders a stored
			 * variable chip, it just cannot create a new one.
			 */
			const projectId = access.conversation.projectId;
			const env =
				projectId === null
					? null
					: await searchEnvironmentMentionCandidatesInTx(
							tx,
							tenant,
							projectId,
							{ search, limit },
						);

			return {
				users: people.slice(0, limit).map((person) => ({
					userId: person.id,
					name: person.name || person.email || "Former member",
					image: person.image,
				})),
				projects: targets.projects,
				milestones: targets.milestones,
				envVariables: env?.variables ?? [],
				// Everyone is meaningful only where more than two people read.
				everyone: scope === "group" || scope === "project",
				hasMore: {
					users: people.length > limit,
					projects: targets.hasMore.projects,
					milestones: targets.hasMore.milestones,
					envVariables: env?.hasMore ?? false,
				},
			};
		},
	);
}

/**
 * Check every mention in a message body before it is stored.
 *
 * A person must be an active participant of the conversation. A project or
 * milestone may be mentioned in any scope, as long as the writer can open it.
 * A direct chat has no meaningful @everyone.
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
	const envMentions = mentions.some((mention) => mention.type === "env");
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
	 * A variable key only has meaning inside its project, so a variable chip is
	 * accepted in a project room and refused everywhere else. The key is then
	 * checked against the project's readable environments by the shared rule.
	 */
	if (envMentions) {
		if (scope !== "project" || access.conversation.projectId === null) {
			throw invalidMentionError();
		}

		await assertEnvironmentMentions(
			tx,
			tenant,
			access.conversation.projectId,
			body,
		);
	}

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
		// Projects and milestones are checked by visibility, not by the room.
		// A channel or direct chat may mention anything its writer can open.
		await assertVisibleTargetMentions(tx, tenant, body);
	}
}
