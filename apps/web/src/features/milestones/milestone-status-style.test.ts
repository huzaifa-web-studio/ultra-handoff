/**
 * Milestone status style map tests.
 *
 * Why these cases: the list card, the board column and the group header now
 * derive their background from the status ink at 10% opacity. A missing theme
 * token fails silently (the class renders no colour), so the map is pinned to
 * the stylesheet. The icon set is also pinned as distinct, because colour
 * alone must not be the way a status is told apart.
 */

import { describe, expect, test } from "bun:test";

import {
	MILESTONE_STATUS_BADGE_CLASSES,
	MILESTONE_STATUS_FILTER_ICONS,
	MILESTONE_STATUS_ICONS,
	MILESTONE_STATUS_SURFACE_CLASSES,
	MILESTONE_STATUS_TEXT_CLASSES,
	milestoneStatusTextClass,
} from "./milestone-status-style";
import { MILESTONE_STATUSES, type MilestoneStatus } from "./schema";

/** Status name as it appears in a token or class. */
function kebab(status: MilestoneStatus): string {
	return status.replaceAll("_", "-");
}

/** The shared stylesheet, read once for the token checks. */
const stylesheet = await Bun.file(
	new URL("../../../../../packages/ui/src/styles/global.css", import.meta.url),
).text();

describe("milestone status maps", () => {
	test("every status is present in every map", () => {
		for (const status of MILESTONE_STATUSES) {
			expect(MILESTONE_STATUS_TEXT_CLASSES[status]).toBeTruthy();
			expect(MILESTONE_STATUS_SURFACE_CLASSES[status]).toBeTruthy();
			expect(MILESTONE_STATUS_BADGE_CLASSES[status]).toBeTruthy();
			expect(MILESTONE_STATUS_ICONS[status]).toBeTruthy();
		}
	});

	test("surface tints use the status ink at eight percent, not the pastel badge", () => {
		/*
		 * Eight percent, not ten: ten pushed the overdue marker below the 4.5:1
		 * AA floor on every light tint. This test pins the value that the
		 * contrast audit approved, so a future "make it stronger" cannot
		 * silently reintroduce the failure.
		 */
		for (const status of MILESTONE_STATUSES) {
			expect(MILESTONE_STATUS_SURFACE_CLASSES[status]).toBe(
				`bg-milestone-${kebab(status)}/8`,
			);
		}
	});

	test("surface tints are unique per status", () => {
		const values = MILESTONE_STATUSES.map(
			(status) => MILESTONE_STATUS_SURFACE_CLASSES[status],
		);

		expect(new Set(values).size).toBe(MILESTONE_STATUSES.length);
	});

	test("badges keep the solid pastel token so a small label stays readable", () => {
		for (const status of MILESTONE_STATUSES) {
			expect(MILESTONE_STATUS_BADGE_CLASSES[status]).toContain(
				`bg-milestone-${kebab(status)}-bg`,
			);
			expect(MILESTONE_STATUS_BADGE_CLASSES[status]).toContain(
				MILESTONE_STATUS_TEXT_CLASSES[status],
			);
		}
	});

	test("each status has its own icon so colour is not the only cue", () => {
		const icons = MILESTONE_STATUSES.map(
			(status) => MILESTONE_STATUS_ICONS[status],
		);

		expect(new Set(icons).size).toBe(MILESTONE_STATUSES.length);
	});

	test("the filter map covers both aggregates and every status", () => {
		expect(Object.keys(MILESTONE_STATUS_FILTER_ICONS).sort()).toEqual(
			["active", "all", ...MILESTONE_STATUSES].sort(),
		);
	});

	test("aggregate filters do not borrow a real status icon", () => {
		const statusIcons = new Set(Object.values(MILESTONE_STATUS_ICONS));

		expect(statusIcons.has(MILESTONE_STATUS_FILTER_ICONS.all)).toBe(false);
		expect(statusIcons.has(MILESTONE_STATUS_FILTER_ICONS.active)).toBe(false);
	});

	test("aggregate filters keep the default text colour", () => {
		expect(milestoneStatusTextClass("all")).toBe("");
		expect(milestoneStatusTextClass("active")).toBe("");

		for (const status of MILESTONE_STATUSES) {
			expect(milestoneStatusTextClass(status)).toBe(
				MILESTONE_STATUS_TEXT_CLASSES[status],
			);
		}
	});
});

describe("milestone status tokens", () => {
	test("every ink and pastel token is declared for both themes", () => {
		for (const status of MILESTONE_STATUSES) {
			const token = kebab(status);
			const ink = new RegExp(`^\\s*--milestone-${token}:`, "gm");
			const pastel = new RegExp(`^\\s*--milestone-${token}-bg:`, "gm");

			// Light and dark each declare the pair, so two matches is the floor.
			expect(stylesheet.match(ink)?.length ?? 0).toBeGreaterThanOrEqual(2);
			expect(stylesheet.match(pastel)?.length ?? 0).toBeGreaterThanOrEqual(2);
		}
	});

	test("every status ink is mapped into the Tailwind theme", () => {
		for (const status of MILESTONE_STATUSES) {
			const token = kebab(status);

			expect(stylesheet).toContain(
				`--color-milestone-${token}: var(--milestone-${token});`,
			);
			expect(stylesheet).toContain(
				`--color-milestone-${token}-bg: var(--milestone-${token}-bg);`,
			);
		}
	});
});
