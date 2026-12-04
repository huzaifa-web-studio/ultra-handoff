/**
 * Milestone creation.
 *
 * Why this file: creating a milestone writes the row, its assignees, its first
 * status period and its first activity rows together. Keeping the whole write
 * in one transaction is what makes a half-created milestone impossible.
 *
 * `insertMilestone` is exported separately because turning a change request
 * into a milestone has to create the milestone and mark the request moved in
 * the same transaction. Both paths therefore validate and write a milestone the
 * same way.
 *
 * Used by: `routes/milestones.ts` and `change-request/`.
 */

import { randomUUID } from "node:crypto";

import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";

import {
	milestoneStatusAcceptsNote,
	milestoneStatusNeedsNote,
	validateMilestoneDate,
	validateMilestoneDateRange,
	validateMilestoneEstimate,
	validateMilestoneNote,
	validateMilestonePhaseNumber,
	validateMilestoneStatus,
	validateMilestoneTitle,
	validateMilestoneVersion,
} from "../../auth/milestone-permissions";
import { milestone } from "../../db/schema";
import { type TenantTx, withTenant } from "../../db/tenant";
import {
	defaultMilestoneBranch,
	generateMilestoneReference,
} from "../../lib/milestone-identity";
import { sanitizeRichText } from "../../lib/rich-text";
import type { TenantContext } from "../../middleware/tenant";
import { queueDocumentPreviews } from "../link-preview.service";
import { assertCommentMentions } from "../mention.service";
import { resolveMentionMedia } from "../mention-media.service";
import { createPhaseRoundEntry } from "../milestone/scope";
import { replaceMilestoneTags } from "../milestone/tags";
import { openStatusPeriod } from "../milestone-phase.service";
import {
	createNotifications,
	type NotificationCandidate,
} from "../notification.service";
import { isUniqueViolation, type ProjectAccess } from "../project";
import { assertWritable, requireProject } from "./access";
import {
	loadAssignees,
	replaceAssignees,
	resolveAssigneeMemberIds,
} from "./assignees";
import { loadDetail, mentionedUserIds } from "./payload";
import { recordMilestoneEvents } from "./timeline";
import type { CreateMilestoneInput, MilestoneWriteResult } from "./types";

/**
 * Generate a reference that is not already used in this workspace.
 *
 * The database unique index is the real guard. This pre-check avoids a failed
 * transaction in the overwhelmingly normal case and keeps the retry loop in
 * `createMilestone` for the rare race between two inserts.
 */
async function allocateReference(
	tx: TenantTx,
	tenant: TenantContext,
	projectName: string,
	projectSlug: string,
): Promise<string> {
	for (let attempt = 0; attempt < 10; attempt += 1) {
		const candidate = generateMilestoneReference(projectName, projectSlug);

		const [existing] = await tx
			.select({ id: milestone.id })
			.from(milestone)
			.where(
				and(
					eq(milestone.organizationId, tenant.organizationId),
					eq(milestone.reference, candidate),
				),
			)
			.limit(1);

		if (!existing) return candidate;
	}

	throw new APIError("BAD_REQUEST", {
		message: "Could not generate a unique milestone reference. Try again.",
	});
}

/**
 * Insert one milestone inside an existing transaction.
 *
 * Why exported and separate from `createMilestone`: turning a change request
 * into a milestone has to create the milestone and mark the request moved in
 * the same transaction, otherwise a failure between the two leaves a milestone
 * nobody asked for. Sharing this helper means both paths validate and write a
 * milestone the same way.
 *
 * `trustedBody` skips the mention access check for a body that was already
 * validated when it was stored, which is what the move flow passes. A mention
 * of someone who left the project must not block an otherwise valid move.
 */
