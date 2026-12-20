import { checkImports } from "./import.js";
import { checkPrivacy } from "./privacy.js";
import { fixtureApi } from "./fixtureApi.js";
// Run after npm run build. Each run gets a new browser context and a new local origin.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright-core";
import { checkAccounts } from "./accounts.js";
import { checkCloud } from "./cloud.js";

const root = resolve("out");
const headers = Object.fromEntries((await readFile(resolve(root, "_headers"), "utf8")).trim().split("\n").slice(1).map(line => {
	const i = line.indexOf(": ");
	return [line.slice(0, i).trim(), line.slice(i + 2)];
}));
const types = {
	".html": "text/html", ".css": "text/css", ".js": "text/javascript",
	".svg": "image/svg+xml", ".webp": "image/webp", ".zip": "application/zip", ".woff2": "font/woff2", ".txt": "text/plain",
};
const server = createServer(async (request, response) => {
	try {
		const path = new URL(request.url, "http://localhost").pathname;
		if (path === "/api/linkvault") return await fixtureApi(request, response);
		const file = resolve(root, path === "/" ? "index.html" : decodeURIComponent(path.slice(1)) + (extname(path) ? "" : ".html"));
		if (!file.startsWith(root + sep) || !types[extname(file)]) throw new Error();
		const contents = await readFile(file);
		response.writeHead(200, { ...headers, "Content-Type": types[extname(file)] }).end(contents);
	} catch {
		response.writeHead(404).end();
	}
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
function checkLocalRequest(request, errors) {
	const url = new URL(request.url());
	// Edge exposes its own downloads panel and icons on the context's request stream.
	if (url.protocol === "edge:" && request.method() === "GET") return;
	if (url.origin !== origin || request.method() !== "GET") {
		errors.push("Unexpected request " + request.method() + " " + url.origin + " " + request.resourceType());
	}
}

const phrase = "a sample phrase for local browser checks";
const title = "Private practice bookmark";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const notes = page => page.getByRole("textbox", { name: "Notes" });
const screenshot = async (page, name, fullPage = true) => {
	if (process.env.VAULT_SCREENSHOTS) {
		await page.screenshot({ path: resolve(process.env.VAULT_SCREENSHOTS, name + ".png"), fullPage, animations: "disabled" });
	}
};

async function checkScrollStory(browser) {
	const page = await browser.newPage();
	try {
		await page.goto(origin);
		await page.waitForSelector(".opening[style]");
		await page.evaluate(() => document.fonts.ready);
		for (const size of [{ width: 320, height: 640 }, { width: 375, height: 667 }, { width: 390, height: 844 },
			{ width: 768, height: 1024 }, { width: 1366, height: 768 }]) {
			await page.setViewportSize(size);
			const opening = page.locator(".opening");
			assert.ok(await page.locator(".stack-switch").evaluate(el => el.getBoundingClientRect().bottom <= innerHeight),
				"Folder controls must fit at " + size.width);
			await screenshot(page, "opening-" + size.width, false);
			await opening.evaluate(el => scrollTo(0, el.offsetHeight - innerHeight));
			await page.locator(".hero-copy[inert]").waitFor();
			assert.equal(await page.locator(".unpacked").evaluate(el => getComputedStyle(el).opacity), "1");
			await screenshot(page, "unpacked-" + size.width, false);
			await page.evaluate(() => scrollTo(0, 0));
			await page.getByRole("link", { name: "Try demo" }).waitFor();
		}
		await page.getByRole("link", { name: "Features", exact: true }).click();
		await page.locator("#feature-preview .sort-hub").waitFor();
		await screenshot(page, "folders", false);
		for (const [index, name] of ["Automatic folders", "Tags and notes", "Quick search", "Import bookmarks"].entries()) {
			await page.locator("#features").evaluate((el, step) => {
				scrollTo(0, el.offsetTop + (el.offsetHeight - innerHeight) * (step + .5) / 4);
			}, index);
			await page.getByRole("button", { name: new RegExp(name), pressed: true }).waitFor();
		}
		await page.getByRole("link", { name: "Security" }).click();
		await screenshot(page, "encryption", false);
	} finally {
		await page.close();
	}
}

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
		checkLocalRequest(request, problems);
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

	await restored.goto(origin + "/#signup");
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

async function checkSecurity(browser) {
	const changed = "a different browser passphrase";
	const afterReset = "after using my recovery key";
	const errors = [];
	async function freshProfile(width) {
		const context = await browser.newContext({ viewport: { width, height: 780 } });
		context.setDefaultTimeout(12000);
		context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
		context.on("request", request => {
			checkLocalRequest(request, errors);
		});
		const page = await context.newPage();
		await page.goto(origin + "/#signup");
		return page;
	}
	const page = await freshProfile(1280);
	const dialog = page.getByRole("dialog");
	const alert = dialog.getByRole("alert");
	async function settings(action) {
		if (page.viewportSize().width < 800) await button(page, "Open navigation").click();
		await page.getByRole("button", { name: /Local vault/ }).click();
		if (action) await button(dialog, action).click();
	}
	async function chooseNew(target, value) {
		await field(target, "New passphrase").fill(value);
		await field(target, "Confirm new passphrase").fill(value);
	}
	async function readKey(target, confirm) {
		const modal = target.getByRole("dialog");
		const key = await modal.locator("code").textContent();
		assert.ok(/^[0-9A-F]{8}(-[0-9A-F]{8}){7}$/.test(key));
		assert.ok(await button(modal, confirm).isDisabled());
		assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth));
		return key;
	}
	async function activate(target, confirm) {
		await field(target, "I saved my recovery key").check();
		await button(target, confirm).click();
		await target.getByRole("dialog").waitFor({ state: "hidden" });
	}
	async function create() {
		await field(page, "Passphrase").fill(phrase);
		await field(page, "Confirm passphrase").fill(phrase);
		await button(page, "Create vault").click();
		return readKey(page, "Finish setup");
	}

	const discarded = await create();
	await button(dialog, "Cancel").click();
	await page.reload();
	await create();
	await page.evaluate(() => {
		const future = Date.now() + 16 * 60_000;
		Date.now = () => future;
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await dialog.waitFor({ state: "hidden" });
	await page.reload();
	const key = await create();
	assert.ok(key !== discarded);
	const secretDownload = page.waitForEvent("download");
	await button(dialog, "Download key").click();
	const secretFile = await secretDownload;
	assert.equal(secretFile.suggestedFilename(), "LinkVault-recovery-key.txt");
	assert.ok((await readFile(await secretFile.path(), "utf8")) === key);
	await secretFile.delete();
	// Exercise the copy button without replacing the user's clipboard.
	await page.evaluate(() => {
		Object.defineProperty(navigator, "clipboard", { value: { writeText: async value => {
			if (value !== document.querySelector("dialog code").textContent) throw new Error("Copy failed");
		} } });
	});
	await button(dialog, "Copy key").click();
	await dialog.getByText(/Key copied/).waitFor();
	await activate(page, "Finish setup");
	await button(page, "Add link").first().click();
	await field(page, "Link").fill("https://github.com/example/security");
	await field(page, "Title").fill(title);
	await button(page, "Save link").click();
	await button(page, "Edit " + title).waitFor();
	await settings();
	const downloading = page.waitForEvent("download");
	await button(dialog, "Download backup").click();
	const backup = await downloading;
	const buffer = await readFile(await backup.path());
	assert.equal(buffer.subarray(0, 12).toString(), "LinkVault/2\n");
	assert.ok(!buffer.includes(key) && !buffer.includes(phrase) && !buffer.includes(title));
	await button(dialog, "Close").click();
	const otherTab = await page.context().newPage();
	await otherTab.goto(origin + "/#login");
	await unlock(otherTab);
	await button(otherTab, "Edit " + title).waitFor();

	await settings("Change passphrase");
	await screenshot(page, "change-passphrase");
	await field(dialog, "Current passphrase").fill("wrong passphrase");
	await chooseNew(dialog, changed);
	await field(dialog, "Confirm new passphrase").fill(phrase);
	await button(dialog, "Change passphrase").click();
	await alert.filter({ hasText: "don’t match" }).waitFor();
	await field(dialog, "Confirm new passphrase").fill(changed);
	await button(dialog, "Change passphrase").click();
	await alert.filter({ hasText: "current passphrase" }).waitFor();
	await field(dialog, "Current passphrase").fill(phrase);
	await button(dialog, "Change passphrase").click();
	await page.getByText("Passphrase changed", { exact: true }).waitFor();
	await button(otherTab, "Unlock vault").waitFor();
	await otherTab.close();
	await page.reload();
	await unlock(page, phrase);
	await page.locator("form").getByRole("alert").waitFor();
	await unlock(page, changed);
	await button(page, "Edit " + title).waitFor();
	await button(page, "Lock vault").click();

	await page.setViewportSize({ width: 375, height: 740 });
	await button(page, "Use recovery key").click();
	await screenshot(page, "reset");
	await field(dialog, "Recovery key").fill(discarded);
	await chooseNew(dialog, afterReset);
	await button(dialog, "Continue").click();
	await alert.filter({ hasText: "Couldn’t recover" }).waitFor();
	await field(dialog, "Recovery key").fill(key);
	await button(dialog, "Continue").click();
	const replacement = await readKey(page, "Reset passphrase");
	assert.ok(replacement !== key);
	// An aborted reset must leave the old key and passphrase usable.
	await page.evaluate(() => {
		const put = IDBObjectStore.prototype.put;
		IDBObjectStore.prototype.put = function (...args) {
			const request = put.apply(this, args);
			request.onsuccess = () => this.transaction.abort();
			return request;
		};
	});
	await field(page, "I saved my recovery key").check();
	await button(dialog, "Reset passphrase").click();
	await alert.filter({ hasText: "Couldn’t save" }).waitFor();
	await page.reload();
	await unlock(page, changed);
	await button(page, "Lock vault").click();
	await button(page, "Use recovery key").click();
	await field(dialog, "Recovery key").fill(key);
	await chooseNew(dialog, afterReset);
	await button(dialog, "Continue").click();
	const active = await readKey(page, "Reset passphrase");
	assert.ok(active !== replacement);
	await activate(page, "Reset passphrase");
	await button(page, "Edit " + title).waitFor();
	await page.reload();
	await unlock(page, afterReset);
	await button(page, "Edit " + title).waitFor();
	await settings("Recovery key");
	await screenshot(page, "manage-recovery");
	await field(dialog, "Current passphrase").fill(afterReset);
	await button(dialog, "Replace key").click();
	const rotated = await readKey(page, "Activate key");
	assert.ok(rotated !== active);
	await activate(page, "Activate key");
	await settings("Recovery key");
	await button(dialog, "Remove key").click();
	await field(dialog, "Current passphrase").fill(afterReset);
	await button(dialog, "Remove key").click();
	await page.getByText("Recovery key removed", { exact: true }).waitFor();
	await page.reload();
	await button(page, "Unlock vault").waitFor();
	assert.equal(await button(page, "Use recovery key").count(), 0);
	await unlock(page, afterReset);
	await settings("Recovery key");
	await field(dialog, "Current passphrase").fill(afterReset);
	await button(dialog, "Generate key").click();
	await readKey(page, "Activate key");
	await activate(page, "Activate key");
	await page.reload();
	await button(page, "Use recovery key").waitFor();
	await page.context().close();
	console.log("Verified enrollment, cancellation, key export, passphrase change, cross-tab lock, reset, rotation and removal.");

	const restored = await freshProfile(360);
	await button(restored, "Restore backup").click();
	await field(restored, "Backup file").setInputFiles({
		name: backup.suggestedFilename(), mimeType: "application/octet-stream", buffer,
	});
	await button(restored, "Use recovery key").click();
	await field(restored, "Recovery key").fill(key);
	await chooseNew(restored, changed);
	await button(restored, "Verify backup").click();
	assert.ok(await readKey(restored, "Restore vault") !== key);
	await activate(restored, "Restore vault");
	await button(restored, "Edit " + title).waitFor();
	await restored.reload();
	await unlock(restored, changed);
	await button(restored, "Edit " + title).waitFor();
	await restored.context().close();
	assert.deepEqual(errors, []);
	console.log("Recovered a backup with its original key into an isolated mobile browser profile.");
}

let browser;
try {
	browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome" });
	await checkScrollStory(browser);
	await checkImports(browser, origin);
	await checkPrivacy(browser, origin);
	if (process.env.LINKVAULT_TEST_AUTH === "1") {
		const fixture = await checkAccounts(browser, origin);
		await checkCloud(browser, origin, fixture);
	}
	await checkSecurity(browser);
	const context = await browser.newContext({ viewport: { width: 1366, height: 840 } });
	context.setDefaultTimeout(10000);
	const errors = [];
	context.on("page", page => page.on("pageerror", error => errors.push(error.message)));
	context.on("request", request => {
		checkLocalRequest(request, errors);
	});
	const page = await context.newPage();
	await page.goto(origin);
	await page.getByRole("link", { name: "Try demo" }).waitFor();
	await page.evaluate(() => document.fonts.ready);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await screenshot(page, "landing");
	const samples = page.getByRole("group", { name: "Sample bookmarks" });
	await samples.getByRole("button", { name: "Next example" }).click();
	await samples.getByText("NASA live streams").waitFor();
	await samples.getByRole("button", { name: "Previous example" }).click();
	await samples.getByText("Weekend hiking trails").waitFor();
	for (const width of [320, 390, 820]) {
		await page.setViewportSize({ width, height: 844 });
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
		await screenshot(page, "landing-" + width);
	}
	await page.setViewportSize({ width: 390, height: 844 });
	const menu = button(page, "Navigation menu");
	await menu.click();
	await page.getByRole("link", { name: "Features" }).waitFor();
	await menu.press("Escape");
	assert.equal(await menu.getAttribute("aria-expanded"), "false");
	await menu.click();
	await page.getByRole("link", { name: "Security" }).click();
	assert.equal(await menu.getAttribute("aria-expanded"), "false");
	await page.setViewportSize({ width: 1366, height: 840 });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.getByRole("link", { name: "Features", exact: true }).click();
	await page.locator("#feature-preview .sort-hub").waitFor();
	for (const mark of ["x", "amazon", "googlegemini"]) {
		const logo = page.locator(`.platforms use[href="/brands.svg#${mark}"]`);
		assert.ok(await logo.evaluate(el => el.getBBox().width > 0), mark);
	}
	const feature = page.locator("#feature-preview");
	async function checkLoop(stage, subject) {
		await stage.scrollIntoViewIfNeeded();
		await stage.locator(".playing").waitFor();
		const looping = await stage.locator(subject).evaluate(element =>
			element.getAnimations().some(animation => animation.playState === "running"
				&& animation.effect.getTiming().iterations === Infinity));
		assert.ok(looping, subject + " should loop while visible");
		assert.equal(await page.getByRole("button", { name: /replay/i }).count(), 0);
	}
	await checkLoop(feature, ".sort-hub");
	await page.getByRole("button", { name: /Tags and notes/ }).click();
	await checkLoop(feature, ".note-field span");
	await page.getByRole("button", { name: /Quick search/ }).click();
	await checkLoop(feature, ".query-bar span");
	const imports = page.getByRole("button", { name: /Import bookmarks/ });
	await imports.click();
	assert.equal(await imports.getAttribute("aria-pressed"), "true");
	await page.getByText(/Import directly from Chrome or Edge/).waitFor();
	await checkLoop(feature, ".extension-popup");
	assert.equal(await feature.locator(".import-entry").count(), 3);
	await checkLoop(page.locator("#security .animated-preview"), ".lock-shackle");
	await page.emulateMedia({ reducedMotion: "reduce" });
	for (const scene of await page.locator(".preview-scene").all()) {
		assert.equal(await scene.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
	}
	await feature.getByText("3 bookmarks imported").waitFor();
	await page.getByRole("button", { name: /Quick search/ }).click();
	assert.equal(await feature.locator(".search-match:visible").count(), 1);
	await feature.getByText("NASA live streams").waitFor();
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.evaluate(() => scrollTo(0, 0));
	await page.getByRole("link", { name: "Try demo" }).click();
	await button(page, "Exit demo").waitFor();
	assert.equal(await page.locator("article").count(), 7);
	assert.doesNotMatch(await page.locator("body").innerText(), /lofi|music|pinterest/i);
	await screenshot(page, "demo");
	await button(page, "Exit demo").click();
	await page.getByRole("link", { name: "Sign up", exact: true }).click();
	await button(page, "Create vault").waitFor();
	await screenshot(page, "create");
	await page.setViewportSize({ width: 390, height: 844 });
	await screenshot(page, "phone");
	assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
	await page.setViewportSize({ width: 1366, height: 840 });
	await button(page, "Explore the demo").click();
	assert.equal(await page.locator("article").count(), 7);
	await button(page, "Exit demo").click();
	await field(page, "Passphrase").fill(phrase);
	await field(page, "Confirm passphrase").fill("different words");
	await button(page, "Create vault").click();
	await page.locator("form").getByRole("alert").filter({ hasText: "don’t match" }).waitFor();
	await field(page, "Confirm passphrase").fill(phrase);
	await field(page, "Set up a recovery key").uncheck();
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
	await otherTab.goto(origin + "/#login");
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
	await blocked.goto(origin + "/#signup");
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
