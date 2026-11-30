/**
 * Klipy response mapping tests.
 *
 * The provider returns several formats per item. These cases pin that the
 * picker gets the small preview, the medium WebP for the message, and nothing
 * when the item is malformed.
 */

import { describe, expect, it } from "bun:test";

import { mapGifResult, readGifItems } from "./gif.service";

/** A minimal item with a small and a medium animation. */
function item(overrides: Record<string, unknown> = {}) {
	return {
		id: 8041071659142944,
		title: "Hello",
		file: {
			sm: {
				webp: {
					url: "https://static.klipy.com/sm.webp",
					width: 220,
					height: 220,
					size: 109_048,
				},
			},
			md: {
				webp: {
					url: "https://static.klipy.com/md.webp",
					width: 640,
					height: 640,
					size: 435_968,
				},
			},
		},
		...overrides,
	};
}

describe("mapGifResult", () => {
	it("maps the small preview and the medium message image", () => {
		expect(mapGifResult(item())).toEqual({
			id: "8041071659142944",
			title: "Hello",
			previewUrl: "https://static.klipy.com/sm.webp",
			fullUrl: "https://static.klipy.com/md.webp",
			width: 640,
			height: 640,
		});
	});

	it("falls back to the GIF file when WebP is missing", () => {
		const value = item({
			file: {
				sm: { gif: { url: "https://static.klipy.com/sm.gif" } },
				md: { gif: { url: "https://static.klipy.com/md.gif" } },
			},
		});
		const mapped = mapGifResult(value);

		expect(mapped?.previewUrl).toBe("https://static.klipy.com/sm.gif");
		expect(mapped?.fullUrl).toBe("https://static.klipy.com/md.gif");
		expect(mapped?.width).toBe(480);
	});

	it("rejects an item without an id or files", () => {
		expect(mapGifResult(item({ id: undefined }))).toBeNull();
		expect(mapGifResult(item({ file: {} }))).toBeNull();
		expect(mapGifResult(null)).toBeNull();
		expect(mapGifResult("gif")).toBeNull();
	});

	it("reads items out of the provider envelope", () => {
		expect(readGifItems({ data: { data: [item()] } })).toHaveLength(1);
		expect(readGifItems({ data: {} })).toHaveLength(0);
		expect(readGifItems({})).toHaveLength(0);
	});
});
