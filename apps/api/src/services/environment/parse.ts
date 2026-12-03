/**
 * Dotenv parser for bulk environment imports.
 *
 * Why a server side parser: the preview and the commit must agree exactly, and
 * a secret must never be parsed by two slightly different implementations. The
 * browser sends the raw text and receives a redacted summary; this module is
 * the only place that turns text into key and value pairs.
 *
 * The grammar is intentionally close to dotenv but conservative where a silent
 * guess would lose data. An unquoted `#` stays part of the value, a value that
 * spans lines must use double quotes, and every rejected line carries a line
 * number so the UI can point at it.
 *
 * Used by: services/environment/import.ts, the import preview route.
 * Tested by: src/services/environment/parse.test.ts.
 */

/** Longest accepted key name. */
export const ENV_KEY_MAX = 128;

/** 64 KB per value, enough for a PEM private key. */
export const ENV_MAX_VALUE_BYTES = 65_536;

/** A single paste may not exceed this many variables. */
export const ENV_MAX_VARIABLES = 1_000;

/** A single paste may not exceed this many bytes. */
export const ENV_MAX_IMPORT_BYTES = 1_048_576;

/**
 * Largest plaintext an export or a bulk reveal may return in one response.
 *
 * Why: an environment can hold 2,000 values of 64 KB each, so an uncapped
 * export could produce roughly 128 MB. Ten megabytes stays comfortable for a
 * browser tab and a reverse proxy while covering every realistic environment.
 */
export const ENV_MAX_TRANSFER_BYTES = 10 * 1_048_576;

/** Keys a shell and every dotenv loader accept. */
export const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]{0,127}$/;

/** A parsed assignment. */
export type ParsedVariable = {
	line: number;
	key: string;
	value: string;
};

/** How serious a line level finding is. */
export type ParseIssueSeverity = "error" | "warning";

/** One reason a line could not be accepted, or a warning about it. */
export type ParseIssue = {
	line: number;
	code:
		| "invalid_line"
		| "invalid_key"
		| "unterminated_quote"
		| "trailing_characters"
		| "value_too_large"
		| "too_many_variables"
		| "invalid_json"
		| "binary_content"
		| "duplicate_key";
	severity: ParseIssueSeverity;
	message: string;
};

/** One key that appeared more than once, with every line it appeared on. */
export type ParsedDuplicate = {
	key: string;
	lines: number[];
};

/** The complete result of parsing one paste. */
export type ParseResult = {
	variables: ParsedVariable[];
	issues: ParseIssue[];
	duplicates: ParsedDuplicate[];
	/** True when at least one error blocks the import. */
	hasErrors: boolean;
};

/** Scan for the closing quote, skipping escaped characters in double quotes. */
function findClosingQuote(
	content: string,
	quote: string,
	escapes: boolean,
): number {
	for (let index = 0; index < content.length; index += 1) {
		const char = content[index];

		if (escapes && char === "\\") {
			index += 1;
			continue;
		}

		if (char === quote) return index;
	}

	return -1;
}

/** Expand the escapes dotenv supports inside a double quoted value. */
function unescapeDouble(value: string): string {
	let result = "";

	for (let index = 0; index < value.length; index += 1) {
		const char = value[index];

		if (char !== "\\") {
			result += char;
			continue;
		}

		const next = value[index + 1];

		if (next === undefined) {
			result += "\\";
			break;
		}

		switch (next) {
			case "n":
				result += "\n";
				break;
			case "r":
				result += "\r";
				break;
			case "t":
				result += "\t";
				break;
			case "\\":
				result += "\\";
				break;
			case '"':
				result += '"';
				break;
			default:
				// Unknown escapes stay literal instead of silently dropping the
				// backslash, which is what a Windows path needs.
				result += `\\${next}`;
		}

		index += 1;
	}

	return result;
}

/** Marks a JSON input, so `{` in a value is never mistaken for an object. */
function parseJsonObject(text: string): ParseResult {
	const issues: ParseIssue[] = [];
	const variables: ParsedVariable[] = [];

	let parsed: unknown;

	try {
		parsed = JSON.parse(text);
	} catch {
		return {
			variables: [],
			issues: [
				{
					line: 1,
					code: "invalid_json",
					severity: "error",
					message: "The JSON could not be parsed.",
				},
			],
			duplicates: [],
			hasErrors: true,
		};
	}

	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		return {
			variables: [],
			issues: [
				{
					line: 1,
					code: "invalid_json",
					severity: "error",
					message: "Expected a JSON object of key to value.",
				},
			],
			duplicates: [],
			hasErrors: true,
		};
	}

	for (const [key, rawValue] of Object.entries(parsed)) {
		if (variables.length >= ENV_MAX_VARIABLES) {
			issues.push({
				line: 1,
				code: "too_many_variables",
				severity: "error",
				message: `A single import is limited to ${ENV_MAX_VARIABLES} variables.`,
			});
			break;
		}

		if (!ENV_KEY_PATTERN.test(key)) {
			issues.push({
				line: 1,
				code: "invalid_key",
				severity: "error",
				message: `"${key}" is not a valid variable name.`,
			});
			continue;
		}

		if (
			typeof rawValue !== "string" &&
			typeof rawValue !== "number" &&
			typeof rawValue !== "boolean" &&
			rawValue !== null
		) {
			issues.push({
				line: 1,
				code: "invalid_json",
				severity: "error",
				message: `"${key}" must be a string, number, boolean or null.`,
			});
			continue;
		}

		const value =
			rawValue === null
				? ""
				: typeof rawValue === "string"
					? rawValue
					: String(rawValue);

		if (Buffer.byteLength(value, "utf8") > ENV_MAX_VALUE_BYTES) {
			issues.push({
				line: 1,
				code: "value_too_large",
				severity: "error",
				message: `"${key}" is larger than 64 KB.`,
			});
			continue;
		}

		variables.push({ line: 1, key, value });
	}

	return {
		variables,
		issues,
		duplicates: [],
		hasErrors: issues.some((issue) => issue.severity === "error"),
	};
}

