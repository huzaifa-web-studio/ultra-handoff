/**
 * Milestone selection memory tests.
 *
 * Why these exist: the memory decides what reopens when the reader returns to
 * the milestones tab, and which tab a milestone resumes on. A wrong merge can
 * reopen a deleted milestone or silently forget a tab, and both are hard to
 * notice until a reader complains.
 */

import { afterEach, beforeEach, describe, expect, it } from "bun:test";

import {
	forgetMilestone,
	forgetOpenMilestone,
	milestoneTabFor,
	readMilestoneMemory,
	rememberOpenMilestone,
	resolveSelectedTab,
} from "./selection-memory";

/** A tiny localStorage replacement for the test process. */
class FakeStorage {
	private data = new Map<string, string>();

	getItem(key: string): string | null {
		return this.data.get(key) ?? null;
	}

	setItem(key: string, value: string): void {
		this.data.set(key, value);
	}

	removeItem(key: string): void {
		this.data.delete(key);
	}
}

let storage: FakeStorage;

beforeEach(() => {
	storage = new FakeStorage();
	// The module reads the browser global lazily, so a minimal window is enough.
	(globalThis as { window?: unknown }).window = { localStorage: storage };
});

afterEach(() => {
	delete (globalThis as { window?: unknown }).window;
});

describe("milestone selection memory", () => {
	it("remembers the open milestone and its tab", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comments");

		const memory = readMilestoneMemory("acme", "website");

		expect(memory.lastMilestoneId).toBe("m-1");
		expect(memory.tabs["m-1"]).toBe("comments");
		expect(milestoneTabFor("acme", "website", "m-1")).toBe("comments");
	});

	it("keeps each milestone's own tab", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comments");
		rememberOpenMilestone("acme", "website", "m-2", "scope");

		expect(milestoneTabFor("acme", "website", "m-1")).toBe("comments");
		expect(milestoneTabFor("acme", "website", "m-2")).toBe("scope");
		expect(readMilestoneMemory("acme", "website").lastMilestoneId).toBe("m-2");
	});

	it("clears the reopen marker but keeps the tabs on close", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comment:root-1");
		forgetOpenMilestone("acme", "website");

		const memory = readMilestoneMemory("acme", "website");

		expect(memory.lastMilestoneId).toBeNull();
		expect(memory.tabs["m-1"]).toBe("comment:root-1");
	});

	it("updates the tab of the open milestone", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comments");
		rememberOpenMilestone("acme", "website", "m-1", "overview");

		const memory = readMilestoneMemory("acme", "website");

		expect(memory.lastMilestoneId).toBe("m-1");
		expect(memory.tabs["m-1"]).toBe("overview");
	});

	it("uses the explicit URL tab over the remembered one", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comments");

		expect(resolveSelectedTab("acme", "website", "m-1", "scope")).toBe("scope");
	});

	it("lets an explicit Overview choice beat the remembered tab", () => {
		// Regression: the URL used to drop `overview`, so clicking the Overview
		// tab fell back to the remembered Comments tab and looked like a no-op.
		rememberOpenMilestone("acme", "website", "m-1", "comments");

		expect(resolveSelectedTab("acme", "website", "m-1", "overview")).toBe(
			"overview",
		);
	});

	it("falls back to the remembered tab when the link omits one", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comment:root-1");

		expect(resolveSelectedTab("acme", "website", "m-1", null)).toBe(
			"comment:root-1",
		);
	});

	it("defaults to Overview when the milestone has no memory", () => {
		expect(resolveSelectedTab("acme", "website", "m-9", null)).toBe("overview");
		expect(resolveSelectedTab("acme", "website", null, null)).toBe("overview");
	});

	it("drops every trace of a deleted milestone", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comments");
		rememberOpenMilestone("acme", "website", "m-2", "overview");

		forgetMilestone("acme", "website", "m-1");

		const memory = readMilestoneMemory("acme", "website");

		expect(memory.tabs["m-1"]).toBeUndefined();
		expect(memory.lastMilestoneId).toBe("m-2");
	});

	it("clears the marker when the deleted milestone was the open one", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comments");
		forgetMilestone("acme", "website", "m-1");

		expect(readMilestoneMemory("acme", "website").lastMilestoneId).toBeNull();
	});

	it("ignores malformed storage and unknown tabs", () => {
		storage.setItem(
			"handoff:milestone-memory:acme:website",
			JSON.stringify({
				lastMilestoneId: 42,
				tabs: { "m-1": "settings", "m-2": "comments" },
			}),
		);

		const memory = readMilestoneMemory("acme", "website");

		expect(memory.lastMilestoneId).toBeNull();
		expect(memory.tabs["m-1"]).toBeUndefined();
		expect(memory.tabs["m-2"]).toBe("comments");
	});

	it("keeps projects apart", () => {
		rememberOpenMilestone("acme", "website", "m-1", "comments");
		rememberOpenMilestone("acme", "app", "m-9", "overview");

		expect(readMilestoneMemory("acme", "website").lastMilestoneId).toBe("m-1");
		expect(readMilestoneMemory("acme", "app").lastMilestoneId).toBe("m-9");
	});
});
