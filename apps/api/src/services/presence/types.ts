/**
 * Presence wire types.
 *
 * Why here and not in the realtime protocol: these are product shapes, not
 * transport shapes. The protocol owns the envelope and the event names; the
 * payload bodies belong to the feature, the same split `realtime/events.ts`
 * already uses for comments and conversations.
 *
 * Used by: services/presence, routes/presence.ts and the type re-export in
 * realtime/events.ts.
 */

/** One person's presence, as a snapshot or a delta carries it. */
export type PresenceEntry = {
	userId: string;
	/** True while a presence heartbeat is fresh. */
	online: boolean;
	/** ISO timestamp, or null when the person has never been seen active. */
	lastSeenAt: string | null;
};

/** Every person the workspace has presence for. */
export type WorkspacePresence = {
	users: PresenceEntry[];
};

/**
 * One transition or refresh.
 *
 * `lastSeenAt` is always present: for an online event it is the moment the
 * heartbeat landed, for an offline event it is the moment the socket closed.
 * The browser renders "Active 12 minutes ago" from it without another request.
 */
export type PresenceChangedPayload = {
	userId: string;
	online: boolean;
	lastSeenAt: string;
};
