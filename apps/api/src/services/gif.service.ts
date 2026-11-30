/**
 * Klipy GIF search.
 *
 * Why a server proxy: Klipy authenticates with an app key. Putting that key in
 * the browser bundle would let anyone spend the deployment's quota, so the
 * search request is made here and the browser only receives the results.
 *
 * Why WebP variants: Klipy returns GIF, WebP, JPEG and MP4 for every item. An
 * animated WebP is a fraction of the GIF size and decodes as a normal image, so
 * the picker previews with `sm.webp` and a sent message uses `md.webp`. That is
 * what keeps a busy conversation from downloading tens of megabytes of GIFs.
 *
 * Results are cached in Redis for a short window. GIF search is bursty and
 * highly repetitive ("hello", "happy", "no"), so the cache removes most of the
 * upstream traffic without making a changed result impossible to see.
 *
 * Used by: `routes/gifs.ts`.
 */

import { APIError } from "better-auth/api";
import { gifEnabled, gifEnv } from "../lib/env";
import { consumeRateLimit } from "../lib/rate-limit";
import { getRedis, logRedisIssue } from "../lib/redis";
import { withDeadline } from "../lib/timeout";

/** How long a search result stays warm. */
const GIF_CACHE_SECONDS = 10 * 60;

/** Upstream deadline. A hanging provider must not hold the request open. */
const GIF_TIMEOUT_MS = 5_000;

/** The most results one page may ask for. Klipy allows at most 50. */
const GIF_PAGE_MAX = 30;

/** Search requests one person may make per minute. */
const GIF_RATE_LIMIT = 60;

/** One result, already reduced to the fields the picker needs. */
export type GifResult = {
	id: string;
	title: string;
	/** The small animated image used in the grid. */
	previewUrl: string;
	/** The larger animated image stored in the message. */
	fullUrl: string;
	width: number;
	height: number;
};

/** One page of search results. */
export type GifSearchResult = {
	/** False when this deployment has no Klipy key. */
	enabled: boolean;
	results: GifResult[];
	/** The next page number, or null when the page was not full. */
	nextPage: number | null;
};

/** A parsed Klipy file object. */
type KlipyFile = {
	url?: unknown;
	width?: unknown;
	height?: unknown;
};

/** A parsed Klipy item. */
type KlipyItem = {
	id?: unknown;
	title?: unknown;
	file?: unknown;
};

/** True for a non-array object. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read one animated image object, preferring WebP. */
function readAnimation(value: unknown): KlipyFile | null {
	if (!isRecord(value)) return null;

	const webp = value.webp;
	if (isRecord(webp) && typeof webp.url === "string") {
		return webp as KlipyFile;
	}

	const gif = value.gif;
	if (isRecord(gif) && typeof gif.url === "string") {
		return gif as KlipyFile;
	}

	return null;
}

/** Map one upstream item into the picker shape. */
export function mapGifResult(value: unknown): GifResult | null {
	if (!isRecord(value)) return null;

	const item = value as KlipyItem;

	if (typeof item.id !== "string" && typeof item.id !== "number") return null;
	if (!isRecord(item.file)) return null;

	const preview = readAnimation(
		isRecord(item.file.sm) ? item.file.sm : undefined,
	);
	const full = readAnimation(isRecord(item.file.md) ? item.file.md : undefined);

	if (!preview || !full || typeof preview.url !== "string") return null;
	if (typeof full.url !== "string") return null;

	const width = typeof full.width === "number" ? full.width : 480;
	const height = typeof full.height === "number" ? full.height : 480;

	return {
		id: String(item.id),
		title: typeof item.title === "string" ? item.title.slice(0, 200) : "GIF",
		previewUrl: preview.url,
		fullUrl: full.url,
		width,
		height,
	};
}

/** Read the array of items out of the provider envelope. */
export function readGifItems(payload: unknown): unknown[] {
	if (!isRecord(payload) || !isRecord(payload.data)) return [];
	if (!Array.isArray(payload.data.data)) return [];

	return payload.data.data;
}

