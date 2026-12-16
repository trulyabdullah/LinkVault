import type { Vault } from "../types/vault.ts";

export type EncryptedVault = {
	iv: Uint8Array<ArrayBuffer>;
	ciphertext: ArrayBuffer;
};

function vaultParams(iv: Uint8Array<ArrayBuffer>, recoveryWrap?: ArrayBuffer): AesGcmParams {
	// Previously saved vaults have no additional authenticated data.
	if (!recoveryWrap) return { name: "AES-GCM", iv };
	const label = new TextEncoder().encode("LinkVault/2/recovery");
	const additionalData = new Uint8Array(label.length + recoveryWrap.byteLength);
	additionalData.set(label);
	additionalData.set(new Uint8Array(recoveryWrap), label.length);
	return { name: "AES-GCM", iv, additionalData };
}

export async function encryptVault(
	vault: Vault,
	vaultKey: CryptoKey,
	recoveryWrap?: ArrayBuffer,
): Promise<EncryptedVault> {
	const vaultJson = JSON.stringify(vault);
	const plaintextBytes = new TextEncoder().encode(vaultJson);

	// Generate a fresh initialization vector (IV) for every encryption.
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ciphertext = await crypto.subtle.encrypt(
		vaultParams(iv, recoveryWrap),
		vaultKey,
		plaintextBytes,
	);

	return { iv, ciphertext };
}

export async function decryptVault(
	encryptedVault: EncryptedVault,
	vaultKey: CryptoKey,
	recoveryWrap?: ArrayBuffer,
): Promise<unknown> {
	const decryptedBytes = await crypto.subtle.decrypt(
		vaultParams(encryptedVault.iv, recoveryWrap),
		vaultKey,
		encryptedVault.ciphertext,
	);
	const vaultJson = new TextDecoder().decode(decryptedBytes);

	// Validate the parsed data before using it as a Vault.
	return JSON.parse(vaultJson);
}
