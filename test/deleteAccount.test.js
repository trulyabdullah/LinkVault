import assert from "node:assert/strict";
import { test } from "node:test";
import "fake-indexeddb/auto";
import { handleDeleteAccount } from "../supabase/functions/delete-account/handler.ts";
import { deleteCachedVault, loadCachedVault, openDatabase } from "../src/services/vaultStorage.ts";

const owner = "232ac3b3-c768-4eaa-b4cc-14e5630723cc";
const other = "232ac3b3-c768-4eaa-b4cc-14e5630723cd";

function fixture(adminKey = "sb_secret_test", logoutStatus = 204) {
	const config = { url: "https://example.invalid", publicKey: "public-fixture", adminKey };
	const sessions = new Map();
	const logouts = [];
	const deleted = [];
	function login(sub = owner, session = "existing", method = "oauth", timestamp = Math.floor(Date.now() / 1000)) {
		const payload = { sub, session_id: session, role: "authenticated", amr: [{ method, timestamp }] };
		const bearer = "Bearer e30." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".ZmFrZQ";
		sessions.set(bearer, { id: sub, app_metadata: { provider: "google" } });
		return bearer;
	}

	async function auth(url, options) {
		if (url === config.url + "/auth/v1/user") {
			assert.equal(options.headers.apikey, config.publicKey);
			const user = sessions.get(options.headers.Authorization);
			return user && !deleted.includes(user.id)
				? Response.json(user)
				: Response.json({ error: "Bad token" }, { status: 401 });
		}
		if (url === config.url + "/auth/v1/logout?scope=global") {
			assert.equal(options.method, "POST");
			assert.equal(options.headers.apikey, config.publicKey);
			assert.equal(sessions.get(options.headers.Authorization)?.id, owner);
			logouts.push(options.headers.Authorization);
			return new Response(null, { status: logoutStatus });
		}
		assert.equal(logouts.length, 1);
		assert.equal(options.method, "DELETE");
		assert.equal(options.headers.get("apikey"), adminKey);
		assert.equal(options.headers.get("authorization"), adminKey.startsWith("sb_secret_") ? null : "Bearer " + adminKey);
		assert.deepEqual(JSON.parse(options.body), { should_soft_delete: false });
		assert.equal(url, config.url + "/auth/v1/admin/users/" + owner);
		deleted.push(owner);
		return Response.json({});
	}

	async function call(bearer, body, method = "POST") {
		const req = new Request(config.url, {
			method, headers: { authorization: bearer, "content-type": "application/json" },
			body: body && JSON.stringify(body),
		});
		return handleDeleteAccount(req, config, auth);
	}

	async function prepare() {
		const response = await call(login(), { action: "prepare" });
		assert.equal(response.status, 200);
		const ticket = await response.json();
		assert.equal(ticket.ownerId, owner);
		return { action: "delete", confirmation: "DELETE", challenge: ticket.challenge };
	}
	return { login, deleted, logouts, prepare, call };
}

test("deletion rejects invalid auth, missing confirmation and client-specified targets", async () => {
	const { call, login, deleted, prepare } = fixture();
	assert.equal((await call("", null, "OPTIONS")).status, 204);
	assert.equal((await call("", null, "GET")).status, 405);
	assert.equal((await call("Bearer e30.e30.invalid", { action: "prepare" })).status, 401);
	const payload = await prepare();
	const fresh = login(owner, "verified");
	for (const body of [null, {}, { ...payload, confirmation: "delete" }, { ...payload, userId: other },
		{ ...payload, challenge: undefined }, { action: "prepare", ownerId: owner }]) {
		assert.equal((await call(fresh, body)).status, 400);
	}
	assert.deepEqual(deleted, []);
});

test("a refreshed JWT, stale OAuth, wrong login or altered challenge cannot authorize deletion", async () => {
	const { call, login, deleted, logouts, prepare } = fixture();
	const payload = await prepare();
	const issuedAt = payload.challenge.issuedAt;
	for (const token of [
		login(owner, "existing", "oauth", issuedAt + 1),
		login(owner, "verified", "oauth", issuedAt - 60),
		login(owner, "verified", "password"), login(other, "verified"),
	]) {
		assert.equal((await call(token, payload)).status, 403);
	}
	for (const changes of [{ previousSession: "something-else" }, { issuedAt: issuedAt - 1 }, { signature: "" }]) {
		const edited = { ...payload, challenge: { ...payload.challenge, ...changes } };
		assert.equal((await call(login(owner, "verified"), edited)).status, 403);
	}
	assert.deepEqual(logouts, []);
	assert.deepEqual(deleted, []);
});

test("a valid challenge expires after five minutes", async t => {
	const { call, login, deleted, prepare } = fixture();
	const payload = await prepare();
	t.mock.method(Date, "now", () => (payload.challenge.issuedAt + 300) * 1000);
	assert.equal((await call(login(owner, "verified"), payload)).status, 403);
	assert.deepEqual(deleted, []);
});

test("a failed global sign-out stops deletion and leaves the account intact", async () => {
	const { call, login, deleted, logouts, prepare } = fixture("sb_secret_test", 500);
	const payload = await prepare();
	assert.deepEqual(logouts, []);
	const fresh = login(owner, "verified");
	const result = await call(fresh, payload);
	assert.equal(result.status, 502);
	assert.deepEqual(await result.json(), { error: "revoke_failed" });
	assert.deepEqual(logouts, [fresh]);
	assert.deepEqual(deleted, []);
});

test("only the verified account is hard deleted, and a replay fails", async () => {
	for (const key of ["sb_secret_test", "legacy-service-fixture"]) {
		const { call, login, deleted, logouts, prepare } = fixture(key);
		const payload = await prepare();
		const token = login(owner, "verified");
		const result = await call(token, payload);
		assert.equal(result.status, 200);
		assert.deepEqual(await result.json(), { ownerId: owner, deleted: true });
		assert.equal((await call(token, payload)).status, 401);
		assert.deepEqual(logouts, [token]);
		assert.deepEqual(deleted, [owner]);
	}
});

test("device cleanup removes only the deleted owner's cache, including corrupt records", async t => {
	const db = await openDatabase();
	t.after(() => db.close());
	const keys = ["currentVault", "cloud:" + owner, "cloud:" + other];
	const tx = db.transaction("vaults", "readwrite");
	for (const key of keys) tx.objectStore("vaults").put("fixture", key);
	await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = reject; });
	await deleteCachedVault(owner);
	await deleteCachedVault(owner);
	assert.equal(await loadCachedVault(owner), null);
	const query = db.transaction("vaults").objectStore("vaults").getAllKeys();
	const remaining = await new Promise((resolve, reject) => {
		query.onsuccess = () => resolve(query.result);
		query.onerror = reject;
	});
	assert.deepEqual(remaining, [keys[2], keys[0]]);
});
