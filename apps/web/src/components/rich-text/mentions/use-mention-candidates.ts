"use client";

/**
 * Mention candidate search shared by every rich text surface.
 *
 * Why one hook: a comment is scoped to a project and a message is scoped to a
 * conversation. The editor should not carry two candidate sources and a branch.
 * This hook asks the right endpoint and returns the same grouped shape, with an
 * `everyone` flag that only the conversation endpoint can turn on.
 *
 * Used by: `comment-editor.tsx`.
 */

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";

export type MentionPerson = {
	userId: string;
	name: string;
	image: string | null;
};

export type MentionProject = {
	id: string;
	name: string;
	slug: string;
	/** Project logo, shown in the picker and on the chip. */
	logo: string | null;
	avatarKind: string;
	avatarIcon: string | null;
	avatarEmoji: string | null;
	avatarColor: string | null;
};

export type MentionMilestone = {
	id: string;
	title: string;
	projectId: string;
	projectName: string;
	projectSlug: string;
	/** Parent project logo, shown in the picker and on the chip. */
	projectLogo: string | null;
	avatarKind: string;
	avatarIcon: string | null;
	avatarEmoji: string | null;
	avatarColor: string | null;
};

/** One environment variable key the writer may mention. */
export type MentionVariable = {
	key: string;
	projectId: string;
	projectSlug: string;
	environmentCount: number;
	hasValue: boolean;
	hasUnset: boolean;
	restricted: boolean;
	note: string | null;
	updatedAt: string;
};

export type MentionCandidates = {
	users: MentionPerson[];
	projects: MentionProject[];
	milestones: MentionMilestone[];
	/** Variable keys. Empty for a surface with no project. */
	envVariables: MentionVariable[];
	/** True when the picker should offer @everyone. */
	everyone: boolean;
	hasMore: {
		users: boolean;
		projects: boolean;
		milestones: boolean;
		envVariables: boolean;
	};
};

/** A 403 or 404 is a permission or existence answer, not a transient failure. */
function retryMentionQuery(failureCount: number, error: unknown): boolean {
	if (
		error instanceof ApiRequestError &&
		(error.status === 403 || error.status === 404)
	) {
		return false;
	}

	return failureCount < 2;
}

/** Search the project mention route. */
async function fetchProjectMentions(
	orgSlug: string,
	projectId: string,
	search: string,
	limit = 6,
): Promise<MentionCandidates> {
	const response = await api.orgs({ orgSlug }).mentions.get({
		query: {
			projectId,
			limit: String(limit),
			...(search ? { search } : {}),
		},
	});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load mention suggestions."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load mention suggestions.", 0);
	}

	return { ...response.data, everyone: false };
}

/** Search the conversation mention route. */
async function fetchConversationMentions(
	orgSlug: string,
	conversationId: string,
	search: string,
	limit = 6,
): Promise<MentionCandidates> {
	const response = await api
		.orgs({ orgSlug })
		.conversations({ conversationId })
		.mentions.get({
			query: {
				limit: String(limit),
				...(search ? { search } : {}),
			},
		});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not load mention suggestions."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not load mention suggestions.", 0);
	}

	return response.data;
}

/**
 * Read the candidates for one editor.
 *
 * Both queries are declared unconditionally because hooks cannot be called
 * conditionally. Only the one that matches the context is enabled, so the other
 * never issues a request.
 */
export function useMentionCandidates(input: {
	orgSlug: string;
	projectId?: string;
	conversationId?: string;
	search: string;
	enabled: boolean;
}) {
	const { orgSlug, projectId, conversationId, search, enabled } = input;

	const projectQuery = useQuery({
		queryKey: [
			"organization",
			orgSlug,
			"mentions",
			"project",
			projectId ?? "",
			search,
		] as const,
		queryFn: () => fetchProjectMentions(orgSlug, projectId ?? "", search),
		enabled:
			enabled && Boolean(orgSlug) && Boolean(projectId) && !conversationId,
		placeholderData: keepPreviousData,
		staleTime: 15_000,
		retry: retryMentionQuery,
	});

	const conversationQuery = useQuery({
		queryKey: [
			"organization",
			orgSlug,
			"mentions",
			"conversation",
			conversationId ?? "",
			search,
		] as const,
		queryFn: () =>
			fetchConversationMentions(orgSlug, conversationId ?? "", search),
		enabled: enabled && Boolean(orgSlug) && Boolean(conversationId),
		placeholderData: keepPreviousData,
		staleTime: 15_000,
		retry: retryMentionQuery,
	});

	return conversationId ? conversationQuery : projectQuery;
}
