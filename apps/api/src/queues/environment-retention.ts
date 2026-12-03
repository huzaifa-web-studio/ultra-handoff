/**
 * Daily purge for environment data that outlived its retention window.
 *
 * Why a queue: the schema soft deletes environments and variables so a restore
 * is possible, and the audit table is append only. Without a scheduled sweep
 * both would grow forever. This job is the documented retention policy in
 * code: deleted environments and variables are removed after 30 days, audit
 * rows after 365 days.
 *
 * The tenant role cannot delete audit rows by design, so this job uses the
 * privileged client. That is the same exception the migration and Better Auth
 * adapters use, and it is confined to a background worker rather than a
 * request path.
 *
 * Used by: src/workers/index.ts.
 */

import { Worker } from "bullmq";
import { and, isNotNull, lt } from "drizzle-orm";

import { adminDb } from "../db";
import {
	environmentAuditLog,
	environmentVariable,
	projectEnvironment,
} from "../db/schema";
import { isProduction } from "../lib/env";
import { redisConnectionOptions } from "../lib/redis";
import { createQueue, logQueueErrors } from "./index";

export const ENVIRONMENT_RETENTION_QUEUE_NAME = "environment-retention";

/** Registered here so Bull Board in development lists the queue. */
export const environmentRetentionQueue = createQueue(
	ENVIRONMENT_RETENTION_QUEUE_NAME,
);

/** Soft deleted rows are recoverable for this long. */
export const ENVIRONMENT_SOFT_DELETE_RETENTION_DAYS = 30;

/** Audit rows are kept for a year, which covers a normal review cycle. */
export const ENVIRONMENT_AUDIT_RETENTION_DAYS = 365;

const DAY_MS = 24 * 60 * 60 * 1000;

/** One sweep runs per day; the exact hour does not matter. */
const RETENTION_INTERVAL_MS = DAY_MS;

/** Stable id so repeated boots update the schedule instead of adding one. */
const RETENTION_SCHEDULER_ID = "environment-retention";

/** Counts removed in one sweep, for the development log. */
export type EnvironmentRetentionResult = {
	environments: number;
	variables: number;
	audit: number;
};

/**
 * Delete every row past its retention window.
 *
 * Order matters: removing an environment cascades its variables and revisions
 * and nulls the audit environment id, so it runs before the variable sweep.
 * Audit rows are removed last, after the business rows they describe are gone.
 */
export async function purgeExpiredEnvironmentData(
	now: Date = new Date(),
): Promise<EnvironmentRetentionResult> {
	const softDeleteCutoff = new Date(
		now.getTime() - ENVIRONMENT_SOFT_DELETE_RETENTION_DAYS * DAY_MS,
	);
	const auditCutoff = new Date(
		now.getTime() - ENVIRONMENT_AUDIT_RETENTION_DAYS * DAY_MS,
	);

	const removedEnvironments = await adminDb
		.delete(projectEnvironment)
		.where(
			and(
				isNotNull(projectEnvironment.deletedAt),
				lt(projectEnvironment.deletedAt, softDeleteCutoff),
			),
		)
		.returning({ id: projectEnvironment.id });

	const removedVariables = await adminDb
		.delete(environmentVariable)
		.where(
			and(
				isNotNull(environmentVariable.deletedAt),
				lt(environmentVariable.deletedAt, softDeleteCutoff),
			),
		)
		.returning({ id: environmentVariable.id });

	const removedAudit = await adminDb
		.delete(environmentAuditLog)
		.where(lt(environmentAuditLog.createdAt, auditCutoff))
		.returning({ id: environmentAuditLog.id });

	return {
		environments: removedEnvironments.length,
		variables: removedVariables.length,
		audit: removedAudit.length,
	};
}

let worker: Worker | null = null;

/** Start the in-process worker and make sure the daily schedule exists. */
export function startEnvironmentRetentionWorker(): void {
	if (worker) return;

	worker = new Worker(
		ENVIRONMENT_RETENTION_QUEUE_NAME,
		async () => {
			const removed = await purgeExpiredEnvironmentData();

			if (
				!isProduction &&
				(removed.environments > 0 || removed.variables > 0 || removed.audit > 0)
			) {
				console.info(
					`[environment-retention] removed ${removed.environments} environment(s), ${removed.variables} variable(s), ${removed.audit} audit row(s)`,
				);
			}
		},
		{ connection: redisConnectionOptions, concurrency: 1 },
	);
	logQueueErrors(worker, ENVIRONMENT_RETENTION_QUEUE_NAME);

	worker.on("failed", (job, error) => {
		if (!job) return;

		if (!isProduction) {
			console.error("[environment-retention] sweep failed:", error);
		}
	});

	// Fire and forget: a Redis outage at boot must not stop the API starting,
	// and the next successful boot recreates this idempotent schedule.
	void environmentRetentionQueue
		.upsertJobScheduler(
			RETENTION_SCHEDULER_ID,
			{ every: RETENTION_INTERVAL_MS },
			{ name: "sweep" },
		)
		.catch((error: unknown) => {
			if (!isProduction) {
				console.error("[environment-retention] scheduling failed:", error);
			}
		});
}

/** Close the worker and the queue on shutdown. */
export async function stopEnvironmentRetentionWorker(): Promise<void> {
	await worker?.close();
	worker = null;
	await environmentRetentionQueue.close();
}
