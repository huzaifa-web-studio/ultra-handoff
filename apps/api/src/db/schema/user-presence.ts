/**
 * Workspace presence table.
 *
 * Why this file: presence is business data that outlives a socket. A person
 * shows as online while a realtime connection is alive, but "last seen" has to
 * survive a server restart, a deploy and a closed tab, so it needs a row rather
 * than an in-memory flag.
 *
 * One row per person per workspace, never more. The workspace is part of the
 * key on purpose: a person working in two workspaces is present in each of
 * them separately, and one workspace never learns about the other.
 *
 * The live online flag is deliberately NOT stored here. It lives in Redis with
 * a short expiry, so a crashed instance cannot leave somebody green forever,
 * and the read path never needs a write. This table only answers "when was
 * this person last around".
 *
 * Write boundary: the policy is workspace wide, because presence is written
 * cross-user by nature. The socket writer upserts the signed in person's own
 * row, and the removal path deletes a member who already left. Neither path
 * takes a target user id from request input, so the control is the verified
 * caller identity, not a narrower policy. That is the same rule the notification
 * table uses for its insert.
 *
 * Used by: `db/schema/index.ts` and `services/presence`.
 */

import {
	index,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { organization, user } from "../auth-schema";
import { tenantIsolation } from "../rls";

export const userPresence = pgTable(
	"user_presence",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		/**
		 * The last moment this person had the app open in this workspace.
		 *
		 * Written on connect, on a coarse interval while connected, and on the
		 * last socket closing. It is intentionally not written on every
		 * heartbeat: presence must not turn into a write per ping.
		 */
		lastSeenAt: timestamp("last_seen_at").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [
		// One row per person per workspace. The presence writer upserts on it.
		uniqueIndex("user_presence_org_user_idx").on(
			table.organizationId,
			table.userId,
		),
		// The snapshot read is "every row in this workspace".
		index("user_presence_organization_idx").on(table.organizationId),
		tenantIsolation(table.organizationId),
	],
).enableRLS();
