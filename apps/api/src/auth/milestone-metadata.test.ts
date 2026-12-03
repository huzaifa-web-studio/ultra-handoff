/**
 * Milestone metadata and project link validation.
 *
 * Why these cases: phase, version, tag and link values arrive from a browser
 * and are rendered later. Each validator has to agree with its database check,
 * and an invalid link must never reach an anchor.
 */

import { describe, expect, test } from "bun:test";

import {
	normalizeMilestoneTagColor,
	validateMilestonePhaseNumber,
	validateMilestoneTagName,
	validateMilestoneVersion,
} from "./milestone-permissions";
import { validateProjectUrl } from "./project-permissions";

describe("validateMilestonePhaseNumber", () => {
	test("accepts a whole number in range", () => {
		expect(validateMilestonePhaseNumber(1)).toBe(1);
		expect(validateMilestonePhaseNumber(999)).toBe(999);
		expect(validateMilestonePhaseNumber("3")).toBe(3);
		expect(validateMilestonePhaseNumber(" 003 ")).toBe(3);
	});

	test("treats null and an empty string as no phase", () => {
		expect(validateMilestonePhaseNumber(null)).toBeNull();
		expect(validateMilestonePhaseNumber("")).toBeNull();
	});

	test("rejects zero, out of range and fractions", () => {
		for (const value of [0, 1000, 2.5, "abc"]) {
			expect(() => validateMilestonePhaseNumber(value)).toThrow();
		}
	});

	test("rejects numeric strings that are not plain decimals", () => {
		for (const value of ["0x10", "1e2", "5.0", "+5", "-5"]) {
			expect(() => validateMilestonePhaseNumber(value)).toThrow();
		}
	});
});

describe("validateMilestoneVersion", () => {
	test("accepts common release labels", () => {
		expect(validateMilestoneVersion("v1.2.0")).toBe("v1.2.0");
		expect(validateMilestoneVersion("MVP")).toBe("MVP");
		expect(validateMilestoneVersion("2026.11")).toBe("2026.11");
	});

	test("trims and clears an empty value", () => {
		expect(validateMilestoneVersion("  1.0.0 ")).toBe("1.0.0");
		expect(validateMilestoneVersion("")).toBeNull();
		expect(validateMilestoneVersion(null)).toBeNull();
	});

	test("rejects whitespace, a leading sign and an oversized label", () => {
		for (const value of ["release candidate 1", "-1.0", "x".repeat(33)]) {
			expect(() => validateMilestoneVersion(value)).toThrow();
		}
	});
});

describe("validateMilestoneTagName", () => {
	test("trims and collapses internal whitespace", () => {
		expect(validateMilestoneTagName("  Front   end  ")).toBe("Front end");
	});

	test("rejects empty and oversized names", () => {
		expect(() => validateMilestoneTagName("   ")).toThrow();
		expect(() => validateMilestoneTagName("x".repeat(41))).toThrow();
	});
});

describe("normalizeMilestoneTagColor", () => {
	test("lowercases a valid colour and supplies the default", () => {
		expect(normalizeMilestoneTagColor("#A4B4A7")).toBe("#a4b4a7");
		expect(normalizeMilestoneTagColor(null)).toBe("#19382d");
	});

	test("rejects anything that is not six digit hex", () => {
		for (const value of ["red", "#fff", "#gggggg"]) {
			expect(() => normalizeMilestoneTagColor(value)).toThrow();
		}
	});
});

describe("validateProjectUrl", () => {
	test("accepts http and https links", () => {
		expect(validateProjectUrl("https://example.com/app", "The link")).toBe(
			"https://example.com/app",
		);
		expect(validateProjectUrl("http://localhost:4000", "The link")).toBe(
			"http://localhost:4000",
		);
	});

	test("treats an empty value as no link", () => {
		expect(validateProjectUrl("", "The link")).toBeNull();
		expect(validateProjectUrl(null, "The link")).toBeNull();
	});

	test("rejects another scheme, credentials and a relative value", () => {
		for (const value of [
			"javascript:alert(1)",
			"data:text/html,hello",
			"https://user:pass@example.com",
			"/relative/path",
			"not a url",
		]) {
			expect(() => validateProjectUrl(value, "The link")).toThrow();
		}
	});

	test("rejects an oversized link", () => {
		expect(() =>
			validateProjectUrl(`https://example.com/${"x".repeat(500)}`, "The link"),
		).toThrow();
	});
});
