import assert from "node:assert/strict";
import { createWrappedVaultKey, unlockVaultKey } from "../src/services/keyWrapping.ts";
import { encryptVault } from "../src/services/vaultCrypto.ts";
import { createVaultBackup } from "../src/services/vaultBackup.ts";
import { exampleVault } from "../src/app/examples.ts";

const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const phrase = "sample only large vault test";
const id = "M7lc1UVf-VE";

async function makeSample() {
	const base = exampleVault();
	const video = base.bookmarks.find(bookmark => bookmark.platform === "YouTube");
	const bookmarks = Array.from({ length: 5000 }, (_, index) => ({
		...video, title: "Sample " + index, id: "b-" + index,
		url: "https://www.youtube.com/watch?v=" + id + "&t=" + index + (index === 2 ? "&long=" + "x".repeat(8000) : ""),
		notes: "Never transmit this test note. ".repeat(5),
		tagIds: index % 2 ? ["example-Design"] : ["example-Design", "example-Development"],
	}));
	const wrappedVaultKey = await createWrappedVaultKey(phrase);
	const key = await unlockVaultKey(phrase, wrappedVaultKey);
	const encryptedVault = await encryptVault({ ...base, bookmarks }, key);
	return Buffer.from(await createVaultBackup({ wrappedVaultKey, encryptedVault }).arrayBuffer());
}

export async function checkPrivacy(browser, origin) {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
	context.setDefaultTimeout(10000);
	const errors = [], previews = [];
	const page = await context.newPage();
	const jpeg = Buffer.from(await page.evaluate(() => {
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = 2;
		return canvas.toDataURL("image/jpeg").split(",")[1];
	}), "base64");
	page.on("pageerror", error => errors.push(error.message));
	page.on("console", event => {
		if (/Never transmit|sample only large|Content Security Policy/i.test(event.text())) errors.push("Sensitive log or CSP error");
	});
	await context.route("**/*", async route => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.origin === origin) {
			if ((request.postData() ?? "").includes(phrase)) errors.push("Passphrase sent");
			return route.continue();
		}
		previews.push(url.href);
		assert.equal(request.headers().referer, undefined);
		assert.equal(request.headers().cookie, undefined);
		const headers = { "Access-Control-Allow-Origin": "*" };
		if (url.origin === "https://www.youtube.com" && url.pathname === "/oembed") {
			assert.equal(url.searchParams.get("url"), "https://www.youtube.com/watch?v=" + id);
			return route.fulfill({ headers, json: { type: "video", title: "Fixture clip", author_name: "Fixture author",
				thumbnail_url: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg", html: "<script>bad()</script>" } });
		}
		if (url.href === "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg") {
			return route.fulfill({ headers, contentType: "image/jpeg", body: jpeg });
		}
		errors.push("Unexpected external request");
		return route.abort();
	});
	try {
		for (const path of ["/privacy", "/terms", "/copyright"]) {
			await page.goto(origin + path);
			assert.ok(await page.locator("h1").isVisible());
			assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		}
		await page.goto(origin + "/#login");
		await button(page, "Got it").click();
		await button(page, "Cookies").click();
		await button(page, "Got it").waitFor();
		assert.equal((await context.cookies()).length, 0);
		const sample = await makeSample();
		await button(page, "Restore backup").click();
		await field(page, "Backup file").setInputFiles({ name: "sample.linkvault", mimeType: "application/octet-stream", buffer: sample });
		await field(page, "Backup passphrase").fill(phrase);
		const start = Date.now();
		await button(page, "Verify backup").click();
		await button(page, "Restore vault").click();
		await button(page, "Show more").waitFor();
		const duration = Date.now() - start;
		assert.equal(await page.locator("article").count(), 100);
		await button(page, "Open navigation").click();
		const drawer = page.getByRole("dialog");
		await button(drawer, "Folders").press("Enter");
		assert.equal(await button(drawer, "Folders").getAttribute("aria-expanded"), "false");
		assert.ok(await button(drawer, "New folder").isVisible());
		assert.equal(await button(drawer, "Tags").getAttribute("aria-expanded"), "true");
		await drawer.locator("button.nav-row").filter({ hasText: "Design" }).click();
		await button(page, "Open navigation").click();
		await drawer.locator("button.nav-row").filter({ hasText: "Development" }).click();
		await page.locator(".heading .count").filter({ hasText: "2500" }).waitFor();
		await field(page, "Search bookmarks").fill("Sample 4999");
		await page.getByText("No matching bookmarks").waitFor();
		await field(page, "Search bookmarks").fill("Sample 4998");
		await button(page, "Edit Sample 4998").waitFor();
		assert.equal(await page.locator("article").count(), 1);
		assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		const quota = await page.evaluate(async () => (await navigator.storage.estimate()).quota);
		console.log("5,000-link encrypted restore on a phone viewport", { bytes: sample.length, duration, quota });
		await page.setViewportSize({ width: 1280, height: 850 });
		await button(page, "Tags").press("Space");
		assert.equal(await page.locator("article").count(), 1);
		await button(page, "Settings").click();
		const settings = page.getByRole("dialog");
		assert.equal(await settings.getByRole("combobox", { name: "Link previews" }).inputValue(), "ask");
		await settings.getByRole("combobox", { name: "Link previews" }).selectOption("always");
		await settings.getByRole("combobox", { name: "YouTube", exact: true }).selectOption({ label: "GitHub" });
		await button(page, "Save settings").click();
		await button(page, "Edit Sample 4998").click();
		const toggle = page.getByRole("checkbox", { name: "Fetch link preview" });
		assert.equal(await toggle.isChecked(), false);
		assert.equal(await page.getByRole("combobox", { name: "Folder", exact: true }).inputValue(), "example-YouTube");
		await button(page, "Cancel").click();
		await button(page, "Add link").first().click();
		await field(page, "Link").fill("https://youtu.be/" + id + "?private=secret");
		await page.getByText(/Saves to GitHub/).waitFor();
		assert.equal(await toggle.isChecked(), true);
		await toggle.uncheck();
		await field(page, "Link").fill("https://youtu.be/" + id + "?private=changed");
		assert.equal(await toggle.isChecked(), true);
		await field(page, "Title").fill("My own title");
		assert.deepEqual(previews, []);
		await button(page, "Save link").click();
		await page.getByText(/Fixture clip/).waitFor();
		await page.locator(".preview-img").evaluate(image => image.decode());
		await button(page, "Edit My own title").waitFor();
		assert.equal(previews.length, 2);
		await page.reload();
		await field(page, "Passphrase").fill(phrase);
		await button(page, "Unlock vault").click();
		await page.getByText(/Fixture clip/).waitFor();
		await button(page, "Edit My own title").click();
		await toggle.uncheck();
		await button(page, "Save changes").click();
		await page.getByText(/Fixture clip/).waitFor({ state: "hidden" });
		await button(page, "Edit My own title").waitFor();
		assert.equal(previews.length, 2);
		assert.deepEqual(errors, []);
		console.log("Verified policies, cookie notice, tags, site rules, explicit preview traffic, encrypted reload and removal.");
	} finally { await context.close(); }
}
