import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { exampleVault } from "../src/app/examples.ts";
import { BackupFormatError, createVaultBackup, readVaultBackup } from "../src/services/vaultBackup.ts";
import { encryptVault } from "../src/services/vaultCrypto.ts";
import { createLocalVault, prepareVaultRestore, saveChanges, unlockLocalVault } from "../src/services/vaultSession.ts";
import { deleteVault, loadVault, VaultConflictError } from "../src/services/vaultStorage.ts";

const phrase = "example backup phrase";
beforeEach(deleteVault);

test("reject truncated and unsupported files before attempting to unlock", async () => {
	for (const file of [
		new Blob([]),
		new Blob(["LinkVault/1\n", new Uint8Array(70)]),
		new Blob(["Not a backup", new Uint8Array(1024)]),
		new Blob(["LinkVault/2\n", new Uint8Array(1024)]),
	]) {
		await assert.rejects(readVaultBackup(file), BackupFormatError);
	}
});

test("preview is read-only and restoring into empty storage survives another unlock", async () => {
	const saved = await saveChanges(await createLocalVault(phrase), exampleVault());
	const file = createVaultBackup(saved.snapshot);
	assert.deepEqual(await readVaultBackup(file), saved.snapshot);
	await deleteVault();
	const preview = await prepareVaultRestore(file, phrase, null);
	assert.equal(preview.bookmarkCount, saved.vault.bookmarks.length);
	assert.equal(preview.tagCount, saved.vault.tags.length);
	assert.equal(preview.folderCount, saved.vault.folders.length);
	assert.equal(await loadVault(), undefined);
	const restored = await preview.restore();
	assert.deepEqual(restored.vault, saved.vault);
	assert.deepEqual((await unlockLocalVault(phrase)).vault, saved.vault);
});

test("wrong keys, corrupt ciphertext and invalid decrypted links cannot change a vault", async () => {
	const { snapshot, vaultKey } = await createLocalVault(phrase);
	const file = createVaultBackup(snapshot);
	await assert.rejects(prepareVaultRestore(file, "incorrect", snapshot));
	const damaged = new Uint8Array(await file.arrayBuffer());
	damaged[damaged.length - 1] ^= 1;
	await assert.rejects(prepareVaultRestore(new Blob([damaged]), phrase, snapshot));
	const invalid = exampleVault();
	invalid.bookmarks[0].url = "javascript:alert(1)";
	const invalidFile = createVaultBackup({
		wrappedVaultKey: snapshot.wrappedVaultKey,
		encryptedVault: await encryptVault(invalid, vaultKey),
	});
	await assert.rejects(prepareVaultRestore(invalidFile, phrase, snapshot), /Invalid vault/);
	assert.deepEqual(await loadVault(), snapshot);
});

test("confirmation rejects stale previews, then can replace with the backup's original key", async () => {
	const original = await createLocalVault(phrase);
	const file = createVaultBackup(original.snapshot);
	await deleteVault();
	const emptyPreview = await prepareVaultRestore(file, phrase, null);
	const existing = await createLocalVault("a different passphrase");
	await assert.rejects(emptyPreview.restore(), VaultConflictError);
	const stale = await prepareVaultRestore(file, phrase, existing.snapshot);
	const edited = await saveChanges(existing, exampleVault());
	await assert.rejects(stale.restore(), VaultConflictError);
	assert.deepEqual(await loadVault(), edited.snapshot);
	const valid = await prepareVaultRestore(file, phrase, edited.snapshot);
	assert.deepEqual(await loadVault(), edited.snapshot);
	await valid.restore();
	await assert.rejects(unlockLocalVault("a different passphrase"));
	assert.deepEqual((await unlockLocalVault(phrase)).vault, original.vault);
});
