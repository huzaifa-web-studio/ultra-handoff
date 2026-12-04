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
	users: Map<string, { image: string | null; name?: string | null }>;
	projects: Map<
		string,
		{ slug: string; name?: string | null } & MentionIdentity
	>;
	milestones: Map<
		string,
		{
			projectId: string;
			projectSlug: string;
			title?: string | null;
		} & MentionIdentity
	>;
	/**
	 * The project that scopes an environment variable mention.
	 *
	 * A variable key belongs to the surface project, not to the chip, so the
	 * caller supplies it. Missing means the surface had no project (a direct
	 * chat), and a stored value is left untouched.
	 */
	project?: { id: string; slug: string };
};

/** An empty index, used when a body has no mentions. */
export function emptyMentionMediaIndex(project?: {
	id: string;
	slug: string;
}): MentionMediaIndex {
	return {
		users: new Map(),
		projects: new Map(),
		milestones: new Map(),
		...(project ? { project } : {}),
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
			const person = index.users.get(parsed.id);

			image = person?.image ?? undefined;
			// The name is derived from the person. Keep it current so a rename
			// does not leave an old label on an old chip.
			if (person?.name) next.value = person.name;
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
				if (record.name) next.value = record.name;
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
				if (record.title) next.value = record.title;
				next.avatarKind = readAvatarKind(record.avatarKind);
				next.avatarIcon = record.avatarIcon ?? undefined;
				next.avatarEmoji = record.avatarEmoji ?? undefined;
				next.avatarColor = record.avatarColor ?? undefined;
			}
		} else if (parsed.type === "env") {
			/*
			 * A variable key is only unique inside its project. The surface
			 * project is authoritative; a client supplied id is ignored when
			 * the caller knows the real one, and kept only for an old body read
			 * without a surface (a direct chat has none).
			 */
			const surface = index.project;
			const storedProjectId =
				typeof node.projectId === "string" ? node.projectId : undefined;

			projectId = surface?.id ?? storedProjectId;

			if (surface) next.slug = surface.slug;

			next.value = parsed.id;
			delete next.avatarKind;
			delete next.avatarIcon;
			delete next.avatarEmoji;
			delete next.avatarColor;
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
			// The label is derived from the live entity, so a refreshed name must
			// not look like a text edit and add a spurious timeline row.
			delete next.value;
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
 * Load the media for every mention across a set of bodies.
 *
 * One query per entity kind, and only when that kind is present. Gathering the
 * keys for a whole page first means a timeline or discussion with many mentions
 * still costs one lookup per kind instead of one per body.
 */
async function buildMentionMediaIndex(
	tx: TenantTx,
	tenant: TenantContext,
	bodies: unknown[][],
	projectId?: string,
): Promise<MentionMediaIndex | null> {
	const userIds = new Set<string>();
	const projectIds = new Set<string>();
	const milestoneIds = new Set<string>();
	let hasEnvMention = false;

	for (const body of bodies) {
		for (const mention of collectMentionKeys(body)) {
			if (mention.type === "user") userIds.add(mention.id);
			else if (mention.type === "project") projectIds.add(mention.id);
			else if (mention.type === "milestone") milestoneIds.add(mention.id);
			else if (mention.type === "env") hasEnvMention = true;
		}
	}

	if (
		userIds.size + projectIds.size + milestoneIds.size === 0 &&
		!hasEnvMention
	) {
		return null;
	}

	// An environment chip links through the surface project. Look it up once
	// for the whole page, never once per chip.
	const surfaceProject =
		hasEnvMention && projectId
			? (
					await tx
						.select({ id: project.id, slug: project.slug })
						.from(project)
						.where(
							and(
								eq(project.organizationId, tenant.organizationId),
								eq(project.id, projectId),
							),
						)
						.limit(1)
				)[0]
			: undefined;

	const people = userIds.size > 0 ? await loadUserMap([...userIds]) : new Map();

	const projects =
		projectIds.size > 0
			? await tx
					.select({
						id: project.id,
						name: project.name,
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
							inArray(project.id, [...projectIds]),
							projectVisibility(tx, tenant),
						),
					)
			: [];

	const milestones =
		milestoneIds.size > 0
			? await tx
					.select({
						id: milestone.id,
						title: milestone.title,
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
							inArray(milestone.id, [...milestoneIds]),
							projectVisibility(tx, tenant),
						),
					)
			: [];

	return {
		users: new Map(
			[...people].map(([id, person]) => [
				id,
				{ image: person.image, name: person.name || person.email || null },
			]),
		),
		projects: new Map(
			projects.map((row) => [
				row.id,
				{
					name: row.name,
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
					title: row.title,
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
		...(surfaceProject ? { project: surfaceProject } : {}),
	};
}

/**
 * Load the media for every mention and rewrite the body.
 *
 * Used on write: the stored body gets the authoritative snapshot at the moment
 * it is created or edited.
 */
export async function resolveMentionMedia(
	tx: TenantTx,
	tenant: TenantContext,
	body: unknown[],
	projectId?: string,
): Promise<unknown[]> {
	const index = await buildMentionMediaIndex(tx, tenant, [body], projectId);

	return index ? applyMentionMedia(body, index) : body;
}

/**
 * Rewrite the mention media on read, one lookup for a whole page.
 *
 * Why on read as well as on write: the snapshot is written once, so an avatar
 * change would leave every old chip showing the previous icon or image. The
 * stored snapshot stays as a last known good value for first paint and for a
 * missing entity, while the read refresh keeps chips in step with the live
 * project, milestone or person.
 *
 * The returned records are new objects only when a body actually changed, so a
 * page with no mentions pays nothing.
 */
export async function refreshMentionRecords<T extends { body: unknown[] }>(
	tx: TenantTx,
	tenant: TenantContext,
	records: T[],
	projectId?: string,
): Promise<T[]> {
	if (records.length === 0) return records;

	const index = await buildMentionMediaIndex(
		tx,
		tenant,
		records.map((record) => record.body),
		projectId,
	);

	if (!index) return records;

	return records.map((record) => ({
		...record,
		body: applyMentionMedia(record.body, index),
	}));
}

/** Rewrite one stored rich text body with the live mention media. */
export async function refreshMentionBody(
	tx: TenantTx,
	tenant: TenantContext,
	body: unknown[],
	projectId?: string,
): Promise<unknown[]> {
	const index = await buildMentionMediaIndex(tx, tenant, [body], projectId);

	return index ? applyMentionMedia(body, index) : body;
}
