/**
 * Crypto primitive tests.
 *
 * Why: a regression here is silent until a real secret fails to decrypt, so the
 * tests pin the security properties rather than only the happy path: a wrong
 * AAD, a tampered tag, or a swapped row must all fail closed.
 *
 * Used by: src/lib/secrets/crypto.ts.
 */

import { describe, expect, test } from "bun:test";

import {
	decryptValue,
	encryptValue,
	generateDataKey,
	keyWrapAad,
	SecretDecryptError,
	unwrapDataKey,
	valueAad,
	wrapDataKey,
} from "./crypto";

const baseAad = {
	organizationId: "org-1",
	projectId: "project-1",
	environmentId: "env-1",
	variableId: "variable-1",
	key: "DATABASE_URL",
	keyVersion: 1,
};

describe("value encryption", () => {
	test("round trips text of every shape", () => {
		const key = generateDataKey();
		const aad = valueAad(baseAad);

		const values = [
			"postgres://user:pass@host:5432/db",
			"",
			"line one\nline two\ttabbed",
			"emoji 🔐 and unicode ✅",
			"-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----",
		];

		for (const value of values) {
			const sealed = encryptValue(key, value, aad);

			expect(decryptValue(key, sealed, aad)).toBe(value);
		}
	});

	test("uses a fresh IV per call", () => {
		const key = generateDataKey();
		const aad = valueAad(baseAad);

		const first = encryptValue(key, "same", aad);
		const second = encryptValue(key, "same", aad);

		expect(first.iv).not.toBe(second.iv);
		expect(first.ciphertext).not.toBe(second.ciphertext);
	});

	test("fails when the key name in the AAD changes", () => {
		const key = generateDataKey();
		const sealed = encryptValue(key, "secret", valueAad(baseAad));

		expect(() =>
			decryptValue(key, sealed, valueAad({ ...baseAad, key: "OTHER_KEY" })),
		).toThrow(SecretDecryptError);
	});

	test("fails when the ciphertext is moved to another row", () => {
		const key = generateDataKey();
		const sealed = encryptValue(key, "secret", valueAad(baseAad));

		expect(() =>
			decryptValue(
				key,
				sealed,
				valueAad({ ...baseAad, environmentId: "env-2" }),
			),
		).toThrow(SecretDecryptError);
	});

	test("fails on a tampered tag or ciphertext", () => {
		const key = generateDataKey();
		const sealed = encryptValue(key, "secret", valueAad(baseAad));

		expect(() =>
			decryptValue(
				key,
				{ ...sealed, tag: Buffer.alloc(16).toString("base64") },
				valueAad(baseAad),
			),
		).toThrow(SecretDecryptError);

		expect(() =>
			decryptValue(
				key,
				{ ...sealed, ciphertext: Buffer.from("nope").toString("base64") },
				valueAad(baseAad),
			),
		).toThrow(SecretDecryptError);
	});
});

describe("data key wrapping", () => {
	test("round trips a data key", () => {
		const master = generateDataKey();
		const dataKey = generateDataKey();
		const aad = keyWrapAad("project-1", 1);

		const wrapped = wrapDataKey(master, dataKey, aad);

		expect(unwrapDataKey(master, wrapped, aad)).toEqual(dataKey);
	});

	test("fails with the wrong master key", () => {
		const aad = keyWrapAad("project-1", 1);
		const wrapped = wrapDataKey(generateDataKey(), generateDataKey(), aad);

		expect(() => unwrapDataKey(generateDataKey(), wrapped, aad)).toThrow(
			SecretDecryptError,
		);
	});

	test("fails when the version in the AAD changes", () => {
		const master = generateDataKey();
		const wrapped = wrapDataKey(
			master,
			generateDataKey(),
			keyWrapAad("project-1", 1),
		);

		expect(() =>
			unwrapDataKey(master, wrapped, keyWrapAad("project-1", 2)),
		).toThrow(SecretDecryptError);
	});
});
