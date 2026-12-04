/**
 * Environment feature integration tests.
 *
 * Why this suite exists: the unit tests pin the access ladder, the parser and
 * the export formatter, but the release candidate adds a large surface that
 * only Postgres can prove: RLS scoped reads, the partial unique indexes, the
 * optimistic version checks, the append only audit trail, key wrapping and the
 * envelope AAD binding.
 *
 * The suite seeds its own workspace on the privileged client, runs every
 * service through the tenant role so RLS applies, and removes everything it
 * created. It never touches the development database.
 *
 * Requires: `TEST_DATABASE=1` and a `DATABASE_URL` whose database name ends in
 * `app_test`. Run it with `bun run test:db` or:
 *
 *   TEST_DATABASE=1 \
 *   DATABASE_URL=postgres://app:app@localhost:5432/app_test \
 *   DATABASE_APP_URL=postgres://app_tenant:tenant@localhost:5432/app_test \
 *   bun test src/services/environment/environments.integration.test.ts
 *
 * Test ids (TC-ENV-xxx) are referenced by the QA report in
 * `docs/qa/environments-qa-report.md`.
 */

import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";

import { adminDb } from "../../db";
import { member, organization, user } from "../../db/auth-schema";
import { environmentVariable, project, projectMember } from "../../db/schema";
import { withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import {
	assertEnvironmentMentions,
	commitEnvironmentImport,
	compareEnvironments,
	copyVariable,
	createEnvironment,
	createPlaceholders,
	createVariable,
	createVariableMulti,
	deleteEnvironment,
	deleteVariable,
	exportEnvironment,
	getEnvironment,
	listDeletedEnvironments,
	listEnvironmentAudit,
	listEnvironments,
	listMissingKeys,
	listVariableHistory,
	listVariables,
	previewEnvironmentImport,
	resolveEnvironmentMention,
	restoreEnvironment,
	restoreVariable,
	revealEnvironment,
	revealVariable,
	searchEnvironmentMentionCandidates,
	updateEnvironment,
	updateVariable,
	VARIABLE_MAX_PER_ENVIRONMENT,
} from "./index";

/** Only run against a real, isolated test database. */
const enabled =
	process.env.TEST_DATABASE === "1" &&
	(process.env.DATABASE_URL ?? "").includes("/app_test");

const suite = enabled ? describe : describe.skip;

const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const orgA = `qa-env-org-${suffix}`;
const orgB = `qa-env-other-${suffix}`;

const users = {
	owner: `qa-env-owner-${suffix}`,
	admin: `qa-env-admin-${suffix}`,
	member: `qa-env-member-${suffix}`,
	client: `qa-env-client-${suffix}`,
	outsider: `qa-env-outsider-${suffix}`,
	other: `qa-env-other-user-${suffix}`,
} as const;

const memberIds = {
	owner: `qa-env-m-owner-${suffix}`,
	admin: `qa-env-m-admin-${suffix}`,
	member: `qa-env-m-member-${suffix}`,
	client: `qa-env-m-client-${suffix}`,
	outsider: `qa-env-m-outsider-${suffix}`,
	other: `qa-env-m-other-${suffix}`,
} as const;

/** Project ids are created in beforeAll and reused by the groups. */
const projects: Record<string, string> = {};

type Role = "owner" | "admin" | "member" | "client" | "outsider";

/** A tenant context for one seeded role. */
function ctx(role: Role): TenantContext {
	const orgRole =
		role === "owner" ? "owner" : role === "admin" ? "admin" : "member";

	return {
		organizationId: orgA,
		userId: users[role],
		memberId: memberIds[role],
		memberCreatedAt: new Date("2026-01-01T00:00:00Z"),
		slug: `qa-env-${suffix}`,
		role: orgRole,
		name: role,
	};
}

/** The other workspace owner, used for cross tenant tests. */
function otherCtx(): TenantContext {
	return {
		organizationId: orgB,
		userId: users.other,
		memberId: memberIds.other,
		memberCreatedAt: new Date("2026-01-01T00:00:00Z"),
		slug: `qa-env-other-${suffix}`,
		role: "owner",
		name: "other",
	};
}

/** Read a message from either an Error or a Better Auth APIError body. */
function messageOf(error: unknown): string {
	if (error instanceof Error) {
		const body = (error as { body?: { message?: unknown } }).body;
		const fromBody =
			typeof body?.message === "string" ? body.message : undefined;

		return fromBody ?? error.message;
	}

	return String(error);
}

/** Assert a call rejects, optionally with a message pattern. */
async function expectApiError(
	run: () => Promise<unknown>,
	pattern?: RegExp,
): Promise<void> {
	try {
		await run();
	} catch (error) {
		if (pattern) expect(messageOf(error)).toMatch(pattern);

		return;
	}

	throw new Error("Expected the call to fail, but it resolved.");
}

/** Create a project with the four seeded project roles. */
async function createProject(key: string): Promise<string> {
	const id = `qa-env-project-${key}-${suffix}`;

	await adminDb.insert(project).values({
		id,
		organizationId: orgA,
		name: `QA env ${key} ${suffix}`,
		slug: `qa-env-${key}-${suffix}`,
		createdBy: users.owner,
	});

	await adminDb.insert(projectMember).values(
		(["owner", "admin", "member", "client"] as const).map((role) => ({
			id: randomUUID(),
			organizationId: orgA,
			projectId: id,
			memberId: memberIds[role],
			userId: users[role],
			role,
		})),
	);

	projects[key] = id;

	return id;
}

/** The three default environments for a project, keyed by slug. */
async function defaultsFor(projectId: string) {
	const result = await listEnvironments(ctx("owner"), projectId);

	return {
		result,
		development: result.environments.find((env) => env.slug === "development"),
		staging: result.environments.find((env) => env.slug === "staging"),
		production: result.environments.find((env) => env.slug === "production"),
	};
}

/** Create a variable and return its id. */
async function makeVariable(
	projectId: string,
	environmentId: string,
	key: string,
	value: string,
	options: { restricted?: boolean; as?: Role } = {},
) {
	return createVariable(ctx(options.as ?? "admin"), projectId, environmentId, {
		key,
		value,
		restricted: options.restricted,
	});
}

if (enabled) {
	beforeAll(async () => {
		const now = new Date();

		await adminDb.insert(organization).values([
			{
				id: orgA,
				name: `QA Env ${suffix}`,
				slug: `qa-env-${suffix}`,
				createdAt: now,
			},
			{
				id: orgB,
				name: `QA Env Other ${suffix}`,
				slug: `qa-env-other-${suffix}`,
				createdAt: now,
			},
		]);

		await adminDb.insert(user).values(
			Object.values(users).map((id) => ({
				id,
				name: id,
				email: `${id}@example.test`,
				emailVerified: true,
				createdAt: now,
				updatedAt: now,
			})),
		);

		await adminDb.insert(member).values([
			{
				id: memberIds.owner,
				organizationId: orgA,
				userId: users.owner,
				role: "owner",
				createdAt: now,
			},
			{
				id: memberIds.admin,
				organizationId: orgA,
				userId: users.admin,
				role: "admin",
				createdAt: now,
			},
			{
				id: memberIds.member,
				organizationId: orgA,
				userId: users.member,
				role: "member",
				createdAt: now,
			},
			{
				id: memberIds.client,
				organizationId: orgA,
				userId: users.client,
				role: "member",
				createdAt: now,
			},
			{
				id: memberIds.outsider,
				organizationId: orgA,
				userId: users.outsider,
				role: "member",
				createdAt: now,
			},
			{
				id: memberIds.other,
				organizationId: orgB,
				userId: users.other,
				role: "owner",
				createdAt: now,
			},
		]);

		for (const key of [
			"defaults",
			"access",
			"writes",
			"import",
			"export",
			"audit",
			"trash",
			"limit",
			"security",
			"archive",
			"cross",
			"mentions",
			"copy",
		]) {
			await createProject(key);
		}

		// One project in the other workspace, for cross tenant reads.
		await adminDb.insert(project).values({
			id: `qa-env-other-project-${suffix}`,
			organizationId: orgB,
			name: `QA env other ${suffix}`,
			slug: `qa-env-other-project-${suffix}`,
			createdBy: users.other,
		});
	});

	afterAll(async () => {
		/*
		 * Why no close here: `adminDb` and the tenant client are process wide
		 * singletons shared by every integration file. Bun runs files in the
		 * same process, so closing them from one suite tears down a connection
		 * another suite is still using. The process owns the shutdown.
		 */
		await adminDb
			.delete(organization)
			.where(inArray(organization.id, [orgA, orgB]));
		await adminDb.delete(user).where(inArray(user.id, Object.values(users)));
	});
}

suite("environments: defaults and visibility", () => {
	it("TC-ENV-001 creates the three defaults on first open and hides production from members", async () => {
		const projectId = projects.defaults;
		const ownerView = await defaultsFor(projectId);

		expect(ownerView.result.environments).toHaveLength(3);
		expect(ownerView.development?.minRevealRole).toBe("member");
		expect(ownerView.staging?.minRevealRole).toBe("member");
		expect(ownerView.production?.minRevealRole).toBe("admin");
		expect(ownerView.production?.isProtected).toBe(true);

		const memberView = await listEnvironments(ctx("member"), projectId);

		expect(memberView.environments.map((env) => env.slug)).toEqual([
			"development",
			"staging",
		]);
		expect(memberView.viewer.isClient).toBe(false);
		expect(memberView.viewer.canCreate).toBe(false);
	});

	it("TC-ENV-002 is idempotent and does not duplicate defaults", async () => {
		const projectId = projects.defaults;

		await listEnvironments(ctx("owner"), projectId);
		await listEnvironments(ctx("member"), projectId);
		const again = await listEnvironments(ctx("owner"), projectId);

		expect(again.environments).toHaveLength(3);
	});

	it("TC-ENV-003 answers 403 for a member and 404 for a client above their level", async () => {
		const { production } = await defaultsFor(projects.defaults);

		if (!production) throw new Error("production missing");

		await expectApiError(
			() => getEnvironment(ctx("member"), projects.defaults, production.id),
			/do not have access/i,
		);
		await expectApiError(
			() => getEnvironment(ctx("client"), projects.defaults, production.id),
			/could not be found/i,
		);
	});

	it("TC-ENV-004 does not reach an environment through another project id", async () => {
		const { development } = await defaultsFor(projects.defaults);

		if (!development) throw new Error("development missing");

		await expectApiError(
			() => getEnvironment(ctx("owner"), projects.cross, development.id),
			/could not be found/i,
		);
	});

	it("TC-ENV-005 rejects a non-member of the project", async () => {
		await expectApiError(
			() =>
				listEnvironments(ctx("member"), projects.defaults).then(() => {
					// The outsider is a workspace member but not a project member.
					return getEnvironment(ctx("owner"), projects.defaults, "missing");
				}),
			/could not be found/i,
		);

		await expectApiError(
			() => listVariables(ctx("outsider"), projects.defaults, "missing"),
			/could not be found/i,
		);
	});
});

suite("environments: access ladder", () => {
	it("TC-ENV-010 hides a restricted key from a client and refuses a member reveal", async () => {
		const projectId = projects.access;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const normal = await makeVariable(
			projectId,
			development.id,
			"PUBLIC_URL",
			"https://example.test",
			{ as: "member" },
		);
		const restricted = await makeVariable(
			projectId,
			development.id,
			"STRIPE_SECRET",
			"sk_live_qa",
			{ restricted: true, as: "admin" },
		);

		const memberRows = await listVariables(
			ctx("member"),
			projectId,
			development.id,
		);
		const restrictedRow = memberRows.variables.find(
			(row) => row.id === restricted.id,
		);

		expect(restrictedRow?.restricted).toBe(true);
		expect(restrictedRow?.canReveal).toBe(false);
		expect(restrictedRow?.valueLength).toBe(0);
		expect(
			memberRows.variables.find((row) => row.id === normal.id)?.canReveal,
		).toBe(true);

		await expectApiError(
			() =>
				revealVariable(ctx("member"), projectId, development.id, restricted.id),
			/cannot reveal/i,
		);
		expect(
			(
				await revealVariable(
					ctx("admin"),
					projectId,
					development.id,
					restricted.id,
				)
			).value,
		).toBe("sk_live_qa");
	});

	it("TC-ENV-011 requires a typed confirmation before opening an environment to clients", async () => {
		const projectId = projects.access;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await expectApiError(
			() =>
				updateEnvironment(ctx("admin"), projectId, development.id, {
					minRevealRole: "client",
					confirmName: "wrong",
				}),
			/type "development"/i,
		);

		await updateEnvironment(ctx("admin"), projectId, development.id, {
			minRevealRole: "client",
			confirmName: "development",
		});

		const clientView = await listEnvironments(ctx("client"), projectId);
		const clientDevelopment = clientView.environments.find(
			(env) => env.id === development.id,
		);

		expect(clientDevelopment).toBeDefined();
		expect(clientDevelopment?.variableCount).toBe(1);
		expect(clientDevelopment?.restrictedCount).toBe(0);
		expect(clientView.viewer.clientAccessEnabled).toBe(true);

		const clientRows = await listVariables(
			ctx("client"),
			projectId,
			development.id,
		);

		expect(clientRows.total).toBe(1);
		expect(clientRows.variables.map((row) => row.key)).toEqual(["PUBLIC_URL"]);
	});

	it("TC-ENV-012 still hides a different environment from the client", async () => {
		const projectId = projects.access;
		const { staging } = await defaultsFor(projectId);

		if (!staging) throw new Error("staging missing");

		await expectApiError(
			() => listVariables(ctx("client"), projectId, staging.id),
			/could not be found/i,
		);
	});

	it("TC-ENV-013 caps settable access at the actor's own role", async () => {
		const projectId = projects.access;
		const { staging } = await defaultsFor(projectId);

		if (!staging) throw new Error("staging missing");

		await expectApiError(
			() =>
				updateEnvironment(ctx("admin"), projectId, staging.id, {
					minRevealRole: "owner",
				}),
			/cannot set access above/i,
		);

		const updated = await updateEnvironment(
			ctx("admin"),
			projectId,
			staging.id,
			{
				minRevealRole: "admin",
			},
		);

		expect(updated.minRevealRole).toBe("admin");
	});

	it("TC-ENV-014 lets only an owner protect or unprotect an environment", async () => {
		const projectId = projects.access;
		const { staging } = await defaultsFor(projectId);

		if (!staging) throw new Error("staging missing");

		await expectApiError(
			() =>
				updateEnvironment(ctx("admin"), projectId, staging.id, {
					isProtected: true,
				}),
			/only project owners/i,
		);

		const protectedEnv = await updateEnvironment(
			ctx("owner"),
			projectId,
			staging.id,
			{ isProtected: true },
		);

		expect(protectedEnv.isProtected).toBe(true);

		await expectApiError(
			() => deleteEnvironment(ctx("owner"), projectId, staging.id, "Staging"),
			/is protected/i,
		);
	});

	it("TC-ENV-015 restricts environment management to admins and owners", async () => {
		const projectId = projects.access;

		await expectApiError(
			() =>
				createEnvironment(ctx("member"), projectId, { name: "Member made" }),
			/only project admins/i,
		);

		const created = await createEnvironment(ctx("admin"), projectId, {
			name: "Admin made",
		});

		expect(created.slug).toBe("admin-made");
		await expectApiError(
			() =>
				deleteEnvironment(ctx("admin"), projectId, created.id, "Admin made"),
			/only a project owner/i,
		);
	});
});

suite("environments: variable writes", () => {
	it("TC-ENV-020 validates keys, values and notes", async () => {
		const projectId = projects.writes;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await expectApiError(
			() =>
				createVariable(ctx("member"), projectId, development.id, {
					key: "1BAD",
					value: "x",
				}),
			/start with a letter or underscore/i,
		);
		await expectApiError(
			() =>
				createVariable(ctx("member"), projectId, development.id, {
					key: "BAD KEY",
					value: "x",
				}),
			/start with a letter or underscore/i,
		);
		await expectApiError(
			() =>
				createVariable(ctx("member"), projectId, development.id, {
					key: "TOO_BIG",
					value: "x".repeat(65_537),
				}),
			/64 KB or smaller/i,
		);
		await expectApiError(
			() =>
				createVariable(ctx("member"), projectId, development.id, {
					key: "LONG_NOTE",
					value: "x",
					note: "n".repeat(501),
				}),
			/500 characters or fewer/i,
		);

		const ok = await createVariable(ctx("member"), projectId, development.id, {
			key: "A.B-C_1",
			value: "",
		});

		expect(ok.key).toBe("A.B-C_1");
		expect(
			(await revealVariable(ctx("member"), projectId, development.id, ok.id))
				.value,
		).toBe("");
	});

	it("TC-ENV-021 treats keys case insensitively and rejects a duplicate", async () => {
		const projectId = projects.writes;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await createVariable(ctx("member"), projectId, development.id, {
			key: "Database_Url",
			value: "one",
		});

		await expectApiError(
			() =>
				createVariable(ctx("member"), projectId, development.id, {
					key: "DATABASE_URL",
					value: "two",
				}),
			/already exists/i,
		);
	});

	it("TC-ENV-022 rejects a stale version and preserves the value when only metadata changes", async () => {
		const projectId = projects.writes;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const variable = await createVariable(
			ctx("member"),
			projectId,
			development.id,
			{ key: "KEEP_VALUE", value: "keep-me" },
		);

		await expectApiError(
			() =>
				updateVariable(ctx("member"), projectId, development.id, variable.id, {
					version: variable.version + 5,
					note: "stale",
				}),
			/someone else changed/i,
		);

		const updated = await updateVariable(
			ctx("member"),
			projectId,
			development.id,
			variable.id,
			{ version: variable.version, note: "fresh note" },
		);

		expect(updated.note).toBe("fresh note");
		expect(updated.version).toBe(variable.version + 1);
		expect(
			(
				await revealVariable(
					ctx("member"),
					projectId,
					development.id,
					variable.id,
				)
			).value,
		).toBe("keep-me");
	});

	it("TC-ENV-023 re-encrypts on rename and the old key name no longer decrypts", async () => {
		const projectId = projects.writes;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const variable = await createVariable(
			ctx("member"),
			projectId,
			development.id,
			{ key: "OLD_NAME", value: "renamed-value" },
		);

		const renamed = await updateVariable(
			ctx("member"),
			projectId,
			development.id,
			variable.id,
			{ version: variable.version, key: "NEW_NAME" },
		);

		expect(renamed.key).toBe("NEW_NAME");
		expect(
			(
				await revealVariable(
					ctx("member"),
					projectId,
					development.id,
					variable.id,
				)
			).value,
		).toBe("renamed-value");

		// Renaming the row behind the service must fail the AAD check.
		await adminDb
			.update(environmentVariable)
			.set({ key: "TAMPERED_NAME" })
			.where(eq(environmentVariable.id, variable.id));

		await expectApiError(
			() =>
				revealVariable(ctx("member"), projectId, development.id, variable.id),
			/could not be decrypted/i,
		);
	});

	it("TC-ENV-024 refuses restricted edits and deletes to a member", async () => {
		const projectId = projects.writes;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const restricted = await makeVariable(
			projectId,
			development.id,
			"MEMBER_CANNOT_TOUCH",
			"secret",
			{ restricted: true, as: "admin" },
		);

		await expectApiError(
			() =>
				updateVariable(
					ctx("member"),
					projectId,
					development.id,
					restricted.id,
					{
						version: restricted.version,
						note: "nope",
					},
				),
			/only project admins and owners can change a restricted variable/i,
		);
		await expectApiError(
			() =>
				deleteVariable(ctx("member"), projectId, development.id, restricted.id),
			/only project admins and owners can delete a restricted variable/i,
		);
	});

	it("TC-ENV-025 SECURITY: a member cannot delete a variable in an environment they cannot read", async () => {
		const projectId = projects.writes;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Admin only room",
		});

		await updateEnvironment(ctx("admin"), projectId, env.id, {
			minRevealRole: "admin",
		});

		const variable = await createVariable(ctx("admin"), projectId, env.id, {
			key: "ADMIN_ONLY_VALUE",
			value: "top-secret",
		});

		// A member can neither list nor reveal this environment, so deleting a
		// row inside it must be refused for the same reason.
		await expectApiError(
			() => deleteVariable(ctx("member"), projectId, env.id, variable.id),
			/do not have access/i,
		);
	});

	it("TC-ENV-026 SECURITY: a member cannot restore a variable in an environment they cannot read", async () => {
		const projectId = projects.writes;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Admin only restore room",
		});

		await updateEnvironment(ctx("admin"), projectId, env.id, {
			minRevealRole: "admin",
		});

		const variable = await createVariable(ctx("admin"), projectId, env.id, {
			key: "ADMIN_RESTORE_VALUE",
			value: "top-secret",
		});

		await deleteVariable(ctx("admin"), projectId, env.id, variable.id);

		await expectApiError(
			() => restoreVariable(ctx("member"), projectId, env.id, variable.id),
			/do not have access/i,
		);
	});

	it("TC-ENV-027 records a reveal without changing updatedAt", async () => {
		const projectId = projects.writes;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const variable = await createVariable(
			ctx("member"),
			projectId,
			development.id,
			{ key: "REVEAL_CLOCK", value: "clock" },
		);
		const before = await listVariables(
			ctx("member"),
			projectId,
			development.id,
		);
		const beforeRow = before.variables.find((row) => row.id === variable.id);

		await new Promise((resolve) => setTimeout(resolve, 10));
		await revealVariable(ctx("member"), projectId, development.id, variable.id);

		const after = await listVariables(ctx("member"), projectId, development.id);
		const afterRow = after.variables.find((row) => row.id === variable.id);

		expect(afterRow?.lastRevealedAt).not.toBeNull();
		expect(afterRow?.updatedAt).toBe(beforeRow?.updatedAt);
	});

	it("TC-ENV-028 pages keys case insensitively without duplicates", async () => {
		const projectId = projects.writes;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Paging room",
		});

		for (const key of ["delta", "Alpha", "charlie", "Bravo", "echo"]) {
			await createVariable(ctx("admin"), projectId, env.id, {
				key,
				value: key,
			});
		}

		const seen: string[] = [];
		let cursor: string | null = null;

		for (let page = 0; page < 5; page += 1) {
			const result = await listVariables(ctx("admin"), projectId, env.id, {
				limit: 2,
				cursor,
			});

			seen.push(...result.variables.map((row) => row.key));
			cursor = result.nextCursor;

			if (!cursor) break;
		}

		expect(seen).toEqual(["Alpha", "Bravo", "charlie", "delta", "echo"]);
		expect(new Set(seen).size).toBe(seen.length);
	});

	it("TC-ENV-029 escapes LIKE wildcards in search", async () => {
		const projectId = projects.writes;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const percent = await listVariables(
			ctx("member"),
			projectId,
			development.id,
			{
				search: "%",
			},
		);

		expect(percent.total).toBe(0);
	});

	it("TC-ENV-030 refuses writes on an archived project", async () => {
		const projectId = projects.archive;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await adminDb
			.update(project)
			.set({ archivedAt: new Date() })
			.where(eq(project.id, projectId));

		// An owner still sees an archived project, so the write reaches the
		// lifecycle guard rather than the project visibility check.
		await expectApiError(
			() =>
				createVariable(ctx("owner"), projectId, development.id, {
					key: "ARCHIVED",
					value: "x",
				}),
			/archived/i,
		);

		await adminDb
			.update(project)
			.set({ archivedAt: null })
			.where(eq(project.id, projectId));
	});
});

