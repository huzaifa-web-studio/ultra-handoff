/**
 * Mention key parsing on the client.
 *
 * Why these exist: the renderer, the picker and the link builder all rely on
 * this module, and a stored node must be read exactly the way the server wrote
 * it. The environment variable grammar is the one branch with a different shape,
 * so it gets its own coverage beside the shared cases.
 */

import { describe, expect, test } from "bun:test";

import { mentionKey, mentionPrefix, parseMentionKey } from "./mention-key";

describe("parseMentionKey", () => {
	test("reads the shared entity keys", () => {
		expect(parseMentionKey("user:user-1")).toEqual({
			type: "user",
			id: "user-1",
		});
		expect(parseMentionKey("project:project-1")).toEqual({
			type: "project",
			id: "project-1",
		});
		expect(parseMentionKey("everyone:all")).toEqual({
			type: "everyone",
			id: "all",
		});
	});

	test("reads an environment variable key with dots", () => {
		expect(parseMentionKey("env:DATABASE_URL")).toEqual({
			type: "env",
			id: "DATABASE_URL",
		});
		expect(parseMentionKey("env:NEXT_PUBLIC.SITE_URL")).toEqual({
			type: "env",
			id: "NEXT_PUBLIC.SITE_URL",
		});
	});

	test("rejects malformed env keys", () => {
		expect(parseMentionKey("env:1BAD")).toBeNull();
		expect(parseMentionKey("env:BAD KEY")).toBeNull();
		expect(parseMentionKey("env:")).toBeNull();
	});
});

describe("mentionPrefix", () => {
	test("uses the matching sigil for every type", () => {
		expect(mentionPrefix("user")).toBe("@");
		expect(mentionPrefix("everyone")).toBe("@");
		expect(mentionPrefix("project")).toBe("#");
		expect(mentionPrefix("milestone")).toBe("#");
		expect(mentionPrefix("env")).toBe("$");
	});
});

describe("mentionKey", () => {
	test("builds an env key without changing the variable casing", () => {
		expect(mentionKey("env", "DATABASE_URL")).toBe("env:DATABASE_URL");
	});
});
