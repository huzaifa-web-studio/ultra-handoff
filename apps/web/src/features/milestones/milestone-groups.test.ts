/**
 * Milestone list grouping tests.
 *
 * Why these cases: the list is grouped by status, so two things must hold no
 * matter what the toolbar asked the server for. Every row appears once (a lost
 * or duplicated row is a delivery bug), and the groups follow the board order
 * so the list and the board read the same. The count label must never make a
 * partial page look complete.
 */

import { describe, expect, test } from "bun:test";

import type { MilestoneSummary } from "./api";
import { groupCountLabel, groupMilestonesByStatus } from "./milestone-groups";
import { MILESTONE_STATUSES, type MilestoneStatus } from "./schema";

/** One summary with only the fields grouping reads. */
function makeMilestone(
	id: string,
	status: MilestoneStatus,
	overrides: Partial<MilestoneSummary> = {},
): MilestoneSummary {
	return {
		id,
		projectId: "project-1",
		reference: "HND-4KQ7M",
		branchName: "hnd-4kq7m",
		phaseNumber: null,
		version: null,
		tags: [],
		title: id,
		status,
		startDate: null,
		dueDate: null,
		estimateMinutes: null,
		assignees: [],
		lockedAt: null,
		lockedByName: null,
		openChangeRequestCount: 0,
		completedAt: null,
		createdBy: "user-1",
		createdByName: "Ayesha",
		updatedBy: "user-1",
		updatedByName: "Ayesha",
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
		...overrides,
	};
}

describe("groupMilestonesByStatus", () => {
	test("returns groups in the board order regardless of input order", () => {
		const groups = groupMilestonesByStatus([
			makeMilestone("done-1", "done"),
			makeMilestone("blocked-1", "blocked"),
			makeMilestone("todo-1", "todo"),
			makeMilestone("review-1", "in_review"),
		]);

		expect(groups.map((group) => group.status)).toEqual([
			"todo",
			"in_review",
			"blocked",
			"done",
		]);
	});

	test("drops a status with no rows so no empty header appears", () => {
		const groups = groupMilestonesByStatus([makeMilestone("todo-1", "todo")]);

		expect(groups).toHaveLength(1);
		expect(groups[0]?.status).toBe("todo");
	});

	test("keeps the API order inside a group", () => {
		const groups = groupMilestonesByStatus([
			makeMilestone("later", "todo", { dueDate: "2026-03-01" }),
			makeMilestone("sooner", "todo", { dueDate: "2026-02-01" }),
			makeMilestone("someday", "todo", { dueDate: null }),
		]);

		expect(groups[0]?.items.map((item) => item.id)).toEqual([
			"later",
			"sooner",
			"someday",
		]);
	});

	test("assigns every row to exactly one group", () => {
		const rows = [
			makeMilestone("a", "todo"),
			makeMilestone("b", "in_development"),
			makeMilestone("c", "in_development"),
			makeMilestone("d", "in_testing"),
			makeMilestone("e", "ready"),
			makeMilestone("f", "in_review"),
			makeMilestone("g", "blocked"),
			makeMilestone("h", "done"),
			makeMilestone("i", "cancelled"),
		];

		const groups = groupMilestonesByStatus(rows);
		const flat = groups.flatMap((group) => group.items.map((item) => item.id));

		expect(flat).toHaveLength(rows.length);
		expect(new Set(flat).size).toBe(rows.length);
		expect(groups.map((group) => group.status)).toEqual([
			...MILESTONE_STATUSES,
		]);
	});

	test("does not mutate the incoming page", () => {
		const rows = [makeMilestone("b", "done"), makeMilestone("a", "todo")];
		const snapshot = rows.map((row) => row.id);

		groupMilestonesByStatus(rows);

		expect(rows.map((row) => row.id)).toEqual(snapshot);
	});

	test("returns no groups for an empty page", () => {
		expect(groupMilestonesByStatus([])).toEqual([]);
	});
});

describe("groupCountLabel", () => {
	test("shows the total alone when the whole group is loaded", () => {
		expect(groupCountLabel(8, 8)).toBe("8");
	});

	test("says how many of the total are on screen when the page is partial", () => {
		expect(groupCountLabel(3, 8)).toBe("3 of 8");
	});

	test("never hides a stale total behind the loaded count", () => {
		expect(groupCountLabel(10, 8)).toBe("10 of 8");
	});

	test("reads zero for an empty group", () => {
		expect(groupCountLabel(0, 0)).toBe("0");
	});
});
