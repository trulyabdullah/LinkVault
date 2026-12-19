import type { Bookmark } from "../types/bookmark.ts";
import type { Vault } from "../types/vault.ts";
import { normalizeURL, parseLink } from "../utils/url.ts";
import { getOrCreateFolder } from "./folderService.ts";

interface SaveInput {
	url: string;
	title?: string;
	notes?: string;
	tagIds?: string[];
	folderName?: string;
}

export type SaveResult =
	| { status: "invalid-url" }
	| { status: "duplicate"; bookmark: Bookmark }
	| { status: "needs-folder"; host: string }
	| { status: "saved"; bookmark: Bookmark; vault: Vault };

function findByNormalizedURL(vault: Vault, url: string): Bookmark | null {
	return vault.bookmarks.find((bookmark) => bookmark.url === url) ?? null;
}

function checkedTags(vault: Vault, ids: string[]) {
	if (ids.some((id) => !vault.tags.some((tag) => tag.id === id)))
		throw new Error("Tag not found.");
	return [...new Set(ids)];
}

export function findBookmarkByURL(vault: Vault, input: string): Bookmark | null {
	const url = normalizeURL(input);
	return url ? findByNormalizedURL(vault, url) : null;
}

type ParsedLink = NonNullable<ReturnType<typeof parseLink>>;

export function siteForLink(link: ParsedLink) {
	return link.platform === "Unknown" ? "host:" + link.host : "platform:" + link.platform;
}

// The form previews the same destination used by saveBookmark.
export function destinationFor(vault: Vault, link: ParsedLink) {
	const known = link.platform !== "Unknown";
	const site = siteForLink(link);
	// Preserve a folder the user chose before we recognized this domain.
	const hostRule = vault.rules.find(item => item.site === "host:" + link.host);
	const rule = known && !hostRule ? vault.rules.find(item => item.site === site) : hostRule;
	const folder = rule && vault.folders.find((item) => item.id === rule.folderId);
	if (rule && !folder) throw new Error("Site rule points to a missing folder.");
	return { site, folder, name: folder?.name ?? (known ? link.platform : "") };
}

export function newBookmark(link: ParsedLink, input: SaveInput, folderId: string, tagIds: string[]): Bookmark {
	const now = new Date().toISOString();
	return {
		id: crypto.randomUUID(),
		url: link.url,
		originalUrl: input.url.trim(),
		title: input.title?.trim() || link.host,
		platform: link.platform,
		folderId,
		tagIds,
		notes: input.notes ?? "",
		favorite: false,
		createdAt: now,
		updatedAt: now,
	};
}

export function saveBookmark(vault: Vault, input: SaveInput): SaveResult {
	const link = parseLink(input.url);
	if (!link) return { status: "invalid-url" };

	// Check the whole vault before creating any folders or rules.
	const duplicate = findByNormalizedURL(vault, link.url);
	if (duplicate) return { status: "duplicate", bookmark: duplicate };

	const destination = destinationFor(vault, link);
	let { folders, rules } = vault;
	let folderId = destination.folder?.id;

	if (!folderId) {
		const name = destination.name || input.folderName?.trim();
		if (!name) return { status: "needs-folder", host: link.host };

		const result = getOrCreateFolder(folders, name);
		folderId = result.folder.id;
		folders = result.folders;
		rules = [...rules, { site: destination.site, folderId }];
	}

	const bookmark = newBookmark(link, input, folderId, checkedTags(vault, input.tagIds ?? []));

	return {
		status: "saved",
		bookmark,
		vault: { ...vault, folders, rules, bookmarks: [...vault.bookmarks, bookmark] },
	};
}

type BookmarkEdit = Pick<Bookmark, "url" | "title" | "notes" | "folderId" | "tagIds">;

export function editBookmark(vault: Vault, id: string, edit: BookmarkEdit): Vault {
	const link = parseLink(edit.url);
	if (!link) throw new Error("Enter a full http:// or https:// link.");
	const duplicate = findByNormalizedURL(vault, link.url);
	if (duplicate && duplicate.id !== id) throw new Error("Another bookmark has that URL.");

	const moved = moveBookmark(vault, id, edit.folderId);
	const changes = {
		url: link.url,
		originalUrl: edit.url.trim(),
		title: edit.title.trim() || link.host,
		platform: link.platform,
		notes: edit.notes,
		tagIds: checkedTags(vault, edit.tagIds),
		updatedAt: new Date().toISOString(),
	};
	return {
		...moved,
		bookmarks: moved.bookmarks.map(item => {
			if (item.id !== id) return item;
			const updated = { ...item, ...changes };
			if (item.url !== changes.url) delete updated.previewId;
			return updated;
		}),
	};
}

export function toggleFavorite(vault: Vault, id: string): Vault {
	return {
		...vault,
		bookmarks: vault.bookmarks.map((item) => item.id === id
			? { ...item, favorite: !item.favorite, updatedAt: new Date().toISOString() }
			: item),
	};
}

export function moveBookmark(
	vault: Vault,
	bookmarkId: string,
	folderId: string,
): Vault {
	const bookmark = vault.bookmarks.find((item) => item.id === bookmarkId);
	if (!bookmark) throw new Error("Bookmark not found.");
	if (!vault.folders.some((folder) => folder.id === folderId))
		throw new Error("Folder not found.");
	if (bookmark.folderId === folderId) return vault;

	// Only this bookmark changes. The next save still follows the site's rule.
	const moved = { ...bookmark, folderId, updatedAt: new Date().toISOString() };
	return {
		...vault,
		bookmarks: vault.bookmarks.map((item) =>
			item.id === bookmarkId ? moved : item,
		),
	};
}
