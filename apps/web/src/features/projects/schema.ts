/**
 * Validation for the project form.
 *
 * The API validates the same rules in `apps/api/src/auth/project-permissions.ts`.
 * This copy exists so the user gets an inline error before a request is made,
 * and so the slug suggestion is trustworthy while typing.
 *
 * Used by: `project-dialog.tsx` and `delete-project-dialog.tsx`.
 */

import { z } from "zod";

export const PROJECT_NAME_MAX = 80;
export const PROJECT_DESCRIPTION_MAX = 300;
export const PROJECT_SLUG_MIN = 3;
export const PROJECT_SLUG_MAX = 48;
/** Longest search text the project list route accepts. */
export const PROJECT_SEARCH_MAX = 100;

/** Control words a future project detail route must keep free. */
export const RESERVED_PROJECT_SLUGS = new Set([
	"new",
	"settings",
	"archive",
	"archived",
]);

/** Longest accepted project link. Mirrors the API. */
export const PROJECT_URL_MAX = 500;

/**
 * One optional project link.
 *
 * The API is the authority. This copy exists so the form can show the error
 * before a request is made. Only http and https are accepted, exactly like the
 * server, so a `javascript:` value never appears to be valid.
 */
const optionalUrl = z
	.string()
	.trim()
	.max(PROJECT_URL_MAX, `Links must be ${PROJECT_URL_MAX} characters or fewer`)
	.refine(
		(value) => {
			if (value.length === 0) return true;

			try {
				const parsed = new URL(value);

				return (
					(parsed.protocol === "http:" || parsed.protocol === "https:") &&
					parsed.username.length === 0 &&
					parsed.password.length === 0 &&
					parsed.hostname.length > 0
				);
			} catch {
				return false;
			}
		},
		{ message: "Use a full http or https URL, without a username or password" },
	);

export const projectSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, "Project name is required")
		.max(
			PROJECT_NAME_MAX,
			`Name must be ${PROJECT_NAME_MAX} characters or fewer`,
		),
	slug: z
		.string()
		.trim()
		.min(
			PROJECT_SLUG_MIN,
			`Slug must be at least ${PROJECT_SLUG_MIN} characters`,
		)
		.max(
			PROJECT_SLUG_MAX,
			`Slug must be ${PROJECT_SLUG_MAX} characters or fewer`,
		)
		.regex(
			/^[a-z0-9]+(?:-[a-z0-9]+)*$/,
			"Use lowercase letters, numbers and single hyphens",
		)
		.refine((value) => !RESERVED_PROJECT_SLUGS.has(value), {
			message: "This slug is reserved. Choose a different one.",
		}),
	description: z
		.string()
		.trim()
		.max(
			PROJECT_DESCRIPTION_MAX,
			`Description must be ${PROJECT_DESCRIPTION_MAX} characters or fewer`,
		),
});

/**
 * The optional delivery links.
 *
 * Kept separate from the identity schema because the shared form submits the
 * links through their own fieldset and state. A quick create can leave them
 * empty, and the validation still runs before the request.
 */
export const projectLinksSchema = z.object({
	repositoryUrl: optionalUrl,
	developmentUrl: optionalUrl,
	stagingUrl: optionalUrl,
	productionUrl: optionalUrl,
});

export type ProjectLinksValues = z.infer<typeof projectLinksSchema>;

export type ProjectFormValues = z.infer<typeof projectSchema>;

/**
 * Whether the typed delete confirmation names the project.
 *
 * The label is rendered uppercase by the surrounding field styles, so a user
 * copying it exactly cannot reproduce the project name's real casing. Matching
 * case-insensitively keeps the deliberate speed bump without punishing someone
 * for following the label.
 */
export function matchesProjectName(
	confirmation: string,
	projectName: string,
): boolean {
	return confirmation.trim().toLowerCase() === projectName.trim().toLowerCase();
}
