/**
 * Master key configuration for environment secret encryption.
 *
 * Why this module: the key encryption key (KEK) is the one value that must
 * never reach Postgres, so reading, validating and caching it belongs in one
 * place. `SECRETS_MASTER_KEYS` is a JSON object of `{ "1": "<base64>" }`, which
 * lets an operator add a new key id before rotating and keep the old one until
 * every wrapped data key has been rewrapped.
 *
 * Production must supply a real key. Development and tests get a deterministic
 * fallback so the app runs, and the fallback is clearly labelled so it can never
 * be mistaken for a deployment key.
 *
 * Used by: services/environment/keyring.ts, scripts/secrets-key-check.ts.
 * Tested by: src/lib/secrets/keys.test.ts.
 */

import { createHash } from "node:crypto";

import { isProduction, secretsEnv } from "../env";

/** One parsed master key set. */
export type MasterKeySet = {
	keys: Map<string, Buffer>;
	activeId: string;
	/** `development` never happens in production and is visible in diagnostics. */
	source: "env" | "development";
};

/** AES-256 keys are exactly 32 bytes. */
const KEY_BYTES = 32;

/**
 * A deterministic development key.
 *
 * Why deterministic: encrypted values must stay readable across a restart, so a
 * random per-process key would lose every saved secret on reload. The string is
 * a fixed label, never a real secret, and `source` marks the set.
 */
const DEVELOPMENT_KEY = createHash("sha256")
	.update("handoff-development-secrets-key")
	.digest();

let cached: MasterKeySet | null = null;

/**
 * Parse and validate the environment map.
 *
 * Exported for tests and for the key check script. The active id has to exist,
 * otherwise every unwrap would fail at runtime with a much worse message.
 */
export function parseMasterKeys(
	raw: string | undefined,
	activeId: string | undefined,
): MasterKeySet {
	const trimmed = raw?.trim() ?? "";

	if (trimmed.length === 0) {
		throw new Error("SECRETS_MASTER_KEYS is not set.");
	}

	let parsed: unknown;

	try {
		parsed = JSON.parse(trimmed);
	} catch {
		throw new Error(
			"SECRETS_MASTER_KEYS must be a JSON object of key id to base64 key.",
		);
	}

	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new Error(
			"SECRETS_MASTER_KEYS must be a JSON object of key id to base64 key.",
		);
	}

	const keys = new Map<string, Buffer>();

	for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
		if (id.trim().length === 0) {
			throw new Error("SECRETS_MASTER_KEYS contains an empty key id.");
		}

		if (typeof value !== "string") {
			throw new Error(
				`SECRETS_MASTER_KEYS entry "${id}" must be a base64 string.`,
			);
		}

		const key = Buffer.from(value, "base64");

		if (key.length !== KEY_BYTES) {
			throw new Error(
				`SECRETS_MASTER_KEYS entry "${id}" must decode to ${KEY_BYTES} bytes.`,
			);
		}

		/*
		 * Buffer.from ignores characters outside the base64 alphabet, so a typo
		 * can still decode to 32 bytes. Compare the canonical encoding to reject
		 * a value that only looks valid.
		 */
		const canonical = key.toString("base64").replace(/=+$/, "");

		if (canonical !== value.trim().replace(/=+$/, "")) {
			throw new Error(`SECRETS_MASTER_KEYS entry "${id}" is not valid base64.`);
		}

		keys.set(id, key);
	}

	if (keys.size === 0) {
		throw new Error("SECRETS_MASTER_KEYS must contain at least one key.");
	}

	const resolvedActiveId = activeId?.trim() ?? "";

	if (resolvedActiveId.length === 0) {
		throw new Error("SECRETS_ACTIVE_MASTER_KEY_ID is not set.");
	}

	if (!keys.has(resolvedActiveId)) {
		throw new Error(
			`SECRETS_ACTIVE_MASTER_KEY_ID "${resolvedActiveId}" is not present in SECRETS_MASTER_KEYS.`,
		);
	}

	return { keys, activeId: resolvedActiveId, source: "env" };
}

/** The development fallback, never used in production. */
function developmentKeySet(): MasterKeySet {
	return {
		keys: new Map([["dev", DEVELOPMENT_KEY]]),
		activeId: "dev",
		source: "development",
	};
}

/**
 * Load the key set once per process.
 *
 * Why cache: every value save and every reveal needs the KEK, and parsing a
 * JSON blob on each request is pointless. A deploy that rotates the key must
 * restart the process, which is the normal expectation for an encryption key.
 */
export function getMasterKeySet(): MasterKeySet {
	if (cached) return cached;

	if (isProduction) {
		cached = parseMasterKeys(
			secretsEnv.masterKeys,
			secretsEnv.activeMasterKeyId,
		);
		return cached;
	}

	if (secretsEnv.masterKeys.trim().length > 0) {
		cached = parseMasterKeys(
			secretsEnv.masterKeys,
			secretsEnv.activeMasterKeyId,
		);
		return cached;
	}

	cached = developmentKeySet();

	return cached;
}

/** The key a new data key is wrapped with. */
export function getActiveMasterKey(): { id: string; key: Buffer } {
	const set = getMasterKeySet();
	const key = set.keys.get(set.activeId);

	if (!key) {
		throw new Error("The active secrets master key is missing.");
	}

	return { id: set.activeId, key };
}

/** One master key by id, for unwrapping a data key written earlier. */
export function getMasterKey(id: string): Buffer {
	const key = getMasterKeySet().keys.get(id);

	if (!key) {
		throw new Error(
			`The secrets master key "${id}" is not configured. Restore it before reading old values.`,
		);
	}

	return key;
}

/**
 * A safe summary for health checks and the key check script.
 *
 * Never includes key material, only how many keys exist and which one is active.
 */
export function describeMasterKeys(): {
	ready: boolean;
	activeKeyId: string | null;
	keyCount: number;
	source: "env" | "development" | "unconfigured";
} {
	try {
		const set = getMasterKeySet();

		return {
			ready: true,
			activeKeyId: set.activeId,
			keyCount: set.keys.size,
			source: set.source,
		};
	} catch {
		return {
			ready: false,
			activeKeyId: null,
			keyCount: 0,
			source: "unconfigured",
		};
	}
}

/** Drop the process cache. Tests only. */
export function resetMasterKeyCacheForTests(): void {
	cached = null;
}