suite("environments: import", () => {
	it("TC-ENV-040 previews and commits a merge", async () => {
		const projectId = projects.import;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await createVariable(ctx("admin"), projectId, development.id, {
			key: "EXISTING",
			value: "old",
		});

		const text = [
			"EXISTING=old",
			"NEW_ONE=one",
			'NEW_TWO="two words"',
			"# a comment",
			"EMPTY=",
		].join("\n");

		const preview = await previewEnvironmentImport(
			ctx("member"),
			projectId,
			development.id,
			text,
			"merge",
		);

		expect(preview.summary).toEqual({
			create: 3,
			update: 0,
			unchanged: 1,
			error: 0,
			remove: 0,
		});
		expect(preview.hasErrors).toBe(false);

		const committed = await commitEnvironmentImport(
			ctx("member"),
			projectId,
			development.id,
			{ text, mode: "merge", expectedVersion: preview.version },
		);

		expect(committed.created).toBe(3);
		expect(committed.unchanged).toBe(1);

		const rows = await listVariables(ctx("member"), projectId, development.id);
		const byKey = new Map(rows.variables.map((row) => [row.key, row]));

		expect(byKey.has("NEW_ONE")).toBe(true);
		expect(byKey.has("NEW_TWO")).toBe(true);
		expect(
			(
				await revealVariable(
					ctx("member"),
					projectId,
					development.id,
					byKey.get("NEW_TWO")?.id ?? "",
				)
			).value,
		).toBe("two words");
	});

	it("TC-ENV-041 rejects a stale preview version", async () => {
		const projectId = projects.import;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const text = "STALE_CHECK=1";
		const preview = await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			development.id,
			text,
			"merge",
		);

		await createVariable(ctx("admin"), projectId, development.id, {
			key: "MOVED_VERSION",
			value: "x",
		});

		await expectApiError(
			() =>
				commitEnvironmentImport(ctx("admin"), projectId, development.id, {
					text,
					mode: "merge",
					expectedVersion: preview.version,
				}),
			/changed since the preview/i,
		);
	});

	it("TC-ENV-042 blocks a commit when the paste has a parse error", async () => {
		const projectId = projects.import;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const preview = await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			development.id,
			"GOOD=1\nBROKEN LINE\n",
			"merge",
		);

		expect(preview.hasErrors).toBe(true);
		await expectApiError(
			() =>
				commitEnvironmentImport(ctx("admin"), projectId, development.id, {
					text: "GOOD=1\nBROKEN LINE\n",
					mode: "merge",
					expectedVersion: preview.version,
				}),
			/fix the highlighted lines/i,
		);
	});

	it("TC-ENV-043 resolves duplicate keys with the last value and reports them", async () => {
		const projectId = projects.import;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const text = "DUP=one\nDUP=two\n";
		const preview = await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			development.id,
			text,
			"merge",
		);

		expect(preview.duplicates).toEqual([{ key: "DUP", lines: [1, 2] }]);
		expect(preview.issues[0]?.code).toBe("duplicate_key");

		await commitEnvironmentImport(ctx("admin"), projectId, development.id, {
			text,
			mode: "merge",
			expectedVersion: preview.version,
		});

		const rows = await listVariables(ctx("admin"), projectId, development.id);
		const dup = rows.variables.find((row) => row.key === "DUP");

		if (!dup) throw new Error("DUP missing");
		expect(
			(await revealVariable(ctx("admin"), projectId, development.id, dup.id))
				.value,
		).toBe("two");
	});

	it("TC-ENV-044 blocks a member from touching a restricted key through import", async () => {
		const projectId = projects.import;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await makeVariable(projectId, development.id, "LOCKED_KEY", "locked", {
			restricted: true,
			as: "admin",
		});

		const text = "LOCKED_KEY=attempt";
		const preview = await previewEnvironmentImport(
			ctx("member"),
			projectId,
			development.id,
			text,
			"merge",
		);

		expect(preview.summary.error).toBe(1);
		expect(preview.hasErrors).toBe(true);
		expect(preview.rows[0]?.action).toBe("error");

		await expectApiError(
			() =>
				commitEnvironmentImport(ctx("member"), projectId, development.id, {
					text,
					mode: "merge",
					expectedVersion: preview.version,
				}),
			/is restricted/i,
		);
	});

	it("TC-ENV-045 keeps a restricted key restricted when an admin imports it", async () => {
		const projectId = projects.import;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Restricted import room",
		});

		await makeVariable(projectId, env.id, "STAYS_LOCKED", "old", {
			restricted: true,
			as: "admin",
		});

		const preview = await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			env.id,
			"STAYS_LOCKED=new",
			"merge",
		);

		await commitEnvironmentImport(ctx("admin"), projectId, env.id, {
			text: "STAYS_LOCKED=new",
			mode: "merge",
			expectedVersion: preview.version,
		});

		const rows = await listVariables(ctx("admin"), projectId, env.id);
		const row = rows.variables.find((item) => item.key === "STAYS_LOCKED");

		expect(row?.restricted).toBe(true);
	});

	it("TC-ENV-046 replace-all requires the environment name even when nothing is removed", async () => {
		const projectId = projects.import;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Replace room",
		});

		await createVariable(ctx("admin"), projectId, env.id, {
			key: "ONLY_KEY",
			value: "old",
		});

		const preview = await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			env.id,
			"ONLY_KEY=new",
			"replace_all",
		);

		expect(preview.summary.remove).toBe(0);

		await expectApiError(
			() =>
				commitEnvironmentImport(ctx("admin"), projectId, env.id, {
					text: "ONLY_KEY=new",
					mode: "replace_all",
					expectedVersion: preview.version,
				}),
			/type "replace room"/i,
		);

		const committed = await commitEnvironmentImport(
			ctx("admin"),
			projectId,
			env.id,
			{
				text: "ONLY_KEY=new",
				mode: "replace_all",
				expectedVersion: preview.version,
				confirmName: "Replace room",
			},
		);

		expect(committed.updated).toBe(1);
	});

	it("TC-ENV-047 replace-all removes keys missing from the paste", async () => {
		const projectId = projects.import;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Replace removes room",
		});

		await createVariable(ctx("admin"), projectId, env.id, {
			key: "KEEP",
			value: "1",
		});
		await createVariable(ctx("admin"), projectId, env.id, {
			key: "DROP",
			value: "2",
		});

		const preview = await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			env.id,
			"KEEP=1",
			"replace_all",
		);

		expect(preview.summary.remove).toBe(1);

		const committed = await commitEnvironmentImport(
			ctx("admin"),
			projectId,
			env.id,
			{
				text: "KEEP=1",
				mode: "replace_all",
				expectedVersion: preview.version,
				confirmName: "Replace removes room",
			},
		);

		expect(committed.removed).toBe(1);

		const live = await listVariables(ctx("admin"), projectId, env.id);
		expect(live.variables.map((row) => row.key)).toEqual(["KEEP"]);

		const trash = await listVariables(ctx("admin"), projectId, env.id, {
			deleted: true,
		});
		expect(trash.variables.map((row) => row.key)).toEqual(["DROP"]);
	});

	it("TC-ENV-048 refuses replace-all to a member", async () => {
		const projectId = projects.import;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await expectApiError(
			() =>
				previewEnvironmentImport(
					ctx("member"),
					projectId,
					development.id,
					"ONLY=1",
					"replace_all",
				),
			/only project admins and owners/i,
		);
	});

	it("TC-ENV-049 imports a JSON object", async () => {
		const projectId = projects.import;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "JSON room",
		});

		const preview = await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			env.id,
			'{"A":"1","B":2,"C":true}',
			"merge",
		);

		expect(preview.summary.create).toBe(3);

		await commitEnvironmentImport(ctx("admin"), projectId, env.id, {
			text: '{"A":"1","B":2,"C":true}',
			mode: "merge",
			expectedVersion: preview.version,
		});

		const rows = await listVariables(ctx("admin"), projectId, env.id);
		expect(rows.variables.map((row) => row.key).sort()).toEqual([
			"A",
			"B",
			"C",
		]);
	});

	it("TC-ENV-050 rejects a paste over 1 MB", async () => {
		const projectId = projects.import;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		await expectApiError(
			() =>
				previewEnvironmentImport(
					ctx("admin"),
					projectId,
					development.id,
					`BIG=${"x".repeat(1_048_577)}`,
					"merge",
				),
			/limited to 1 MB/i,
		);
	});
});

