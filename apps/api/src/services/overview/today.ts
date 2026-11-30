/**
 * The viewer's local day for overview reads.
 *
 * Why its own module: the dashboard and the project overview both need the same
 * day, and both must agree with the reminder sweep about what "today" means. A
 * milestone has a due date, not a due instant, so the viewer's zone decides
 * whether a row is overdue.
 *
 * Used by: `dashboard.ts` and `project.ts`.
 */

import { localClock } from "../../lib/timezone";
import { loadUserTimezones } from "../user.service";

/**
 * Resolve `YYYY-MM-DD` in the caller's zone.
 *
 * A missing or invalid zone falls back to UTC inside `localClock`, so a person
 * who has not reported a timezone still gets a stable answer instead of an
 * error.
 */
export async function resolveOverviewToday(userId: string): Promise<string> {
	const timezones = await loadUserTimezones([userId]);

	return localClock(new Date(), timezones.get(userId) ?? "UTC").day;
}
