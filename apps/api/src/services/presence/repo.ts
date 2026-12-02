/**
 * Presence persistence.
 *
 * Why a separate module from the Redis heartbeat: these are two different
 * guarantees. Redis answers "is this person in the app right now" and can
 * forget everything on a flush. Postgres answers "when was this person last
 * around" and must survive a restart. Keeping the two writes apart makes that
 * difference explicit.
 *
 * Every query runs through `withTenant`, so row level security is what scopes
 * the workspace. The service never receives `adminDb`, matching every other
 * business table in the repo.
 *
 * Used by: services/presence (touch, snapshot) and the member removal path.
 */

import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";

import { userPresence } from "../../db/schema";
import { withTenant } from "../../db/tenant";

/** One stored row, already shaped for the wire. */
export type StoredPresence = {
	userId: string;
	lastSeenAt: string;
};

/**
 * Upsert one person's last seen moment.
 *
 * The unique `(organization_id, user_id)` index is the conflict target, so a
 * reconnect, a retried heartbeat and a second tab cannot create two rows.
 */
export async function writeLastSeen(
	organizationId: string,
	userId: string,
	at = new Date(),
): Promise<void> {
	await withTenant({ organizationId, userId }, (tx) =>
		tx
			.insert(userPresence)
			.values({
				id: randomUUID(),
				organizationId,
				userId,
				lastSeenAt: at,
			})
			.onConflictDoUpdate({
				target: [userPresence.organizationId, userPresence.userId],
				set: { lastSeenAt: at },
			}),
	);
}

/** Every last seen row in one workspace. */
export async function listLastSeen(
	organizationId: string,
	viewerId: string,
): Promise<StoredPresence[]> {
	return withTenant({ organizationId, userId: viewerId }, async (tx) => {
		const rows = await tx
			.select({
				userId: userPresence.userId,
				lastSeenAt: userPresence.lastSeenAt,
			})
			.from(userPresence)
			.where(eq(userPresence.organizationId, organizationId));

		return rows.map((row) => ({
			userId: row.userId,
			lastSeenAt: row.lastSeenAt.toISOString(),
		}));
	});
}

/**
 * Forget one person in one workspace.
 *
 * Called when a membership is removed, so a former member cannot keep a stale
 * "last seen" row or appear in the workspace snapshot. Deleting the account is
 * handled by the foreign key cascade instead.
 */
export async function deleteLastSeen(
	organizationId: string,
	userId: string,
	actorId: string,
): Promise<void> {
	await withTenant({ organizationId, userId: actorId }, (tx) =>
		tx
			.delete(userPresence)
			.where(
				and(
					eq(userPresence.organizationId, organizationId),
					eq(userPresence.userId, userId),
				),
			),
	);
}
