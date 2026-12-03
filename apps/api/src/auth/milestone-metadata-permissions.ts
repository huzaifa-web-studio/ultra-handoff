/**
 * Milestone metadata validation: phase, version and tag values.
 *
 * Why a separate module: the milestone permission file already owns status,
 * dates, estimates and role rules. Delivery fields are a different concern with
 * their own bounds and formats, so keeping them here stops both files from
 * growing past the size limit.
 *
 * Used by: `milestone-permissions.ts` (re-exported for existing callers), the
 * milestone service and the tag service.
 */

import { APIError } from "better-auth/api";

/**
 * Delivery phase bounds.
 *
 * A phase is an optional grouping number, not the automatic status period. The
 * upper bound is generous enough for a long programme and small enough that a
 * typo lands in an obvious range.
 */
export const MILESTONE_PHASE_MIN = 1;
export const MILESTONE_PHASE_MAX = 999;

/** Longest accepted release version label. */
export const MILESTONE_VERSION_MAX = 32;

/**
 * Version shape.
 *
 * Free text was chosen over strict semver, so `MVP` and `2026.11` are valid.
 * The first character must be a letter or digit and the rest may use the
 * characters a release label normally needs. Whitespace is rejected so a chip
 * never renders an accidental second line.
 */
export const MILESTONE_VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;

/** Longest accepted tag name. */
export const MILESTONE_TAG_NAME_MAX = 40;

/** Six digit hex, the same shape the project avatar colour uses. */
export const MILESTONE_TAG_COLOR_PATTERN = /^#[0-9a-f]{6}$/;

/** Default tag colour when the caller does not choose one. */
export const MILESTONE_TAG_DEFAULT_COLOR = "#19382d";

/** Safety cap on the project tag catalog. */
export const MILESTONE_TAG_MAX = 100;

/** Safety cap on tags attached to one milestone. */
export const MILESTONE_TAG_ASSIGNMENT_MAX = 20;

/** Safety cap on selected tags in one filter request. */
export const MILESTONE_TAG_FILTER_MAX = 10;

/** Safety cap on selected phase numbers in one filter request. */
export const MILESTONE_PHASE_FILTER_MAX = 20;

/** Safety cap on selected versions in one filter request. */
export const MILESTONE_VERSION_FILTER_MAX = 10;

/** Most facet values one read returns before it reports truncation. */
export const MILESTONE_FACET_MAX = 200;

/**
 * Validate an optional delivery phase number.
 *
 * Null, undefined and an empty string all mean "no phase". Zero and negatives
 * are rejected because "no phase" already has a representation and a phase
 * starts at one.
 *
 * Strings must be plain decimal digits. `Number()` alone would also accept
 * `"0x10"`, `"1e2"` and `"5.0"`, which the browser cannot produce and which do
 * not match the web parser, so the shape is checked before parsing.
 */
export function validateMilestonePhaseNumber(
	value: number | string | null | undefined,
): number | null {
	if (value == null) return null;

	let phase: number;

	if (typeof value === "number") {
		phase = value;
	} else {
		const raw = value.trim();

		if (raw.length === 0) return null;

		if (!/^\d+$/.test(raw)) {
			throw new APIError("BAD_REQUEST", {
				message: `The phase must be a whole number between ${MILESTONE_PHASE_MIN} and ${MILESTONE_PHASE_MAX}.`,
			});
		}

		phase = Number.parseInt(raw, 10);
	}

	if (
		!Number.isInteger(phase) ||
		phase < MILESTONE_PHASE_MIN ||
		phase > MILESTONE_PHASE_MAX
	) {
		throw new APIError("BAD_REQUEST", {
			message: `The phase must be a whole number between ${MILESTONE_PHASE_MIN} and ${MILESTONE_PHASE_MAX}.`,
		});
	}

	return phase;
}

/**
 * Validate an optional version label.
 *
 * Trimmed, empty means "no version", and the stored value keeps its casing so
 * `MVP` does not become `mvp`. The shape is deliberately broader than semver.
 */
export function validateMilestoneVersion(
	value: string | null | undefined,
): string | null {
	if (value == null) return null;

	const version = value.trim();

	if (version.length === 0) return null;

	if (version.length > MILESTONE_VERSION_MAX) {
		throw new APIError("BAD_REQUEST", {
			message: `The version must be ${MILESTONE_VERSION_MAX} characters or fewer.`,
		});
	}

	if (!MILESTONE_VERSION_PATTERN.test(version)) {
		throw new APIError("BAD_REQUEST", {
			message:
				"The version can only use letters, numbers, dots, underscores, plus signs and hyphens.",
		});
	}

	return version;
}

/**
 * Validate and normalise a tag name.
 *
 * Internal runs of whitespace collapse to one space, so "Front  end" and
 * "Front end" cannot become two visually identical tags. Case is preserved for
 * display while the unique index compares the lowercased form.
 */
export function validateMilestoneTagName(name: string): string {
	const value = name.trim().replace(/\s+/g, " ");

	if (value.length < 1 || value.length > MILESTONE_TAG_NAME_MAX) {
		throw new APIError("BAD_REQUEST", {
			message: `The tag name must be between 1 and ${MILESTONE_TAG_NAME_MAX} characters.`,
		});
	}

	return value;
}

/** Normalise a tag colour to lowercase `#rrggbb`. */
export function normalizeMilestoneTagColor(
	value: string | null | undefined,
): string {
	if (value == null || value.trim().length === 0) {
		return MILESTONE_TAG_DEFAULT_COLOR;
	}

	const color = value.trim().toLowerCase();

	if (!MILESTONE_TAG_COLOR_PATTERN.test(color)) {
		throw new APIError("BAD_REQUEST", {
			message: "Choose a valid tag colour.",
		});
	}

	return color;
}
