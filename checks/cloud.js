import assert from "node:assert/strict";
import { resolve } from "node:path";
import { once } from "node:events";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, label) => page.getByLabel(label, { exact: true });
const phrase = "a cloud test phrase for LinkVault";
const replacement = "a second cloud test phrase";
const title = "Private research collection";
const bookmarkUrl = "https://github.com/cloud/example";
const synced = page => button(page, "Cloud sync · Synced").waitFor();

async function screenshot(page, name) {
	if (process.env.VAULT_SCREENSHOTS) {
		await page.screenshot({ path: resolve(process.env.VAULT_SCREENSHOTS, name + ".png"), fullPage: true });
	}
}

async function settings(page, cloud = true) {
	if (page.viewportSize().width <= 800) await button(page, "Open navigation").click();
	await page.getByRole("button", { name: cloud ? /^Cloud vault/ : /^Local vault/ }).click();
}

async function unlock(page, value = phrase, cloud = true) {
	await field(page, "Passphrase").fill(value);
	await button(page, cloud ? "Unlock cloud vault" : "Unlock vault").click();
}

async function create(page, cloud = false) {
	await field(page, "Passphrase").fill(phrase);
	await field(page, "Confirm passphrase").fill(phrase);
	await field(page, "Set up a recovery key").uncheck();
	await button(page, cloud ? "Create cloud vault" : "Create vault").click();
	await button(page, "Lock vault").waitFor();
}

