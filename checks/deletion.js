import { useFixture } from "./fixtureApi.js";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { handleDeleteAccount } from "../supabase/functions/delete-account/handler.ts";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });

export async function checkDeletion(page, { origin, endpoint, user, signedInState, title, phrase, intercept }) {
	const context = page.context();
	const original = signedInState.cookies.find(c => c.name === "__Host-lv-access").value;
	const config = { url: endpoint, publicKey: "fixture", adminKey: "sb_secret_fake" };
	const headers = { "access-control-allow-origin": origin, "access-control-allow-headers": "*",
		"access-control-allow-methods": "GET, POST, OPTIONS" };
	let outcome = "cancel";
	let challenge;
	let sequence = 0;
	let attempts = 0;
	let deleted = false;
	const tokens = new Map([[original, user]]);
	const wrong = { id: "242ac3b3-c768-4eaa-b4cc-14e5630723cd", email: "another@example.test" };

	// Exercise the real Edge Function handler with an isolated Auth service.
	async function auth(url, options) {
		if (url === endpoint + "/auth/v1/user") {
			const identity = tokens.get(options.headers.Authorization.slice(7));
			return identity && !deleted
				? Response.json({ ...identity, app_metadata: { provider: "google" } })
				: Response.json({}, { status: 401 });
		}
		if (url === endpoint + "/auth/v1/logout?scope=global") {
			assert.equal(options.method, "POST");
			assert.equal(tokens.get(options.headers.Authorization.slice(7))?.id, user.id);
			return new Response(null, { status: 204 });
		}
		assert.equal(url, endpoint + "/auth/v1/admin/users/" + user.id);
		assert.equal(options.method, "DELETE");
		assert.equal(options.headers.get("apikey"), config.adminKey);
		attempts++;
		if (outcome !== "success") return Response.json({}, { status: 500 });
		deleted = true;
		return Response.json(user);
	}

	const verificationRoute = async route => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.pathname === "/rest/v1/vaults") return intercept(route);
		if (url.pathname === "/auth/v1/user") {
			const identity = tokens.get(request.headers().authorization.slice(7));
			return route.fulfill(identity && !deleted ? { json: identity } : { status: 401 });
		}
		if (request.method() === "OPTIONS") return route.fulfill({ status: 200, headers });
		const params = url.searchParams;
		if (url.pathname === "/auth/v1/authorize") {
			assert.equal(params.get("prompt"), "select_account");
			assert.equal(params.get("provider"), "google");
			challenge = params.get("code_challenge");
			const result = outcome === "cancel" ? "error=access_denied" : "code=verify-only";
			return route.fulfill({ status: 302, headers: { location: origin + "/?" + result } });
		}
		if (url.pathname === "/auth/v1/token") {
			const data = request.postDataJSON();
			assert.equal(data.auth_code, "verify-only");
			assert.equal(createHash("sha256").update(data.code_verifier).digest("base64url"), challenge);
			const identity = outcome === "wrong" ? wrong : user;
			const now = Math.floor(Date.now() / 1000);
			const payload = Buffer.from(JSON.stringify({
				sub: identity.id, role: "authenticated", session_id: "verify-" + ++sequence,
				exp: now + 3600, amr: [{ method: "oauth", timestamp: now }],
			})).toString("base64url");
			const token = "e30." + payload + ".ZmFrZQ";
			tokens.set(token, identity);
			return route.fulfill({ headers, json: {
				user: identity, access_token: token, token_type: "bearer",
				refresh_token: "disposable-verification", expires_in: 3600,
			} });
		}
		if (url.pathname === "/auth/v1/logout") {
			assert.equal(params.get("scope"), "local");
			return route.fulfill({ status: 204, headers });
		}
		assert.equal(url.pathname, "/functions/v1/delete-account");
		assert.equal(request.method(), "POST");
		const body = request.postDataJSON();
		for (const secret of [title, phrase, user.email, user.id, "encrypted_snapshot"]) {
			assert.ok(!request.postData().includes(secret));
		}
		if (body.action === "prepare") assert.equal(request.headers().authorization, "Bearer " + original);
		if (outcome === "unavailable") return route.fulfill({ status: 404, headers, json: {} });
		const result = await handleDeleteAccount(new Request(url, {
			method: "POST", headers: request.headers(), body: request.postData(),
		}), config, auth);
		return route.fulfill({ status: result.status, json: await result.json(), headers });
	};
	await context.route(endpoint + "/**", verificationRoute);
	await useFixture(context, verificationRoute);

	async function start() {
		await button(page, "Delete account").click();
		const verify = button(page, "Verify with Google");
		const input = field(page, "Type DELETE to continue");
		assert.equal(await input.inputValue(), "");
		for (const typo of ["delete", "DELETE ", "DELET"]) {
			await input.fill(typo);
			assert.ok(await verify.isDisabled());
		}
		await input.fill("DELETE");
		await verify.click();
	}
	const keys = () => page.evaluate(async () => {
		const db = await new Promise(resolve => {
			const open = indexedDB.open("LinkVault");
			open.onsuccess = () => resolve(open.result);
		});
		const req = db.transaction("vaults").objectStore("vaults").getAllKeys();
		const result = await new Promise(resolve => { req.onsuccess = () => resolve(req.result); });
		db.close();
		return result;
	});
	await page.getByRole("button", { name: /^Cloud vault/ }).click();
	outcome = "unavailable";
	await start();
	await page.getByText(/Account deletion is unavailable/).waitFor();
	await button(page, "Cancel").click();
	await button(page, "Lock vault").click();
	await button(page, "Unlock cloud vault").waitFor();
	outcome = "cancel";
	await start();
	await page.getByText(/Verification was cancelled/).waitFor();
	outcome = "wrong";
	await start();
	await page.getByText(/didn’t match this account/).waitFor();
	await page.getByText(user.email, { exact: true }).waitFor();
	assert.equal((await context.cookies()).find(c => c.name === "__Host-lv-access").value, original);
	outcome = "verified";
	await start();
	const final = button(page, "Delete permanently");
	await final.waitFor();
	assert.equal(attempts, 0);
	assert.equal(await page.evaluate(() => Object.keys(sessionStorage).some(k => k.startsWith("linkvault:delete:"))), false);
	assert.ok(await page.evaluate(() => !JSON.stringify(localStorage).includes("disposable-verification")));
	await button(page, "Cancel").click();
	await page.reload();
	await button(page, "Unlock cloud vault").waitFor();
	assert.equal(await final.count(), 0);
	assert.equal(attempts, 0);

	outcome = "failed";
	await start();
	await final.click();
	await page.getByText(/Couldn’t confirm deletion/).waitFor();
	assert.equal(attempts, 1);
	assert.ok((await keys()).includes("cloud:" + user.id));
	await button(page, "Close").click();
	const sibling = await context.newPage();
	await sibling.goto(origin + "/#login");
	await button(sibling, "Unlock cloud vault").waitFor();
	outcome = "success";
	await start();
	await final.click();
	await page.getByText(/LinkVault account and cloud vault deleted/).waitFor();
	await button(sibling, "Continue with Google").waitFor();
	assert.equal(attempts, 2);
	assert.ok(deleted);
	assert.deepEqual(await keys(), ["currentVault"]);
	assert.equal(await page.evaluate(key => localStorage.getItem(key), "linkvault:cloud:" + user.id), null);
	await field(page, "Passphrase").fill(phrase);
	await button(page, "Unlock vault").click();
	await button(page, "Edit " + title).waitFor();
	console.log("Verified DELETE gate, fresh Google PKCE, wrong account, cancel, service failure, isolated cleanup and cross-tab sign-out.");
}
