import { getRedis, logRedisIssue } from "./redis";

/**
 * Redis backed throttles for actions that send email.
 *
 * Why: Better Auth rate limits its own endpoints, but our bulk invite and
 * magic-link routes call the library from the server. Without a second guard,
 * one manager could queue hundreds of messages, or anyone holding an invitation
 * link could email-bomb the invitee.
 *
 * Every helper fails open by default. A Redis outage must not stop people from
 * inviting teammates, and Better Auth's own limiter still applies. Sensitive
 * reads pass `onRedisFailure: "local"` instead, so a reveal or an export keeps
 * a per-process limit rather than disappearing entirely.
 *
 * Used by: src/services/invitation/ and routes/environments/.
 */

/**
 * Per process windows used when Redis is unavailable.
 *
 * A local counter is not shared across instances, but it still stops one
 * account from looping a reveal in a single process, which is much better than
 * no limit at all.
 */
const localWindows = new Map<string, { count: number; resetAt: number }>();

/** Bound the fallback map so an outage cannot grow memory without limit. */
const LOCAL_WINDOW_MAX = 10_000;

/** Count one hit against a local fixed window. */
function consumeLocalWindow(
	key: string,
	limit: number,
	windowSeconds: number,
): boolean {
	const now = Date.now();
	const existing = localWindows.get(key);

	if (!existing || existing.resetAt <= now) {
		if (localWindows.size >= LOCAL_WINDOW_MAX) {
			for (const [entryKey, entry] of localWindows) {
				if (entry.resetAt <= now) localWindows.delete(entryKey);
			}

			if (localWindows.size >= LOCAL_WINDOW_MAX) {
				const oldest = localWindows.keys().next().value;

				if (oldest) localWindows.delete(oldest);
			}
		}

		localWindows.set(key, {
			count: 1,
			resetAt: now + windowSeconds * 1000,
		});

		return limit >= 1;
	}

	if (existing.count >= limit) return false;

	existing.count += 1;

	return true;
}

/**
 * Count an action against a fixed window.
 *
 * Returns false when the limit is already used. The first hit in a window sets
 * the expiry, so a burst cannot extend the window indefinitely.
 */
export async function consumeRateLimit(
	key: string,
	limit: number,
	windowSeconds: number,
	options: { onRedisFailure?: "allow" | "local" } = {},
): Promise<boolean> {
	try {
		const redis = getRedis();
		const count = await redis.incr(key);

		if (count === 1) {
			await redis.expire(key, windowSeconds);
		}

		return count <= limit;
	} catch (error) {
		logRedisIssue("rate-limit check", error);

		if (options.onRedisFailure === "local") {
			return consumeLocalWindow(key, limit, windowSeconds);
		}

		return true;
	}
}

/**
 * One-shot cooldown for a single resource.
 *
 * Returns true the first time within the window and false afterwards. Used for
 * "send me another magic link", where a per resource cooldown is friendlier
 * than a global counter.
 */
export async function startCooldown(
	key: string,
	seconds: number,
): Promise<boolean> {
	try {
		const redis = getRedis();
		const result = await redis.set(key, "1", "EX", seconds, "NX");

		return result === "OK";
	} catch (error) {
		logRedisIssue("rate-limit cooldown", error);

		return true;
	}
}
