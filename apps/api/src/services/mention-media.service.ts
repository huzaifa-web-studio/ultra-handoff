/**
 * Mention media enrichment.
 *
 * A mention chip shows the person's avatar or the project's logo. The client
 * already knows both when it inserts the chip, but it must not be trusted with
 * the stored value: a crafted body could point the image at an arbitrary
 * tracking host. Instead the sanitizer keeps only the mention key, and this
 * module rewrites the node with the authoritative avatar or logo from the
 * database after the write access checks have passed.
 *
 * It also stores the current project slug and project id, so a chip keeps
 * working after a project is renamed and an access check never has to rely on
 * a stale slug.
 *
 * Used by: `services/conversation/create.ts`, `update.ts` and
 * `services/comment/create.ts`, `update.ts`.
 */

import { and, eq, inArray } from "drizzle-orm";

import { milestone, project } from "../db/schema";
import type { TenantTx } from "../db/tenant";
import { readAvatarKind } from "../lib/identity";
import { collectMentionKeys, parseMentionKey } from "../lib/mentions";
import type { TenantContext } from "../middleware/tenant";
import { projectVisibility } from "./project/access";
import { loadUserMap } from "./user.service";

/** True for a plain object, not an array or null. */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The database values one mention can borrow for its chip. */
export type MentionIdentity = {
	/** The uploaded image or logo, used when the kind is `image`. */
	logo: string | null;
	avatarKind: string;
	avatarIcon: string | null;
	avatarEmoji: string | null;
	avatarColor: string | null;
};

export type MentionMediaIndex = {
	users: Map<string, { image: string | null }>;
	projects: Map<string, { slug: string } & MentionIdentity>;
	milestones: Map<
		string,
		{ projectId: string; projectSlug: string } & MentionIdentity
	>;
};

/** An empty index, used when a body has no mentions. */
export function emptyMentionMediaIndex(): MentionMediaIndex {
	return {
		users: new Map(),
		projects: new Map(),
		milestones: new Map(),
	};
}

/**
 * Rewrite every mention node with its authoritative media and link fields.
 *
 * Pure on purpose: the walk is the part with the interesting edge cases (an
 * edited mention, a removed logo, a stale client value), so it is testable
 * without a database. Values the sanitizer did not keep are added here; values
 * that no longer exist are removed.
 */
export function applyMentionMedia(
	body: unknown[],
	index: MentionMediaIndex,
): unknown[] {
	function resolveNode(node: Record<string, unknown>): Record<string, unknown> {
		const parsed = parseMentionKey(node.key);

		if (!parsed) return node;

		const next: Record<string, unknown> = { ...node };
		let image: string | undefined;
		let projectId: string | undefined;

		if (parsed.type === "user") {
			image = index.users.get(parsed.id)?.image ?? undefined;
			delete next.slug;
			delete next.avatarKind;
			delete next.avatarIcon;
			delete next.avatarEmoji;
			delete next.avatarColor;
		} else if (parsed.type === "project") {
			const record = index.projects.get(parsed.id);

			if (record) {
				image = record.logo ?? undefined;
				projectId = parsed.id;
				next.slug = record.slug;
				next.avatarKind = readAvatarKind(record.avatarKind);
				next.avatarIcon = record.avatarIcon ?? undefined;
				next.avatarEmoji = record.avatarEmoji ?? undefined;
				next.avatarColor = record.avatarColor ?? undefined;
			}
		} else if (parsed.type === "milestone") {
			const record = index.milestones.get(parsed.id);

			if (record) {
				image = record.logo ?? undefined;
				projectId = record.projectId;
				next.slug = record.projectSlug;
				next.avatarKind = readAvatarKind(record.avatarKind);
				next.avatarIcon = record.avatarIcon ?? undefined;
				next.avatarEmoji = record.avatarEmoji ?? undefined;
				next.avatarColor = record.avatarColor ?? undefined;
			}
		} else {
			// Everyone has no project, so a stored slug is noise.
			delete next.slug;
		}

		// Replace rather than merge: a removed avatar or logo must disappear,
		// not leave the previous value behind on an edited body.
		if (image) next.image = image;
		else delete next.image;

		if (projectId) next.projectId = projectId;
		else delete next.projectId;

		// Null identity fields are removed rather than stored, so a cleared
		// icon or colour cannot leave an empty value on the node.
		if (next.avatarIcon === undefined) delete next.avatarIcon;
		if (next.avatarEmoji === undefined) delete next.avatarEmoji;
		if (next.avatarColor === undefined) delete next.avatarColor;

		return next;
	}

	function walk(node: unknown): unknown {
		if (!isRecord(node)) return node;

		if (node.type === "mention") return resolveNode(node);

		if (Array.isArray(node.children)) {
			return { ...node, children: node.children.map(walk) };
		}

		return node;
	}

	return body.map(walk);
}