// Run the production app with a test account from the simulated OAuth flow.
// The only remote origin allowed here is an intercepted, fictional Supabase project.
export async function checkCloud(browser, origin, { signedInState, user, endpoint }) {
	let row = null;
	let downloads = 0;
	let writes = 0;
	const errors = [];
	const contexts = [];
	async function device(width) {
		const context = await browser.newContext({ viewport: { width, height: 850 }, storageState: signedInState });
		contexts.push(context);
		context.setDefaultTimeout(10000);
		const device = { offline: false, dropResponse: false, corrupt: false };
		const page = await context.newPage();
		page.on("pageerror", error => errors.push(error.message));
		await context.route("**/*", async route => {
			const request = route.request();
			const url = new URL(request.url());
			if (url.origin === origin) return route.continue();
			const headers = { "access-control-allow-origin": origin, "access-control-allow-headers": "*",
				"access-control-allow-methods": "GET, POST, PATCH, OPTIONS" };
			if (request.method() === "OPTIONS") return route.fulfill({ status: 200, headers });
			if (url.origin !== endpoint || url.pathname !== "/rest/v1/vaults") {
				errors.push("Unexpected external request");
				return route.abort();
			}
			if (device.offline) return route.abort("internetdisconnected");
			const reply = (json, status = 200) => route.fulfill({ status, headers, json });
			const params = url.searchParams;
			assert.ok(request.headers().authorization?.startsWith("Bearer e30."));
			if (request.method() !== "POST") assert.equal(params.get("owner_id"), "eq." + user.id);
			const includePayload = params.get("select").includes("encrypted_snapshot");
			if (request.method() === "GET") {
				if (!row) return reply([]);
				const { encrypted_snapshot, ...metadata } = row;
				if (!includePayload) return reply([metadata]);
				downloads++;
				return reply([{ ...metadata, encrypted_snapshot: device.corrupt ? "\\xff0" : encrypted_snapshot }]);
			}
			assert.equal(includePayload, false);
			const payload = request.postDataJSON();
			assert.deepEqual(Object.keys(payload), ["encrypted_snapshot"]);
			assert.ok(/^\\x[0-9a-f]+$/.test(payload.encrypted_snapshot));
			const bytes = Buffer.from(payload.encrypted_snapshot.slice(2), "hex");
			assert.match(bytes.subarray(0, 12).toString(), /^LinkVault\/[12]\n$/);
			for (const secret of [phrase, title, bookmarkUrl, replacement, "github.com"]) assert.ok(!bytes.includes(secret));
			if (request.method() === "POST") {
				if (row) return reply({ code: "23505", message: "Duplicate key" }, 409);
			} else {
				assert.equal(request.method(), "PATCH");
				if (params.get("revision") !== "eq." + row?.revision) return reply([]);
			}
			writes++;
			const metadata = { owner_id: user.id, revision: (row?.revision ?? 0) + 1, updated_at: new Date().toISOString() };
			row = { ...metadata, ...payload };
			if (device.dropResponse) {
				device.dropResponse = false;
				return route.abort("connectionclosed");
			}
			return reply([metadata], request.method() === "POST" ? 201 : 200);
		});
		await page.goto(origin);
		await page.getByText(user.email).waitFor();
		return Object.assign(device, { page });
	}

	try {
		const laptop = await device(1300);
		const first = laptop.page;
		await create(first);
		await button(first, "Add link").first().click();
		await field(first, "Link").fill(bookmarkUrl);
		await field(first, "Title").fill(title);
		await button(first, "Save link").click();
		await button(first, "Favorite " + title).waitFor();
		assert.equal(row, null);
		await settings(first, false);
		await button(first, "Copy to cloud").click();
		await screenshot(first, "copy-cloud");
		await button(first, "Cancel").click();
		assert.equal(row, null);
		await settings(first, false);
		await button(first, "Copy to cloud").click();
		await button(first, "Upload and switch").click();
		await button(first, "Unlock cloud vault").waitFor();
		assert.equal(row.revision, 1);
		await screenshot(first, "unlock-cloud");
		await unlock(first);
		await synced(first);
		await button(first, "Favorite " + title).waitFor();
		await screenshot(first, "cloud-dashboard");
		const phone = await device(375);
		const second = phone.page;
		await button(second, "Cloud vault").click();
		await button(second, "Unlock cloud vault").waitFor();
		await screenshot(second, "phone-cloud");
		await unlock(second, "wrong credentials");
		await second.locator("form").getByRole("alert").waitFor();
		await unlock(second);
		await synced(second);
		await button(second, "Favorite " + title).waitFor();
		await screenshot(second, "phone-synced");
		assert.ok(await second.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		const initialReads = downloads;
		await button(first, "Favorite " + title).click();
		await first.locator("article .star[aria-pressed=true]").waitFor();
		await synced(first);
		assert.equal(row.revision, 2);
		await first.reload();
		await button(first, "Unlock cloud vault").waitFor();
		await unlock(first);
		await synced(first);
		assert.equal(downloads, initialReads);
		console.log("Verified opt-in upload, encrypted bytes, second-device unlock, automatic updates and cache reuse.");

		// The phone has an older revision. It must retain its local draft.
		await button(second, "Edit " + title).click();
		await field(second, "Title").fill("Phone draft");
		await button(second, "Save changes").click();
		await button(second, "Resolve").waitFor();
		assert.equal(row.revision, 2);
		await second.reload();
		await button(second, "Unlock cloud vault").waitFor();
		await unlock(second);
		await button(second, "Edit Phone draft").waitFor();
		await button(second, "Resolve").click();
		await screenshot(second, "cloud-conflict");
		await field(second, "Cloud passphrase").fill("incorrect phrase");
		await button(second, "Use cloud version").click();
		await second.getByRole("dialog").getByRole("alert").waitFor();
		await field(second, "Cloud passphrase").fill(phrase);
		await button(second, "Use cloud version").click();
		await button(second, "Edit " + title).waitFor();
		await second.locator("article .star[aria-pressed=true]").waitFor();
		assert.equal(row.revision, 2);

		phone.offline = true;
		await button(second, "Favorite " + title).click();
		await button(second, "Cloud sync · Sync pending").waitFor();
		assert.equal(row.revision, 2);
		await second.reload();
		await button(second, "Unlock cloud vault").waitFor();
		await unlock(second);
		await second.locator("article .star[aria-pressed=false]").waitFor();
		await button(second, "Cloud sync · Sync pending").waitFor();
		phone.offline = false;
		await second.evaluate(() => window.dispatchEvent(new Event("online")));
		await synced(second);
		assert.equal(row.revision, 3);
		phone.dropResponse = true;
		await button(second, "Favorite " + title).click();
		await button(second, "Cloud sync · Sync pending").waitFor();
		await button(second, "View sync").click();
		await button(second, "Sync now").click();
		await second.getByRole("dialog").getByText("Synced", { exact: true }).waitFor();
		await button(second, "Close dialog").click();
		assert.equal(row.revision, 4);
		console.log("Verified competing edits, conflict recovery, offline reload and recovery from a dropped acknowledgement.");

		await settings(second);
		await button(second, "Change passphrase").click();
		await field(second, "Current passphrase").fill(phrase);
		await field(second, "New passphrase").fill(replacement);
		await field(second, "Confirm new passphrase").fill(replacement);
		await button(second, "Change passphrase").click();
		await second.getByText("Passphrase changed", { exact: true }).waitFor();
		assert.equal(row.revision, 5);
		await first.reload();
		await button(first, "Unlock cloud vault").waitFor();
		await unlock(first);
		await first.locator("form").getByRole("alert").waitFor();
		await unlock(first, replacement);
		await synced(first);
		await button(first, "Lock vault").click();
		await button(first, "This browser").click();
		await unlock(first, phrase, false);
		await first.locator("article .star[aria-pressed=false]").waitFor();
		await settings(first, false);
		await button(first, "Copy to cloud").click();
		await button(first, "Upload and switch").click();
		await first.getByText("Cloud vault already exists").waitFor();
		assert.equal(writes, 5);

		const fresh = await device(390);
		fresh.corrupt = true;
		await button(fresh.page, "Cloud vault").click();
		await fresh.page.getByText(/damaged or uses an unsupported format/).waitFor();
		assert.equal(await button(fresh.page, "Create cloud vault").count(), 0);
		fresh.corrupt = false;
		await button(fresh.page, "Try again").click();
		await button(fresh.page, "Unlock cloud vault").waitFor();
		await unlock(fresh.page, replacement);
		await synced(fresh.page);
		await button(fresh.page, "Edit " + title).waitFor();
		row = null;
		const empty = await device(375);
		await button(empty.page, "Cloud vault").click();
		await create(empty.page, true);
		await synced(empty.page);
		assert.equal(row.revision, 1);
		assert.deepEqual(errors, []);
		console.log("Verified cloud passphrase change, separate local vault, duplicate protection, invalid responses and fresh creation.");
	} finally {
		for (const context of contexts) await context.close();
	}
}
