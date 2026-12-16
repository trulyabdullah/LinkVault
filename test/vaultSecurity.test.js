import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { exampleVault } from "../src/app/examples.ts";
import { createVaultBackup, readVaultBackup } from "../src/services/vaultBackup.ts";
import { decryptVault } from "../src/services/vaultCrypto.ts";
import {
	changeMasterPassphrase, createLocalVault, NoRecoveryKeyError, preparePassphraseReset, prepareRecoveryKey,
	prepareVaultRestore, removeRecoveryKey, saveChanges, unlockLocalVault,
} from "../src/services/vaultSession.ts";
import { deleteVault, loadVault, saveVault, VaultConflictError } from "../src/services/vaultStorage.ts";

const original = "an original test passphrase";
const next = "a newer test passphrase";
const reset = "test after recovery";
beforeEach(deleteVault);

test("passphrase changes verify the old credentials and preserve an existing library", async () => {
	const saved = await saveChanges(await createLocalVault(original), exampleVault());
	const { snapshot } = saved;
	await assert.rejects(changeMasterPassphrase(snapshot, "wrong", next));
	await assert.rejects(changeMasterPassphrase(snapshot, original, original), /different/);
	await assert.rejects(changeMasterPassphrase(snapshot, original, "       short      "), /longer/);
	assert.deepEqual(await loadVault(), snapshot);
	const changed = await changeMasterPassphrase(snapshot, original, next);
	assert.deepEqual(changed.vault, saved.vault);
	assert.deepEqual(changed.snapshot.encryptedVault, snapshot.encryptedVault);
	assert.notDeepEqual(changed.snapshot.wrappedVaultKey.salt, snapshot.wrappedVaultKey.salt);
	assert.notDeepEqual(changed.snapshot.wrappedVaultKey.wrappedKey, snapshot.wrappedVaultKey.wrappedKey);
	assert.equal(changed.vaultKey.extractable, false);
	await assert.rejects(unlockLocalVault(original));
	assert.deepEqual((await unlockLocalVault(next)).vault, saved.vault);
	await assert.rejects(saveChanges(saved, saved.vault), VaultConflictError);
});

test("new recovery keys are pending until confirmed, and survive saves and ordinary passphrase changes", async () => {
	const pending = await prepareRecoveryKey(null, original);
	assert.ok(/^[\dA-F]{8}(-[\dA-F]{8}){7}$/.test(pending.recoveryKey));
	assert.equal(await loadVault(), undefined);
	const created = await pending.activate();
	assert.equal(created.vaultKey.extractable, false);
	const saved = await saveChanges(created, exampleVault());
	const changed = await changeMasterPassphrase(saved.snapshot, original, next);
	assert.deepEqual(changed.snapshot.recoveryWrap, created.snapshot.recoveryWrap);
	assert.deepEqual(Object.keys(await loadVault()).sort(), ["encryptedVault", "recoveryWrap", "wrappedVaultKey"]);
	await assert.rejects(preparePassphraseReset("bad input", reset));
	await assert.rejects(preparePassphraseReset("0".repeat(64), reset));
	await assert.rejects(preparePassphraseReset(pending.recoveryKey, "short"));
	const input = pending.recoveryKey.toLowerCase().replaceAll("-", " \n");
	const replacement = await preparePassphraseReset(input, reset);
	assert.ok(replacement.recoveryKey !== pending.recoveryKey);
	assert.deepEqual(await loadVault(), changed.snapshot);
	await assert.rejects(unlockLocalVault(reset));
	assert.deepEqual((await unlockLocalVault(next)).vault, saved.vault);
	const recovered = await replacement.activate();
	assert.equal(recovered.vaultKey.extractable, false);
	await assert.rejects(unlockLocalVault(next));
	await assert.rejects(preparePassphraseReset(pending.recoveryKey, original));
	await assert.rejects(decryptVault(recovered.snapshot.encryptedVault, changed.vaultKey, recovered.snapshot.recoveryWrap));
	assert.deepEqual((await unlockLocalVault(reset)).vault, saved.vault);
	await preparePassphraseReset(replacement.recoveryKey, original);
});

