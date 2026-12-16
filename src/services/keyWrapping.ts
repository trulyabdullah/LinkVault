import { createVaultSalt, deriveWrappingKey } from "./keyDerivation.ts";

// Version 1 uses the current Argon2id settings and AES-KW.
export type WrappedVaultKey = {
	version: 1;
	salt: Uint8Array<ArrayBuffer>;
	wrappedKey: ArrayBuffer;
};

async function wrapWithPassphrase(vaultKey: CryptoKey, passphrase: string): Promise<WrappedVaultKey> {
	const salt = createVaultSalt();
	const wrappingKey = await deriveWrappingKey(passphrase, salt);
	const wrappedKey = await crypto.subtle.wrapKey("raw", vaultKey, wrappingKey, "AES-KW");
	return { version: 1, salt, wrappedKey };
}

function generateVaultKey() {
	return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

function unwrap(wrappedKey: ArrayBuffer, wrappingKey: CryptoKey, extractable = false) {
	return crypto.subtle.unwrapKey(
		"raw", wrappedKey, wrappingKey, "AES-KW", "AES-GCM", extractable, ["encrypt", "decrypt"],
	);
}

export async function createWrappedVaultKey(passphrase: string): Promise<WrappedVaultKey> {
	return wrapWithPassphrase(await generateVaultKey(), passphrase);
}

export async function unlockVaultKey(passphrase: string, stored: WrappedVaultKey): Promise<CryptoKey> {
	if (stored.version !== 1) throw new Error("Unsupported vault key version");
	return unwrap(stored.wrappedKey, await deriveWrappingKey(passphrase, stored.salt));
}

export async function rewrapVaultKey(stored: WrappedVaultKey, current: string, next: string) {
	if (stored.version !== 1) throw new Error("Unsupported vault key version");
	const oldWrappingKey = await deriveWrappingKey(current, stored.salt);
	// Only this temporary key can be wrapped again. It never enters the session.
	const temporaryKey = await unwrap(stored.wrappedKey, oldWrappingKey, true);
	return wrapWithPassphrase(temporaryKey, next);
}

export async function createRecoveryKeys(passphrase: string) {
	const vaultKey = await generateVaultKey();
	const wrappedVaultKey = await wrapWithPassphrase(vaultKey, passphrase);
	const bytes = crypto.getRandomValues(new Uint8Array(32));
	try {
		const key = await crypto.subtle.importKey("raw", bytes, "AES-KW", false, ["wrapKey"]);
		const recoveryWrap = await crypto.subtle.wrapKey("raw", vaultKey, key, "AES-KW");
		const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
		const recoveryKey = hex.toUpperCase().match(/.{8}/g)!.join("-");
		return { wrappedVaultKey, recoveryWrap, recoveryKey };
	} finally {
		bytes.fill(0);
	}
}

export async function unlockWithRecoveryKey(input: string, recoveryWrap: ArrayBuffer) {
	const hex = input.replace(/[\s-]/g, "");
	if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("Invalid recovery key");
	const bytes = Uint8Array.from(hex.match(/../g)!, pair => Number.parseInt(pair, 16));
	try {
		const key = await crypto.subtle.importKey("raw", bytes, "AES-KW", false, ["unwrapKey"]);
		return await unwrap(recoveryWrap, key);
	} finally {
		bytes.fill(0);
	}
}
