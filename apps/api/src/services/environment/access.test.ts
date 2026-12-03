/**
 * Access ladder tests.
 *
 * Why: this ladder is the only place that decides who can read a value. A
 * regression is a data leak, not a visual bug, so every boundary is pinned.
 *
 * Used by: src/services/environment/access.ts.
 */

import { describe, expect, test } from "bun:test";

import {
	canDeleteEnvironment,
	canManageEnvironments,
	canReadEnvironment,
	canRevealVariable,
	canSeeRestrictedKeys,
	canViewAudit,
	canWriteVariables,
	highestSettableRole,
	roleAtLeast,
} from "./access";

describe("role ladder", () => {
	test("orders client below member below admin below owner", () => {
		expect(roleAtLeast("client", "client")).toBe(true);
		expect(roleAtLeast("client", "member")).toBe(false);
		expect(roleAtLeast("member", "member")).toBe(true);
		expect(roleAtLeast("member", "admin")).toBe(false);
		expect(roleAtLeast("admin", "admin")).toBe(true);
		expect(roleAtLeast("admin", "owner")).toBe(false);
		expect(roleAtLeast("owner", "owner")).toBe(true);
	});

	test("treats an unknown role as below client", () => {
		expect(roleAtLeast("stranger", "client")).toBe(false);
	});

	test("caps a settable threshold at the actor's own role", () => {
		expect(highestSettableRole("member")).toBe("member");
		expect(highestSettableRole("admin")).toBe("admin");
		expect(highestSettableRole("owner")).toBe("owner");
	});
});

describe("environment reads", () => {
	test("requires the viewer to reach the environment threshold", () => {
		expect(canReadEnvironment("client", "client")).toBe(true);
		expect(canReadEnvironment("client", "member")).toBe(false);
		expect(canReadEnvironment("member", "member")).toBe(true);
		expect(canReadEnvironment("member", "admin")).toBe(false);
		expect(canReadEnvironment("admin", "admin")).toBe(true);
		expect(canReadEnvironment("owner", "owner")).toBe(true);
	});

	test("rejects an invalid threshold instead of opening it", () => {
		expect(canReadEnvironment("owner", "everyone")).toBe(false);
	});
});

describe("variable reveals", () => {
	test("a restricted value needs admin even when the environment is open", () => {
		expect(
			canRevealVariable("member", { minRevealRole: "member" }, false),
		).toBe(true);
		expect(canRevealVariable("member", { minRevealRole: "member" }, true)).toBe(
			false,
		);
		expect(canRevealVariable("admin", { minRevealRole: "member" }, true)).toBe(
			true,
		);
	});

	test("a value in a closed environment is never revealed", () => {
		expect(canRevealVariable("member", { minRevealRole: "admin" }, false)).toBe(
			false,
		);
		expect(
			canRevealVariable("client", { minRevealRole: "member" }, false),
		).toBe(false);
	});
});

describe("management rules", () => {
	test("protected environments raise writing to admin", () => {
		expect(canWriteVariables("member", { isProtected: false })).toBe(true);
		expect(canWriteVariables("member", { isProtected: true })).toBe(false);
		expect(canWriteVariables("admin", { isProtected: true })).toBe(true);
	});

	test("restricted keys are hidden from clients but visible to members", () => {
		expect(canSeeRestrictedKeys("client")).toBe(false);
		expect(canSeeRestrictedKeys("member")).toBe(true);
	});

	test("only admins manage environments, only owners delete them", () => {
		expect(canManageEnvironments("member")).toBe(false);
		expect(canManageEnvironments("admin")).toBe(true);
		expect(canDeleteEnvironment("admin")).toBe(false);
		expect(canDeleteEnvironment("owner")).toBe(true);
	});

	test("only admins read the audit trail", () => {
		expect(canViewAudit("member")).toBe(false);
		expect(canViewAudit("admin")).toBe(true);
	});
});
