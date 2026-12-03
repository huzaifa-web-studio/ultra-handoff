/**
 * Backfill short references and branch names for existing milestones.
 *
 * Why this is a script and not a migration: the values depend on the project
 * name and on random characters, which is application logic, not schema DDL.
 * Keeping it out of `drizzle/` respects the rule that migrations are generated
 * only and lets the same pass run safely on every deploy.
 *
 * What it does:
 *   1. For every milestone with no `reference`, generates one from the current
 *      project name and slug, avoiding references already used in the workspace.
 *   2. For every milestone with no `branch_name`, sets the lowercased reference.
 *
 * It is idempotent: only rows with a missing value are selected, so a second
 * run does no work.
 *
 * Usage:
 *   cd apps/api && bun run db:backfill-milestone-references
 *
 * Used by: `db:setup`, operators.
 */

import { eq, isNotNull, isNull, or } from "drizzle-orm";

import {
	defaultMilestoneBranch,
	generateMilestoneReference,
} from "../src/lib/milestone-identity";
import { adminClient, adminDb } from "../src/db";
import { milestone, project } from "../src/db/schema";
import { isUniqueViolation } from "../src/services/project/errors";

async function main(): Promise<void> {
	const rows = await adminDb
		.select({
			id: milestone.id,
			organizationId: milestone.organizationId,
			reference: milestone.reference,
			branchName: milestone.branchName,
			projectName: project.name,
			projectSlug: project.slug,
		})
		.from(milestone)
		.innerJoin(project, eq(milestone.projectId, project.id))
		.where(or(isNull(milestone.reference), isNull(milestone.branchName)));

	if (rows.length === 0) {
		process.stdout.write("[backfill] every milestone already has a reference\n");
		await adminClient.end();
		return;
	}

	// Load the references already in use once, per workspace, so the loop does
	// not run a query per generated candidate.
	const usedRows = await adminDb
		.select({
			organizationId: milestone.organizationId,
			reference: milestone.reference,
		})
		.from(milestone)
		.where(isNotNull(milestone.reference));

	const used = new Map<string, Set<string>>();

	for (const row of usedRows) {
		if (!row.reference) continue;

		const set = used.get(row.organizationId) ?? new Set<string>();
		set.add(row.reference);
		used.set(row.organizationId, set);
	}

	let updated = 0;

	for (const row of rows) {
		let reference = row.reference;
		let wrote = false;

		/*
		 * A concurrent create can take a generated reference after the used set
		 * was loaded. The unique index then rejects this row, so generate a new
		 * candidate and retry that row instead of aborting the whole script.
		 */
		for (let attempt = 0; attempt < 5; attempt += 1) {
			if (!reference) {
				const set = used.get(row.organizationId) ?? new Set<string>();
				used.set(row.organizationId, set);

				for (let generated = 0; generated < 20; generated += 1) {
					const candidate = generateMilestoneReference(
						row.projectName,
						row.projectSlug,
					);

					if (!set.has(candidate)) {
						reference = candidate;
						break;
					}
				}

				if (!reference) break;

				// Keep the candidate reserved even if the write below loses the
				// race, because the competing row now owns it.
				set.add(reference);
			}

			try {
				await adminDb
					.update(milestone)
					.set({
						reference,
						branchName: row.branchName ?? defaultMilestoneBranch(reference),
					})
					.where(eq(milestone.id, row.id));

				wrote = true;
				break;
			} catch (error) {
				if (
					row.reference === null &&
					isUniqueViolation(error, "milestone_organization_reference_idx")
				) {
					reference = null;
					continue;
				}

				throw error;
			}
		}

		if (!wrote) {
			process.stdout.write(
				`[backfill] could not allocate a reference for ${row.id}, skipped\n`,
			);
			continue;
		}

		updated += 1;
	}

	process.stdout.write(
		`[backfill] updated ${updated} of ${rows.length} milestone rows\n`,
	);

	await adminClient.end();
}

await main();
