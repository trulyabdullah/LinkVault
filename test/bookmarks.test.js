import assert from "node:assert/strict";
import test from "node:test";
import { createVault } from "../src/types/vault.ts";
import { createFolder } from "../src/services/folderService.ts";
import {
	findBookmarkByURL,
	moveBookmark,
	saveBookmark,
} from "../src/services/bookmarkService.ts";

function save(vault, input) {
	const result = saveBookmark(vault, input);
	assert.equal(result.status, "saved");
	return result;
}

test("YouTube aliases share one folder and rule", () => {
	const first = save(createVault(), { url: "https://youtu.be/abc" });
	const second = save(first.vault, { url: "https://m.youtube.com/watch?v=def" });
	assert.equal(first.bookmark.folderId, second.bookmark.folderId);
	assert.equal(second.vault.folders.length, 1);
	assert.equal(second.vault.folders[0].name, "YouTube");
	assert.equal(second.vault.rules.length, 1);
	assert.equal(first.vault.bookmarks.length, 1);
});

test("X, Amazon and Gemini aliases sort into one folder per platform", () => {
	let vault = createVault();
	for (const [name, links] of [
		["X (Twitter)", ["x.com/a", "mobile.twitter.com/b", "twitter.com/c", "t.co/d"]],
		["Amazon", ["amazon.com/a", "www.amazon.in/b", "amazon.co.uk/c", "amazon.com.au/d", "amzn.in/e", "a.co/f", "amzn.to/g"]],
		["Google", ["docs.google.com/a", "google.com/search?q=gemini", "notgemini.google.com"]],
		["Gemini", ["gemini.google.com/app/a", "g.co/gemini/share/b", "gemini.google.com/share/c"]],
	]) {
		for (const link of links) {
			const result = save(vault, { url: "https://" + link });
			vault = result.vault;
			assert.equal(result.bookmark.platform, name, link);
			assert.equal(result.bookmark.folderId, vault.folders.find(folder => folder.name === name).id, link);
		}
	}
	assert.equal(vault.folders.length, 4);
	assert.equal(vault.rules.length, 4);
});

test("lookalike domains and unrelated short links are not matched", () => {
	for (const link of ["box.com", "faketwitter.com", "notamazon.in", "amazon.in.example", "gemini.google.com.example", "g.co/other", "g.co/gemini/shared"]) {
		const result = saveBookmark(createVault(), { url: "https://" + link });
		assert.equal(result.status, "needs-folder", link);
	}
});

test("invalid URLs and missing folder choices make no changes", () => {
	const vault = createVault();
	assert.equal(saveBookmark(vault, { url: "bad" }).status, "invalid-url");
	assert.deepEqual(saveBookmark(vault, {
		url: "https://www.example.org/one",
		folderName: "  ",
	}), { status: "needs-folder", host: "example.org" });
	assert.deepEqual(vault, createVault());
});

test("an unknown host remembers its folder, even after a rename", () => {
	const first = save(createVault(), {
		url: "https://WWW.example.org/one",
		folderName: "  Learning  ",
		title: "  React state  ",
		notes: "Try the exercises",
	});
	const [folder] = first.vault.folders;
	assert.equal(folder.name, "Learning");
	assert.equal(first.bookmark.title, "React state");
	assert.equal(first.bookmark.notes, "Try the exercises");

	const renamed = { ...first.vault, folders: [{ ...folder, name: "Study" }] };
	const next = save(renamed, { url: "https://example.org/two" });
	assert.equal(next.bookmark.folderId, folder.id);
	assert.equal(next.vault.folders.length, 1);
	assert.equal(saveBookmark(next.vault, {
		url: "https://blog.example.org/three",
	}).status, "needs-folder");
});

test("different sites can use the same folder without duplicating it", () => {
	const first = save(createVault(), { url: "https://example.org", folderName: "Read" });
	const next = save(first.vault, { url: "https://example.net", folderName: " read " });
	assert.equal(next.bookmark.folderId, first.bookmark.folderId);
	assert.equal(next.vault.folders.length, 1);
	assert.equal(next.vault.rules.length, 2);
	assert.throws(() => createFolder(next.vault.folders, "READ"), /already exists/);
	assert.throws(() => createFolder(next.vault.folders, " "), /empty/);
});

test("moving changes one bookmark, leaves its rule intact and preserves duplicate lookup", () => {
	const first = save(createVault(), { url: "https://example.org", folderName: "Study" });
	const later = createFolder(first.vault.folders, "Later");
	const moved = moveBookmark(
		{ ...first.vault, folders: later.folders },
		first.bookmark.id,
		later.folder.id,
	);
	assert.equal(moved.bookmarks.length, 1);
	assert.equal(moved.bookmarks[0].folderId, later.folder.id);
	assert.notEqual(first.bookmark.folderId, later.folder.id);
	assert.equal(moveBookmark(moved, first.bookmark.id, later.folder.id), moved);

	const next = save(moved, { url: "https://example.org/two" });
	assert.equal(next.bookmark.folderId, first.bookmark.folderId);
	const duplicate = saveBookmark(next.vault, {
		url: "  https://EXAMPLE.ORG:443/  ",
		folderName: "Never created",
	});
	assert.equal(duplicate.status, "duplicate");
	assert.equal(duplicate.bookmark.id, first.bookmark.id);
	assert.equal(duplicate.bookmark.folderId, later.folder.id);
	assert.equal(next.vault.bookmarks.length, 2);
	assert.equal(next.vault.folders.length, 2);
	assert.equal(findBookmarkByURL(next.vault, "https://example.org"), duplicate.bookmark);
});

test("a missing move destination or bookmark leaves the vault unchanged", () => {
	const { vault, bookmark } = save(createVault(), { url: "https://claude.ai/chat/abc" });
	assert.throws(() => moveBookmark(vault, bookmark.id, "missing"), /Folder not found/);
	assert.throws(() => moveBookmark(vault, "missing", bookmark.folderId), /Bookmark not found/);
	assert.equal(vault.bookmarks[0].folderId, vault.folders[0].id);
});

test("a broken site rule cannot create a bookmark without a folder", () => {
	const { vault } = save(createVault(), { url: "https://youtu.be/first" });
	const broken = { ...vault, folders: [] };
	assert.throws(
		() => saveBookmark(broken, { url: "https://youtu.be/second" }),
		/missing folder/,
	);
	assert.equal(broken.bookmarks.length, 1);
});

test("query parameters and fragments can point to different content", () => {
	const first = save(createVault(), { url: "https://youtube.com/watch?v=a" });
	const next = save(first.vault, { url: "https://youtube.com/watch?v=b" });
	const last = save(next.vault, { url: "https://youtube.com/watch?v=b#section" });
	assert.equal(last.vault.bookmarks.length, 3);
});

test("a second vault has its own bookmarks, folders and rules", () => {
	const url = "https://example.org";
	const first = save(createVault(), { url, folderName: "Work" });
	const other = createVault();
	assert.equal(findBookmarkByURL(other, url), null);
	assert.equal(saveBookmark(other, { url }).status, "needs-folder");
	const second = save(other, { url, folderName: "Personal" });
	assert.notEqual(first.bookmark.folderId, second.bookmark.folderId);
});
