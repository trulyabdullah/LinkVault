import type { Bookmark } from "../types/bookmark.ts";

// Each entry creates a sidebar button. Its matches function picks the visible links.
type LibraryView = {
	name: string;
	icon: "bookmarks" | "star" | "untagged";
	matches: (bookmark: Bookmark) => boolean;
};

export const libraryViews: LibraryView[] = [
	{ name: "All bookmarks", icon: "bookmarks", matches: () => true },
	{ name: "Untagged", icon: "untagged", matches: (bookmark) => bookmark.tagIds.length === 0 },
];

export function matchesSearch(
	bookmark: Bookmark,
	folderName: string,
	tagNames: string[],
	query: string,
): boolean {
	const fields = [bookmark.title, bookmark.url, ...tagNames];
	const text = query.trim().toLowerCase();
	return fields.some((field) => field.toLowerCase().includes(text));
}