export async function insertMilestone(
	tx: TenantTx,
	tenant: TenantContext,
	access: ProjectAccess,
	projectId: string,
	input: CreateMilestoneInput,
	options: { trustedBody?: boolean } = {},
): Promise<MilestoneWriteResult> {
	const title = validateMilestoneTitle(input.title);
	const status = input.status ? validateMilestoneStatus(input.status) : "todo";
	const startDate = validateMilestoneDate(input.startDate, "The start date");
	const dueDate = validateMilestoneDate(input.dueDate, "The due date");

	validateMilestoneDateRange(startDate, dueDate);

	const estimateMinutes = validateMilestoneEstimate(input.estimateMinutes);
	const phaseNumber = validateMilestonePhaseNumber(input.phaseNumber);
	const version = validateMilestoneVersion(input.version);
	const description = sanitizeRichText(input.description);
	const statusNote = validateMilestoneNote(
		input.statusNote,
		status === "cancelled" ? "The cancellation reason" : "The blocked reason",
	);
	const milestoneId = randomUUID();
	const reference = await allocateReference(
		tx,
		tenant,
		access.row.name,
		access.row.slug,
	);
	const branchName = defaultMilestoneBranch(reference);

	// A milestone created already blocked still needs a reason. The rule is
	// about the status, not about which endpoint set it.
	if (milestoneStatusNeedsNote(status) && !statusNote) {
		throw new APIError("BAD_REQUEST", {
			message: "Say why this milestone is blocked.",
		});
	}

	if (!options.trustedBody) {
		await assertCommentMentions(tx, tenant, projectId, description.value);
	}

	// Store the current avatar or logo on every mention chip, including a
	// trusted body copied from an earlier surface.
	const resolvedDescription = await resolveMentionMedia(
		tx,
		tenant,
		description.value,
		projectId,
	);

	// Resolve assignees before the insert, so a bad assignee fails the whole
	// request instead of leaving a milestone behind.
	const memberIds = input.assigneeUserIds
		? await resolveAssigneeMemberIds(
				tx,
				tenant,
				projectId,
				input.assigneeUserIds,
			)
		: [];

	await tx.insert(milestone).values({
		id: milestoneId,
		organizationId: tenant.organizationId,
		projectId,
		title,
		reference,
		branchName,
		phaseNumber,
		version,
		status,
		description: resolvedDescription,
		descriptionText: description.text,
		startDate,
		dueDate,
		estimateMinutes,
		completedAt: status === "done" ? new Date() : null,
		createdBy: tenant.userId,
		updatedBy: tenant.userId,
	});

	await replaceAssignees(tx, tenant, milestoneId, memberIds);

	// Tags are a set on the milestone, so a create can start with any catalog
	// entry already attached. The helper verifies every id belongs to the
	// project before it writes.
	if (input.tagIds !== undefined) {
		await replaceMilestoneTags(
			tx,
			tenant,
			projectId,
			milestoneId,
			input.tagIds,
		);
	}

	// Every milestone starts with an open period, so its first phase can be
	// measured from the same point the rest of the timeline starts.
	const period = await openStatusPeriod(tx, tenant, {
		projectId,
		milestoneId,
		status,
		note: statusNote,
	});

	// A milestone created directly in testing or review owns the first round
	// for that visit, exactly as a status change would have created it.
	if (status === "in_testing" || status === "in_review") {
		await createPhaseRoundEntry(tx, tenant, {
			projectId,
			milestoneId,
			kind: status === "in_testing" ? "test" : "review",
			statusPeriodId: period.id,
		});
	}

	// A milestone that starts blocked or cancelled keeps its reason on the
	// timeline, so a reader is not left asking why work stopped on day one.
	if (statusNote && milestoneStatusAcceptsNote(status)) {
		await recordMilestoneEvents(tx, tenant, milestoneId, [
			{ type: "status", from: null, to: status, note: statusNote },
		]);
	}

	const detail = await loadDetail(tx, tenant, projectId, milestoneId, access);
	const assigned =
		(await loadAssignees(tx, tenant, [milestoneId])).get(milestoneId) ?? [];
	const noticeByUser = new Map<string, "mention" | "milestone_assigned">();

	for (const userId of mentionedUserIds(description.value)) {
		noticeByUser.set(userId, "mention");
	}

	for (const assignee of assigned) {
		if (!noticeByUser.has(assignee.userId)) {
			noticeByUser.set(assignee.userId, "milestone_assigned");
		}
	}

	const projectView = {
		id: access.row.id,
		name: access.row.name,
		slug: access.row.slug,
	};
	const milestoneView = { id: milestoneId, title };

	const notifications = await createNotifications(
		tx,
		tenant,
		[...noticeByUser.entries()]
			.filter(([userId]) => userId !== tenant.userId)
			.map(
				([recipientUserId, type]): NotificationCandidate => ({
					recipientUserId,
					actorUserId: tenant.userId,
					type,
					dedupeKey:
						type === "mention"
							? `mention:milestone:${milestoneId}:${recipientUserId}:initial`
							: `assign:milestone:${milestoneId}:${recipientUserId}:initial`,
					project: projectView,
					milestone: milestoneView,
				}),
			),
	);

	return { ...detail, notifications };
}

/** Create a milestone, optionally with its first assignees. */
export async function createMilestone(
	tenant: TenantContext,
	projectId: string,
	input: CreateMilestoneInput,
): Promise<MilestoneWriteResult> {
	/*
	 * A reference collision is astronomically unlikely with 33 million values,
	 * but two concurrent creates can still race past the pre-check. Retrying
	 * the whole transaction is safe: the failed attempt rolled back every
	 * write, including its notifications.
	 */
	let result: MilestoneWriteResult | null = null;

	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			result = await withTenant(
				{ organizationId: tenant.organizationId, userId: tenant.userId },
				async (tx) => {
					const access = await requireProject(tx, tenant, projectId);
					assertWritable(tenant, access);

					return insertMilestone(tx, tenant, access, projectId, input);
				},
			);
			break;
		} catch (error) {
			if (
				isUniqueViolation(error, "milestone_organization_reference_idx") &&
				attempt < 2
			) {
				continue;
			}

			throw error;
		}
	}

	if (!result) {
		throw new APIError("BAD_REQUEST", {
			message: "Could not create the milestone. Try again.",
		});
	}

	// Enrichment only. A queue or Redis failure must never fail the save, so
	// this runs after the transaction commits and its rejection is swallowed.
	void queueDocumentPreviews(tenant, result.milestone.description).catch(
		() => undefined,
	);

	return result;
}