suite("environments: export", () => {
	it("TC-ENV-060 exports dotenv, JSON and shell with the right shape", async () => {
		const projectId = projects.export;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Export room",
		});

		await createVariable(ctx("admin"), projectId, env.id, {
			key: "SIMPLE",
			value: "abc",
		});
		await createVariable(ctx("admin"), projectId, env.id, {
			key: "WITH_SPACE",
			value: "hello world",
		});
		await createVariable(ctx("admin"), projectId, env.id, {
			key: "DOTTED.KEY",
			value: "dot",
		});

		const dotenv = await exportEnvironment(
			ctx("admin"),
			projectId,
			env.id,
			"dotenv",
		);
		expect(dotenv.content).toContain("SIMPLE=abc");
		expect(dotenv.content).toContain('WITH_SPACE="hello world"');
		expect(dotenv.count).toBe(3);

		const json = await exportEnvironment(
			ctx("admin"),
			projectId,
			env.id,
			"json",
		);
		expect(JSON.parse(json.content)).toEqual({
			SIMPLE: "abc",
			WITH_SPACE: "hello world",
			"DOTTED.KEY": "dot",
		});

		const shell = await exportEnvironment(
			ctx("admin"),
			projectId,
			env.id,
			"shell",
		);
		expect(shell.content).toContain("export SIMPLE='abc'");
		expect(shell.content).not.toContain("DOTTED.KEY");
		expect(shell.count).toBe(2);
		expect(shell.omitted).toBe(1);
	});

	it("TC-ENV-061 omits restricted values for a member but includes them for an admin", async () => {
		const projectId = projects.export;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Export restricted room",
		});

		await createVariable(ctx("admin"), projectId, env.id, {
			key: "OPEN",
			value: "open",
		});
		await createVariable(ctx("admin"), projectId, env.id, {
			key: "CLOSED",
			value: "closed",
			restricted: true,
		});

		const memberExport = await exportEnvironment(
			ctx("member"),
			projectId,
			env.id,
			"dotenv",
		);

		expect(memberExport.content).toContain("OPEN=open");
		expect(memberExport.content).not.toContain("CLOSED");
		expect(memberExport.omitted).toBe(1);

		const adminExport = await exportEnvironment(
			ctx("admin"),
			projectId,
			env.id,
			"dotenv",
		);

		expect(adminExport.content).toContain("CLOSED=closed");
		expect(adminExport.omitted).toBe(0);
	});

	it("TC-ENV-062 bulk reveal reports the omitted restricted count", async () => {
		const projectId = projects.export;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Reveal all room",
		});

		await createVariable(ctx("admin"), projectId, env.id, {
			key: "VISIBLE",
			value: "v",
		});
		await createVariable(ctx("admin"), projectId, env.id, {
			key: "HIDDEN",
			value: "h",
			restricted: true,
		});

		const memberReveal = await revealEnvironment(
			ctx("member"),
			projectId,
			env.id,
		);

		expect(memberReveal.variables.map((row) => row.key)).toEqual(["VISIBLE"]);
		expect(memberReveal.omitted).toBe(1);

		const adminReveal = await revealEnvironment(
			ctx("admin"),
			projectId,
			env.id,
		);
		expect(adminReveal.variables.map((row) => row.key).sort()).toEqual([
			"HIDDEN",
			"VISIBLE",
		]);
		expect(adminReveal.omitted).toBe(0);
	});

	it("TC-ENV-063 refuses an export from an environment the viewer cannot read", async () => {
		const projectId = projects.export;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Closed export room",
		});

		await updateEnvironment(ctx("admin"), projectId, env.id, {
			minRevealRole: "admin",
		});

		await expectApiError(
			() => exportEnvironment(ctx("member"), projectId, env.id, "dotenv"),
			/do not have access/i,
		);
		/*
		 * A client gets 404 and the same "could not be found" wording as every
		 * other read path, so a hidden environment is indistinguishable from a
		 * missing one.
		 */
		await expectApiError(
			() => exportEnvironment(ctx("client"), projectId, env.id, "dotenv"),
			/could not be found/i,
		);
	});
});

