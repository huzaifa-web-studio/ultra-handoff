/**
 * Project row mapping tests.
 *
 * Why the unresolved role case: `toProjectRow` decides whether the internal
 * links are sent to the browser. A null role must fail closed, because sending
 * a repository or staging URL to someone without a project role would leak
 * staff-only information.
 */

import { describe, expect, test } from "bun:test";

import type { TenantContext } from "../../middleware/tenant";
import { toProjectRow } from "./payload";
import type { ProjectAccess } from "./types";

const tenant: TenantContext = {
	organizationId: "org_1",
	userId: "user_1",
	slug: "acme",
	role: "member",
	name: "Test Member",
	memberId: "member_1",
	memberCreatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

const row: ProjectAccess["row"] = {
	id: "project_1",
	name: "Acme",
	slug: "acme",
	logo: null,
	description: null,
	avatarKind: "icon",
	avatarIcon: "folder",
	avatarEmoji: null,
	avatarColor: "#19382d",
	repositoryUrl: "https://github.com/acme/acme",
	developmentUrl: "https://dev.acme.test",
	stagingUrl: "https://staging.acme.test",
	productionUrl: "https://acme.test",
	archivedAt: null,
	archiveVisibleToClient: false,
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
	updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	myRole: "member",
	memberCount: 2,
	pinned: false,
};

describe("toProjectRow", () => {
	test("sends all links to a project member", () => {
		const result = toProjectRow(row, tenant);

		expect(result.myRole).toBe("member");
		expect(result.repositoryUrl).toBe(row.repositoryUrl);
		expect(result.developmentUrl).toBe(row.developmentUrl);
		expect(result.stagingUrl).toBe(row.stagingUrl);
		expect(result.productionUrl).toBe(row.productionUrl);
	});

	test("hides internal links from a client", () => {
		const result = toProjectRow({ ...row, myRole: "client" }, tenant);

		expect(result.repositoryUrl).toBeNull();
		expect(result.developmentUrl).toBeNull();
		expect(result.stagingUrl).toBeNull();
		expect(result.productionUrl).toBe(row.productionUrl);
	});

	test("fails closed when the project role is unresolved", () => {
		const result = toProjectRow({ ...row, myRole: null }, tenant);

		expect(result.myRole).toBe("client");
		expect(result.repositoryUrl).toBeNull();
		expect(result.developmentUrl).toBeNull();
		expect(result.stagingUrl).toBeNull();
		expect(result.productionUrl).toBe(row.productionUrl);
	});
});
