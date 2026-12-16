import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import "fake-indexeddb/auto";
import { PGlite } from "@electric-sql/pglite";
import { exampleVault } from "../src/app/examples.ts";
import { CloudVaultError, decodeSnapshot, encodeSnapshot } from "../src/services/cloudVault.ts";
import { prepareRecoveryKey, saveChanges, unlockSnapshot } from "../src/services/vaultSession.ts";
import { loadCachedVault, saveCachedVault, loadVault, VaultConflictError } from "../src/services/vaultStorage.ts";
import { createWrappedVaultKey, unlockVaultKey } from "../src/services/keyWrapping.ts";
import { encryptVault } from "../src/services/vaultCrypto.ts";

const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const passphrase = "only an isolated test passphrase";

async function fixture() {
	const wrappedVaultKey = await createWrappedVaultKey(passphrase);
	const vaultKey = await unlockVaultKey(passphrase, wrappedVaultKey);
	const encryptedVault = await encryptVault(exampleVault(), vaultKey);
	return { wrappedVaultKey, encryptedVault };
}

test("cloud encoding round-trips both backup formats without exposing secrets", async () => {
	const pending = await prepareRecoveryKey(null, passphrase);
	const session = await pending.activate();
	const vault = exampleVault();
	vault.bookmarks[0].notes = "Private ☕".repeat(5000);
	const saved = await saveChanges(session, vault);
	for (const snapshot of [await fixture(), saved.snapshot]) {
		const encoded = await encodeSnapshot(snapshot);
		assert.ok(/^\\x[\da-f]+$/.test(encoded));
		const buffer = Buffer.from(encoded.slice(2), "hex");
		assert.equal(buffer.subarray(0, 12).toString(), snapshot.recoveryWrap ? "LinkVault/2\n" : "LinkVault/1\n");
		for (const secret of [passphrase, pending.recoveryKey, "Private", vault.bookmarks[0].url]) {
			assert.ok(!buffer.includes(secret));
		}
		assert.deepEqual(await decodeSnapshot(encoded), snapshot);
		const damaged = Buffer.from(buffer);
		damaged[damaged.length - 1] ^= 1;
		await assert.rejects(unlockSnapshot(await decodeSnapshot("\\x" + damaged.toString("hex")), passphrase));
	}
	for (const invalid of [null, "", 42, "abcd", "\\x", "\\x012", "\\xgg", "\\x1234"]) {
		await assert.rejects(decodeSnapshot(invalid), CloudVaultError);
	}
});

test("cloud drafts are isolated by account and stale tabs cannot overwrite them", async () => {
	const device = await loadVault();
	const copy = { snapshot: await fixture(), revision: 1, updatedAt: new Date().toISOString(), pending: false };
	await saveCachedVault(owner, copy, null);
	assert.equal(await loadCachedVault(other), null);
	const pending = { ...copy, pending: true, snapshot: await fixture() };
	await saveCachedVault(owner, pending, copy);
	await assert.rejects(saveCachedVault(owner, { ...copy, revision: 2 }, copy), VaultConflictError);
	assert.deepEqual(await loadCachedVault(owner), pending);
	assert.deepEqual(await loadVault(), device);
});

test("actual migration enforces owner-only access and conditional updates in Postgres", async t => {
	const db = new PGlite();
	t.after(() => db.close());
	// Model only the auth schema and roles normally supplied by Supabase.
	await db.exec("create role anon; create role authenticated; create schema auth;"
		+ "create table auth.users(id uuid primary key); grant usage on schema auth to authenticated;"
		+ "create function auth.uid() returns uuid language sql stable as $$"
		+ " select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;");
	const migration = new URL("../supabase/migrations/202612160001_create_vaults.sql", import.meta.url);
	await db.exec(await readFile(migration, "utf8"));
	await db.query("insert into auth.users values ($1), ($2)", [owner, other]);
	const assume = async id => {
		await db.exec("reset role; set role authenticated;");
		await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
	};
	const snapshot = await fixture();
	const encoded = await encodeSnapshot(snapshot);
	const insert = "insert into public.vaults(encrypted_snapshot) values ($1::text::bytea) returning owner_id, revision, updated_at";
	const update = "update public.vaults set encrypted_snapshot=$1::text::bytea where owner_id=$2 and revision=$3 returning revision";
	const read = "select owner_id, revision, encrypted_snapshot::text as payload from public.vaults";
	await db.exec("set role anon");
	await assert.rejects(db.query(read), { code: "42501" });
	await assert.rejects(db.query(insert, [encoded]), { code: "42501" });
	await assume(owner);
	const row = (await db.query(insert, [encoded])).rows[0];
	assert.equal(row.owner_id, owner);
	assert.equal(row.revision, 1);
	assert.ok(row.updated_at);
	await assert.rejects(db.query(insert, [encoded]), { code: "23505" });
	await assert.rejects(db.query("update public.vaults set revision=100"), { code: "42501" });
	await assert.rejects(db.query("update public.vaults set owner_id=$1", [other]), { code: "42501" });
	await assert.rejects(db.query("delete from public.vaults"), { code: "42501" });
	await assume(other);
	assert.deepEqual((await db.query(read)).rows, []);
	assert.deepEqual((await db.query(update, [encoded, owner, 1])).rows, []);
	assert.equal((await db.query(insert, [encoded])).rows[0].owner_id, other);
	await assume(owner);
	const next = await encodeSnapshot(await fixture());
	assert.deepEqual((await db.query(update, [next, owner, 1])).rows, [{ revision: 2 }]);
	assert.deepEqual((await db.query(update, [encoded, owner, 1])).rows, []);
	const saved = (await db.query(read)).rows;
	assert.equal(saved.length, 1);
	assert.equal(saved[0].revision, 2);
	assert.ok(saved[0].payload === next);
	await db.exec("reset role");
	await db.query("delete from auth.users where id=$1", [owner]);
	assert.deepEqual((await db.query("select owner_id from public.vaults")).rows, [{ owner_id: other }]);
});
