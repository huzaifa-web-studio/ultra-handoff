/**
 * Typed Eden call for GIF search.
 *
 * Why the provider stays behind the API: the Klipy key belongs to the
 * deployment. The browser only asks this route for results, and the route
 * caches and rate limits them.
 *
 * Used by: `features/messages/picker/gif-picker.tsx`.
 */

import {
	ApiRequestError,
	api,
	readApiError,
	readApiErrorStatus,
} from "#/lib/api";

/** One GIF result as the picker renders it. */
export type GifResult = {
	id: string;
	title: string;
	previewUrl: string;
	fullUrl: string;
	width: number;
	height: number;
};

/** One page of GIF results. */
export type GifPage = {
	enabled: boolean;
	results: GifResult[];
	nextPage: number | null;
};

/** Search GIFs, or load the trending page when the query is empty. */
export async function fetchGifs(
	orgSlug: string,
	search: string,
	page: number,
): Promise<GifPage> {
	const response = await api.orgs({ orgSlug }).gifs.get({
		query: {
			q: search,
			page: String(page),
			limit: "24",
		},
	});

	if (response.error) {
		throw new ApiRequestError(
			readApiError(response.error, "Could not search GIFs."),
			readApiErrorStatus(response.error) ?? 0,
		);
	}

	if (!response.data) {
		throw new ApiRequestError("Could not search GIFs.", 0);
	}

	return response.data;
}
