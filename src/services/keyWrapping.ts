import { createVaultSalt, deriveWrappingKey } from "./keyDerivation.ts";

// Version 1 uses the current Argon2id settings and AES-KW.
// This is the only part of key setup we will save.
export type WrappedVaultKey = {
	version: 1;
	salt: Uint8Array<ArrayBuffer>;
	wrappedKey: ArrayBuffer;
};

export async function createWrappedVaultKey(
	passphrase: string,
): Promise<WrappedVaultKey> {
	const salt = createVaultSalt();
	const wrappingKey = await deriveWrappingKey(passphrase, salt);

	// Web Crypto needs the vault key to be extractable for wrapping.
	const vaultKey = await crypto.subtle.generateKey(
		{ name: "AES-GCM", length: 256 },
		true,
		["encrypt", "decrypt"],
	);
	const wrappedKey = await crypto.subtle.wrapKey(
		"raw",
		vaultKey,
		wrappingKey,
		"AES-KW",
	);

	return { version: 1, salt, wrappedKey };
}

export async function unlockVaultKey(
	passphrase: string,
	stored: WrappedVaultKey,
): Promise<CryptoKey> {
	if (stored.version !== 1) {
		throw new Error("Unsupported vault key version");
	}

	const wrappingKey = await deriveWrappingKey(passphrase, stored.salt);

	// The unlocked vault key can encrypt and decrypt data without being exportable.
	return crypto.subtle.unwrapKey(
		"raw",
		stored.wrappedKey,
		wrappingKey,
		"AES-KW",
		"AES-GCM",
		false,
		["encrypt", "decrypt"],
	);
}
