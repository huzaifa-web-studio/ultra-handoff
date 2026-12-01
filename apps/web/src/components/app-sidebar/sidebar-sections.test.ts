/**
 * Sidebar section storage tests.
 *
 * Why these exist: the record is written by several components and read from a
 * value a browser can hand back malformed. A parse that trusts the payload, or
 * a write that replaces instead of merging, silently loses a reader's layout.
 */

import { describe, expect, it } from "bun:test";

import {
	HIDDEN_IN_ICON_RAIL,
	mergeSidebarSections,
	parseSidebarSections,
	SIDEBAR_SECTIONS_KEY,
	setSidebarSection,
} from "./sidebar-sections";

describe("parseSidebarSections", () => {
	it("returns an empty record for a missing value", () => {
		expect(parseSidebarSections(null)).toEqual({});
		expect(parseSidebarSections("")).toEqual({});
	});

	it("keeps boolean entries", () => {
		expect(parseSidebarSections('{"Settings":true,"channels":false}')).toEqual({
			Settings: true,
			channels: false,
		});
	});

	it("drops entries that are not booleans", () => {
		expect(
			parseSidebarSections(
				'{"Settings":true,"projects":"yes","direct-messages":1,"archived":null}',
			),
		).toEqual({ Settings: true });
	});

	it("ignores a payload that is not an object", () => {
		expect(parseSidebarSections("[]")).toEqual({});
		expect(parseSidebarSections("true")).toEqual({});
		expect(parseSidebarSections("42")).toEqual({});
	});

	it("survives invalid JSON", () => {
		expect(parseSidebarSections('{"Settings":')).toEqual({});
	});
});

describe("mergeSidebarSections", () => {
	it("applies the patch without dropping another section", () => {
		expect(
			mergeSidebarSections(
				{ Settings: true, projects: false },
				{ projects: true },
			),
		).toEqual({ Settings: true, projects: true });
	});

	it("lets the patch win for the same key", () => {
		expect(
			mergeSidebarSections({ channels: true }, { channels: false }),
		).toEqual({ channels: false });
	});
});

describe("HIDDEN_IN_ICON_RAIL", () => {
	it("is scoped to the collapsed rail", () => {
		expect(HIDDEN_IN_ICON_RAIL).toBe("group-data-[collapsible=icon]:hidden");
	});
});

describe("setSidebarSection", () => {
	it("patches one key without dropping the others", () => {
		/*
		 * Regression guard for the shared-store bug: two sections toggled in a
		 * row must both survive. A per-component copy wrote the other key back
		 * with its old value, so the second toggle silently reverted the first.
		 */
		const store = new Map<string, string>();
		const fakeWindow = {
			localStorage: {
				getItem: (key: string) => store.get(key) ?? null,
				setItem: (key: string, value: string) => {
					store.set(key, value);
				},
			},
		};

		const hadWindow = "window" in globalThis;
		const previousWindow = (globalThis as { window?: unknown }).window;

		Object.defineProperty(globalThis, "window", {
			value: fakeWindow,
			configurable: true,
		});

		try {
			setSidebarSection("projects", true);
			setSidebarSection("channels", true);

			expect(
				parseSidebarSections(store.get(SIDEBAR_SECTIONS_KEY) ?? null),
			).toEqual({ projects: true, channels: true });
		} finally {
			if (hadWindow) {
				Object.defineProperty(globalThis, "window", {
					value: previousWindow,
					configurable: true,
				});
			} else {
				delete (globalThis as { window?: unknown }).window;
			}
		}
	});
});
