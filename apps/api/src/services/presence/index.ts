/**
 * Presence public surface.
 *
 * Why a folder: the feature has four separate concerns (Redis heartbeats, the
 * persisted last seen, the workspace snapshot, transition policy). One file
 * would pass the size limit and mix a cache rule with a socket rule.
 *
 * Callers import this barrel only. Files inside the folder import their
 * siblings directly.
 *
 * Used by: routes/presence.ts, realtime/gateway/* and routes/members.ts.
 */

export { deleteLastSeen } from "./repo";
export { getWorkspacePresence } from "./snapshot";
export {
	forgetPresence,
	presenceConnected,
	presenceDisconnected,
	presenceHeartbeat,
} from "./touch";
export type {
	PresenceChangedPayload,
	PresenceEntry,
	WorkspacePresence,
} from "./types";
