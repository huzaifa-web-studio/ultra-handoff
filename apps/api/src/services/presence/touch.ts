/**
 * Presence transitions, throttles and the offline grace window.
 *
 * Why this file exists: the socket layer knows when a frame arrives and when a
 * socket closes, but it must not know how often to write Postgres, when a
 * person counts as gone, or that a second tab means "still here". All of that
 * policy lives here so the gateway stays a transport.
 *
 * Costs, on purpose:
 *   - Redis heartbeat at most once per 45s per person
 *   - Postgres last seen at most once per 5 minutes per person, plus the exact
 *     moment on the last socket closing
 *   - one realtime frame per transition, never per heartbeat
 *
 * A person can have several tabs and several API replicas. The local registry
 * answers "does this process still hold a socket", the Redis heartbeat answers
 * "does any process". Both are consulted before anybody is called offline, so a
 * refresh or a second tab cannot flicker the dot.
 *
 * Used by: realtime/gateway/open.ts, message.ts, connections.ts and index.ts.
 */

import { publishOrganizationEvent } from "../../realtime/bus";
import { realtimeRegistry } from "../../realtime/registry";
import { writeLastSeen } from "./repo";
import { clearPresenceSnapshot } from "./snapshot";
import {
	clearHeartbeat,
	clearHeartbeatIfUnchanged,
	readHeartbeat,
	refreshHeartbeat,
	writeHeartbeat,
} from "./store";
import type { PresenceChangedPayload } from "./types";

/** Usually the client ping interval is 20s, so this is every other ping. */
const REDIS_WRITE_INTERVAL_MS = 45_000;

/** Last seen is minute granularity; a five minute write is plenty. */
const DB_WRITE_INTERVAL_MS = 5 * 60_000;

/**
 * How long a close waits before it is allowed to call somebody offline.
 *
 * A reload closes and reopens the socket in about a second, and the browser
 * client keeps a released socket for 1.5s. A short grace removes that flicker
 * without making a real close feel delayed.
 */
const OFFLINE_GRACE_MS = 20_000;

/**
 * How long to keep re-checking while another replica still holds the person.
 *
 * Bounded so a leaked heartbeat cannot keep one timer alive forever. After the
 * last re-check the client snapshot (refreshed every few minutes) is the safety
 * net, and the heartbeat expiry has already stopped the dot on its own.
 */
const OFFLINE_RECHECK_MS = 30_000;
const MAX_RECHECKS = 4;

/** One key per person per workspace. */
function keyOf(organizationId: string, userId: string): string {
	return `${organizationId}:${userId}`;
}

/** When this process last wrote each person's Redis heartbeat. */
const lastRedisAt = new Map<string, number>();

/** When this process last wrote each person's Postgres last seen. */
const lastDbAt = new Map<string, number>();

/** Pending offline timers, so a reconnect can cancel one. */
const offlineTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Re-checks left for a person who is still connected on another replica. */
const rechecksLeft = new Map<string, number>();

/** Cancel a pending offline settle for one person. */
function cancelOffline(key: string): void {
	const timer = offlineTimers.get(key);

	if (timer) {
		clearTimeout(timer);
		offlineTimers.delete(key);
	}

	rechecksLeft.delete(key);
}

/**
 * Persist last seen, at most once per interval.
 *
 * The map is updated before the await, so ten concurrent pings cannot all pass
 * the guard and queue ten writes.
 */
function writeLastSeenThrottled(
	organizationId: string,
	userId: string,
	at: number,
): void {
	const key = keyOf(organizationId, userId);
	const previous = lastDbAt.get(key) ?? 0;

	if (at - previous < DB_WRITE_INTERVAL_MS) return;

	lastDbAt.set(key, at);

	void writeLastSeen(organizationId, userId, new Date(at)).catch(() => {
		// A failed write only loses one coarse timestamp. The next one retries.
	});
}

/** Publish one presence frame to the whole workspace. */
function publishPresence(
	organizationId: string,
	userId: string,
	online: boolean,
	at: number,
): void {
	const payload: PresenceChangedPayload = {
		userId,
		online,
		lastSeenAt: new Date(at).toISOString(),
	};

	// A new arrival or departure must not be hidden by a warm snapshot cache.
	void clearPresenceSnapshot(organizationId);

	void publishOrganizationEvent(
		organizationId,
		"presence.changed",
		payload,
	).catch(() => undefined);
}

/** Drop stale throttle entries so a long lived process does not grow. */
function pruneThrottles(now: number): void {
	if (lastDbAt.size <= 512) return;

	for (const [key, at] of lastDbAt) {
		if (now - at > DB_WRITE_INTERVAL_MS * 4) lastDbAt.delete(key);
	}

	for (const [key, at] of lastRedisAt) {
		if (now - at > REDIS_WRITE_INTERVAL_MS * 8) lastRedisAt.delete(key);
	}
}

/**
 * A personal socket opened.
 *
 * Called after the connection is registered, so the registry already counts it.
 * An `online` frame is only published on a real transition, not for every extra
 * tab.
 */
