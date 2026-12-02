/**
 * Channel settings.
 *
 * Rename, topic, visibility and archive. Every action is owner only, and an
 * archived channel is read only until it is restored. A channel is never hard
 * deleted, so the message history stays intact.
 *
 * Used by: `routes/channels/`.
 */

import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";

import { conversation } from "../../../db/schema";
import { withTenant } from "../../../db/tenant";
import {
	normalizeAvatarColor,
	normalizeAvatarEmoji,
	normalizeAvatarIcon,
	normalizeAvatarKind,
} from "../../../lib/identity";
import type { TenantContext } from "../../../middleware/tenant";
import { deletePreviousChannelImage } from "../../upload.service";
import { requireGroupOwner } from "../access";
import type { UpdateChannelInput } from "../types";
import type { ChannelResult } from "./create";
import { assertTitleAvailable, loadChannelSummary } from "./shared";
import {
	isUniqueViolation,
	normalizeChannelDescription,
	normalizeChannelImage,
	normalizeChannelTitle,
	normalizeVisibility,
} from "./validate";

/** The settings fields that actually changed. */
export type UpdateChannelResult = ChannelResult & {
	changed: ("title" | "description" | "visibility" | "appearance")[];
};

/** Change the name, topic, visibility or appearance of a channel. */
export async function updateChannel(
	tenant: TenantContext,
	conversationId: string,
	input: UpdateChannelInput,
): Promise<UpdateChannelResult> {
	const title =
		input.title === undefined ? undefined : normalizeChannelTitle(input.title);
	const description =
		input.description === undefined
			? undefined
			: normalizeChannelDescription(input.description);
	const visibility =
		input.visibility === undefined
			? undefined
			: normalizeVisibility(input.visibility);
	const image =
		input.image === undefined
			? undefined
			: normalizeChannelImage(input.image, tenant.organizationId);
	const avatarKind =
		input.avatarKind === undefined
			? undefined
			: normalizeAvatarKind(input.avatarKind);
	const avatarIcon =
		input.avatarIcon === undefined
			? undefined
			: normalizeAvatarIcon(input.avatarIcon);
	const avatarEmoji =
		input.avatarEmoji === undefined
			? undefined
			: normalizeAvatarEmoji(input.avatarEmoji);
	const avatarColor =
		input.avatarColor === undefined
			? undefined
			: normalizeAvatarColor(input.avatarColor);

	if (
		title === undefined &&
		description === undefined &&
		visibility === undefined &&
		image === undefined &&
		avatarKind === undefined &&
		avatarIcon === undefined &&
		avatarEmoji === undefined &&
		avatarColor === undefined
	) {
		throw new APIError("BAD_REQUEST", {
			message: "There is nothing to change.",
		});
	}

	// Captured inside the transaction, cleaned up after it commits. A failed
	// storage delete must not undo a saved appearance.
	let previousImage: string | null = null;

	const result = await withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireGroupOwner(tx, tenant, conversationId);

			if (access.conversation.archivedAt !== null) {
				throw new APIError("BAD_REQUEST", {
					message: "Restore the channel before changing its settings.",
				});
			}

			const changed: UpdateChannelResult["changed"] = [];
			const titleChanged =
				title !== undefined && title !== access.conversation.title;
			const visibilityChanged =
				visibility !== undefined &&
				visibility !== access.conversation.visibility;

			/*
			 * The uniqueness key is (name, visibility). A rename, a visibility
			 * change, or both in one request all have to be checked against the
			 * visibility the channel will have afterwards, not the one it has
			 * now.
			 */
			if (titleChanged || visibilityChanged) {
				await assertTitleAvailable(
					tx,
					tenant.organizationId,
					title ?? access.conversation.title ?? "",
					visibility ?? access.conversation.visibility,
					conversationId,
				);
			}

			if (titleChanged) {
				changed.push("title");
			}

			if (
				description !== undefined &&
				description !== access.conversation.description
			) {
				changed.push("description");
			}

			if (visibilityChanged) {
				changed.push("visibility");
			}

			const imageChanged =
				image !== undefined && image !== access.conversation.image;
			const appearanceChanged =
				(avatarKind !== undefined &&
					avatarKind !== access.conversation.avatarKind) ||
				(avatarIcon !== undefined &&
					avatarIcon !== access.conversation.avatarIcon) ||
				(avatarEmoji !== undefined &&
					avatarEmoji !== access.conversation.avatarEmoji) ||
				(avatarColor !== undefined &&
					avatarColor !== access.conversation.avatarColor) ||
				imageChanged;

			if (appearanceChanged) {
				changed.push("appearance");
			}

			// Only delete the old object when the image itself was replaced or
			// cleared. Switching to an icon keeps it for a later switch back.
			if (imageChanged && access.conversation.image) {
				previousImage = access.conversation.image;
			}

			if (changed.length > 0) {
				try {
					await tx
						.update(conversation)
						.set({
							...(title !== undefined ? { title } : {}),
							...(description !== undefined ? { description } : {}),
							...(visibility !== undefined ? { visibility } : {}),
							...(image !== undefined ? { image } : {}),
							...(avatarKind !== undefined ? { avatarKind } : {}),
							...(avatarIcon !== undefined ? { avatarIcon } : {}),
							...(avatarEmoji !== undefined ? { avatarEmoji } : {}),
							...(avatarColor !== undefined ? { avatarColor } : {}),
						})
						.where(
							and(
								eq(conversation.organizationId, tenant.organizationId),
								eq(conversation.id, conversationId),
							),
						);
				} catch (error) {
					if (isUniqueViolation(error, "conversation_org_group_title_idx")) {
						throw new APIError("BAD_REQUEST", {
							message: "A channel with that name already exists.",
						});
					}

					throw error;
				}
			}

			const result = await loadChannelSummary(tx, tenant, conversationId);

			return {
				conversation: result.summary,
				participantIds: result.participantIds,
				changed,
			};
		},
	);

	if (previousImage) {
		await deletePreviousChannelImage(tenant.organizationId, previousImage);
	}

	return result;
}

/**
 * Archive or restore a channel.
 *
 * Archiving hides it from the sidebar and blocks new messages. Restoring brings
 * it back with the same members and history.
 */
export async function setChannelArchived(
	tenant: TenantContext,
	conversationId: string,
	archived: boolean,
): Promise<ChannelResult> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			const access = await requireGroupOwner(tx, tenant, conversationId);

			/*
			 * Restoring brings the row back under the partial unique index. The
			 * name may have been reused while the channel was archived, so check
			 * before the update and translate the race guard below into the same
			 * sentence.
			 */
			if (!archived && access.conversation.archivedAt !== null) {
				await assertTitleAvailable(
					tx,
					tenant.organizationId,
					access.conversation.title ?? "",
					access.conversation.visibility,
					conversationId,
				);
			}

			try {
				await tx
					.update(conversation)
					.set({ archivedAt: archived ? new Date() : null })
					.where(
						and(
							eq(conversation.organizationId, tenant.organizationId),
							eq(conversation.id, conversationId),
						),
					);
			} catch (error) {
				if (isUniqueViolation(error, "conversation_org_group_title_idx")) {
					throw new APIError("BAD_REQUEST", {
						message:
							"That channel name was reused while this channel was archived. Rename the other channel first.",
					});
				}

				throw error;
			}

			const result = await loadChannelSummary(tx, tenant, conversationId);

			return {
				conversation: result.summary,
				participantIds: result.participantIds,
			};
		},
	);
}
