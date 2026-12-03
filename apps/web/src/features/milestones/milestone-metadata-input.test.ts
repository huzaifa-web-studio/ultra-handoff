/**
 * Delivery field parsing on the web.
 *
 * Why these cases: the inputs autosave, so an invalid value must be caught
 * before a request and must not silently replace the stored value.
 */

import { describe, expect, test } from "bun:test";

import {
	parseBranchName,
	parsePhaseNumber,
	parseVersion,
} from "./milestone-metadata-input";

describe("parsePhaseNumber", () => {
	test("accepts a number in range and empty as null", () => {
		expect(parsePhaseNumber("3")).toEqual({ ok: true, value: 3 });
		expect(parsePhaseNumber("")).toEqual({ ok: true, value: null });
	});

	test("rejects fractions, zero and out of range", () => {
		for (const value of ["2.5", "0", "1000", "abc"]) {
			expect(parsePhaseNumber(value).ok).toBe(false);
		}
	});
});

describe("parseVersion", () => {
	test("accepts the same labels as the API", () => {
		expect(parseVersion("v1.2.0")).toEqual({ ok: true, value: "v1.2.0" });
		expect(parseVersion("MVP")).toEqual({ ok: true, value: "MVP" });
		expect(parseVersion("")).toEqual({ ok: true, value: null });
	});

	test("rejects spaces, a leading sign and an oversized label", () => {
		for (const value of ["release 1", "-1.0", "x".repeat(33)]) {
			expect(parseVersion(value).ok).toBe(false);
		}
	});
});

describe("parseBranchName", () => {
	test("accepts a normal branch and trims it", () => {
		expect(parseBranchName("  feature/hnd-4kq7m  ")).toEqual({
			ok: true,
			value: "feature/hnd-4kq7m",
		});
	});

	test("rejects an empty, spaced or revision shaped branch", () => {
		for (const value of ["", "has space", "a..b", "a//b", "ends.", "@"]) {
			expect(parseBranchName(value).ok).toBe(false);
		}
	});
});
