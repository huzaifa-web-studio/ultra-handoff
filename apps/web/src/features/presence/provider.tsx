"use client";

/**
 * Workspace presence provider.
 *
 * Why mounted at the app shell: presence is read by the sidebar, the members
 * table, the profile page, hover cards and the conversation header. A provider
 * at the shell keeps one snapshot and one event subscription for all of them.
 *
 * Why it does not open a socket: the notification provider already owns the one
 * personal connection and forwards every frame through `user-events`. Presence
 * subscribes there, so a tab still holds exactly one socket.
 *
 * Cost: one small request on load, then every change is a push. The interval is
 * only a safety net for a frame that was missed while the machine slept, and it
 * pauses while the tab is in the background.
 *
 * Used by: routes/_app.tsx.
 */

import type { PresenceChangedPayload, RealtimeEnvelope } from "@org/api";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useEffect } from "react";

import { useUserRealtimeEvent } from "#/lib/realtime/user-events";
import { fetchPresence } from "./api";
import { presenceKey } from "./keys";
import { applyPresenceChange, clearPresence, replacePresence } from "./store";

/** How often the snapshot is refreshed as a safety net. */
const SNAPSHOT_REFRESH_MS = 5 * 60_000;

/** Read a presence frame into a narrow shape, or null for anything else. */
function readPresenceChanged(
	event: RealtimeEnvelope,
): PresenceChangedPayload | null {
	if (event.type !== "presence.changed") return null;

	const data = event.data;

	if (!data || typeof data !== "object" || Array.isArray(data)) return null;

	const record = data as Record<string, unknown>;

	if (typeof record.userId !== "string") return null;
	if (typeof record.online !== "boolean") return null;
	if (typeof record.lastSeenAt !== "string") return null;

	return record as PresenceChangedPayload;
}

export function PresenceProvider({
	orgSlug,
	children,
}: {
	orgSlug: string;
	children: ReactNode;
}) {
	const query = useQuery({
		queryKey: presenceKey(orgSlug),
		queryFn: () => fetchPresence(orgSlug),
		enabled: orgSlug.length > 0,
		// A snapshot is cheap to keep and the stream carries the changes.
		staleTime: 60_000,
		refetchInterval: SNAPSHOT_REFRESH_MS,
		// Do not poll a workspace nobody is looking at.
		refetchIntervalInBackground: false,
		// A presence failure must never block a page or retry in a loop.
		retry: 1,
	});

	// Hydrate the store from the snapshot. Assigning on every new response is
	// what makes a reconcile after a missed frame possible.
	useEffect(() => {
		if (!query.data) return;

		replacePresence(query.data.users);
	}, [query.data]);

	// A workspace switch must not leave the previous workspace's people green.
	useEffect(() => {
		if (!orgSlug) clearPresence();

		return () => {
			clearPresence();
		};
	}, [orgSlug]);

	useUserRealtimeEvent((event) => {
		const changed = readPresenceChanged(event);

		if (!changed) return;

		applyPresenceChange(changed.userId, changed.online, changed.lastSeenAt);
	});

	return <>{children}</>;
}
