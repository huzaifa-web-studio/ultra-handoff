/**
 * Mention media rewrite tests.
 *
 * The interesting cases are an edited mention, a removed logo and a stale
 * client value. These are pure and must never need a database.
 */

import { describe, expect, it } from "bun:test";

import {
	applyMentionMedia,
	type MentionMediaIndex,
	sameMentionBody,
} from "./mention-media.service";

function index(overrides: Partial<MentionMediaIndex> = {}): MentionMediaIndex {
	return {
		users: new Map(),
		projects: new Map(),
		milestones: new Map(),
		...overrides,
	};
}

/** One paragraph containing one mention, matching the stored node shape. */
function body(node: Record<string, unknown>): unknown[] {
	return [{ type: "p", children: [{ text: "Hi " }, node] }];
}

function firstMention(value: unknown[]): Record<string, unknown> {
	const paragraph = value[0] as { children: Record<string, unknown>[] };

	return paragraph.children[1] as Record<string, unknown>;
}

describe("applyMentionMedia", () => {
	it("adds a user avatar", () => {
		const result = applyMentionMedia(
			body({ type: "mention", key: "user:user-1", value: "Ayesha" }),
			index({
				users: new Map([["user-1", { image: "/files/avatars/a.png" }]]),
			}),
		);

		expect(firstMention(result).image).toBe("/files/avatars/a.png");
	});

	it("removes a stale avatar when the person no longer has one", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "user:user-1",
				value: "Ayesha",
				image: "/files/avatars/old.png",
			}),
			index({ users: new Map([["user-1", { image: null }]]) }),
		);

		expect("image" in firstMention(result)).toBe(false);
	});

	it("adds the project logo, slug, id and current name", () => {
		const result = applyMentionMedia(
			body({ type: "mention", key: "project:project-1", value: "Website" }),
			index({
				projects: new Map([
					[
						"project-1",
						{
							name: "Website Studio",
							slug: "website",
							logo: "/files/p.png",
							avatarKind: "image",
							avatarIcon: null,
							avatarEmoji: null,
							avatarColor: null,
						},
					],
				]),
			}),
		);

		expect(firstMention(result)).toMatchObject({
			image: "/files/p.png",
			projectId: "project-1",
			slug: "website",
			value: "Website Studio",
		});
	});

	it("replaces a stale client value with the authoritative one", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "project:project-1",
				value: "Website",
				image: "https://tracker.example/pixel.png",
				projectId: "wrong",
				slug: "wrong",
			}),
			index({
				projects: new Map([
					[
						"project-1",
						{
							slug: "website",
							logo: null,
							avatarKind: "image",
							avatarIcon: null,
							avatarEmoji: null,
							avatarColor: null,
						},
					],
				]),
			}),
		);

		const mention = firstMention(result);

		expect(mention.projectId).toBe("project-1");
		expect(mention.slug).toBe("website");
		expect("image" in mention).toBe(false);
	});

	it("uses the parent project logo for a milestone", () => {
		const result = applyMentionMedia(
			body({ type: "mention", key: "milestone:milestone-1", value: "Launch" }),
			index({
				milestones: new Map([
					[
						"milestone-1",
						{
							projectId: "project-1",
							projectSlug: "website",
							logo: "/files/p.png",
							avatarKind: "image",
							avatarIcon: null,
							avatarEmoji: null,
							avatarColor: null,
						},
					],
				]),
			}),
		);

		expect(firstMention(result)).toMatchObject({
			image: "/files/p.png",
			projectId: "project-1",
			slug: "website",
		});
	});

	it("leaves an everyone mention without media", () => {
		const result = applyMentionMedia(
			body({ type: "mention", key: "everyone:all", value: "everyone" }),
			index({ users: new Map([["everyone", { image: "/files/x.png" }]]) }),
		);

		const mention = firstMention(result);

		expect("image" in mention).toBe(false);
		expect("projectId" in mention).toBe(false);
	});

	it("returns a body with no mentions unchanged", () => {
		const value = [{ type: "p", children: [{ text: "plain" }] }];

		expect(applyMentionMedia(value, index())).toEqual(value);
	});

	it("drops a stale image from an everyone mention", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "everyone:all",
				value: "everyone",
				image: "/files/logos/stale.png",
				projectId: "stale",
			}),
			index(),
		);

		const mention = firstMention(result);

		expect("image" in mention).toBe(false);
		expect("projectId" in mention).toBe(false);
	});

	it("drops the media of a person missing from the index", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "user:deleted-user",
				value: "Former member",
				image: "/files/avatars/old.png",
			}),
			index(),
		);

		expect("image" in firstMention(result)).toBe(false);
	});

	it("keeps the stored slug when the project is not in the index", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "project:hidden",
				value: "Hidden",
				slug: "hidden",
				image: "/files/logos/hidden.png",
				projectId: "hidden",
			}),
			index(),
		);

		const mention = firstMention(result);

		expect(mention.slug).toBe("hidden");
		expect("image" in mention).toBe(false);
		expect("projectId" in mention).toBe(false);
	});

	it("walks mentions nested inside other blocks", () => {
		const result = applyMentionMedia(
			[
				{
					type: "table",
					children: [
						{
							type: "tr",
							children: [
								{
									type: "td",
									children: [
										{
											type: "p",
											children: [
												{
													type: "mention",
													key: "user:user-1",
													value: "Ayesha",
												},
											],
										},
									],
								},
							],
						},
					],
				},
			],
			index({ users: new Map([["user-1", { image: "/files/a.png" }]]) }),
		);

		const table = result[0] as {
			children: Array<{
				children: Array<{ children: Array<{ children: unknown[] }> }>;
			}>;
		};
		const mention = table.children[0]?.children[0]?.children[0]?.children[0] as
			| Record<string, unknown>
			| undefined;

		expect(mention?.image).toBe("/files/a.png");
	});

	it("resolves each mention in one body independently", () => {
		const result = applyMentionMedia(
			[
				{
					type: "p",
					children: [
						{
							type: "mention",
							key: "user:user-1",
							value: "Ayesha",
						},
						{
							type: "mention",
							key: "project:project-1",
							value: "Website",
						},
					],
				},
			],
			index({
				users: new Map([["user-1", { image: "/files/a.png" }]]),
				projects: new Map([
					[
						"project-1",
						{
							slug: "website",
							logo: "/files/p.png",
							avatarKind: "image",
							avatarIcon: null,
							avatarEmoji: null,
							avatarColor: null,
						},
					],
				]),
			}),
		);

		const paragraph = result[0] as { children: Record<string, unknown>[] };

		expect(paragraph.children[0]).toMatchObject({ image: "/files/a.png" });
		expect(paragraph.children[1]).toMatchObject({
			image: "/files/p.png",
			slug: "website",
			projectId: "project-1",
		});
	});

	it("gives an environment mention the surface project and drops client media", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "env:DATABASE_URL",
				value: "DATABASE_URL",
				image: "https://tracker.example/pixel.png",
				projectId: "wrong",
				slug: "wrong",
			}),
			index({ project: { id: "project-1", slug: "website" } }),
		);

		const mention = firstMention(result);

		expect(mention).toMatchObject({
			key: "env:DATABASE_URL",
			value: "DATABASE_URL",
			projectId: "project-1",
			slug: "website",
		});
		expect("image" in mention).toBe(false);
	});

	it("keeps the stored project on an env mention read without a surface", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "env:DATABASE_URL",
				value: "DATABASE_URL",
				projectId: "project-1",
				slug: "website",
			}),
			index(),
		);

		expect(firstMention(result)).toMatchObject({
			projectId: "project-1",
			slug: "website",
		});
	});

	it("leaves a mention without a parsable key untouched", () => {
		const node = { type: "mention", value: "Broken", image: "/files/x.png" };
		const result = applyMentionMedia(body(node), index());

		expect(firstMention(result)).toEqual(node);
	});

	it("drops a slug from a user mention", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "user:user-1",
				value: "Ayesha",
				slug: "website",
			}),
			index({ users: new Map([["user-1", { image: null }]]) }),
		);

		expect("slug" in firstMention(result)).toBe(false);
	});

	it("drops a slug from an everyone mention", () => {
		const result = applyMentionMedia(
			body({
				type: "mention",
				key: "everyone:all",
				value: "everyone",
				slug: "website",
			}),
			index(),
		);

		expect("slug" in firstMention(result)).toBe(false);
	});
});

