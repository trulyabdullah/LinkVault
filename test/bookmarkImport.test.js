import assert from "node:assert/strict";
import test from "node:test";
import { createVault } from "../src/types/vault.ts";
import { saveBookmark } from "../src/services/bookmarkService.ts";
import { planImport } from "../src/services/bookmarkImport.ts";
import { saveName } from "../src/services/organize.ts";
import { isVault } from "../src/services/vaultValidation.ts";

test("browser imports group by site, skip duplicates and invalid links, and never overwrite old entries", () => {
	const { vault, bookmark } = saveBookmark(createVault(), { url: "https://github.com/", notes: "keep this" });
	const before = structuredClone(vault);
	const links = [
		{ title: "Replace?", url: "https://GITHUB.COM:443" },
		{ title: "Watch", url: "https://youtu.be/one" },
		{ title: "Duplicate", url: "https://YOUTU.BE/one" },
		{ title: "  Two  ", url: "https://www.youtube.com/watch?v=two" },
		{ title: " ", url: "https://docs.example.org/" },
		{ title: "News", url: "https://news.example.net" },
		{ title: "Third", url: "https://docs.example.org/start" },
		...["javascript:alert(1)", "data:text/html,invalid", "file:///local", "chrome://settings",
			"https://user:pass@site.test/", "/relative", "about:blank"].map(url => ({ url, title: "bad" })),
	];
	const { next, destinations, ...summary } = planImport(vault, links);
	assert.deepEqual(vault, before);
	assert.deepEqual(summary, { added: 5, duplicates: 2, invalid: 7 });
	assert.deepEqual(next.bookmarks[0], bookmark);
	assert.deepEqual(destinations.map(d => [d.name, d.items.length]), [["YouTube", 2], ["Unsorted", 3]]);
	assert.equal(next.bookmarks[2].title, "Two");
	assert.equal(next.bookmarks[3].title, "docs.example.org");
	assert.equal(saveBookmark(next, { url: "https://docs.example.org/another" }).status, "needs-folder");
	assert.equal(planImport(next, links).added, 0);
	assert.ok(isVault(next));
});

test("existing destinations take priority and Unsorted is reused case-insensitively only when needed", () => {
	const { vault } = saveBookmark(createVault(), { url: "https://example.net/a", folderName: "Reading" });
	const github = saveBookmark(vault, { url: "https://github.com/" });
	const renamed = saveName(github.vault, "folders", "Source", github.bookmark.folderId);
	const links = [{ url: "https://example.net/b", title: "B" }, { url: "https://github.com/test", title: "C" }];
	const batch = planImport(renamed, links);
	assert.deepEqual(batch.destinations.map(d => d.name), ["Reading", "Source"]);
	assert.equal(batch.next.folders.length, 2);
	const existing = saveName(batch.next, "folders", "unsorted");
	const next = planImport(existing, [{ title: "D", url: "https://elsewhere.test" }]).next;
	assert.equal(next.folders.length, 3);
	assert.equal(next.bookmarks.at(-1).folderId, existing.folders.at(-1).id);
	assert.ok(isVault(next));
});
