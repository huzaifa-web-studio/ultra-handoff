/**
 * Persistence for the collapsible sidebar sections.
 *
 * Why local storage: collapsing Projects, Channels or Direct messages is a
 * personal layout choice, not workspace data. It should survive a reload and a
 * trip to another page but never travel to a teammate.
 *
 * Why one shared key: the Settings disclosure already stored its open state in
 * `handoff:sidebar:expanded` as a `Record<string, boolean>`. Reusing the key and
 * the shape keeps that saved state working and means every section on the rail
 * speaks the same language.
 *
 * Why writes merge: several components read the record on mount and write their
 * own slice later. A write therefore merges into a fresh read, so toggling
 * Channels can never drop the saved Projects or Settings state.
 *
 * Used by: components/app-sidebar/sidebar-section.tsx and nav-main.tsx.
 */

import { useCallback, useEffect, useState } from "react";

/** Storage key shared by every collapsible section in the sidebar. */
export const SIDEBAR_SECTIONS_KEY = "handoff:sidebar:expanded";

/**
 * Utility for content that has no icon-only representation.
 *
 * Empty states, captions and count chips cannot render in the 3rem rail, so
 * they are removed there rather than left as clipped slivers. Shared so every
 * row uses the same breakpoint and the class name cannot drift.
 */
export const HIDDEN_IN_ICON_RAIL = "group-data-[collapsible=icon]:hidden";

/** One section name mapped to whether it is open. */
export type SidebarSections = Record<string, boolean>;

/**
 * Read a stored record, dropping anything that is not a boolean.
 *
 * The value lives in the browser, so it can be edited by hand or left behind by
 * an older version. A malformed entry must never crash the rail or leak a
 * non-boolean into `isExpanded`.
 */
export function parseSidebarSections(raw: string | null): SidebarSections {
	if (!raw) return {};

	try {
		const parsed: unknown = JSON.parse(raw);

		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return {};
		}

		return Object.fromEntries(
			Object.entries(parsed as Record<string, unknown>).filter(
				(entry): entry is [string, boolean] => typeof entry[1] === "boolean",
			),
		);
	} catch {
		// Invalid JSON, most likely a half written value. Start clean.
		return {};
	}
}

/** Apply a patch on top of the stored record. */
export function mergeSidebarSections(
	stored: SidebarSections,
	patch: SidebarSections,
): SidebarSections {
	return { ...stored, ...patch };
}

/** Read the record from local storage, tolerating a blocked storage API. */
export function readSidebarSections(): SidebarSections {
	if (typeof window === "undefined") return {};

	try {
		return parseSidebarSections(
			window.localStorage.getItem(SIDEBAR_SECTIONS_KEY),
		);
	} catch {
		// Private mode or a blocked storage origin. The rail still works, it
		// just forgets the choice on the next visit.
		return {};
	}
}

/** Merge a patch into the stored record and write it back. */
export function writeSidebarSections(patch: SidebarSections): void {
	if (typeof window === "undefined") return;

	try {
		const merged = mergeSidebarSections(readSidebarSections(), patch);
		window.localStorage.setItem(SIDEBAR_SECTIONS_KEY, JSON.stringify(merged));
	} catch {
		// Same as above: storage being unavailable is not a reason to fail the
		// toggle, it only costs persistence.
	}
}

/**
 * Section state for the current browser.
 *
 * Returns the whole record plus a setter, so a component that owns several
 * sections (Settings) and a component that owns one (Projects) use the same
 * mechanism. The setter is a no-op when the value already matches, which keeps
 * a duplicated click from writing storage twice.
 */
export function useSidebarSections() {
	const [sections, setSections] =
		useState<SidebarSections>(readSidebarSections);

	useEffect(() => {
		writeSidebarSections(sections);
	}, [sections]);

	const setSection = useCallback((key: string, open: boolean) => {
		setSections((previous) =>
			previous[key] === open ? previous : { ...previous, [key]: open },
		);
	}, []);

	return { sections, setSection };
}