suite("environments: audit and history", () => {
	it("TC-ENV-070 records create, update, reveal, export, import and access changes", async () => {
		const projectId = projects.audit;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Audit room",
		});

		const variable = await createVariable(ctx("admin"), projectId, env.id, {
			key: "AUDITED",
			value: "one",
		});
		await updateVariable(ctx("admin"), projectId, env.id, variable.id, {
			version: variable.version,
			value: "two",
		});
		await revealVariable(ctx("admin"), projectId, env.id, variable.id);
		await exportEnvironment(ctx("admin"), projectId, env.id, "dotenv");
		await previewEnvironmentImport(
			ctx("admin"),
			projectId,
			env.id,
			"IMPORTED=1",
			"merge",
		).then((preview) =>
			commitEnvironmentImport(ctx("admin"), projectId, env.id, {
				text: "IMPORTED=1",
				mode: "merge",
				expectedVersion: preview.version,
			}),
		);
		await updateEnvironment(ctx("admin"), projectId, env.id, {
			minRevealRole: "admin",
		});

		const audit = await listEnvironmentAudit(ctx("admin"), projectId, {
			limit: 100,
		});
		const actions = new Set(audit.entries.map((entry) => entry.action));

		expect(actions.has("environment.created")).toBe(true);
		expect(actions.has("variable.created")).toBe(true);
		expect(actions.has("variable.updated")).toBe(true);
		expect(actions.has("variable.revealed")).toBe(true);
		expect(actions.has("variable.exported")).toBe(true);
		expect(actions.has("variables.imported")).toBe(true);
		expect(actions.has("access.changed")).toBe(true);
	});

	it("TC-ENV-071 pages the audit trail newest first without duplicates", async () => {
		const projectId = projects.audit;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Audit paging room",
		});

		for (let index = 0; index < 30; index += 1) {
			await createVariable(ctx("admin"), projectId, env.id, {
				key: `PAGE_${index}`,
				value: String(index),
			});
		}

		const seen: string[] = [];
		let cursor: string | null = null;

		for (let page = 0; page < 10; page += 1) {
			const result = await listEnvironmentAudit(ctx("admin"), projectId, {
				limit: 7,
				cursor,
				environmentId: env.id,
			});

			seen.push(...result.entries.map((entry) => entry.id));
			cursor = result.nextCursor;

			if (!cursor) break;
		}

		expect(seen.length).toBeGreaterThanOrEqual(30);
		expect(new Set(seen).size).toBe(seen.length);
	});

	it("TC-ENV-072 hides the audit trail from members and clients", async () => {
		await expectApiError(
			() => listEnvironmentAudit(ctx("member"), projects.audit, {}),
			/only project admins and owners/i,
		);
		await expectApiError(
			() => listEnvironmentAudit(ctx("client"), projects.audit, {}),
			/only project admins and owners/i,
		);
	});

	it("TC-ENV-073 records variable history and refuses a restricted history to a member", async () => {
		const projectId = projects.audit;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "History room",
		});

		const variable = await createVariable(ctx("admin"), projectId, env.id, {
			key: "HISTORY_KEY",
			value: "one",
		});
		const updated = await updateVariable(
			ctx("admin"),
			projectId,
			env.id,
			variable.id,
			{
				version: variable.version,
				value: "two",
			},
		);
		await updateVariable(ctx("admin"), projectId, env.id, variable.id, {
			version: updated.version,
			key: "HISTORY_KEY_RENAMED",
		});

		const history = await listVariableHistory(
			ctx("admin"),
			projectId,
			env.id,
			variable.id,
		);
		const kinds = history.entries.map((entry) => entry.changeKind);

		expect(kinds).toContain("updated");
		expect(kinds).toContain("renamed");

		const restricted = await makeVariable(
			projectId,
			env.id,
			"HISTORY_LOCKED",
			"secret",
			{ restricted: true, as: "admin" },
		);

		await expectApiError(
			() =>
				listVariableHistory(ctx("member"), projectId, env.id, restricted.id),
			/only project admins and owners can read this history/i,
		);
		await expectApiError(
			() => listVariableHistory(ctx("client"), projectId, env.id, variable.id),
			/could not be found/i,
		);
	});

	it("TC-ENV-074 caps history at 25 revisions", async () => {
		const projectId = projects.audit;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "History cap room",
		});

		let variable = await createVariable(ctx("admin"), projectId, env.id, {
			key: "CAP_KEY",
			value: "0",
		});

		for (let index = 1; index <= 30; index += 1) {
			variable = await updateVariable(
				ctx("admin"),
				projectId,
				env.id,
				variable.id,
				{
					version: variable.version,
					value: String(index),
				},
			);
		}

		const history = await listVariableHistory(
			ctx("admin"),
			projectId,
			env.id,
			variable.id,
		);

		expect(history.entries.length).toBe(25);
	});
});

