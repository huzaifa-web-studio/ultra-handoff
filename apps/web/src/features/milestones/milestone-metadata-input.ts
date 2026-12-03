/**
 * Client side parsing for the milestone delivery fields.
 *
 * The API is authoritative. These helpers exist so the detail pane can show a
 * clear inline error before an autosave request is made, and so the branch and
 * phase inputs never send a value the server is certain to reject.
 *
 * Used by: `detail/use-detail-fields.ts`.
 */

import {
	MILESTONE_PHASE_MAX,
	MILESTONE_PHASE_MIN,
	MILESTONE_VERSION_MAX,
	MILESTONE_VERSION_PATTERN,
} from "./schema";

export type ParseResult<T> =
	| { ok: true; value: T }
	| { ok: false; message: string };

/** Parse an optional phase number. Empty means "no phase". */
export function parsePhaseNumber(raw: string): ParseResult<number | null> {
	const value = raw.trim();

	if (value.length === 0) return { ok: true, value: null };

	if (!/^\d+$/.test(value)) {
		return { ok: false, message: "Use a whole number for the phase." };
	}

	const phase = Number.parseInt(value, 10);

	if (phase < MILESTONE_PHASE_MIN || phase > MILESTONE_PHASE_MAX) {
		return {
			ok: false,
			message: `The phase must be between ${MILESTONE_PHASE_MIN} and ${MILESTONE_PHASE_MAX}.`,
		};
	}

	return { ok: true, value: phase };
}

/** Parse an optional version label. Empty means "no version". */
export function parseVersion(raw: string): ParseResult<string | null> {
	const value = raw.trim();

	if (value.length === 0) return { ok: true, value: null };

	if (value.length > MILESTONE_VERSION_MAX) {
		return {
			ok: false,
			message: `The version must be ${MILESTONE_VERSION_MAX} characters or fewer.`,
		};
	}

	if (!MILESTONE_VERSION_PATTERN.test(value)) {
		return {
			ok: false,
			message:
				"Use letters, numbers, dots, underscores, plus signs and hyphens.",
		};
	}

	return { ok: true, value };
}

/**
 * True when a branch contains whitespace, a control character or one of the
 * punctuation characters Git reserves. Kept as a loop instead of a regular
 * expression so the control range is explicit and lint friendly.
 */
function hasUnsafeBranchCharacter(value: string): boolean {
	for (const char of value) {
		const code = char.charCodeAt(0);

		if (code <= 0x20 || code === 0x7f) return true;
	}

	return /[~^:?*[\\]/.test(value);
}

/**
 * Validate a Git branch name with the same rules the API uses.
 *
 * The duplicate is intentional: a client side error is instant, while the
 * server remains the final authority and repeats the check.
 */
export function parseBranchName(raw: string): ParseResult<string> {
	const value = raw.trim();

	if (value.length === 0) {
		return { ok: false, message: "A milestone needs a branch name." };
	}

	if (value.length > 120) {
		return {
			ok: false,
			message: "The branch name must be 120 characters or fewer.",
		};
	}

	if (value === "@" || value.startsWith("-")) {
		return { ok: false, message: "That branch name is not valid." };
	}

	if (
		value.startsWith("/") ||
		value.endsWith("/") ||
		value.startsWith(".") ||
		value.endsWith(".")
	) {
		return {
			ok: false,
			message: "A branch name cannot start or end with a slash or a dot.",
		};
	}

	if (
		value.includes("..") ||
		value.includes("//") ||
		value.includes("@{") ||
		hasUnsafeBranchCharacter(value)
	) {
		return {
			ok: false,
			message: "That branch name contains a sequence Git does not allow.",
		};
	}

	for (const part of value.split("/")) {
		if (part.length === 0 || part.startsWith(".") || part.endsWith(".lock")) {
			return { ok: false, message: "That branch name is not valid." };
		}
	}

	return { ok: true, value };
}
