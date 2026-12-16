import { createVault, type Vault } from "../types/vault.ts";
import { createWrappedVaultKey, unlockVaultKey } from "./keyWrapping.ts";
import { decryptVault, encryptVault } from "./vaultCrypto.ts";
import { loadVault, saveVault, type StoredVault } from "./vaultStorage.ts";
import { isVault } from "./vaultValidation.ts";

export const MIN_PASSPHRASE_LENGTH = 12;

// Only the encrypted snapshot goes to IndexedDB. The rest lives in the open tab.
export type VaultSession = {
	vault: Vault;
	vaultKey: CryptoKey;
	snapshot: StoredVault;
};

export async function createLocalVault(passphrase: string): Promise<VaultSession> {
	if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
		throw new Error("Choose a longer passphrase.");
	}
	const vault = createVault();
	const wrappedVaultKey = await createWrappedVaultKey(passphrase);
	const vaultKey = await unlockVaultKey(passphrase, wrappedVaultKey);
	const encryptedVault = await encryptVault(vault, vaultKey);
	const snapshot = { wrappedVaultKey, encryptedVault };

	// Creation must fail if another tab already saved a vault.
	await saveVault(snapshot, null);
	return { vault, vaultKey, snapshot };
}

export async function unlockLocalVault(passphrase: string): Promise<VaultSession> {
	const snapshot = await loadVault();
	if (!snapshot) throw new Error("No local vault found.");
	const vaultKey = await unlockVaultKey(passphrase, snapshot.wrappedVaultKey);
	const vault = await decryptVault(snapshot.encryptedVault, vaultKey);
	if (!isVault(vault)) throw new Error("Invalid vault contents.");
	return { vault, vaultKey, snapshot };
}

export async function saveChanges(session: VaultSession, nextVault: Vault): Promise<VaultSession> {
	if (!isVault(nextVault)) throw new Error("Invalid vault contents.");
	const encryptedVault = await encryptVault(nextVault, session.vaultKey);
	const snapshot = { wrappedVaultKey: session.snapshot.wrappedVaultKey, encryptedVault };
	await saveVault(snapshot, session.snapshot);
	return { vault: nextVault, vaultKey: session.vaultKey, snapshot };
}
