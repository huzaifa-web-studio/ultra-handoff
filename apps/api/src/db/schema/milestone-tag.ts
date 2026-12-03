/**
 * Project scoped milestone tags.
 *
 * Why a separate table instead of a text array on the milestone: a tag has a
 * name and a colour, it is created once and reused across every milestone in a
 * project, and it can be renamed or recoloured in one place. A join table keeps
 * the assignment many to many without duplicating the label on every row.
 *
 * Why organization scoped: tags are business data, so the tenant policy is the
 * same one every other table uses. The service restricts a tag to one project.
 *
 * Used by: `db/schema/index.ts`, the milestone tag service and the milestone
 * payload mapper.
 */

import { sql } from "drizzle-orm";
import {
	check,
	index,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { organization, user } from "../auth-schema";
import { tenantIsolation } from "../rls";
import { milestone } from "./milestone";
import { project } from "./project";

/**
 * One reusable tag inside one project.
 *
 * `name` is unique per project, case insensitive, so "Design" and "design"
 * cannot both exist and confuse a picker. The stored value keeps the casing the
 * author typed for display.
 */
export const milestoneTag = pgTable(
	"milestone_tag",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		projectId: text("project_id")
			.notNull()
			.references(() => project.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		/** Six digit hex, lowercased by the service. */
		color: text("color").notNull(),
		createdBy: text("created_by").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => /* @__PURE__ */ new Date())
			.notNull(),
	},
	(table) => [
		// The catalog read and the create conflict target.
		uniqueIndex("milestone_tag_project_name_idx").on(
			table.projectId,
			sql`lower(${table.name})`,
		),
		index("milestone_tag_organization_idx").on(table.organizationId),
		index("milestone_tag_project_idx").on(table.projectId),
		check(
			"milestone_tag_name_check",
			sql`char_length(${table.name}) between 1 and 40`,
		),
		check("milestone_tag_color_check", sql`${table.color} ~ '^#[0-9a-f]{6}$'`),
		tenantIsolation(table.organizationId),
	],
).enableRLS();

/**
 * One tag on one milestone.
 *
 * The unique pair makes assignment a set operation: applying the same set twice
 * is a no-op, and two people tagging at once cannot create a duplicate chip.
 * Both foreign keys cascade, so deleting a tag or a milestone removes its
 * assignments inside the database.
 */
export const milestoneTagAssignment = pgTable(
	"milestone_tag_assignment",
	{
		id: text("id").primaryKey(),
		organizationId: text("organization_id")
			.notNull()
			.references(() => organization.id, { onDelete: "cascade" }),
		milestoneId: text("milestone_id")
			.notNull()
			.references(() => milestone.id, { onDelete: "cascade" }),
		tagId: text("tag_id")
			.notNull()
			.references(() => milestoneTag.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("milestone_tag_assignment_milestone_tag_idx").on(
			table.milestoneId,
			table.tagId,
		),
		index("milestone_tag_assignment_organization_idx").on(table.organizationId),
		// The tag filter is a correlated exists by milestone, which the unique
		// index above already serves. This one supports "which milestones use
		// this tag" and the tag deletion cascade.
		index("milestone_tag_assignment_tag_idx").on(table.tagId),
		tenantIsolation(table.organizationId),
	],
).enableRLS();
