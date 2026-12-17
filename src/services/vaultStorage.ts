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

export function sameCredentials(current: StoredVault, expected: StoredVault) {
	if (current.recoveryWrap || expected.recoveryWrap) {
		if (!current.recoveryWrap || !expected.recoveryWrap ||
			!sameBytes(new Uint8Array(current.recoveryWrap), new Uint8Array(expected.recoveryWrap))) return false;
	}
	const { wrappedVaultKey } = current;
	return sameBytes(wrappedVaultKey.salt, expected.wrappedVaultKey.salt)
		&& sameBytes(new Uint8Array(wrappedVaultKey.wrappedKey), new Uint8Array(expected.wrappedVaultKey.wrappedKey));
}

export function matchesSnapshot(current: unknown, expected: StoredVault | null) {
	if (expected === null) return current === undefined;
	if (!isStoredVault(current) || !sameCredentials(current, expected)) return false;
	const { encryptedVault } = current;
	return sameBytes(encryptedVault.iv, expected.encryptedVault.iv)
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

async function readRecord(key: string): Promise<unknown> {
	const database = await openDatabase();

	try {
		return await new Promise<unknown>((resolve, reject) => {
			const readTransaction = database.transaction(
				STORE_NAME,
				"readonly",
			);
			const vaultStore = readTransaction.objectStore(STORE_NAME);
			const readRequest = vaultStore.get(key);

			readTransaction.oncomplete = () => resolve(readRequest.result);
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

async function writeRecord(key: string, record: unknown, matches?: (previous: unknown) => boolean) {
	const database = await openDatabase();

	try {
		await new Promise<void>((resolve, reject) => {
			const writeTransaction = database.transaction(
				STORE_NAME,
				"readwrite",
			);
			const vaultStore = writeTransaction.objectStore(STORE_NAME);
			if (!matches) {
				vaultStore.put(record, key);
			} else {
				// Checking and writing in one transaction prevents two tabs racing.
				const lookup = vaultStore.get(key);
				lookup.onsuccess = () => {
					if (!matches(lookup.result)) {
						reject(new VaultConflictError());
						writeTransaction.abort();
						return;
					}
					vaultStore.put(record, key);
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

export async function loadVault(): Promise<StoredVault | undefined> {
	const record = await readRecord(VAULT_ID);
	if (record === undefined || isStoredVault(record)) return record;
	throw new Error("This browser has a damaged or unsupported vault.");
}

// Pass null on creation or the previously loaded record when editing a live vault.
export function saveVault(snapshot: StoredVault, expected?: StoredVault | null) {
	return writeRecord(VAULT_ID, snapshot, expected === undefined ? undefined : current => matchesSnapshot(current, expected));
}

export type VaultStore = {
	load: () => Promise<StoredVault | undefined>;
	save: (snapshot: StoredVault, expected: StoredVault | null, edit?: boolean) => Promise<void>;
	verified?: (snapshot: StoredVault) => Promise<void>;
};

export const localStore: VaultStore = { load: loadVault, save: saveVault };

// Cloud copies use different records per account. The original local vault
// is never the destination of a download or an account switch.
export type CachedVault = {
	snapshot: StoredVault;
	revision: number;
	updatedAt: string;
	pending: boolean;
};

function isCachedVault(value: unknown): value is CachedVault {
	if (!value || typeof value !== "object") return false;
	const data = value as Partial<CachedVault>;
	return isStoredVault(data.snapshot) && typeof data.pending === "boolean"
		&& typeof data.revision === "number" && Number.isSafeInteger(data.revision) && data.revision > 0
		&& typeof data.updatedAt === "string" && Number.isFinite(Date.parse(data.updatedAt));
}

export async function loadCachedVault(ownerId: string): Promise<CachedVault | null> {
	const record = await readRecord("cloud:" + ownerId);
	if (record === undefined) return null;
	if (!isCachedVault(record)) throw new Error("Invalid cloud cache.");
	return record;
}

export function saveCachedVault(ownerId: string, next: CachedVault, expected: CachedVault | null) {
	return writeRecord("cloud:" + ownerId, next, previous => {
		// Another tab may have already verified and cached this exact revision.
		if (!next.pending && isCachedVault(previous) && !previous.pending && previous.revision === next.revision
			&& matchesSnapshot(previous.snapshot, next.snapshot)) return true;
		if (!expected) return previous === undefined;
		return isCachedVault(previous) && previous.revision === expected.revision
			&& previous.pending === expected.pending && matchesSnapshot(previous.snapshot, expected.snapshot);
	});
}

export function deleteVault() {
	return deleteRecord(VAULT_ID);
}

export function deleteCachedVault(ownerId: string) {
	return deleteRecord("cloud:" + ownerId);
}

async function deleteRecord(key: string): Promise<void> {
	const database = await openDatabase();

	try {
		await new Promise<void>((resolve, reject) => {
			const writeTransaction = database.transaction(
				STORE_NAME,
				"readwrite",
			);
			const vaultStore = writeTransaction.objectStore(STORE_NAME);
			vaultStore.delete(key);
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
