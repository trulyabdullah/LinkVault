import { useFixture } from "./fixtureApi.js";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

// The real browser client talks only to this intercepted test project.
const endpoint = "https://linkvault-test.supabase.co";
const user = { id: "242ac3b3-c768-4eaa-b4cc-14e5630723cc", email: "reader@example.test" };
const phrase = "example browser vault phrase";
const button = (page, name) => page.getByRole("button", { name, exact: true });

export async function checkAccounts(browser, origin) {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
	context.setDefaultTimeout(9000);
	const errors = [];
	const calls = [];
	let challenge;
	let cancel = true;
	context.on("page", tab => tab.on("pageerror", error => errors.push(error.message)));
	const intercept = async route => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.origin === origin) return route.continue();
		if (url.origin !== endpoint || (request.postData() ?? "").includes(phrase)) {
			errors.push("Unexpected external request");
			return route.abort();
		}
		const headers = { "access-control-allow-origin": origin, "access-control-allow-headers": "*",
			"access-control-allow-methods": "GET, POST, OPTIONS" };
		if (request.method() === "OPTIONS") return route.fulfill({ status: 200, headers });
		const params = url.searchParams;
		calls.push(url.pathname);
		if (url.pathname === "/auth/v1/authorize") {
			assert.equal(params.get("provider"), "google");
			assert.equal(params.get("redirect_to"), origin + "/");
			assert.equal(params.get("code_challenge_method")?.toLowerCase(), "s256");
			challenge = params.get("code_challenge");
			const result = cancel ? "error=access_denied&error_description=test-detail" : "code=fixture-code";
			return route.fulfill({ status: 302, headers: { location: origin + "/?" + result } });
		}
		if (url.pathname === "/auth/v1/token") {
			assert.equal(params.get("grant_type"), "pkce");
			const data = request.postDataJSON();
			assert.equal(data.auth_code, "fixture-code");
			assert.equal(createHash("sha256").update(data.code_verifier).digest("base64url"), challenge);
			const payload = Buffer.from(JSON.stringify({
				sub: user.id, role: "authenticated", session_id: "original-session",
				exp: Math.floor(Date.now() / 1000) + 3600,
			})).toString("base64url");
			return route.fulfill({ headers, json: {
				access_token: "e30." + payload + ".ZmFrZQ", token_type: "bearer",
				expires_in: 3600, refresh_token: "fixture-refresh", user,
			} });
		}
		if (url.pathname === "/auth/v1/logout") {
			assert.equal(params.get("scope"), "local");
			return route.fulfill({ status: 204, headers });
		}
		errors.push("Unexpected auth call");
		return route.abort();
	};
	await context.route("**/*", intercept);
	await useFixture(context, intercept, user);

	try {
		const page = await context.newPage();
		await page.goto(origin);
		const menu = button(page, "Navigation menu");
		await menu.click();
		await page.getByRole("link", { name: "Security", exact: true }).click();
		assert.equal(await menu.getAttribute("aria-expanded"), "false");
		await page.goBack();
		await page.getByRole("link", { name: "Log in" }).click();
		await page.getByRole("heading", { name: "Log in to LinkVault" }).waitFor();
		await page.getByRole("link", { name: "Create your vault" }).click();
		await button(page, "Create vault").waitFor();
		await page.goBack();
		await page.getByRole("heading", { name: "Log in to LinkVault" }).waitFor();
		const signIn = button(page, "Continue with Google");
		await signIn.waitFor();
		if (process.env.VAULT_SCREENSHOTS) {
			await page.screenshot({ path: resolve(process.env.VAULT_SCREENSHOTS, "account.png"), fullPage: true });
		}
		async function signInAsAdult() {
			await signIn.click();
			await page.getByLabel("Age range").selectOption("adult");
			await page.getByRole("checkbox", { name: /I agree/ }).check();
			await button(page, "Go to Google").click();
		}
		await signIn.click();
		await page.getByLabel("Age range").selectOption("child");
		assert.ok(await button(page, "Go to Google").isDisabled());
		await page.getByLabel("Age range").selectOption("teen");
		await page.getByLabel("Where do you live?").selectOption("india");
		assert.ok(await button(page, "Go to Google").isDisabled());
		await button(page, "Cancel").click();
		assert.deepEqual(calls, []);
		await signInAsAdult();
		await page.getByText(/sign-in didn’t finish/).waitFor();
		assert.equal(page.url(), origin + "/#login");
		assert.ok(!(await page.locator("body").innerText()).includes("test-detail"));
		cancel = false;
		await signInAsAdult();
		await page.getByText(user.email).waitFor();
		assert.equal(page.url(), origin + "/#login");
		await page.reload();
		await page.getByText(user.email).waitFor();
		const signedInState = await context.storageState();
		assert.equal(signedInState.cookies.length, 2);
		assert.ok(signedInState.cookies.every(c => c.httpOnly && c.secure && c.sameSite === "Lax"));
		assert.equal(await page.evaluate(() => document.cookie), "");
		assert.ok(!JSON.stringify(signedInState.origins).includes("fixture-refresh"));
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		await page.getByLabel("Passphrase", { exact: true }).fill(phrase);
		await page.getByLabel("Confirm passphrase", { exact: true }).fill(phrase);
		await page.getByLabel("Set up a recovery key").uncheck();
		await button(page, "Create vault").click();
		await button(page, "Lock vault").waitFor();
		const secondTab = await context.newPage();
		await secondTab.goto(origin + "/#login");
		await secondTab.getByText(user.email).waitFor();
		await button(secondTab, "Unlock vault").waitFor();
		await button(secondTab, "Sign out").click();
		await button(secondTab, "Continue with Google").waitFor();
		await button(page, "Unlock vault").waitFor();
		await signIn.waitFor();
		await page.getByLabel("Passphrase", { exact: true }).fill(phrase);
		await button(page, "Unlock vault").click();
		await button(page, "Lock vault").waitFor();
		assert.deepEqual(calls, ["/auth/v1/authorize", "/auth/v1/authorize", "/auth/v1/token", "/auth/v1/logout"]);
		assert.deepEqual(errors, []);
		console.log("Verified simulated Google cancellation, PKCE, session restoration, sign-out, cross-tab lock and local vault independence.");
		return { signedInState, user, endpoint };
	} finally {
		await context.close();
	}
}
