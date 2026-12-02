/**
 * Presence store.
 *
 * Why an external store instead of React context state: one person going
 * offline must repaint their avatar and nothing else. Context state re-renders
 * every consumer, which on a members table or a channel member list means every
 * row. Here each avatar subscribes to one user id through
 * `useSyncExternalStore`, so React only touches the components that render that
 * person.
 *
 * Why a plain module and not a class: the app has exactly one active workspace,
 * so there is one map. The provider replaces it on a snapshot and patches it on
 * an event; a workspace switch clears it.
 *
 * Used by: features/presence/provider.tsx, hooks.ts and presence-dot.tsx.
 */

import type { PresenceEntry } from "./api";

/** The fields a UI surface needs about one person. */
export type PersonPresence = {
	online: boolean;
	lastSeenAt: string | null;
};

/**
 * One shared object for "nothing known".
 *
 * `useSyncExternalStore` compares snapshots by identity, so returning a fresh
 * object for an unknown person would re-render forever. This constant is the
 * stable answer.
 */
export const UNKNOWN_PRESENCE: PersonPresence = {
	online: false,
	lastSeenAt: null,
};

let entries: ReadonlyMap<string, PersonPresence> = new Map();
const listeners = new Set<() => void>();

/** Notify every subscriber. The store is small and changes are rare. */
function emit(): void {
	for (const listener of listeners) listener();
}

/** Replace the whole map from a fresh snapshot. */
export function replacePresence(users: PresenceEntry[]): void {
	const next = new Map<string, PersonPresence>();
	let changed = false;

	for (const user of users) {
		const current = entries.get(user.userId);

		/*
		 * Reuse the existing object when the values are equal. A five minute
		 * snapshot usually changes nothing, and handing every avatar a new
		 * object would repaint the whole page for a refresh that learned
		 * nothing.
		 */
		if (
			current &&
			current.online === user.online &&
			current.lastSeenAt === user.lastSeenAt
		) {
			next.set(user.userId, current);
			continue;
		}

		next.set(user.userId, {
			online: user.online,
			lastSeenAt: user.lastSeenAt,
		});
		changed = true;
	}

	if (!changed && next.size === entries.size) return;

	entries = next;
	emit();
}

/** Apply one realtime transition. */
export function applyPresenceChange(
	userId: string,
	online: boolean,
	lastSeenAt: string,
): void {
	const current = entries.get(userId);

	// Two identical frames (a reconnect replay, for example) must not wake every
	// avatar for nothing.
	if (
		current &&
		current.online === online &&
		current.lastSeenAt === lastSeenAt
	) {
		return;
	}

	const next = new Map(entries);

	next.set(userId, { online, lastSeenAt });
	entries = next;
	emit();
}

/** Forget everything, used when the active workspace changes. */
export function clearPresence(): void {
	if (entries.size === 0) return;

	entries = new Map();
	emit();
}

/** Subscribe to any change. */
export function subscribePresence(listener: () => void): () => void {
	listeners.add(listener);

	return () => {
		listeners.delete(listener);
	};
}

/** Read one person's presence. Stable identity while nothing changes. */
export function readPresence(
	userId: string | null | undefined,
): PersonPresence {
	if (!userId) return UNKNOWN_PRESENCE;

	return entries.get(userId) ?? UNKNOWN_PRESENCE;
}
