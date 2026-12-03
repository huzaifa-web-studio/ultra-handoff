/**
 * Project data key ring and value sealing helpers.
 *
 * Why this module: a value is encrypted with a project data key, and that key
 * is stored only in wrapped form. Unwrapping it on every row write would be
 * wasteful, so the unwrapped key is cached in process for a few minutes. The
 * cache never holds plaintext values, only key material, and a rotation clears
 * it.
 *
 * Rotation is supported by version: every value records the key version it was
 * sealed with, so reads keep working while a new version is rolled out.
 *
 * Used by: services/environment/ (variables, import, export).
 */

import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";

import { projectEnvironmentKey } from "../../db/schema";
import type { TenantTx } from "../../db/tenant";
import {
	decryptValue,
	encryptValue,
	generateDataKey,
	keyWrapAad,
	revisionAad,
	SECRET_CRYPTO_VERSION,
	type SealedPayload,
	unwrapDataKey,
	valueAad,
	wrapDataKey,
} from "../../lib/secrets/crypto";
import { getActiveMasterKey, getMasterKey } from "../../lib/secrets/keys";
import type { TenantContext } from "../../middleware/tenant";

/** How long an unwrapped key stays in memory. */
const KEY_CACHE_TTL_MS = 5 * 60 * 1000;

/** Bound the cache so a large workspace cannot hold every project key forever. */
const KEY_CACHE_MAX = 256;

type CachedKey = { key: Buffer; expiresAt: number };

const keyCache = new Map<string, CachedKey>();
const activeVersionCache = new Map<
	string,
	{ version: number; expiresAt: number }
>();

/** One project data key and the version it belongs to. */
export type ProjectDataKey = { key: Buffer; version: number };

/** Build the cache key for one version of one project. */
function cacheKey(projectId: string, version: number): string {
	return `${projectId}:${version}`;
}

/** Store a key and trim the oldest entries when the cache is full. */
function rememberKey(projectId: string, version: number, key: Buffer): void {
	if (keyCache.size >= KEY_CACHE_MAX) {
		const oldest = keyCache.keys().next().value;

		if (oldest) keyCache.delete(oldest);
	}

	keyCache.set(cacheKey(projectId, version), {
		key,
		expiresAt: Date.now() + KEY_CACHE_TTL_MS,
	});
}

/**
 * Store the active key.
 *
 * Only the active read sets this marker. A historical read for a revision must
 * never make an old version look active, or new values would be sealed with a
 * retired key after a rotation.
 */
function rememberActive(projectId: string, version: number, key: Buffer): void {
	rememberKey(projectId, version, key);
	activeVersionCache.set(projectId, {
		version,
		expiresAt: Date.now() + KEY_CACHE_TTL_MS,
	});
}

/** Drop every cached key for a project, used by a rotation. */
export function invalidateProjectDataKeys(projectId: string): void {
	for (const key of [...keyCache.keys()]) {
		if (key.startsWith(`${projectId}:`)) keyCache.delete(key);
	}

	activeVersionCache.delete(projectId);
}

/** Unwrap one stored row into a usable data key. */
function unwrapRow(
	projectId: string,
	row: typeof projectEnvironmentKey.$inferSelect,
): Buffer {
	const master = getMasterKey(row.kekKeyId);

	return unwrapDataKey(
		master,
		{
			ciphertext: row.wrappedKey,
			iv: row.wrapIv,
			tag: row.wrapTag,
		},
		keyWrapAad(projectId, row.version),
	);
}

/** Wrap a new data key with the currently active master key. */
function wrapNewKey(
	projectId: string,
	version: number,
): { dataKey: Buffer; sealed: SealedPayload; kekKeyId: string } {
	const active = getActiveMasterKey();
	const dataKey = generateDataKey();

	return {
		dataKey,
		sealed: wrapDataKey(active.key, dataKey, keyWrapAad(projectId, version)),
		kekKeyId: active.id,
	};
}

/**
 * Return the active data key for a project, creating it on first use.
 *
 * The insert is guarded by the unique `(project_id, version)` index. A
 * concurrent first read therefore inserts once and both callers unwrap the row
 * that actually landed.
 */