describe("sameMentionBody", () => {
	it("ignores media, slug and object key order", () => {
		const fresh = [
			{
				type: "p",
				children: [
					{ text: "Hi " },
					{
						type: "mention",
						key: "project:project-1",
						value: "Website",
						children: [{ text: "" }],
					},
				],
			},
		];
		const stored = [
			{
				children: [
					{ text: "Hi " },
					{
						children: [{ text: "" }],
						projectId: "project-1",
						image: "/files/p.png",
						key: "project:project-1",
						slug: "website",
						type: "mention",
						value: "Website",
					},
				],
				type: "p",
			},
		];

		expect(sameMentionBody(fresh, stored)).toBe(true);
	});

	it("detects a text change", () => {
		const first = [{ type: "p", children: [{ text: "Hi" }] }];
		const second = [{ type: "p", children: [{ text: "Hello" }] }];

		expect(sameMentionBody(first, second)).toBe(false);
	});

	it("detects an environment key change", () => {
		const first = body({
			type: "mention",
			key: "env:DATABASE_URL",
			value: "DATABASE_URL",
			projectId: "project-1",
			slug: "website",
		});
		const second = body({
			type: "mention",
			key: "env:REDIS_URL",
			value: "REDIS_URL",
			projectId: "project-1",
			slug: "website",
		});

		expect(sameMentionBody(first, second)).toBe(false);
	});

	it("ignores a derived mention label change", () => {
		const first = body({
			type: "mention",
			key: "project:project-1",
			value: "Website",
		});
		const second = body({
			type: "mention",
			key: "project:project-1",
			value: "New Website",
		});

		// The label comes from the project name, so a refreshed label is not a
		// text edit and must not add a timeline row on an unrelated update.
		expect(sameMentionBody(first, second)).toBe(true);
	});
});
