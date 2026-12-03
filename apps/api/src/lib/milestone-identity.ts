/**
 * Milestone identity helpers: short reference, branch name and their rules.
 *
 * Why a separate module: these values are generated and validated together, and
 * they are used by milestone creation, the backfill script and the tests. The
 * route layer and the service must agree on the exact format, so it lives here
 * instead of being copied around.
 *
 * Used by: `services/milestone/create.ts`, the reference backfill script and
 * `routes/milestones`.
 */

import { randomInt } from "node:crypto";

import { APIError } from "better-auth/api";

/**
 * Crockford Base32. It omits I, L, O and U, which are the characters most
 * often confused when a reference is read out loud or copied by hand.
 */
const REFERENCE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Exact wire shape of a reference: initials, hyphen, five random characters. */
export const MILESTONE_REFERENCE_PATTERN =
	/^[A-Z0-9]{2,3}-[0-9A-HJKMNP-TV-Z]{5}$/;

/** Longest accepted Git branch name. */
export const MILESTONE_BRANCH_MAX = 120;

/**
 * Build the project initials used as the reference prefix.
 *
 * Multi word names use the first character of up to three words ("Huzaifa Web
 * Studio" becomes HWS). A single word uses its first three letters ("Acme"
 * becomes ACM). A name with no Latin characters falls back to the project slug,
 * and a slug with nothing usable falls back to MS, so a reference always has at
 * least two prefix characters.
 */
function initialsFor(projectName: string, projectSlug: string): string {
	const words = projectName
		.trim()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((word) => word.length > 0);

	let initials: string;

	if (words.length > 1) {
		initials = words
			.map((word) => asciiAlphanumeric(word)[0] ?? "")
			.filter(Boolean)
			.join("");
	} else {
		initials = asciiAlphanumeric(words[0] ?? "");
	}

	initials = initials.slice(0, 3).toUpperCase();

	if (initials.length >= 2) return initials;

	const slugInitials = asciiAlphanumeric(projectSlug).slice(0, 3).toUpperCase();

	if (slugInitials.length >= 2) return slugInitials;

	return "MS";
}

/**
 * Fold a string to ASCII letters and digits.
 *
 * Why NFKD: accented Latin letters decompose into a base letter plus a
 * combining mark, so "Equipe" written with an accent still contributes E. A
 * script that has no ASCII form simply contributes nothing and the caller falls
 * back to the slug.
 */
function asciiAlphanumeric(value: string): string {
	return value.normalize("NFKD").replace(/[^A-Za-z0-9]/g, "");
}

/** Generate one reference such as `HND-4KQ7M`. */
export function generateMilestoneReference(
	projectName: string,
	projectSlug: string,
): string {
	const initials = initialsFor(projectName, projectSlug);
	let random = "";

	for (let index = 0; index < 5; index += 1) {
		random += REFERENCE_ALPHABET[randomInt(0, REFERENCE_ALPHABET.length)];
	}

	return `${initials}-${random}`;
}

/**
 * The default branch name for a new milestone.
 *
 * It starts with the reference, lowercased, which is what makes the branch easy
 * to connect back to the milestone. A user may replace it with any valid Git
 * ref afterwards.
 */
export function defaultMilestoneBranch(reference: string): string {
	return reference.toLowerCase();
}

/**
 * Validate a Git branch name.
 *
 * Implements the parts of `git check-ref-format --branch` that matter for a
 * human typed field: no whitespace or control characters, no revision syntax,
 * no leading or trailing slash or dot, no empty path component and no
 * `.lock` suffix. The database repeats the length and whitespace check as a
 * backstop.
 */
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

export function validateMilestoneBranchName(
	value: string | null | undefined,
): string | null {
	if (value == null) return null;

	const branch = value.trim();

	if (branch.length === 0) return null;

	if (branch.length > MILESTONE_BRANCH_MAX) {
		throw new APIError("BAD_REQUEST", {
			message: `The branch name must be ${MILESTONE_BRANCH_MAX} characters or fewer.`,
		});
	}

	if (branch === "@") {
		throw new APIError("BAD_REQUEST", {
			message: "A branch name cannot be just @.",
		});
	}

	if (branch.startsWith("-")) {
		throw new APIError("BAD_REQUEST", {
			message: "A branch name cannot start with a hyphen.",
		});
	}

	if (
		branch.startsWith("/") ||
		branch.endsWith("/") ||
		branch.startsWith(".") ||
		branch.endsWith(".")
	) {
		throw new APIError("BAD_REQUEST", {
			message: "A branch name cannot start or end with a slash or a dot.",
		});
	}

	if (branch.includes("..") || branch.includes("//") || branch.includes("@{")) {
		throw new APIError("BAD_REQUEST", {
			message: "That branch name contains a sequence Git does not allow.",
		});
	}

	// Space and control characters are the most common paste accidents.
	if (hasUnsafeBranchCharacter(branch)) {
		throw new APIError("BAD_REQUEST", {
			message: "A branch name cannot contain spaces or any of ~ ^ : ? * [ \\.",
		});
	}

	for (const part of branch.split("/")) {
		if (part.length === 0) {
			throw new APIError("BAD_REQUEST", {
				message: "A branch name cannot contain an empty path segment.",
			});
		}

		if (part.startsWith(".") || part.endsWith(".lock")) {
			throw new APIError("BAD_REQUEST", {
				message: "A branch segment cannot start with a dot or end with .lock.",
			});
		}
	}

	return branch;
}
