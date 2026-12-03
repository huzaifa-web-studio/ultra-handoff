/**
 * Project environments, encrypted variables, key ring and audit trail.
 *
 * Why this file: environments are project scoped business data, so they carry
 * `organization_id`, a tenant index and the standard tenant policy. Values are
 * stored only as AES-256-GCM ciphertext; the key that encrypts them lives in
 * the environment, wrapped by a master key that never reaches Postgres.
 *
 * The audit table is deliberately append only. It gets SELECT and INSERT
 * policies and no UPDATE or DELETE policy, so the tenant role physically cannot
 * rewrite history, even through a buggy service.
 *
 * Used by: `db/schema/index.ts` and `services/environment/`.
 */

import { sql } from "drizzle-orm";
import {
	boolean,
	check,
	index,
	integer,
	jsonb,
	pgPolicy,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { organization, user } from "../auth-schema";
import { appRole, tenantIsolation } from "../rls";
import { project } from "./project";

/**
 * One named environment inside a project.
 *
 * `min_reveal_role` is the whole access ladder for reading. A person may read
 * the environment when their effective project role is at or above it, so
 * `client` is an explicit opt in rather than a separate switch. `is_protected`
 * blocks deletion for production, which is the one environment whose loss
 * cannot be tolerated.
 */
export const projectEnvironment = pgTable(
	"project_environment",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		/**
		 * Stable lowercase identifier used by internal URLs and future exports.
		 * Renaming the environment keeps the slug, so a bookmark never breaks.
		 */
		slug: text("slug").notNull(),
		description: text("description"),
		/** Display order in the environment rail. */
		position: integer("position").notNull().default(0),
		/** Lowest project role that may read and reveal this environment. */
		minRevealRole: text("min_reveal_role").notNull().default("member"),
		/** True for production: delete requires clearing this first. */
		isProtected: boolean("is_protected").notNull().default(false),
		/**
		 * Incremented on every variable write. Bulk import and replace-all send
		 * the version they reviewed, so a colleague's change cannot be silently
		 * overwritten.
		 */
		version: integer("version").notNull().default(1),
		createdBy: text("created_by").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
		/**
		 * Soft delete. Variables keep their rows, so restoring the environment
		 * brings its whole content back. The environment retention job removes
		 * both after 30 days (see queues/environment-retention.ts).
		 */
		deletedAt: timestamp("deleted_at"),
		deletedBy: text("deleted_by").references(() => user.id, {
			onDelete: "set null",
		}),
	},
	(table) => [
		// Two live environments may not share a slug. A deleted one does not
		// block creating a replacement with the same name.
		uniqueIndex("project_environment_project_slug_idx")
			.on(table.projectId, table.slug)
			.where(sql`${table.deletedAt} is null`),
		index("project_environment_organization_idx").on(table.organizationId),
		index("project_environment_project_idx").on(table.projectId),
		check(
			"project_environment_name_check",
			sql`char_length(${table.name}) between 1 and 60`,
		),
		check(
			"project_environment_slug_check",
			sql`${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
		),
		check(
			"project_environment_reveal_role_check",
			sql`${table.minRevealRole} in ('client', 'member', 'admin', 'owner')`,
		),
		tenantIsolation(table.organizationId),
	],
).enableRLS();

/**
 * One variable inside one environment.
 *
 * The value is never stored in plaintext. `value_length` is the plaintext byte
 * length, kept so the UI can say "2.4 KB" without decrypting, and it is a
 * deliberate, tiny metadata leak rather than a security boundary.
 */
export const environmentVariable = pgTable(
	"environment_variable",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		environmentId: text("environment_id")
			.notNull()
			.references(() => projectEnvironment.id, { onDelete: "cascade" }),
		key: text("key").notNull(),
		valueCiphertext: text("value_ciphertext").notNull(),
		valueIv: text("value_iv").notNull(),
		valueTag: text("value_tag").notNull(),
		valueLength: integer("value_length").notNull(),
		/**
		 * False for a placeholder created by a multi-environment add or the
		 * missing-keys action. The row still holds an encrypted empty string so
		 * every read path can decrypt it, but the UI shows "Not set" and export,
		 * copy and reveal skip it until a real value is written.
		 */
		valueSet: boolean("value_set").notNull().default(true),
		/** Data key version used to encrypt this row. */
		keyVersion: integer("key_version").notNull(),
		/** Algorithm version, for a future cipher change. */
		cryptoVersion: integer("crypto_version").notNull().default(1),
		/** Reveal limited to project admins even when the environment is open. */
		restricted: boolean("restricted").notNull().default(false),
		note: text("note"),
		/** Optimistic lock for concurrent edits of the same variable. */
		version: integer("version").notNull().default(1),
		lastRevealedAt: timestamp("last_revealed_at"),
		createdBy: text("created_by").references(() => user.id, {
			onDelete: "set null",
		}),
		updatedBy: text("updated_by").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
		deletedAt: timestamp("deleted_at"),
		deletedBy: text("deleted_by").references(() => user.id, {
			onDelete: "set null",
		}),
	},
	(table) => [
		// Keys are case insensitive inside one environment. A deleted key does
		// not block creating it again.
		uniqueIndex("environment_variable_environment_key_idx")
			.on(table.environmentId, sql`lower(${table.key})`)
			.where(sql`${table.deletedAt} is null`),
		index("environment_variable_organization_idx").on(table.organizationId),
		index("environment_variable_project_idx").on(table.projectId),
		index("environment_variable_environment_idx").on(table.environmentId),
		/**
		 * Contains search over key names only. Values are never searchable, by
		 * design: a server side index over plaintext would defeat encryption.
		 */
		index("environment_variable_key_trgm_idx").using(
			"gin",
			sql`${table.key} gin_trgm_ops`,
		),
		check(
			"environment_variable_key_check",
			sql`${table.key} ~ '^[A-Za-z_][A-Za-z0-9_.-]{0,127}$'`,
		),
		check(
			"environment_variable_value_length_check",
			sql`${table.valueLength} between 0 and 65536`,
		),
		check(
			"environment_variable_key_version_check",
			sql`${table.keyVersion} > 0`,
		),
		check(
			"environment_variable_crypto_version_check",
			sql`${table.cryptoVersion} > 0`,
		),
		tenantIsolation(table.organizationId),
	],
).enableRLS();

/**
 * One project data key, wrapped by a configured master key.
 *
 * A row per version lets a rotation run in the background: old values keep
 * decrypting with their own version while new writes use the active one.
 */
export const projectEnvironmentKey = pgTable(
	"project_environment_key",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		version: integer("version").notNull(),
		wrappedKey: text("wrapped_key").notNull(),
		wrapIv: text("wrap_iv").notNull(),
		wrapTag: text("wrap_tag").notNull(),
		/** Which configured master key wraps this data key. */
		kekKeyId: text("kek_key_id").notNull(),
		/** `active` while new writes may use it, `retired` after a rotation. */
		status: text("status").notNull().default("active"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		retiredAt: timestamp("retired_at"),
	},
	(table) => [
		uniqueIndex("project_environment_key_project_version_idx").on(
			table.projectId,
			table.version,
		),
		index("project_environment_key_organization_idx").on(table.organizationId),
		index("project_environment_key_project_idx").on(table.projectId),
		check("project_environment_key_version_check", sql`${table.version} > 0`),
		check(
			"project_environment_key_status_check",
			sql`${table.status} in ('active', 'retired')`,
		),
		tenantIsolation(table.organizationId),
	],
).enableRLS();

/**
 * An encrypted snapshot of a variable before a change.
 *
 * Why store the ciphertext again: a deleted or overwritten secret is often the
 * value someone needs back. Keeping a bounded number of versions costs little
 * and avoids the worst outcome of this feature, a lost production key.
 */
export const environmentVariableRevision = pgTable(
	"environment_variable_revision",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		environmentId: text("environment_id")
			.notNull()
			.references(() => projectEnvironment.id, { onDelete: "cascade" }),
		variableId: text("variable_id")
			.notNull()
			.references(() => environmentVariable.id, { onDelete: "cascade" }),
		/** The key name at snapshot time, so a rename stays readable. */
		key: text("key").notNull(),
		valueCiphertext: text("value_ciphertext").notNull(),
		valueIv: text("value_iv").notNull(),
		valueTag: text("value_tag").notNull(),
		/** Mirrors the variable at snapshot time, so history can say Not set. */
		valueSet: boolean("value_set").notNull().default(true),
		keyVersion: integer("key_version").notNull(),
		cryptoVersion: integer("crypto_version").notNull().default(1),
		restricted: boolean("restricted").notNull().default(false),
		note: text("note"),
		changeKind: text("change_kind").notNull(),
		changedBy: text("changed_by").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		index("environment_variable_revision_organization_idx").on(
			table.organizationId,
		),
		index("environment_variable_revision_variable_idx").on(
			table.variableId,
			table.createdAt,
		),
		check(
			"environment_variable_revision_change_kind_check",
			sql`${table.changeKind} in ('created', 'updated', 'renamed', 'deleted', 'restored')`,
		),
		tenantIsolation(table.organizationId),
	],
).enableRLS();

/**
 * Append only record of every reveal and write.
 *
 * Why no update or delete policy: an audit trail that the audited party can
 * rewrite is not an audit trail. The service never tries either command, and
 * the database refuses one if a future bug does.
 *
 * The only exception is the scheduled retention job in
 * queues/environment-retention.ts, which runs as the privileged role and
 * removes rows older than one year. That policy is deliberate and documented
 * there rather than exposed to a request path.
 */
export const environmentAuditLog = pgTable(
	"environment_audit_log",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		environmentId: text("environment_id").references(
			() => projectEnvironment.id,
			{ onDelete: "set null" },
		),
		variableId: text("variable_id").references(() => environmentVariable.id, {
			onDelete: "set null",
		}),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		action: text("action").notNull(),
		/** The key name, kept after the variable is gone so the log stays useful. */
		keyName: text("key_name"),
		/** Counts, modes and similar context. Never a value. */
		metadata: jsonb("metadata")
			.$type<Record<string, unknown>>()
			.notNull()
			.default({}),
		ip: text("ip"),
		userAgent: text("user_agent"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		index("environment_audit_log_organization_idx").on(
			table.organizationId,
			table.createdAt,
		),
		index("environment_audit_log_project_idx").on(
			table.projectId,
			table.createdAt,
		),
		index("environment_audit_log_environment_idx").on(
			table.environmentId,
			table.createdAt,
		),
		pgPolicy("environment_audit_log_select", {
			as: "permissive",
			for: "select",
			to: appRole,
			using: sql`${table.organizationId} = current_setting('app.current_org_id', true)`,
		}),
		pgPolicy("environment_audit_log_insert", {
			as: "permissive",
			for: "insert",
			to: appRole,
			withCheck: sql`${table.organizationId} = current_setting('app.current_org_id', true)`,
		}),
	],
).enableRLS();
