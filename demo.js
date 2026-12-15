import { createVault } from "./src/types/vault.ts";
import { moveBookmark, saveBookmark } from "./src/services/bookmarkService.ts";

// This variable plays the role that React state will play in the website.
let vault = createVault();

function save(input) {
	const result = saveBookmark(vault, input);
	switch (result.status) {
		case "invalid-url":
			console.log("Please paste a full HTTP or HTTPS link.");
			break;
		case "needs-folder":
			console.log(`Choose a folder for ${result.host}.`);
			break;
		case "duplicate":
			console.log(`Already saved "${result.bookmark.title}".`);
			break;
		case "saved":
			vault = result.vault;
			console.log(
				`Saved "${result.bookmark.title}" in ${folderName(result.bookmark)}.`,
			);
			return result.bookmark;
	}
}

function folderName(bookmark) {
	return vault.folders.find((folder) => folder.id === bookmark.folderId).name;
}

const article = { url: "https://example.org/arrays", title: "Arrays" };
save(article);
const first = save({ ...article, folderName: "Learning" });

const video = save({
	url: "https://youtu.be/example",
	title: "Array tutorial",
});
vault = moveBookmark(vault, video.id, first.folderId);
console.log('Moved "Array tutorial" to Learning.');

save({ url: "https://www.youtube.com/watch?v=second", title: "Music video" });
save({ url: "https://example.org/objects", title: "Objects" });
save({ url: video.url });
save({ url: "https://github.com/facebook/react", title: "React source code" });

console.table(
	vault.bookmarks.map((item) => ({
		title: item.title,
		website: new URL(item.url).hostname,
		folder: folderName(item),
	})),
);
