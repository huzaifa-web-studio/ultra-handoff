"use client";

/**
 * Per project memory of the last open milestone and each milestone's tab.
 *
 * Why local storage: the URL is the live selection, but leaving the milestones
 * tab and coming back should resume where the reader was. A fresh visit carries
 * no selection in the URL, so the URL alone cannot restore it.
 *
 * The memory stores two things:
 *   - the milestone to reopen when the tab is entered with no selection
 *   - the last tab of every milestone, so switching back to a milestone lands
 *     on Overview, Scope or Comments exactly as it was left
 *
 * Closing the detail clears only the "reopen" marker. The per milestone tab is
 * kept, so opening the same milestone again resumes its tab.
 *
 * Storage is a convenience only: a disabled or full store falls back to no
 * memory for this session.
 *
 * Used by: use-selection-memory.ts and the milestones route.
 */

import { isMilestoneTabKey, type MilestoneTabKey } from "./tabs";

/** The remembered state of one project's milestones tab. */
export type MilestoneMemory = {
	/** The milestone to reopen on the next visit, or null after an explicit close. */
	lastMilestoneId: string | null;
	/** The last tab of each milestone that has been visited. */
	tabs: Record<string, MilestoneTabKey>;
};

/** An empty memory, used when storage is unavailable or malformed. */
const EMPTY_MEMORY: MilestoneMemory = { lastMilestoneId: null, tabs: {} };

/** Storage key for one project. The slug is stable and needs no fetch. */
function storageKey(orgSlug: string, projectSlug: string): string {
	return `handoff:milestone-memory:${orgSlug}:${projectSlug}`;
}

/** Read the memory, ignoring anything malformed. */
export function readMilestoneMemory(
	orgSlug: string,
	projectSlug: string,
): MilestoneMemory {
	if (typeof window === "undefined") return EMPTY_MEMORY;

	try {
		const raw = window.localStorage.getItem(storageKey(orgSlug, projectSlug));

		if (!raw) return EMPTY_MEMORY;

		const parsed: unknown = JSON.parse(raw);

		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return EMPTY_MEMORY;
		}

		const record = parsed as Record<string, unknown>;
		const lastMilestoneId =
			typeof record.lastMilestoneId === "string" &&
			record.lastMilestoneId.length > 0
				? record.lastMilestoneId
				: null;
		const tabs: Record<string, MilestoneTabKey> = {};

		if (
			record.tabs &&
			typeof record.tabs === "object" &&
			!Array.isArray(record.tabs)
		) {
			for (const [id, value] of Object.entries(
				record.tabs as Record<string, unknown>,
			)) {
				if (typeof value === "string" && isMilestoneTabKey(value)) {
					tabs[id] = value;
				}
			}
		}

		return { lastMilestoneId, tabs };
	} catch {
		return EMPTY_MEMORY;
	}
}

/** Persist the memory. A failure must never break the UI. */
export function writeMilestoneMemory(
	orgSlug: string,
	projectSlug: string,
	memory: MilestoneMemory,
): void {
	if (typeof window === "undefined") return;

	try {
		window.localStorage.setItem(
			storageKey(orgSlug, projectSlug),
			JSON.stringify(memory),
		);
	} catch {
		// A full or disabled store is not an error the reader needs to see.
	}
}

/** Remember the open milestone and its current tab. */
export function rememberOpenMilestone(
	orgSlug: string,
	projectSlug: string,
	milestoneId: string,
	tab: MilestoneTabKey,
): void {
	const memory = readMilestoneMemory(orgSlug, projectSlug);

	if (
		memory.lastMilestoneId === milestoneId &&
		memory.tabs[milestoneId] === tab
	) {
		return;
	}

	writeMilestoneMemory(orgSlug, projectSlug, {
		lastMilestoneId: milestoneId,
		tabs: { ...memory.tabs, [milestoneId]: tab },
	});
}

/** Clear the reopen marker, keeping every per milestone tab. */
export function forgetOpenMilestone(
	orgSlug: string,
	projectSlug: string,
): void {
	const memory = readMilestoneMemory(orgSlug, projectSlug);

	if (memory.lastMilestoneId === null) return;

	writeMilestoneMemory(orgSlug, projectSlug, {
		...memory,
		lastMilestoneId: null,
	});
}

/** Drop every trace of a milestone that no longer exists. */
export function forgetMilestone(
	orgSlug: string,
	projectSlug: string,
	milestoneId: string,
): void {
	const memory = readMilestoneMemory(orgSlug, projectSlug);

	if (!(milestoneId in memory.tabs) && memory.lastMilestoneId !== milestoneId) {
		return;
	}

	const tabs = { ...memory.tabs };
	delete tabs[milestoneId];

	writeMilestoneMemory(orgSlug, projectSlug, {
		lastMilestoneId:
			memory.lastMilestoneId === milestoneId ? null : memory.lastMilestoneId,
		tabs,
	});
}

/** The remembered tab of one milestone, or null when it was never visited. */
export function milestoneTabFor(
	orgSlug: string,
	projectSlug: string,
	milestoneId: string,
): MilestoneTabKey | null {
	return readMilestoneMemory(orgSlug, projectSlug).tabs[milestoneId] ?? null;
}

/**
 * Resolve the tab the detail should open on.
 *
 * An explicit URL value always wins, because notification links depend on it.
 * A link that carries only `?milestone=<id>` falls back to the milestone's
 * remembered tab instead of Overview, so it behaves like a row click and never
 * overwrites the memory with a default the reader did not choose.
 */
export function resolveSelectedTab(
	orgSlug: string,
	projectSlug: string,
	milestoneId: string | null,
	explicitTab: MilestoneTabKey | null,
): MilestoneTabKey {
	if (explicitTab) return explicitTab;
	if (!milestoneId) return "overview";

	return milestoneTabFor(orgSlug, projectSlug, milestoneId) ?? "overview";
}
