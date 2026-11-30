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

	it("adds the project logo, slug and id", () => {
		const result = applyMentionMedia(
			body({ type: "mention", key: "project:project-1", value: "Website" }),
			index({
				projects: new Map([
					["project-1", { slug: "website", logo: "/files/p.png" }],
				]),
			}),
		);

		expect(firstMention(result)).toMatchObject({
			image: "/files/p.png",
			projectId: "project-1",
			slug: "website",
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
				projects: new Map([["project-1", { slug: "website", logo: null }]]),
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
							projectLogo: "/files/p.png",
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
});
