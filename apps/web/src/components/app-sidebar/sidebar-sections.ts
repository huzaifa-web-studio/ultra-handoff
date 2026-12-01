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
 * Why one shared snapshot: every hook in the tab reads and writes the same
 * module level record. Per component copies let a toggle on one section write
 * another section's stale value back, which silently reverted it.
 *
 * Why writes merge: a write is a single key patch, merged into a fresh storage
 * read, so it can never drop the saved Projects, Channels, Archived or Settings
 * state.
 *
 * Used by: components/app-sidebar/sidebar-section.tsx and nav-main.tsx.
 */

import { useCallback, useSyncExternalStore } from "react";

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
 * One shared snapshot for every section hook in this tab.
 *
 * Why not `useState` per component: each hook used to read the whole record on
 * mount and write the whole record back on change. Two sections mounted at the
 * same time therefore held separate copies, and toggling one wrote the other's
 * old value back, silently undoing it. A single module level snapshot is the
 * only copy, so every toggle is applied to the current state.
 */
const SERVER_SECTIONS: SidebarSections = {};

let cachedSections: SidebarSections | null = null;
const listeners = new Set<() => void>();

/** Current record, read from storage once and then kept in memory. */
function getSectionsSnapshot(): SidebarSections {
	if (cachedSections === null) {
		cachedSections = readSidebarSections();
	}

	return cachedSections;
}

/** The server has no storage, so it always renders every section closed. */
function getServerSectionsSnapshot(): SidebarSections {
	return SERVER_SECTIONS;
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);

	return () => {
		listeners.delete(listener);
	};
}

/**
 * Write one section and notify every mounted hook.
 *
 * Only the changed key is persisted. `writeSidebarSections` merges it into a
 * fresh read, so another section's newer value can never be overwritten by a
 * stale copy.
 */
export function setSidebarSection(key: string, open: boolean): void {
	const current = getSectionsSnapshot();

	if (current[key] === open) return;

	cachedSections = { ...current, [key]: open };
	writeSidebarSections({ [key]: open });

	for (const listener of listeners) {
		listener();
	}
}

/*
 * Another tab changing the same key should update this one. The browser fires
 * `storage` only for other documents, so this listener never reacts to our own
 * writes. Storage being unavailable leaves the in-memory snapshot working.
 */
if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		if (event.key !== SIDEBAR_SECTIONS_KEY) return;

		cachedSections = null;

		for (const listener of listeners) {
			listener();
		}
	});
}

/**
 * Section state for the current browser, shared by every caller in the tab.
 *
 * Returns the whole record plus a setter, so a component that owns several
 * sections (Settings) and a component that owns one (Projects) use the same
 * mechanism.
 */
export function useSidebarSections() {
	const sections = useSyncExternalStore(
		subscribe,
		getSectionsSnapshot,
		getServerSectionsSnapshot,
	);

	const setSection = useCallback((key: string, open: boolean) => {
		setSidebarSection(key, open);
	}, []);

	return { sections, setSection };
}
