import type { Bookmark } from "../types/bookmark.ts";
import { normalizeURL } from "../utils/url.js";

const bookmarks: Bookmark[] = [];

export function findBookmarkByURL(input: string): Bookmark | null {
	const normalizedURL: string | null = normalizeURL(input);
	if (normalizedURL === null) return null;
	const foundBookmark = bookmarks.find(
		(item) => normalizeURL(item.url) === normalizedURL,
	);
	if (foundBookmark) return foundBookmark;
	return null;
}
