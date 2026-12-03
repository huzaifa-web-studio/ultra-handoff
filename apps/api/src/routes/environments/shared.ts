/**
 * Shared route helpers for the environment endpoints.
 *
 * Why: every route needs the same parameter schema, the same no-store header
 * (a response with a secret must never be cached) and the same request
 * metadata for the audit trail. One module keeps those three things consistent.
 *
 * Used by: routes/environments/.
 */

import { t } from "elysia";

import { httpEnv } from "../../lib/env";
import type { AuditRequestContext } from "../../services/environment";

/** Path params for a project scoped route. */
export const projectParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
});

/** Path params for one environment. */
export const environmentParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
	environmentId: t.String({ minLength: 1, maxLength: 64 }),
});

/** Path params for one variable. */
export const variableParams = t.Object({
	orgSlug: t.String({ minLength: 1, maxLength: 255 }),
	projectId: t.String({ minLength: 1, maxLength: 64 }),
	environmentId: t.String({ minLength: 1, maxLength: 64 }),
	variableId: t.String({ minLength: 1, maxLength: 64 }),
});

/** The header object Elysia exposes on the route context. */
type HeaderSetter = { headers: Record<string, string | number> };

/**
 * Mark a response as uncacheable.
 *
 * Why on the handler instead of a global hook: only environment responses carry
 * secrets or secret metadata, and forcing every API response to no-store would
 * throw away the caching the rest of the app relies on.
 */
export function markNoStore(set: HeaderSetter): void {
	set.headers["cache-control"] = "no-store";
	set.headers.pragma = "no-cache";
}

/** Read the caller's address and browser for the audit trail. */
export function readRequestContext(request: Request): AuditRequestContext {
	const forwarded = request.headers.get("x-forwarded-for");
	const realIp = request.headers.get("x-real-ip");
	/*
	 * Forwarding headers are caller controlled unless a trusted proxy rewrites
	 * them. With `TRUST_PROXY` off the audit row stores no address instead of a
	 * value anyone could forge.
	 */
	const ip = httpEnv.trustProxy
		? forwarded?.split(",")[0]?.trim() || realIp?.trim() || null
		: null;
	const userAgent = request.headers.get("user-agent");

	return {
		ip: ip ? ip.slice(0, 64) : null,
		userAgent: userAgent ? userAgent.slice(0, 300) : null,
	};
}

/** Parse a query limit string into a bounded number. */
export function parseLimit(
	value: string | undefined,
	fallback: number,
	max: number,
): number {
	const parsed = Number(value);

	if (!Number.isFinite(parsed) || parsed <= 0) return fallback;

	return Math.min(Math.trunc(parsed), max);
}
