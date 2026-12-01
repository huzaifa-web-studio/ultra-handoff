/**
 * Milestone filter memory tests.
 *
 * The memory is a convenience, so every read has to survive a stale or edited
 * value. These tests pin the round trip, that the search is not stored, and
 * that an unknown status falls back to the neutral default.
 */

import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import {
	readMilestoneFilters,
	writeMilestoneFilters,
} from "./milestone-filter-memory";
import { EMPTY_MILESTONE_FILTERS, type MilestoneFilters } from "./schema";
import {
	installWindowStorage,
	type TestStorage,
} from "./window-storage.test-support";

let storage: TestStorage;
let restoreWindow: () => void;

beforeEach(() => {
	const installed = installWindowStorage();
	storage = installed.storage;
	restoreWindow = installed.restore;
});

afterEach(() => {
	restoreWindow();
});

const FILTERS: MilestoneFilters = {
	...EMPTY_MILESTONE_FILTERS,
	status: "blocked",
	sort: "createdAt",
	direction: "desc",
	assigneeUserIds: ["user-1", "user-2"],
	mine: true,
	due: "week",
	locked: "locked",
};

describe("milestone filter memory", () => {
	it("round trips the filters and the view", () => {
		writeMilestoneFilters("org", "project", FILTERS, "board");

		const memory = readMilestoneFilters("org", "project");

		expect(memory.view).toBe("board");
		expect(memory.filters).toMatchObject({
			status: "blocked",
			sort: "createdAt",
			direction: "desc",
			assigneeUserIds: ["user-1", "user-2"],
			mine: true,
			due: "week",
			locked: "locked",
		});
	});

	it("never stores the search text", () => {
		writeMilestoneFilters(
			"org",
			"project",
			{ ...FILTERS, search: "invoice" },
			"list",
		);

		const memory = readMilestoneFilters("org", "project");

		expect(memory.filters.search).toBeUndefined();
	});

	it("isolates projects inside one organization", () => {
		writeMilestoneFilters("org", "first", FILTERS, "board");
		writeMilestoneFilters("org", "second", EMPTY_MILESTONE_FILTERS, "list");

		expect(readMilestoneFilters("org", "first").view).toBe("board");
		expect(readMilestoneFilters("org", "second").view).toBe("list");
	});

	it("falls back to neutral values for an unknown stored status", () => {
		storage.setItem(
			"handoff:milestone-filters",
			JSON.stringify({
				"org/project": {
					status: "archived",
					sort: "unknown",
					direction: "sideways",
					assigneeUserIds: "user-1",
					mine: "yes",
					due: "tomorrow",
					locked: "sometimes",
					view: "grid",
					updatedAt: 1,
				},
			}),
		);

		const memory = readMilestoneFilters("org", "project");

		expect(memory.view).toBe("list");
		expect(memory.filters.status).toBe("active");
		expect(memory.filters.sort).toBe("dueDate");
		expect(memory.filters.direction).toBe("asc");
		expect(memory.filters.assigneeUserIds).toEqual([]);
		expect(memory.filters.mine).toBe(false);
		expect(memory.filters.due).toBe("any");
		expect(memory.filters.locked).toBe("any");
	});

	it("returns defaults when storage holds broken JSON", () => {
		storage.setItem("handoff:milestone-filters", "{not json");

		const memory = readMilestoneFilters("org", "project");

		expect(memory).toEqual({ filters: {}, view: "list" });
	});
});
