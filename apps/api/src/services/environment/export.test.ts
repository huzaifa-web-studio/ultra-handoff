/**
 * Export formatting tests.
 *
 * Why: a generated `.env` that mis-quotes a value silently changes it when it
 * is loaded. These tests pin the cases that used to produce a broken file:
 * spaces, hashes, quotes, newlines and an empty value.
 *
 * Used by: src/services/environment/export.ts.
 */

import { describe, expect, test } from "bun:test";

import { formatDotenvValue, formatShellValue } from "./export";

describe("formatDotenvValue", () => {
	test("leaves a simple value unquoted", () => {
		expect(formatDotenvValue("postgres://user:pass@host:5432/db")).toBe(
			"postgres://user:pass@host:5432/db",
		);
		expect(formatDotenvValue("true")).toBe("true");
	});

	test("quotes an empty value", () => {
		expect(formatDotenvValue("")).toBe('""');
	});

	test("quotes whitespace and hashes", () => {
		expect(formatDotenvValue("hello world")).toBe('"hello world"');
		expect(formatDotenvValue("#not-a-comment")).toBe('"#not-a-comment"');
		expect(formatDotenvValue(" value ")).toBe('" value "');
	});

	test("escapes quotes and backslashes", () => {
		expect(formatDotenvValue('say "hi"')).toBe('"say \\"hi\\""');
		expect(formatDotenvValue("c:\\temp")).toBe('"c:\\\\temp"');
	});

	test("escapes newlines so the file stays one assignment per line", () => {
		expect(formatDotenvValue("line one\nline two")).toBe(
			'"line one\\nline two"',
		);
		expect(formatDotenvValue("a\tb")).toBe('"a\\tb"');
	});
});

describe("formatShellValue", () => {
	test("wraps in single quotes and escapes an embedded quote", () => {
		expect(formatShellValue("simple")).toBe("'simple'");
		expect(formatShellValue("it's fine")).toBe("'it'\\''s fine'");
		expect(formatShellValue("a\nb")).toBe("'a\nb'");
	});
});
