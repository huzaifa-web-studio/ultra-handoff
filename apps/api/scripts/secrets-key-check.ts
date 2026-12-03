/**
 * Verify every stored project data key can be unwrapped.
 *
 * Why this exists: a missing or mistyped master key boots a healthy API and
 * only fails when somebody tries to read a value. A deploy should be able to
 * prove the key material is complete first. Run it after any key change or
 * backup restore.
 *
 * It prints counts and key ids only. Never key material, ciphertext or a value.
 *
 * Used by: operators, `bun run db:check-secrets`.
 */

import { adminClient, adminDb } from "../src/db";
import { projectEnvironmentKey } from "../src/db/schema";
import {
	keyWrapAad,
	unwrapDataKey,
} from "../src/lib/secrets/crypto";
import {
	describeMasterKeys,
	getMasterKey,
	getMasterKeySet,
} from "../src/lib/secrets/keys";

async function main(): Promise<void> {
	const summary = describeMasterKeys();

	if (!summary.ready) {
		throw new Error(
			"No usable secrets master key is configured. Set SECRETS_MASTER_KEYS and SECRETS_ACTIVE_MASTER_KEY_ID.",
		);
	}

	// Force the full parse so a malformed map fails with its real message.
	getMasterKeySet();

	const rows = await adminDb
		.select({
			id: projectEnvironmentKey.id,
			projectId: projectEnvironmentKey.projectId,
			version: projectEnvironmentKey.version,
			kekKeyId: projectEnvironmentKey.kekKeyId,
			wrappedKey: projectEnvironmentKey.wrappedKey,
			wrapIv: projectEnvironmentKey.wrapIv,
			wrapTag: projectEnvironmentKey.wrapTag,
		})
		.from(projectEnvironmentKey);

	const failures: Array<{ id: string; projectId: string; reason: string }> = [];
	const perKey = new Map<string, number>();

	for (const row of rows) {
		perKey.set(row.kekKeyId, (perKey.get(row.kekKeyId) ?? 0) + 1);

		try {
			const master = getMasterKey(row.kekKeyId);

			unwrapDataKey(
				master,
				{
					ciphertext: row.wrappedKey,
					iv: row.wrapIv,
					tag: row.wrapTag,
				},
				keyWrapAad(row.projectId, row.version),
			);
		} catch (error) {
			failures.push({
				id: row.id,
				projectId: row.projectId,
				reason: error instanceof Error ? error.message : "unknown error",
			});
		}
	}

	process.stdout.write(
		`[secrets] active key ${summary.activeKeyId}, ${summary.keyCount} configured key(s), source ${summary.source}\n`,
	);

	for (const [keyId, count] of perKey) {
		process.stdout.write(`[secrets] key ${keyId} wraps ${count} project key(s)\n`);
	}

	if (failures.length > 0) {
		process.stderr.write(
			`[secrets] ${failures.length} project key(s) cannot be unwrapped:\n`,
		);

		for (const failure of failures.slice(0, 20)) {
			// No ciphertext and no key material, only the row identity.
			process.stderr.write(
				`  project ${failure.projectId} key row ${failure.id}: ${failure.reason}\n`,
			);
		}

		process.exitCode = 1;
		return;
	}

	process.stdout.write(
		`[secrets] ${rows.length} project key(s) unwrapped successfully\n`,
	);
}

void main()
	.catch((error) => {
		process.stderr.write(
			`[secrets] check failed: ${error instanceof Error ? error.message : String(error)}\n`,
		);
		process.exitCode = 1;
	})
	.finally(async () => {
		await adminClient.end({ timeout: 5 });
	});
