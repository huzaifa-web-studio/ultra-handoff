/**
 * The workspace presence snapshot.
 *
 * Why a snapshot at all: every avatar needs the same answer ("is this person
 * online, and when were they last here"). Asking per avatar would be one request
 * per face. One small read per workspace, cached for a few seconds, is enough
 * for the whole page, and every later change arrives over the realtime stream.
 *
 * The response is a merge of two sources:
 *   - Postgres rows: last seen, survives restarts
 *   - Redis heartbeats: online right now, expires on its own
 *
 * A person who is online but has no row yet (first ever connect, write still in
 * flight) is still reported as online, so the dot cannot lag a fresh sign in.
 *
 * Cache rule: a short TTL, and a transition drops it. `lastSeenAt` is minute
 * granularity, and online transitions already reach the browser by push, so a
 * cold cache buys nothing; but a person who just arrived must not be missing
 * from a snapshot served from a five second old cache that the same client
 * also missed. Only real transitions invalidate, never a heartbeat, so the
 * cache stays warm under normal traffic.
 *
 * Used by: routes/presence.ts.
 */

import { getRedis } from "../../lib/redis";
import type { TenantContext } from "../../middleware/tenant";
import { listLastSeen } from "./repo";
import { readHeartbeats } from "./store";
import type { PresenceEntry, WorkspacePresence } from "./types";

/** How long one merged snapshot is reused, in seconds. */
const SNAPSHOT_TTL_SECONDS = 5;

/** Redis key for one workspace's cached snapshot. */
function snapshotKey(organizationId: string): string {
	return `presence:snapshot:${organizationId}`;
}

/** Read the cached snapshot, or null on a miss or a Redis error. */
async function readCache(
	organizationId: string,
): Promise<WorkspacePresence | null> {
	try {
		const raw = await getRedis().get(snapshotKey(organizationId));

		if (!raw) return null;

		const parsed = JSON.parse(raw) as unknown;

		if (!parsed || typeof parsed !== "object") return null;
		if (!Array.isArray((parsed as WorkspacePresence).users)) return null;

		return parsed as WorkspacePresence;
	} catch {
		return null;
	}
}

/** Store one snapshot. A failure only costs the next caller a query. */
async function writeCache(
	organizationId: string,
	value: WorkspacePresence,
): Promise<void> {
	try {
		await getRedis().set(
			snapshotKey(organizationId),
			JSON.stringify(value),
			"EX",
			SNAPSHOT_TTL_SECONDS,
		);
	} catch {
		// Cache is optional.
	}
}

/**
 * Drop the cached snapshot after a transition.
 *
 * Why: a person who just came online must not be missing from a snapshot served
 * from a five second old cache, because that client also missed the event. Only
 * real transitions call this, never a heartbeat, so the cost is one DEL per
 * person arriving or leaving.
 */
export async function clearPresenceSnapshot(
	organizationId: string,
): Promise<void> {
	try {
		await getRedis().del(snapshotKey(organizationId));
	} catch {
		// The TTL still bounds the staleness.
	}
}

/**
 * Merge stored rows with live heartbeats.
 *
 * Rows that are currently online are marked from the heartbeat map. Heartbeats
 * with no row fall back to the heartbeat timestamp for `lastSeenAt`, so a brand
 * new connection is complete rather than a row with a null date.
 *
 * Exported for the unit test: this is the only pure decision in the snapshot
 * path, and getting the union wrong is what makes a dot disappear or linger.
 */
export function mergePresence(
	rows: { userId: string; lastSeenAt: string }[],
	online: Map<string, number>,
): PresenceEntry[] {
	const seen = new Set<string>();
	const users: PresenceEntry[] = [];

	for (const row of rows) {
		seen.add(row.userId);
		users.push({
			userId: row.userId,
			online: online.has(row.userId),
			lastSeenAt: row.lastSeenAt,
		});
	}

	for (const [userId, at] of online) {
		if (seen.has(userId)) continue;

		users.push({
			userId,
			online: true,
			lastSeenAt: new Date(at).toISOString(),
		});
	}

	return users;
}

/** Read the workspace presence, from cache when it is warm. */
export async function getWorkspacePresence(
	tenant: TenantContext,
): Promise<WorkspacePresence> {
	const cached = await readCache(tenant.organizationId);

	if (cached) return cached;

	// The two reads are independent, so they run together.
	const [rows, online] = await Promise.all([
		listLastSeen(tenant.organizationId, tenant.userId),
		readHeartbeats(tenant.organizationId),
	]);

	const value: WorkspacePresence = {
		users: mergePresence(rows, online),
	};

	await writeCache(tenant.organizationId, value);

	return value;
}
