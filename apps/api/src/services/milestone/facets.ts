/**
 * Distinct phase and version values for the milestone toolbar.
 *
 * Why a read of its own: the filter controls must offer values that exist in
 * this project. Typing a version by hand invites a typo that silently returns
 * nothing. The facets are cheap because both columns are indexed per project
 * and the result is capped.
 *
 * Tags are deliberately not here. A tag is an editable record with a colour,
 * not just a distinct value, so it has its own catalog endpoint.
 *
 * Used by: `routes/milestones/index.ts`.
 */

import { and, asc, eq, isNotNull, sql } from "drizzle-orm";

import { MILESTONE_FACET_MAX } from "../../auth/milestone-permissions";
import { milestone } from "../../db/schema";
import { withTenant } from "../../db/tenant";
import type { TenantContext } from "../../middleware/tenant";
import { requireProject } from "./access";
import type { MilestoneFacets } from "./types";

/**
 * Read the phase and version values present in one project.
 *
 * One extra row is read per list to detect truncation, then dropped. This is
 * the same "limit plus one" trick the rest of the app uses, so the browser can
 * say the list is capped instead of pretending it is complete.
 */
export async function getMilestoneFacets(
	tenant: TenantContext,
	projectId: string,
): Promise<MilestoneFacets> {
	return withTenant(
		{ organizationId: tenant.organizationId, userId: tenant.userId },
		async (tx) => {
			await requireProject(tx, tenant, projectId);

			const [phaseRows, versionRows] = await Promise.all([
				tx
					.selectDistinct({ value: milestone.phaseNumber })
					.from(milestone)
					.where(
						and(
							eq(milestone.organizationId, tenant.organizationId),
							eq(milestone.projectId, projectId),
							isNotNull(milestone.phaseNumber),
						),
					)
					.orderBy(asc(milestone.phaseNumber))
					.limit(MILESTONE_FACET_MAX + 1),
				// GROUP BY instead of SELECT DISTINCT so the case insensitive
				// ORDER BY expression is legal in Postgres.
				tx
					.select({ value: milestone.version })
					.from(milestone)
					.where(
						and(
							eq(milestone.organizationId, tenant.organizationId),
							eq(milestone.projectId, projectId),
							isNotNull(milestone.version),
						),
					)
					.groupBy(milestone.version)
					.orderBy(asc(sql`lower(${milestone.version})`))
					.limit(MILESTONE_FACET_MAX + 1),
			]);

			const phases = phaseRows
				.map((row) => row.value)
				.filter((value): value is number => value !== null)
				.slice(0, MILESTONE_FACET_MAX);

			const versions = versionRows
				.map((row) => row.value)
				.filter((value): value is string => value !== null);

			return {
				phases,
				versions: versions.slice(0, MILESTONE_FACET_MAX),
				versionsTruncated: versions.length > MILESTONE_FACET_MAX,
			};
		},
	);
}
