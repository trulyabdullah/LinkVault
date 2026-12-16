import type { Vault } from "../types/vault.ts";

export type EncryptedVault = {
	iv: Uint8Array<ArrayBuffer>;
	ciphertext: ArrayBuffer;
};

export async function encryptVault(
	vault: Vault,
	vaultKey: CryptoKey,
): Promise<EncryptedVault> {
	const vaultJson = JSON.stringify(vault);
	const plaintextBytes = new TextEncoder().encode(vaultJson);

	// Generate a fresh initialization vector (IV) for every encryption.
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ciphertext = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv },
		vaultKey,
		plaintextBytes,
	);

	return { iv, ciphertext };
}

export async function decryptVault(
	encryptedVault: EncryptedVault,
	vaultKey: CryptoKey,
): Promise<unknown> {
	const decryptedBytes = await crypto.subtle.decrypt(
		{ name: "AES-GCM", iv: encryptedVault.iv },
		vaultKey,
		encryptedVault.ciphertext,
	);
	const vaultJson = new TextDecoder().decode(decryptedBytes);

	// Validate the parsed data before using it as a Vault.
	return JSON.parse(vaultJson);
}
