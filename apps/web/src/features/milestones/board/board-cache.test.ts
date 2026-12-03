/**
 * Board reducer tests.
 *
 * A drag is optimistic: the card moves before the request returns, and the
 * column totals and the per status counts have to move with it. These tests pin
 * that arithmetic, the no-op cases, and the realtime upsert that replaces a
 * card in place or moves it when its status changed.
 */

import { describe, expect, it } from "bun:test";

import type {
	MilestoneBoardResponse,
	MilestoneCounts,
	MilestoneSummary,
} from "../api";
import {
	moveMilestoneInBoard,
	removeMilestoneFromBoard,
	upsertMilestoneInBoard,
} from "../cache";
import { MILESTONE_STATUSES, type MilestoneStatus } from "../schema";

/** One summary with the fields a board card renders. */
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
		createdBy: null,
		createdByName: null,
		updatedBy: null,
		updatedByName: null,
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
		...overrides,
	};
}

const ACTIVE: readonly MilestoneStatus[] = [
	"todo",
	"in_development",
	"in_testing",
	"ready",
	"in_review",
	"blocked",
];

/** The counts key each status writes to. */
const COUNT_KEY: Record<MilestoneStatus, keyof MilestoneCounts> = {
	todo: "todo",
	in_development: "inDevelopment",
	in_testing: "inTesting",
	ready: "ready",
	in_review: "inReview",
	blocked: "blocked",
	done: "done",
	cancelled: "cancelled",
};

/** Build a board with a few cards per status. */
function makeBoard(
	layout: Partial<Record<MilestoneStatus, string[]>>,
	columnLimit = 50,
): MilestoneBoardResponse {
	const counts: MilestoneCounts = {
		all: 0,
		active: 0,
		todo: 0,
		inDevelopment: 0,
		inTesting: 0,
		ready: 0,
		inReview: 0,
		blocked: 0,
		done: 0,
		cancelled: 0,
	};

	const columns = MILESTONE_STATUSES.map((status) => {
		const items = (layout[status] ?? []).map((id) => makeMilestone(id, status));
		const total = items.length;

		counts[COUNT_KEY[status]] = total;
		counts.all += total;
		if (ACTIVE.includes(status)) counts.active += total;

		return { status, items, total, hasMore: false };
	});

	return {
		organizationId: "org-1",
		projectId: "project-1",
		viewer: {
			userId: "user-1",
			canWrite: true,
			canTickChecklist: true,
			canComment: true,
			canLock: true,
			canWriteTestScope: false,
			canWriteReviewScope: false,
			archived: false,
		},
		counts,
		columns,
		columnLimit,
	};
}

function columnOf(board: MilestoneBoardResponse, status: MilestoneStatus) {
	return board.columns.find((column) => column.status === status);
}

describe("moveMilestoneInBoard", () => {
	it("moves a card between columns and updates both totals", () => {
		const board = makeBoard({ todo: ["a", "b"], in_development: ["c"] });
		const card = columnOf(board, "todo")?.items[0];

		if (!card) throw new Error("fixture missing");

		const next = moveMilestoneInBoard(board, card, "in_development");

		expect(columnOf(next, "todo")?.items.map((item) => item.id)).toEqual(["b"]);
		expect(columnOf(next, "todo")?.total).toBe(1);
		expect(
			columnOf(next, "in_development")?.items.map((item) => item.id),
		).toEqual(["a", "c"]);
		expect(columnOf(next, "in_development")?.total).toBe(2);
	});

	it("adjusts the counts, including active when moving to a terminal state", () => {
		const board = makeBoard({ todo: ["a"] });
		const card = columnOf(board, "todo")?.items[0];

		if (!card) throw new Error("fixture missing");

		const next = moveMilestoneInBoard(board, card, "done");

		expect(next.counts.todo).toBe(0);
		expect(next.counts.done).toBe(1);
		expect(next.counts.all).toBe(1);
		expect(next.counts.active).toBe(0);
	});

	it("is a no-op when the card is already in the target column", () => {
		const board = makeBoard({ todo: ["a"] });
		const card = columnOf(board, "todo")?.items[0];

		if (!card) throw new Error("fixture missing");

		const next = moveMilestoneInBoard(board, card, "todo");

		expect(next).toBe(board);
	});

	it("is a no-op for a card that is not on the board", () => {
		const board = makeBoard({ todo: ["a"] });
		const next = moveMilestoneInBoard(
			board,
			makeMilestone("missing", "todo"),
			"done",
		);

		expect(next).toBe(board);
	});

	it("keeps a capped column capped and recomputes hasMore", () => {
		const board = makeBoard({ todo: ["a"], done: ["b", "c"] }, 2);
		const card = columnOf(board, "todo")?.items[0];

		if (!card) throw new Error("fixture missing");

		const next = moveMilestoneInBoard(board, card, "done");

		expect(columnOf(next, "done")?.items).toHaveLength(2);
		expect(columnOf(next, "done")?.total).toBe(3);
		expect(columnOf(next, "done")?.hasMore).toBe(true);
	});
});

describe("upsertMilestoneInBoard", () => {
	it("replaces a card in place when the status did not change", () => {
		const board = makeBoard({ todo: ["a"] });
		const next = upsertMilestoneInBoard(
			board,
			makeMilestone("a", "todo", { title: "Renamed" }),
		);

		expect(columnOf(next, "todo")?.items[0]?.title).toBe("Renamed");
		expect(next.counts.todo).toBe(1);
	});

	it("moves a card whose status changed", () => {
		const board = makeBoard({ todo: ["a"] });
		const next = upsertMilestoneInBoard(board, makeMilestone("a", "in_review"));

		expect(columnOf(next, "todo")?.items).toHaveLength(0);
		expect(columnOf(next, "in_review")?.items[0]?.id).toBe("a");
		expect(next.counts.inReview).toBe(1);
		expect(next.counts.todo).toBe(0);
	});

	it("leaves the board alone when the card was filtered out", () => {
		const board = makeBoard({ todo: ["a"] });
		const next = upsertMilestoneInBoard(board, makeMilestone("hidden", "todo"));

		expect(next).toBe(board);
	});
});

describe("removeMilestoneFromBoard", () => {
	it("removes the card and decrements the status, all and active counts", () => {
		const board = makeBoard({ todo: ["a", "b"] });
		const next = removeMilestoneFromBoard(board, "a");

		expect(columnOf(next, "todo")?.items.map((item) => item.id)).toEqual(["b"]);
		expect(columnOf(next, "todo")?.total).toBe(1);
		expect(next.counts.todo).toBe(1);
		expect(next.counts.all).toBe(1);
		expect(next.counts.active).toBe(1);
	});

	it("is a no-op for an unknown id", () => {
		const board = makeBoard({ todo: ["a"] });
		const next = removeMilestoneFromBoard(board, "missing");

		expect(next).toBe(board);
	});
});