/** The Redis cache key for one search. */
function cacheKey(
	mode: "search" | "trending",
	userId: string,
	search: string,
	page: number,
	limit: number,
): string {
	// The provider receives `customer_id`, so its trending or recent feed can
	// be personalized. Two people must never share that cached response.
	return `gif:${mode}:${userId}:${search.toLowerCase()}:${page}:${limit}`;
}

/** Try the cache, tolerating a Redis outage. */
async function readCache(key: string): Promise<GifSearchResult | null> {
	try {
		const raw = await getRedis().get(key);

		if (!raw) return null;

		const parsed: unknown = JSON.parse(raw);

		if (!isRecord(parsed) || !Array.isArray(parsed.results)) return null;

		return parsed as GifSearchResult;
	} catch (error) {
		logRedisIssue("gif cache read", error);

		return null;
	}
}

/** Write the cache, tolerating a Redis outage. */
async function writeCache(key: string, result: GifSearchResult): Promise<void> {
	try {
		await getRedis().set(key, JSON.stringify(result), "EX", GIF_CACHE_SECONDS);
	} catch (error) {
		logRedisIssue("gif cache write", error);
	}
}

/**
 * Search GIFs for one person.
 *
 * An empty query returns the provider's trending feed, which is what a picker
 * shows before the reader types. The viewer id travels as `customer_id` so the
 * provider can keep its own per person recent list consistent, without us
 * storing that list.
 */
export async function searchGifs(
	tenant: { organizationId: string; userId: string },
	input: { search: string; page: number; limit: number },
): Promise<GifSearchResult> {
	if (!gifEnabled) {
		return { enabled: false, results: [], nextPage: null };
	}

	const allowed = await consumeRateLimit(
		`gif:search:${tenant.userId}`,
		GIF_RATE_LIMIT,
		60,
	);

	if (!allowed) {
		throw new APIError("TOO_MANY_REQUESTS", {
			message: "Too many GIF searches. Wait a moment and try again.",
		});
	}

	const search = input.search.trim().slice(0, 100);
	const page = Math.max(1, Math.trunc(input.page));
	const limit = Math.min(GIF_PAGE_MAX, Math.max(8, Math.trunc(input.limit)));
	const mode = search.length > 0 ? "search" : "trending";
	const key = cacheKey(mode, tenant.userId, search, page, limit);
	const cached = await readCache(key);

	if (cached) return cached;

	const endpoint = new URL(
		`https://api.klipy.com/api/v1/${encodeURIComponent(
			gifEnv.klipyApiKey.trim(),
		)}/gifs/${mode}`,
	);

	endpoint.searchParams.set("page", String(page));
	endpoint.searchParams.set("per_page", String(limit));
	endpoint.searchParams.set("customer_id", tenant.userId);
	endpoint.searchParams.set("content_filter", "medium");
	endpoint.searchParams.set("format_filter", "gif,webp");

	if (mode === "search") {
		endpoint.searchParams.set("q", search);
	}

	let response: Response;

	try {
		response = await withDeadline(
			fetch(endpoint, {
				headers: { accept: "application/json" },
				signal: AbortSignal.timeout(GIF_TIMEOUT_MS),
			}),
			GIF_TIMEOUT_MS,
			() => {
				throw new APIError("INTERNAL_SERVER_ERROR", {
					message: "GIF search took too long. Try again.",
				});
			},
		);
	} catch (error) {
		if (error instanceof APIError) throw error;

		throw new APIError("INTERNAL_SERVER_ERROR", {
			message: "Could not reach the GIF provider.",
		});
	}

	if (!response.ok) {
		throw new APIError("INTERNAL_SERVER_ERROR", {
			message: "The GIF provider rejected the search.",
		});
	}

	let payload: unknown;

	try {
		payload = await response.json();
	} catch {
		throw new APIError("INTERNAL_SERVER_ERROR", {
			message: "The GIF provider returned an unreadable response.",
		});
	}

	const results = readGifItems(payload)
		.map(mapGifResult)
		.filter((item): item is GifResult => item !== null);

	const result: GifSearchResult = {
		enabled: true,
		results,
		// Klipy does not always tell us the total. A full page means another page
		// may exist, which is the same rule the rest of the app uses.
		nextPage: results.length >= limit ? page + 1 : null,
	};

	await writeCache(key, result);

	return result;
}
