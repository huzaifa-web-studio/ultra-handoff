/**
 * Presence wording.
 *
 * Why one module: the same sentence appears in a DM header, a hover card, a
 * profile and the members table. Keeping it here means the tone and the date
 * order cannot drift between them.
 *
 * Rule 24: the absolute title uses `formatDateTime`, which is pinned to day
 * month year. The relative line is a companion, never the only value.
 *
 * Used by: presence-dot.tsx and the surfaces that render a status line.
 */

import { formatDateTime, formatRelativeTime } from "#/lib/date";
import type { PersonPresence } from "./store";

/** The line under a name. */
export function presenceLabel(presence: PersonPresence): string {
	if (presence.online) return "Online";
	if (!presence.lastSeenAt) return "Offline";

	return `Active ${formatRelativeTime(presence.lastSeenAt)}`;
}

/** The hover title, always an unambiguous local date and time. */
export function presenceTitle(presence: PersonPresence): string {
	if (presence.online) return "Online now";
	if (!presence.lastSeenAt) return "Not active yet";

	return `Last active ${formatDateTime(presence.lastSeenAt)}`;
}
