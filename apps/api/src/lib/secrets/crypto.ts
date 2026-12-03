/**
 * Authenticated encryption primitives for project environment secrets.
 *
 * Why this module: a secret value must be unreadable from a database dump, and
 * a row moved to another environment or renamed by someone with write access
 * must fail to decrypt. AES-256-GCM gives confidentiality and integrity in one
 * pass, and the additional authenticated data (AAD) binds every ciphertext to
 * the exact row it belongs to.
 *
 * The key hierarchy is deliberate. A master key (KEK) never touches Postgres.
 * One random data key (DEK) per project is stored wrapped by the KEK. Values
 * are encrypted with the project DEK, so rotating the master key only rewraps
 * a handful of DEKs instead of every value.
 *
 * Nothing here logs, hashes or caches plaintext. Callers keep decrypted buffers
 * as short lived as possible.
 *
 * Used by: services/environment/ (keyring, variables, import, export).
 * Tested by: src/lib/secrets/crypto.test.ts.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** Version stamped on every value and wrapped key for future algorithm changes. */
export const SECRET_CRYPTO_VERSION = 1;

/** AES-256 needs a 32 byte key. */
const KEY_BYTES = 32;

/** 96 bits is the GCM standard nonce length. */
const IV_BYTES = 12;

/** A sealed payload as it is stored in Postgres, base64 encoded. */
export type SealedPayload = {
	ciphertext: string;
	iv: string;
	tag: string;
};

/**
 * A decryption failure that is safe to surface.
 *
 * Why a class: the service can distinguish "the configured key does not match
 * this row" from a programming mistake, and the route returns a generic 500
 * without echoing any ciphertext or key material.
 */
export class SecretDecryptError extends Error {
	constructor() {
		super("The stored secret could not be decrypted.");
		this.name = "SecretDecryptError";
	}
}

/** Generate a fresh 32 byte key for a project or a wrap operation. */
export function generateDataKey(): Buffer {
	return randomBytes(KEY_BYTES);
}

/** Reject a key with the wrong length before it reaches the cipher. */
function assertKey(key: Buffer, label: string): void {
	if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
		throw new Error(`${label} must be ${KEY_BYTES} bytes.`);
	}
}

/**
 * Seal bytes with AES-256-GCM.
 *
 * A fresh IV per call is mandatory. Reusing one with the same key would leak
 * the XOR of two plaintexts and destroy GCM's integrity guarantee.
 */
function seal(key: Buffer, plaintext: Buffer, aad: Buffer): SealedPayload {
	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	cipher.setAAD(aad);

	const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

	return {
		ciphertext: ciphertext.toString("base64"),
		iv: iv.toString("base64"),
		tag: cipher.getAuthTag().toString("base64"),
	};
}

/**
 * Open a sealed payload.
 *
 * Any tampering, a truncated tag, a wrong key or a mismatched AAD throws the
 * same generic error, which is exactly what the caller should report.
 */
function open(key: Buffer, payload: SealedPayload, aad: Buffer): Buffer {
	try {
		const decipher = createDecipheriv(
			"aes-256-gcm",
			key,
			Buffer.from(payload.iv, "base64"),
		);
		decipher.setAAD(aad);
		decipher.setAuthTag(Buffer.from(payload.tag, "base64"));

		return Buffer.concat([
			decipher.update(Buffer.from(payload.ciphertext, "base64")),
			decipher.final(),
		]);
	} catch {
		throw new SecretDecryptError();
	}
}

/**
 * AAD for one environment variable.
 *
 * The separator is a NUL byte, which cannot appear in any of the parts, so two
 * different tuples can never produce the same string. The key name is included
 * so a rename re-encrypts the value and a database attacker cannot swap two
 * values between names.
 */
export function valueAad(input: {
	organizationId: string;
	projectId: string;
	environmentId: string;
	variableId: string;
	key: string;
	keyVersion: number;
}): Buffer {
	return Buffer.from(
		[
			"handoff",
			"value",
			String(SECRET_CRYPTO_VERSION),
			input.organizationId,
			input.projectId,
			input.environmentId,
			input.variableId,
			input.key,
			String(input.keyVersion),
		].join("\u0000"),
		"utf8",
	);
}

/** AAD for a stored revision snapshot. */
export function revisionAad(input: {
	organizationId: string;
	projectId: string;
	environmentId: string;
	variableId: string;
	revisionId: string;
	key: string;
	keyVersion: number;
}): Buffer {
	return Buffer.from(
		[
			"handoff",
			"revision",
			String(SECRET_CRYPTO_VERSION),
			input.organizationId,
			input.projectId,
			input.environmentId,
			input.variableId,
			input.revisionId,
			input.key,
			String(input.keyVersion),
		].join("\u0000"),
		"utf8",
	);
}

/** AAD for a project data key wrapped by the master key. */
export function keyWrapAad(projectId: string, version: number): Buffer {
	return Buffer.from(
		[
			"handoff",
			"data-key",
			String(SECRET_CRYPTO_VERSION),
			projectId,
			String(version),
		].join("\u0000"),
		"utf8",
	);
}

/** Encrypt a plaintext secret for one variable row. */
export function encryptValue(
	dataKey: Buffer,
	plaintext: string,
	aad: Buffer,
): SealedPayload {
	assertKey(dataKey, "Data key");

	return seal(dataKey, Buffer.from(plaintext, "utf8"), aad);
}

/** Decrypt one variable row. */
export function decryptValue(
	dataKey: Buffer,
	payload: SealedPayload,
	aad: Buffer,
): string {
	assertKey(dataKey, "Data key");

	return open(dataKey, payload, aad).toString("utf8");
}

/** Wrap a project data key with the master key. */
export function wrapDataKey(
	masterKey: Buffer,
	dataKey: Buffer,
	aad: Buffer,
): SealedPayload {
	assertKey(masterKey, "Master key");
	assertKey(dataKey, "Data key");

	return seal(masterKey, dataKey, aad);
}

/** Unwrap a project data key. */
export function unwrapDataKey(
	masterKey: Buffer,
	payload: SealedPayload,
	aad: Buffer,
): Buffer {
	assertKey(masterKey, "Master key");

	const key = open(masterKey, payload, aad);

	if (key.length !== KEY_BYTES) {
		throw new SecretDecryptError();
	}

	return key;
}
