import assert from "node:assert/strict";

const file = {
	name: "Bookmarks.html", mimeType: "text/html",
	buffer: Buffer.from(`<!DOCTYPE NETSCAPE-Bookmark-file-1>
		<TITLE>Bookmarks</TITLE>
		<DL><p><DT><H3>Old folder</H3><DL>
		<DT><A HREF="https://github.com/example/import?lang=ts&amp;n=1" ICON="data:image/png,test">Guide &amp; notes</A>
		<DT><A HREF="https://GITHUB.COM/example/import?lang=ts&amp;n=1">Duplicate</A>
		<DT><A HREF="https://example.org/read">Read later</A>
		<DT><A HREF="https://example.net/walk">Walk</A>
		<DT><A HREF="javascript:alert(1)">Skip</A>
		<img src="https://never.invalid/image"><iframe src="https://never.invalid/embed"></iframe>
		<script>document.title = "executed"</script></DL></DL>`),
};

export async function checkImports(browser, origin) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 740 } });
	const page = await context.newPage();
	page.setDefaultTimeout(7000);
	const errors = [];
	page.on("pageerror", e => errors.push(e.message));
	await page.route("**/*", route => {
		if (new URL(route.request().url()).origin === origin) return route.continue();
		errors.push("Unexpected external traffic");
		return route.abort();
	});
	const button = name => page.getByRole("button", { name, exact: true });
	const menu = name => page.getByRole("menuitem", { name, exact: true });
	const field = name => page.getByLabel(name, { exact: true });
	const phrase = "import check only phrase";
	async function read() {
		await button("Import bookmarks").click();
		await field("Bookmarks HTML file").setInputFiles(file);
		await page.getByText("3 new · 1 duplicate · 1 unsupported").waitFor();
		const group = page.getByRole("dialog").getByText("Unsorted", { exact: true });
		await group.click();
		await page.getByText("https://example.org/read", { exact: true }).waitFor();
		assert.equal(await page.locator("article").count(), 0);
	}
	try {
		await page.goto(origin + "/#signup");
		await field("Passphrase").fill(phrase);
		await field("Confirm passphrase").fill(phrase);
		await field("Set up a recovery key").uncheck();
		await button("Create vault").click();
		await read();
		await button("Close dialog").click();
		assert.equal(await page.locator("article").count(), 0);
		await read();
		await button("Import 3 bookmarks").click();
		await button("Edit Guide & notes").waitFor();
		assert.notEqual(await page.title(), "executed");
		await page.reload();
		await field("Passphrase").fill(phrase);
		await button("Unlock vault").click();
		const card = page.locator("article").filter({ hasText: "Guide & notes" });
		await card.click({ button: "right" });
		await menu("Add to favorites").click();
		await button("Favorite Guide & notes").and(page.locator("[aria-pressed=true]")).waitFor();
		await button("List view").click();
		await button("More actions for Guide & notes").click();
		await menu("Move to folder").click();
		await page.getByRole("combobox", { name: "Folder", exact: true }).selectOption({ label: "Unsorted" });
		await button("Move").click();
		await page.getByRole("dialog").waitFor({ state: "hidden" });
		await card.getByText("Unsorted").waitFor();
		await button("Import bookmarks").click();
		await field("Bookmarks HTML file").setInputFiles(file);
		await page.getByText(/0 new · 4 duplicates/).waitFor();
		await button("Close dialog").click();
		await page.setViewportSize({width: 375, height: 700});
		await button("More actions for Guide & notes").click();
		await menu("Edit bookmark").click();
		assert.equal(await field("Link").inputValue(), "https://github.com/example/import?lang=ts&n=1");
		await button("Cancel").click();
		await button("More actions for Guide & notes").click();
		await menu("Delete bookmark").click();
		await button("Delete").click();
		await button("Undo").click();
		await button("More actions for Guide & notes").waitFor();
		assert.equal(await page.locator("article").count(), 3);
		assert.deepEqual(errors, []);
		console.log("Verified import review, encrypted reload, no external requests, menu actions, move, delete and undo.");
	} finally {
		await context.close();
	}
}
