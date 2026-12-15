import type { Bookmark } from "./bookmark.ts";
import type { Folder } from "./folder.ts";
import type { Tag } from "./tag.ts";

export interface SiteRule {
	site: string;
	folderId: string;
}

// One user's unlocked data. Pass it to services instead of sharing global arrays.
export interface Vault {
	folders: readonly Folder[];
	bookmarks: readonly Bookmark[];
	tags: readonly Tag[];
	rules: readonly SiteRule[];
}

export function createVault(): Vault {
	return { folders: [], bookmarks: [], tags: [], rules: [] };
}