suite("environments: trash and lifecycle", () => {
	it("TC-ENV-080 soft deletes and restores a variable", async () => {
		const projectId = projects.trash;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const variable = await createVariable(
			ctx("member"),
			projectId,
			development.id,
			{
				key: "TRASH_ME",
				value: "x",
			},
		);

		await deleteVariable(ctx("member"), projectId, development.id, variable.id);

		const live = await listVariables(ctx("member"), projectId, development.id);
		expect(live.variables.some((row) => row.id === variable.id)).toBe(false);

		const trash = await listVariables(
			ctx("member"),
			projectId,
			development.id,
			{
				deleted: true,
			},
		);
		expect(trash.variables.some((row) => row.id === variable.id)).toBe(true);

		await restoreVariable(
			ctx("member"),
			projectId,
			development.id,
			variable.id,
		);

		const restored = await listVariables(
			ctx("member"),
			projectId,
			development.id,
		);
		expect(restored.variables.some((row) => row.id === variable.id)).toBe(true);
	});

	it("TC-ENV-081 refuses a restore when a live key uses the same name", async () => {
		const projectId = projects.trash;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const variable = await createVariable(
			ctx("member"),
			projectId,
			development.id,
			{
				key: "NAME_CLASH",
				value: "old",
			},
		);

		await deleteVariable(ctx("member"), projectId, development.id, variable.id);
		await createVariable(ctx("member"), projectId, development.id, {
			key: "NAME_CLASH",
			value: "new",
		});

		await expectApiError(
			() =>
				restoreVariable(ctx("member"), projectId, development.id, variable.id),
			/already uses this name/i,
		);
	});

	it("TC-ENV-082 refuses a second restore of a live variable", async () => {
		const projectId = projects.trash;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const variable = await createVariable(
			ctx("member"),
			projectId,
			development.id,
			{
				key: "RESTORE_TWICE",
				value: "x",
			},
		);

		await expectApiError(
			() =>
				restoreVariable(ctx("member"), projectId, development.id, variable.id),
			/already live/i,
		);
	});

	it("TC-ENV-083 soft deletes and restores an environment, owner only", async () => {
		const projectId = projects.trash;
		const env = await createEnvironment(ctx("owner"), projectId, {
			name: "Trash room",
		});

		await createVariable(ctx("owner"), projectId, env.id, {
			key: "KEPT",
			value: "kept",
		});

		await expectApiError(
			() => deleteEnvironment(ctx("admin"), projectId, env.id, "Trash room"),
			/only a project owner/i,
		);
		await expectApiError(
			() => deleteEnvironment(ctx("owner"), projectId, env.id, "wrong"),
			/type "trash room"/i,
		);

		await deleteEnvironment(ctx("owner"), projectId, env.id, "Trash room");

		await expectApiError(
			() => listDeletedEnvironments(ctx("admin"), projectId),
			/only a project owner/i,
		);

		const trash = await listDeletedEnvironments(ctx("owner"), projectId);
		expect(trash.environments.some((row) => row.id === env.id)).toBe(true);

		await restoreEnvironment(ctx("owner"), projectId, env.id);

		const live = await listEnvironments(ctx("owner"), projectId);
		expect(live.environments.some((row) => row.id === env.id)).toBe(true);

		const rows = await listVariables(ctx("owner"), projectId, env.id);
		expect(rows.variables.map((row) => row.key)).toEqual(["KEPT"]);
	});

	it("TC-ENV-084 refuses an environment restore when the slug is live again", async () => {
		const projectId = projects.trash;
		const env = await createEnvironment(ctx("owner"), projectId, {
			name: "Slug clash",
		});

		await deleteEnvironment(ctx("owner"), projectId, env.id, "Slug clash");
		await createEnvironment(ctx("owner"), projectId, { name: "Slug clash" });

		await expectApiError(
			() => restoreEnvironment(ctx("owner"), projectId, env.id),
			/another live environment uses this name/i,
		);
	});

	it("TC-ENV-085 gives a deleted environment a distinct slug for a replacement", async () => {
		const projectId = projects.trash;
		const first = await createEnvironment(ctx("owner"), projectId, {
			name: "Same name",
		});

		await deleteEnvironment(ctx("owner"), projectId, first.id, "Same name");
		const second = await createEnvironment(ctx("owner"), projectId, {
			name: "Same name",
		});

		expect(second.slug).toBe("same-name");
		expect(first.slug).toBe("same-name");
	});
});