/**
 * Compare two rich text bodies, ignoring mention media and slug metadata.
 *
 * Why: a stored body carries the media snapshot, the slug can change on a
 * rename, and Postgres jsonb does not preserve object key order. Comparing raw
 * JSON would report a text change when the writer only saved the same content
 * again, and would add a timeline row. The comparison removes the write time
 * fields and sorts keys, so only real text and structure changes count.
 */
export function sameMentionBody(first: unknown[], second: unknown[]): boolean {
	return (
		JSON.stringify(canonicalJson(stripMentionMetadata(first))) ===
		JSON.stringify(canonicalJson(stripMentionMetadata(second)))
	);
}

/** Remove the write time mention fields that are not user text. */
function stripMentionMetadata(body: unknown[]): unknown[] {
	function walk(node: unknown): unknown {
		if (!isRecord(node)) return node;

		if (node.type === "mention") {
			const next = { ...node };
			delete next.image;
			delete next.projectId;
			delete next.slug;
			delete next.avatarKind;
			delete next.avatarIcon;
			delete next.avatarEmoji;
			delete next.avatarColor;
			return next;
		}

		if (Array.isArray(node.children)) {
			return { ...node, children: node.children.map(walk) };
		}

		return node;
	}

	return body.map(walk);
}

/** Sort object keys recursively, so two equal values stringify the same way. */
function canonicalJson(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(canonicalJson);

	if (isRecord(value)) {
		return Object.fromEntries(
			Object.keys(value)
				.sort()
				.map((key) => [key, canonicalJson(value[key])]),
		);
	}

	return value;
}

/**
 * Load the media for every mention and rewrite the body.
 *
 * One query per entity kind, and only when that kind is present. A body with no
 * mentions costs nothing, which matters because most messages have none.
 */
export async function resolveMentionMedia(
	tx: TenantTx,
	tenant: TenantContext,
	body: unknown[],
): Promise<unknown[]> {
	const mentions = collectMentionKeys(body);

	if (mentions.length === 0) return body;

	const userIds = [
		...new Set(
			mentions.filter((mention) => mention.type === "user").map((m) => m.id),
		),
	];
	const projectIds = [
		...new Set(
			mentions.filter((mention) => mention.type === "project").map((m) => m.id),
		),
	];
	const milestoneIds = [
		...new Set(
			mentions
				.filter((mention) => mention.type === "milestone")
				.map((m) => m.id),
		),
	];

	const people = userIds.length > 0 ? await loadUserMap(userIds) : new Map();

	const projects =
		projectIds.length > 0
			? await tx
					.select({
						id: project.id,
						slug: project.slug,
						logo: project.logo,
						avatarKind: project.avatarKind,
						avatarIcon: project.avatarIcon,
						avatarEmoji: project.avatarEmoji,
						avatarColor: project.avatarColor,
					})
					.from(project)
					.where(
						and(
							eq(project.organizationId, tenant.organizationId),
							inArray(project.id, projectIds),
							projectVisibility(tx, tenant),
						),
					)
			: [];

	const milestones =
		milestoneIds.length > 0
			? await tx
					.select({
						id: milestone.id,
						projectId: project.id,
						projectSlug: project.slug,
						logo: project.logo,
						avatarKind: project.avatarKind,
						avatarIcon: project.avatarIcon,
						avatarEmoji: project.avatarEmoji,
						avatarColor: project.avatarColor,
					})
					.from(milestone)
					.innerJoin(project, eq(milestone.projectId, project.id))
					.where(
						and(
							eq(milestone.organizationId, tenant.organizationId),
							inArray(milestone.id, milestoneIds),
							projectVisibility(tx, tenant),
						),
					)
			: [];

	return applyMentionMedia(body, {
		users: new Map(
			[...people].map(([id, person]) => [id, { image: person.image }]),
		),
		projects: new Map(
			projects.map((row) => [
				row.id,
				{
					slug: row.slug,
					logo: row.logo,
					avatarKind: row.avatarKind,
					avatarIcon: row.avatarIcon,
					avatarEmoji: row.avatarEmoji,
					avatarColor: row.avatarColor,
				},
			]),
		),
		milestones: new Map(
			milestones.map((row) => [
				row.id,
				{
					projectId: row.projectId,
					projectSlug: row.projectSlug,
					logo: row.logo,
					avatarKind: row.avatarKind,
					avatarIcon: row.avatarIcon,
					avatarEmoji: row.avatarEmoji,
					avatarColor: row.avatarColor,
				},
			]),
		),
	});
}
