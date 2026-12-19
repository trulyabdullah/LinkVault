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

test("imports group new platforms and keep previously chosen host folders", () => {
	const vault = saveName(createVault(), "folders", "Shopping");
	const legacy = { ...vault, rules: [{ site: "host:amazon.in", folderId: vault.folders[0].id }] };
	const links = [
		"x.com/a", "twitter.com/b", "amazon.com/c", "amazon.in/d", "amzn.to/e",
		"gemini.google.com/app", "g.co/gemini/share/example", "docs.google.com",
	].map(link => ({ url: "https://" + link, title: link }));
	const batch = planImport(legacy, links);
	assert.deepEqual(batch.destinations.map(d => [d.name, d.items.length]), [
		["Shopping", 1], ["X (Twitter)", 2], ["Amazon", 2], ["Gemini", 2], ["Google", 1],
	]);
	assert.equal(batch.destinations[0].items[0].title, "amazon.in/d");
	const saved = saveBookmark(batch.next, { url: "https://amazon.in/more" });
	assert.equal(saved.bookmark.folderId, vault.folders[0].id);
	assert.ok(isVault(saved.vault));
});