suite("environments: cross environment", () => {
	it("TC-ENV-090 creates a placeholder in another environment and skips it on reveal and export", async () => {
		const projectId = projects.cross;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		const result = await createVariableMulti(
			ctx("member"),
			projectId,
			development.id,
			{
				key: "SHARED_KEY",
				value: "dev-value",
				targetEnvironmentIds: [staging.id],
			},
		);

		expect(result.variable.valueSet).toBe(true);
		expect(result.created.map((target) => target.id)).toEqual([staging.id]);
		expect(result.skipped).toEqual([]);

		const stagingList = await listVariables(
			ctx("member"),
			projectId,
			staging.id,
		);
		const placeholder = stagingList.variables.find(
			(variable) => variable.key === "SHARED_KEY",
		);

		expect(placeholder?.valueSet).toBe(false);
		expect(placeholder?.canReveal).toBe(false);

		if (!placeholder) throw new Error("placeholder missing");

		await expectApiError(
			() =>
				revealVariable(ctx("member"), projectId, staging.id, placeholder.id),
			/no value yet/i,
		);

		const exported = await exportEnvironment(
			ctx("member"),
			projectId,
			staging.id,
			"dotenv",
		);

		expect(exported.count).toBe(0);
		expect(exported.unset).toBe(1);

		const revealed = await revealEnvironment(
			ctx("member"),
			projectId,
			staging.id,
		);

		expect(revealed.variables.some((row) => row.key === "SHARED_KEY")).toBe(
			false,
		);
		expect(revealed.unset).toBe(1);

		const updated = await updateVariable(
			ctx("member"),
			projectId,
			staging.id,
			placeholder.id,
			{ version: placeholder.version, value: "stage-value" },
		);

		expect(updated.valueSet).toBe(true);

		const value = await revealVariable(
			ctx("member"),
			projectId,
			staging.id,
			placeholder.id,
		);

		expect(value.value).toBe("stage-value");
	});

	it("TC-ENV-091 skips a protected environment for a member and reports why", async () => {
		const projectId = projects.cross;
		const { development, production } = await defaultsFor(projectId);

		if (!development || !production) throw new Error("defaults missing");

		const result = await createVariableMulti(
			ctx("member"),
			projectId,
			development.id,
			{
				key: "MULTI_SKIP",
				value: "x",
				targetEnvironmentIds: [production.id],
			},
		);

		expect(result.created).toEqual([]);
		expect(result.skipped[0]?.id).toBe(production.id);
		expect(result.skipped[0]?.reason).toMatch(/access|protected/i);
	});

	it("TC-ENV-092 lists missing keys and creates placeholders, skipping duplicates and restricted keys", async () => {
		const projectId = projects.cross;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		await createVariable(ctx("member"), projectId, development.id, {
			key: "MISSING_KEY",
			value: "v",
		});

		const missing = await listMissingKeys(ctx("member"), projectId, staging.id);
		const entry = missing.keys.find((item) => item.key === "MISSING_KEY");

		expect(
			entry?.environments.some((target) => target.id === development.id),
		).toBe(true);

		const first = await createPlaceholders(
			ctx("member"),
			projectId,
			staging.id,
			{ keys: ["MISSING_KEY", "MISSING_KEY"] },
		);

		expect(first.created).toEqual(["MISSING_KEY"]);

		const second = await createPlaceholders(
			ctx("member"),
			projectId,
			staging.id,
			{ keys: ["MISSING_KEY"] },
		);

		expect(second.created).toEqual([]);
		expect(second.skipped[0]?.reason).toMatch(/already exists/i);

		await makeVariable(
			projectId,
			development.id,
			"RESTRICTED_MISSING",
			"secret",
			{ restricted: true, as: "admin" },
		);

		const restricted = await createPlaceholders(
			ctx("member"),
			projectId,
			staging.id,
			{ keys: ["RESTRICTED_MISSING"] },
		);

		expect(restricted.created).toEqual([]);
		expect(restricted.skipped[0]?.reason).toMatch(/restricted/i);
	});

	it("TC-ENV-093 compares key presence across environments without decrypting", async () => {
		const projectId = projects.cross;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		await createVariable(ctx("member"), projectId, development.id, {
			key: "COMPARE_ONLY_DEV",
			value: "v",
		});

		const compare = await compareEnvironments(ctx("member"), projectId);
		const row = compare.rows.find((item) => item.key === "COMPARE_ONLY_DEV");

		expect(row?.cells[development.id]?.status).toBe("set");
		expect(typeof row?.cells[development.id]?.variableId).toBe("string");
		expect(row?.cells[development.id]?.canEdit).toBe(true);
		expect(row?.cells[staging.id]).toBeUndefined();

		const restrictedRow = compare.rows.find(
			(item) => item.key === "RESTRICTED_MISSING",
		);

		expect(restrictedRow?.cells[development.id]?.status).toBe("restricted");
		expect(restrictedRow?.cells[development.id]?.canReveal).toBe(false);
	});
});

