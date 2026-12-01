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
