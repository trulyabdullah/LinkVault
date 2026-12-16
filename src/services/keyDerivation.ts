import { argon2id } from "hash-wasm";

// Call once when setting up a passphrase. Keep this salt with the wrapped key.
export function createVaultSalt(): Uint8Array<ArrayBuffer> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	return salt;
}

// Both setup and unlock use the same passphrase, salt and Argon2id settings.
export async function deriveWrappingKey(
	passphrase: string,
	salt: Uint8Array,
): Promise<CryptoKey> {
	const wrappingKeyBytes = await argon2id({
		password: passphrase,
		salt,
		iterations: 3,
		memorySize: 65536,
		parallelism: 4,
		hashLength: 32,
		outputType: "binary",
	});

	const wrappingKey = await crypto.subtle.importKey(
		"raw",
		wrappingKeyBytes.slice(),
		"AES-KW",
		false,
		["wrapKey", "unwrapKey"],
	);
	return wrappingKey;
}
