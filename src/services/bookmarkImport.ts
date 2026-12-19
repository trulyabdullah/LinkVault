import type { Bookmark } from "../types/bookmark.ts";
import type { Vault } from "../types/vault.ts";
import { parseLink } from "../utils/url.ts";
import { newBookmark, siteForLink } from "./bookmarkService.ts";
import { getOrCreateFolder } from "./folderService.ts";

export type ImportedLink = { url: string; title: string };

// A detached template parses entities without loading export icons, images or frames.
// Never attach its HTML to the document or use its base URL to resolve relative links.
export function readBookmarkHTML(html: string): ImportedLink[] {
	const template = document.createElement("template");
	template.innerHTML = html;
	return Array.from(template.content.querySelectorAll("a[href]"), anchor => ({
		url: anchor.getAttribute("href") ?? "",
		title: anchor.textContent?.trim() ?? "",
	}));
}

export function planImport(vault: Vault, links: readonly ImportedLink[]) {
	// Index once, then save the entire batch as one encrypted vault change.
	const seen = new Set(vault.bookmarks.map(item => item.url));
	const bySite = new Map(vault.rules.map(rule => [rule.site, rule.folderId]));
	const bookmarks = [...vault.bookmarks];
	const rules = [...vault.rules];
	const byFolder = new Map<string, Bookmark[]>();
	let folders = vault.folders;
	let duplicates = 0;
	let invalid = 0;
	let unsorted: string | undefined;
	for (const input of links) {
		const link = parseLink(input.url);
		if (!link) {
			invalid++;
			continue;
		}
		if (seen.has(link.url)) {
			duplicates++;
			continue;
		}
		seen.add(link.url);
		const site = siteForLink(link);
		const unknown = link.platform === "Unknown";
		let folderId = bySite.get("host:" + link.host) ?? (unknown ? unsorted : bySite.get(site));
		if (!folderId) {
			const result = getOrCreateFolder(folders, unknown ? "Unsorted" : link.platform);
			folders = result.folders;
			folderId = result.folder.id;
			if (unknown) {
				// A catch-all import folder shouldn't create permanent rules for new sites.
				unsorted = folderId;
			} else {
				bySite.set(site, folderId);
				rules.push({ site, folderId });
			}
		}
		const bookmark = newBookmark(link, { url: input.url, title: input.title }, folderId, []);
		bookmarks.push(bookmark);
		const items = byFolder.get(folderId) ?? [];
		items.push(bookmark);
		byFolder.set(folderId, items);
	}
	const destinations = folders.filter(folder => byFolder.has(folder.id))
		.map(folder => ({ ...folder, items: byFolder.get(folder.id)! }));
	const next = { ...vault, bookmarks, rules, folders };
	const added = bookmarks.length - vault.bookmarks.length;
	return { next, added, duplicates, invalid, destinations };
}
