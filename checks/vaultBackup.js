import assert from "node:assert/strict";
import { exampleVault } from "../src/app/examples.ts";
import { createWrappedVaultKey, unlockVaultKey } from "../src/services/keyWrapping.ts";
import { decryptVault, encryptVault } from "../src/services/vaultCrypto.ts";
import { createVaultBackup } from "../src/services/vaultBackup.ts";

// Synthetic data only. No browser database or local files are used.
const passphrase = "backup practice only";
const vault = exampleVault();
vault.bookmarks[0].notes = "A note with Unicode ☕";
const wrappedVaultKey = await createWrappedVaultKey(passphrase);
const vaultKey = await unlockVaultKey(passphrase, wrappedVaultKey);
const encryptedVault = await encryptVault(vault, vaultKey);
const snapshot = { wrappedVaultKey, encryptedVault };
const original = structuredClone(snapshot);

const backup = createVaultBackup(snapshot);
assert.ok(backup instanceof Blob, "Return a Blob.");
assert.equal(backup.type, "application/octet-stream");
assert.deepEqual(snapshot, original, "Leave the original snapshot unchanged.");
console.log("1/3  Created a binary Blob without changing the saved vault.");

// Read the file independently to check the exact order and length of its parts.
const bytes = await backup.arrayBuffer();
const header = new TextEncoder().encode("LinkVault/1\n");
assert.deepEqual(new Uint8Array(bytes, 0, header.length), header, "Start with BACKUP_HEADER.");
let offset = header.length;
function take(length) {
	const start = offset;
	offset += length;
	return bytes.slice(start, offset);
}

const savedKey = { version: 1, salt: new Uint8Array(take(16)), wrappedKey: take(40) };
const savedVault = { iv: new Uint8Array(take(12)), ciphertext: bytes.slice(offset) };
assert.deepEqual(savedKey, original.wrappedVaultKey, "Check the salt and wrapped key.");
assert.deepEqual(savedVault, original.encryptedVault, "Check the IV and ciphertext.");
assert.throws(() => createVaultBackup({}), /Invalid vault snapshot/);
console.log("2/3  The file contains exactly the header and four expected byte sequences.");

const recoveredKey = await unlockVaultKey(passphrase, savedKey);
assert.deepEqual(await decryptVault(savedVault, recoveredKey), vault);
await assert.rejects(unlockVaultKey("wrong practice phrase", savedKey), { name: "OperationError" });
new Uint8Array(savedVault.ciphertext)[0] ^= 1;
await assert.rejects(decryptVault(savedVault, recoveredKey), { name: "OperationError" });
console.log("3/3  Restored all seven bookmarks and rejected a wrong passphrase and a damaged copy.");
