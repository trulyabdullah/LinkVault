import assert from "node:assert/strict";
import { exampleVault } from "../src/app/examples.ts";
import { createVaultSalt, deriveWrappingKey } from "../src/services/keyDerivation.ts";
import { encryptVault, decryptVault } from "../src/services/vaultCrypto.ts";

// Public practice inputs only. Nothing is saved.
const passphrase = "LinkVault practice ☕";
const salt = createVaultSalt();
assert.ok(salt instanceof Uint8Array, "Return a Uint8Array.");
assert.equal(salt.byteLength, 16);
assert.notDeepEqual(salt, createVaultSalt(), "Generate a new salt for each new setup.");
console.log("1/5  Created distinct 16-byte salts.");

const wrappingKey = await deriveWrappingKey(passphrase, salt);
assert.equal(wrappingKey.algorithm.name, "AES-KW");
assert.equal(wrappingKey.algorithm.length, 256);
assert.equal(wrappingKey.extractable, false);
assert.deepEqual([...wrappingKey.usages].sort(), ["unwrapKey", "wrapKey"]);
console.log("2/5  The derived key can only wrap and unwrap keys.");

// Known answer from Node's independent Argon2id implementation, checked with hash-wasm.
// Salt 00..0f, 65536 KiB, 3 passes, 4 lanes. The wrapped input is 32 zero bytes.
// This fixed test vector catches parameter mistakes that a round trip alone would miss.
const fixedSalt = Uint8Array.from({ length: 16 }, (_, index) => index);
const referenceKey = await deriveWrappingKey(passphrase, fixedSalt);
const testKey = await crypto.subtle.importKey("raw", new Uint8Array(32), "AES-GCM", true, ["encrypt"]);
const wrappedTestKey = await crypto.subtle.wrapKey("raw", testKey, referenceKey, "AES-KW");
assert.equal(
	Buffer.from(wrappedTestKey).toString("hex"),
	"9e4c1182792c518d71f45616da7f0b6b79335bf5d50db5959b0ad49fa4f7eccb91c39bd5d7305dc0",
	"Check the Argon2id settings and use the supplied passphrase and salt unchanged.",
);
console.log("3/5  The result matches the independent Argon2id test vector.");

// Simulate setting up a vault, then unlocking it with a newly derived key.
const vaultKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
const wrappedVaultKey = await crypto.subtle.wrapKey("raw", vaultKey, wrappingKey, "AES-KW");
const sample = exampleVault();
const encrypted = await encryptVault(sample, vaultKey);

async function unlock(enteredPassphrase, savedSalt) {
	const key = await deriveWrappingKey(enteredPassphrase, savedSalt);
	return crypto.subtle.unwrapKey("raw", wrappedVaultKey, key, "AES-KW", "AES-GCM", false, ["encrypt", "decrypt"]);
}

const recoveredKey = await unlock(passphrase, salt.slice());
assert.deepEqual(await decryptVault(encrypted, recoveredKey), sample);
console.log("4/5  Recreated the wrapping key and opened the sample vault.");

await assert.rejects(unlock("incorrect practice passphrase", salt), { name: "OperationError" });
await assert.rejects(unlock(passphrase, createVaultSalt()), { name: "OperationError" });
console.log("5/5  A different passphrase or salt could not unlock the vault.");
