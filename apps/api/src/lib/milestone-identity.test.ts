/**
 * Milestone reference and branch rules.
 *
 * Why these cases: a reference is copied into branches, commit messages and
 * chat. It must always have a readable project prefix, must never contain a
 * confusing character, and a branch must be something Git will accept.
 */

import { describe, expect, test } from "bun:test";

import {
	defaultMilestoneBranch,
	generateMilestoneReference,
	MILESTONE_REFERENCE_PATTERN,
	validateMilestoneBranchName,
} from "./milestone-identity";

describe("generateMilestoneReference", () => {
	test("uses the first letter of up to three project words", () => {
		expect(generateMilestoneReference("Huzaifa Web Studio", "hws")).toMatch(
			/^HWS-[0-9A-HJKMNP-TV-Z]{5}$/,
		);
	});

	test("uses the first three letters of a single word", () => {
		expect(generateMilestoneReference("Acme", "acme")).toMatch(
			/^ACM-[0-9A-HJKMNP-TV-Z]{5}$/,
		);
	});

	test("keeps accented Latin letters", () => {
		const reference = generateMilestoneReference("Équipe Design", "equipe");

		expect(reference.startsWith("ED-")).toBe(true);
		expect(reference).toMatch(MILESTONE_REFERENCE_PATTERN);
	});

	test("falls back to the slug for a non Latin name", () => {
		expect(generateMilestoneReference("نور", "noor")).toMatch(
			/^NOO-[0-9A-HJKMNP-TV-Z]{5}$/,
		);
	});

	test("falls back to MS when neither name nor slug has a usable letter", () => {
		expect(generateMilestoneReference("!!!", "---")).toMatch(
			/^MS-[0-9A-HJKMNP-TV-Z]{5}$/,
		);
	});

	test("never emits I, L, O or U in the random part", () => {
		for (let index = 0; index < 50; index += 1) {
			const reference = generateMilestoneReference("Project", "project");
			const random = reference.split("-")[1] ?? "";

			expect(random).not.toMatch(/[ILOU]/);
		}
	});
});

describe("defaultMilestoneBranch", () => {
	test("lowercases the reference", () => {
		expect(defaultMilestoneBranch("HND-4KQ7M")).toBe("hnd-4kq7m");
	});
});

describe("validateMilestoneBranchName", () => {
	test("accepts ordinary branch names", () => {
		expect(validateMilestoneBranchName("hnd-4kq7m")).toBe("hnd-4kq7m");
		expect(validateMilestoneBranchName("feature/hnd-4kq7m")).toBe(
			"feature/hnd-4kq7m",
		);
	});

	test("trims surrounding whitespace", () => {
		expect(validateMilestoneBranchName("  main  ")).toBe("main");
	});

	test("treats an empty value as absent", () => {
		expect(validateMilestoneBranchName("")).toBeNull();
		expect(validateMilestoneBranchName(null)).toBeNull();
	});

	test("rejects rev syntax and whitespace", () => {
		for (const branch of [
			"has space",
			"bad..branch",
			"bad~branch",
			"bad^branch",
			"bad:branch",
			"bad?branch",
			"bad*branch",
			"bad[branch",
			"bad\\branch",
			"bad@{branch",
			"ends.",
			"ends/",
			"-starts",
			"a//b",
			"a.lock",
			"@",
		]) {
			expect(() => validateMilestoneBranchName(branch)).toThrow();
		}
	});
});
