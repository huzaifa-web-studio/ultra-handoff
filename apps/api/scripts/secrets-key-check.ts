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
 * The dev stack keeps its real keys in the repo root `.env.dev`, which Bun does
 * not load automatically. This script loads that file before the env module is
 * imported, so `bun run db:check-secrets` works without an extra flag while a
 * production process still relies only on its own environment.
 *
 * Used by: operators, `bun run db:check-secrets`.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Load the repo root `.env.dev` for a local run.
 *
 * Only runs outside production, and only when the key map is not already set,
 * so a real deployment environment always wins.
 */
function loadDevelopmentEnv(): void {
	const nodeEnv = process.env.NODE_ENV ?? "production";

	if (nodeEnv === "production") return;
	if ((process.env.SECRETS_MASTER_KEYS ?? "").trim().length > 0) return;

	const path = resolve(import.meta.dir, "../../../.env.dev");

	if (!existsSync(path)) return;

	for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
		const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);

		if (!match) continue;

		const key = match[1];
		let value = (match[2] ?? "").trim();

		if (!key || process.env[key] !== undefined) continue;

		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}

		process.env[key] = value;
	}
}

loadDevelopmentEnv();

async function main(): Promise<void> {
	const { adminClient, adminDb } = await import("../src/db");
	const { projectEnvironmentKey } = await import("../src/db/schema");
	const { keyWrapAad, unwrapDataKey } = await import(
		"../src/lib/secrets/crypto"
	);
	const { describeMasterKeys, getMasterKey, getMasterKeySet } = await import(
		"../src/lib/secrets/keys"
	);

	try {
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

		const failures: Array<{
			id: string;
			projectId: string;
			reason: string;
		}> = [];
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
			process.stdout.write(
				`[secrets] key ${keyId} wraps ${count} project key(s)\n`,
			);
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
	} finally {
		await adminClient.end({ timeout: 5 });
	}
}

void main().catch((error) => {
	process.stderr.write(
		`[secrets] check failed: ${error instanceof Error ? error.message : String(error)}\n`,
	);
	process.exitCode = 1;
});
