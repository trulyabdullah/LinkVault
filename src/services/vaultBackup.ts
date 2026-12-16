import type { StoredVault } from "./vaultStorage.ts";
import { isStoredVault } from "./vaultValidation.ts";

// File format 1 uses the existing version 1 wrapped key and encrypted vault.
const BACKUP_HEADER = "LinkVault/1\n";
const SALT_BYTES = 16;
const WRAPPED_KEY_BYTES = 40;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function createVaultBackup(snapshot: StoredVault): Blob {
	if (!isStoredVault(snapshot)) throw new Error("Invalid vault snapshot.");

	const { wrappedVaultKey, encryptedVault } = snapshot;
	// The reader uses fixed lengths for the salt, wrapped key and IV.
	// Everything after those fields is ciphertext.
	return new Blob(
		[
			BACKUP_HEADER,
			wrappedVaultKey.salt,
			wrappedVaultKey.wrappedKey,
			encryptedVault.iv,
			encryptedVault.ciphertext,
		],
		{ type: "application/octet-stream" },
	);
}

export class BackupFormatError extends Error {
	constructor() {
		super("This file is incomplete or uses an unsupported LinkVault format. Choose another backup.");
	}
}

// Check the small, fixed-size prefix before reading the encrypted payload.
export async function readVaultBackup(file: Blob): Promise<StoredVault> {
	const header = new TextEncoder().encode(BACKUP_HEADER);
	const saltStart = header.byteLength;
	const keyStart = saltStart + SALT_BYTES;
	const ivStart = keyStart + WRAPPED_KEY_BYTES;
	const dataStart = ivStart + IV_BYTES;
	if (file.size < dataStart + TAG_BYTES) throw new BackupFormatError();

	const prefix = await file.slice(0, dataStart).arrayBuffer();
	const bytes = new Uint8Array(prefix);
	if (!header.every((byte, index) => bytes[index] === byte)) throw new BackupFormatError();

	const snapshot: StoredVault = {
		wrappedVaultKey: {
			version: 1,
			salt: bytes.slice(saltStart, keyStart),
			wrappedKey: prefix.slice(keyStart, ivStart),
		},
		encryptedVault: {
			iv: bytes.slice(ivStart, dataStart),
			ciphertext: await file.slice(dataStart).arrayBuffer(),
		},
	};
	if (!isStoredVault(snapshot)) throw new BackupFormatError();
	return snapshot;
}
