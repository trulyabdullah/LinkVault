import type { StoredVault } from "./vaultStorage.ts";
import { isStoredVault } from "./vaultValidation.ts";

// File format 1 uses the existing version 1 wrapped key and encrypted vault.
const BACKUP_HEADER = "LinkVault/1\n";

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
