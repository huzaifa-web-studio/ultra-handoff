/**
 * Export formatting boundary tests.
 *
 * Why: a `.env` file that changes a value when it is loaded is worse than no
 * export. These pin the characters the main suite does not cover, plus the
 * shell form that must survive a quote.
 *
 * Used by: src/services/environment/export.ts.
 */

import { describe, expect, test } from "bun:test";

import { formatDotenvValue, formatShellValue } from "./export";

describe("dotenv edge cases", () => {
	test("escapes a carriage return", () => {
		expect(formatDotenvValue("a\rb")).toBe('"a\\rb"');
	});

	test("quotes a dollar sign and a hash", () => {
		expect(formatDotenvValue("$HOME")).toBe('"$HOME"');
		expect(formatDotenvValue("a#b")).toBe('"a#b"');
	});

	test("leaves an equals sign and a slash unquoted", () => {
		expect(formatDotenvValue("a=b/c")).toBe("a=b/c");
	});

	test("escapes a quote that follows a backslash", () => {
		expect(formatDotenvValue('a\\"b')).toBe('"a\\\\\\"b"');
	});
});

describe("shell edge cases", () => {
	test("quotes an empty value", () => {
		expect(formatShellValue("")).toBe("''");
	});

	test("escapes a single quote without breaking the assignment", () => {
		expect(formatShellValue("a'b'c")).toBe("'a'\\''b'\\''c'");
	});

	test("keeps a newline inside the single quoted value", () => {
		expect(formatShellValue("a\nb")).toBe("'a\nb'");
	});
});
