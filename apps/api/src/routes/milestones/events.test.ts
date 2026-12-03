/**
 * Milestone query parser tests.
 *
 * The parsers are the boundary between a hand editable URL and SQL. These tests
 * pin the clamps: an unbounded assignee list, an unknown status and an unknown
 * due window must all fall back to a safe value rather than reaching the query
 * builder.
 */

import { describe, expect, it } from "bun:test";

import { parseMilestoneBoardQuery, parseMilestoneQuery } from "./events";

describe("parseMilestoneQuery", () => {
	it("applies the defaults for an empty query", () => {
		const query = parseMilestoneQuery({});

		expect(query).toMatchObject({
			search: "",
			status: "active",
			sort: "dueDate",
			direction: "asc",
			page: 1,
			pageSize: 25,
			assigneeUserIds: [],
			mine: false,
			due: "any",
			locked: null,
			phaseNumbers: [],
			versions: [],
			tagIds: [],
		});
	});

	it("parses and de-duplicates phase, version and tag filters", () => {
		const query = parseMilestoneQuery({
			phase: "1, 2,2,abc,0,1000",
			version: "1.0.0, MVP,1.0.0,bad version",
			tag: "tag-1, tag-2 ,tag-1",
		});

		expect(query.phaseNumbers).toEqual([1, 2]);
		expect(query.versions).toEqual(["1.0.0", "MVP"]);
		expect(query.tagIds).toEqual(["tag-1", "tag-2"]);
	});

	it("caps the metadata filters", () => {
		const query = parseMilestoneQuery({
			phase: Array.from({ length: 30 }, (_, index) => index + 1).join(","),
			version: Array.from({ length: 20 }, (_, index) => `v${index}`).join(","),
			tag: Array.from({ length: 20 }, (_, index) => `tag-${index}`).join(","),
		});

		expect(query.phaseNumbers).toHaveLength(20);
		expect(query.versions).toHaveLength(10);
		expect(query.tagIds).toHaveLength(10);
	});

	it("splits, trims and de-duplicates the assignee list", () => {
		const query = parseMilestoneQuery({
			assignee: " user-1, user-2 ,user-1, ",
		});

		expect(query.assigneeUserIds).toEqual(["user-1", "user-2"]);
	});

	it("caps the assignee list at ten ids", () => {
		const ids = Array.from({ length: 15 }, (_, index) => `user-${index}`);
		const query = parseMilestoneQuery({ assignee: ids.join(",") });

		expect(query.assigneeUserIds).toHaveLength(10);
	});

	it("drops an id that is too long to be real", () => {
		const query = parseMilestoneQuery({
			assignee: `short,${"x".repeat(80)}`,
		});

		expect(query.assigneeUserIds).toEqual(["short"]);
	});

	it("only reads mine as true for the literal true", () => {
		expect(parseMilestoneQuery({ mine: "true" }).mine).toBe(true);
		expect(parseMilestoneQuery({ mine: "1" }).mine).toBe(false);
		expect(parseMilestoneQuery({ mine: "false" }).mine).toBe(false);
	});

	it("falls back for an unknown status, sort and due window", () => {
		const query = parseMilestoneQuery({
			status: "archived",
			sort: "priority",
			due: "tomorrow",
		});

		expect(query.status).toBe("active");
		expect(query.sort).toBe("dueDate");
		expect(query.due).toBe("any");
	});

	it("reads the lock filter as a tri-state", () => {
		expect(parseMilestoneQuery({ locked: "true" }).locked).toBe(true);
		expect(parseMilestoneQuery({ locked: "false" }).locked).toBe(false);
		expect(parseMilestoneQuery({ locked: "maybe" }).locked).toBeNull();
	});

	it("clamps paging instead of trusting the browser", () => {
		expect(parseMilestoneQuery({ page: "0", pageSize: "500" })).toMatchObject({
			page: 1,
			pageSize: 50,
		});
		expect(parseMilestoneQuery({ pageSize: "1" }).pageSize).toBe(10);
	});
});

describe("parseMilestoneBoardQuery", () => {
	it("defaults to fifty cards per column", () => {
		expect(parseMilestoneBoardQuery({}).columnLimit).toBe(50);
	});

	it("clamps the column cap between ten and one hundred", () => {
		expect(parseMilestoneBoardQuery({ limit: "5" }).columnLimit).toBe(10);
		expect(parseMilestoneBoardQuery({ limit: "500" }).columnLimit).toBe(100);
		expect(parseMilestoneBoardQuery({ limit: "abc" }).columnLimit).toBe(50);
	});

	it("carries the shared filters", () => {
		const query = parseMilestoneBoardQuery({
			search: "invoice",
			assignee: "user-1",
			mine: "true",
			due: "overdue",
			locked: "false",
		});

		expect(query).toMatchObject({
			search: "invoice",
			assigneeUserIds: ["user-1"],
			mine: true,
			due: "overdue",
			locked: false,
		});
	});
});
