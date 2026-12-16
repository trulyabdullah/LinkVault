import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { exampleVault } from "../src/app/examples.ts";
import { createLocalVault, saveChanges, unlockLocalVault } from "../src/services/vaultSession.ts";
import { deleteVault, loadVault, saveVault, VaultConflictError } from "../src/services/vaultStorage.ts";
import { encryptVault } from "../src/services/vaultCrypto.ts";
import { isVault } from "../src/services/vaultValidation.ts";
import { saveBookmark, toggleFavorite } from "../src/services/bookmarkService.ts";
import { createVault } from "../src/types/vault.ts";

const phrase = "local practice only";
beforeEach(deleteVault);

test("create an empty vault, persist a link and reopen with a fresh key", async () => {
	await assert.rejects(createLocalVault("short"));
	assert.equal(await loadVault(), undefined);
	const initial = await createLocalVault(phrase);
	assert.deepEqual(initial.vault, createVault());
	const added = saveBookmark(initial.vault, { url: "https://example.org/page", folderName: "Reading", notes: "Café ☕" });
	const saved = await saveChanges(initial, added.vault);
	assert.notDeepEqual(initial.snapshot.encryptedVault.iv, saved.snapshot.encryptedVault.iv);
	assert.deepEqual(await loadVault(), saved.snapshot);
	assert.deepEqual(Object.keys(saved.snapshot).sort(), ["encryptedVault", "wrappedVaultKey"]);
	await assert.rejects(unlockLocalVault("incorrect phrase"));
	const reopened = await unlockLocalVault(phrase);
	assert.deepEqual(reopened.vault, added.vault);
	assert.equal(reopened.vaultKey.extractable, false);
	assert.notEqual(reopened.vaultKey, initial.vaultKey);
});

test("two tabs cannot create over a vault or overwrite a newer edit", async () => {
	const first = await createLocalVault(phrase);
	await assert.rejects(createLocalVault("a different practice phrase"), VaultConflictError);
	const second = await unlockLocalVault(phrase);
	const sample = exampleVault();
	const saved = await saveChanges(first, sample);
	await assert.rejects(saveChanges(second, createVault()), VaultConflictError);
	assert.deepEqual(await loadVault(), saved.snapshot);
	await deleteVault();
	await assert.rejects(saveChanges(saved, toggleFavorite(sample, sample.bookmarks[0].id)), VaultConflictError);
	assert.equal(await loadVault(), undefined);
});

test("malformed or damaged data stays untouched when unlocking fails", async () => {
	const { vaultKey, snapshot } = await createLocalVault(phrase);
	const invalid = exampleVault();
	invalid.bookmarks[0].folderId = "missing";
	snapshot.encryptedVault = await encryptVault(invalid, vaultKey);
	await saveVault(snapshot);
	await assert.rejects(unlockLocalVault(phrase), /Invalid vault/);
	new Uint8Array(snapshot.encryptedVault.ciphertext)[0] ^= 1;
	await saveVault(snapshot);
	await assert.rejects(unlockLocalVault(phrase));
	assert.deepEqual(await loadVault(), snapshot);
	await saveVault({ broken: true });
	await assert.rejects(loadVault(), /unsupported/);
});

test("validate decrypted URLs, relationships, types and uniqueness before display", () => {
	assert.ok(isVault(exampleVault()));
	for (const change of [
		v => { v.bookmarks[0].url = "javascript:alert(1)"; },
		v => { v.bookmarks[0].tagIds = ["missing"]; },
		v => { v.bookmarks[0].title = 123; },
		v => { v.bookmarks.push(v.bookmarks[0]); },
		v => { v.rules[0].folderId = "missing"; },
		v => { v.folders.push(v.folders[0]); },
	]) {
		const sample = exampleVault();
		change(sample);
		assert.equal(isVault(sample), false);
	}
});
