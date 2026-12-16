import type { WrappedVaultKey } from "./keyWrapping.ts";
import type { EncryptedVault } from "./vaultCrypto.ts";
import { isStoredVault } from "./vaultValidation.ts";

export type StoredVault = {
	wrappedVaultKey: WrappedVaultKey;
	encryptedVault: EncryptedVault;
	recoveryWrap?: ArrayBuffer;
};

const DATABASE_NAME = "LinkVault";
const DATABASE_VERSION = 1;
const STORE_NAME = "vaults";
const VAULT_ID = "currentVault";

export class VaultConflictError extends Error {
	constructor() {
		super("The saved vault changed. Reload to open the latest copy.");
	}
}

function sameBytes(left: Uint8Array, right: Uint8Array) {
	return left.length === right.length && left.every((byte, index) => byte === right[index]);
}

function matchesSnapshot(current: unknown, expected: StoredVault | null) {
	if (expected === null) return current === undefined;
	if (!isStoredVault(current)) return false;
	if (current.recoveryWrap || expected.recoveryWrap) {
		if (!current.recoveryWrap || !expected.recoveryWrap ||
			!sameBytes(new Uint8Array(current.recoveryWrap), new Uint8Array(expected.recoveryWrap))) return false;
	}
	const { encryptedVault, wrappedVaultKey } = current;
	return sameBytes(encryptedVault.iv, expected.encryptedVault.iv)
		&& sameBytes(wrappedVaultKey.salt, expected.wrappedVaultKey.salt)
		&& sameBytes(new Uint8Array(wrappedVaultKey.wrappedKey), new Uint8Array(expected.wrappedVaultKey.wrappedKey))
		&& sameBytes(new Uint8Array(encryptedVault.ciphertext), new Uint8Array(expected.encryptedVault.ciphertext));
}

export function openDatabase(): Promise<IDBDatabase> {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const openRequest = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

		openRequest.onupgradeneeded = () => {
			openRequest.result.createObjectStore(STORE_NAME);
		};

		openRequest.onsuccess = () => {
			resolve(openRequest.result);
		};

		openRequest.onerror = () => {
			reject(openRequest.error);
		};
	});
}

export async function loadVault(): Promise<StoredVault | undefined> {
	const database = await openDatabase();

	try {
		return await new Promise<StoredVault | undefined>((resolve, reject) => {
			const readTransaction = database.transaction(
				STORE_NAME,
				"readonly",
			);
			const vaultStore = readTransaction.objectStore(STORE_NAME);
			const readRequest = vaultStore.get(VAULT_ID);

			readTransaction.oncomplete = () => {
				const record: unknown = readRequest.result;
				if (record === undefined || isStoredVault(record)) resolve(record);
				else reject(new Error("This browser has a damaged or unsupported vault."));
			};
			readTransaction.onabort = () => {
				reject(
					readTransaction.error ??
						new Error("Vault read was aborted"),
				);
			};
		});
	} finally {
		database.close();
	}
}

// Pass null on creation or the previously loaded record when editing a live vault.
export async function saveVault(storedVault: StoredVault, expected?: StoredVault | null): Promise<void> {
	const database = await openDatabase();

	try {
		await new Promise<void>((resolve, reject) => {
			const writeTransaction = database.transaction(
				STORE_NAME,
				"readwrite",
			);
			const vaultStore = writeTransaction.objectStore(STORE_NAME);
			if (expected === undefined) {
				vaultStore.put(storedVault, VAULT_ID);
			} else {
				// Checking and writing in one transaction prevents two tabs racing.
				const lookup = vaultStore.get(VAULT_ID);
				lookup.onsuccess = () => {
					if (!matchesSnapshot(lookup.result, expected)) {
						reject(new VaultConflictError());
						writeTransaction.abort();
						return;
					}
					vaultStore.put(storedVault, VAULT_ID);
				};
			}

			// A successful put can still be rolled back before the transaction commits.
			writeTransaction.oncomplete = () => resolve();
			writeTransaction.onabort = () => {
				reject(
					writeTransaction.error ??
						new Error("Vault write was aborted"),
				);
			};
		});
	} finally {
		database.close();
	}
}

export async function deleteVault(): Promise<void> {
	const database = await openDatabase();

	try {
		await new Promise<void>((resolve, reject) => {
			const writeTransaction = database.transaction(
				STORE_NAME,
				"readwrite",
			);
			const vaultStore = writeTransaction.objectStore(STORE_NAME);
			vaultStore.delete(VAULT_ID);
			writeTransaction.oncomplete = () => resolve();
			writeTransaction.onabort = () => {
				reject(
					writeTransaction.error ??
						new Error("Vault delete was aborted"),
				);
			};
		});
	} finally {
		database.close();
	}
}
