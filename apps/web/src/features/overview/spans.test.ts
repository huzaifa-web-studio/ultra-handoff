/**
 * Bento span tests.
 *
 * Why these cases: the project overview now sizes rows to their content, and
 * the shared grid is twelve columns at `xl` and two at `md`. A wrong span is
 * not a crash, it is a hole or a card that wraps to the next line, so it is
 * only visible by measuring the page. These tests pin the arithmetic and stop a
 * fixed-height span from creeping back into the project overview.
 */

import { describe, expect, test } from "bun:test";

import { DASHBOARD_SPAN, PROJECT_OVERVIEW_SPAN } from "./spans";

type Span = { col: number; row: number };

/** Read `md:col-span-2 xl:col-span-8` style classes into numbers. */
function parseSpan(value: string, breakpoint: "md" | "xl"): Span {
	const col = new RegExp(`${breakpoint}:col-span-(\\d+)`).exec(value);
	const row = new RegExp(`${breakpoint}:row-span-(\\d+)`).exec(value);

	return { col: col ? Number(col[1]) : 1, row: row ? Number(row[1]) : 1 };
}

/** Column sum for one row of cards. */
function columnSum(values: readonly string[], breakpoint: "md" | "xl"): number {
	return values.reduce(
		(sum, value) => sum + parseSpan(value, breakpoint).col,
		0,
	);
}

describe("PROJECT_OVERVIEW_SPAN", () => {
	test("no card reserves a fixed row span any more", () => {
		for (const value of Object.values(PROJECT_OVERVIEW_SPAN)) {
			expect(value).not.toContain("row-span");
		}
	});

	test("each xl row fills all twelve columns", () => {
		const spans = PROJECT_OVERVIEW_SPAN;

		expect(columnSum([spans.next, spans.progress], "xl")).toBe(12);
		expect(columnSum([spans.myWork, spans.comments], "xl")).toBe(12);
		expect(columnSum([spans.team, spans.details], "xl")).toBe(12);
		expect(columnSum([spans.errorHalf, spans.errorHalf], "xl")).toBe(12);
	});

	test("each md row fills the two column grid or takes a full row", () => {
		const spans = PROJECT_OVERVIEW_SPAN;

		expect(columnSum([spans.next], "md")).toBe(2);
		expect(columnSum([spans.progress, spans.myWork], "md")).toBe(2);
		expect(columnSum([spans.comments], "md")).toBe(2);
		expect(columnSum([spans.team, spans.details], "md")).toBe(2);
		expect(columnSum([spans.errorHalf], "md")).toBe(2);
	});

	test("no project card claims more than the grid has", () => {
		for (const value of Object.values(PROJECT_OVERVIEW_SPAN)) {
			expect(parseSpan(value, "xl").col).toBeLessThanOrEqual(12);
			expect(parseSpan(value, "md").col).toBeLessThanOrEqual(2);
		}
	});
});

describe("DASHBOARD_SPAN", () => {
	test("each xl row fills all twelve columns", () => {
		const spans = DASHBOARD_SPAN;

		expect(columnSum([spans.myWork, spans.attention], "xl")).toBe(12);
		expect(columnSum([spans.myWork, spans.activity], "xl")).toBe(12);
		expect(columnSum([spans.projects, spans.upcoming], "xl")).toBe(12);
		expect(columnSum([spans.projects, spans.messages], "xl")).toBe(12);
	});

	test("the side cards together span the tall card's rows", () => {
		const spans = DASHBOARD_SPAN;

		expect(parseSpan(spans.myWork, "xl").row).toBe(
			parseSpan(spans.attention, "xl").row +
				parseSpan(spans.activity, "xl").row,
		);
		expect(parseSpan(spans.projects, "xl").row).toBe(
			parseSpan(spans.upcoming, "xl").row + parseSpan(spans.messages, "xl").row,
		);
	});
});
