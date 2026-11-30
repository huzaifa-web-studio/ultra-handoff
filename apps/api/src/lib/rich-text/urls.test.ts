/**
 * Image URL guard tests.
 *
 * Images are normally limited to our own `/files/` storage. The GIF picker adds
 * exactly one trusted provider host, and these cases pin that the exception
 * cannot be widened by a crafted value.
 */

import { describe, expect, it } from "bun:test";

import { safeImageUrl } from "./urls";

describe("safeImageUrl", () => {
	it("accepts an uploaded file path", () => {
		expect(safeImageUrl("/files/comment-image/a.png")).toBe(
			"/files/comment-image/a.png",
		);
	});

	it("accepts the Klipy CDN over https", () => {
		const url = "https://static.klipy.com/ii/abc/def.webp";

		expect(safeImageUrl(url)).toBe(url);
	});

	it("rejects another host", () => {
		expect(safeImageUrl("https://example.com/a.png")).toBeUndefined();
		expect(safeImageUrl("https://static.klipy.com.evil.test/a.webp")).toBe(
			undefined,
		);
	});

	it("rejects http even on the trusted host", () => {
		expect(safeImageUrl("http://static.klipy.com/a.webp")).toBeUndefined();
	});

	it("rejects credentials in the URL", () => {
		expect(
			safeImageUrl("https://user:pass@static.klipy.com/a.webp"),
		).toBeUndefined();
	});

	it("rejects data and blob URLs", () => {
		expect(safeImageUrl("data:image/png;base64,abc")).toBeUndefined();
		expect(safeImageUrl("blob:https://app.test/123")).toBeUndefined();
	});
});
