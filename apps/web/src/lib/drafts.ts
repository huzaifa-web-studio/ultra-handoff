"use client";

/**
 * Draft persistence for a conversation or a comment thread.
 *
 * Why local storage: a half written message or reply should survive a reload, a
 * route change or a workspace tab switch. The key is per scope, so two chats or
 * two threads never share a draft. Storage is a convenience only; a disabled
 * store falls back to in-memory state for the mount.
 *
 * Why a namespace: direct messages keep the key they have always used, so an
 * upgrade does not silently drop a draft that was written before this module
 * moved out of the messages feature.
 *
 * Used by: messages/message-composer.tsx and
 * milestones/comments/comment-composer.tsx.
 */

/** The surfaces that keep a draft. */
export type DraftNamespace = "dm" | "comment";

/** Storage key for one draft scope. */
export function draftStorageKey(
	namespace: DraftNamespace,
	orgSlug: string,
	scope: string,
): string {
	return `handoff:${namespace}-draft:${orgSlug}:${scope}`;
}

/** Read a stored draft, ignoring anything malformed. */
export function readDraft(key: string): unknown[] {
	if (typeof window === "undefined") return [];

	try {
		const raw = window.localStorage.getItem(key);
		if (!raw) return [];

		const parsed: unknown = JSON.parse(raw);

		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

/** Persist a draft. A failure must never interrupt typing. */
export function writeDraft(key: string, value: unknown[]): void {
	if (typeof window === "undefined") return;

	try {
		if (value.length === 0) {
			window.localStorage.removeItem(key);
			return;
		}

		window.localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// A full or disabled store is not something to interrupt the writer for.
	}
}
