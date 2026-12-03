/**
 * Project form helper tests.
 *
 * Why the delete confirmation match is tested: the field label renders
 * uppercase, so a user who copies it exactly must still be able to confirm the
 * delete. The match is case-insensitive but must still reject a different name.
 */

import { describe, expect, test } from "bun:test";

import { matchesProjectName } from "./schema";

describe("matchesProjectName", () => {
	test("accepts the exact name, mixed case and surrounding spaces", () => {
		expect(matchesProjectName("Acme Website", "Acme Website")).toBe(true);
		expect(matchesProjectName("ACME WEBSITE", "Acme Website")).toBe(true);
		expect(matchesProjectName("  acme website  ", "Acme Website")).toBe(true);
	});

	test("rejects an empty or different name", () => {
		expect(matchesProjectName("", "Acme Website")).toBe(false);
		expect(matchesProjectName("Acme", "Acme Website")).toBe(false);
	});
});
