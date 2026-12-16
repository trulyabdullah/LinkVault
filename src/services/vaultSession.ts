import { createVault, type Vault } from "../types/vault.ts";
import {
	createRecoveryKeys, createWrappedVaultKey, rewrapVaultKey, unlockVaultKey, unlockWithRecoveryKey,
} from "./keyWrapping.ts";
import { readVaultBackup } from "./vaultBackup.ts";
import { decryptVault, encryptVault } from "./vaultCrypto.ts";
import { loadVault, saveVault, type StoredVault } from "./vaultStorage.ts";
import { isVault } from "./vaultValidation.ts";

export const MIN_PASSPHRASE_LENGTH = 12;

function checkPassphrase(passphrase: string) {
	if (passphrase.trim().length < MIN_PASSPHRASE_LENGTH) throw new Error("Choose a longer passphrase.");
}

// Only the encrypted snapshot goes to IndexedDB. The rest lives in the open tab.
export type VaultSession = {
	vault: Vault;
	vaultKey: CryptoKey;
	snapshot: StoredVault;
};

async function protectWithPassphrase(vault: Vault, passphrase: string): Promise<VaultSession> {
	checkPassphrase(passphrase);
	const wrappedVaultKey = await createWrappedVaultKey(passphrase);
	const vaultKey = await unlockVaultKey(passphrase, wrappedVaultKey);
	const encryptedVault = await encryptVault(vault, vaultKey);
	return { vault, vaultKey, snapshot: { wrappedVaultKey, encryptedVault } };
}

async function commitSession(session: VaultSession, expected: StoredVault | null) {
	await saveVault(session.snapshot, expected);
	return session;
}

export async function createLocalVault(passphrase: string): Promise<VaultSession> {
	return commitSession(await protectWithPassphrase(createVault(), passphrase), null);
}

export async function unlockLocalVault(passphrase: string): Promise<VaultSession> {
	const snapshot = await loadVault();
	if (!snapshot) throw new Error("No local vault found.");
	return unlockSnapshot(snapshot, passphrase);
}

async function unlockSnapshot(snapshot: StoredVault, passphrase: string): Promise<VaultSession> {
	const vaultKey = await unlockVaultKey(passphrase, snapshot.wrappedVaultKey);
	return openWithKey(snapshot, vaultKey);
}

async function openWithKey(snapshot: StoredVault, vaultKey: CryptoKey): Promise<VaultSession> {
	const vault = await decryptVault(snapshot.encryptedVault, vaultKey, snapshot.recoveryWrap);
	if (!isVault(vault)) throw new Error("Invalid vault contents.");
	return { vault, vaultKey, snapshot };
}

export async function changeMasterPassphrase(snapshot: StoredVault, currentPassphrase: string, newPassphrase: string) {
	checkPassphrase(newPassphrase);
	if (currentPassphrase === newPassphrase) throw new Error("Choose a different passphrase.");
	const wrappedVaultKey = await rewrapVaultKey(snapshot.wrappedVaultKey, currentPassphrase, newPassphrase);
	// Verify the new wrapper against the existing ciphertext before committing it.
	const verified = await unlockSnapshot({ ...snapshot, wrappedVaultKey }, newPassphrase);
	return commitSession(verified, snapshot);
}

// Changing recovery access rotates the data key as well as both wrappers.
async function protectWithRecovery(vault: Vault, passphrase: string) {
	checkPassphrase(passphrase);
	const { wrappedVaultKey, recoveryWrap, recoveryKey } = await createRecoveryKeys(passphrase);
	const vaultKey = await unlockVaultKey(passphrase, wrappedVaultKey);
	const encryptedVault = await encryptVault(vault, vaultKey, recoveryWrap);
	const snapshot = { wrappedVaultKey, encryptedVault, recoveryWrap };
	await openWithKey(snapshot, await unlockWithRecoveryKey(recoveryKey, recoveryWrap));
	return { session: { vault, vaultKey, snapshot }, recoveryKey };
}

function pendingRecovery(protectedVault: Awaited<ReturnType<typeof protectWithRecovery>>, expected: StoredVault | null) {
	return {
		recoveryKey: protectedVault.recoveryKey,
		activate: () => commitSession(protectedVault.session, expected),
	};
}

export type PendingRecovery = ReturnType<typeof pendingRecovery>;

export async function prepareRecoveryKey(current: StoredVault | null, passphrase: string) {
	const vault = current ? (await unlockSnapshot(current, passphrase)).vault : createVault();
	return pendingRecovery(await protectWithRecovery(vault, passphrase), current);
}

export async function removeRecoveryKey(current: StoredVault, passphrase: string) {
	if (!current.recoveryWrap) throw new Error("Recovery is not enabled.");
	const { vault } = await unlockSnapshot(current, passphrase);
	return commitSession(await protectWithPassphrase(vault, passphrase), current);
}

export class NoRecoveryKeyError extends Error {
	constructor() {
		super("This vault has no recovery key. Use the original passphrase.");
	}
}

async function recoverSnapshot(snapshot: StoredVault, recoveryKey: string, newPassphrase: string) {
	if (!snapshot.recoveryWrap) throw new NoRecoveryKeyError();
	checkPassphrase(newPassphrase);
	const key = await unlockWithRecoveryKey(recoveryKey, snapshot.recoveryWrap);
	const { vault } = await openWithKey(snapshot, key);
	return protectWithRecovery(vault, newPassphrase);
}

export async function preparePassphraseReset(recoveryKey: string, newPassphrase: string) {
	const snapshot = await loadVault();
	if (!snapshot) throw new NoRecoveryKeyError();
	const replacement = await recoverSnapshot(snapshot, recoveryKey, newPassphrase);
	return pendingRecovery(replacement, snapshot);
}

// Verification never writes. Keep the verified snapshot private until confirmation.
export async function prepareVaultRestore(
	file: Blob, passphrase: string, expected: StoredVault | null, recoveryKey?: string,
) {
	const snapshot = await readVaultBackup(file);
	const replacement = recoveryKey === undefined ? null : await recoverSnapshot(snapshot, recoveryKey, passphrase);
	const session = replacement?.session ?? await unlockSnapshot(snapshot, passphrase);
	const { bookmarks, folders, tags } = session.vault;
	return {
		bookmarkCount: bookmarks.length,
		folderCount: folders.length,
		tagCount: tags.length,
		recoveryKey: replacement?.recoveryKey,
		hasRecovery: !!session.snapshot.recoveryWrap,
		restore: () => commitSession(session, expected),
	};
}

export async function saveChanges(session: VaultSession, nextVault: Vault): Promise<VaultSession> {
	if (!isVault(nextVault)) throw new Error("Invalid vault contents.");
	const encryptedVault = await encryptVault(nextVault, session.vaultKey, session.snapshot.recoveryWrap);
	const snapshot = { ...session.snapshot, encryptedVault };
	return commitSession({ vault: nextVault, vaultKey: session.vaultKey, snapshot }, session.snapshot);
}