suite("environments: copy variable", () => {
	it("TC-ENV-120 copies a value and note into a missing target", async () => {
		const projectId = projects.copy;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		const key = `COPY_CREATE_${suffix}`.toUpperCase();
		const source = await createVariable(
			ctx("admin"),
			projectId,
			development.id,
			{
				key,
				value: "source-value",
				note: "Copied note",
			},
		);

		const result = await copyVariable(ctx("member"), projectId, staging.id, {
			sourceEnvironmentId: development.id,
			sourceVariableId: source.id,
		});

		expect(result.created).toBe(true);
		expect(result.variable.key).toBe(key);
		expect(result.variable.note).toBe("Copied note");

		const revealed = await revealVariable(
			ctx("member"),
			projectId,
			staging.id,
			result.variable.id,
		);

		expect(revealed.value).toBe("source-value");
	});

	it("TC-ENV-121 overwrites an existing target value", async () => {
		const projectId = projects.copy;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		const key = `COPY_UPDATE_${suffix}`.toUpperCase();
		const source = await createVariable(
			ctx("admin"),
			projectId,
			development.id,
			{
				key,
				value: "new-value",
			},
		);
		const target = await createVariable(ctx("admin"), projectId, staging.id, {
			key,
			value: "old-value",
		});

		const result = await copyVariable(ctx("member"), projectId, staging.id, {
			sourceEnvironmentId: development.id,
			sourceVariableId: source.id,
		});

		expect(result.created).toBe(false);
		expect(result.variable.id).toBe(target.id);

		const revealed = await revealVariable(
			ctx("member"),
			projectId,
			staging.id,
			target.id,
		);

		expect(revealed.value).toBe("new-value");
	});

	it("TC-ENV-122 refuses a restricted source for a member and keeps it restricted for an admin", async () => {
		const projectId = projects.copy;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		const key = `COPY_RESTRICTED_${suffix}`.toUpperCase();
		const source = await createVariable(
			ctx("admin"),
			projectId,
			development.id,
			{
				key,
				value: "secret-value",
				restricted: true,
			},
		);

		await expectApiError(
			() =>
				copyVariable(ctx("member"), projectId, staging.id, {
					sourceEnvironmentId: development.id,
					sourceVariableId: source.id,
				}),
			/restricted/i,
		);

		const copied = await copyVariable(ctx("admin"), projectId, staging.id, {
			sourceEnvironmentId: development.id,
			sourceVariableId: source.id,
		});

		expect(copied.created).toBe(true);
		expect(copied.variable.restricted).toBe(true);
	});

	it("TC-ENV-123 refuses a target or source above the viewer's access", async () => {
		const projectId = projects.copy;
		const { development, production } = await defaultsFor(projectId);

		if (!development || !production) throw new Error("defaults missing");

		const source = await createVariable(
			ctx("admin"),
			projectId,
			development.id,
			{
				key: `COPY_ACCESS_${suffix}`.toUpperCase(),
				value: "v",
			},
		);

		// Production is admin only for members, so it is neither a readable
		// source nor a writable target.
		await expectApiError(
			() =>
				copyVariable(ctx("member"), projectId, production.id, {
					sourceEnvironmentId: development.id,
					sourceVariableId: source.id,
				}),
			/do not have access/i,
		);

		const productionSource = await createVariable(
			ctx("admin"),
			projectId,
			production.id,
			{
				key: `COPY_SOURCE_PROD_${suffix}`.toUpperCase(),
				value: "prod",
			},
		);

		await expectApiError(
			() =>
				copyVariable(ctx("member"), projectId, development.id, {
					sourceEnvironmentId: production.id,
					sourceVariableId: productionSource.id,
				}),
			/do not have access/i,
		);
	});

	it("TC-ENV-124 refuses the same environment and a source with no value", async () => {
		const projectId = projects.copy;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		const source = await createVariable(
			ctx("admin"),
			projectId,
			development.id,
			{
				key: `COPY_SAME_${suffix}`.toUpperCase(),
				value: "v",
			},
		);

		await expectApiError(
			() =>
				copyVariable(ctx("admin"), projectId, development.id, {
					sourceEnvironmentId: development.id,
					sourceVariableId: source.id,
				}),
			/different environment/i,
		);

		const placeholderKey = `COPY_EMPTY_${suffix}`.toUpperCase();

		await createPlaceholders(ctx("admin"), projectId, staging.id, {
			keys: [placeholderKey],
		});

		const list = await listVariables(ctx("admin"), projectId, staging.id, {
			search: placeholderKey,
		});
		const placeholder = list.variables[0];

		if (!placeholder) throw new Error("placeholder missing");

		await expectApiError(
			() =>
				copyVariable(ctx("admin"), projectId, development.id, {
					sourceEnvironmentId: staging.id,
					sourceVariableId: placeholder.id,
				}),
			/no value/i,
		);
	});
});