/**
 * Parse a pasted `.env` file.
 *
 * The returned variables already resolve duplicates with the last occurrence
 * winning, which matches dotenv. Every duplicate is also reported so a person
 * can see that a key appeared twice before committing.
 */
export function parseEnvironmentText(input: string): ParseResult {
	const issues: ParseIssue[] = [];
	const duplicatesByKey = new Map<string, { key: string; lines: number[] }>();

	// Strip a UTF-8 BOM, which Windows editors add and which would otherwise
	// become part of the first key name.
	const text = input.replace(/^\uFEFF/, "");

	if (text.includes("\u0000")) {
		return {
			variables: [],
			issues: [
				{
					line: 1,
					code: "binary_content",
					severity: "error",
					message: "The paste contains binary data. Paste text instead.",
				},
			],
			duplicates: [],
			hasErrors: true,
		};
	}

	const trimmed = text.trim();

	if (trimmed.startsWith("{")) {
		return parseJsonObject(trimmed);
	}

	const lines = text.split(/\r\n|\n|\r/);
	const variables: ParsedVariable[] = [];
	const indexByKey = new Map<string, number>();

	for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
		const lineNumber = lineIndex + 1;
		let line = lines[lineIndex] ?? "";

		line = line.trim();

		if (line.length === 0 || line.startsWith("#")) continue;

		// `export KEY=value` is accepted because it is what `env` and many
		// shell snippets produce.
		line = line.replace(/^export\s+/, "");

		const equals = line.indexOf("=");

		if (equals < 0) {
			issues.push({
				line: lineNumber,
				code: "invalid_line",
				severity: "error",
				message: "Expected KEY=value.",
			});
			continue;
		}

		const key = line.slice(0, equals).trim();

		if (!ENV_KEY_PATTERN.test(key)) {
			issues.push({
				line: lineNumber,
				code: "invalid_key",
				severity: "error",
				message: `"${key || "(empty)"}" is not a valid variable name.`,
			});
			continue;
		}

		const rest = line.slice(equals + 1);
		let value: string;

		const leading = rest.trimStart();
		const quote = leading[0];

		if (quote === '"' || quote === "'") {
			const escapes = quote === '"';
			let content = leading.slice(1);
			let collected = "";
			let closed = false;

			// A quoted value may span lines, which is what a PEM key needs.
			while (true) {
				const closeAt = findClosingQuote(content, quote, escapes);

				if (closeAt >= 0) {
					collected += content.slice(0, closeAt);
					const after = content.slice(closeAt + 1).trim();

					if (after.length > 0 && !after.startsWith("#")) {
						issues.push({
							line: lineNumber,
							code: "trailing_characters",
							severity: "warning",
							message: "Text after the closing quote was ignored.",
						});
					}

					closed = true;
					break;
				}

				collected += `${content}\n`;
				lineIndex += 1;

				if (lineIndex >= lines.length) break;

				content = lines[lineIndex] ?? "";
			}

			if (!closed) {
				issues.push({
					line: lineNumber,
					code: "unterminated_quote",
					severity: "error",
					message: "The quoted value is never closed.",
				});
				continue;
			}

			value = escapes ? unescapeDouble(collected) : collected;
		} else {
			value = rest.trim();
		}

		if (Buffer.byteLength(value, "utf8") > ENV_MAX_VALUE_BYTES) {
			issues.push({
				line: lineNumber,
				code: "value_too_large",
				severity: "error",
				message: `"${key}" is larger than 64 KB.`,
			});
			continue;
		}

		const lower = key.toLowerCase();
		const existingIndex = indexByKey.get(lower);

		if (existingIndex !== undefined) {
			const existing = variables[existingIndex];

			if (existing) {
				const entry = duplicatesByKey.get(lower) ?? {
					key,
					lines: [existing.line],
				};

				entry.lines.push(lineNumber);
				duplicatesByKey.set(lower, entry);

				issues.push({
					line: lineNumber,
					code: "duplicate_key",
					severity: "warning",
					message: `"${key}" also appears on line ${existing.line}. The last value wins.`,
				});

				// Last occurrence wins, matching dotenv.
				variables[existingIndex] = { line: lineNumber, key, value };
			}

			continue;
		}

		if (variables.length >= ENV_MAX_VARIABLES) {
			issues.push({
				line: lineNumber,
				code: "too_many_variables",
				severity: "error",
				message: `A single import is limited to ${ENV_MAX_VARIABLES} variables.`,
			});
			break;
		}

		indexByKey.set(lower, variables.length);
		variables.push({ line: lineNumber, key, value });
	}

	const duplicates: ParsedDuplicate[] = [...duplicatesByKey.values()].map(
		(entry) => ({
			key: entry.key,
			lines: entry.lines,
		}),
	);

	return {
		variables,
		issues,
		duplicates,
		hasErrors: issues.some((issue) => issue.severity === "error"),
	};
}