export function presenceConnected(
	organizationId: string,
	userId: string,
): void {
	const key = keyOf(organizationId, userId);
	const now = Date.now();

	cancelOffline(key);
	pruneThrottles(now);

	lastRedisAt.set(key, now);
	void writeHeartbeat(organizationId, userId, now);
	writeLastSeenThrottled(organizationId, userId, now);

	// The registry already contains this socket. More than one means another
	// tab is open, and that tab already published the transition.
	if (realtimeRegistry.presenceConnections(organizationId, userId).length > 1) {
		return;
	}

	publishPresence(organizationId, userId, true, now);
}

/**
 * Any inbound frame from a personal socket.
 *
 * This is the only recurring work presence does. It rides the heartbeat the
 * browser already sends, so presence adds no frames and no timers to the client.
 */
export function presenceHeartbeat(
	organizationId: string,
	userId: string,
): void {
	const key = keyOf(organizationId, userId);
	const now = Date.now();

	const lastRedis = lastRedisAt.get(key) ?? 0;

	if (now - lastRedis >= REDIS_WRITE_INTERVAL_MS) {
		lastRedisAt.set(key, now);
		void reassertOnline(organizationId, userId, now);
	}

	writeLastSeenThrottled(organizationId, userId, now);
}

/**
 * Refresh the heartbeat, and recover if it had disappeared.
 *
 * Why: a socket is proof of life that outlives a single Redis value. If the
 * entry was cleared by another replica that went offline a moment too early, by
 * a flush, or by a write that failed at connect time, this live socket puts the
 * person back and tells the workspace. Without this, the wrong offline state
 * would persist until the next snapshot.
 *
 * The refresh is atomic (see store.ts), so a concurrent settle can never land
 * between the check and the write.
 */
async function reassertOnline(
	organizationId: string,
	userId: string,
	at: number,
): Promise<void> {
	const wasOnline = await refreshHeartbeat(organizationId, userId, at);

	if (wasOnline) return;

	publishPresence(organizationId, userId, true, at);
}

/**
 * A personal socket closed.
 *
 * Must be called after the connection is removed from the registry, otherwise
 * this socket would count as its own witness and the person would never go
 * offline.
 */
export function presenceDisconnected(
	organizationId: string,
	userId: string,
): void {
	const key = keyOf(organizationId, userId);

	// Another tab on this process keeps the person online.
	if (realtimeRegistry.presenceConnections(organizationId, userId).length > 0) {
		return;
	}

	// A reconnect during the grace window cancels this timer.
	if (offlineTimers.has(key)) return;

	const timer = setTimeout(() => {
		offlineTimers.delete(key);
		void settleOffline(organizationId, userId);
	}, OFFLINE_GRACE_MS);

	timer.unref();

	offlineTimers.set(key, timer);
}

/**
 * Decide whether one person is really gone.
 *
 * Three answers are possible:
 *   - a socket reappeared here: do nothing
 *   - another replica refreshed the heartbeat after our last write: still
 *     online, check again shortly
 *   - nobody refreshed it: clear the live flag, store last seen, tell the
 *     workspace
 */
async function settleOffline(
	organizationId: string,
	userId: string,
): Promise<void> {
	const key = keyOf(organizationId, userId);

	if (realtimeRegistry.presenceConnections(organizationId, userId).length > 0) {
		return;
	}

	const heartbeat = await readHeartbeat(organizationId, userId);
	const own = lastRedisAt.get(key) ?? 0;

	// A newer value than our own write proves another process is still holding
	// a socket for this person.
	if (heartbeat !== null && heartbeat > own) {
		const left = rechecksLeft.get(key) ?? MAX_RECHECKS;

		if (left <= 0) {
			rechecksLeft.delete(key);
			return;
		}

		rechecksLeft.set(key, left - 1);

		const timer = setTimeout(() => {
			offlineTimers.delete(key);
			void settleOffline(organizationId, userId);
		}, OFFLINE_RECHECK_MS);

		timer.unref();
		offlineTimers.set(key, timer);

		return;
	}

	rechecksLeft.delete(key);

	/*
	 * Delete only the value we read. A second replica that refreshes between
	 * the read and the delete proves the person is still connected, and taking
	 * them offline would be a lie that only the next snapshot could fix.
	 */
	if (heartbeat !== null) {
		const cleared = await clearHeartbeatIfUnchanged(
			organizationId,
			userId,
			heartbeat,
		);

		if (cleared === null) return;
	} else {
		await clearHeartbeat(organizationId, userId);
	}

	lastRedisAt.delete(key);

	const now = Date.now();

	lastDbAt.set(key, now);

	await writeLastSeen(organizationId, userId, new Date(now)).catch(
		() => undefined,
	);

	publishPresence(organizationId, userId, false, now);
}

/**
 * Forget one person entirely.
 *
 * Used when a membership is removed: the dot must disappear and a stale last
 * seen row must not outlive the membership. Never throws, because a presence
 * cleanup cannot fail a removal that already succeeded.
 */
export async function forgetPresence(
	organizationId: string,
	userId: string,
): Promise<void> {
	const key = keyOf(organizationId, userId);

	cancelOffline(key);
	lastRedisAt.delete(key);
	lastDbAt.delete(key);

	await clearHeartbeat(organizationId, userId);
}
