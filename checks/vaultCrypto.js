import assert from "node:assert/strict";
import { exampleVault } from "../src/app/examples.ts";
import { encryptVault, decryptVault } from "../src/services/vaultCrypto.ts";

// These keys live only for this practice run. No user data or browser storage.
function generateTestKey() {
	return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

const vaultKey = await generateTestKey();
const sampleVault = exampleVault();
sampleVault.bookmarks[0].notes = "Café ☕ — पढ़ना";
const originalVault = structuredClone(sampleVault);

const encryptedVault = await encryptVault(sampleVault, vaultKey);
assert.deepEqual(Object.keys(encryptedVault).sort(), ["ciphertext", "iv"]);
assert.ok(encryptedVault.iv instanceof Uint8Array, "The IV should be a Uint8Array.");
assert.equal(encryptedVault.iv.byteLength, 12, "Use a 12-byte IV for this exercise.");
assert.ok(encryptedVault.ciphertext instanceof ArrayBuffer, "Await the encrypted bytes.");
assert.deepEqual(sampleVault, originalVault, "Encryption should leave the open vault unchanged.");
console.log("1/5  Returned the IV and ciphertext without changing the vault.");

const reencryptedVault = await encryptVault(sampleVault, vaultKey);
assert.notDeepEqual(encryptedVault.iv, reencryptedVault.iv, "Generate a fresh IV inside encryptVault.");
assert.notDeepEqual(encryptedVault.ciphertext, reencryptedVault.ciphertext);
console.log("2/5  Encrypting the same data twice produced different IVs and ciphertext.");

const restoredVault = await decryptVault(structuredClone(encryptedVault), vaultKey);
assert.deepEqual(restoredVault, originalVault, "Every field should survive encryption and decryption.");
console.log("3/5  Restored all seven bookmarks, folders, tags, rules and Unicode notes.");

const wrongKey = await generateTestKey();
await assert.rejects(decryptVault(encryptedVault, wrongKey), { name: "OperationError" });
console.log("4/5  Refused the wrong key.");

const tamperedVault = structuredClone(encryptedVault);
const ciphertextBytes = new Uint8Array(tamperedVault.ciphertext);
ciphertextBytes[0] ^= 1;
await assert.rejects(decryptVault(tamperedVault, vaultKey), { name: "OperationError" });
console.log("5/5  Detected a changed byte.");
