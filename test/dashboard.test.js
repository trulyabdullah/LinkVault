import assert from "node:assert/strict";
import test from "node:test";
import { createVault } from "../src/types/vault.ts";
import { editBookmark, saveBookmark, toggleFavorite } from "../src/services/bookmarkService.ts";
import { removeFolder, removeTag, saveName } from "../src/services/organize.ts";
import { matchesSearch } from "../src/services/library.ts";
import { clearExamples, exampleVault } from "../src/app/examples.ts";

test("editing a URL checks other bookmarks and preserves the folder and star", () => {
	const vault = exampleVault();
	const [first, second] = vault.bookmarks;
	const starred = toggleFavorite(vault, second.id);
	assert.throws(() => editBookmark(starred, second.id, first), /already|Another/);
	const changed = editBookmark(starred, second.id, { ...second, url: "https://claude.ai" });
	const updated = changed.bookmarks[1];
	assert.equal(updated.platform, "Claude");
	assert.equal(updated.folderId, second.folderId);
	assert.equal(updated.favorite, true);
	assert.equal(second.favorite, false);
});

test("tags can be attached, renamed, searched and removed without deleting bookmarks", () => {
	const vault = saveName(createVault(), "tags", "  Study ");
	const tag = vault.tags[0];
	assert.throws(() => saveName(vault, "tags", "study"), /already/);
	const result = saveBookmark(vault, { url: "https://github.com/nodejs/node", tagIds: [tag.id, tag.id] });
	assert.equal(result.status, "saved");
	assert.deepEqual(result.bookmark.tagIds, [tag.id]);
	const renamed = saveName(result.vault, "tags", "Learning", tag.id);
	assert.equal(renamed.tags[0].id, tag.id);
	assert.ok(matchesSearch(result.bookmark, "GitHub", [renamed.tags[0].name], "LEARN"));
	const cleared = removeTag(renamed, tag.id);
	assert.equal(cleared.tags.length, 0);
	assert.deepEqual(cleared.bookmarks[0].tagIds, []);
	assert.throws(() => editBookmark(cleared, result.bookmark.id, result.bookmark), /Tag not found/);
});

test("removing a populated folder requires a destination and clears its old rules", () => {
	const result = saveBookmark(createVault(), { url: "https://example.org/1", folderName: "Read" });
	const vault = saveName(result.vault, "folders", "Later");
	const [first, later] = vault.folders;
	assert.throws(() => removeFolder(vault, first.id, first.id), /another folder/);
	const updated = removeFolder(vault, first.id, later.id);
	assert.equal(updated.bookmarks[0].folderId, later.id);
	assert.equal(updated.rules.length, 0);
	assert.equal(saveBookmark(updated, { url: "https://example.org/2" }).status, "needs-folder");
});

test("clearing examples keeps user bookmarks, their folders, rules and tags", () => {
	const sample = exampleVault();
	const result = saveBookmark(sample, {
		url: "https://docs.github.com", tagIds: [sample.tags[0].id],
	});
	const vault = clearExamples(result.vault);
	assert.deepEqual(vault.bookmarks, [result.bookmark]);
	assert.equal(vault.tags[0].id, sample.tags[0].id);
	assert.equal(vault.folders[0].name, "GitHub");
	assert.equal(vault.rules[0].folderId, result.bookmark.folderId);
	assert.deepEqual(clearExamples(sample), createVault());
});

test("the temporary library has seven bookmarks and only the folders and tags they use", () => {
	const demo = exampleVault();
	assert.equal(demo.bookmarks.length, 7);
	assert.doesNotMatch(JSON.stringify(demo), /lofi|music|pinterest|bauhaus/i);
	for (const folder of demo.folders)
		assert.ok(demo.bookmarks.some(item => item.folderId === folder.id));
	for (const tag of demo.tags)
		assert.ok(demo.bookmarks.some(item => item.tagIds.includes(tag.id)));
});
