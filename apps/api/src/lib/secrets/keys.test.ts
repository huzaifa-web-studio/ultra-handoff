/**
 * Master key parsing tests.
 *
 * Why: a malformed map must be rejected at boot with a message an operator can
 * act on, never at the first reveal. These tests pin the accepted shape and the
 * two mistakes that are easy to make during a rotation.
 *
 * Used by: src/lib/secrets/keys.ts.
 */

import { describe, expect, test } from "bun:test";

import { parseMasterKeys } from "./keys";

const keyOne = Buffer.alloc(32, 1).toString("base64");
const keyTwo = Buffer.alloc(32, 2).toString("base64");

describe("parseMasterKeys", () => {
	test("parses a map and resolves the active key", () => {
		const set = parseMasterKeys(
			JSON.stringify({ "1": keyOne, "2": keyTwo }),
			"2",
		);

		expect(set.source).toBe("env");
		expect(set.activeId).toBe("2");
		expect(set.keys.size).toBe(2);
		expect(set.keys.get("1")).toHaveLength(32);
	});

	test("rejects an empty map", () => {
		expect(() => parseMasterKeys(undefined, "1")).toThrow(
			"SECRETS_MASTER_KEYS is not set",
		);
		expect(() => parseMasterKeys("", "1")).toThrow(
			"SECRETS_MASTER_KEYS is not set",
		);
	});

	test("rejects invalid JSON and a non object", () => {
		expect(() => parseMasterKeys("not-json", "1")).toThrow("JSON object");
		expect(() => parseMasterKeys("[]", "1")).toThrow("JSON object");
	});

	test("rejects a key that is not 32 bytes", () => {
		expect(() => parseMasterKeys('{"1":"c2hvcnQ="}', "1")).toThrow(
			"must decode to 32 bytes",
		);
	});

	test("rejects a value that only looks like base64", () => {
		// The decoder skips the invalid character, so this still decodes to 32
		// bytes and must be rejected by the canonical check.
		const almost = `${keyOne.slice(0, 43)}!`;

		expect(() => parseMasterKeys(JSON.stringify({ "1": almost }), "1")).toThrow(
			"is not valid base64",
		);
	});

	test("rejects a missing active id", () => {
		expect(() => parseMasterKeys(JSON.stringify({ "1": keyOne }), "")).toThrow(
			"SECRETS_ACTIVE_MASTER_KEY_ID is not set",
		);
	});

	test("rejects an active id that is not in the map", () => {
		expect(() => parseMasterKeys(JSON.stringify({ "1": keyOne }), "9")).toThrow(
			'"9" is not present',
		);
	});
});
