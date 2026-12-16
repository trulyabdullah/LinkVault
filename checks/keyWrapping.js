import assert from "node:assert/strict";
import { exampleVault } from "../src/app/examples.ts";
import { deriveWrappingKey } from "../src/services/keyDerivation.ts";
import { createWrappedVaultKey, unlockVaultKey } from "../src/services/keyWrapping.ts";
import { decryptVault, encryptVault } from "../src/services/vaultCrypto.ts";

// Practice data only. A copy simulates reading the record back from storage.
const passphrase = "LinkVault practice ☕";
const stored = structuredClone(await createWrappedVaultKey(passphrase));
assert.deepEqual(Object.keys(stored).sort(), ["salt", "version", "wrappedKey"]);
assert.equal(stored.version, 1);
assert.ok(stored.salt instanceof Uint8Array);
assert.equal(stored.salt.byteLength, 16);
assert.ok(stored.wrappedKey instanceof ArrayBuffer);
assert.equal(stored.wrappedKey.byteLength, 40);
console.log("1/5  The record contains only the version, salt and wrapped key.");

// Test setup independently so you can finish step one before writing unlockVaultKey.
const wrappingKey = await deriveWrappingKey(passphrase, stored.salt);
const originalKey = await crypto.subtle.unwrapKey(
	"raw", stored.wrappedKey, wrappingKey, "AES-KW", "AES-GCM", false, ["encrypt", "decrypt"],
);
const sampleVault = exampleVault();
const encryptedVault = await encryptVault(sampleVault, originalKey);
console.log("2/5  Web Crypto opened your wrapped key and encrypted the sample vault.");

const unlockedKey = await unlockVaultKey(passphrase, structuredClone(stored));
assert.equal(unlockedKey.algorithm.name, "AES-GCM");
assert.equal(unlockedKey.algorithm.length, 256);
assert.equal(unlockedKey.extractable, false);
assert.deepEqual([...unlockedKey.usages].sort(), ["decrypt", "encrypt"]);
assert.deepEqual(await decryptVault(encryptedVault, unlockedKey), sampleVault);
console.log("3/5  Your unlock function restored the vault with a non-extractable key.");

const damaged = structuredClone(stored);
new Uint8Array(damaged.wrappedKey)[0] ^= 1;
await assert.rejects(unlockVaultKey("wrong passphrase", stored), { name: "OperationError" });
await assert.rejects(unlockVaultKey(passphrase, damaged), { name: "OperationError" });
await assert.rejects(unlockVaultKey(passphrase, { ...stored, version: 2 }), /Unsupported vault key version/);
console.log("4/5  Rejected a wrong passphrase, a damaged key and an unknown version.");

const secondRecord = await createWrappedVaultKey(passphrase);
assert.notDeepEqual(secondRecord.salt, stored.salt);
const secondKey = await unlockVaultKey(passphrase, secondRecord);
await assert.rejects(decryptVault(encryptedVault, secondKey), { name: "OperationError" });
console.log("5/5  Two vaults with the same passphrase still use different keys.");
