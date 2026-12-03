/**
 * Dotenv parser tests.
 *
 * Why table driven: the parser is the one place that can silently corrupt a
 * pasted secret, so every documented edge case gets an explicit expectation
 * rather than a broad "it parses" assertion.
 *
 * Used by: src/services/environment/parse.ts.
 */

import { describe, expect, test } from "bun:test";

import { parseEnvironmentText } from "./parse";

/** Shorthand for the map a successful parse produces. */
function asMap(input: string): Record<string, string> {
	const result = parseEnvironmentText(input);

	return Object.fromEntries(
		result.variables.map((variable) => [variable.key, variable.value]),
	);
}

describe("parseEnvironmentText", () => {
	test("parses a plain file", () => {
		expect(
			asMap(`
# comment
DATABASE_URL=postgres://localhost/app
PORT=3000
EMPTY=
`),
		).toEqual({
			DATABASE_URL: "postgres://localhost/app",
			PORT: "3000",
			EMPTY: "",
		});
	});

	test("handles CRLF, a BOM and export prefixes", () => {
		expect(asMap("\uFEFFexport API_KEY=abc\r\nexport PORT=8080\r\n")).toEqual({
			API_KEY: "abc",
			PORT: "8080",
		});
	});

	test("keeps equals signs inside a value", () => {
		expect(asMap("URL=https://x.test/?a=1&b=2")).toEqual({
			URL: "https://x.test/?a=1&b=2",
		});
	});

	test("keeps a hash inside an unquoted value", () => {
		expect(asMap("COLOR=#ff0000")).toEqual({ COLOR: "#ff0000" });
	});

	test("strips matching quotes and preserves interior spaces", () => {
		expect(asMap('GREETING="  hello world  "')).toEqual({
			GREETING: "  hello world  ",
		});
		expect(asMap("GREETING='  hello world  '")).toEqual({
			GREETING: "  hello world  ",
		});
	});

	test("expands escapes only in double quotes", () => {
		expect(asMap('MULTI="a\\nb\\tc"')).toEqual({ MULTI: "a\nb\tc" });
		expect(asMap("LITERAL='a\\nb'")).toEqual({ LITERAL: "a\\nb" });
	});

	test("supports a multi line double quoted value", () => {
		const pem = `PRIVATE_KEY="-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7
-----END PRIVATE KEY-----"`;

		expect(asMap(pem).PRIVATE_KEY).toContain(
			"-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7\n",
		);
	});

	test("accepts a JSON object of string values", () => {
		expect(asMap('{"A":"1","B":2,"C":true,"D":null}')).toEqual({
			A: "1",
			B: "2",
			C: "true",
			D: "",
		});
	});

	test("reports a line with no equals sign", () => {
		const result = parseEnvironmentText("GOOD=1\nNOT_A_PAIR\n");

		expect(result.variables).toHaveLength(1);
		expect(result.issues).toEqual([
			expect.objectContaining({
				line: 2,
				code: "invalid_line",
				severity: "error",
			}),
		]);
		expect(result.hasErrors).toBe(true);
	});

	test("reports an invalid key", () => {
		const result = parseEnvironmentText("1BAD=value\n");

		expect(result.variables).toHaveLength(0);
		expect(result.issues[0]).toMatchObject({
			line: 1,
			code: "invalid_key",
			severity: "error",
		});
	});

	test("reports an unterminated quote", () => {
		const result = parseEnvironmentText('BROKEN="never closed\n');

		expect(result.variables).toHaveLength(0);
		expect(result.issues[0]).toMatchObject({
			line: 1,
			code: "unterminated_quote",
			severity: "error",
		});
	});

	test("lets the last duplicate win and reports every line", () => {
		const result = parseEnvironmentText("KEY=one\nKEY=two\n");

		expect(result.variables).toEqual([{ line: 2, key: "KEY", value: "two" }]);
		expect(result.duplicates).toEqual([{ key: "KEY", lines: [1, 2] }]);
		expect(result.hasErrors).toBe(false);
	});

	test("treats duplicate keys case insensitively", () => {
		const result = parseEnvironmentText("key=one\nKEY=two\n");

		expect(result.variables).toEqual([{ line: 2, key: "KEY", value: "two" }]);
		expect(result.duplicates[0]?.lines).toEqual([1, 2]);
	});

	test("rejects binary content", () => {
		const result = parseEnvironmentText("A=1\u0000B=2");

		expect(result.hasErrors).toBe(true);
		expect(result.issues[0]?.code).toBe("binary_content");
	});

	test("rejects a value over 64 KB", () => {
		const result = parseEnvironmentText(`BIG=${"x".repeat(65_537)}`);

		expect(result.variables).toHaveLength(0);
		expect(result.issues[0]?.code).toBe("value_too_large");
	});

	test("warns about text after a closing quote", () => {
		const result = parseEnvironmentText('A="value" trailing');

		expect(result.variables).toEqual([{ line: 1, key: "A", value: "value" }]);
		expect(result.issues[0]).toMatchObject({
			code: "trailing_characters",
			severity: "warning",
		});
		expect(result.hasErrors).toBe(false);
	});

	test("allows a comment after a closing quote", () => {
		expect(asMap('A="value" # note')).toEqual({ A: "value" });
		expect(parseEnvironmentText('A="value" # note').issues).toEqual([]);
	});

	test("parses tabs and spaces around the key and value", () => {
		expect(asMap("\t  SPACED \t = \t value \t ")).toEqual({
			SPACED: "value",
		});
	});
});