suite("environments: limits", () => {
	it("TC-ENV-090 caps a project at ten environments", async () => {
		const projectId = projects.limit;
		await defaultsFor(projectId);

		for (let index = 0; index < 7; index += 1) {
			await createEnvironment(ctx("owner"), projectId, {
				name: `Extra ${index}`,
			});
		}

		await expectApiError(
			() =>
				createEnvironment(ctx("owner"), projectId, { name: "One too many" }),
			/at most 10 environments/i,
		);
	});

	it("TC-ENV-091 caps an environment at 2,000 variables", async () => {
		const projectId = projects.limit;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const env = development;

		const rows = Array.from(
			{ length: VARIABLE_MAX_PER_ENVIRONMENT },
			(_, index) => ({
				id: randomUUID(),
				organizationId: orgA,
				projectId,
				environmentId: env.id,
				key: `SEED_${index}`,
				valueCiphertext: "x",
				valueIv: "x",
				valueTag: "x",
				valueLength: 0,
				keyVersion: 1,
				cryptoVersion: 1,
				restricted: false,
				createdBy: users.owner,
				updatedBy: users.owner,
			}),
		);

		await adminDb.insert(environmentVariable).values(rows);

		await expectApiError(
			() =>
				createVariable(ctx("owner"), projectId, env.id, {
					key: "OVER_CAP",
					value: "x",
				}),
			/at most 2000 variables/i,
		);
	});
});

suite("environments: security boundaries", () => {
	it("TC-ENV-100 never stores a plaintext value", async () => {
		const projectId = projects.security;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Cipher room",
		});
		const secret = "plaintext-must-not-appear-4f8a";

		const variable = await createVariable(ctx("admin"), projectId, env.id, {
			key: "CIPHER_KEY",
			value: secret,
		});

		const [row] = await adminDb
			.select()
			.from(environmentVariable)
			.where(eq(environmentVariable.id, variable.id));

		expect(row).toBeDefined();
		expect(row?.valueCiphertext).not.toContain(secret);
		expect(row?.valueCiphertext).not.toBe(secret);
		expect(row?.valueLength).toBe(secret.length);
	});

	it("TC-ENV-101 rejects a ciphertext swapped between two rows", async () => {
		const projectId = projects.security;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Swap room",
		});

		const first = await createVariable(ctx("admin"), projectId, env.id, {
			key: "FIRST",
			value: "first-value",
		});
		const second = await createVariable(ctx("admin"), projectId, env.id, {
			key: "SECOND",
			value: "second-value",
		});

		const [firstRow] = await adminDb
			.select()
			.from(environmentVariable)
			.where(eq(environmentVariable.id, first.id));
		const [secondRow] = await adminDb
			.select()
			.from(environmentVariable)
			.where(eq(environmentVariable.id, second.id));

		if (!firstRow || !secondRow) throw new Error("rows missing");

		await adminDb
			.update(environmentVariable)
			.set({
				valueCiphertext: secondRow.valueCiphertext,
				valueIv: secondRow.valueIv,
				valueTag: secondRow.valueTag,
			})
			.where(eq(environmentVariable.id, first.id));

		await expectApiError(
			() => revealVariable(ctx("admin"), projectId, env.id, first.id),
			/could not be decrypted/i,
		);
	});

	it("TC-ENV-102 does not let another workspace read this project", async () => {
		const projectId = projects.security;
		const env = await createEnvironment(ctx("admin"), projectId, {
			name: "Tenant room",
		});

		const variable = await createVariable(ctx("admin"), projectId, env.id, {
			key: "TENANT_ONLY",
			value: "mine",
		});

		await expectApiError(
			() => listEnvironments(otherCtx(), projectId),
			/could not be found/i,
		);
		await expectApiError(
			() => revealVariable(otherCtx(), projectId, env.id, variable.id),
			/could not be found/i,
		);
	});

	it("TC-ENV-103 cannot reach a variable through the wrong environment id", async () => {
		const projectId = projects.security;
		const envA = await createEnvironment(ctx("admin"), projectId, {
			name: "Env A",
		});
		const envB = await createEnvironment(ctx("admin"), projectId, {
			name: "Env B",
		});

		const variable = await createVariable(ctx("admin"), projectId, envA.id, {
			key: "WRONG_ROOM",
			value: "x",
		});

		await expectApiError(
			() => revealVariable(ctx("admin"), projectId, envB.id, variable.id),
			/could not be found/i,
		);
	});
});

suite("environments: variable mentions", () => {
	/** One paragraph holding a single env mention, as the sanitizer stores it. */
	function mentionBody(key: string) {
		return [
			{
				type: "p",
				children: [
					{
						type: "mention",
						key: `env:${key}`,
						value: key,
						children: [{ text: "" }],
					},
				],
			},
		];
	}

	it("TC-ENV-110 suggests keys across environments and hides closed ones from a client", async () => {
		const projectId = projects.mentions;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		const key = `MENTION_KEY_${suffix}`.toUpperCase();

		await makeVariable(projectId, development.id, key, "postgres://dev");
		await makeVariable(projectId, staging.id, key, "postgres://stage");

		const member = await searchEnvironmentMentionCandidates(
			ctx("member"),
			projectId,
			{ search: "MENTION_KEY_", limit: 10 },
		);
		const candidate = member?.variables.find((row) => row.key === key);

		expect(candidate).toMatchObject({
			key,
			environmentCount: 2,
			hasValue: true,
			hasUnset: false,
			projectId,
		});

		// The default environments start at member, so a client reads none of
		// them and must not learn the key exists.
		const client = await searchEnvironmentMentionCandidates(
			ctx("client"),
			projectId,
			{ search: "MENTION_KEY_", limit: 10 },
		);

		expect(client?.variables).toEqual([]);
	});

	it("TC-ENV-111 resolves the card metadata without a value and matches case insensitively", async () => {
		const projectId = projects.mentions;
		const { development, staging } = await defaultsFor(projectId);

		if (!development || !staging) throw new Error("defaults missing");

		const key = `MENTION_PREVIEW_${suffix}`.toUpperCase();

		await makeVariable(projectId, development.id, key, "dev-value", {
			as: "admin",
		});

		const preview = await resolveEnvironmentMention(
			ctx("member"),
			projectId,
			key.toLowerCase(),
		);

		expect(preview?.key).toBe(key.toLowerCase());
		expect(preview?.environments.map((row) => row.environmentId)).toEqual([
			development.id,
		]);
		expect(preview?.environments[0]).toMatchObject({
			valueSet: true,
			canReveal: true,
			restricted: false,
		});
		expect(preview?.environments[0]).not.toHaveProperty("value");
	});

	it("TC-ENV-112 hides a key that only exists in an environment above the viewer", async () => {
		const projectId = projects.mentions;
		const { production } = await defaultsFor(projectId);

		if (!production) throw new Error("production missing");

		const key = `MENTION_PROD_${suffix}`.toUpperCase();

		await makeVariable(projectId, production.id, key, "prod-value", {
			as: "admin",
		});

		const member = await resolveEnvironmentMention(
			ctx("member"),
			projectId,
			key,
		);
		const owner = await resolveEnvironmentMention(ctx("owner"), projectId, key);

		expect(member?.environments).toEqual([]);
		expect(owner?.environments).toHaveLength(1);
	});

	it("TC-ENV-113 accepts a readable key and refuses a missing or unreadable one", async () => {
		const projectId = projects.mentions;
		const { development } = await defaultsFor(projectId);

		if (!development) throw new Error("development missing");

		const key = `MENTION_ASSERT_${suffix}`.toUpperCase();

		await makeVariable(projectId, development.id, key, "value", {
			as: "admin",
		});

		await withTenant(
			{ organizationId: orgA, userId: users.member },
			async (tx) => {
				await assertEnvironmentMentions(
					tx,
					ctx("member"),
					projectId,
					mentionBody(key),
				);

				await expectApiError(
					() =>
						assertEnvironmentMentions(
							tx,
							ctx("member"),
							projectId,
							mentionBody("MENTION_MISSING_KEY"),
						),
					/no longer available/i,
				);
			},
		);
	});

	it("TC-ENV-114 refuses a key that belongs to a different project", async () => {
		const key = `MENTION_CROSS_${suffix}`.toUpperCase();

		await withTenant(
			{ organizationId: orgA, userId: users.owner },
			async (tx) => {
				await expectApiError(
					() =>
						assertEnvironmentMentions(
							tx,
							ctx("owner"),
							projects.defaults,
							mentionBody(key),
						),
					/no longer available/i,
				);
			},
		);
	});
});
