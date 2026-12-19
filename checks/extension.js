// Run after npm run build with the Chromium installed by Playwright.
// Only a fresh test profile and the local export are used.
import assert from "node:assert/strict";
import { cp, mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, resolve } from "node:path";
import { chromium } from "playwright-core";

const fixture = await mkdtempDisposable(resolve(tmpdir(), "linkvault-extension-"));
const folder = fixture.path;
await cp("browser-import", folder, { recursive: true });

// Instrument a temporary copy to seed browser bookmarks and click the popup.
// Keep the actual importer code and permissions identical to the download.
const manifest = JSON.parse(await readFile(folder + "/manifest.json", "utf8"));
manifest.background = { service_worker: "seed.js" };
await writeFile(folder + "/manifest.json", JSON.stringify(manifest));
await writeFile(folder + "/seed.js", "chrome.runtime.onInstalled.addListener(() => {});");
const popup = await readFile(folder + "/popup.html", "utf8");
await writeFile(folder + "/popup.html", popup.replace("</body>", '<script src="click.js"></script></body>'));
await writeFile(folder + "/click.js", `
	const send = document.querySelector("button");
	const timer = setInterval(() => {
		if (send.disabled) return;
		clearInterval(timer);
		send.click();
	}, 60);
`);

const context = await chromium.launchPersistentContext("", {
	channel: "chromium",
	args: ["--disable-extensions-except=" + folder, "--load-extension=" + folder],
});
try {
	const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker", { timeout: 8000 });
	const page = context.pages()[0];
	const origin = "https://linkvault-736.pages.dev";
	const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2",
		".svg": "image/svg+xml", ".webp": "image/webp" };
	await page.route("**/*", async route => {
		const url = new URL(route.request().url());
		if (url.origin !== origin) return route.abort();
		const file = "out" + (url.pathname === "/" ? "/index.html" : url.pathname);
		return route.fulfill({ contentType: types[extname(file)], body: await readFile(file) });
	});
	await worker.evaluate(async () => {
		const parent = await chrome.bookmarks.create({ title: "Projects" });
		await chrome.bookmarks.create({ parentId: parent.id, title: "Browser GitHub", url: "https://github.com/import-demo" });
		await chrome.bookmarks.create({ title: "Browser unknown", url: "https://sample.example.org" });
	});
	const before = await worker.evaluate(() => chrome.bookmarks.getTree());
	await page.goto(origin + "/#demo");
	await page.getByRole("button", { name: "Import bookmarks" }).click();
	await page.getByText("Import directly from this browser").click();
	const session = await context.browser().newBrowserCDPSession();
	const { targetInfos } = await session.send("Target.getTargets", { filter: [{ type: "tab" }] });
	const tab = targetInfos.find(target => target.url.startsWith(origin + "/"));
	await session.send("Extensions.triggerAction", { id: await worker.evaluate(() => chrome.runtime.id), targetId: tab.targetId });
	const review = page.getByRole("dialog", { name: "Review bookmarks" });
	await review.waitFor({ timeout: 8000 });
	assert.equal(await page.locator("article").count(), 7);
	await review.getByText("Unsorted", { exact: true }).click();
	await review.getByText("Browser unknown").waitFor();
	await review.getByRole("button", { name: "Import 2 bookmarks" }).click();
	await page.getByRole("heading", { name: "Browser GitHub" }).waitFor();
	assert.equal(await page.locator("article").count(), 9);
	assert.deepEqual(await worker.evaluate(() => chrome.bookmarks.getTree()), before);
	console.log("Extension imported nested bookmarks with confirmation and left the browser tree intact.");
} finally {
	await context.close();
	await fixture.remove();
}