export async function getProjectDataKey(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
): Promise<ProjectDataKey> {
	const cachedVersion = activeVersionCache.get(projectId);

	if (cachedVersion && cachedVersion.expiresAt > Date.now()) {
		const cached = keyCache.get(cacheKey(projectId, cachedVersion.version));

		if (cached && cached.expiresAt > Date.now()) {
			return { key: cached.key, version: cachedVersion.version };
		}
	}

	const [existing] = await tx
		.select()
		.from(projectEnvironmentKey)
		.where(
			and(
				eq(projectEnvironmentKey.organizationId, tenant.organizationId),
				eq(projectEnvironmentKey.projectId, projectId),
				eq(projectEnvironmentKey.status, "active"),
			),
		)
		.orderBy(desc(projectEnvironmentKey.version))
		.limit(1);

	if (existing) {
		const key = unwrapRow(projectId, existing);
		rememberActive(projectId, existing.version, key);

		return { key, version: existing.version };
	}

	const version = 1;
	const wrapped = wrapNewKey(projectId, version);

	const [inserted] = await tx
		.insert(projectEnvironmentKey)
		.values({
			id: randomUUID(),
			organizationId: tenant.organizationId,
			projectId,
			version,
			wrappedKey: wrapped.sealed.ciphertext,
			wrapIv: wrapped.sealed.iv,
			wrapTag: wrapped.sealed.tag,
			kekKeyId: wrapped.kekKeyId,
			status: "active",
		})
		.onConflictDoNothing({
			target: [projectEnvironmentKey.projectId, projectEnvironmentKey.version],
		})
		.returning();

	if (inserted) {
		rememberActive(projectId, inserted.version, wrapped.dataKey);

		return { key: wrapped.dataKey, version: inserted.version };
	}

	// Another request won the race. Use the row that actually landed.
	const [row] = await tx
		.select()
		.from(projectEnvironmentKey)
		.where(
			and(
				eq(projectEnvironmentKey.organizationId, tenant.organizationId),
				eq(projectEnvironmentKey.projectId, projectId),
				eq(projectEnvironmentKey.version, version),
			),
		)
		.limit(1);

	if (!row) {
		throw new Error("Could not create the project data key.");
	}

	const key = unwrapRow(projectId, row);
	rememberActive(projectId, row.version, key);

	return { key, version: row.version };
}

/** Unwrap a specific historical version, for a value sealed before a rotation. */
export async function getProjectDataKeyVersion(
	tx: TenantTx,
	tenant: TenantContext,
	projectId: string,
	version: number,
): Promise<Buffer> {
	const cached = keyCache.get(cacheKey(projectId, version));

	if (cached && cached.expiresAt > Date.now()) return cached.key;

	const [row] = await tx
		.select()
		.from(projectEnvironmentKey)
		.where(
			and(
				eq(projectEnvironmentKey.organizationId, tenant.organizationId),
				eq(projectEnvironmentKey.projectId, projectId),
				eq(projectEnvironmentKey.version, version),
			),
		)
		.limit(1);

	if (!row) {
		throw new Error(
			`The data key version ${version} is missing for this project.`,
		);
	}

	const key = unwrapRow(projectId, row);
	rememberKey(projectId, version, key);

	return key;
}

/** A sealed value ready for an insert. */
export type SealedVariable = SealedPayload & {
	keyVersion: number;
	valueLength: number;
};

/** Encrypt one variable value for its exact row. */
export async function sealVariableValue(
	tx: TenantTx,
	tenant: TenantContext,
	input: {
		projectId: string;
		environmentId: string;
		variableId: string;
		key: string;
		value: string;
	},
): Promise<SealedVariable> {
	const dataKey = await getProjectDataKey(tx, tenant, input.projectId);

	const sealed = encryptValue(
		dataKey.key,
		input.value,
		valueAad({
			organizationId: tenant.organizationId,
			projectId: input.projectId,
			environmentId: input.environmentId,
			variableId: input.variableId,
			key: input.key,
			keyVersion: dataKey.version,
		}),
	);

	return {
		...sealed,
		keyVersion: dataKey.version,
		valueLength: Buffer.byteLength(input.value, "utf8"),
	};
}

/** The columns needed to decrypt one stored variable. */
export type StoredValue = {
	projectId: string;
	environmentId: string;
	id: string;
	key: string;
	keyVersion: number;
	valueCiphertext: string;
	valueIv: string;
	valueTag: string;
};

/** Decrypt one stored variable value. */
export async function openVariableValue(
	tx: TenantTx,
	tenant: TenantContext,
	row: StoredValue,
): Promise<string> {
	const dataKey = await getProjectDataKeyVersion(
		tx,
		tenant,
		row.projectId,
		row.keyVersion,
	);

	return decryptValue(
		dataKey,
		{
			ciphertext: row.valueCiphertext,
			iv: row.valueIv,
			tag: row.valueTag,
		},
		valueAad({
			organizationId: tenant.organizationId,
			projectId: row.projectId,
			environmentId: row.environmentId,
			variableId: row.id,
			key: row.key,
			keyVersion: row.keyVersion,
		}),
	);
}

/** Encrypt a revision snapshot, bound to its own revision id. */
export async function sealRevisionValue(
	tx: TenantTx,
	tenant: TenantContext,
	input: {
		projectId: string;
		environmentId: string;
		variableId: string;
		revisionId: string;
		key: string;
		value: string;
		keyVersion: number;
	},
): Promise<SealedPayload> {
	const dataKey = await getProjectDataKeyVersion(
		tx,
		tenant,
		input.projectId,
		input.keyVersion,
	);

	return encryptValue(
		dataKey,
		input.value,
		revisionAad({
			organizationId: tenant.organizationId,
			projectId: input.projectId,
			environmentId: input.environmentId,
			variableId: input.variableId,
			revisionId: input.revisionId,
			key: input.key,
			keyVersion: input.keyVersion,
		}),
	);
}

/** Stamp a sealed value with the current crypto version. */
export function currentCryptoVersion(): number {
	return SECRET_CRYPTO_VERSION;
}
