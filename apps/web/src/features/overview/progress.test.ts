/**
 * Progress math tests.
 *
 * Why these cases: cancelled milestones must stay out of the denominator on
 * both overview surfaces, and a project with no planned work must read 0%, not
 * 100%. A regression here changes a number the client uses to judge delivery.
 */

import { describe, expect, test } from "bun:test";

import { milestoneProgress } from "./progress";

describe("milestoneProgress", () => {
	test("excludes cancelled milestones from the denominator", () => {
		expect(milestoneProgress({ all: 10, done: 1, cancelled: 1 })).toEqual({
			planned: 9,
			done: 1,
			percent: 11,
		});
	});

	test("accepts the project card total key", () => {
		expect(milestoneProgress({ total: 10, done: 1, cancelled: 1 })).toEqual({
			planned: 9,
			done: 1,
			percent: 11,
		});
	});

	test("a project with no planned work reads zero percent", () => {
		expect(milestoneProgress({ all: 0, done: 0, cancelled: 0 })).toEqual({
			planned: 0,
			done: 0,
			percent: 0,
		});
	});

	test("a project with only cancelled work reads zero percent", () => {
		expect(milestoneProgress({ all: 4, done: 0, cancelled: 4 })).toEqual({
			planned: 0,
			done: 0,
			percent: 0,
		});
	});

	test("finished work reads one hundred percent", () => {
		expect(milestoneProgress({ all: 6, done: 6, cancelled: 0 })).toEqual({
			planned: 6,
			done: 6,
			percent: 100,
		});
	});

	test("rounds to the nearest whole percent", () => {
		expect(milestoneProgress({ all: 3, done: 1, cancelled: 0 })).toEqual({
			planned: 3,
			done: 1,
			percent: 33,
		});
		expect(milestoneProgress({ all: 3, done: 2, cancelled: 0 })).toEqual({
			planned: 3,
			done: 2,
			percent: 67,
		});
	});

	test("never returns a negative planned count", () => {
		expect(milestoneProgress({ all: 2, done: 0, cancelled: 5 })).toEqual({
			planned: 0,
			done: 0,
			percent: 0,
		});
	});
});