test("legacy vaults can enable, rotate and remove recovery without losing bookmarks", async () => {
	const saved = await saveChanges(await createLocalVault(original), exampleVault());
	await assert.rejects(prepareRecoveryKey(saved.snapshot, "wrong"));
	await assert.rejects(preparePassphraseReset("0".repeat(64), next), NoRecoveryKeyError);
	const first = await prepareRecoveryKey(saved.snapshot, original);
	assert.deepEqual(await loadVault(), saved.snapshot);
	const enabled = await first.activate();
	await assert.rejects(removeRecoveryKey(enabled.snapshot, "wrong"));
	const second = await prepareRecoveryKey(enabled.snapshot, original);
	await preparePassphraseReset(first.recoveryKey, next);
	await assert.rejects(preparePassphraseReset(second.recoveryKey, next));
	const replaced = await second.activate();
	await assert.rejects(preparePassphraseReset(first.recoveryKey, next));
	await assert.rejects(decryptVault(replaced.snapshot.encryptedVault, enabled.vaultKey, replaced.snapshot.recoveryWrap));
	await preparePassphraseReset(second.recoveryKey, next);
	const removed = await removeRecoveryKey(replaced.snapshot, original);
	assert.equal(removed.snapshot.recoveryWrap, undefined);
	await assert.rejects(decryptVault(removed.snapshot.encryptedVault, replaced.vaultKey));
	await assert.rejects(preparePassphraseReset(second.recoveryKey, next), NoRecoveryKeyError);
	assert.deepEqual((await unlockLocalVault(original)).vault, saved.vault);
});

test("recovery backups verify before writing and retain the original file credentials", async () => {
	const pending = await prepareRecoveryKey(null, original);
	const saved = await saveChanges(await pending.activate(), exampleVault());
	const file = createVaultBackup(saved.snapshot);
	const bytes = Buffer.from(await file.arrayBuffer());
	assert.equal(bytes.subarray(0, 12).toString(), "LinkVault/2\n");
	for (const secret of [original, pending.recoveryKey, Buffer.from(pending.recoveryKey.replaceAll("-", ""), "hex"), saved.vault.bookmarks[0].url]) {
		assert.ok(!bytes.includes(secret));
	}
	assert.deepEqual(await readVaultBackup(file), saved.snapshot);
	await deleteVault();
	await assert.rejects(prepareVaultRestore(file, next, null, "0".repeat(64)));
	const preview = await prepareVaultRestore(file, next, null, pending.recoveryKey);
	assert.equal(preview.bookmarkCount, saved.vault.bookmarks.length);
	assert.ok(preview.recoveryKey && preview.recoveryKey !== pending.recoveryKey);
	assert.equal(await loadVault(), undefined);
	const recovered = await preview.restore();
	assert.deepEqual(recovered.vault, saved.vault);
	await assert.rejects(unlockLocalVault(original));
	await assert.rejects(preparePassphraseReset(pending.recoveryKey, reset));
	await preparePassphraseReset(preview.recoveryKey, reset);
	const old = await prepareVaultRestore(file, original, recovered.snapshot);
	assert.ok(old.hasRecovery);
	assert.equal(old.recoveryKey, undefined);
	assert.deepEqual((await old.restore()).snapshot, saved.snapshot);
	await preparePassphraseReset(pending.recoveryKey, reset);
	const legacy = await removeRecoveryKey(saved.snapshot, original);
	await assert.rejects(prepareVaultRestore(createVaultBackup(legacy.snapshot), next, legacy.snapshot, pending.recoveryKey), NoRecoveryKeyError);
});

test("tampering with the recovery wrapper or stripping it fails authentication", async () => {
	const pending = await prepareRecoveryKey(null, original);
	const { snapshot } = await pending.activate();
	const corrupt = structuredClone(snapshot);
	new Uint8Array(corrupt.recoveryWrap)[0] ^= 1;
	await saveVault(corrupt);
	await assert.rejects(unlockLocalVault(original));
	await assert.rejects(preparePassphraseReset(pending.recoveryKey, next));
	await assert.rejects(changeMasterPassphrase(corrupt, original, next));
	await assert.rejects(saveVault(snapshot, snapshot), VaultConflictError);
	delete corrupt.recoveryWrap;
	await saveVault(corrupt);
	await assert.rejects(unlockLocalVault(original));
	assert.throws(() => createVaultBackup({ ...snapshot, recoveryWrap: new ArrayBuffer(39) }));
});

test("an interrupted security update or a stale confirmation cannot overwrite a working vault", async t => {
	const pending = await prepareRecoveryKey(null, original);
	const session = await pending.activate();
	const replacement = await preparePassphraseReset(pending.recoveryKey, next);
	const saved = await saveChanges(session, exampleVault());
	await assert.rejects(replacement.activate(), VaultConflictError);
	await assert.rejects(changeMasterPassphrase(session.snapshot, original, next), VaultConflictError);
	const valid = await prepareRecoveryKey(saved.snapshot, original);
	const put = IDBObjectStore.prototype.put;
	t.mock.method(IDBObjectStore.prototype, "put", function (...args) {
		const request = put.apply(this, args);
		request.onsuccess = () => this.transaction.abort();
		return request;
	});
	await assert.rejects(valid.activate());
	await assert.rejects(changeMasterPassphrase(saved.snapshot, original, next));
	assert.deepEqual(await loadVault(), saved.snapshot);
	assert.deepEqual((await unlockLocalVault(original)).vault, saved.vault);
	await preparePassphraseReset(pending.recoveryKey, reset);
});
