import { treaty } from "@elysia/eden";
import type { App } from "@org/api";

import { API_ORIGIN } from "./api-base";

/**
 * Eden Treaty client for the Handoff API.
 * All typed API calls (e.g. /uploads, /account) go through this client.
 * Auth endpoints (/api/auth/*) are mounted by Better Auth and are called
 * directly through `authClient`.
 *
 * The origin comes from `lib/api-base.ts`. In development it is the local API
 * port. A production build refuses to run without `VITE_API_URL`, so this never
 * falls back to localhost in a deployed bundle.
 *
 * `credentials: "include"` is required because the web app and the API can run
 * on different ports in development and different subdomains in production.
 * Without it the browser drops the session cookie and every protected route
 * answers 401. In production both origins must share a registrable domain.
 */
export const api = treaty<App>(API_ORIGIN, {
	fetch: { credentials: "include" },
	/*
	 * Keep date fields as the strings the API declares.
	 *
	 * Eden revives every ISO-looking value into a `Date` by default, even when
	 * the generated response type says `string`. That mismatch is invisible
	 * until code treats the value as text, and it broke the milestone due date
	 * tooltip in browser testing. Disabling the revival makes the runtime match
	 * the types, and the shared date helpers already accept both forms.
	 */
	parseDate: false,
});

/** Base URL used when resolving API served assets such as `/files/...`. */
export { API_ORIGIN };

/**
 * An API failure that keeps its HTTP status.
 *
 * Why: some screens render a different state for 403 than for a generic
 * failure. The invitations page shows an access card to a plain member, and a
 * retry card for everything else. A plain Error lost that distinction.
 */
export class ApiRequestError extends Error {
	readonly status: number;

	constructor(message: string, status: number) {
		super(message);
		this.name = "ApiRequestError";
		this.status = status;
	}
}

/** Read the HTTP status from an Eden error without trusting its shape. */
export function readApiErrorStatus(error: unknown): number | null {
	if (!error || typeof error !== "object" || !("status" in error)) return null;

	const status = (error as { status?: unknown }).status;

	return typeof status === "number" ? status : null;
}

/**
 * Turn an Eden error or a plain error into a message safe to show in the UI.
 *
 * Eden wraps API bodies in `{ value }` and different routes use `message` or
 * `reason`, so this helper centralises the shape handling instead of repeating
 * it in every feature.
 */
export function readApiError(error: unknown, fallback: string): string {
	if (!error || typeof error !== "object") return fallback;

	if ("value" in error) {
		const message = readMessage((error as { value?: unknown }).value);
		if (message) return message;
	}

	return readMessage(error) ?? fallback;
}

function readMessage(value: unknown): string | null {
	if (!value || typeof value !== "object") return null;

	if ("message" in value) {
		const message = (value as { message?: unknown }).message;
		if (typeof message === "string" && message.length > 0) return message;
	}

	if ("reason" in value) {
		const reason = (value as { reason?: unknown }).reason;
		if (typeof reason === "string" && reason.length > 0) return reason;
	}

	return null;
}
