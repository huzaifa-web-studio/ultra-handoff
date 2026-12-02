/**
 * Presence hooks.
 *
 * Why a selector hook instead of returning the whole map: an avatar should
 * re-render only when its own person changes. `useSyncExternalStore` with a
 * per-user snapshot is the cheapest way to get that in React 19 without a
 * selector library.
 *
 * Used by: components/presence-dot.tsx and any surface that needs the text.
 */

import { useCallback, useSyncExternalStore } from "react";

import {
	type PersonPresence,
	readPresence,
	subscribePresence,
	UNKNOWN_PRESENCE,
} from "./store";

/** Read one person's presence, or the shared unknown value. */
export function usePresence(userId: string | null | undefined): PersonPresence {
	const getSnapshot = useCallback(() => readPresence(userId), [userId]);

	// SPA mode: there is no server render, but React still wants all three
	// arguments at the type level. The server snapshot is the stable unknown.
	return useSyncExternalStore(
		subscribePresence,
		getSnapshot,
		() => UNKNOWN_PRESENCE,
	);
}
