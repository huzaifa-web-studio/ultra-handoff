/**
 * Live presence heartbeats in Redis.
 *
 * Why Redis and not the in-memory connection registry: the registry is per
 * API instance. A person connected to replica A would be invisible to a reader
 * served by replica B, and a deploy would blank every dot. One hash per
 * workspace is the only shared, cheap answer.
 *
 * Shape: `presence:online:<organizationId>` is a hash of `userId -> epoch ms`.
 * An entry counts as online while its timestamp is inside `ONLINE_TTL_MS`, so a
 * crashed instance ages out on its own instead of leaving somebody green
 * forever.
 *
 * Failure rule: presence is an enhancement. Every call swallows a Redis error
 * and reports "nobody online" instead of failing a request or a socket frame.
 *
 * Used by: services/presence (touch, snapshot) and routes/presence.ts.
 */

import { getRedis } from "../../lib/redis";

/** How long one heartbeat keeps a person online. Comfortably above 45s. */
export const PRESENCE_ONLINE_TTL_MS = 120_000;

/**
 * Safety expiry for the whole workspace hash.
 *
 * Every heartbeat refreshes it. When the workspace goes quiet the hash
 * disappears instead of keeping one stale field per person forever. The read
 * path already ignores stale fields, so this is garbage collection, not
 * correctness.
 */
const PRESENCE_HASH_TTL_MS = 30 * 60_000;

/**
 * Write the heartbeat and return whether the previous value was fresh.
 *
 * Kept as a script so the read and the write cannot be interleaved with a
 * concurrent claim or clear from another API instance.
 */
const REFRESH_HEARTBEAT_SCRIPT = `
local previous = redis.call("HGET", KEYS[1], ARGV[1])

redis.call("HSET", KEYS[1], ARGV[1], ARGV[2])
redis.call("PEXPIRE", KEYS[1], ARGV[3])

if not previous then
  return 0
end

local parsed = tonumber(previous)

if not parsed then
  return 0
end

if parsed < tonumber(ARGV[4]) then
  return 0
end

return 1
`;

/** Delete the field only when it still holds the value we read. */
const CLEAR_IF_UNCHANGED_SCRIPT = `
local value = redis.call("HGET", KEYS[1], ARGV[1])

if not value then
  return 0
end

if value == ARGV[2] then
  redis.call("HDEL", KEYS[1], ARGV[1])
  return 1
end

return -1
`;

/** Redis key for one workspace's live heartbeat hash. */
function onlineKey(organizationId: string): string {
	return `presence:online:${organizationId}`;
}

/** Record or refresh one heartbeat. */
export async function writeHeartbeat(
	organizationId: string,
	userId: string,
	at = Date.now(),
): Promise<void> {
	try {
		const redis = getRedis();

		await redis.hset(onlineKey(organizationId), userId, String(at));
		await redis.pexpire(onlineKey(organizationId), PRESENCE_HASH_TTL_MS);
	} catch {
		// Presence degrades to the last persisted value. Never surface this.
	}
}

/** Remove one person from the live set. */
export async function clearHeartbeat(
	organizationId: string,
	userId: string,
): Promise<void> {
	try {
		await getRedis().hdel(onlineKey(organizationId), userId);
	} catch {
		// The stale field ages out on read anyway.
	}
}

/**
 * Remove one person only if nobody refreshed them since we looked.
 *
 * Why the compare: a second replica may write the heartbeat between our read
 * and our delete. Deleting that newer value would call a connected person
 * offline. The check and the delete run in one Lua call, so they cannot be
 * split.
 *
 * Returns `true` when the field is gone, `false` when it is already absent, and
 * `null` when it changed underneath us, which means somebody is still there.
 */
export async function clearHeartbeatIfUnchanged(
	organizationId: string,
	userId: string,
	expected: number,
): Promise<boolean | null> {
	try {
		const result = await getRedis().eval(
			CLEAR_IF_UNCHANGED_SCRIPT,
			1,
			onlineKey(organizationId),
			userId,
			String(expected),
		);

		if (Number(result) === 1) return true;
		if (Number(result) === 0) return false;

		return null;
	} catch {
		// An unknown answer must never take somebody offline.
		return null;
	}
}

/**
 * Refresh a heartbeat and report whether the person was already fresh.
 *
 * Why a script: a plain read then write lets a concurrent offline settle slip
 * between them, which would leave a live person marked offline. Here the
 * previous value and the write are one atomic step, and `false` tells the
 * caller that the entry had disappeared or gone stale while the socket stayed
 * open. That is the recovery path for a cleared heartbeat, a Redis flush, a
 * failed write at connect time, and the rare multi replica offline race.
 *
 * A Redis failure reports `true`: never publish a transition we cannot justify.
 */
export async function refreshHeartbeat(
	organizationId: string,
	userId: string,
	at = Date.now(),
): Promise<boolean> {
	try {
		const result = await getRedis().eval(
			REFRESH_HEARTBEAT_SCRIPT,
			1,
			onlineKey(organizationId),
			userId,
			String(at),
			String(PRESENCE_HASH_TTL_MS),
			String(at - PRESENCE_ONLINE_TTL_MS),
		);

		return Number(result) === 1;
	} catch {
		return true;
	}
}

/**
 * Read one person's heartbeat, or null when it is absent or stale.
 *
 * `null` is the honest answer for both cases: the caller only ever asks whether
 * somebody else is still connected.
 */
export async function readHeartbeat(
	organizationId: string,
	userId: string,
): Promise<number | null> {
	try {
		const raw = await getRedis().hget(onlineKey(organizationId), userId);

		if (!raw) return null;

		const at = Number(raw);

		if (!Number.isFinite(at)) return null;
		if (Date.now() - at > PRESENCE_ONLINE_TTL_MS) return null;

		return at;
	} catch {
		return null;
	}
}

/**
 * Read every fresh heartbeat in one workspace.
 *
 * One HGETALL, then filter in memory. The hash holds at most one field per
 * person, so the payload is small and the command count is one regardless of
 * workspace size.
 */
export async function readHeartbeats(
	organizationId: string,
): Promise<Map<string, number>> {
	try {
		const raw = await getRedis().hgetall(onlineKey(organizationId));
		const now = Date.now();
		const fresh = new Map<string, number>();

		for (const [userId, value] of Object.entries(raw ?? {})) {
			const at = Number(value);

			if (!Number.isFinite(at)) continue;
			if (now - at > PRESENCE_ONLINE_TTL_MS) continue;

			fresh.set(userId, at);
		}

		return fresh;
	} catch {
		return new Map();
	}
}
