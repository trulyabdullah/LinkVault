import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile, readdir } from "node:fs/promises";
import "fake-indexeddb/auto";
import { handleAccount } from "../functions/api/linkvault.ts";
import { eligible, policyVersion } from "../src/services/eligibility.ts";
import { saveBookmark, findBookmarkByURL } from "../src/services/bookmarkService.ts";
import { changeRule, saveName } from "../src/services/organize.ts";
import { createVault } from "../src/types/vault.ts";
import { isVault } from "../src/services/vaultValidation.ts";
import { fetchPreview, videoId, savePreview, loadPreview, cleanPreviews } from "../src/services/previews.ts";

const env = { NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture" };
const origin = "https://linkvault.example";
const ownerId = "242ac3b3-c768-4eaa-b4cc-14e5630723cc";
function api(input, headers = {}, upstream = () => { throw Error("Unexpected network"); }) {
	return handleAccount(new Request(origin + "/api/linkvault", {
		method: "POST", headers: { "x-linkvault": "1", "content-type": "application/json", origin, ...headers },
		body: JSON.stringify(input),
	}), env, upstream);
}

test("account creation checks eligibility, consent version, origin, JSON and custom header", async () => {
	for (const age of ["child", "", "unknown"]) assert.equal(eligible(age, "other", true), false);
	assert.ok(!eligible("teen", "india", true));
	assert.ok(!eligible("teen", "other", false));
	assert.ok(eligible("teen", "other", true));
	assert.ok(eligible("adult", "", false));
	const req = { action: "start", eligible: true, terms: policyVersion };
	for (const headers of [{ origin: "null" }, { origin: "https://other.example" }, { "sec-fetch-site": "cross-site" },
		{ "content-type": "text/plain" }, { "x-linkvault": "" }]) assert.equal((await api(req, headers)).status, 403);
	for (const patch of [{ eligible: false }, { eligible: "yes" }, { terms: "old" }])
		assert.equal((await api({ ...req, ...patch })).status, 403);
	const response = await api(req);
	assert.equal(response.status, 200);
	assert.match(response.headers.get("set-cookie"), /__Host-lv-flow=login\..*Secure; HttpOnly; SameSite=Lax; Max-Age=300/);
	assert.equal((await api({ action: "callback", code: "no-verifier" })).status, 400);
	assert.equal((await api({ action: "delete", ownerId })).status, 401);
});

test("Google callback uses a Pages-compatible token exchange and refuses redirects", async () => {
	const begin = () => api({ action: "start", eligible: true, terms: policyVersion });
	const callback = async (result) => {
		const start = await begin();
		const cookie = start.headers.get("set-cookie").split(";")[0];
		const calls = [];
		const response = await api({ action: "callback", code: "test-code" }, { cookie }, async (url, init) => {
			calls.push({ url, method: init.method, redirect: init.redirect });
			return result;
		});
		assert.deepEqual(calls, [{
			url: env.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1/token?grant_type=pkce",
			method: "POST", redirect: "manual",
		}]);
		return response;
	};
	const ok = await callback(Response.json({ user: { id: ownerId }, access_token: "access", refresh_token: "refresh" }));
	assert.deepEqual(await ok.json(), { signedIn: true });
	assert.match(ok.headers.get("set-cookie"), /__Host-lv-access=access/);
	const blocked = await callback(Response.redirect("https://other.invalid/", 307));
	assert.equal(blocked.status, 503);
	assert.equal(blocked.headers.has("location"), false);
	assert.doesNotMatch(blocked.headers.get("set-cookie"), /__Host-lv-(access|refresh)=/);
});

test("refresh stays in cookies and matching identity is required for writes", async () => {
	const calls = [];
	const send = async (url, init) => {
		calls.push(url);
		if (url.includes("grant_type=refresh_token")) {
			assert.equal(JSON.parse(init.body).refresh_token, "old-refresh");
			return Response.json({ user: { id: ownerId }, access_token: "fresh-access", refresh_token: "new-refresh" });
		}
		if (url.endsWith("/user")) return init.headers.Authorization === "Bearer fresh-access"
			? Response.json({ id: ownerId }) : new Response(null, { status: 401 });
		throw Error("Unexpected upstream request");
	};
	const cookie = "__Host-lv-access=expired; __Host-lv-refresh=old-refresh";
	const response = await api({ action: "session" }, { cookie }, send);
	assert.equal(response.status, 200);
	assert.deepEqual(await response.json(), { user: { id: ownerId } });
	assert.deepEqual(response.headers.getSetCookie().map(c => c.split(";")[0]),
		["__Host-lv-access=fresh-access", "__Host-lv-refresh=new-refresh"]);
	assert.match(response.headers.get("cache-control"), /no-store/);
	const other = { cookie: "__Host-lv-access=fresh-access" };
	assert.equal((await api({ action: "create", ownerId: "another" }, other, send)).status, 403);
	assert.equal((await api({ action: "delete", ownerId, confirmation: "DELETE" }, other, send)).status, 403);
	assert.equal((await api({ action: "update", ownerId, snapshot: "plain", revision: 1 }, other, send)).status, 400);
	assert.equal(calls.length, 6);
});

test("privacy regression guard covers third-party tracking, fonts, campaigns, billing and uploads", async () => {
	const sources = [];
	for (const root of ["src", "functions", "server", "supabase/functions"]) {
		for (const file of await readdir(root, { recursive: true })) if (/\.(tsx?|js|css)$/.test(file))
			sources.push(await readFile(root + "/" + file, "utf8"));
	}
	const code = sources.join("\n") + await readFile("package.json", "utf8");
	assert.match(code, /@fontsource-variable\/dm-sans/);
	for (const risk of [/fonts\.(googleapis|gstatic)\.com|next\/font\/google/i,
		/hotjar|clarity\.ms|fullstory|rrweb|posthog|@sentry|googletagmanager|mixpanel|sendBeacon/i,
		/sendgrid|mailchimp|nodemailer|resend\.emails|list-unsubscribe|mailgun/i,
		/stripe|paddle\.js|razorpay|checkout\.sessions|braintree/i,
		/\.storage\.from\(|\/storage\/v1\/object|createSignedUploadUrl/]) assert.doesNotMatch(code, risk);
});

test("website rules apply prospectively and original URLs survive conservative comparison", () => {
	const url = "https://WWW.YouTube.com:443/watch?v=M7lc1UVf-VE&t=12#part";
	const saved = saveBookmark(createVault(), { url });
	assert.equal(saved.bookmark.originalUrl, url);
	assert.ok(findBookmarkByURL(saved.vault, "https://www.youtube.com/watch?v=M7lc1UVf-VE&t=12#part"));
	for (const suffix of [url.replace("12", "13"), url.replace("part", "other"), url.replace("M7", "M8"), url + "2"])
		assert.equal(findBookmarkByURL(saved.vault, suffix), null);
	const v = saveName(saved.vault, "folders", "Later");
	const next = changeRule(v, "platform:YouTube", v.folders[1].id);
	assert.equal(next.bookmarks[0].folderId, v.folders[0].id);
	assert.equal(saveBookmark(next, { url: url + "2" }).bookmark.folderId, v.folders[1].id);
	assert.ok(isVault(next));
	assert.equal(changeRule(next, "platform:YouTube", "").rules.length, 0);
	assert.throws(() => changeRule(v, "platform:YouTube", "missing"));
	assert.ok(!isVault({ ...v, bookmarks: [{ ...saved.bookmark, originalUrl: "javascript:alert(1)" }] }));
});

test("previews restrict hosts, strip tracking, omit credentials and ignore provider HTML", async t => {
	const id = "M7lc1UVf-VE";
	for (const url of ["https://youtu.be/" + id, "https://m.youtube.com/shorts/" + id, "https://www.youtube.com/watch?v=" + id])
		assert.equal(videoId(url), id);
	for (const url of ["https://youtube.com.example/watch?v=" + id, "https://youtu.be/foo", "https://youtube.com/@username"])
		assert.equal(videoId(url), null);
	let calls = 0;
	t.mock.method(globalThis, "fetch", async (url, opts) => {
		calls++;
		assert.equal(opts.credentials, "omit");
		assert.equal(opts.redirect, "error");
		assert.equal(opts.referrerPolicy, "no-referrer");
		assert.equal(new URL(url).searchParams.get("url"), "https://www.youtube.com/watch?v=" + id);
		return Response.json({ title: "Video", author_name: "Author", type: "video",
			html: "<script>bad</script>", thumbnail_url: "https://example.org/image.jpg" });
	});
	const signal = new AbortController().signal;
	assert.equal(await fetchPreview("https://example.org", signal), null);
	const preview = await fetchPreview("https://youtu.be/" + id + "?utm=secret", signal);
	assert.deepEqual(preview, { title: "Video", author: "Author", description: "" });
	assert.equal(calls, 1);
});

test("encrypted device previews are bounded, scoped, removable and unreadable with another vault key", async () => {
	const makeKey = () => crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
	const key = await makeKey();
	const preview = { title: "Sample", author: "Person", description: "" };
	const first = await savePreview("local", key, preview);
	assert.deepEqual(await loadPreview("local", first, key), preview);
	assert.equal(await loadPreview(ownerId, first, key), null);
	await assert.rejects(loadPreview("local", first, await makeKey()));
	let last;
	for (let i = 0; i < 32; i++) {
		if (i === 0) await new Promise(resolve => setTimeout(resolve, 4));
		last = await savePreview("local", key, preview);
	}
	assert.equal(await loadPreview("local", first, key), null);
	await cleanPreviews("local");
	assert.equal(await loadPreview("local", last, key), null);
});
