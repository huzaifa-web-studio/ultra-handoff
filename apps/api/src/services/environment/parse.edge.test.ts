/**
 * Parser boundary tests.
 *
 * Why a separate file: the main parser suite covers the grammar. These tests
 * pin the limits a paste can hit in production, where a boundary off by one
 * either rejects a legitimate file or lets an oversized one reach the
 * encryption path.
 *
 * Used by: src/services/environment/parse.ts.
 */

import { describe, expect, test } from "bun:test";

import {
	ENV_KEY_MAX,
	ENV_MAX_VALUE_BYTES,
	ENV_MAX_VARIABLES,
	parseEnvironmentText,
} from "./parse";

/** Build `count` distinct assignments. */
function assignments(count: number): string {
	return Array.from(
		{ length: count },
		(_, index) => `KEY_${index}=value_${index}`,
	).join("\n");
}

describe("variable count limit", () => {
	test("accepts exactly the maximum and rejects one more", () => {
		const atLimit = parseEnvironmentText(assignments(ENV_MAX_VARIABLES));

		expect(atLimit.variables).toHaveLength(ENV_MAX_VARIABLES);
		expect(atLimit.hasErrors).toBe(false);

		const overLimit = parseEnvironmentText(assignments(ENV_MAX_VARIABLES + 1));

		expect(overLimit.variables).toHaveLength(ENV_MAX_VARIABLES);
		expect(overLimit.hasErrors).toBe(true);
		expect(
			overLimit.issues.some((issue) => issue.code === "too_many_variables"),
		).toBe(true);
	});
});

describe("key boundaries", () => {
	test("accepts a key at the maximum length and rejects one character more", () => {
		const atLimit = "A".repeat(ENV_KEY_MAX);

		expect(parseEnvironmentText(`${atLimit}=1`).variables).toHaveLength(1);

		const overLimit = parseEnvironmentText(`${"A".repeat(ENV_KEY_MAX + 1)}=1`);

		expect(overLimit.variables).toHaveLength(0);
		expect(overLimit.issues[0]?.code).toBe("invalid_key");
	});

	test("accepts dots and dashes but not a leading digit", () => {
		expect(parseEnvironmentText("A.B-C=1").variables[0]?.key).toBe("A.B-C");
		expect(parseEnvironmentText("9LIVES=1").hasErrors).toBe(true);
	});
});

describe("value boundaries", () => {
	test("accepts a value at 64 KB and rejects one byte more", () => {
		const exact = "x".repeat(ENV_MAX_VALUE_BYTES);
		const over = "x".repeat(ENV_MAX_VALUE_BYTES + 1);

		expect(parseEnvironmentText(`AT_LIMIT=${exact}`).variables).toHaveLength(1);

		const result = parseEnvironmentText(`OVER_LIMIT=${over}`);

		expect(result.variables).toHaveLength(0);
		expect(result.issues[0]?.code).toBe("value_too_large");
	});
});

describe("line endings and quoting", () => {
	test("handles CR only line endings", () => {
		const result = parseEnvironmentText("A=1\rB=2\rC=3");

		expect(result.variables.map((variable) => variable.key)).toEqual([
			"A",
			"B",
			"C",
		]);
	});

	test("keeps escapes literal inside a multi line single quoted value", () => {
		const result = parseEnvironmentText("PEM='line one\\nline two'");

		expect(result.variables[0]?.value).toBe("line one\\nline two");
	});

	test("returns an empty result for blank input", () => {
		const result = parseEnvironmentText(" \n\t\n# only a comment\n");

		expect(result.variables).toEqual([]);
		expect(result.issues).toEqual([]);
		expect(result.hasErrors).toBe(false);
	});

	test("accepts export followed by a tab", () => {
		expect(parseEnvironmentText("export\tA=1").variables[0]).toEqual({
			line: 1,
			key: "A",
			value: "1",
		});
	});
});

describe("JSON input", () => {
	test("applies the same variable count limit as dotenv", () => {
		const object: Record<string, string> = {};

		for (let index = 0; index <= ENV_MAX_VARIABLES; index += 1) {
			object[`KEY_${index}`] = String(index);
		}

		const result = parseEnvironmentText(JSON.stringify(object));

		expect(result.variables).toHaveLength(ENV_MAX_VARIABLES);
		expect(result.hasErrors).toBe(true);
		expect(
			result.issues.some((issue) => issue.code === "too_many_variables"),
		).toBe(true);
	});

	test("rejects an array", () => {
		// Only an object is treated as JSON; an array falls through to the
		// dotenv grammar and is rejected as a line without an assignment.
		const result = parseEnvironmentText('["A","B"]');

		expect(result.hasErrors).toBe(true);
		expect(result.issues[0]?.code).toBe("invalid_line");
	});

	test("rejects a nested object", () => {
		const result = parseEnvironmentText('{"A":{"nested":true}}');

		expect(result.hasErrors).toBe(true);
		expect(result.issues[0]?.code).toBe("invalid_json");
	});

	test("rejects an invalid key and keeps the valid ones", () => {
		const result = parseEnvironmentText('{"1BAD":"x","GOOD":"y"}');

		expect(result.variables.map((variable) => variable.key)).toEqual(["GOOD"]);
		expect(result.issues[0]?.code).toBe("invalid_key");
	});

	test("rejects invalid JSON", () => {
		const result = parseEnvironmentText("{not json}");

		expect(result.hasErrors).toBe(true);
		expect(result.issues[0]?.code).toBe("invalid_json");
	});
});
