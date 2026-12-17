import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { exampleVault } from "../src/app/examples.ts";
import { createWrappedVaultKey, unlockVaultKey } from "../src/services/keyWrapping.ts";
import { decryptVault, encryptVault } from "../src/services/vaultCrypto.ts";
import { deleteVault, loadVault, openDatabase, saveVault } from "../src/services/vaultStorage.ts";

// Each run uses a fresh in-memory database, separate from the browser.
const database = await openDatabase();
assert.equal(database.name, "LinkVault");
assert.equal(database.version, 1);
assert.ok(database.objectStoreNames.contains("vaults"), "Create the vaults object store during upgrade.");
database.close();
console.log("1/5  Opened LinkVault and created the vaults object store.");

assert.equal(await loadVault(), undefined, "An empty store should return undefined.");
console.log("2/5  Reopened the empty database and found no vault.");

const passphrase = "LinkVault storage practice";
const sample = exampleVault();
const wrappedVaultKey = await createWrappedVaultKey(passphrase);
const vaultKey = await unlockVaultKey(passphrase, wrappedVaultKey);
const encryptedVault = await encryptVault(sample, vaultKey);
await saveVault({ wrappedVaultKey, encryptedVault });

const loaded = await loadVault();
assert.deepEqual(loaded, { wrappedVaultKey, encryptedVault });
const recoveredKey = await unlockVaultKey(passphrase, loaded.wrappedVaultKey);
assert.deepEqual(await decryptVault(loaded.encryptedVault, recoveredKey), sample);
console.log("3/5  Saved and recovered all seven sample bookmarks, folders, tags and rules.");

// Read the store directly to verify the record ID and catch accidental duplicates.
async function storedIds() {
	const connection = await openDatabase();
	try {
		return await new Promise((resolve, reject) => {
			const transaction = connection.transaction("vaults", "readonly");
			const request = transaction.objectStore("vaults").getAllKeys();
			transaction.oncomplete = () => resolve(request.result);
			transaction.onabort = () => reject(transaction.error);
		});
	} finally {
		connection.close();
	}
}

sample.bookmarks[0].notes = "Edited after reopening ☕";
const updated = await encryptVault(sample, recoveredKey);
await saveVault({ wrappedVaultKey, encryptedVault: updated });
assert.deepEqual(await storedIds(), ["currentVault"]);
const reloaded = await loadVault();
assert.deepEqual(await decryptVault(reloaded.encryptedVault, recoveredKey), sample);
console.log("4/5  Editing a note replaced the existing record without adding a second one.");

await deleteVault();
assert.equal(await loadVault(), undefined);
assert.deepEqual(await storedIds(), []);
console.log("5/5  Deleted the saved vault and confirmed the store is empty.");
