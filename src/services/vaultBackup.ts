import type { StoredVault } from "./vaultStorage.ts";
import { isStoredVault } from "./vaultValidation.ts";

// File format 1 uses the existing version 1 wrapped key and encrypted vault.
const BACKUP_HEADER = "LinkVault/1\n";

export function createVaultBackup(snapshot: StoredVault): Blob {
	if (!isStoredVault(snapshot)) throw new Error("Invalid vault snapshot.");

	const { wrappedVaultKey, encryptedVault } = snapshot;
	// Return a Blob with these parts in order (no separators).
	// BACKUP_HEADER, salt, wrapped key, IV, ciphertext
	// Use "application/octet-stream" for its type.
	throw new Error("Implement createVaultBackup in src/services/vaultBackup.ts");
}
