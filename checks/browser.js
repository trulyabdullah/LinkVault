// Run after npm run build. Each run gets a new browser context and a new local origin.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright-core";

const root = resolve("out");
const types = {
	".html": "text/html", ".css": "text/css", ".js": "text/javascript",
	".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain",
};
const server = createServer(async (request, response) => {
	try {
		const path = new URL(request.url, "http://localhost").pathname;
		const file = resolve(root, path === "/" ? "index.html" : decodeURIComponent(path.slice(1)));
		if (!file.startsWith(root + sep) || !types[extname(file)]) throw new Error();
		const contents = await readFile(file);
		response.writeHead(200, { "Content-Type": types[extname(file)] }).end(contents);
	} catch {
		response.writeHead(404).end();
	}
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const phrase = "a sample phrase for local browser checks";
const title = "Private practice bookmark";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const notes = page => page.getByRole("textbox", { name: "Notes" });
const screenshot = async (page, name) => {
	if (process.env.VAULT_SCREENSHOTS) {
		await page.screenshot({ path: resolve(process.env.VAULT_SCREENSHOTS, name + ".png"), fullPage: true });
	}
};

async function unlock(page, input = phrase) {
	await page.getByRole("heading", { name: "Unlock your vault" }).waitFor();
	await field(page, "Passphrase").fill(input);
	await button(page, "Unlock vault").click();
}

async function checkBackups(page, browser) {
	await page.getByRole("button", { name: /Local vault/ }).click();
	await screenshot(page, "backups");
	const downloading = page.waitForEvent("download");
	await button(page, "Download backup").click();
	const download = await downloading;
	const name = download.suggestedFilename();
	assert.match(name, /^LinkVault-.*\.linkvault$/);
	const buffer = await readFile(await download.path());
	assert.equal(buffer.subarray(0, 12).toString(), "LinkVault/1\n");
	for (const secret of [phrase, title, "Distinctive test note", "github.com"]) assert.ok(!buffer.includes(secret));
	await button(page, "Close dialog").click();

	// A new browser context has no IndexedDB records or shared passphrase state.
	const destination = await browser.newContext({ viewport: { width: 390, height: 844 } });
	destination.setDefaultTimeout(10000);
	const restored = await destination.newPage();
	const problems = [];
	restored.on("pageerror", error => problems.push(error.message));
	restored.on("request", request => {
		if (!request.url().startsWith(origin + "/") || request.method() !== "GET") problems.push("Unexpected request");
	});
	const dialog = restored.getByRole("dialog");
	async function verify(data, input = phrase) {
		await field(restored, "Backup file").setInputFiles({ name, mimeType: "application/octet-stream", buffer: data });
		await field(restored, "Backup passphrase").fill(input);
		await button(restored, "Verify backup").click();
	}
	async function previewReplacement() {
		await button(restored, "Open navigation").click();
		await restored.getByRole("button", { name: /Local vault/ }).click();
		await button(restored, "Restore backup").click();
		await verify(buffer);
		await button(restored, "Replace vault").waitFor();
	}

	await restored.goto(origin);
	await button(restored, "Restore backup").click();
	await screenshot(restored, "restore");
	await verify(buffer.subarray(0, 12));
	await dialog.getByRole("alert").filter({ hasText: "incomplete" }).waitFor();
	await verify(buffer, "wrong passphrase");
	await dialog.getByRole("alert").filter({ hasText: "Couldn’t verify" }).waitFor();
	const damaged = Buffer.from(buffer);
	damaged[damaged.length - 1] ^= 1;
	await verify(damaged);
	await dialog.getByRole("alert").filter({ hasText: "Couldn’t verify" }).waitFor();
	await verify(buffer);
	await button(restored, "Restore vault").waitFor();
	assert.deepEqual(await dialog.locator("dd").allTextContents(), ["1", "1", "1"]);
	await screenshot(restored, "restore-preview");
	await button(restored, "Restore vault").click();
	await restored.locator("article .star[aria-pressed=true]").waitFor();
	await restored.reload();
	await unlock(restored);
	await button(restored, "Edit " + title).click();
	assert.equal(await notes(restored).inputValue(), "Distinctive test note ☕");
	await button(restored, "Cancel").click();
	await button(restored, "Favorite " + title).click();
	await restored.locator("article .star[aria-pressed=false]").waitFor();
	await previewReplacement();
	await screenshot(restored, "replace-preview");
	await button(restored, "Cancel").click();
	await restored.reload();
	await unlock(restored);
	await restored.locator("article .star[aria-pressed=false]").waitFor();
	await previewReplacement();
	// Abort after the put request succeeds but before the transaction commits.
	await restored.evaluate(() => {
		const put = IDBObjectStore.prototype.put;
		IDBObjectStore.prototype.put = function (...args) {
			const request = put.apply(this, args);
			request.onsuccess = () => this.transaction.abort();
			return request;
		};
	});
	await button(restored, "Replace vault").click();
	await dialog.getByRole("alert").filter({ hasText: "Couldn’t save" }).waitFor();
	await restored.reload();
	await unlock(restored);
	await restored.locator("article .star[aria-pressed=false]").waitFor();
	await previewReplacement();
	await button(restored, "Replace vault").click();
	await restored.locator("article .star[aria-pressed=true]").waitFor();
	await restored.reload();
	await unlock(restored);
	await restored.locator("article .star[aria-pressed=true]").waitFor();
	assert.deepEqual(problems, []);
	await destination.close();
	console.log("Verified download, invalid files, fresh restore, cancellation, rollback and confirmed replacement.");
}

let browser;
try {
	browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
	const context = await browser.newContext({ viewport: { width: 1366, height: 840 } });
	context.setDefaultTimeout(10000);
	const errors = [];
	context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
	context.on("request", request => {
		if (!request.url().startsWith(origin + "/") || request.method() !== "GET") errors.push("Unexpected network request");
	});
	const page = await context.newPage();
	await page.goto(origin);
	await button(page, "Create vault").waitFor();
	await page.evaluate(() => document.fonts.ready);
	await screenshot(page, "create");
	await page.setViewportSize({ width: 390, height: 844 });
	await screenshot(page, "phone");
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
	await page.setViewportSize({ width: 1366, height: 840 });
	await button(page, "Explore the demo").click();
	assert.equal(await page.locator("article").count(), 9);
	await button(page, "Exit demo").click();
	await field(page, "Passphrase").fill(phrase);
	await field(page, "Confirm passphrase").fill("different words");
	await button(page, "Create vault").click();
	await page.locator("form").getByRole("alert").filter({ hasText: "don’t match" }).waitFor();
	await field(page, "Confirm passphrase").fill(phrase);
	await button(page, "Create vault").click();
	await page.getByText("No bookmarks here yet").waitFor();
	await screenshot(page, "empty");
	console.log("Created a vault without importing demo data.");

	await button(page, "New tag").click();
	await field(page, "Name").fill("Reading");
	await button(page, "Create").click();
	await page.getByRole("dialog").waitFor({ state: "hidden" });
	await button(page, "Add link").first().click();
	await field(page, "Link").fill("https://github.com/example/lesson");
	await field(page, "Title").fill(title);
	await notes(page).fill("Distinctive test note ☕");
	await page.getByRole("dialog").getByText("Reading").click();
	await button(page, "Save link").click();
	await button(page, "Favorite " + title).click();
	await page.locator("article .star[aria-pressed=true]").waitFor();
	await screenshot(page, "dashboard");
	await page.reload();
	await button(page, "Unlock vault").waitFor();
	await screenshot(page, "locked");
	assert.equal(await page.getByText(title).count(), 0);

	// Read only the test origin. Nothing private is logged or written to disk.
	const encrypted = await page.evaluate(async () => {
		const database = await new Promise((resolve, reject) => {
			const request = indexedDB.open("LinkVault");
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const request = database.transaction("vaults").objectStore("vaults").get("currentVault");
		const record = await new Promise((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		database.close();
		return {
			keys: Object.keys(record).sort(),
			data: JSON.stringify(record) + new TextDecoder().decode(record.encryptedVault.ciphertext),
			otherStorage: localStorage.length + sessionStorage.length,
		};
	});
	assert.deepEqual(encrypted.keys, ["encryptedVault", "wrappedVaultKey"]);
	for (const secret of [phrase, title, "github.com", "Distinctive test note", "Reading"]) {
		assert.ok(!encrypted.data.includes(secret));
	}
	assert.equal(encrypted.otherStorage, 0);
	await unlock(page, "wrong test passphrase");
	await page.locator("form").getByRole("alert").filter({ hasText: "Couldn’t unlock" }).waitFor();
	await unlock(page);
	await page.locator("article .star[aria-pressed=true]").waitFor();
	await page.locator("article").getByText("Reading").waitFor();
	await button(page, "Edit " + title).click();
	assert.equal(await notes(page).inputValue(), "Distinctive test note ☕");
	await button(page, "Delete").click();
	await button(page, "Delete").click();
	await button(page, "Undo").click();
	await button(page, "Favorite " + title).waitFor();
	console.log("A refresh locked the vault. Wrong-key rejection, reopening, favorite, notes, tag and undo passed.");
	await checkBackups(page, browser);

	const otherTab = await context.newPage();
	await otherTab.goto(origin);
	await unlock(otherTab);
	await button(otherTab, "Favorite " + title).waitFor();
	await button(page, "Favorite " + title).click();
	await page.locator("article .star[aria-pressed=false]").waitFor();
	await button(otherTab, "Edit " + title).click();
	await notes(otherTab).fill("Stale draft");
	await button(otherTab, "Save changes").click();
	await otherTab.getByRole("alert").filter({ hasText: "changed" }).waitFor();
	assert.equal(await notes(otherTab).inputValue(), "Stale draft");
	await otherTab.close();
	await button(page, "Lock vault").click();
	await page.setViewportSize({ width: 375, height: 740 });
	await unlock(page);
	await page.locator("article .star[aria-pressed=false]").waitFor();
	await screenshot(page, "mobile-dashboard");
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375);
	await page.evaluate(() => {
		const future = Date.now() + 16 * 60_000;
		Date.now = () => future;
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await button(page, "Unlock vault").waitFor();
	console.log("Stale tab protection, manual and idle locks, and phone-sized layout passed.");

	// A blocked read must never offer to overwrite the existing vault.
	const blocked = await context.newPage();
	await blocked.addInitScript(() => {
		IDBFactory.prototype.open = () => { throw new DOMException("Test denied storage", "SecurityError"); };
	});
	await blocked.goto(origin);
	await button(blocked, "Try again").waitFor();
	assert.equal(await button(blocked, "Create vault").count(), 0);
	await blocked.close();

	// Simulate a storage failure after editing. Keep both the draft and the last good save.
	await page.reload();
	await unlock(page);
	await button(page, "Edit " + title).click();
	await notes(page).fill("Keep this draft");
	await page.evaluate(() => {
		IDBObjectStore.prototype.put = function () { this.transaction.abort(); };
	});
	await button(page, "Save changes").click();
	await page.locator("form").getByRole("alert").filter({ hasText: "Couldn’t save" }).waitFor();
	assert.equal(await notes(page).inputValue(), "Keep this draft");
	await page.reload();
	await unlock(page);
	await button(page, "Edit " + title).click();
	assert.equal(await notes(page).inputValue(), "Distinctive test note ☕");
	assert.deepEqual(errors, []);
	console.log("Blocked storage and interrupted writes left the original vault intact.");
} finally {
	await browser?.close();
	server.close();
}
